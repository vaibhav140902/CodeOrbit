// Run with node --test scripts/test-tailor-isolation.mjs (Node 22.13+).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

const { z } = createRequire(new URL("../apps/web/package.json", import.meta.url))("zod");
const source = readFileSync(new URL("../apps/web/src/lib/server/resume/tailor-service.ts", import.meta.url), "utf8");
const input = {
  resumeText: "Mira Demo built a Java and SQL library project with search, borrowing and return features.",
  jobDescription: "Backend developer working with Java, SQL and Redis services.",
  targetRole: "backend",
};

function sampleResult() {
  return {
    atsScoreBefore: 40, atsScoreAfter: 50,
    matchedKeywords: ["Java", "SQL"], missingKeywords: ["Redis"], topFixes: ["Keep the project visible."],
    resume: {
      header: { fullName: "Mira Demo", email: "mira@example.invalid" },
      education: [], experience: [],
      skills: [{ category: "Languages", items: ["Java", "SQL"] }],
      projects: [{ name: "Library", techStack: ["Java"], bullets: ["Built library search."] }],
    },
  };
}

// Exercise the service with synthetic storage and model responses. No live environment or network.
function fixture(persistent, failFirst = false, modifyFirst = () => {}, storedResult, modifyRetry = () => {}) {
  const jobs = new Map();
  const shared = new Map();
  let calls = 0;
  let reservations = 0;
  class V2Error extends Error {
    constructor(message, status) {
      super(message);
      this.status = status;
    }
  }
  const context = {
    V2Error, AbortSignal, z,
    process: { env: { NODE_ENV: persistent ? "production" : "test", GEMINI_API_KEY: "fixture" } },
    digest: value => createHash("sha256").update(value).digest("hex"),
    eq: encodeURIComponent,
    hasSupabaseEnv: () => persistent,
    listActiveGrants: async () => [],
    ROLE_OPTIONS: [],
    MAX_TAILOR_RESUME_CHARS: 14_000,
    MAX_TAILOR_JD_CHARS: 8_000,
    TailorResponseSchema: { safeParse: data => ({ success: true, data }) },
    async store(path, options) {
      if (path.startsWith("v2_jobs?")) return [];
      if (options) {
        const row = JSON.parse(options.body);
        shared.set(row.cache_key, row);
        return [];
      }
      const key = path.match(/cache_key=eq\.([^&]+)/)?.[1];
      return shared.has(key) ? [shared.get(key)] : [];
    },
    async rpc(name, args) {
      if (name === "v2_reserve_job") {
        reservations++;
        const id = JSON.stringify([args.p_owner, args.p_key]);
        if (storedResult) return { id, status: "complete", result: storedResult, acquired: false };
        if (jobs.has(id)) return { id, status: "complete", result: jobs.get(id), acquired: false };
        return { id, status: "pending", acquired: true };
      }
      assert.equal(name, "v2_finish_job");
      if (args.p_success) jobs.set(args.p_id, args.p_result);
    },
    async fetch() {
      calls++;
      if (failFirst && calls === 1) return { ok: false };
      const output = sampleResult();
      output.topFixes = ["feedback-" + calls];
      if (calls === 1) modifyFirst(output);
      else modifyRetry(output);
      const text = JSON.stringify(output);
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
    },
  };
  const js = stripTypeScriptTypes(source).replace(/^import [^;]+;/gm, "").replace(/^export /gm, "");
  const tailor = runInNewContext(js + "\ntailorResumeWithAi", context);
  return Object.assign(tailor, { stats: () => ({ calls, reservations, saved: [...jobs.values()] }) });
}

for (const persistent of [false, true]) {
  test("model outage leaves no reusable " + (persistent ? "database" : "local") + " result", async () => {
    const tailor = fixture(persistent, true);
    await assert.rejects(tailor("retry", input), { status: 503 });
    const retry = await tailor("retry", input);
    assert.equal(retry.cached, false);
    assert.equal(retry.topFixes[0], "feedback-2");
  });

  test("identical inputs stay private to each " + (persistent ? "database" : "local") + " owner", async () => {
    const tailor = fixture(persistent);
    const first = await tailor("first", input);
    const second = await tailor("second", input);
    assert.equal(first.cached, false);
    assert.equal(second.cached, false);
    assert.notEqual(first.topFixes[0], second.topFixes[0]);
    for (const [owner, result] of [["first", first], ["second", second]]) {
      const repeat = await tailor(owner, input);
      assert.equal(repeat.cached, true);
      assert.equal(repeat.topFixes[0], result.topFixes[0]);
      if (!persistent) {
        assert.equal(repeat.entitlement.freeRemaining, 0);
        await assert.rejects(tailor(owner, { ...input, targetRole: "sde" }), { status: 402 });
      }
    }
  });
}

const email = "Mira.Demo+cv@example.invalid";
const contactInput = {
  ...input,
  resumeText: "Mira Demo | " + email + "\n" + input.resumeText,
  jobDescription: input.jobDescription + " Contact hiring@example.invalid.",
};

for (const persistent of [false, true]) {
  const mode = persistent ? "database" : "local";

  test("use the exact draft email on fresh and cached " + mode + " results", async () => {
    const tailor = fixture(persistent, false, result => { result.resume.header.email = "hiring@example.invalid"; });
    const fresh = await tailor("mira", contactInput);
    assert.equal(fresh.cached, false);
    assert.equal(fresh.resume.header.email, email);
    if (persistent) assert.equal(tailor.stats().saved[0].resume.header.email, email);
    const cached = await tailor("mira", contactInput);
    assert.equal(cached.cached, true);
    assert.equal(cached.resume.header.email, email);
    assert.equal(tailor.stats().calls, 1);
  });

  test("require applicant contact evidence before a " + mode + " run", async () => {
    const tailor = fixture(persistent, false, undefined, sampleResult());
    for (const resumeText of [
      input.resumeText + "\nReferences\nFaculty mentor: Dr Example\nMentor email: faculty@example.invalid",
      input.resumeText + "\nProject support email: helpdesk@example.invalid",
      "Mira Demo\nReferences\nEmail: faculty@example.invalid\n" + input.resumeText,
      "Mira Demomira@example.invalid\n" + input.resumeText,
    ]) {
      await assert.rejects(tailor("mira", { ...input, resumeText }), { status: 422, message: /one complete email/i });
    }
    assert.deepEqual(tailor.stats(), { calls: 0, reservations: 0, saved: [] });
  });

  const portfolio = "https://portfolio.example.invalid/university/computer-science/undergraduate/final-year-projects/";
  for (const heading of ["Emergency contact", "Project enquiries", "Campus placement office", portfolio]) {
    test("clarify a possible third-party or URL address after " + heading + " in " + mode, async () => {
      const address = heading === portfolio ? "office@example.invalid" : "Email: office@example.invalid";
      const draft = { ...input, resumeText: ["Mira Demo", heading, address, input.resumeText].join("\n") };
      const tailor = fixture(persistent, false, undefined, sampleResult());
      await assert.rejects(tailor("mira", draft), { status: 422, message: /one complete email/i });
      assert.deepEqual(tailor.stats(), { calls: 0, reservations: 0, saved: [] });
    });
  }

  test("distinguish a labelled address from a portfolio path in " + mode, async () => {
    for (const [header, expected] of [
      [portfolio + "\nEmail: " + email, email],
      [portfolio + "office@example.invalid", "Email not provided"],
    ]) {
      const draft = { ...input, resumeText: "Mira Demo\n" + header + "\n" + input.resumeText };
      const tailor = fixture(persistent);
      assert.equal((await tailor("mira", draft)).resume.header.email, expected);
    }
  });

  test("keep a Classic wrapped handle separate from contact evidence in " + mode, async () => {
    const path = "2026/@mira/sql-bus-routes";
    assert.equal(portfolio.length, 96);
    const draft = { ...input, resumeText: ["Mira Demo", email, portfolio, path, input.resumeText].join("\n") };
    const tailor = fixture(persistent, false, result => { result.resume.header.portfolio = portfolio + path; });
    for (const cached of [false, true]) {
      const result = await tailor("mira", draft);
      assert.equal(result.cached, cached);
      assert.equal(result.resume.header.email, email);
      assert.equal(result.resume.header.portfolio, portfolio + path);
    }
    assert.equal(tailor.stats().calls, 1);
    for (const token of ["other@example.invalid", "other@example.invalid/@mira/project"]) {
      const conflict = { ...draft, resumeText: draft.resumeText.replace(path, token) };
      await assert.rejects(tailor("mira", conflict), { status: 422 });
    }
  });

  for (const token of ["https://portfolio.example.invalid/@mira", "@angular/core"]) {
    test("preserve the applicant email alongside " + token + " in " + mode, async () => {
      const tailor = fixture(persistent);
      const draft = { ...input, resumeText: "Mira Demo\n" + email + "\n" + token + "\n" + input.resumeText };
      for (const cached of [false, true]) {
        const result = await tailor("mira", draft);
        assert.equal(result.cached, cached);
        assert.equal(result.resume.header.email, email);
      }
      assert.equal(tailor.stats().calls, 1);
    });
  }

  test("resolve ambiguous or invalid email before reserving a " + mode + " run", async () => {
    const tailor = fixture(persistent);
    for (const contact of [email + ";other@example.invalid", "mira @ example.invalid", "mira@incomplete", "x".repeat(110) + "@example.invalid"]) {
      const draft = { ...input, resumeText: contact + "\n" + input.resumeText };
      await assert.rejects(tailor("mira", draft), { status: 422, message: /one complete email/i });
    }
    assert.deepEqual(tailor.stats(), { calls: 0, reservations: 0, saved: [] });
    const corrected = { ...contactInput, resumeText: contactInput.resumeText + "\nEmail: <" + email + ">" };
    assert.equal((await tailor("mira", corrected)).resume.header.email, email);
    assert.equal((await tailor("mira", corrected)).cached, true);
    assert.equal(tailor.stats().calls, 1);
  });
}

const profile = "https://portfolio.example.invalid/@Mira";
const prefix = "https://portfolio.example.invalid/university/computer-science/undergraduate/final-year-projects/";
const portfolioDraft = header => ({
  ...input,
  resumeText: ["Mira Demo", email, header, "Projects", input.resumeText].join("\n"),
  jobDescription: input.jobDescription + " Visit https://portfolio.example.invalid/@other",
});

const github = "https://github.com/fictional-demo-271-ng";
const linkedin = "https://www.linkedin.com/in/fictional-demo-271-ng";
const otherProfiles = { github: github + "-other", linkedin: linkedin + "-other" };

for (const [name, contact, expected] of [
  ["standalone", linkedin + "\n" + github, { github, linkedin }],
  ["labelled", "GitHub: " + github + " | LinkedIn URL: " + linkedin + "/", { github, linkedin: linkedin + "/" }],
  ["absent", "", {}],
  ["repository and company", github + "/library\nhttps://linkedin.com/company/fictional", {}],
  ["project only", "Final Year Projects\nCampus Map\n" + github + "\n" + linkedin, {}],
  ["referee", "Mentor:\n" + github + "\n" + linkedin, {}],
  ["project mentor", "Project Mentor:\n" + linkedin + "\n" + github, {}],
  ["qualified referee", "Academic Supervisor: Demo\nLinkedIn: " + linkedin, {}],
  ["own before mentor", "GitHub: " + github + "\nProject Mentor:\n" + otherProfiles.github, { github }],
  ["city named Mentor", "Mentor, OH\n" + linkedin + "\n" + github, { linkedin, github }],
  ["city and labels", "Mentor, OH\nLinkedIn: " + linkedin + "\nGitHub: " + github, { linkedin, github }],
  ["labelled location", "Location: Mentor, OH\n" + linkedin + "\n" + github, { linkedin, github }],
  ["other city", "Dayton, OH\n" + linkedin + "\n" + github, { linkedin, github }],
  ["complete profile before a section", linkedin + "\nSkills\nJava", { linkedin }],
  ["complete profile before mentor", linkedin + "\nMentor\n" + github, { linkedin }],
  ["single", "github.com/fictional-demo-271-ng", { github: "github.com/fictional-demo-271-ng" }],
]) {
  test("source social links from the contact block only: " + name, async () => {
    const draft = portfolioDraft(contact);
    draft.jobDescription += " " + otherProfiles.github + " " + otherProfiles.linkedin;
    const substitute = result => Object.assign(result.resume.header, otherProfiles);
    const stale = sampleResult();
    substitute(stale);
    const check = result => {
      assert.equal(result.resume.header.github, expected.github);
      assert.equal(result.resume.header.linkedin, expected.linkedin);
    };
    for (const tailor of [
      fixture(false, false, substitute),
      fixture(true, false, substitute),
      fixture(true, false, undefined, stale),
    ]) {
      check(await tailor("mira", draft));
      const repeat = await tailor("mira", draft);
      assert.equal(repeat.cached, true);
      check(repeat);
      tailor.stats().saved.forEach(check);
    }
    assert.equal(stale.resume.header.github, otherProfiles.github);
    assert.equal(stale.resume.header.linkedin, otherProfiles.linkedin);
  });
}

for (const [prefix, suffix] of [
  [linkedin, "-graduate"],
  ["LinkedIn: " + linkedin.padEnd(96, "x"), "-graduate"],
  ["GitHub: " + github + "-", "graduate"],
  [github, "-demo"],
]) {
  test("clarify wrapped profile before spending a run or showing a saved job: " + prefix, async () => {
    const split = portfolioDraft(prefix + "\n" + suffix);
    const joined = portfolioDraft(prefix + suffix);
    const site = prefix.includes("github.com") ? "github" : "linkedin";
    const url = (prefix + suffix).replace(/^(?:LinkedIn|GitHub): /, "");
    for (const saved of [undefined, sampleResult()]) {
      const tailor = fixture(true, false, undefined, saved);
      await assert.rejects(tailor("mira", split), { status: 422, message: /join split/i });
      assert.deepEqual(tailor.stats(), { calls: 0, reservations: 0, saved: [] });
      assert.equal((await tailor("mira", joined)).resume.header[site], url);
      const repeat = await tailor("mira", joined);
      assert.equal(repeat.cached, true);
      assert.equal(repeat.resume.header[site], url);
      assert.equal(tailor.stats().calls, saved ? 0 : 1);
    }
  });
}

test("clarify ambiguous social links before lookup or usage, then accept the corrected profile", async () => {
  const tailor = fixture(true);
  const chunk = linkedin.padEnd(96, "x");
  for (const contact of [github + "\n" + otherProfiles.github, linkedin + " | " + otherProfiles.linkedin,
    chunk + "\nextra", linkedin.padEnd(201, "x"), "GitHub: " + linkedin, "LinkedIn: https://example.invalid/in/demo"]) {
    await assert.rejects(tailor("mira", portfolioDraft(contact)), { status: 422, message: /GitHub|LinkedIn/ });
  }
  assert.equal(tailor.stats().reservations, 0);
  assert.equal(tailor.stats().calls, 0);
  const corrected = await tailor("mira", portfolioDraft("LinkedIn: " + chunk));
  assert.equal(corrected.resume.header.linkedin, chunk);
  assert.equal(tailor.stats().calls, 1);
});

for (const [name, sourceLink, returned] of [
  ["substituted", profile, "https://portfolio.example.invalid/@other"],
  ["truncated", prefix + "\n2026/@mira/sql-bus-routes", prefix],
]) {
  const draft = portfolioDraft(sourceLink);
  const expected = sourceLink.replace("\n", "");
  for (const persistent of [false, true]) {
    test("restore a " + name + " portfolio on fresh and repeat " + (persistent ? "database" : "local") + " results", async () => {
      const tailor = fixture(persistent, false, result => { result.resume.header.portfolio = returned; });
      for (const cached of [false, true]) {
        const result = await tailor("mira", draft);
        assert.equal(result.cached, cached);
        assert.equal(result.resume.header.portfolio, expected);
      }
      if (persistent) assert.equal(tailor.stats().saved[0].resume.header.portfolio, expected);
      assert.equal(tailor.stats().calls, 1);
    });
  }
  test("correct a " + name + " portfolio in a prior job without mutating it", async () => {
    const stale = sampleResult();
    stale.resume.header.portfolio = returned;
    const tailor = fixture(true, false, undefined, stale);
    const result = await tailor("mira", draft);
    assert.equal(result.cached, true);
    assert.equal(result.resume.header.portfolio, expected);
    assert.equal(stale.resume.header.portfolio, returned);
    assert.equal(tailor.stats().calls, 0);
  });
}

test("reject conflicting portfolios before reservation and allow a labelled correction", async () => {
  const tailor = fixture(true);
  const other = "https://another.example.invalid/work";
  await assert.rejects(tailor("mira", portfolioDraft(profile + "\n" + other)), { status: 422 });
  assert.deepEqual(tailor.stats(), { calls: 0, reservations: 0, saved: [] });
  const corrected = portfolioDraft("https://github.com/mira\nPortfolio: " + profile + "?view=SQL#demo");
  assert.equal((await tailor("mira", corrected)).resume.header.portfolio, profile + "?view=SQL#demo");
});

test("clarify uncertain wraps and invalid portfolios before reading a completed job", async () => {
  const tailor = fixture(true, false, undefined, sampleResult());
  for (const header of [prefix + "\nwork", profile.padEnd(201, "x"), "Portfolio: https://demo:demo@example.invalid"]) {
    await assert.rejects(tailor("mira", portfolioDraft(header)), { status: 422 });
  }
  assert.deepEqual(tailor.stats(), { calls: 0, reservations: 0, saved: [] });
});

for (const suffix of ["projects", "skills", "Projects"]) {
  test("clarify a 96-character link followed by " + suffix + " before using a run or cached job", async () => {
    const draft = portfolioDraft(prefix + "\n" + suffix);
    const saved = sampleResult();
    saved.resume.header.portfolio = prefix + suffix;
    for (const tailor of [fixture(false), fixture(true), fixture(true, false, undefined, saved)]) {
      await assert.rejects(tailor("mira", draft), { status: 422, message: /portfolio/i });
      assert.deepEqual(tailor.stats(), { calls: 0, reservations: 0, saved: [] });
      const corrected = portfolioDraft(prefix + suffix);
      assert.equal((await tailor("mira", corrected)).resume.header.portfolio, prefix + suffix);
      assert.equal((await tailor("mira", corrected)).cached, true);
    }
  });
}

test("confirm an exact 96-character URL before a genuine Projects heading using a label", async () => {
  const tailor = fixture(true);
  await assert.rejects(tailor("mira", portfolioDraft(prefix)), { status: 422, message: /Portfolio:/i });
  assert.equal(tailor.stats().reservations, 0);
  const confirmed = await tailor("mira", portfolioDraft("Portfolio: " + prefix));
  assert.equal(confirmed.resume.header.portfolio, prefix);
});

test("a Project Manager title allows an applicant portfolio", async () => {
  const resumeText = ["Mira Demo", "Project Manager", "Email: " + email, profile, "Projects", input.resumeText].join("\n");
  assert.equal((await fixture(false)("mira", { ...input, resumeText })).resume.header.portfolio, profile);
});

for (const heading of [
  "Final Year Projects", "Student Project Details", "Capstone Projects (2)",
  "Mini Projects", "Software Engineering Projects", "Major Project Details: Campus Map",
]) {
  test("keep a team URL under " + heading + " out of the contact header", async () => {
    const team = "https://campus.example.invalid/team-map";
    const draft = portfolioDraft([heading, "Campus Transit Map", team].join("\n"));
    const saved = sampleResult();
    saved.resume.header.portfolio = team;
    for (const tailor of [fixture(false), fixture(true), fixture(true, false, undefined, saved)]) {
      assert.equal((await tailor("mira", draft)).resume.header.portfolio, undefined);
      const repeat = await tailor("mira", draft);
      assert.equal(repeat.cached, true);
      assert.equal(repeat.resume.header.portfolio, undefined);
    }
    assert.equal(saved.resume.header.portfolio, team);
    const both = portfolioDraft([profile, heading, "Campus Transit Map", team].join("\n"));
    assert.equal((await fixture(false)("mira", both)).resume.header.portfolio, profile);
  });
}

test("keep a complete 96-character portfolio before a multiword heading and a wrapped 200-character link", async () => {
  const full = prefix + "demo/".padEnd(96, "x") + "/profile";
  for (const url of [prefix, full]) {
    const draft = portfolioDraft(url.match(/.{1,96}/gu).join("\n") + "\nAcademic Projects");
    assert.equal((await fixture(false)("mira", draft)).resume.header.portfolio, url);
  }
});

const projectLink = "https://portfolio.example.invalid/university/computer-science/undergraduate/2026/bus-routes/django/intro";
const projectInput = link => ({
  ...input,
  resumeText: [
    "Mira Demo", email, "Summary", input.resumeText, "Projects", "Transit Atlas | JavaScript",
    ...link.match(/.{1,96}/gu), "- Mapped fictional routes.", "Skills: Java and SQL",
  ].join("\n"),
  jobDescription: input.jobDescription + " Go developer.",
});

for (const [field, invent] of [
  ["skill", result => result.resume.skills[0].items.push("Go")],
  ["technology", result => result.resume.projects[0].techStack.push("Go")],
  ["match", result => result.matchedKeywords.push("Go")],
]) {
  test("a wrapped Classic project link cannot verify a Go " + field, async () => {
    for (const link of [
      projectLink,
      projectLink.slice(0, 95) + "·go/intro",
      projectLink.slice(0, 95) + "•go/intro",
      projectLink.slice(0, 96).padEnd(192, "a") + "go/intro",
    ]) {
      const draft = projectInput(link);
      const grounded = result => Object.assign(result.resume.projects[0],
        { name: "Transit Atlas", techStack: ["JavaScript"], repoUrl: link });
      const stale = sampleResult();
      invent(stale);
      const saved = fixture(true, false, grounded, stale);
      await assert.rejects(saved("mira", draft), { status: 422, message: /skill or keyword/ });
      assert.equal(saved.stats().calls, 0);
      for (const persistent of [false, true]) {
        const tailor = fixture(persistent, false, invent, undefined, grounded);
        await assert.rejects(tailor("mira", draft), { status: 422, message: /skill or keyword/ });
        assert.equal(tailor.stats().saved.length, 0);
        const retry = await tailor("mira", draft);
        assert.equal(retry.resume.header.portfolio, undefined);
        assert.equal(retry.resume.projects[0].repoUrl, link);
        assert.equal((await tailor("mira", draft)).cached, true);
        const real = { ...draft, resumeText: draft.resumeText + ", Go" };
        assert.equal((await fixture(persistent, false, invent)("mira", real)).cached, false);
      }
    }
  });
}

for (const includeLink of [false, true]) {
  test("a labelled project URL cannot verify a skill when the model " + (includeLink ? "copies" : "omits") + " it", async () => {
    for (const link of [projectLink, projectLink.slice(0, 96).padEnd(192, "a") + "go/intro"]) {
      const draft = projectInput(link);
      draft.resumeText = draft.resumeText.replace("https://", "Project URL: https://");
      const copy = result => {
        const project = result.resume.projects[0];
        project.name = "Transit Atlas";
        project.techStack = ["JavaScript"];
        if (includeLink) project.repoUrl = link;
      };
      const claim = result => {
        copy(result);
        result.matchedKeywords.push("Go");
      };
      const stale = sampleResult();
      claim(stale);
      const saved = fixture(true, false, undefined, stale);
      await assert.rejects(saved("mira", draft), { status: 422, message: /skill or keyword/ });
      assert.equal(saved.stats().calls, 0);
      for (const persistent of [true, false]) {
        const tailor = fixture(persistent, false, claim, undefined, copy);
        await assert.rejects(tailor("mira", draft), { status: 422, message: /skill or keyword/ });
        assert.equal(tailor.stats().saved.length, 0);
        const retry = await tailor("mira", draft);
        assert.equal(retry.resume.header.portfolio, undefined);
        assert.equal(retry.resume.projects[0].repoUrl, includeLink ? link : undefined);
        assert.equal((await tailor("mira", draft)).cached, true);
      }
    }
  });
}

test("keep genuine Go and both labelled links with the correct project", async () => {
  const draft = projectInput(projectLink);
  const liveUrl = "https://example.invalid/map";
  draft.resumeText = draft.resumeText.replace("Transit Atlas | JavaScript",
    "Transit Atlas | JavaScript\n- Built a map.\nTransit Atlas | Admin | JavaScript")
    .replace("https://", "Project URL: https://")
    .replace("- Mapped", "Live URL:" + liveUrl + "\n- Mapped") + ", Go";
  const assign = wrong => result => {
    const atlas = { name: "Transit Atlas", techStack: ["JavaScript"], bullets: ["Built a map."] };
    const admin = { ...atlas, name: "Transit Atlas | Admin", bullets: ["Mapped fictional routes."] };
    Object.assign(wrong ? atlas : admin, { repoUrl: projectLink, liveUrl });
    result.resume.projects = [atlas, admin];
    result.matchedKeywords.push("Go");
  };
  const tailor = fixture(false, false, assign(true), undefined, assign(false));
  await assert.rejects(tailor("mira", draft), { status: 422, message: /project link/i });
  const retry = await tailor("mira", draft);
  assert.equal(retry.resume.projects[1].repoUrl, projectLink);
  assert.equal(retry.resume.projects[1].liveUrl, liveUrl);
  assert.ok(retry.matchedKeywords.includes("Go"));
});

for (const field of ["repoUrl", "liveUrl"]) {
  for (const [change, source, wrong] of [
    ["truncated", projectLink, projectLink.slice(0, 96)],
    ["substituted", "https://example.invalid/map", "https://example.invalid/other"],
    ["swapped", projectLink, "https://example.invalid/library"],
  ]) {
    test("reject " + change + " " + field + " before saving and on replay", async () => {
      const draft = projectInput(source);
      if (change === "swapped") {
        draft.resumeText = draft.resumeText.replace("Skills:", "Library | Java\n" + wrong + "\n- Built library search.\nSkills:");
      }
      const setLinks = swap => result => {
        const library = result.resume.projects[0];
        const atlas = { name: "Transit Atlas", techStack: ["JavaScript"], bullets: ["Mapped fictional routes."] };
        atlas[field] = swap ? wrong : source;
        library[field] = swap ? source : wrong;
        result.resume.projects = change === "swapped" ? [library, atlas] : [atlas];
      };
      const stale = sampleResult();
      setLinks(true)(stale);
      const saved = fixture(true, false, undefined, stale);
      await assert.rejects(saved("mira", draft), { status: 422, message: /project link/i });
      assert.equal(saved.stats().calls, 0);
      for (const persistent of [false, true]) {
        const tailor = fixture(persistent, false, setLinks(true), undefined, setLinks(false));
        await assert.rejects(tailor("mira", draft), { status: 422, message: /project link/i });
        assert.equal(tailor.stats().saved.length, 0);
        const retry = await tailor("mira", draft);
        assert.equal(retry.cached, false);
        assert.equal(retry.resume.projects.at(-1)[field], source);
        const repeat = await tailor("mira", draft);
        assert.equal(repeat.cached, true);
        assert.deepEqual(repeat.resume.projects, retry.resume.projects);
        assert.equal(tailor.stats().calls, 2);
      }
    });
  }
}

for (const field of ["repoUrl", "liveUrl"]) {
  test("keep " + field + " with the full Classic title including a spaced bar", async () => {
    const link = "https://project.example.invalid/admin";
    const draft = projectInput(link);
    draft.resumeText = draft.resumeText.replace("Transit Atlas | JavaScript",
      "Transit Atlas | JavaScript\n- Mapped routes.\nTransit Atlas | Admin | JavaScript");
    const assign = wrong => result => {
      const atlas = { name: "Transit Atlas", techStack: ["JavaScript"], bullets: ["Mapped routes."] };
      const admin = { ...atlas, name: "Transit Atlas | Admin", bullets: ["Reviewed routes."] };
      (wrong ? atlas : admin)[field] = link;
      result.resume.projects = [atlas, admin];
    };
    const stale = sampleResult();
    assign(true)(stale);
    const saved = fixture(true, false, undefined, stale);
    await assert.rejects(saved("mira", draft), { status: 422, message: /project link/i });
    assert.equal(saved.stats().calls, 0);
    for (const persistent of [true, false]) {
      const tailor = fixture(persistent, false, assign(true), undefined, assign(false));
      await assert.rejects(tailor("mira", draft), { status: 422, message: /project link/i });
      assert.equal(tailor.stats().saved.length, 0);
      const retry = await tailor("mira", draft);
      assert.equal(retry.resume.projects[0][field], undefined);
      assert.equal(retry.resume.projects[1][field], link);
      assert.equal((await tailor("mira", draft)).cached, true);
    }
    const repeatName = result => {
      assign(false)(result);
      result.resume.projects[0].name = result.resume.projects[1].name;
    };
    await assert.rejects(fixture(false, false, repeatName)("mira", draft), { status: 422 });
    const duplicate = { ...draft, resumeText: draft.resumeText.replace(" | Admin", "") };
    await assert.rejects(fixture(false, false, assign(true))("mira", duplicate), { status: 422 });
  });
}

test("verify a wrapped technology row only up to the end of its own project heading", async () => {
  const techStack = ["JavaScript", "TypeScript", "PostgreSQL", "React Native", "React Testing Library",
    "Spring Boot", "TensorFlow", "React Router", "Node.js", "Python"];
  for (const name of ["Transit Atlas", "Transit Atlas | Admin portal for fictional campus transport services"]) {
    const draft = projectInput(projectLink);
    const suffix = techStack.join(", ").replace("React Router", "React\nRouter") + "\tMay 2026";
    draft.resumeText = draft.resumeText.replace("Transit Atlas | JavaScript",
      name + (name.length > 48 ? "\n" : " | ") + suffix);
    const copy = result => Object.assign(result.resume.projects[0], { name, techStack, date: "May 2026", repoUrl: projectLink });
    const tailor = fixture(false, false, copy);
    assert.equal((await tailor("mira", draft)).resume.projects[0].repoUrl, projectLink);
    const moved = { ...draft, resumeText: draft.resumeText.replace("May 2026", "May 2026\nLibrary | Java") };
    await assert.rejects(fixture(false, false, copy)("mira", moved), { status: 422, message: /project link/i });
  }
});

test("retain both links after a long Classic title and reject a header-only link", async () => {
  const name = "Transit Atlas for fictional campus transport services";
  const website = "https://example.invalid/map";
  const profile = "https://example.invalid/profile";
  const draft = projectInput(projectLink);
  draft.resumeText = draft.resumeText.replace("Summary", profile + "\nSummary")
    .replace("Transit Atlas | JavaScript", name + "\nJavaScript")
    .replace("- Mapped", website + "\n- Mapped");
  const add = liveUrl => result => Object.assign(result.resume.projects[0],
    { name, techStack: ["JavaScript"], repoUrl: projectLink, liveUrl });
  const tailor = fixture(false, false, add(profile), undefined, add(website));
  await assert.rejects(tailor("mira", draft), { status: 422, message: /project link/i });
  const retry = await tailor("mira", draft);
  assert.equal(retry.resume.projects[0].repoUrl, projectLink);
  assert.equal(retry.resume.projects[0].liveUrl, website);
});

test("a full-width project link leaves the following bullet and separate links intact", async () => {
  const link = projectLink.slice(0, 96);
  const draft = projectInput(link);
  const withGo = draft.resumeText.replace("- Mapped", link + "\n- Used Go. Mapped");
  const tailor = fixture(true, false, result => result.matchedKeywords.push("Go"));
  const result = await tailor("mira", { ...draft, resumeText: withGo });
  assert.equal(result.resume.header.portfolio, undefined);
  assert.ok(result.matchedKeywords.includes("Go"));
});

test("clarify an ambiguous project link before spending a run", async () => {
  const link = projectLink.slice(0, 96) + "go";
  const draft = projectInput(link);
  const tailor = fixture(true);
  await assert.rejects(tailor("mira", draft), { status: 422, message: /link/i });
  assert.equal(tailor.stats().calls, 0);
  assert.equal(tailor.stats().reservations, 0);
  const joined = draft.resumeText.replace("djan\ngo", "django");
  assert.equal((await tailor("mira", { ...draft, resumeText: joined })).cached, false);
});

test("omit model-only portfolio links, including links copied from a project or JD", async () => {
  for (const url of [profile, "https://portfolio.example.invalid/@other"]) {
    const tailor = fixture(false, false, result => { result.resume.header.portfolio = url; });
    const draft = portfolioDraft("Skills: Java\nProjects\n" + profile);
    assert.equal((await tailor("mira", draft)).resume.header.portfolio, undefined);
  }
});

test("replace stale cached email without mutating the saved job or rerunning the model", async () => {
  const stale = sampleResult();
  const tailor = fixture(true, false, undefined, stale);
  const cached = await tailor("mira", contactInput);
  assert.equal(cached.cached, true);
  assert.equal(cached.resume.header.email, email);
  assert.equal(stale.resume.header.email, "mira@example.invalid");
  assert.equal(tailor.stats().calls, 0);
});

test("a job title above the contact line does not make it a third-party address", async () => {
  for (const title of ["Support Engineer", "User Experience Designer"]) {
    const draft = { ...input, resumeText: "Mira Demo\n" + title + "\nEmail: <" + email + ">\n" + input.resumeText };
    assert.equal((await fixture(false)("mira", draft)).resume.header.email, email);
  }
});

test("a social handle and job shorthand do not displace a clear address", async () => {
  const draft = { ...contactInput, resumeText: contactInput.resumeText + "\nGitHub: @mira-demo\nIntern @ Demo Labs" };
  const result = await fixture(false)("mira", draft);
  assert.equal(result.resume.header.email, email);
});

test("an email-free draft still gets feedback without a fabricated address", async () => {
  const result = await fixture(false)("mira", input);
  assert.equal(result.resume.header.email, "Email not provided");
});

for (const [field, header, term, claim] of [
  ["initial", "Tara R Demo\ntara@example.invalid", "R", "skill"],
  ["name without email", "Tara R Demo", "R", "match"],
  ["flat name", "Tara R Demo | tara@example.invalid", "R", "match"],
  ["portfolio", "Tara Demo\nhttps://portfolio.example.invalid/go/tara", "Go", "stack"],
  ["portfolio parentheses", "Tara Demo\nhttps://portfolio.example.invalid/projects/(go)/tara", "Go", "skill"],
  ["portfolio match", "Tara Demo\nhttps://portfolio.example.invalid/projects/(go)/tara", "Go", "match"],
  ["square brackets", "Tara Demo\nhttps://portfolio.example.invalid/projects/[go]/tara", "Go", "stack"],
  ["qualified stack URL", "Tara Demo\nhttps://asp.net/C#", "ASP.NET", "match"],
  ["stack with a path", "Tara Demo\nasp.net/C#/go", "Go", "match"],
  ["bare path in parentheses", "Tara Demo\n(portfolio.example.net/(go)/tara)", "Go", "match"],
  ["bare link", "Tara Demo\nportfolio.example.net/go/tara", "Go", "match"],
  ["profile", "Tara Demo\ngithub.com/go", "Go", "match"],
  ["email", "Tara Demo\ntara+java@example.invalid", "Java", "skill"],
  ["email match", "Tara Demo\ntara+java@example.invalid", "Java", "match"],
]) {
  test("exclude contact-only evidence from fresh and stored results: " + field, async () => {
    const draft = {
      ...input,
      resumeText: header + "\nSkills: JavaScript\nProjects\nBuilt a fictional transit map for bus passengers using timetable data.",
      jobDescription: ("Seeking a developer fluent in " + term).padEnd(39) + ".",
    };
    const grounded = result => {
      result.resume.header.fullName = "Tara Demo"; // The model may omit an initial.
      result.resume.skills[0].items = ["JavaScript"];
      result.resume.projects[0].techStack = ["JavaScript"];
      result.matchedKeywords = [];
    };
    const invent = result => {
      grounded(result);
      if (claim === "skill") result.resume.skills[0].items.push(term);
      if (claim === "stack") result.resume.projects[0].techStack.push(term);
      if (claim === "match") result.matchedKeywords.push(term);
    };
    const stale = sampleResult();
    invent(stale);
    const stored = fixture(true, false, grounded, stale);
    await assert.rejects(stored("tara", draft), { status: 422 });
    assert.equal(stored.stats().calls, 0);
    for (const persistent of [false, true]) {
      const tailor = fixture(persistent, false, invent, undefined, grounded);
      await assert.rejects(tailor("tara", draft), { status: 422 });
      assert.equal(tailor.stats().saved.length, 0);
      assert.equal((await tailor("tara", draft)).cached, false);
      assert.equal((await tailor("tara", draft)).cached, true);
      assert.equal(tailor.stats().calls, 2);
      const supported = { ...draft, resumeText: draft.resumeText + "\nBuilt a tool with " + term + "." };
      assert.equal((await fixture(persistent, false, invent)("tara", supported)).cached, false);
    }
  });
}

for (const separator of ["·", "•"]) {
  const url = "https://portfolio.example.invalid/projects/map" + separator + "sql/intro";
  test("preserve the inline separator " + separator + " in fresh and saved portfolio links", async () => {
    const stale = sampleResult();
    stale.resume.header.portfolio = url.split(separator)[0];
    for (const link of [url, url.replace(separator, encodeURIComponent(separator))]) {
      const draft = portfolioDraft("Pune" + separator + "Portfolio: " + link + " | GitHub: https://github.com/mira");
      draft.resumeText = draft.resumeText.replace("Java and SQL", "Java" + separator + "SQL");
      for (const tailor of [fixture(true), fixture(true, false, undefined, stale)]) {
        for (let attempt = 0; attempt < 2; attempt++) {
          const { resume } = await tailor("mira", draft);
          assert.equal(resume.header.portfolio, link);
          assert.equal(resume.header.github, "https://github.com/mira");
        }
      }
    }
  });

  test("keep adjacent contacts outside a portfolio with an inline separator " + separator, async () => {
    for (const contact of [github, "GitHub: " + github, "github.com/mira", "Mentor: Demo | " + github]) {
      const line = [url, email, contact].join(separator);
      const draft = { ...input, resumeText: ["Mira Demo", line, "Projects", input.resumeText].join("\n") };
      const { resume } = await fixture(false)("mira", draft);
      assert.equal(resume.header.portfolio, url);
      assert.equal(resume.header.email, email);
      assert.equal(resume.header.github, contact.startsWith("Mentor") ? undefined : contact.replace("GitHub: ", ""));
    }
  });

  for (const label of ["Mentor:Demo", "Supervisor:Demo", "Email:" + email, "mailto:" + email]) {
    test("separate compact label " + label + " after " + separator + " from a portfolio", async () => {
      const other = /^(Mentor|Supervisor):/.test(label);
      const contact = url + separator + label + (other ? " | " + github : "");
      const draft = portfolioDraft(contact);
      if (!other) draft.resumeText = draft.resumeText.replace(email + "\n", "");
      const stale = sampleResult();
      stale.resume.header.github = github;
      for (const tailor of [fixture(false), fixture(true), fixture(true, false, undefined, stale)]) {
        const { resume } = await tailor("mira", draft);
        assert.equal(resume.header.portfolio, url);
        assert.equal(resume.header.github, undefined);
        assert.equal(resume.header.email, email);
      }
    });
  }

  test("clarify an ambiguous contact after a portfolio separator " + separator + " before lookup", async () => {
    const ambiguous = portfolioDraft(url + separator + "mentor");
    for (const tailor of [fixture(false), fixture(true), fixture(true, false, undefined, sampleResult())]) {
      await assert.rejects(tailor("mira", ambiguous), { status: 422, message: /contact/i });
      assert.equal(tailor.stats().reservations, 0);
      assert.equal(tailor.stats().calls, 0);
      const corrected = url + encodeURIComponent(separator) + "mentor";
      const result = await tailor("mira", portfolioDraft(corrected));
      assert.equal(result.resume.header.portfolio, corrected);
    }
  });

  test("keep a Classic separator at column 96 inside the link " + separator, async () => {
    const firstLine = prefix.slice(0, 95) + separator;
    const draft = portfolioDraft(firstLine + "\nsql/intro");
    const unsupported = { ...draft, resumeText: draft.resumeText.replace(" and SQL", "") };
    for (const tailor of [fixture(false), fixture(true), fixture(true, false, undefined, sampleResult())]) {
      await assert.rejects(tailor("mira", unsupported), { status: 422, message: /skill or keyword/ });
      assert.equal(tailor.stats().saved.length, 0);
      const result = await tailor("mira", draft);
      assert.equal(result.resume.header.portfolio, firstLine + "sql/intro");
      const repeat = await tailor("mira", draft);
      assert.equal(repeat.cached, true);
      assert.equal(repeat.resume.header.portfolio, firstLine + "sql/intro");
    }
  });

  for (const field of ["resumeText", "jobDescription"]) {
    test("exclude SQL after an inline separator " + separator + " inside a URL in " + field, async () => {
      const draft = { ...input, [field]: input[field].replace("SQL", url) };
      const stored = fixture(true, false, undefined, sampleResult());
      await assert.rejects(stored("mira", draft), { status: 422, message: /skill or keyword/ });
      assert.equal(stored.stats().calls, 0);
      for (const persistent of [false, true]) {
        const tailor = fixture(persistent);
        await assert.rejects(tailor("mira", draft), { status: 422, message: /skill or keyword/ });
        assert.equal(tailor.stats().saved.length, 0);
        const corrected = { ...draft, [field]: draft[field] + " Skills: SQL" };
        assert.equal((await tailor("mira", corrected)).cached, false);
        assert.equal((await tailor("mira", corrected)).cached, true);
      }
    });
  }
}

test("a link following a genuine skill does not hide the skill", async () => {
  const draft = { ...input, resumeText: "Mira Demo\nSkills: Java(https://example.invalid/demo), SQL\nBuilt the transit planner." };
  assert.equal((await fixture(false)("mira", draft)).cached, false);
});

test("exclude a parenthesized path from JD matches even when the CV lists the skill", async () => {
  const draft = { ...input, jobDescription: "SQL developer. See https://example.invalid/jobs/(java)/apply" };
  const stored = fixture(true, false, undefined, sampleResult());
  await assert.rejects(stored("mira", draft), { status: 422 });
  assert.equal(stored.stats().calls, 0);
  for (const persistent of [false, true]) {
    const tailor = fixture(persistent);
    await assert.rejects(tailor("mira", draft), { status: 422 });
    assert.equal(tailor.stats().saved.length, 0);
    const corrected = { ...draft, jobDescription: "Java and " + draft.jobDescription };
    assert.equal((await tailor("mira", corrected)).cached, false);
    assert.equal((await tailor("mira", corrected)).cached, true);
  }
});

for (const field of ["resumeText", "jobDescription"]) {
  for (const stack of ["ASP.NET/C#,SQL", "ASP.NET/C#/SQL", "ASP.NET/C#,SQL,TypeScript"]) {
    test("verify compact " + stack + " in " + field + " on fresh and cached results", async () => {
      const draft = { ...input, [field]: input[field].replace("SQL", stack) };
      const addStack = result => {
        if (field === "resumeText") result.resume.skills[0].items = ["Java", ...stack.split(",")];
      };
      const tailor = fixture(true, false, addStack);
      for (const cached of [false, true]) {
        const result = await tailor("mira", draft);
        assert.equal(result.cached, cached);
        assert.deepEqual([...result.matchedKeywords], ["Java", "SQL"]);
      }
      assert.equal(tailor.stats().calls, 1);
    });

    test("reject SQL supplied only by a stack URL in " + field + " for " + stack, async () => {
      for (const link of ["https://" + stack, "example.invalid/" + stack, stack + "/guide"]) {
        const draft = { ...input, [field]: input[field].replace("SQL", link) };
        const stored = fixture(true, false, undefined, sampleResult());
        await assert.rejects(stored("mira", draft), { status: 422 });
        assert.equal(stored.stats().calls, 0);
        const fresh = fixture(true);
        await assert.rejects(fresh("mira", draft), { status: 422 });
        assert.equal(fresh.stats().saved.length, 0);
        assert.equal((await fresh("mira", input)).cached, false);
      }
    });
  }

  test("accept ASP.NET and C# with either slash spacing in " + field, async () => {
    for (const pair of ["ASP.NET/C#", "ASP.NET / C#"]) {
      const draft = {
        ...input,
        resumeText: input.resumeText + "\nSkills: " + (field === "resumeText" ? pair : "ASP.NET"),
        jobDescription: input.jobDescription + " Also using " + (field === "jobDescription" ? pair : "ASP.NET") + ".",
      };
      const addStack = result => {
        result.resume.skills[0].items.push(field === "resumeText" ? pair : "ASP.NET");
        result.matchedKeywords.push("ASP.NET");
      };
      const tailor = fixture(true, false, addStack);
      for (const cached of [false, true]) {
        const result = await tailor("mira", draft);
        assert.equal(result.cached, cached);
        assert.equal(result.matchedKeywords.at(-1), "ASP.NET");
      }
    }
  });
}

test("exclude wrapped URLs, unrelated model names and JD contacts without erasing real skills", async () => {
  const invent = result => result.resume.skills[0].items.push("Go");
  for (const header of ["Tara Go Demo\ntara@example.invalid", "Tara Demo\n" + prefix + "\ngo/tara"]) {
    await assert.rejects(fixture(false, false, invent)("tara", {
      ...input, resumeText: header + "\nSkills: Java and SQL\n" + input.resumeText,
    }), { status: 422 });
  }
  await assert.rejects(fixture(false)("tara", {
    ...input, jobDescription: "Seeking SQL developers. Contact jobs+java@example.invalid",
  }), { status: 422 });
  const result = await fixture(false, false, data => {
    data.resume.skills[0].items.push("Node.js", "React", "Go");
  })("tara", { ...input, resumeText: input.resumeText + "\nSkills: Node.js/React, Go" });
  assert.equal(result.cached, false);
});

for (const [field, invent] of [
  ["skill", result => result.resume.skills[0].items.push("Redis")],
  ["match", result => result.matchedKeywords.push("Redis")],
  ["match absent from JD", result => result.matchedKeywords.push("library")],
  ["skill heading", result => { result.resume.skills[0].category = "Redis"; }],
  ["project stack", result => result.resume.projects[0].techStack.push("Redis")],
  ["summary", result => { result.resume.summary = "Built Redis caching."; result.missingKeywords = []; }],
  ["bullet", result => result.resume.projects[0].bullets.push("Added REDIS caching.")],
  ["metric", result => result.resume.projects[0].bullets.push("Reduced latency by 73%.")],
]) {
  test("reject unsupported " + field + " before saving or using a free run", async () => {
    for (const persistent of [false, true]) {
      const tailor = fixture(persistent, false, invent);
      await assert.rejects(tailor("mira", input), { status: 422 });
      const retry = await tailor("mira", input);
      assert.equal(retry.cached, false);
      assert.equal(retry.missingKeywords.join(), "Redis");
      assert.equal((await tailor("mira", input)).cached, true);
    }
  });
}

test("recheck a previously completed job before returning it", async () => {
  const stale = sampleResult();
  stale.resume.skills[0].items.push("Redis");
  await assert.rejects(fixture(true, false, undefined, stale)("mira", input), { status: 422 });
});

test("respect complete technology names and punctuation", async () => {
  for (const [actual, invented] of [["JavaScript", "Java"], ["NoSQL", "SQL"], ["C++", "C"], ["C", "C#"]]) {
    const tailor = fixture(false, false, result => {
      result.resume.skills[0].items = [actual, invented];
      result.resume.projects = [];
      result.matchedKeywords = [];
    });
    await assert.rejects(tailor("mira", {
      ...input, resumeText: input.resumeText.replace("Java and SQL", actual),
    }), { status: 422 });
  }
  const withTools = fixture(false, false, result => {
    result.resume.skills[0].items.push("C++", "C#", ".NET", "Node.js", "Spring Boot");
  });
  const valid = await withTools("mira", {
    ...input, resumeText: input.resumeText + " Skills: C++, C#, .NET, Node.js, Spring\nBoot.",
  });
  assert.equal(valid.cached, false);
});

const position = {
  company: "Fictional Maple Works", role: "Software Intern", startDate: "Jan 2021", endDate: "May 2024",
  bullets: ["Built library search."],
};
const withJob = {
  ...input,
  resumeText: input.resumeText + "\nExperience\nSoftware Intern at Fictional Maple Works | January 2021 – May 2024\nBuilt library search.",
};

for (const persistent of [false, true]) {
  test("project-only CV rejects invented employment and can retry " + (persistent ? "with jobs" : "locally"), async () => {
    const tailor = fixture(persistent, false, result => result.resume.experience.push(position));
    await assert.rejects(tailor("mira", input), { status: 422 });
    const retry = await tailor("mira", input);
    assert.equal(retry.cached, false);
    assert.equal(retry.resume.experience.length, 0);
    assert.equal(retry.topFixes[0], "feedback-2");
    assert.equal((await tailor("mira", input)).cached, true);
  });
}

test("do not return invented employment from an earlier completed job", async () => {
  const stale = sampleResult();
  stale.resume.experience.push(position);
  await assert.rejects(fixture(true, false, undefined, stale)("mira", input), { status: 422 });
});

test("require employer, role and dates from the same position, even when the JD offers a match", async () => {
  const source = {
    ...withJob,
    resumeText: withJob.resumeText + "\nFictional Oak Labs | Developer | Jun 2024 to Present",
    jobDescription: input.jobDescription + " Developer at Fictional Oak Labs, Feb 2021 to Present.",
  };
  for (const change of [
    { company: "Fictional Oak Labs" }, { role: "Developer" }, { startDate: "Feb 2021" },
    { endDate: "Present" }, { location: "London" }, { startDate: "Jun 2024", endDate: "Present" },
  ]) {
    const tailor = fixture(false, false, result => result.resume.experience.push({ ...position, ...change }));
    await assert.rejects(tailor("mira", source), { status: 422 });
  }
});

test("allow source-backed experience including full month names, wrapped headers and ongoing roles", async () => {
  const jobs = [position, {
    ...position, company: "Fictional Oak Labs", role: "Developer", location: "Remote",
    startDate: "Jun 2024", endDate: "Present",
  }];
  const source = { ...withJob, resumeText: withJob.resumeText + "\nFictional Oak Labs | Remote\nDeveloper | June 2024 to Present" };
  const tailor = fixture(true, false, result => result.resume.experience.push(...jobs));
  assert.equal((await tailor("mira", source)).resume.experience.length, 2);
  assert.equal((await tailor("mira", source)).cached, true);
});

test("do not carry a date range into the next dated row", async () => {
  const source = {
    ...input,
    resumeText: input.resumeText + "\nExperience\nDeveloper | Fictional Oak Labs | Jan 2021 to May 2024\nSoftware Intern | Fictional Maple Works | Jun 2024 to Present",
  };
  const tailor = fixture(false, false, result => result.resume.experience.push(position));
  await assert.rejects(tailor("mira", source), { status: 422 });
});

const earlier = { ...position, startDate: "Jul 2020", endDate: "Dec 2020" };
const wrapped = {
  ...input,
  resumeText: input.resumeText + "\nExperience\nDeveloper | Fictional Oak Labs | Jan 2021 – May 2024\nSoftware Intern | Fictional Maple Works\nJul 2020 – Dec 2020",
};

for (const persistent of [false, true]) {
  test("wrapped position cannot inherit preceding dates " + (persistent ? "with jobs" : "locally"), async () => {
    const tailor = fixture(persistent, false, result => result.resume.experience.push(position));
    await assert.rejects(tailor("mira", wrapped), { status: 422 });
    const retry = await tailor("mira", wrapped);
    assert.equal(retry.cached, false);
    assert.equal(retry.topFixes[0], "feedback-2");
    assert.equal((await tailor("mira", wrapped)).cached, true);
  });
}

test("recheck wrapped employment dates on completed jobs", async () => {
  const stale = sampleResult();
  stale.resume.experience.push(position);
  await assert.rejects(fixture(true, false, undefined, stale)("mira", wrapped), { status: 422 });
});

test("allow each position's own dates on wrapped, inline and date-first headings", async () => {
  const first = { ...position, role: "Developer", company: "Fictional Oak Labs" };
  for (const resumeText of [
    wrapped.resumeText,
    wrapped.resumeText.replace("Works\nJul", "Works | Jul"),
    wrapped.resumeText.replace("Software Intern | Fictional Maple Works\nJul 2020 – Dec 2020",
      "Jul 2020 – Dec 2020 | Software Intern | Fictional Maple Works"),
  ]) {
    const tailor = fixture(false, false, result => result.resume.experience.push(first, earlier));
    const result = await tailor("mira", { ...input, resumeText });
    assert.equal(result.resume.experience[1].startDate, "Jul 2020");
  }
});

test("a separate date line belongs to the preceding job, not the next heading", async () => {
  const source = { ...wrapped, resumeText: wrapped.resumeText.replace("Labs | Jan", "Labs\nJan") };
  const wrong = fixture(false, false, result => result.resume.experience.push(position));
  await assert.rejects(wrong("mira", source), { status: 422 });
  const correct = fixture(false, false, result => result.resume.experience.push(earlier));
  assert.equal((await correct("mira", source)).resume.experience[0].startDate, earlier.startDate);
});

test("an undated heading cannot take the next job's leading dates", async () => {
  const source = {
    ...input,
    resumeText: input.resumeText + "\nExperience\nSoftware Intern | Fictional Maple Works\nJan 2021 – May 2024 | Developer | Fictional Oak Labs",
  };
  const wrong = fixture(false, false, result => result.resume.experience.push(position));
  await assert.rejects(wrong("mira", source), { status: 422 });
});

const projectRow = "Developer | Library | Jul 2020 – Dec 2020";
const projectJob = { ...earlier, role: "Developer", company: "Library" };
const projectOnly = {
  ...input,
  resumeText: input.resumeText + "\nAcademic Projects\n" + projectRow + "\nBuilt library search.\nNo employment history.",
};

for (const persistent of [false, true]) {
  test("dated academic project cannot spend a run as employment " + (persistent ? "with jobs" : "locally"), async () => {
    const tailor = fixture(persistent, false, result => result.resume.experience.push(projectJob));
    await assert.rejects(tailor("mira", projectOnly), { status: 422 });
    const retry = await tailor("mira", projectOnly);
    assert.equal(retry.cached, false);
    assert.equal(retry.topFixes[0], "feedback-2");
    assert.equal(retry.resume.experience.length, 0);
    assert.equal(retry.resume.projects[0].name, "Library");
    const repeat = await tailor("mira", projectOnly);
    assert.equal(repeat.cached, true);
    assert.equal(repeat.resume.experience.length, 0);
  });
}

test("recheck project headings on previously completed jobs", async () => {
  const stale = sampleResult();
  stale.resume.experience.push(projectJob);
  await assert.rejects(fixture(true, false, undefined, stale)("mira", projectOnly), { status: 422 });
});

test("separate work evidence from other dated entries in a mixed CV", async () => {
  for (const heading of ["ACADEMIC PROJECTS:", "Personal Projects", "Project Experience", "Education", "Projects"]) {
    const mixed = { ...input, resumeText: withJob.resumeText + "\n" + heading + "\n" + projectRow };
    const wrong = fixture(false, false, result => result.resume.experience.push(projectJob));
    await assert.rejects(wrong("mira", mixed), { status: 422 });
    const real = fixture(false, false, result => result.resume.experience.push(position));
    assert.equal((await real("mira", mixed)).resume.experience[0].company, position.company);
  }
});

test("the same row under a genuine employment heading is valid after projects", async () => {
  for (const heading of ["Experience", "WORK EXPERIENCE:", "Employment History", "Internships"]) {
    const source = { ...input, resumeText: input.resumeText + "\nProjects\nJava search\n" + heading + "\n" + projectRow };
    const tailor = fixture(false, false, result => result.resume.experience.push(projectJob));
    assert.equal((await tailor("mira", source)).resume.experience[0].company, projectJob.company);
  }
});

test("do not infer employment from an unlabeled row or across separate sections", async () => {
  for (const suffix of [
    "No employment history.\n" + projectRow,
    "Experience\nDeveloper | Library\nProjects\nCoursework\nInternships\nJul 2020 – Dec 2020",
  ]) {
    const tailor = fixture(false, false, result => result.resume.experience.push(projectJob));
    await assert.rejects(tailor("mira", { ...input, resumeText: input.resumeText + "\n" + suffix }), { status: 422 });
  }
});

test("a Project Manager job is not a projects section", async () => {
  const source = { ...withJob, resumeText: withJob.resumeText.replace("Software Intern", "Project Manager") };
  const tailor = fixture(false, false, result => result.resume.experience.push({ ...position, role: "Project Manager" }));
  assert.equal((await tailor("mira", source)).resume.experience[0].role, "Project Manager");
});

for (const heading of [
  "Project Details", "Academic Project Details", "Final Year Project Details", "Project Highlights",
  "3. PROJECT DETAILS (B.Tech)", "Capstone Project Highlights & Coursework", "Project Overview: Library",
  "Academic Projects (2020)", "Projects (2)", "Academic Projects | 2020–2021",
  "Projects & Coursework", "Academic Projects (Summer 2020)", "Academic Projects (B.Tech)",
  "Projects and Training", "Selected Projects – Final Semester", "Personal Projects [Java]",
  "Projects/Coursework", "Projects / Coursework", "Capstone Projects (B.Tech)",
  "Projects Undertaken", "Major Projects Undertaken (B.Tech)", "Capstone Projects & Training",
  "Projects Completed", "Academic Projects Completed", "Portfolio Projects (B.Tech)",
  "PROJECTS BUILT DURING COLLEGE", "Open Source Projects (GitHub)", "Selected Projects for 2025",
  "Open Source Projects Completed", "Projects/Coursework (2020 – 2021)",
  "3. Selected Projects", "Personal Projects (Jan 2020 to Present)", "Academic | Projects",
  "Student Project Details", "Course Project Report", "Project\nExperience",
  "Open Source Project Experience", "Open Source Project\nExperience",
  "Open Source Project Details", "Open Source Project Report", "Community Project Details",
  "open source project details", "COMMUNITY PROJECT REPORT", "Independent Project Summary",
  "Campus Project Overview (B.Tech)", "campus project overview & coursework", "Completed Project Details",
  "Campus project overview", "campus project overview", "Independent project summary", "Project Descriptions",
  "Open Source Project Contributions", "• Campus project overview", "- Selected projects", "- Campus projects",
  "Campus Project Overview: Library", "Open Source Project Details | Library | Jul 2020 – Dec 2020",
  "List of Projects | Library | Jul 2020 – Dec 2020", "Academic - Projects | Library | Jul 2020 – Dec 2020",
  "Summary of Projects | Library | Jul 2020 – Dec 2020", "Education - Projects | Library | Jul 2020 – Dec 2020",
  "Open Source Projects\nExperience", "Community Project\nExperience",
  "Academic Project\r\nEXPERIENCE:", "Projects\nExperience", "Academic Projects | Library | Jul 2020 – Dec 2020",
  "3. Project\nExperience", "Student Intern Projects | Library | Jul 2020 – Dec 2020",
  "Academic Projects | Library\n| Jul 2020 – Dec 2020", "Projects\n| Library | Jul 2020 – Dec 2020",
  "Project Details | Library\n| Jul 2020 – Dec 2020", "Academic Projects\n| Jul 2020 – Dec 2020",
]) {
  test("stop employment evidence at " + heading, async () => {
    const mixed = { ...input, resumeText: withJob.resumeText + "\n" + heading + "\n" + projectRow };
    for (const persistent of [false, true]) {
      const tailor = fixture(persistent, false, result => result.resume.experience.push(position, projectJob),
        undefined, result => result.resume.experience.push(position));
      await assert.rejects(tailor("mira", mixed), { status: 422 });
      const retry = await tailor("mira", mixed);
      assert.equal(retry.cached, false);
      assert.deepEqual(structuredClone(retry.resume.experience), [position]);
      assert.equal(retry.resume.projects[0].name, "Library");
      const cached = await tailor("mira", mixed);
      assert.equal(cached.cached, true);
      assert.deepEqual(structuredClone(cached.resume.experience), [position]);
      assert.equal(cached.resume.projects[0].name, "Library");
    }

    const stale = sampleResult();
    stale.resume.experience.push(projectJob);
    await assert.rejects(fixture(true, false, undefined, stale)("mira", mixed), { status: 422 });
    const valid = fixture(true, false, result => result.resume.experience.push(position));
    assert.equal((await valid("mira", mixed)).resume.experience[0].company, position.company);
  });
}

test("keep a wrapped Project Manager role when employment resumes after project details", async () => {
  const mixed = { ...input, resumeText: input.resumeText +
    "\nProject Details\n" + projectRow + "\nWork Experience\nProject Manager\nFictional Maple Works\nJan 2021 – May 2024" };
  const manager = { ...position, role: "Project Manager" };
  const tailor = fixture(false, false, result => result.resume.experience.push(manager));
  assert.deepEqual(structuredClone((await tailor("mira", mixed)).resume.experience), [manager]);
});

test("keep a real Project Manager role and an employer ending in Projects", async () => {
  const job = { ...position, role: "Project Manager", company: "Demo Projects" };
  const source = {
    ...input,
    resumeText: input.resumeText + "\nWork Experience\nProject Manager | Demo Projects | Jan 2021 – May 2024",
  };
  const tailor = fixture(false, false, result => result.resume.experience.push(job));
  assert.equal((await tailor("mira", source)).resume.experience[0].company, job.company);
});

test("project mentions in prose must not hide a later real job", async () => {
  const mixed = { ...withJob, resumeText: withJob.resumeText +
    "\n• Presented project details.\nShared project highlights\n• Delivered projects on time\nManaged projects and teams\nManaged projects (Java)" +
    "\nManaged projects (Java).\nManaged projects and teams.\nManaged projects & teams." +
    "\nProject Manager | Demo Projects | Jul 2020 – Dec 2020" };
  const job = { ...earlier, role: "Project Manager", company: "Demo Projects" };
  const tailor = fixture(false, false, result => result.resume.experience.push(position, job));
  assert.equal((await tailor("mira", mixed)).resume.experience.length, 2);
});

for (const bullet of ["- Led SQL projects.", "- Managed projects.", "• Built projects", "- Reviewed team projects."]) {
  test("keep the following internship after " + bullet, async () => {
    const second = { ...earlier, role: "Research Intern", company: "Demo Willow" };
    const source = { ...withJob, resumeText: withJob.resumeText + "\n" + bullet +
      "\nResearch Intern | Demo Willow | Jul 2020 – Dec 2020\n- Built SQL dashboards." };
    for (const jobs of [[position, second], [second]]) {
      const tailor = fixture(false, false, result => result.resume.experience.push(...jobs));
      const fresh = await tailor("mira", source);
      assert.deepEqual(structuredClone(fresh.resume.experience), jobs);
      assert.equal(fresh.cached, false);
      assert.equal(fresh.entitlement.freeRemaining, 0);
      assert.equal((await tailor("mira", source)).cached, true);
    }
    for (const bad of [{ ...second, company: position.company }, { ...second, endDate: position.endDate }]) {
      const tailor = fixture(false, false, result => result.resume.experience.push(bad));
      await assert.rejects(tailor("mira", source), { status: 422 });
    }
  });
}

test("keep a dated Projects role even when the employer is also a project keyword", async () => {
  const job = { ...position, role: "Projects Lead", company: "Demo Projects" };
  const source = {
    ...input,
    resumeText: input.resumeText + "\nExperience\nProjects Lead | Demo Projects | Jan 2021 – May 2024",
  };
  const tailor = fixture(false, false, result => result.resume.experience.push(job));
  assert.equal((await tailor("mira", source)).resume.experience[0].role, job.role);
});

// Classic can wrap before the employer, the dates, or both. A 119–120
// character employer occupies its own line without a leading separator.
for (const [role, company, beforeCompany, beforeDates, numeric = false] of [
  ["Intern - Special Projects", position.company, " | ", " | "],
  ["Assistant Manager - Projects", position.company, " | ", " | "],
  ["Trainee - Projects", position.company, " | ", " | "],
  ["Graduate Trainee - Projects", position.company, " | ", " | "],
  ["Product Owner - Projects", position.company, " | ", " | "],
  ["VP of Projects", position.company, " | ", " | "],
  ["Trainee - Projects", "Fictional Elm ".padEnd(110, "X"), "\n| ", "\n| ", true],
  ["Associate Director of Projects", position.company, " | ", " | "],
  ["Head of Projects", position.company, " | ", " | ", true],
  ["Intern - Special Projects", "Fictional Elm ".padEnd(92, "X"), " | ", "\n| "],
  ["Intern - Special Projects", "Fictional Elm ".padEnd(93, "X"), "\n| ", " | "],
  ["Intern - Special Projects", "Fictional Elm ".padEnd(110, "X"), "\n| ", "\n| "],
  ["Intern - Special Projects", "Fictional Elm ".padEnd(120, "X"), "\n", "\n| "],
  ["Head of Projects", position.company, " | ", " | "],
  ["Head of Projects", "Fictional Elm ".repeat(7).trim(), " | ", "\n| "],
  ...[83, 104].map(n => ["W".repeat(n), "Demo Projects", " | ", "\n| "]),
  ["W".repeat(105), "Demo Projects", "\n| ", " | "],
  ["Software Developer", "Demo " + "W".repeat(89) + " Projects", "\n| ", "\n| "],
  ["Software Developer", "Demo " + "W".repeat(106) + " Projects", "\n", "\n| "],
]) {
  test(`Classic retains both jobs with role ${role} and employer length ${company.length}${numeric ? " (MM/YYYY)" : ""}`, async () => {
    const first = { ...position, role, company };
    const second = { ...earlier, role: "Research Intern", company: "Demo Willow" };
    if (numeric) {
      first.startDate = "01/2024";
      first.endDate = "05/2024";
      second.startDate = "05/2023";
      second.endDate = "10/2023";
    }
    const rows = role + beforeCompany + company + beforeDates + first.startDate + " – " + first.endDate +
      "\nBuilt library search.\n" + second.role + " | " + second.company + " | " + second.startDate + " – " + second.endDate;
    const source = { ...input, resumeText: input.resumeText + "\nEXPERIENCE\n" + rows };
    for (const jobs of [[first, second], [second]]) {
      const tailor = fixture(false, false, result => result.resume.experience.push(...jobs));
      const fresh = await tailor("mira", source);
      assert.deepEqual(structuredClone(fresh.resume.experience), jobs);
      assert.equal(fresh.cached, false);
      assert.equal(fresh.entitlement.freeRemaining, 0);
      assert.equal((await tailor("mira", source)).cached, true);
    }
    for (const job of [{ ...first, company: second.company }, { ...second, startDate: first.startDate }]) {
      const tailor = fixture(false, false, result => result.resume.experience.push(job));
      await assert.rejects(tailor("mira", source), { status: 422 });
    }
    const outside = { ...source, resumeText: source.resumeText.replace("EXPERIENCE", "PROJECTS") };
    const invented = fixture(false, false, result => result.resume.experience.push(first));
    await assert.rejects(invented("mira", outside), { status: 422 });
  });
}

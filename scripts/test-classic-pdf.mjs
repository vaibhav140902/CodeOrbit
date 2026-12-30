// Start the local web app first, then run node scripts/test-classic-pdf.mjs [port].
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDFParse } from "pdf-parse";

const port = Number(process.argv[2] ?? 3001);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const url = "http://127.0.0.1:" + port + "/api/resume/classic";
const resume = {
  header: { fullName: "Zoë García", email: "demo@example.invalid", portfolio: "https://example.invalid" },
  summary: "Java developer – Café library project",
  skills: [{ category: "Languages", items: ["Java", "SQL"] }],
  experience: [], education: [], projects: [],
};
const payload = { template: "classic", resume };

async function post(body, status, type = "application/json", expectedName = resume.header.fullName, jobs = []) {
  const response = await fetch(url, {
    method: "POST", body, duplex: "half", redirect: "error", headers: { "Content-Type": type },
  });
  assert.equal(response.status, status);
  assert.match(response.headers.get("cache-control"), /private, no-store/);
  if (status !== 200) {
    const json = await response.json();
    assert.deepEqual(Object.keys(json), ["message"]);
    assert.equal(typeof json.message, "string");
    assert.doesNotMatch(json.message, /García|demo@example/);
    return;
  }
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.match(response.headers.get("content-disposition"), /^attachment; filename="resume-classic.pdf"$/);
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.equal(Buffer.from(bytes.subarray(0, 5)).toString(), "%PDF-");
  const parser = new PDFParse({ data: bytes });
  try {
    const parsed = await parser.getText();
    assert.ok(parsed.text.includes(expectedName), "Classic changed or clipped the full name");
    assert.match(parsed.text, /Java, SQL/);
    assert.doesNotMatch(parsed.text, /watermark|upgrade|codeorbit/i);
    if (!jobs.length) assert.doesNotMatch(parsed.text, /EXPERIENCE/i);
    else assert.match(parsed.text, /EXPERIENCE/);
    const text = parsed.text.replace(/[|,–]/g, " ").replace(/\s+/g, " ");
    for (const job of jobs) {
      const heading = [job.role, job.company, job.location, job.startDate, job.endDate].filter(Boolean).join(" ");
      assert.ok(text.includes(heading), "Classic must put the employer before its dates");
    }
    return parsed;
  } finally {
    await parser.destroy();
  }
}

await post("{}", 415, "text/plain");
await post("{", 400);
for (const invalid of [
  { resume }, { ...payload, template: "boxed" }, { ...payload, template: "editorial" },
  { ...payload, extra: true }, { ...payload, resume: { ...resume, skills: [] } },
  { ...payload, resume: { ...resume, header: { ...resume.header, extra: "invalid" } } },
  { ...payload, resume: { ...resume, summary: "x".repeat(341) } },
  { ...payload, resume: { ...resume, projects: [
    { name: "Library", techStack: ["Java"], bullets: ["Made a catalog"], liveUrl: "data:text/plain,invalid" },
  ] } },
]) await post(JSON.stringify(invalid), 400);

for (const portfolio of ["javascript:void(0)", "file:///demo", "https://user@example.invalid", "//example.invalid"]) {
  await post(JSON.stringify({ ...payload, resume: { ...resume, header: { ...resume.header, portfolio } } }), 400);
}
await post(JSON.stringify({ ...payload, resume: { ...resume, summary: "नमस्ते" } }), 422);
const body = JSON.stringify(payload);
const exact = body + " ".repeat(65536 - Buffer.byteLength(body));
await post(exact + " ", 413);
await post(Readable.from([Buffer.from(exact), Buffer.from(" ")]), 413);
const first = await post(exact, 200);
assert.match(first.text, /Café library project/);
assert.equal(first.total, 1);

// D-29-contact-boundary: substring checks also pass when the surname
// becomes part of the email address on reimport into ATS Studio.
for (const fullName of ["Mira", "Mira Demo", "Nia Test", "Aria Example", "Kiran Sample", "Dev Ray", "Jordan Fictional Student"]) {
  const header = { fullName, email: "mira@example.invalid" };
  const parsed = await post(JSON.stringify({ ...payload, resume: { ...resume, header } }), 200, "application/json", fullName);
  const text = parsed.text.trim().replace(/\s+/g, " ");
  assert.ok(text.startsWith(fullName + " " + header.email + " "), "Classic must separate the name and email on reimport");
}

// Pasted text may carry combining accents. Preserve the same selectable
// name and project text without changing URL paths or relaxing input limits.
const decomposed = {
  ...resume,
  header: { ...resume.header, fullName: resume.header.fullName.normalize("NFD") },
  summary: resume.summary.normalize("NFD"),
  projects: [{ name: "Cafe\u0301 Finder", techStack: ["Java"], bullets: ["Built a re\u0301sume\u0301 search."] }],
};
const composed = await post(JSON.stringify({ ...payload, resume: decomposed }), 200);
assert.match(composed.text, /Café library project/);
assert.match(composed.text, /Café Finder/);
assert.match(composed.text, /résumé search/);
for (const field of [
  { header: { ...resume.header, portfolio: "https://example.invalid/cafe\u0301" } },
  { summary: "a\u0304" },
]) await post(JSON.stringify({ ...payload, resume: { ...resume, ...field } }), 422);
await post(JSON.stringify({ ...payload, resume: { ...resume, summary: "e\u0301".repeat(171) } }), 400);

const projects = Array.from({ length: 6 }, (_, i) => ({
  name: "Portfolio " + i, techStack: ["Java"], repoUrl: "https://example.invalid/repo",
  bullets: Array.from({ length: 6 }, (_, j) =>
    "Entry " + i + "-" + j + " " + "Designed a Java catalog for fictional library records. ".repeat(5)),
}));
const updated = await post(JSON.stringify({
  ...payload, resume: { ...resume, summary: "Revised draft", projects, achievements: ["Final entry"] },
}), 200);
assert.ok(updated.total > 1);
assert.match(updated.text, /Revised draft/);
assert.doesNotMatch(updated.text, /Café library project/);
assert.match(updated.text, /Final entry/);
for (let i = 0; i < 6; i++) {
  for (let j = 0; j < 6; j++) assert.ok(updated.text.includes("Entry " + i + "-" + j));
}
console.log("PASS Classic guest HTTP validation, byte limits, edits and selectable PDF pages:", updated.total);

// Keep long unbroken links selectable, without clipping or automatic hyphens.
const repoUrl = "https://example.invalid/" + "a".repeat(160) + "end912";
const portfolio = "https://example.invalid/" + "W".repeat(170) + "end123";
const liveUrl = "https://example.invalid/live?ref=one-two";
const linked = await post(JSON.stringify({
  ...payload,
  resume: {
    ...resume,
    header: { ...resume.header, portfolio },
    projects: [{ name: "Toolkit", techStack: ["Java"], repoUrl, liveUrl, bullets: ["Built a library."] }],
  },
}), 200);
const selectable = linked.text.replace(/\r?\n/g, "");
for (const link of [repoUrl, portfolio, liveUrl]) {
  assert.ok(selectable.includes(link), "Classic changed or clipped a link");
}
console.log("PASS complete Classic profile and project links");

// A copied address must keep intentional hyphens and never gain new ones.
for (const email of [
  "nova-demo@example.invalid",
  "w".repeat(60) + "@" + "m".repeat(50) + ".invalid",
  "W".repeat(60) + "@" + "W".repeat(51) + ".invalid",
]) {
  const header = { ...resume.header, email, phone: "555-0123", location: "Demo City" };
  const contact = await post(JSON.stringify({ ...payload, resume: { ...resume, header } }), 200);
  assert.ok(contact.text.includes(email), "Classic changed or clipped an email");
  assert.match(contact.text, /555-0123/);
  assert.match(contact.text, /Demo City/);
}

const name = "W".repeat(111) + "FINAL9999";
const project = { name, techStack: ["TypeScript"], date: "May 2026", bullets: ["Built a demo."] };
const titled = await post(JSON.stringify({ ...payload, resume: { ...resume, projects: [project] } }), 200);
assert.ok(titled.text.includes(name), "Classic clipped a project name");
assert.match(titled.text, /TypeScript/);
assert.match(titled.text, /May 2026/);
console.log("PASS exact Classic emails and full project names");

// C-29-full-name-wrap: preserve spelling and punctuation in selectable text.
for (const fullName of [
  "FICTIONAL VENKATANARASIMHARAGHAVENDRASUBRAMANIAM",
  "Fictional Venkatanarasimharaghavendrasubramaniam",
  "Fictional Anne-Marie García-Weiss",
  "W".repeat(91) + "FINAL8888",
]) {
  const header = { ...resume.header, fullName };
  const named = await post(JSON.stringify({ ...payload, resume: { ...resume, header } }), 200, "application/json", fullName);
  assert.ok(named.text.includes(header.email), "The email must remain selectable below a long name");
}
console.log("PASS exact Classic full names");

// D-33-classic-employment: the ATS reader closes each entry at the date range.
const internship = {
  role: "Data Intern", company: "Fictional Elm", startDate: "Jan 2024", endDate: "May 2024",
  bullets: ["Prepared SQL reports."],
};
const earlier = {
  role: "Research Intern", company: "Demo Willow", location: "Demo City",
  startDate: "May 2023", endDate: "Oct 2023", bullets: ["Built a Java tool."],
};
for (const experience of [
  [internship],
  [internship, earlier],
  [{ ...internship, role: "M".repeat(120), company: "W".repeat(120), location: "W".repeat(80) }],
]) {
  await post(JSON.stringify({ ...payload, resume: { ...resume, experience } }), 200,
    "application/json", resume.header.fullName, experience);
}
console.log("PASS Classic employment field order");

// A standalone employer can look like a Projects heading and hide the next
// job too. Check actual extracted lines before whitespace normalization.
const title = "Data Analytics Intern - Transit Reporting System";
for (const role of [title, title + "s", "W".repeat(120)]) {
  const job = { ...internship, role, company: "Demo Projects" };
  const experience = [job, earlier];
  const parsed = await post(JSON.stringify({ ...payload, resume: { ...resume, experience } }), 200,
    "application/json", resume.header.fullName, experience);
  const row = parsed.text.split(/\r?\n/).find(line => line.includes(job.company));
  assert.ok(row && (row.includes(role) || row.trim() === "| Demo Projects | Jan 2024 – May 2024"),
    "Classic isolated the employer for a " + role.length + "-character role");
}
console.log("PASS Classic employment boundaries across long titles");

// C-29-summary-overlap: extraction alone also succeeds when the next
// section is printed on top of the last lines of the summary.
const school = { institution: "Demo College", degree: "BTech", startDate: "2022", endDate: "2026" };
const routeProject = { name: "Route Map", techStack: ["SQL"], bullets: ["Mapped bus stops."] };
for (const [summary, fields, heading, entry] of [
  ["Mapped bus routes.\\nTested SQL queries.\\nFinal review.", {}, "TECHNICAL SKILLS", "Languages"],
  ["Mapped bus routes. ".repeat(17) + "Bus Final review.", { education: [school] }, "EDUCATION", school.institution],
  ["Final review.", { projects: [routeProject] }, "PROJECTS", routeProject.name],
]) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, resume: { ...resume, ...fields, summary } }),
  });
  assert.equal(response.status, 200);
  const task = getDocument({ data: new Uint8Array(await response.arrayBuffer()), useSystemFonts: true });
  try {
    const page = await (await task.promise).getPage(1);
    const { items } = await page.getTextContent();
    const find = text => {
      const item = items.find(item => item.str?.includes(text));
      assert.ok(item, "Missing PDF text " + text);
      return item;
    };
    const last = find("Final review.");
    const title = find(heading);
    const firstEntry = find(entry);
    // PDF baselines increase upwards. Allow space for descenders and the rule.
    assert.ok(last.transform[5] - title.transform[5] >= title.height + 2, heading + " overlaps summary");
    assert.ok(title.transform[5] - firstEntry.transform[5] >= firstEntry.height + 2, heading + " overlaps first entry");
  } finally {
    await task.destroy();
  }
}
console.log("PASS Classic summary spacing before skills, education and projects");

// D-29-skill-hyphenation: a wrap inside GitLab can create false Git evidence
// on reimport, even when the renderer inserts no visible hyphen.
const compactLists = ["GitLab", "MongoDB"].map(skill => ({
  skill, stack: "JavaScript,React,Node.js,Python,Django,Flask,PostgreSQL," + skill + ",Redis",
}));
// Put the 50-character fallback just before, at and just after the end of Git.
for (const separator of ["/", "|", ";", "·", "•"]) {
  for (const platform of ["Go", "AWS", "Java"]) {
    const stack = ["JavaScript", "React", "Node.js", "Python", "Django", "SQL", platform,
      "GitLab", "Redis", "PostgreSQL", "MySQL", "Flask", "GraphQL"].join(separator);
    compactLists.push({ skill: "GitLab", stack });
  }
}
for (const { skill, stack } of compactLists) {
  const summary = "Completed a full stack course using these tools and languages: " + stack;
  const highlight = "Built a route planner and tested it with sample routes. Used " + stack;
  const job = { ...internship, bullets: [highlight] };
  const result = await post(JSON.stringify({
    ...payload,
    resume: {
      ...resume, summary, experience: [job],
      projects: [{ ...routeProject, bullets: [highlight, "Used Git for end-to-end tests and CI/CD."] }],
    },
  }), 200, "application/json", resume.header.fullName, [job]);
  assert.equal(result.text.split(skill).length - 1, 3, "Split " + skill + " in " + stack);
  assert.equal(result.text.replace(/\s/g, "").split(stack).length - 1, 3, "Changed list contents");
  assert.ok(result.text.includes("Used Git for end-to-end tests and CI/CD."));
}
console.log("PASS intact Classic skills in summary, work and project highlights");

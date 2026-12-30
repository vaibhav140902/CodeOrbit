// Requires Playwright Chromium and a local app with the Classic endpoint from #29.
// Run node scripts/test-resume-builder.mjs [port] from the repository root.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { PDFParse } from "pdf-parse";
const { chromium } = createRequire(import.meta.url)("playwright");
const port = Number(process.argv[2] ?? 3001);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const origin = "http://127.0.0.1:" + port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const width of [1280, 375]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width === 375, acceptDownloads: true });
    await context.route("**/*", route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    const studio = await context.newPage();
    await studio.goto(origin + "/roast");
    const popup = context.waitForEvent("page");
    await studio.getByRole("link", {name: /Build a resume/}).click();
    const page = await popup;
    await page.waitForURL(origin + "/resume-builder");
    const preview = page.getByRole("complementary", { name: "Resume preview" });
    const field = name => page.locator("main form").getByLabel(name);
    const click = name => page.getByRole("button", {name, exact: true}).click();
    const submit = () => click("Download free Classic PDF");
    const requests = [];
    page.on("request", req => {
      if (req.method() === "POST") requests.push(req);
    });
    await preview.getByText("Your first page").waitFor();
    assert.equal(await field("Full name").inputValue(), "");
    assert.equal(await field("Company").count(), 0);
    await field("Full name").fill("Mira Demo");
    await field("Email").fill("mira@example.invalid");
    await field("Skills, separated by commas").fill("Java, SQL");
    await field("Summary").fill("Earlier draft");
    await click("Add education");
    await field("School or university").fill("Fictional University");
    await field("Degree").fill("Computer Science");
    await field("Start date").fill("2022");
    await field("End date").fill("2026");
    await click("Add experience");
    await field("Company").fill("Deleted example");
    await click("Remove work experience 1");
    await click("Add project");
    // A clipped flex row can overflow inside the sheet without widening the page.
    const longProject = "Coursework".repeat(12);
    const longSchool = "ExampleCollege".repeat(10);
    await field("Project name").fill(longProject);
    await field("School or university").fill(longSchool);
    for (const value of [longProject, longSchool]) {
      const name = preview.getByText(value, { exact: true });
      await name.waitFor();
      assert.ok(await name.evaluate(element => {
        const row = element.parentElement;
        return row.scrollWidth <= row.clientWidth + 1;
      }), "Preview clipped a long name at " + width + "px");
    }
    await field("School or university").fill("Fictional University");
    await field("Project name").fill("Library catalog");
    await field("Technologies, separated by commas").fill("Java");
    await field("Highlights, one per line").fill("Catalog search. ".repeat(18));
    await field("Project URL").fill("https://example.invalid/library");
    await preview.getByText("Library catalog", {exact: false}).first().waitFor();
    assert.doesNotMatch(await preview.innerText(), /Deleted example|Sample Structure|Candidate Name/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(requests.length, 0);

    // Native email validation accepts a single-label domain, Classic does not.
    const email = field("Email");
    await email.fill("mira@demo");
    await submit();
    await page.getByRole("alert").waitFor();
    assert.equal(requests.length, 0, "Invalid email sent the draft");
    assert.equal(await email.evaluate(input => input === document.activeElement), true);
    assert.equal(await email.getAttribute("aria-invalid"), "true");
    assert.equal(await field("Project name").inputValue(), "Library catalog");
    await email.fill("mira+cv@example.invalid");
    assert.equal(await page.getByRole("alert").count(), 0);

    // A rejected link must be easy to find without uploading the draft.
    const links = page.getByText("Profile links", { exact: true });
    await links.click();
    await field("Portfolio URL").fill("example.invalid/portfolio");
    await links.click();
    await submit();
    assert.equal(await field("Portfolio URL").isVisible(), true, "Native URL validation left the field hidden");
    assert.equal(requests.length, 0);
    await field("Portfolio URL").fill("ftp://example.invalid/portfolio");
    await links.click();
    await submit();
    await page.getByRole("alert").waitFor();
    assert.equal(requests.length, 0, "Invalid profile link sent the draft");
    assert.equal(await field("Portfolio URL").isVisible(), true);
    assert.equal(await field("Portfolio URL").evaluate(input => input === document.activeElement), true);
    await field("Portfolio URL").fill("https://example.invalid/portfolio");
    await field("Project URL").fill("ftp://example.invalid/library");
    await submit();
    await page.getByRole("alert").waitFor();
    assert.equal(requests.length, 0, "Invalid project link sent the draft");
    assert.equal(await field("Project URL").evaluate(input => input === document.activeElement), true);
    await field("Project URL").fill("https://example.invalid/library");
    assert.equal(await page.getByRole("alert").count(), 0);

    // Exercise an actual renderer limitation, then correct the draft and download it.
    await field("Summary").fill("नमस्ते");
    await submit();
    await page.getByRole("alert").filter({hasText:/unsupported|Latin/i}).waitFor();
    assert.equal(await field("Full name").inputValue(), "Mira Demo");
    await field("Summary").fill("Revised draft");
    async function downloadText() {
      const pending = page.waitForEvent("download");
      await submit();
      const download = await pending;
      assert.equal(download.suggestedFilename(), "resume-classic.pdf");
      const chunks = [];
      for await (const chunk of await download.createReadStream()) chunks.push(chunk);
      const pdf = new PDFParse({data: new Uint8Array(Buffer.concat(chunks))});
      try {
        return (await pdf.getText()).text;
      } finally {
        await pdf.destroy();
      }
    }
    const text = await downloadText();
    assert.ok(text.includes("mira+cv@example.invalid"));
    assert.doesNotMatch(text, /mira@demo/);
    for (const value of ["Mira Demo", "Fictional University", "Revised draft", "Library catalog", "Java", "SQL", "example.invalid/library", "example.invalid/portfolio"]) {
      assert.ok(text.includes(value), "Missing expected fictional field in PDF");
    }
    assert.doesNotMatch(text, /Deleted example|Earlier draft|Candidate Name|EXPERIENCE/i);
    assert.equal(requests.length, 2);
    for (const req of requests) {
      assert.equal(req.url(), origin + "/api/resume/classic");
      assert.equal(req.postDataJSON().template, "classic");
      assert.deepEqual(req.postDataJSON().resume.experience, []);
    }
    const response = await requests[1].response();
    assert.equal(response.status(), 200);
    assert.match(response.headers()["cache-control"], /private, no-store/);
    assert.match(response.headers()["content-disposition"], /^attachment/);
    assert.equal(page.url(), origin + "/resume-builder");
    assert.equal(await page.evaluate(() => [localStorage, sessionStorage].some(storage =>
      JSON.stringify(storage).includes("Mira Demo"))), false);
    // C-29-project-url-clipping: verify the edited links at every step.
    const project = "https://example.invalid/" + "a".repeat(160) + "end912";
    const portfolio = "https://example.invalid/" + "W".repeat(170) + "end123";
    await field("Project URL").fill(project);
    await field("Portfolio URL").fill(portfolio);
    const visible = await preview.innerText();
    assert.ok(visible.includes(project) && visible.includes(portfolio));
    assert.equal(requests.length, 2, "Editing links sent the draft");
    const revised = (await downloadText()).replace(/\r?\n/g, "");
    assert.equal(requests.length, 3);
    const latest = requests[2].postDataJSON().resume;
    assert.equal(latest.projects[0].repoUrl, project);
    assert.equal(latest.header.portfolio, portfolio);
    assert.ok(revised.includes(project), "Downloaded PDF changed or clipped the project URL");
    assert.ok(revised.includes(portfolio), "Downloaded PDF changed or clipped the portfolio URL");
    assert.doesNotMatch(revised, /example\.invalid\/(library|portfolio)/);

    // A clipboard paste must preserve the complete destination, even when it is too long to export.
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const paste = async (input, value) => {
      await input.fill("");
      await input.focus();
      await page.evaluate(text => navigator.clipboard.writeText(text), value);
      await page.keyboard.press("Control+v");
      assert.equal((await input.inputValue()).trim(), value.trim(), "Clipboard paste lost content");
    };
    const assertLengthError = async (input, limit) => {
      const before = requests.length;
      const pasted = await input.inputValue();
      await submit();
      await page.getByRole("alert").filter({ hasText: new RegExp(limit + " characters or fewer") }).waitFor();
      assert.equal(await input.inputValue(), pasted);
      assert.equal(await input.getAttribute("aria-invalid"), "true");
      assert.equal(await input.evaluate(element => element === document.activeElement), true);
      assert.equal(requests.length, before, "Overlong field sent a draft");
    };

    // A paste can add whitespace around a valid contact at the boundary.
    const contacts = [
      ["Email", "email", 120, length => "a".repeat(55) + "@" + "b".repeat(length - 72) + ".example.invalid"],
      ["Phone", "phone", 40, length => "+00 00000 00000 (office) extension " + "1234567".slice(0, length - 35)],
    ];
    for (const [label, key, limit, valueAt] of contacts) {
      const input = field(label);
      const previousValue = await input.inputValue();
      for (const length of [limit + 1, limit + 2]) {
        await paste(input, valueAt(length));
        await assertLengthError(input, limit);
      }
      for (const [length, padded] of [[limit - 1, false], [limit, false], [limit, true]]) {
        const corrected = valueAt(length);
        assert.equal(corrected.length, length);
        await paste(input, padded ? " " + corrected : corrected);
        assert.equal(await page.getByRole("alert").count(), 0);
        assert.ok((await preview.innerText()).includes(corrected));
        const before = requests.length;
        const updatedPdf = await downloadText();
        assert.equal(requests.length, before + 1);
        assert.equal(requests.at(-1).postDataJSON().resume.header[key], corrected);
        assert.ok(updatedPdf.replace(/\r?\n/g, "").includes(corrected), label + " changed in the PDF");
      }
      await input.fill(previousValue);
    }

    const urlFields = [
      ["Portfolio URL", "portfolio"],
      ["GitHub URL", "github"],
      ["LinkedIn URL", "linkedin"],
      ["Project URL", "repoUrl"],
    ];
    for (const [label, key] of urlFields) {
      const input = field(label);
      const prefix = "https://example.invalid/" + key + "/";
      const destination = (length, id) => prefix.padEnd(length - id.length - 1, "a") + "/" + id;
      for (const [length, id] of [[201, "123"], [202, "1234"]]) {
        const pasted = destination(length, id);
        await paste(input, pasted);
        await assertLengthError(input, 200);
      }

      for (const [length, id, padded] of [[199, "123", false], [200, "1234", false], [200, "5678", true]]) {
        const corrected = destination(length, id);
        await paste(input, padded ? " " + corrected : corrected);
        assert.equal(await page.getByRole("alert").count(), 0);
        assert.ok((await preview.innerText()).includes(corrected));
        const before = requests.length;
        const updatedPdf = (await downloadText()).replace(/\r?\n/g, "");
        assert.equal(requests.length, before + 1);
        const submitted = requests.at(-1).postDataJSON().resume;
        assert.equal(key === "repoUrl" ? submitted.projects[0].repoUrl : submitted.header[key], corrected);
        assert.ok(updatedPdf.includes(corrected), label + " changed the corrected destination");
      }
    }
    await field("Project URL").fill(project);

    // A valid paste with surrounding whitespace must keep the last character.
    const textFields = [
      ["Full name", 100, resume => resume.header.fullName],
      ["Summary", 340, resume => resume.summary],
      ["Project name", 120, resume => resume.projects[0].name],
    ];
    for (const [label, limit, readValue] of textFields) {
      const input = field(label);
      const previousValue = await input.inputValue();
      const corrected = "Fictional resume details ".repeat(limit).slice(0, limit - 7) + " Case9Z";
      await paste(input, corrected + "X");
      await assertLengthError(input, limit);
      await paste(input, " " + corrected + " ");
      assert.equal(await page.getByRole("alert").count(), 0);
      assert.ok((await preview.innerText()).includes(corrected));
      const before = requests.length;
      const text = (await downloadText()).replace(/\s+/g, "");
      assert.equal(requests.length, before + 1);
      assert.equal(readValue(requests.at(-1).postDataJSON().resume), corrected);
      assert.ok(text.includes(corrected.replace(/\s+/g, "")), label + " changed in the PDF");
      await input.fill(previousValue);
    }

    // A list of 12 valid skills must survive native input, preview, POST and PDF.
    const skillInput = field("Skills, separated by commas");
    const fullSkills = Array.from("ABCDEFGHIJKL", letter =>
      ("Fictional skill " + letter + " ").padEnd(37, "x") + " End000" + letter);
    const technologySkills = Array.from("ABCDEFGHIJK", letter =>
      "Skill " + letter + " for designing fictional route mapsxxx")
      .concat("Building accessible widgets in JavaScript");
    const pasteSkills = async value => {
      await skillInput.fill("");
      await skillInput.click();
      await page.keyboard.insertText(value);
      assert.equal(await skillInput.inputValue(), value, "The skills field clipped the paste");
    };
    for (const [items, spaced, length] of [
      [fullSkills, 0, 551], [fullSkills, 1, 552], [fullSkills, 2, 553], [fullSkills, 11, 562],
      [technologySkills, 0, 547], [technologySkills, 11, 558],
    ]) {
      const value = items.map((item, index) =>
        index === 0 ? item : (index <= spaced ? ", " : ",") + item).join("");
      assert.equal(value.length, length);
      await pasteSkills(value);
      assert.ok((await preview.innerText()).includes(items.join(", ")));
      const beforeDownload = requests.length;
      const pdfText = (await downloadText()).replace(/\s+/g, "");
      assert.equal(requests.length, beforeDownload + 1);
      assert.deepEqual(requests.at(-1).postDataJSON().resume.skills, [{ category: "Skills", items }]);
      for (const skill of items) {
        assert.ok(pdfText.includes(skill.replace(/\s+/g, "")), "PDF clipped a valid skill: " + skill);
      }
    }
    for (const items of [fullSkills.concat("Extra skill"), ["x".repeat(46)], [" ", " "]]) {
      const value = items.join(", ");
      await pasteSkills(value);
      const beforeValidation = requests.length;
      await submit();
      await page.getByRole("alert").filter({ hasText: /Enter 1–12 skills/ }).waitFor();
      assert.equal(await skillInput.inputValue(), value, "Validation discarded learner input");
      assert.equal(requests.length, beforeValidation, "Invalid skills sent the draft");
    }
    await pasteSkills("Java, SQL");
    assert.equal(await page.getByRole("alert").count(), 0);

    // Spaces and blank lines can make valid lists longer than their items.
    const technologyInput = field("Technologies, separated by commas");
    const projectHighlights = field("Highlights, one per line");
    const technologies = Array.from("ABCDEFGHI", letter =>
      ("Fictional library " + letter + " ").padEnd(40, "x"))
      .concat("Building inclusive widgets in JavaScript");
    const highlights = Array.from("ABCDEF", letter =>
      "Fictional note ".repeat(20).padEnd(312, "x") + " End000" + letter);
    assert.ok(technologies.every(item => item.length === 40));
    assert.ok(highlights.every(item => item.length === 320));
    const highlightPaste = highlights.join("\n\n");

    const normalized = value => value.replace(/\s+/g, "");
    async function verifyHighlights(input, group) {
      await paste(input, highlightPaste);
      await preview.getByText(highlights.at(-1), { exact: true }).waitFor();
      const before = requests.length;
      const text = normalized(await downloadText());
      assert.equal(requests.length, before + 1);
      assert.deepEqual(requests.at(-1).postDataJSON().resume[group][0].bullets, highlights);
      for (const highlight of highlights) {
        assert.ok(text.includes(normalized(highlight)), "PDF changed a valid highlight");
      }
    }

    for (const extraSpaces of [0, 6, 9]) {
      const value = technologies.map((item, index) =>
        index === 0 ? item : (index <= extraSpaces ? ",  " : ", ") + item).join("");
      assert.equal(value.length, 418 + extraSpaces);
      await paste(technologyInput, value);
      assert.ok((await preview.innerText()).includes(technologies.join(", ")));
      const before = requests.length;
      const text = normalized(await downloadText());
      assert.equal(requests.length, before + 1);
      assert.deepEqual(requests.at(-1).postDataJSON().resume.projects[0].techStack, technologies);
      for (const technology of technologies) {
        assert.ok(text.includes(normalized(technology)), "PDF changed a valid technology");
      }
    }
    await verifyHighlights(projectHighlights, "projects");

    async function rejectLists(input, invalidLists, message) {
      for (const invalid of invalidLists) {
        const before = requests.length;
        await paste(input, invalid);
        await submit();
        await page.getByRole("alert").filter({ hasText: message }).waitFor();
        assert.equal(await input.inputValue(), invalid);
        assert.equal(requests.length, before, "Invalid list sent the draft");
      }
    }

    await rejectLists(technologyInput, [technologies.concat("One more").join(", "), "x".repeat(41)], /1–10 technologies/);
    await paste(technologyInput, "Java");
    const invalidHighlights = [highlights.concat("One more").join("\n"), "x".repeat(321)];
    await rejectLists(projectHighlights, invalidHighlights, /1–6 highlights/);
    await paste(projectHighlights, "Edited fictional project highlight");

    await click("Add experience");
    const work = page.getByRole("group", { name: "Work experience 1" });
    await work.getByLabel("Role").fill("Fictional trainee");
    await work.getByLabel("Company").fill("Fictional Workshop");
    await work.getByLabel("Start date").fill("Jun 2026");
    await work.getByLabel("End date").fill("Jul 2026");
    const workHighlights = work.getByLabel("Highlights, one per line");
    await verifyHighlights(workHighlights, "experience");
    await rejectLists(workHighlights, invalidHighlights, /1–6 highlights/);
    await click("Remove work experience 1");

    // Individually valid fields can exceed the request limit in UTF-8.
    const largeHighlights = Array(6).fill("€".repeat(320)).join("\n");
    for (let i = 1; i <= 6; i++) {
      if (i > 1) await click("Add project");
      const projectRow = page.getByRole("group", { name: "Projects " + i, exact: true });
      await projectRow.getByLabel("Project name").fill("Fictional coursework " + i);
      await projectRow.getByLabel("Technologies, separated by commas").fill("SQL");
      await projectRow.getByLabel("Highlights, one per line").fill(largeHighlights);

      await click("Add experience");
      const workRow = page.getByRole("group", { name: "Work experience " + i, exact: true });
      await workRow.getByLabel("Role").fill("Fictional trainee " + i);
      await workRow.getByLabel("Company").fill("Fictional Workshop");
      await workRow.getByLabel("Start date").fill("Jun 2026");
      await workRow.getByLabel("End date").fill("Jul 2026");
      await workRow.getByLabel("Highlights, one per line").fill(largeHighlights);
    }
    const beforeOversize = requests.length;
    await submit();
    await page.getByRole("alert").filter({ hasText: "larger than 64 KiB" }).waitFor();
    assert.equal(requests.length, beforeOversize, "Oversized draft reached the endpoint");
    const lastWork = page.getByRole("group", { name: "Work experience 6", exact: true });
    assert.equal(await lastWork.getByLabel("Highlights, one per line").inputValue(), largeHighlights);

    for (let i = 6; i >= 1; i--) {
      await click("Remove work experience " + i);
      if (i > 1) await click("Remove projects " + i);
    }
    await projectHighlights.fill("Mapped the revised fictional bus route.");
    const recoveredText = await downloadText();
    assert.match(recoveredText, /Mapped the revised fictional bus route\./);
    assert.doesNotMatch(recoveredText, /Fictional Workshop|€/);
    assert.equal(requests.length, beforeOversize + 1);
    assert.deepEqual(requests.at(-1).postDataJSON().resume.experience, []);

    // Simulate a response that stalls after its headers arrive.
    await page.clock.install();
    await page.evaluate(() => {
      const originalFetch = window.fetch;
      window.fetch = async (url, options) => {
        if (url !== "/api/resume/classic") return originalFetch(url, options);
        window.fetch = originalFetch;
        window.stalledPdfSignal = options.signal;
        return {
          ok: true, headers: new Headers({ "Content-Type": "application/pdf" }),
          blob: () => new Promise((_, reject) => {
            options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
            window.stalledPdfReading = true;
          }),
        };
      };
    });
    await submit();
    await page.waitForFunction(() => window.stalledPdfReading === true);
    await page.clock.fastForward(31_000);
    assert.equal(await page.evaluate(() => window.stalledPdfSignal.aborted), true);
    await page.getByRole("alert").filter({hasText: /timed out/i}).waitFor();
    assert.equal(await field("Full name").inputValue(), "Mira Demo");
    assert.equal(await field("Project URL").inputValue(), project);
    assert.ok((await downloadText()).includes("Revised draft"), "Retry lost the current draft");

    // Hold a download mid-response. A learner on a shared device
    // must still be able to clear the form and prevent a late download.
    await page.evaluate(() => {
      const originalFetch = window.fetch;
      window.fetch = (url, options) => {
        if (url !== "/api/resume/classic") return originalFetch(url, options);
        window.fetch = originalFetch;
        window.pdfSignal = options.signal;
        return new Promise(resolve => {
          window.finishPdf = () => resolve(new Response("fictional late file", {
            headers: { "Content-Type": "application/pdf" },
          }));
        });
      };
    });
    await submit();
    await page.getByRole("button", {name: "Preparing PDF…"}).waitFor();
    const clear = page.getByRole("button", {name: "Clear draft"});
    assert.equal(await clear.isEnabled(), true, "Clear unavailable during PDF generation");
    page.once("dialog", dialog => dialog.dismiss());
    await clear.click();
    assert.equal(await page.evaluate(() => window.pdfSignal.aborted), false);
    assert.equal(await field("Full name").inputValue(), "Mira Demo");
    page.once("dialog", dialog => dialog.accept());
    await click("Clear draft");
    await preview.getByText("Your first page").waitFor();
    assert.equal(await field("Full name").inputValue(), "");
    assert.equal(await page.evaluate(() => window.pdfSignal.aborted), true);
    const lateDownload = await page.evaluate(async () => {
      let clicked = false;
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = () => { clicked = true; };
      window.finishPdf();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      HTMLAnchorElement.prototype.click = click;
      return clicked;
    });
    assert.equal(lateDownload, false, "A cleared draft triggered a late download");
    await context.close();
    console.log("PASS guest builder, error recovery and real PDF at", width);
  }
} finally {
  await browser.close();
}

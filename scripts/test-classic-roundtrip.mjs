// Run against an isolated local Next server with no external services configured.
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { chromium } from "playwright";

const port = Number(process.argv[2] ?? 3001);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const origin = "http://127.0.0.1:" + port;
async function extract(bytes, expected) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "application/pdf" }), "fictional.pdf");
  const response = await fetch(origin + "/api/resume/extract", { method: "POST", body: form, redirect: "error" });
  const result = await response.json();
  assert.equal(response.status, expected, result.message);
  return result;
}

for (const length of [0, 79, 80]) {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  if (length) page.drawText("M".repeat(length), { x: 16, y: 700, size: 7 });
  else page.drawRectangle({ x: 10, y: 10, width: 100, height: 100 });
  const result = await extract(await doc.save(), length === 80 ? 200 : 422);
  if (!length) assert.match(result.message, /scanned|image-only/);
  else if (length < 80) assert.match(result.message, /at least 80/);
  else assert.equal(result.text, "M".repeat(length));
}
console.log("PASS no text and 79/80 usable characters");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({viewport: {width, height: 900}, hasTouch: width === 375});
    await page.route("**/*", route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    await page.goto(origin + "/resume-builder");
    const field = name => page.locator("main form").getByLabel(name);
    const email = "mira@example.invalid";
    await field("Full name").fill("Mira Demo");
    await field("Email").fill(email);
    await field("Skills, separated by commas").fill("SQL");
    async function download() {
      const next = page.waitForEvent("download");
      await page.getByRole("button", {name: "Download free Classic PDF"}).click();
      const stream = await (await next).createReadStream();
      return Buffer.concat(await Array.fromAsync(stream));
    }
    const short = await extract(await download(), 422);
    assert.match(short.message, /at least 80/);
    await field("Summary").fill("Built a course project that maps fictional bus routes using SQL queries.");
    for (const name of ["Mira Demo", "Nia Test", "Aria Example", "Kiran Sample", "Dev Ray", "Jordan Fictional Student"]) {
      await field("Full name").fill(name);
      const { text } = await extract(await download(), 200);
      assert.ok(text.split(/\s+/).join(" ").startsWith(name + " " + email + " "));
    }
    await page.close();
    console.log("PASS short PDF and six exact contact boundaries at", width);
  }
} finally {
  await browser.close();
}

// Run at repo root with esbuild, Playwright and Chromium installed.
// These are component tests. Auth, network, preview and role options are local fixtures.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
const { chromium } = createRequire(import.meta.url)("playwright");

const { outputFiles } = await build({
  bundle: true, write: false, jsx: "automatic",
  stdin: {
    loader: "tsx", resolveDir: process.cwd(),
    contents: `
      import {createRoot} from "react-dom/client";
      import {StrictMode} from "react";
      import {ResumeStudioTabs} from "./apps/web/src/components/v2/ResumeStudioTabs";
      const root = createRoot(document.body.appendChild(document.createElement("main")));
      window.posts = [];
      window.fetch = async (url, opts) => {
        if (opts.method === "POST") window.posts.push(url);
        return Response.json({});
      };
      window.changeUser = uid => {
        window.viewer = uid ? {uid, getIdToken: async () => "fixture"} : null;
        root.render(<StrictMode><ResumeStudioTabs /></StrictMode>);
      };
      window.changeUser(null);
    `,
  },
  plugins: [{
    name: "fixtures",
    setup(builder) {
      builder.onResolve({ filter: /^(?:@\/lib\/|next\/link|\.\/ResumePreviewSheet)/ },
        () => ({ path: "fixtures", namespace: "test" }));
      builder.onLoad({ filter: /.*/, namespace: "test" }, () => ({
        contents: `
          export default "a";
          export const usePlatformAuth = () => ({user: window.viewer});
          export const ROLE_OPTIONS = [{id:"backend",label:"Backend"},{id:"frontend",label:"Frontend"}];
          export const SAMPLE_PREVIEW_RESUME = {}, TEMPLATE_OPTIONS = [];
          export const ResumePreviewSheet = () => null, generateResumeLatex = () => "";
          export const captureReferralFromWindow = () => null;
          export async function v2Request(path, body) {
            if (!body) return {};
            window.posts.push(path);
            return {id: "demo", cached: false, result: {
              verdict: "Fictional feedback", roleTag: "Frontend", score: 60, rewrites: [], fixes: []
            }};
          }
        `,
      }));
    },
  }],
});

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.route("**/*", route => route.fulfill({
      contentType: "text/html", body: "<!doctype html><body></body>",
    }));
    await page.goto("https://studio.invalid/");
    await page.addScriptTag({ content: outputFiles[0].text });
    const click = name => page.getByRole("button", { name, exact: true }).click();
    const tab = name => page.getByRole("tab", { name }).click();
    const resume = page.getByPlaceholder(/Paste plain resume/);
    const jd = page.locator("#ats-jd-input");
    const fictional = "Mira Demo built a Java and SQL library project with search, borrowing and return features.";
    const changeUser = uid => page.evaluate(id => window.changeUser(id), uid);

    await click("Paste / edit text");
    await resume.fill(fictional);
    await click("Frontend");
    await jd.fill("j".repeat(39));
    await click("Generate ATS Resume");
    await page.getByText(/at least 40 characters/).waitFor();
    await jd.fill("j".repeat(40));
    await click("Generate ATS Resume");
    await page.getByText(/Sign in once/).waitFor();
    await tab(/Quick PDF/);
    const upload = page.locator("section[aria-label='Resume Roaster'] input[type=file]");
    const file = (name, mimeType) => ({ name, mimeType, buffer: Buffer.from("fictional upload") });
    await upload.setInputFiles(file("demo.txt", "text/plain"));
    await page.getByText(/Upload a text-based PDF/).waitFor();
    await upload.setInputFiles(file("demo.pdf", "application/pdf"));
    await click("+ Target a specific JD (1 Free after sign-in)");
    await page.locator("#roast-jd-input").fill("r".repeat(40));
    await click("Sign in with email");
    await click("Cancel");
    await tab(/ATS CV/);
    assert.equal(await jd.inputValue(), "j".repeat(40), "ATS job description after switching tabs");
    assert.equal(await resume.inputValue(), fictional);
    await page.getByText(/Sign in once/).waitFor();
    assert.equal(await page.getByRole("button", {name:"Frontend"}).getAttribute("aria-pressed"), "true");
    await tab(/Quick PDF/);
    assert.equal(await page.locator("#roast-jd-input").inputValue(), "r".repeat(40));
    await page.getByText("demo.pdf", { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.posts), []);
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    assert.equal(page.url(), "https://studio.invalid/");

    await changeUser("first");
    await page.getByRole("button", {name:"Roast my resume"}).waitFor();
    await page.getByText("demo.pdf", { exact: true }).waitFor();
    const roastJD = page.locator("#roast-jd-input");
    await roastJD.fill("r".repeat(39));
    await click("Roast my resume");
    await page.getByText(/Enter at least 40 characters/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.posts), []);
    await roastJD.fill("r".repeat(40));
    await click("Roast my resume");
    await page.getByText("Fictional feedback").waitFor();
    assert.deepEqual(await page.evaluate(() => window.posts), ["roast"]);
    await tab(/ATS CV/);
    assert.equal(await resume.inputValue(), fictional);
    await changeUser("second");
    await page.waitForFunction(() => document.querySelector("#ats-jd-input").value === "");
    assert.equal(await resume.count(), 0);
    assert.equal(await page.getByText("Fictional feedback").count(), 0);
    await tab(/Quick PDF/);
    assert.equal(await upload.evaluate(el => el.files.length), 0);
    assert.equal(await page.locator("#roast-jd-input").count(), 0);
    await upload.setInputFiles(file("second.pdf", "application/pdf"));
    await changeUser(null);
    await page.getByRole("button", {name:"Sign in with email"}).waitFor();
    assert.equal(await upload.evaluate(el => el.files.length), 0);
    await upload.setInputFiles(file("guest.pdf", "application/pdf"));
    await tab(/ATS CV/);
    await jd.fill("clear this draft");
    await click("Clear both drafts");
    assert.equal(await jd.inputValue(), "");
    await tab(/Quick PDF/);
    assert.equal(await upload.evaluate(el => el.files.length), 0);
    await page.close();
    console.log("PASS studio draft lifecycle at", width);
  }
} finally {
  await browser.close();
}

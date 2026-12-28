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
      window.testFetch = window.fetch = async (url, opts) => {
        if (url === "/api/resume/extract") {
          return opts.body.get("file").name === "scan.pdf"
            ? Response.json({message: "No text layer"}, {status: 422})
            : Response.json({text: "Fictional replacement CV"});
        }
        if (opts.method === "POST") {
          window.posts.push(url);
          window.submitted = JSON.parse(opts.body);
          if (window.expired) return Response.json({message: "Expired"}, {status:401});
          if (window.acceptRetry) return Response.json({
            resume: {header: {fullName: "Mira Demo"}}, cached: false,
            atsScoreBefore: 40, atsScoreAfter: 60, topFixes: ["Fictional retry result"],
            matchedKeywords: ["Java"], missingKeywords: ["Redis"]
          });
          return Response.json({message: "Unverified skill"}, {status:422});
        }
        return Response.json({});
      };
      window.changeUser = uid => {
        window.viewer = uid ? {uid, getIdToken: async () => {
          if (window.tokenExpired) throw {code: "auth/user-token-expired"};
          return "fixture";
        }} : null;
        root.render(<StrictMode><ResumeStudioTabs /></StrictMode>);
      };
      window.changeUser(null);
    `,
  },
  plugins: [{
    name: "fixtures",
    setup(builder) {
      builder.onResolve({ filter: /^(?:firebase\/auth|@\/lib\/|next\/link|\.\/ResumePreviewSheet)/ },
        () => ({ path: "fixtures", namespace: "test" }));
      builder.onLoad({ filter: /.*/, namespace: "test" }, () => ({
        contents: `
          export default "a";
          export class GoogleAuthProvider {}
          export class GithubAuthProvider {}
          export const EmailAuthProvider = {credential: () => ({})};
          export async function reauthenticateWithCredential(user) {
            window.tokenExpired = false;
            return {user};
          }
          export async function reauthenticateWithPopup(user, provider) {
            if (provider instanceof GoogleAuthProvider) throw new Error("Cancelled");
            return new Promise(resolve => { window.finishRecovery = () => resolve({user}); });
          }
          export const usePlatformAuth = () => ({
            user: window.viewer,
            signInWithGoogle: async () => { throw new Error("Cancelled"); },
            signInWithGithub: () => new Promise(resolve => { window.finishLogin = resolve; }),
            signInWithEmail: async () => {},
          });
          export const ROLE_OPTIONS = [{id:"backend",label:"Backend"},{id:"frontend",label:"Frontend"}];
          export const TEMPLATE_OPTIONS = [];
          export const ResumePreviewSheet = () => null, generateResumeLatex = () => "";
          export const captureReferralFromWindow = () => null;
          export async function v2Request(path, body) {
            if (!body) return {};
            window.posts.push(path);
            window.roastFileName = body.get("file").name;
            const jd = body.get("jd");
            window.roastJd = jd;
            if (window.deferRoast) {
              await new Promise((resolve, reject) => { window.finishRoast = succeed =>
                succeed ? resolve() : reject(new Error("Fictional old error")); });
            }
            return {id: "demo", cached: false, result: {
              jdMatch: jd ? { matchedSignals: [], missingSignals: [], tailoredTip: "Demo alignment for " + jd } : undefined,
              verdict: "Fictional feedback", roleTag: "Fictional role", score: 60, rewrites: [], fixes: ["Fictional fix"]
            }};
          }
        `,
      }));
    },
  }],
});

const replacementFailures = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width === 375 });
    const requests = [];
    page.on("request", request => requests.push(request.url()));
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
    const draft = page.getByRole("region", { name: "Draft preview" }).locator("p");
    const tex = page.getByRole("button", { name: "Download .tex (Free)" });
    const checkDraft = async text => {
      assert.equal(await tex.count(), 0, "No sample or outdated exports");
      assert.equal(await page.getByText("ATS Alignment Score").count(), 0);
      assert.equal(await draft.textContent(), text);
    };

    await click("Paste / edit text");
    await resume.fill(fictional);
    await checkDraft(fictional);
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
    const links = await page.locator("a[href]").evaluateAll(nodes => nodes.map(node => node.href));
    const privateUrl = url => /v2-card|[?&](score|roleTag|verdict|fix1|fix2)=|Fictional(?:%20|\+)(role|feedback|fix)/i.test(url);
    assert.equal(links.some(privateUrl), false, "Feedback must never appear in a link");
    // The PNG must omit free-form model output even when it contains personal details.
    await page.evaluate(() => {
      window.drawnText = [];
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        window.drawnText.push(text);
        return draw.call(this, text, ...args);
      };
      window.fetch = () => { window.unexpectedFetch = true; return Promise.resolve(Response.json({})); };
    });
    const download = page.waitForEvent("download", { timeout: 5000 });
    await click("Download score-only card");
    const card = await download;
    assert.equal(card.suggestedFilename(), "codeorbit-score.png");
    assert.ok(card.url().startsWith("blob:"));
    const chunks = [];
    for await (const chunk of await card.createReadStream()) chunks.push(chunk);
    const image = Buffer.concat(chunks);
    assert.equal(image.toString("ascii", 1, 4), "PNG");
    assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 630]);
    const drawn = await page.evaluate(() => window.drawnText);
    assert.ok(drawn.includes("60/100"));
    assert.doesNotMatch(drawn.join(" "), /Fictional|Mira Demo|demo\.pdf/i);
    assert.equal(await page.evaluate(() => Boolean(window.unexpectedFetch)), false);
    assert.equal(requests.some(privateUrl), false);
    assert.equal(page.url(), "https://studio.invalid/");
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    // Simulate an account switch while a second image is still encoding.
    await page.evaluate(() => {
      HTMLCanvasElement.prototype.toBlob = callback => { window.finishCard = callback; };
      HTMLAnchorElement.prototype.click = () => { window.lateDownload = true; };
    });
    await click("Download score-only card");
    await tab(/ATS CV/);
    assert.equal(await resume.inputValue(), fictional);
    await changeUser("second");
    await page.waitForFunction(() => document.querySelector("#ats-jd-input").value === "");
    assert.equal(await page.evaluate(() => {
      window.finishCard(new Blob(["fixture"]));
      return Boolean(window.lateDownload);
    }), false);
    assert.equal(await resume.count(), 0);
    assert.equal(await page.getByText("Fictional feedback").count(), 0);
    assert.equal(await page.getByRole("button", { name: "Download score-only card", includeHidden: true }).count(), 0);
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
    await page.evaluate(() => { window.fetch = window.testFetch; });
    // A cancelled provider must not spend a run. A successful explicit retry should
    // send one request even if the viewer arrives before the provider promise settles.
    await tab(/ATS CV/);
    await click("Paste / edit text");
    await resume.fill(fictional);
    await jd.fill("j".repeat(40));
    await click("Frontend");
    await click("Generate ATS Resume");
    await click("Continue with Google");
    await page.getByRole("alert").waitFor();
    assert.equal(await resume.inputValue(), fictional);
    const before = await page.evaluate(() => window.posts.length);
    await click("Continue with GitHub");
    await page.waitForFunction(() => typeof window.finishLogin === "function");
    await tab(/Quick PDF/);
    await click("Continue with Google");
    await page.getByText(/Finish the current sign-in/).waitFor();
    await changeUser("returning");
    await page.getByRole("button", { name: "Roast my resume" }).waitFor();
    assert.equal(await page.evaluate(() => window.posts.length), before);
    await page.evaluate(() => window.finishLogin());
    await tab(/ATS CV/);
    await page.waitForFunction(n => window.posts.length > n, before, {timeout: 3500});
    await page.getByText("Unverified skill").waitFor();
    assert.equal(await resume.inputValue(), fictional);
    assert.equal(await jd.inputValue(), "j".repeat(40));
    await changeUser("returning");
    await page.waitForFunction(() => !document.querySelector("main form button[type=submit]").disabled);
    assert.deepEqual(await page.evaluate(() => window.posts.slice(1)), ["/api/resume/tailor"]);
    assert.deepEqual(await page.evaluate(() => window.submitted), {
      targetRole: "frontend", resumeText: fictional, jobDescription: "j".repeat(40),
    });
    await page.evaluate(() => { window.acceptRetry = true; });
    await click("Generate ATS Resume");
    await page.getByText("Fictional retry result").waitFor();
    assert.deepEqual(await page.evaluate(() => window.posts.slice(1)), ["/api/resume/tailor", "/api/resume/tailor"]);
    await changeUser(null);
    await page.waitForFunction(() => document.querySelector("#ats-jd-input").value === "");
    assert.equal(await page.getByText("Fictional retry result").count(), 0);
    await tab(/Quick PDF/);
    await upload.setInputFiles(file("guest.pdf", "application/pdf"));
    await click("Sign in with email");
    await page.getByLabel("Email", {exact:true}).fill("demo@example.invalid");
    await page.getByLabel("Password", {exact:true}).fill("fictional-only");
    await click("Sign in");
    await changeUser("roaster");
    await page.getByText("Fictional feedback").waitFor({timeout: 3500});
    await changeUser("roaster");
    await tab(/ATS CV/);
    assert.deepEqual(await page.evaluate(() => window.posts), ["roast", "/api/resume/tailor", "/api/resume/tailor", "roast"]);
    await changeUser(null);
    await click("Paste / edit text");
    await resume.fill(fictional);
    await jd.fill("x".repeat(40));
    await click("Generate ATS Resume");
    await page.evaluate(() => { delete window.finishLogin; });
    await click("Continue with GitHub");
    await page.waitForFunction(() => typeof window.finishLogin === "function");
    await click("Clear both drafts");
    await page.evaluate(() => window.finishLogin());
    await changeUser("after-clear");
    await tab(/Quick PDF/);
    await page.getByRole("button", {name:"Roast my resume"}).waitFor();
    assert.equal(await page.evaluate(() => window.posts.length), 4);
    // A rejected session can still have a viewer. Only an explicit, matching
    // reauthentication may resume the draft, even if the API rejects it twice.
    await tab(/ATS CV/);
    await click("Paste / edit text");
    await resume.fill(fictional);
    await jd.fill("e".repeat(40));
    await click("Frontend");
    await page.evaluate(() => { window.expired = true; });
    await click("Generate ATS Resume");
    const expired = page.getByRole("alert").filter({ hasText: /session expired/i });
    await expired.waitFor({timeout: 3000});
    await click("Continue with Google");
    await page.getByText(/Sign-in did not finish/).waitFor();
    await click("Sign in with email");
    await click("Cancel");
    assert.equal(await resume.inputValue(), fictional);
    assert.equal(await jd.inputValue(), "e".repeat(40));
    assert.equal(await page.evaluate(() => window.posts.length), 5);

    const recover = async () => {
      await page.evaluate(() => { delete window.finishRecovery; });
      await click("Continue with GitHub");
      await page.waitForFunction(() => typeof window.finishRecovery === "function");
    };
    await recover();
    await page.evaluate(() => window.finishRecovery());
    await expired.waitFor();
    await changeUser("after-clear");
    await tab(/Quick PDF/);
    await tab(/ATS CV/);
    await expired.waitFor();
    assert.equal(await page.evaluate(() => window.posts.length), 6);

    await recover();
    await tab(/Quick PDF/);
    await page.evaluate(() => { window.expired = false; window.finishRecovery(); });
    await tab(/ATS CV/);
    await page.getByText("Fictional retry result").waitFor();
    await changeUser("after-clear");
    assert.equal(await page.evaluate(() => window.posts.length), 7);
    assert.deepEqual(await page.evaluate(() => window.submitted), {
      targetRole: "frontend", resumeText: fictional, jobDescription: "e".repeat(40),
    });

    await page.evaluate(() => { window.expired = true; });
    await click("Generate ATS Resume");
    await expired.waitFor();
    assert.equal(await page.getByText("Fictional retry result").count(), 0);
    await recover();
    await changeUser("different");
    await page.waitForFunction(() => document.querySelector("#ats-jd-input").value === "");
    await page.evaluate(() => window.finishRecovery());
    await click("Paste / edit text");
    assert.equal(await resume.inputValue(), "");
    assert.equal(await page.evaluate(() => window.posts.length), 8);

    // The SDK can also reject the token before a request reaches the API.
    await page.evaluate(() => { window.expired = false; window.tokenExpired = true; });
    await resume.fill(fictional);
    await jd.fill("f".repeat(40));
    await click("Generate ATS Resume");
    await expired.waitFor();
    assert.equal(await page.evaluate(() => window.posts.length), 8);
    await click("Sign in with email");
    await page.getByLabel("Email", {exact:true}).fill("fixture@example.invalid");
    await page.getByLabel("Password", {exact:true}).fill("fictional-only");
    await click("Sign in");
    await page.getByText("Fictional retry result").waitFor();
    assert.equal(await page.evaluate(() => window.posts.length), 9);
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    assert.equal(page.url(), "https://studio.invalid/");

    // An authorized export can still be reading bytes when the viewer leaves.
    // Resolve even after cancellation to check the final download guard.
    await page.evaluate(() => {
      window.downloads = [];
      HTMLAnchorElement.prototype.click = function () { window.downloads.push(this.download); };
      window.fetch = async (url, opts) => {
        if (url === "/api/resume/pdf" || url === "/api/resume/docx") {
          window.exportSignal = opts.signal;
          return { ok: true, status: 200, blob: () => new Promise(resolve => {
            window.releaseExport = () => resolve(new Blob(["fictional report"]));
          }) };
        }
        const response = await window.testFetch(url, opts);
        if (url === "/api/resume/tailor" && opts.method === "POST") {
          return Response.json({ ...await response.json(), entitlement: { entitled: true, planIds: ["ats-pro"] } });
        }
        return response;
      };
    });
    for (const action of ["finish", "switch", "logout", "clear"]) {
      if (action === "logout" || action === "clear") {
        await changeUser("subscriber-" + action);
        await click("Paste / edit text");
        await resume.fill(fictional);
        await jd.fill("f".repeat(40));
      }
      await click("Generate ATS Resume");
      await page.getByText(/Pass active/).waitFor();
      await page.evaluate(() => { window.releaseExport = null; });
      await click(action === "logout" ? "Download DOCX (Best for Naukri/Workday)" : "Download PDF");
      await page.waitForFunction(() => !!window.releaseExport);
      if (action === "switch") await changeUser("second-viewer");
      if (action === "logout") await changeUser(null);
      if (action === "clear") await click("Clear both drafts");
      if (action !== "finish") await page.waitForFunction(() => !document.querySelector("#ats-jd-input").value);
      const files = await page.evaluate(async () => {
        window.releaseExport();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return window.downloads;
      });
      assert.deepEqual(files, ["mira-demo-classic-ats.pdf"], "Unexpected export after " + action);
      if (action !== "finish") assert.equal(await page.evaluate(() => window.exportSignal.aborted), true);
    }
    // Every input is part of the tailored result. Do not offer a stale export.
    await click("Paste / edit text");
    await resume.fill(fictional);
    await jd.fill("j".repeat(40));
    for (const edit of [
      () => jd.fill("k".repeat(40)),
      () => click("Frontend"),
      () => resume.fill(fictional + " Updated"),
    ]) {
      await click("Generate ATS Resume");
      await tex.waitFor();
      await edit();
      await checkDraft(await resume.inputValue());
    }

    await click("Generate ATS Resume");
    await tex.waitFor();
    const atsFile = page.locator("section[aria-label='ATS CV Engine'] input[type=file]");
    await atsFile.setInputFiles(file("scan.pdf", "application/pdf"));
    await page.getByText("No text layer").waitFor();
    assert.equal(await resume.inputValue(), fictional + " Updated");
    assert.equal(await tex.isVisible(), true, "Failed upload preserves the current result");
    await atsFile.setInputFiles(file("replacement.pdf", "application/pdf"));
    await draft.waitFor();
    await checkDraft("Fictional replacement CV");

    // Stale extraction must not replace a newer upload, edit, or cleared draft.
    await page.evaluate(() => {
      window.reads = [];
      window.fetch = (url, opts) => url === "/api/resume/extract"
        ? new Promise(resolve => {
          window.reads.push({
            signal: opts.signal,
            complete: (text, status) => resolve(Response.json(status === 200 ? {text} : {message: text}, {status})),
          });
        })
        : window.testFetch(url, opts);
    });
    const startRead = async (name, count) => {
      await atsFile.setInputFiles(file(name, "application/pdf"));
      await page.waitForFunction(n => window.reads.length === n, count);
    };
    const finishRead = (index, value, status = 200) => page.evaluate(async ([i, text, code]) => {
      // Test the post-fetch guard as well as the abort signal. A finished
      // response can still be awaiting body decoding when a draft changes.
      window.reads[i].complete(text, code);
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, [index, value, status]);
    await startRead("old.pdf", 1);
    await startRead("new.pdf", 2);
    await finishRead(1, "Fictional newer upload");
    await finishRead(0, "Fictional earlier upload");
    await checkDraft("Fictional newer upload");
    assert.equal(await page.evaluate(() => window.reads[0].signal?.aborted), true);

    await startRead("new.pdf", 3);
    await resume.fill("Fictional manual edit");
    await finishRead(2, "Fictional late result");
    await checkDraft("Fictional manual edit");

    await startRead("error.pdf", 4);
    await resume.fill("Fictional edit before failure");
    await finishRead(3, "Fictional obsolete parse error", 422);
    assert.equal(await page.getByText("Fictional obsolete parse error").count(), 0);
    await checkDraft("Fictional edit before failure");
    await page.getByRole("button", { name: "Generate ATS Resume", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Generate ATS Resume", exact: true }).isEnabled(), true);

    await startRead("clear.pdf", 5);
    await click("Clear both drafts");
    await finishRead(4, "Fictional cleared upload");
    assert.equal(await page.evaluate(() => window.reads[4].signal?.aborted), true);
    assert.equal(await page.getByText("Fictional cleared upload").count(), 0);
    await click("Paste / edit text");
    await jd.fill("j".repeat(40));
    await page.evaluate(() => { window.fetch = window.testFetch; });


    // A failed replacement cannot spend a free run on the earlier résumé.
    for (const cancelFirst of [false, true]) {
      await click("Clear both drafts");
      await changeUser(null);
      const fixture = "Earlier Demo built a fictional SQL dashboard and documented the results for a campus project.";
      const corrected = "Corrected Demo built a fictional Java timetable and used SQL queries to check for conflicts.";
      const previousPosts = await page.evaluate(() => window.posts.length);
      await page.evaluate(() => {
        delete window.finishLogin;
        delete window.finishExtraction;
        window.acceptRetry = true;
        window.fetch = (url, opts) => {
          if (url !== "/api/resume/extract") return window.testFetch(url, opts);
          return opts.body.get("file").name === "failed.pdf"
            ? new Promise(resolve => { window.finishExtraction = () => resolve(Response.json({message:"No text layer"},{status:422})); })
            : Response.json({text:"Corrected Demo built a fictional Java timetable and used SQL queries to check for conflicts."});
        };
      });
      await click("Paste / edit text");
      await resume.fill(fixture);
      await jd.fill("s".repeat(40));
      await click("Generate ATS Resume");
      if (cancelFirst) {
        await click("Continue with Google");
        await page.getByText(/Sign-in did not finish/).waitFor();
      }
      await atsFile.setInputFiles(file("failed.pdf", "application/pdf"));
      await page.waitForFunction(() => !!window.finishExtraction);
      const signIn = page.getByRole("button", {name:"Continue with GitHub",exact:true});
      const loginWasOffered = await signIn.isVisible();
      if (loginWasOffered) {
        await signIn.click();
        await page.waitForFunction(() => !!window.finishLogin);
      }
      await page.evaluate(() => window.finishExtraction());
      await page.getByText("No text layer").waitFor();
      await page.evaluate(() => window.finishLogin?.());
      await changeUser("replacement-" + cancelFirst);
      await page.waitForFunction(() => document.querySelector("main form").inert === false);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(() => window.posts.length), previousPosts,
        "Failed replacement must never generate feedback for the earlier draft");
      assert.equal(loginWasOffered, false, "Replacement invalidates the old sign-in prompt");
      assert.equal(await resume.inputValue(), fixture, "Retain earlier draft for recovery");
      assert.equal(await page.getByText("No text layer").isVisible(), true);

      await atsFile.setInputFiles(file("corrected.pdf", "application/pdf"));
      await page.getByText(/Loaded corrected\.pdf/).waitFor();
      await checkDraft(corrected);
      await click("Generate ATS Resume");
      await page.getByText("Fictional retry result").waitFor();
      assert.equal(await page.evaluate(() => window.posts.length), previousPosts + 1);
      assert.equal(await page.evaluate(() => window.submitted.resumeText), corrected);
    }

    // If the file event was already queued when the sign-in dialog opened,
    // finishing authentication still must not submit a superseded draft.
    await changeUser(null);
    await click("Clear both drafts");
    await click("Paste / edit text");
    await resume.fill("Earlier Demo built a fictional SQL dashboard and documented the results for a campus project.");
    await jd.fill("s".repeat(40));
    await click("Generate ATS Resume");
    await click("Continue with GitHub");
    await page.waitForFunction(() => !!window.finishLogin);
    const beforeReplacement = await page.evaluate(() => window.posts.length);
    await atsFile.setInputFiles(file("corrected.pdf", "application/pdf"));
    await page.getByText(/Loaded corrected\.pdf/).waitFor();
    await page.evaluate(() => window.finishLogin());
    await changeUser("replacement-during-login");
    await page.waitForFunction(() => document.querySelector("main form").inert === false);
    assert.equal(await page.evaluate(() => window.posts.length), beforeReplacement);
    await click("Generate ATS Resume");
    await page.getByText("Fictional retry result").waitFor();
    assert.equal(await page.evaluate(() => window.submitted.resumeText),
      "Corrected Demo built a fictional Java timetable and used SQL queries to check for conflicts.");

    await click("Clear both drafts");
    await click("Paste / edit text");
    await jd.fill("j".repeat(40));
    await page.evaluate(() => { window.fetch = window.testFetch; });

    // An earlier response arriving after an edit must not restore its score.
    await resume.fill(fictional + " Updated");
    await page.evaluate(() => {
      window.fetch = (url, opts) => new Promise(resolve => {
        window.finishTailor = () => resolve(window.testFetch(url, opts));
      });
    });
    await click("Generate ATS Resume");
    await page.waitForFunction(() => !!window.finishTailor);
    await resume.fill(fictional);
    await page.evaluate(() => window.finishTailor());
    await page.getByRole("button", { name: "Generate ATS Resume" }).waitFor();
    await checkDraft(fictional);
    // A file chosen while Tailor is waiting for a token supersedes that request.
    // The earlier draft remains available when the new file cannot be loaded.
    for (const replacement of ["valid", "unreadable", "wrong-format"]) {
      await page.evaluate(() => {
        const token = window.viewer.getIdToken;
        delete window.releaseTailorToken;
        delete window.releaseReplacement;
        window.viewer.getIdToken = () => {
          window.viewer.getIdToken = token;
          return new Promise(resolve => { window.releaseTailorToken = () => resolve("fixture"); });
        };
        window.fetch = (url, opts) => url === "/api/resume/extract"
          ? new Promise(resolve => { window.releaseReplacement = () => resolve(window.testFetch(url, opts)); })
          : window.testFetch(url, opts);
      });
      const beforeSelection = await page.evaluate(() => window.posts.length);
      await click("Generate ATS Resume");
      await page.waitForFunction(() => !!window.releaseTailorToken);
      const atsUpload = page.locator("section[aria-label='ATS CV Engine'] input[type=file]");
      await atsUpload.setInputFiles(replacement === "wrong-format"
        ? file("replacement.txt", "text/plain")
        : file(replacement === "valid" ? "demo.pdf" : "scan.pdf", "application/pdf"));
      if (replacement !== "wrong-format") await page.waitForFunction(() => !!window.releaseReplacement);
      await page.evaluate(async () => {
        window.releaseTailorToken();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      if (await page.evaluate(() => window.posts.length) !== beforeSelection) {
        replacementFailures.push({ width, replacement });
      }
      if (replacement !== "wrong-format") await page.evaluate(() => window.releaseReplacement());
      await page.getByRole("button", { name: "Generate ATS Resume" }).waitFor();
      assert.equal(await resume.inputValue(), replacement === "valid" ? "Fictional replacement CV" : fictional);
      assert.equal(await jd.inputValue(), "j".repeat(40));
      await resume.fill(fictional);
    }
    // A read started before tailoring must not restore a spent run or hide a pass.
    for (const hasPass of [false, true]) {
      await page.evaluate(entitled => {
        delete window.releaseOldEntitlement;
        window.fetch = async (url, opts) => {
          if (url === "/api/resume/tailor" && opts.method === "GET") {
            return new Promise(resolve => {
              window.releaseOldEntitlement = () => resolve(Response.json({
                signedIn: true, entitled: false, planIds: [], freeRemaining: 1,
              }));
            });
          }
          const response = await window.testFetch(url, opts);
          if (url === "/api/resume/tailor" && opts.method === "POST") {
            return Response.json({
              ...await response.json(),
              entitlement: {
                signedIn: true, entitled, planIds: entitled ? ["ats-pro"] : [], freeRemaining: 0,
              },
            });
          }
          return response;
        };
      }, hasPass);
      await changeUser(hasPass ? "status-pass" : "status-free");
      await page.waitForFunction(() => typeof window.releaseOldEntitlement === "function");
      await click("Paste / edit text");
      await resume.fill(fictional);
      await jd.fill("j".repeat(40));
      await click("Generate ATS Resume");
      const currentStatus = page.getByText(hasPass ? /Pass active/ : /Free JD runs remaining: 0/);
      await currentStatus.waitFor();
      await page.evaluate(async () => {
        window.releaseOldEntitlement();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.equal(await currentStatus.isVisible(), true, "An old response replaced the latest ATS status");
    }

    await changeUser("roast-replacement");
    await tab(/Quick PDF/);
    const feedback = page.getByText("Fictional feedback", { exact: true });
    const scoreCard = page.getByRole("button", { name: "Download score-only card" });
    await upload.setInputFiles(file("earlier.pdf", "application/pdf"));
    await click("Roast my resume");
    await feedback.waitFor();
    await upload.setInputFiles(file("invalid.txt", "text/plain"));
    assert.equal(await feedback.isVisible(), true, "Invalid replacement must preserve earlier feedback");
    await upload.setInputFiles(file("current.pdf", "application/pdf"));
    assert.equal(await feedback.count(), 0, "A replacement PDF inherited earlier feedback");
    assert.equal(await scoreCard.count(), 0);

    for (const succeed of [true, false]) {
      await page.evaluate(() => {
        window.finishRoast = null;
        window.deferRoast = true;
      });
      await click("Roast my resume");
      await page.waitForFunction(() => typeof window.finishRoast === "function");
      const replacement = succeed ? "newer.pdf" : "newest.pdf";
      await upload.setInputFiles(file(replacement, "application/pdf"));
      await page.evaluate(ok => {
        window.deferRoast = false;
        window.finishRoast(ok);
      }, succeed);
      await page.getByRole("button", { name: "Roast my resume" }).waitFor();
      assert.equal(await feedback.count(), 0, "A late response restored older feedback");
      assert.equal(await scoreCard.count(), 0);
      assert.equal(await page.getByText("Fictional old error").count(), 0);
      await page.getByText(replacement, { exact: true }).waitFor();
    }
    await click("Roast my resume");
    await feedback.waitFor();
    assert.equal(await page.evaluate(() => window.roastFileName), "newest.pdf");

    // Editing, clearing or hiding the JD invalidates results for the previous effective input.
    const oldJd = "SQL analyst to build bus route reports with queries and dashboards.";
    const newJd = "Java developer to design railway scheduling software and services.";
    const match = page.getByText("JD Signal Alignment", { exact: true });
    const oldAlignment = page.getByText("Demo alignment for " + oldJd, { exact: true });
    const clearFeedback = async () => {
      assert.equal(await feedback.count(), 0, "Quick Roast showed feedback for the previous JD");
      assert.equal(await match.count(), 0);
      assert.equal(await scoreCard.count(), 0);
      assert.equal(await page.getByText("Fictional old error").count(), 0);
    };
    const actions = [
      { nextJd: newJd, change: () => roastJD.fill(newJd) },
      { nextJd: null, change: () => roastJD.fill("") },
      { nextJd: null, change: () => click("Hide Job Description match") },
    ];
    for (const action of actions) {
      for (const response of ["completed", "late success", "late error"]) {
        if (!await roastJD.count()) await click("+ Target a specific JD (1 Free after sign-in)");
        await roastJD.fill(oldJd);
        if (response !== "completed") {
          await page.evaluate(() => {
            window.finishRoast = null;
            window.deferRoast = true;
          });
        }
        await click("Roast my resume");
        if (response === "completed") await oldAlignment.waitFor();
        else await page.waitForFunction(() => typeof window.finishRoast === "function");

        const postsBeforeEdit = await page.evaluate(() => window.posts.length);
        await action.change();
        if (response !== "completed") {
          await page.evaluate(ok => {
            window.deferRoast = false;
            window.finishRoast(ok);
          }, response === "late success");
          await page.getByRole("button", { name: "Roast my resume" }).waitFor();
        }
        await clearFeedback();
        assert.equal(await page.evaluate(() => window.posts.length), postsBeforeEdit, "JD change sent a second request");
        await page.getByText("newest.pdf", { exact: true }).waitFor();
        await click("Roast my resume");
        await feedback.waitFor();
        assert.equal(await page.evaluate(() => window.posts.length), postsBeforeEdit + 1);
        assert.equal(await page.evaluate(() => window.roastJd), action.nextJd);
        if (action.nextJd) await page.getByText("Demo alignment for " + action.nextJd, { exact: true }).waitFor();
        else assert.equal(await match.count(), 0);
      }
    }

    // Oversize feedback inputs stay editable and must never trigger sign-in or an assessment.
    await changeUser(null);
    await tab(/ATS CV/);
    await click("Clear both drafts");
    await click("Paste / edit text");
    const finalCv = fictional.padEnd(13_989, "x") + " FINALSKILL";
    const finalJd = "Seeking Java and SQL skills.".padEnd(7_992, "x") + " FINALJD";
    assert.equal(finalCv.length, 14_000);
    assert.equal(finalJd.length, 8_000);
    const postCount = await page.evaluate(() => window.posts.length);
    for (const field of ["resume", "jd"]) {
      const cv = field === "resume" ? finalCv + "x" : finalCv;
      const job = field === "jd" ? finalJd + "x" : finalJd;
      await resume.fill(cv);
      await jd.fill(job);
      await click("Generate ATS Resume");
      await page.getByRole("alert").filter({ hasText: field === "resume" ? "14,000" : "8,000" }).waitFor({ timeout: 3_000 });
      assert.equal(await page.getByRole("button", { name: "Continue with GitHub" }).count(), 0);
      assert.equal(await page.evaluate(() => window.posts.length), postCount);
      assert.equal(await resume.inputValue(), cv);
      assert.equal(await jd.inputValue(), job);
    }

    // Do not replace the draft with a partial response from an older extraction handler.
    await page.evaluate(text => {
      window.fetch = async (url, opts) => {
        if (url !== "/api/resume/extract") return window.testFetch(url, opts);
        const name = opts.body.get("file").name;
        const isPartial = name === "partial.pdf";
        return Response.json({ text, fileName: name, chars: text.length + Number(isPartial) });
      };
    }, finalCv + "x");
    await atsFile.setInputFiles(file("partial.pdf", "application/pdf"));
    await page.getByRole("alert").filter({ hasText: "complete résumé" }).waitFor({ timeout: 3_000 });
    assert.equal(await resume.inputValue(), finalCv);
    await atsFile.setInputFiles(file("full.pdf", "application/pdf"));
    await page.getByText(/Loaded full\.pdf/).waitFor();
    assert.equal(await page.getByText(/Ready to tailor/i).count(), 0);
    assert.equal(await resume.inputValue(), finalCv + "x");
    assert.equal(await jd.inputValue(), finalJd + "x");

    await resume.fill(finalCv);
    await jd.fill(finalJd);
    await click("Generate ATS Resume");
    await click("Continue with GitHub");
    await page.waitForFunction(() => !!window.finishLogin);
    await page.evaluate(() => window.finishLogin());
    await changeUser("length-check");
    await page.waitForFunction(count => window.posts.length === count + 1, postCount);
    assert.equal(await page.evaluate(() => window.submitted.resumeText), finalCv);
    assert.equal(await page.evaluate(() => window.submitted.jobDescription), finalJd);

    await changeUser(null);
    await tab(/Quick PDF/);
    await upload.setInputFiles(file("limits.pdf", "application/pdf"));
    await click("+ Target a specific JD (1 Free after sign-in)");
    const roastAtLimit = finalJd.slice(0, 5_992) + " FINALJD";
    await roastJD.fill(roastAtLimit + "x");
    const roastAlert = page.getByRole("alert").filter({ hasText: "6,000" });
    await roastAlert.waitFor({ timeout: 3_000 });
    assert.equal(await page.getByRole("button", { name: "Continue with GitHub" }).count(), 0);
    assert.equal(await page.evaluate(() => window.posts.length), postCount + 1);
    await changeUser("roast-length-check");
    await click("Roast my resume");
    assert.equal(await page.evaluate(() => window.posts.length), postCount + 1);
    assert.equal(await roastJD.inputValue(), roastAtLimit + "x");
    await page.getByText("limits.pdf", { exact: true }).waitFor();
    await roastJD.fill(roastAtLimit);
    await click("Roast my resume");
    await feedback.waitFor();
    assert.equal(await page.evaluate(() => window.roastJd), roastAtLimit);
    assert.equal(await page.evaluate(() => window.posts.length), postCount + 2);
    // A file picker opened before sign-in can complete while the form is inert.
    // A new selection supersedes the pending request even if that selection fails validation.
    for (const valid of [true, false]) {
      await changeUser(null);
      await click("Clear both drafts");
      await upload.setInputFiles(file("earlier-login.pdf", "application/pdf"));
      await click("+ Target a specific JD (1 Free after sign-in)");
      const target = "SQL ".repeat(9) + "work";
      await roastJD.fill(target);
      await page.evaluate(() => { delete window.finishLogin; });
      await click("Continue with GitHub");
      await page.waitForFunction(() => typeof window.finishLogin === "function");
      const previousPosts = await page.evaluate(() => window.posts.length);
      const selected = valid ? "replacement-login.pdf" : "rejected-login.txt";
      await upload.setInputFiles(file(selected, valid ? "application/pdf" : "text/plain"));
      const retained = valid ? selected : "earlier-login.pdf";
      await page.getByText(retained, { exact: true }).waitFor();
      const user = "roast-after-replacement-" + valid;
      if (width === 375) {
        await changeUser(user);
        await page.evaluate(() => window.finishLogin());
      } else {
        await page.evaluate(() => window.finishLogin());
        await changeUser(user);
      }
      await page.waitForFunction(() => !document.querySelector("section[aria-label='Resume Roaster'] form").inert);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(() => window.posts.length), previousPosts,
        "File selection during sign-in must cancel automatic Quick Roast submission");
      assert.equal(await roastJD.inputValue(), target);
      if (!valid) await page.getByRole("alert").filter({ hasText: "Upload a text-based PDF" }).waitFor();
      await click("Roast my resume");
      await feedback.waitFor();
      assert.equal(await page.evaluate(() => window.posts.length), previousPosts + 1);
      assert.equal(await page.evaluate(() => window.roastFileName), retained);
      assert.equal(await page.evaluate(() => window.roastJd), target);
    }
    await page.close();
    console.log("PASS studio draft lifecycle and input limits at", width);
  }
  assert.deepEqual(replacementFailures, [], "A replaced draft must send no Tailor request");
} finally {
  await browser.close();
}

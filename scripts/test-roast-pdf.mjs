// Node 22.15+ with type stripping or Node 24: node --test scripts/test-roast-pdf.mjs
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import test from "node:test";

const service = new URL("../apps/web/src/lib/server/v2/roasts.ts", import.meta.url);
const { PDFDocument } = createRequire(service)("pdf-lib");
const storeURL = "mock:roast-store";
// Substitute only the service boundary. Use real PDFs, parser, validation and schema.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === storeURL || (specifier === "../v2-store.ts" && context.parentURL === service.href)) {
      return { url: storeURL, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url !== storeURL) return next(url, context);
    return { format: "module", shortCircuit: true, source: `
      export class V2Error extends Error {
        constructor(message, status) { super(message); this.status = status; }
      }
      export const calls = [], store = {};
      export const getV2Profile = async () => ({});
      export const hasActivePass = async () => false;
      export function digest(value) { calls.push(["digest", value]); return "mock-key"; }
      export async function rpc(name, args) {
        if (name === "v2_hit_ip_bucket") return true;
        calls.push([name, args.p_success]);
        return { id: "fictional", acquired: true };
      }
      export async function modelJson(prompt) {
        calls.push(["model", JSON.parse(prompt.split("RESUME_DATA: ").at(-1))]);
        return { verdict: "Fictional test result", score: 50, roleTag: "Demo",
          weakBullets: [], rewrites: [], fixes: ["Add details"] };
      }
    ` };
  },
});
const { executeRoast } = await import(service.href);
const { calls } = await import(storeURL);
hooks.deregister();

async function roast(pages) {
  calls.length = 0;
  const pdf = await PDFDocument.create();
  for (const text of pages) {
    const page = pdf.addPage();
    if (text) page.drawText(text, { size: 7, x: 20, y: 700 });
    else page.drawRectangle({ x: 10, y: 10, width: 50, height: 50 });
  }
  const form = new FormData();
  form.set("file", new File([await pdf.save()], "fixture.pdf", { type: "application/pdf" }));
  return executeRoast({ headers: new Headers(), formData: async () => form }, "mock-user");
}

const resume = "Fictional project ".padEnd(100, "x");
for (const pages of [
  ...Array.from({ length: 8 }, (_, i) => Array(i + 1).fill("")),
  [resume.slice(0, 99)],
  [resume.slice(0, 50), resume.slice(50, 99)],
  Array(9).fill(resume),
]) {
  test(`reject ${pages.length} page(s) with ${pages.join("").length} characters before spending an attempt`, async () => {
    await assert.rejects(roast(pages), error => error.status === 400 && /100 characters/.test(error.message));
    assert.deepEqual(calls, []);
  });
}

for (const pages of [[resume], [resume.slice(0, 50), resume.slice(50)], [resume, "Second project"]]) {
  test(`hash and send only learner text from ${pages.length} page(s), ${pages.join("").length} characters`, async () => {
    await roast(pages);
    assert.deepEqual(calls.map(([name]) => name), ["digest", "v2_reserve_job", "model", "v2_finish_job"]);
    assert.ok(calls[0][1].startsWith(pages.join(" ") + ":en:"));
    assert.equal(calls[2][1].replace(/\s+/g, " ").trim(), pages.join(" "));
    assert.equal(calls[3][1], true);
  });
}

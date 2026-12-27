// Node 22.15+ or 24. Use real parsers and handlers with fictional identities, storage and model responses.
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import test from "node:test";


const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { PDFDocument } = require("pdf-lib");
const { PDFParse } = require("pdf-parse");
const JSZip = createRequire(require.resolve("mammoth"))("jszip");
const root = new URL("../apps/web/src/", import.meta.url);
const alias = (name) => new URL(name.replace(/^@\//, "") + ".ts", root).href;

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/server") return { url: "mock:next", shortCircuit: true };
    if (specifier === "@/lib/server/v2-store" || specifier === "../v2-store.ts") return { url: "mock:store", shortCircuit: true };
    if (specifier === "@/lib/server/auth-guard") return { url: "mock:auth", shortCircuit: true };
    if (specifier.startsWith("@/")) return { url: alias(specifier), shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "mock:next") return { format: "module", shortCircuit: true, source: `
      export class NextRequest {}
      export const NextResponse={ json: (data, options) => Response.json(data, options) };
    ` };
    if (url === "mock:auth") return { format: "module", shortCircuit: true, source: `
      export class AuthenticationError extends Error {}
      export async function requireAuth(headers) {
        const uid=headers.get("x-fixture");
        if(!uid) throw new AuthenticationError();
        return {uid};
      }
      export const extractViewerFromHeaders=requireAuth;
    ` };
    if (url === "mock:store") return { format: "module", shortCircuit: true, source: `
      export class V2Error extends Error {constructor(message,status){super(message);this.status=status;}}
      export const calls=[];
      export const hasSupabaseEnv=()=>true;
      export const digest=(value)=>"fixture:"+value;
      export const eq=encodeURIComponent;
      export const listActiveGrants=async()=>[];
      export const store=async()=>[];
      export const getV2Profile=async()=>({});
      export const hasActivePass=async()=>false;
      export async function rpc(name,args) {
        if(name==="v2_hit_ip_bucket") return true;
        calls.push([name,args.p_success]);
        return {id:"fixture-job",status:"pending",acquired:true};
      }
      export async function modelJson(prompt) {
        calls.push(["roast-model",prompt]);
        return {verdict:"Fictional test result",score:50,roleTag:"Demo",weakBullets:[],rewrites:[],fixes:["Add details"]};
      }
    ` };
    return next(url, context);
  }
});

const { calls } = await import("mock:store");
const { POST: extract } = await import(alias("@/app/api/resume/extract/route"));
const { POST: tailor } = await import(alias("@/app/api/resume/tailor/route"));
const { tailorResumeWithAi } = await import(alias("@/lib/server/resume/tailor-service"));
const { executeRoast } = await import(alias("@/lib/server/v2/roasts"));
hooks.deregister();

process.env.GEMINI_API_KEY = "fixture-only";
const tailResult = {
  atsScoreBefore: 40, atsScoreAfter: 50, matchedKeywords: ["Java"], missingKeywords: [],
  topFixes: ["Keep details visible"],
  resume: {
    header: { fullName: "Mira Demo", email: "mira@example.invalid" },
    education: [], experience: [], projects: [], skills: [{ category: "Skills", items: ["Java"] }]
  }
};
globalThis.fetch = async (url, options) => {
  assert.ok(String(url).startsWith("https://generativelanguage.googleapis.com/"));
  const prompt = JSON.parse(options.body).contents[0].parts[0].text;
  calls.push(["tailor-model", prompt]);
  return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(tailResult) }] } }] });
};

const textAt = (length, word = "FINAL-SKILL") => "Mira Demo mira@example.invalid Java fictional library ".padEnd(length - word.length, "x") + word;

async function makeDocx(text) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml", '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' + text + "</w:t></w:r></w:p></w:body></w:document>");
  return new File([await zip.generateAsync({ type: "uint8array" })], "fictional.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

async function makePdf(lines) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < lines.length; i += 48) {
    const page = pdf.addPage();
    lines.slice(i, i + 48).forEach((line, j) => page.drawText(line, { x: 20, y: 750 - j * 14, size: 8 }));
  }
  return new File([await pdf.save()], "fictional.pdf", { type: "application/pdf" });
}

function fileRequest(file, jd) {
  const form = new FormData();
  form.set("file", file);
  if (jd !== undefined) form.set("jd", jd);
  return { headers: new Headers(), formData: async () => form };
}

for (const n of [15000, 15001, 40000, 40001]) test("DOCX extraction length " + n, async () => {
  const input = textAt(n);
  const res = await extract(fileRequest(await makeDocx(input)));
  const json = await res.json();
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  if (n > 40000) {
    assert.equal(res.status, 422);
    assert.match(json.message, /40,000/);
    assert.equal("text" in json, false);
  } else {
    assert.equal(res.status, 200);
    assert.equal(json.chars, n);
    assert.equal(json.text.length, n);
    assert.equal(json.text, input);
  }
});

for (const lines of [200, 550]) test("PDF extraction " + lines + " lines", async () => {
  const file = await makePdf(Array.from({ length: lines }, (_, i) => i === lines - 1 ? "FINAL-SKILL" : "Fictional Java library text " + "x".repeat(60)));
  const parser = new PDFParse({ data: new Uint8Array(await file.arrayBuffer()) });
  const expected = (await parser.getText()).text.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
  await parser.destroy();
  assert.ok(expected.length > 15000);
  assert.equal(expected.length > 40000, lines === 550);
  const res = await extract(fileRequest(file));
  const json = await res.json();
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  if (expected.length > 40000) {
    assert.equal(res.status, 422);
    assert.match(json.message, /40,000/);
  } else {
    assert.equal(res.status, 200);
    assert.equal(json.text.length, expected.length);
    assert.equal(json.text, expected);
    assert.equal(json.chars, expected.length);
    assert.ok(json.text.includes("FINAL-SKILL"));
  }
});

function tailorRequest(resLen, jdLen, auth = true) {
  const input = { resumeText: textAt(resLen), jobDescription: textAt(jdLen, "FINAL-JD"), targetRole: "backend" };
  return { input, req: { headers: new Headers(auth ? { "x-fixture": "fictional-uid" } : {}), json: async () => input } };
}

for (const [resumeLen, jdLen] of [[14000, 8000], [14001, 8000], [14000, 8001], [40000, 12000]]) {
  test("Tailor boundary " + resumeLen + "/" + jdLen, async () => {
    calls.length = 0;
    const { input, req } = tailorRequest(resumeLen, jdLen);
    const res = await tailor(req);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    if (resumeLen > 14000 || jdLen > 8000) {
      assert.equal(res.status, 400);
      assert.deepEqual(calls, []);
      assert.match((await res.json()).message, /14,000|8,000/);
    } else {
      assert.equal(res.status, 200);
      const prompt = calls.find((x) => x[0] === "tailor-model")?.[1];
      assert.equal(JSON.parse(prompt.match(/JOB_DESCRIPTION_DATA: (.*)\nRESUME_DATA:/)[1]), input.jobDescription);
      assert.equal(JSON.parse(prompt.split("\nRESUME_DATA: ").at(-1)), input.resumeText);
    }
  });
}
test("Tailor rejects guests before processing", async () => {
  calls.length = 0;
  const res = await tailor(tailorRequest(14000, 8000, false).req);
  assert.equal(res.status, 401);
  assert.deepEqual(calls, []);
});

for (const n of [6000, 6001, 8000]) test("Roast JD boundary " + n, async () => {
  const file = await makePdf(["Fictional Java library project. ".repeat(4)]);
  const jd = textAt(n, "FINAL-JD");
  calls.length = 0;
  if (n > 6000) {
    await assert.rejects(executeRoast(fileRequest(file, jd), "fictional-uid"), (e) => e.status === 400 && /6,000/.test(e.message));
    assert.deepEqual(calls, []);
  } else {
    await executeRoast(fileRequest(file, jd), "fictional-uid");
    const prompt = calls.find((x) => x[0] === "roast-model")?.[1];
    assert.ok(prompt.includes("JD_DATA: " + JSON.stringify(jd) + " RESUME_DATA:"));
  }
});

for (const [resumeLen, jdLen] of [[14001, 8000], [14000, 8001]]) test("service boundary " + resumeLen + "/" + jdLen, async () => {
  calls.length = 0;
  const { input } = tailorRequest(resumeLen, jdLen);
  await assert.rejects(tailorResumeWithAi("fictional-uid", input), (e) => e.status === 400 && /14,000|8,000/.test(e.message));
  assert.deepEqual(calls, []);
});

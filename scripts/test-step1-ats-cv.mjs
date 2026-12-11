#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { PDFParse } from "pdf-parse";
import ts from "typescript";
import { escapeLatex, generateResumeLatex } from "../apps/web/src/lib/resume/latex.ts";
import { renderResumeDocxBuffer } from "../apps/web/src/lib/resume/docx.ts";
import {
  SAMPLE_PREVIEW_RESUME,
  TailorResponseSchema,
  TEMPLATE_OPTIONS,
} from "../apps/web/src/lib/resume/schema.ts";

console.log("================================================================================");
console.log("       STEP 1 VERIFICATION: ATS CV ENGINE (LATEX / TEXT PDF / ZERO-TABLE DOCX)  ");
console.log("================================================================================");

// 1. escapeLatex checks for all required torture inputs
assert.equal(escapeLatex("C++"), "C++");
assert.equal(escapeLatex("C#"), "C\\#");
assert.equal(escapeLatex("99.9%"), "99.9\\%");
assert.equal(escapeLatex("AT&T"), "AT\\&T");
assert.equal(escapeLatex("user_id"), "user\\_id");
assert.equal(escapeLatex("$10k"), "\\$10k");
assert.equal(
  escapeLatex("\\ {a} ~ ^"),
  "\\textbackslash{} \\{a\\} \\textasciitilde{} \\textasciicircum{}"
);
console.log("[PASS] escapeLatex handles C++, C#, 99.9%, AT&T, user_id, $10k, \\, {}, ~, ^");

// 2. LaTeX exporter across all 3 templates (zero tables, 0.5in margins, \hfill dates)
const tortureResume = structuredClone(SAMPLE_PREVIEW_RESUME);
tortureResume.skills = [
  { category: "Systems & Data", items: ["C++", "C#", "AT&T Tooling", "user_id Indexing"] },
];
tortureResume.experience[0].bullets[0] =
  "Maintained 99.9% API uptime and trimmed $10k infra waste using user_id shard keys.";

for (const tpl of TEMPLATE_OPTIONS) {
  const tex = generateResumeLatex(tortureResume, tpl.id);
  assert.ok(tex.includes("margin=0.5in"), `${tpl.id} sets 0.5in margins`);
  assert.ok(tex.includes("\\hfill"), `${tpl.id} uses \\hfill right-aligned dates`);
  assert.ok(!tex.includes("\\begin{tabular}"), `${tpl.id} avoids layout tables`);
  assert.ok(tex.includes("99.9\\%"), `${tpl.id} escapes percentage`);
  assert.ok(tex.includes("\\$10k"), `${tpl.id} escapes dollar sign`);
  assert.ok(tex.includes("AT\\&T"), `${tpl.id} escapes ampersand`);
  assert.ok(tex.includes("C\\#"), `${tpl.id} escapes hash`);
  assert.ok(tex.includes("user\\_id"), `${tpl.id} escapes underscore`);
}
console.log("[PASS] LaTeX exporter generates parser-safe Overleaf .tex across all 3 templates");

// 3. DOCX exporter check: native Heading styles, bottom borders, right-aligned TabStops, ZERO tables
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "codeorbit-step1-"));
try {
  for (const tpl of TEMPLATE_OPTIONS) {
    const docxBuf = await renderResumeDocxBuffer(tortureResume, tpl.id);
    assert.ok(docxBuf instanceof Uint8Array && docxBuf.length > 2000, `${tpl.id} DOCX non-empty`);
    assert.equal(docxBuf[0], 0x50);
    assert.equal(docxBuf[1], 0x4b);

    const docxFile = path.join(tmpDir, `${tpl.id}.docx`);
    fs.writeFileSync(docxFile, docxBuf);
    const xml = execFileSync("unzip", ["-p", docxFile, "word/document.xml"], {
      encoding: "utf8",
    });

    assert.ok(!xml.includes("<w:tbl"), `${tpl.id} DOCX contains ZERO layout tables (<w:tbl)`);
    assert.ok(
      !xml.includes("<w:txbxContent"),
      `${tpl.id} DOCX contains ZERO text boxes (<w:txbxContent)`
    );
    assert.ok(xml.includes('w:val="right"'), `${tpl.id} DOCX uses right-aligned TabStop`);
    assert.ok(xml.includes("<w:bottom "), `${tpl.id} DOCX uses BorderStyle.SINGLE bottom rules`);
    assert.ok(xml.includes("Heading2"), `${tpl.id} DOCX uses native Word Heading styles`);
    assert.ok(xml.includes("Candidate Name"), `${tpl.id} DOCX includes candidate name`);
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
console.log("[PASS] DOCX exporter contains 0 layout tables/textboxes, uses right TabStops & Heading styles");

// 4. Vector Text-Layer PDF exporter check across all 3 templates using pdf-parse
function loadPdfRendererModule() {
  const pdfPath = path.resolve(process.cwd(), "apps/web/src/lib/resume/pdf.tsx");
  const source = fs.readFileSync(pdfPath, "utf8");
  const out = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const localRequire = createRequire(pdfPath);
  const fn = new Function("require", "module", "exports", out.outputText);
  fn(localRequire, mod, mod.exports);
  return mod.exports;
}

const { renderResumePdfBuffer } = loadPdfRendererModule();
for (const tpl of TEMPLATE_OPTIONS) {
  const pdfBuf = await renderResumePdfBuffer(tortureResume, tpl.id);
  assert.ok(pdfBuf instanceof Uint8Array && pdfBuf.length > 1500, `${tpl.id} PDF non-empty`);
  assert.equal(
    Buffer.from(pdfBuf.subarray(0, 5)).toString("ascii"),
    "%PDF-",
    `${tpl.id} starts with %PDF-`
  );

  const parser = new PDFParse({ data: pdfBuf });
  try {
    const parsed = await parser.getText();
    assert.ok(parsed.text.includes("Candidate Name"), `${tpl.id} PDF text contains name`);
    assert.ok(
      parsed.text.includes("Deterministic Ledger Engine"),
      `${tpl.id} PDF text contains project title`
    );
    assert.ok(
      parsed.text.includes("99.9%"),
      `${tpl.id} PDF text preserves selectable metric characters`
    );
  } finally {
    await parser.destroy().catch(() => null);
  }
}
console.log("[PASS] Vector PDF exporter produces 100% text-selectable PDFs across all 3 templates");

// 5. Strict schema + zero-hallucination validator checks
function loadTailorService() {
  const svcPath = path.resolve(process.cwd(), "apps/web/src/lib/server/resume/tailor-service.ts");
  const source = fs.readFileSync(svcPath, "utf8");
  const out = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const baseRequire = createRequire(svcPath);
  const customRequire = (spec) => {
    if (spec.startsWith("@/")) {
      const rel = spec.slice(2);
      const candidates = [
        path.resolve(process.cwd(), "apps/web/src", `${rel}.ts`),
        path.resolve(process.cwd(), "apps/web/src", rel, "index.ts"),
      ];
      for (const cand of candidates) {
        if (fs.existsSync(cand)) return baseRequire(cand);
      }
    }
    return baseRequire(spec);
  };
  const fn = new Function("require", "module", "exports", out.outputText);
  fn(customRequire, mod, mod.exports);
  return mod.exports;
}

const { validateZeroHallucination } = loadTailorService();
const validTailored = TailorResponseSchema.parse({
  atsScoreBefore: 55,
  atsScoreAfter: 86,
  matchedKeywords: ["TypeScript", "PostgreSQL"],
  missingKeywords: ["Kubernetes"],
  topFixes: ["Highlighted idempotency design first under internship bullets."],
  resume: tortureResume,
});
validateZeroHallucination(
  "Candidate built ledger keeping 99.9% uptime and saving $10k via user_id sharding.",
  validTailored
);

const hallucinated = structuredClone(validTailored);
hallucinated.resume.experience[0].bullets[0] = "Reduced latency by 73% for 50000 users.";
assert.throws(
  () =>
    validateZeroHallucination(
      "Built Node REST service with PostgreSQL integration tests.",
      hallucinated
    ),
  /unverified metric/i,
  "Rejects hallucinated percentage metrics absent from source resumeText"
);
console.log("[PASS] Schema validation + anti-hallucination metric guard verified");

// 6. Zero-break file boundary check against main UI/API guardrails
const middlewareCode = fs.readFileSync(
  path.resolve(process.cwd(), "apps/web/src/middleware.ts"),
  "utf8"
);
assert.ok(middlewareCode.includes('"/api/resume/"'), "Middleware allows /api/resume/* endpoints");
assert.ok(middlewareCode.includes("410"), "Middleware still retires legacy V1 AI endpoints with 410");

const topbarCode = fs.readFileSync(
  path.resolve(process.cwd(), "apps/web/src/components/layout/topbar.tsx"),
  "utf8"
);
assert.ok(
  ["Resume", "Practice", "Readiness", "Compete"].every((lbl) => topbarCode.includes(lbl)),
  "Student topbar has Resume | Practice | Readiness | Compete"
);
console.log("[PASS] Middleware 410 isolation and student topbar contract verified");

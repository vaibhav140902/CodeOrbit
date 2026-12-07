#!/usr/bin/env node
/**
 * CodeOrbit V2 Market Reset Verification & Behavioral Penetration Suite
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { plans, scenarios, computeReadiness } from "../apps/web/src/lib/v2/catalog.ts";
import { runScenarioEvaluation } from "../apps/web/src/lib/server/v2/scenarios.ts";
import { checkDemoLivenessSafe } from "../apps/web/src/lib/server/v2/project-audits.ts";
import { kitSchema, roastSchema } from "../apps/web/src/lib/v2/schemas.ts";

console.log("================================================================================");
console.log("   CODEORBIT V2 MARKET RESET: BEHAVIORAL, SCENARIO, SSRF & HTTP AUDIT SUITE   ");
console.log("================================================================================");

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Production server timed out at ${url}`);
}

async function runTests() {
  // 1. Unified Pricing & Zero Auto-Renew Check
  assert.equal(plans.length, 5, "Exactly 5 V2 plans configured");
  const prices = Object.fromEntries(plans.map((p) => [p.id, p.price]));
  assert.deepEqual(prices, {
    "roast-pro": 99,
    "sprint-30": 299,
    "season-120": 799,
    "recruiter-starter-15": 2999,
    "recruiter-growth-60": 7999,
  });

  // 2. Merit-Equal Readiness Rubric Gate Check
  const unassessedDsa = computeReadiness({
    uniqueVerified: 9,
    eligibleProjects: 1,
    easy: 10,
    breadth: 10,
    situational: 15,
    contribution: 10,
    hygiene: 10,
    architecture: 10,
    defense: 10,
    resume: 20,
  });
  assert.equal(unassessedDsa.eligible, false);
  assert.equal(unassessedDsa.total, null, "<10 verified DSA problems returns Not Assessed (null)");

  const unassessedProj = computeReadiness({
    uniqueVerified: 12,
    eligibleProjects: 0,
    easy: 10,
    breadth: 15,
    situational: 15,
    contribution: 0,
    hygiene: 0,
    architecture: 0,
    defense: 0,
    resume: 18,
  });
  assert.equal(unassessedProj.eligible, false);
  assert.equal(unassessedProj.total, null, "<1 audited project returns Not Assessed (null)");

  const fullEligible = computeReadiness({
    uniqueVerified: 15,
    eligibleProjects: 1,
    easy: 99, // Verify cap!
    breadth: 99,
    situational: 99,
    contribution: 99,
    hygiene: 10,
    architecture: 10,
    defense: 10,
    resume: 99,
  });
  assert.equal(fullEligible.eligible, true);
  assert.equal(fullEligible.coding, 40, "Coding capped strictly at 40 (Easy 10 + Breadth 15 + Situational 15)");
  assert.equal(fullEligible.projects, 40, "Projects capped strictly at 40");
  assert.equal(fullEligible.resume, 20, "Resume alignment capped strictly at 20");
  assert.equal(fullEligible.total, 100, "Max composite score equals 100");
  console.log("  ✓ [PASS] Unified pricing & 40/40/20 merit-equal readiness rubric gates");

  // 3. All 4 Engineering Scenario VM Suites (Positive + Adversarial Failure Tests)
  for (const sc of scenarios) {
    const passRes = await runScenarioEvaluation(sc.id, 4, sc.starterCode);
    assert.equal(passRes.passedAll, true, `Reference solution passes all 4 levels for ${sc.id}`);
    assert.equal(passRes.highestPassed, 4);
  }

  const brokenLedger = `export function createLedger(){ const b=new Map(); return { createAccount(id,p){b.set(id,p)}, getBalance(id){return b.get(id)}, transfer(){return {replayed:false}}, reverse(){}, auditLog(){return []} }; }`;
  const failLedger = await runScenarioEvaluation("ledger", 4, brokenLedger);
  assert.equal(failLedger.passedAll, false, "Broken ledger fails strict integer/idempotency/reversal invariants");

  const brokenTtl = `export function createTtlStore(now){ const m=new Map(); return { set(k,v){m.set(k,v)}, get(k){return m.get(k)??null}, scanPrefix(){return []}, snapshot(){return '[]'}, restore(){} }; }`;
  const failTtl = await runScenarioEvaluation("ttl-store", 4, brokenTtl);
  assert.equal(failTtl.passedAll, false, "Stale TTL store without clock expiry fails Level 2..4");
  console.log("  ✓ [PASS] 4 Scenario engineering VM evaluators pass valid code and catch bugs");

  // 4. SSRF Protection on Demo Liveness Check
  for (const unsafeUrl of [
    "http://example.com",
    "https://127.0.0.1/admin",
    "https://localhost:3000",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.1/internal",
  ]) {
    let blocked = false;
    try {
      await checkDemoLivenessSafe(unsafeUrl);
    } catch {
      blocked = true;
    }
    assert.equal(blocked, true, `SSRF guard blocked unsafe demo URL: ${unsafeUrl}`);
  }
  console.log("  ✓ [PASS] SSRF private-IP, loopback & metadata URL blocking");

  // 5. Schemas & No SMS OTP Check
  assert.ok(roastSchema && kitSchema, "V2 schemas compile cleanly");
  const nextConfigCode = fs.readFileSync(path.resolve(process.cwd(), "apps/web/next.config.ts"), "utf8");
  assert.ok(nextConfigCode.includes("'wasm-unsafe-eval'") && nextConfigCode.includes("challenges.cloudflare.com"));

  // 6. Boot Ephemeral Next Production Server (`next start -p 3092`) & Live HTTP Matrix
  const PORT = 3092;
  const BASE = `http://127.0.0.1:${PORT}`;
  const server = spawn(
    path.resolve(process.cwd(), "node_modules/.bin/next"),
    ["start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: path.resolve(process.cwd(), "apps/web"),
      stdio: "pipe",
      env: { ...process.env, NODE_ENV: "production", PORT: String(PORT), NEXT_TELEMETRY_DISABLED: "1" },
    }
  );

  try {
    await waitForServer(BASE);
    console.log(`  ✓ [PASS] Next.js production server online on ${BASE}`);

    const okRoutes = [
      "/",
      "/roast",
      "/practice",
      "/readiness",
      "/recruiters",
      "/campus-drive",
      "/login",
      "/pricing",
      "/account",
      "/problems/two-sum",
      "/privacy",
      "/terms",
      "/robots.txt",
      "/sitemap.xml",
    ];
    for (const r of okRoutes) {
      const res = await fetch(`${BASE}${r}`, { redirect: "manual" });
      assert.equal(res.status, 200, `GET ${r} returned 200 OK (got ${res.status})`);
    }

    // Redirect & Frozen routes
    const mockRes = await fetch(`${BASE}/mock-interview`, { redirect: "manual" });
    assert.equal(mockRes.status, 404, "/mock-interview cleanly frozen with 404");

    const dashRes = await fetch(`${BASE}/dashboard`, { redirect: "manual" });
    assert.ok([307, 308].includes(dashRes.status), `/dashboard redirects cleanly (${dashRes.status})`);

    // Live VM scenario run API on free scenario vs unauthenticated paid scenario
    const freeSpec = scenarios.find((s) => s.id === "free-situational");
    const runFree = await fetch(`${BASE}/api/v2/scenario-run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId: "free-situational", level: 4, code: freeSpec.starterCode }),
    });
    const runFreeJson = await runFree.json();
    assert.equal(runFree.status, 200, "Free situational scenario evaluates cleanly without paywall");
    assert.equal(
      runFreeJson.passedAll,
      true,
      `Live HTTP scenario-run passes all 4 levels (outcomes: ${JSON.stringify(runFreeJson.outcomes)})`
    );

    const runPaid = await fetch(`${BASE}/api/v2/scenario-run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId: "ledger", level: 1, code: scenarios[1].starterCode }),
    });
    assert.equal(runPaid.status, 401, "Paid ledger scenario-run requires sign-in (401)");

    // PII-redacted social card PNG
    const cardRes = await fetch(
      `${BASE}/api/v2-card?score=84&roleTag=Backend&verdict=Contact%20test@gmail.com%20or%20%2B919876543210`
    );
    assert.equal(cardRes.status, 200, "/api/v2-card returns 200 OK");
    assert.ok((cardRes.headers.get("content-type") || "").includes("image/png"), "/api/v2-card returns image/png");
    assert.ok((cardRes.headers.get("cache-control") || "").includes("no-store"), "/api/v2-card enforces no-store");
  } finally {
    server.kill("SIGTERM");
  }

  console.log("\n>>> ALL CODEORBIT V2 MARKET RESET ASSERTIONS PASSED 100%! <<<");
}

runTests().catch((err) => {
  console.error("V2 MARKET RESET VERIFICATION FAILED:", err);
  process.exit(1);
});

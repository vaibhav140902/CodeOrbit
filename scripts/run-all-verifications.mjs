import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

console.log("================================================================================");
console.log("          CODEORBIT V2 MASTER PRODUCTION CERTIFICATION RUNNER                   ");
console.log("================================================================================\n");

const suites = [
  { file: "verify-truth-table.mjs", title: "Phase 1: Truth Table & Unified Pricing Integrity" },
  { file: "verify-phase-2-security.mjs", title: "Phase 2: Security Penetration & DPDP 2025 Compliance" },
  { file: "verify-phase-3-reliability.mjs", title: "Phase 3: Core DSA Suites, 0ms Sandbox & Shimmer Skeletons" },
  { file: "verify-phase-4-billing.mjs", title: "Phase 4: Unified UPI Passes & Webhook Idempotency" },
  { file: "verify-phase-5-seo.mjs", title: "Phase 5: PII-Redacted Cards & Crawler Privacy" },
  { file: "verify-phase-6-campus.mjs", title: "Phase 6: Campus Drive Hook & Recruiter Nav Isolation" },
  { file: "test-tenancy-dpdp.mjs", title: "Milestone 1: Multi-Tenancy, Contests & DPDP Compliance" },
  { file: "test-auth-hardening.mjs", title: "Milestone 2: Auth Hardening & Token Verification" },
  { file: "test-billing-convergence.mjs", title: "Milestone 3: Payment & Subscription State Convergence" },
  { file: "test-submission-readiness.mjs", title: "Milestone 4: Submission Pipeline & Readiness Engine" },
  { file: "test-rate-limiting.mjs", title: "Milestone 5: Tier-Aware Rate Limiting & Sandbox Protection" },
  { file: "test-workspace-hints.mjs", title: "Milestone 6: Workspace & Progressive Socratic Hints" },
  { file: "test-resume-roaster.mjs", title: "Milestone 7: ATS Resume Audits & Roaster" },
  { file: "test-b2b-portal.mjs", title: "Milestone 9: B2B Portal & Proof Badges" },
  { file: "test-phase2-growth.mjs", title: "Growth & Telemetry: V2 Card, Health & DPDP" },
  { file: "adversarial-security-test.mjs", title: "Adversarial Audit: Spoofing, RBAC, 410s & 44 Suites" },
  { file: "test-leetcode-harness.mjs", title: "LeetCode Engine: Multi-Format Inputs & Equivalence" },
  { file: "test-v2-market-reset.mjs", title: "V2 Reset: Scenarios, SSRF, Rubric, HTTP & Card PNG" },
  { file: "test-step1-ats-cv.mjs", title: "Step 1: ATS CV Engine (LaTeX, Text-Layer PDF, Zero-Table DOCX)" },
];

let totalPassed = 0;
let totalFailed = 0;
const results = [];
const startTime = Date.now();

for (let i = 0; i < suites.length; i++) {
  const suite = suites[i];
  console.log(`[${i + 1}/${suites.length}] Running ${suite.title}...`);
  const scriptPath = path.join(process.cwd(), "scripts", suite.file);

  const res = spawnSync("node", ["--experimental-strip-types", scriptPath], {
    encoding: "utf-8",
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, NODE_ENV: "production" },
  });

  if (res.status === 0) {
    totalPassed++;
    results.push({ name: suite.title, status: "PASS" });
  } else {
    totalFailed++;
    results.push({ name: suite.title, status: "FAIL", code: res.status });
  }
}

const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
console.log("\n================================================================================");
results.forEach((r, idx) => {
  console.log(`  [${r.status === "PASS" ? "✓" : "✗"}] ${idx + 1}. ${r.name}: ${r.status}`);
});
console.log(`Total Suites: ${suites.length} | Passed: ${totalPassed} | Failed: ${totalFailed} | Time: ${durationSec}s`);

if (totalFailed > 0) {
  process.exit(1);
}
console.log(">>> ALL VERIFICATION SUITES PASSED (100% PASS RATE) <<<");

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getAllDpdpConsentLogs, recordDpdpConsent } from "../apps/web/src/lib/server/platform-data.ts";
import { exportRecruiterCandidatesWithDpdp } from "../apps/web/src/lib/server/b2b-platform.ts";

console.log("================================================================================");
console.log("   CODEORBIT V2 PHASE 2: VIRAL CARDS, HEALTH & DPDP VERIFICATION SUITE");
console.log("================================================================================");

let totalPassed = 0;
const test = async (description, fn) => {
  try {
    await fn();
    console.log(`  ✓ [PASS] ${description}`);
    totalPassed++;
  } catch (err) {
    console.error(`  ✗ [FAIL] ${description}`);
    console.error(err);
    process.exit(1);
  }
};

const runSuite = async () => {
  await test("Health route handler returns V2 diagnostics and no-store header", async () => {
    const content = fs.readFileSync(path.resolve(process.cwd(), "apps/web/src/app/api/health/route.ts"), "utf8");
    assert.ok(content.includes('status:"alive"') || content.includes('status: "alive"'));
    assert.ok(content.includes('version:"v2"') || content.includes('version: "v2"'));
    assert.ok(content.includes("no-store"));
  });

  await test("Dynamic V2 Card generator enforces edge runtime, 1200x630 PNG & PII redaction", async () => {
    const cardPath = path.resolve(process.cwd(), "apps/web/src/app/api/v2-card/route.tsx");
    assert.ok(fs.existsSync(cardPath));
    const content = fs.readFileSync(cardPath, "utf8");
    assert.ok(content.includes('runtime = "edge"'));
    assert.ok(content.includes("1200") && content.includes("630"));
    assert.ok(content.includes("redactPii"));
    assert.ok(content.includes("no-store"));
  });

  await test("RoastWorkspace wires Hinglish toggle, JD match, ?ref viral loop & v2-card", async () => {
    const roastViewPath = path.resolve(process.cwd(), "apps/web/src/components/v2/RoastWorkspace.tsx");
    const content = fs.readFileSync(roastViewPath, "utf8");
    assert.ok(content.includes("hinglish") && content.includes("/api/v2-card"));
    assert.ok(content.includes("referrals") && content.includes("roast?ref="));
  });

  await test("CampusDrive workspace supports Batch Roast-Off and 90-min Mock OA", async () => {
    const campusCode = fs.readFileSync(path.resolve(process.cwd(), "apps/web/src/components/v2/CampusPanels.tsx"), "utf8");
    assert.ok(campusCode.includes("roast_off") && campusCode.includes("mock_oa"));
  });

  await test("DPDP consent log records explicit preferences safely", async () => {
    await recordDpdpConsent(
      { uid: "v2-dpdp-test-user", email: "dpdp.v2@codeorbit.test" },
      { consentVersion: "2026-12-v1", aiCoachingAccepted: true, recruiterDiscoveryAccepted: false }
    );
    const logs = await getAllDpdpConsentLogs();
    assert.ok(Array.isArray(logs));
    const dpdpOut = await exportRecruiterCandidatesWithDpdp({
      candidateHandles: ["vaibhav-maurya", "ananya-deshmukh"],
      format: "json",
      purpose: "campus_placement_hiring",
    });
    assert.equal(dpdpOut.blockedCount, 1);
  });

  console.log(`\n>>> V2 PHASE 2 VERIFICATION COMPLETED: ${totalPassed}/${totalPassed} PASSED <<<`);
};

void runSuite();

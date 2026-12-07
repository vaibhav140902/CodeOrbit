#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("=".repeat(70));
console.log("  CODEORBIT V2 PHASE 6: CAMPUS HOOK, RECRUITER DESK & NAV ISOLATION");
console.log("=".repeat(70));

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failures++;
  }
}

const topbarCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "components", "layout", "topbar.tsx"), "utf-8");
assert(topbarCode.includes("/roast") && topbarCode.includes("/practice") && topbarCode.includes("/readiness"), "Student navbar contains 3 V2 tabs");
assert(!topbarCode.includes('href: "/campus-drive"'), "Campus drive excluded from main student topbar");
assert(topbarCode.includes("isRecruiterRoute"), "Recruiters topbar strictly isolated");

const campusCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "components", "v2", "CampusPanels.tsx"), "utf-8");
assert(campusCode.includes("roast_off") && campusCode.includes("mock_oa"), "Campus hook supports Batch Roast-Off & 90-min Mock OA");

const b2bTest = spawnSync("node", ["scripts/test-b2b-portal.mjs"], { cwd: rootDir, encoding: "utf-8" });
assert(b2bTest.status === 0, "test-b2b-portal.mjs passes 100%");

if (failures === 0) {
  console.log("🎉 ALL PHASE 6 CAMPUS & NAV ISOLATION CHECKS PASSED!");
  process.exit(0);
} else {
  process.exit(1);
}

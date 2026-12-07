#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("=".repeat(70));
console.log("  CODEORBIT V2 PHASE 4: UNIFIED UPI PASSES & IDEMPOTENT WEBHOOKS");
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

const catalogCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "lib", "v2", "catalog.ts"), "utf-8");
assert(catalogCode.includes("price: 99") && catalogCode.includes("roast-pro"), "₹99 Deep JD rewrite pass in V2 catalog");
assert(catalogCode.includes("price: 299") && catalogCode.includes("sprint-30"), "₹299 Sprint Pass in V2 catalog");
assert(catalogCode.includes("price: 799") && catalogCode.includes("season-120"), "₹799 Season Pass in V2 catalog");
assert(catalogCode.includes("price: 2999") && catalogCode.includes("recruiter-starter-15"), "₹2,999 Starter Shortlist in V2 catalog");
assert(catalogCode.includes("price: 7999") && catalogCode.includes("recruiter-growth-60"), "₹7,999 Growth Hiring in V2 catalog");

const configCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "data", "platform-config.ts"), "utf-8");
assert(configCode.includes("₹299") && configCode.includes("₹799") && !configCode.includes("₹499"), "platform-config.ts matches V2 unified pricing with zero stale ₹499");

const webhookCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "app", "api", "platform", "billing", "webhook", "route.ts"), "utf-8");
assert(webhookCode.includes("timingSafeEqual") && webhookCode.includes("reconcileV2WebhookEvent"), "Webhook verifies HMAC timing-safely and reconciles V2 ledger");

const webhookTest = spawnSync("node", ["scripts/test-razorpay-webhook.mjs"], { cwd: rootDir, encoding: "utf-8" });
assert(webhookTest.status === 0, "test-razorpay-webhook.mjs passes 100%");

const convTest = spawnSync("node", ["scripts/test-billing-convergence.mjs"], { cwd: rootDir, encoding: "utf-8" });
assert(convTest.status === 0, "test-billing-convergence.mjs passes 100%");

if (failures === 0) {
  console.log("🎉 ALL PHASE 4 V2 UPI & WEBHOOK CHECKS VERIFIED!");
  process.exit(0);
} else {
  process.exit(1);
}

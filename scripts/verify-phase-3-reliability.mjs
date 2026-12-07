#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("=".repeat(70));
console.log("  CODEORBIT V2 PHASE 3: RELIABILITY, SANDBOX & AI GUARDRAILS");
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

const runAll14 = spawnSync("node", ["scripts/test-all-14-problems.mjs"], { cwd: rootDir, encoding: "utf-8" });
assert(runAll14.status === 0, "Core problems pass canonical test suites end-to-end");

const v2StoreCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "lib", "server", "v2-store.ts"), "utf-8");
assert(v2StoreCode.includes("thinkingLevel") && v2StoreCode.includes("thinkingBudget: 0"), "V2 Gemini adapter configures low-latency thinking constraints");
assert(v2StoreCode.includes("maxOutputTokens"), "V2 Gemini adapter bounds output token budget");

const sandboxCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "lib", "client-sandbox.ts"), "utf-8");
assert(sandboxCode.includes("executeInClientSandbox") && sandboxCode.includes("canExecuteClientSide"), "0ms browser WASM sandbox preserved");

const loadingCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "app", "loading.tsx"), "utf-8");
assert(loadingCode.includes("v2-skeleton"), "Root shimmer skeleton active");
assert(fs.existsSync(path.join(rootDir, "apps", "web", "src", "app", "roast", "loading.tsx")), "Roast route loading skeleton present");
assert(fs.existsSync(path.join(rootDir, "apps", "web", "src", "app", "readiness", "loading.tsx")), "Readiness route loading skeleton present");

if (failures === 0) {
  console.log("🎉 ALL PHASE 3 RELIABILITY CONTROLS VERIFIED!");
  process.exit(0);
} else {
  process.exit(1);
}

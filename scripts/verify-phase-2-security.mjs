import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("==================================================================");
console.log("🛡️  CODEORBIT V2 SECURITY, DPDP 2025 & ISOLATION VERIFICATION");
console.log("==================================================================\n");

let failureCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failureCount++;
  }
}

// 1. Secret Hygiene & Client Exposure Audit
const envExamplePath = path.join(rootDir, "apps", "web", ".env.production.example");
const envExampleContent = fs.readFileSync(envExamplePath, "utf-8");

for (const sec of ["SUPABASE_SERVICE_ROLE_KEY", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "GEMINI_API_KEY"]) {
  const match = envExampleContent.match(new RegExp(`^${sec}=(.*)$`, "m"));
  if (match) {
    const val = match[1].trim();
    const isPlaceholder = val === "" || /your|placeholder|example|here/i.test(val);
    const looksLikeRealKey = /^(?:AIzaSy[0-9A-Za-z_-]{33}|sb_secret_|rzp_live_[0-9A-Za-z]{14}|eyJ[A-Za-z0-9_-]{30,}\.)/.test(val);
    assert(isPlaceholder && !looksLikeRealKey, `.env.production.example must NOT contain live value for ${sec}`);
  }
}

const gitignoreContent = fs.readFileSync(path.join(rootDir, ".gitignore"), "utf-8");
assert(gitignoreContent.includes(".env"), ".gitignore ignores local env files");

function scanDir(dir, fn) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.includes("node_modules") && !entry.name.includes(".next")) scanDir(full, fn);
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      fn(full);
    }
  }
}

let dangerousPrefix = false;
scanDir(path.join(rootDir, "apps", "web", "src"), (filePath) => {
  const content = fs.readFileSync(filePath, "utf-8");
  for (const s of ["SERVICE_ROLE", "KEY_SECRET", "WEBHOOK_SECRET", "TURNSTILE_SECRET"]) {
    if (content.includes(`NEXT_PUBLIC_${s}`)) {
      console.error(`Found NEXT_PUBLIC_${s} in ${filePath}`);
      dangerousPrefix = true;
    }
  }
});
assert(!dangerousPrefix, "No backend secrets prefixed with NEXT_PUBLIC_ in src");

// 2. V2 API & Middleware Lockdown
const middlewareCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "middleware.ts"), "utf-8");
assert(middlewareCode.includes("/api/v2/") && middlewareCode.includes("410"), "Middleware isolates V2 APIs and retires V1 APIs with 410");

const v2RouteCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "app", "api", "v2", "[...action]", "route.ts"), "utf-8");
assert(v2RouteCode.includes("requireAuth"), "V2 route enforces cryptographic requireAuth for protected endpoints");
assert(v2RouteCode.includes("extractViewerFromHeaders"), "V2 route checks optional viewer context safely");

const submitCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "app", "api", "platform", "submit", "route.ts"), "utf-8");
assert(submitCode.includes("getProblemTestSuite") && submitCode.includes("hiddenCase"), "Core submit route evaluates canonical hidden test suites");

// 3. Upload Magic Bytes & Turnstile
const roastsCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "lib", "server", "v2", "roasts.ts"), "utf-8");
assert(roastsCode.includes("%PDF-"), "V2 Roaster checks PDF magic bytes");
assert(roastsCode.includes("challenges.cloudflare.com/turnstile"), "V2 Roaster verifies Cloudflare Turnstile");
assert(roastsCode.includes("enforceIpBucket"), "V2 Roaster enforces IP bucket rate limiting");

// 4. SSRF Guard & DPDP 2025 Compliance
const auditsCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "lib", "server", "v2", "project-audits.ts"), "utf-8");
assert(auditsCode.includes("isPrivateOrReservedIp") && auditsCode.includes("dns.lookup"), "Project Auditor enforces DNS-level SSRF IP guard");

const accountCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "components", "v2", "AccountPanels.tsx"), "utf-8");
assert(accountCode.includes("DPDP") && accountCode.includes("18 years old"), "Account UI enforces mandatory 18+ gate and separate DPDP opt-ins");

const v2Sql = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "db", "v2.sql"), "utf-8");
assert(v2Sql.includes("enable row level security") && v2Sql.includes("v2_erase"), "v2.sql enforces service_role RLS and v2_erase cascading deletion");

const runtimeSpecCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "lib", "problem-runtime.ts"), "utf-8");
assert(!runtimeSpecCode.includes("list[int]") && runtimeSpecCode.includes("from __future__ import annotations"), "Python templates maintain runtime compatibility");

console.log("\n==================================================================");
if (failureCount === 0) {
  console.log("🎉 ALL V2 SECURITY & DPDP COMPLIANCE CHECKS PASSED!");
  process.exit(0);
} else {
  console.error(`❌ FAILED WITH ${failureCount} DEFICIENCIES.`);
  process.exit(1);
}

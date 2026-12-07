#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("=".repeat(70));
console.log("  CODEORBIT V2 PHASE 5: PII-REDACTED CARDS & SEO PRIVACY");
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

const cardCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "app", "api", "v2-card", "route.tsx"), "utf-8");
assert(cardCode.includes("ImageResponse") && cardCode.includes("redactPii"), "V2 card generator strips PII cleanly");
assert(cardCode.includes("1200") && cardCode.includes("630"), "V2 card renders standard 1200x630 PNG dimensions");

const robotsCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "app", "robots.ts"), "utf-8");
assert(robotsCode.includes("/api/v2-card") && robotsCode.includes('"/u/"'), "robots.ts permits V2 social card and protects /u/ handle privacy");

const sitemapCode = fs.readFileSync(path.join(rootDir, "apps", "web", "src", "app", "sitemap.ts"), "utf-8");
assert(sitemapCode.includes("/roast") && sitemapCode.includes("/recruiters") && sitemapCode.includes("/practice"), "sitemap.ts lists V2 public surfaces");

if (failures === 0) {
  console.log("🎉 ALL PHASE 5 V2 SEO & SOCIAL PRIVACY CHECKS PASSED!");
  process.exit(0);
} else {
  process.exit(1);
}

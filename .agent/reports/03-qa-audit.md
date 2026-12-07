# Agent 3 — Adversarial QA & Live Verification Audit

**Auditor:** Agent 3 (`Adversarial-QA-Tester`)  
**Worktree:** `/Users/vaibhavmaurya/Documents/New project/codeorbit-v2-clean.nosync`  
**Branch:** `reset/v2-market-launch` (`base: 5993ce07bfe8bcdfc2e67d7b7865b65603ecb5ae`)  

---

## 1. Automated Build & Verification Certification (`18/18` Suites PASS)

Executed against final source (`next-env.d.ts` clean, zero `.ts`/`.tsx` changes afterward):

1. `npm run typecheck:web` (`tsc --noEmit`): **PASS (0 errors)**
2. `npm run build:web` (`next build`, Next.js `15.5.13`): **PASS** — compiled in `3.5s`, generated `55/55` static pages, `/api/v2-card` edge bundle + all App Router APIs clean.
3. `node scripts/run-all-verifications.mjs`: **PASS — 18 / 18 Suites Passed (0 Failed, 15.27s)**
   - Suites 1–6: Truth Table & Unified Pricing Integrity, Security Penetration & DPDP 2025, Core DSA Suites / Sandbox / Shimmer Skeletons, Unified UPI Passes & Webhook Idempotency, PII-Redacted Cards & Crawler Privacy, Campus Drive Hook & Recruiter Nav Isolation.
   - Suites 7–14: Milestones 1–7 & 9 (Multi-tenancy, Auth Hardening, Billing Convergence, Readiness Engine, Tier-Aware Rate Limiting, Socratic Hints, ATS Roaster, B2B Portal).
   - Suite 15 (`test-phase2-growth.mjs`): Dynamic V2 Card `edge` runtime, `1200x630` PNG, PII redaction, Health & DPDP checks.
   - Suite 16 (`adversarial-security-test.mjs`): **77 / 77 assertions passed** across **44 seeded DSA problem suites** (`80` hidden test cases, `124` total test cases), anti-spoofing (`expectedOutput` override rejection), RBAC boundaries, HTTP `410` deprecation checks, Python/JS strict stdin harnesses.
   - Suite 17 (`test-leetcode-harness.mjs`): **100% PASS** multi-format driver & output equivalence matrix.
   - Suite 18 (`test-v2-market-reset.mjs`): **100% PASS** — Unified pricing & 40/40/20 merit-equal rubric, 4 engineering scenario VM evaluators (valid code passes all levels; intentionally broken `ledger` and `ttl-store` fail Level 2–4), SSRF protection blocking `127.0.0.1`, `localhost`, `169.254.169.254`, `10.0.0.1`, live HTTP `200` on 13 routes, `404` on frozen `/mock-interview`, `307/308` redirect on `/dashboard`, live HTTP `/api/v2/scenario-run` Level 1–4 pass on `free-situational`, `401` on unauth paid `ledger`, and `200 image/png` + `Cache-Control: no-store` on `/api/v2-card`.

---

## 2. Live Headless Chrome Responsive & Console QA (`30/30` Checks PASS)

Executed against live production server (`next start -p 3093 -H 127.0.0.1`) using Playwright + Google Chrome across 3 viewports (`1440×900`, `658×748`, `390×844`) and 10 routes (`/`, `/roast`, `/practice`, `/readiness`, `/recruiters`, `/campus-drive`, `/pricing`, `/login`, `/account`, `/problems/two-sum`):

- **Viewport Matrix:** `30 / 30` checks returned `httpStatus: 200`, `overflowPx: 0` (`scrollWidth === innerWidth`), `pageErrors: []`, `consoleErrors: []`, and `failed5xx: []`.
- **Interactive UI Verifications:**
  - `/` (Home): Verified single resume upload input CTA (`input[type="file"]`), minimal header links (`CodeOrbit`, `For Recruiters`, `Login`), interactive `Hinglish` toggle, and interactive `Frontend Intern` before/after bullet preview toggle.
  - `/recruiters`: Verified strict shell isolation (`Student Roaster`, `Recruiter Sign in`; `hasStudentNavRoast: false`, `hasStudentNavPractice: false`, `hasStudentNavReadiness: false`, `₹99`/`₹299`/`₹799` absent).
  - `/practice`: Verified interactive click on `L4` and `"Run Levels 1–4"` on `free-situational` renders `"All 4 checked level invariant(s) passed locally"` cleanly inside the UI.
- **Defects Found & Resolved During QA:**
  1. `/api/v2/scenario-run` in bundled Next.js server fixed to use `process.getBuiltinModule("node:module")?.stripTypeScriptTypes` (`apps/web/src/lib/server/v2/scenarios.ts`).
  2. `/api/v2-card` Satori multiple-child flex constraint & explicit `headers: { "Cache-Control": "no-store" }` fixed (`apps/web/src/app/api/v2-card/route.tsx`).
  3. `/problems/[problemId]` (`apps/web/src/components/problems/problem-workspace-preview.tsx`): Removed stale `/api/platform/billing-summary` `410` request, replaced frozen `/gauntlet` post-accept banner with `/readiness`, and harmonized dark-slate classes & mobile active-tab pill contrast (`qa-problems-658.png`) to the V2 warm paper/emerald system.

---

## 3. Environment-Gated Live Cloud Integrations (Fail-Closed Verified)

No cloud `.env.local` secrets were placed in this isolated `.nosync` worktree. Code paths fail closed when unconfigured and require Preview/Production environment variables + SQL migration before live external traffic:

- Supabase Postgres + Forward Schema (`apps/web/src/db/v2.sql`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- Gemini (`gemini-3.1-flash-lite` / `gemini-2.5-flash`): `GEMINI_API_KEY`.
- Razorpay Orders + Webhook Convergence: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
- Cloudflare Turnstile: `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
- Signed Anonymous Principal Cookie & Auth Cleanup: `V2_SESSION_SECRET`, optional `FIREBASE_SERVICE_ACCOUNT_JSON`.

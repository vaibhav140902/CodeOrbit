# Agent 2 Build Changelog — CodeOrbit V2 Market Reset (Loop 1)

## Database & Migrations (`apps/web/src/db/v2.sql`)
- Extended `v2_profiles` with `bonus_roasts`, `referred_by`, `target_role`, `headline`, `skills`.
- Extended `v2_projects` with 4-axis scoring columns (`score_contribution`, `score_hygiene`, `score_architecture`, `score_defense`), `demo_url`, `demo_live`, `digest`, `defense_questions`, `defense_answers`, `defense_eval`.
- Extended `v2_intros` with `role_title`, `note`, `revealed_contact`, `decided_at`, nullable `job_id`.
- Added tables `v2_ip_buckets`, `v2_referrals`, `v2_project_evidences`, `v2_project_defenses`, `v2_scenario_attempts`, `v2_ai_cache`, `v2_search_profiles` (with `tsvector` GIN index & auto-refresh trigger).
- Added atomic `service_role` RPCs `v2_hit_ip_bucket`, `v2_claim_referral` (+1 Deep Roast after 2 qualified classmates), `v2_request_intro`, `v2_resolve_intro`, `v2_expire_intros` (7-day auto-release), and aligned `v2_capture_payment` units for unified passes.

## Modular Server Architecture (`apps/web/src/lib/server/v2/*`)
- Fixed `pdf-parse@^2.4.5` TypeScript declaration shadowing (`src/types/pdf-parse.d.ts`) and updated `src/lib/server/resume-utils.ts` and `src/app/api/platform/resume/parse/route.ts` to use `PDFParse` v2 cleanly.
- Upgraded `v2-store.ts` with `gemini-3.1-flash-lite` -> `gemini-2.5-flash` fallback, Gemini `text-embedding-004` embedding helper, and typed `V2Error` Supabase RPC error mapping.
- Implemented `roasts.ts`: magic-byte `%PDF-` + 5 MB validation, `PDFParse`, SHA-256 text cache, IP bucket rate limit, Turnstile verification, `en|hinglish` toggle, JD Match mode (1 Free after login), `?ref=HANDLE` credit attribution, and post-check ensuring zero fabricated numeric metrics.
- Implemented `scenarios.ts`: Free Equivalent situational drill (`free-situational`) + Paid 2025–2026 scenarios (`ledger`, `ttl-store`, `dispatch`) with isolated `node:vm` level 1–4 harnesses, non-affiliation notices, equal 15-pt readiness cap across tiers, and DB-cached Socratic hints.
- Implemented `project-audits.ts`: Stage 1 GitHub REST commit/day/fork forensics (using OAuth `X-GitHub-Token` when linked), Stage 2 regex secret-leak & hygiene scan, Stage 3 SSRF-safe DNS-checked 45s HTTPS live demo check, Stage 4 Gemini 2.5 Flash file-grounded 3-Q ownership defense & 2-line digest.
- Implemented `readiness.ts`: Server-computed 100-pt rubric (40 Coding [Easy cap 10, Breadth 15, Situational 15] + 40 Projects + 20 Resume), returning `total: null` ("Not Assessed") until `uniqueVerified >= 10 && eligibleProjects >= 1`, and syncing opted-in `v2_search_profiles`.
- Implemented `matching.ts` & `introductions.ts`: 4-part Anti-AI Hiring Kit + India 2026 indicative fresher compensation benchmark, hybrid FTS+ranking search over strict masked DTOs, `<3` match concierge fallback, and transactional double-opt-in intro credits with 7-day auto-expiry.
- Implemented `billing.ts` & unified `/api/platform/billing/webhook/route.ts`: Razorpay order creation, client HMAC verify, and webhook reconciliation via `v2_capture_payment` & `v2_refund_payment`.
- Implemented `account.ts`: DPDP 2025 18+ gate, independent Peer/Recruiter opt-ins, and 1-click cascading erasure with optional Firebase Identity Toolkit account cleanup.
- Upgraded `/api/v2-card/route.tsx`: 1200x630 PII-redacted Roast PNG with `Cache-Control: no-store`.

## Frontend UI/UX Craft (`apps/web/src/components/v2/*`, `topbar.tsx`, `footer.tsx`, `globals.css`, `loading.tsx`)
- Upgraded `auth-context.tsx` & `lib/v2/client.ts` to expose `signInWithGithub` + session-scoped `githubToken` (`read:user public_repo`) & referral URL capture.
- Built warm paper/forest-emerald design system in `globals.css` with accessible focus rings, `prefers-reduced-motion` compliance, `.v2-dropzone`, segmented toggles, interactive scenario IDE workspace, 4-stage project audit flow, recruiter intro ledger, and 390px/658px/1440px responsive grids.
- Enforced strict 3-tab logged-in student header (`Roast`, `Practice`, `Readiness`), isolated `/recruiters` header (`Recruiter` shell), clean footer, and route-specific `loading.tsx` skeletons.
- Reconciled unified V2 pricing (`₹99`, `₹299`, `₹799`, `₹2,999`, `₹7,999`) across `catalog.ts`, `platform-config.ts`, `pricing-plans.ts`, `hiring-os.ts`, `platform-data.ts`, and `resume-roaster-view.tsx`.

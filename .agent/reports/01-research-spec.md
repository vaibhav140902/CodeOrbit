# Agent 1 — Research and architecture specification

Status: implementation handoff, not launch approval. Research date: 2026-12-06. Source: tracked CodeOrbit apps/web, scripts and schema, read from Git objects and the hydrated isolated checkout. Agent 1 changes this report only. Latest controlling brief: attachment a27b7d44-20ed-479c-b8fe-15f8dfd03767/Pasted text.txt, explicitly invoked by the user. Earlier PM-first/cohort proposals are superseded.

## Product scope and invariants

Build anonymous resume roast → free verified DSA → audited projects/readiness → optional recruiter discovery. Campus clubs distribute these through short events. Required routes: /, /roast, /practice, /problems/two-sum, /readiness, /u/[handle], /recruiters, /campus-drive, /pricing, /login. Student nav has exactly Roast/Practice/Readiness. Recruiter shell has no student navigation or pricing. Landing has one upload CTA, logo, Login and For Recruiters. Settings/billing/history belong in avatar menu; campus in footer/direct links.

Only apps/web and scripts are production edit targets. Existing shared packages remain dependencies; add V2 contracts and forward SQL migration under apps/web. Do not rewrite old migrations or legacy folders. Preserve Pyodide/JS sandbox, CSP, both multi-format harnesses, canonical server hidden-test judging, HMAC verification and strengthen replay protection. Local sample execution is not verified submission evidence. No literal zero-millisecond latency promise.

Required corrections to literal assumptions:

1. Gemini 3.1 Flash-Lite has supported minimal thinking. Do not blindly apply a Gemini 2.5-specific thinkingBudget:0 payload to all models. Use a model/API-specific adapter and verify a real response; retain low-cost strict-JSON intent.
2. Paid scenario preparation cannot exclusively gate 15 readiness points. Provide equivalent free scored situational assessment so purchase does not change maximum attainable score.
3. Eight substantive commits across seven days are evidence signals, not proof of human authorship. Fork contributions/merged upstream PRs need an alternative path. Do not label an AI dump conclusively from commit shape.
4. HTTP200 alone is not nonblank rendered demo proof. Check meaningful content and use a constrained browser worker for client-rendered sites, keeping pending/unverified state when not observed.
5. User-provided 2026 salary bands are indicative benchmarks, not independently verified current market data. Source/date or label them explicitly. Do not generate false market authority.
6. Concierge48h is an operational promise. Persist real requests and assign a fulfiller before representing an SLA as active. No fictional matches or fulfilment.
7. DPDP commencement is phased; a single May2027 date cannot establish compliance. Implement controls, document actual retention and have legal scope reviewed before compliance claims.
8. Production DB/provider failure returns honest unavailable/pending states, never filesystem success or synthetic candidates/scores. Test fixtures must remain test-only.

## Exact file map

KEEP preserves behavior/engine with regression checks. REFACTOR replaces behavior according to this specification. ISOLATE retains an auxiliary/privileged surface outside the core funnel. FREEZE/HIDE means remove navigation/SEO AND disable the underlying callable API; hidden links alone are insufficient. This inventory covers every tracked apps/web route, API and component, plus all tracked helpers/configuration/scripts/schema dependencies.

### Routes/framework

| Existing path | Decision | Required action |
|---|---|---|
| `apps/web/src/app/about/page.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/activity/page.tsx` | ISOLATE | Owner/staff/legacy account function only; no primary navigation or SMS. |
| `apps/web/src/app/admin/dpdp/page.tsx` | ISOLATE | Owner/staff/legacy account function only; no primary navigation or SMS. |
| `apps/web/src/app/admin/page.tsx` | ISOLATE | Owner/staff/legacy account function only; no primary navigation or SMS. |
| `apps/web/src/app/auth/callback/route.ts` | REFACTOR | Allowlisted OAuth return and proper state/nonce/session handling. |
| `apps/web/src/app/blog/page.tsx` | FREEZE/HIDE | Retire obsolete/fake/high-burn surface, remove sitemap and nav links. |
| `apps/web/src/app/campus-beta/page.tsx` | REFACTOR | Redirect/compatibility alias to /campus-drive; no obsolete standalone product. |
| `apps/web/src/app/companies/[slug]/page.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/dashboard/loading.tsx` | REFACTOR | Section-specific skeleton; no full-screen blocking spinner. |
| `apps/web/src/app/dashboard/page.tsx` | REFACTOR | Redirect/compatibility alias to /readiness; no obsolete standalone product. |
| `apps/web/src/app/for-campuses/demo/page.tsx` | FREEZE/HIDE | Retire obsolete/fake/high-burn surface, remove sitemap and nav links. |
| `apps/web/src/app/for-campuses/page.tsx` | REFACTOR | Redirect/compatibility alias to /campus-drive; no obsolete standalone product. |
| `apps/web/src/app/for-recruiters/page.tsx` | REFACTOR | Redirect/compatibility alias to /recruiters; no obsolete standalone product. |
| `apps/web/src/app/forgot-password/page.tsx` | ISOLATE | Owner/staff/legacy account function only; no primary navigation or SMS. |
| `apps/web/src/app/gauntlet/page.tsx` | REFACTOR | Redirect/compatibility alias to /practice; no obsolete standalone product. |
| `apps/web/src/app/globals.css` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/layout.tsx` | REFACTOR | Separate landing/student/recruiter shells; minimal global providers. |
| `apps/web/src/app/leaderboard/page.tsx` | FREEZE/HIDE | Retire obsolete/fake/high-burn surface, remove sitemap and nav links. |
| `apps/web/src/app/loading.tsx` | REFACTOR | Section-specific skeleton; no full-screen blocking spinner. |
| `apps/web/src/app/login/page.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/mock-interview/page.tsx` | FREEZE/HIDE | Retire obsolete/fake/high-burn surface, remove sitemap and nav links. |
| `apps/web/src/app/not-found.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/page.tsx` | REFACTOR | Single PDF-upload CTA; real roast flow, clearly labeled redacted example. |
| `apps/web/src/app/prep/page.tsx` | REFACTOR | Redirect/compatibility alias to /practice; no obsolete standalone product. |
| `apps/web/src/app/pricing/page.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/privacy/page.tsx` | REFACTOR | Actual purposes/providers/retention, one-time pass terms and non-affiliation. |
| `apps/web/src/app/problems/[problemId]/loading.tsx` | REFACTOR | Section-specific skeleton; no full-screen blocking spinner. |
| `apps/web/src/app/problems/[problemId]/page.tsx` | REFACTOR | Preserve editor/harness; truthful local run vs server-verified submit. |
| `apps/web/src/app/problems/page.tsx` | REFACTOR | Redirect/compatibility alias to /practice; no obsolete standalone product. |
| `apps/web/src/app/proof/[handle]/page.tsx` | REFACTOR | Redirect/compatibility alias to /u/[handle]; no obsolete standalone product. |
| `apps/web/src/app/readiness-score/page.tsx` | REFACTOR | Redirect/compatibility alias to /readiness; no obsolete standalone product. |
| `apps/web/src/app/recruiter-beta/page.tsx` | REFACTOR | Redirect/compatibility alias to /recruiters; no obsolete standalone product. |
| `apps/web/src/app/reset-password/page.tsx` | ISOLATE | Owner/staff/legacy account function only; no primary navigation or SMS. |
| `apps/web/src/app/resume-builder/page.tsx` | FREEZE/HIDE | Retire obsolete/fake/high-burn surface, remove sitemap and nav links. |
| `apps/web/src/app/resume-roaster/page.tsx` | REFACTOR | Redirect/compatibility alias to /roast; no obsolete standalone product. |
| `apps/web/src/app/resume/page.tsx` | REFACTOR | Redirect/compatibility alias to /roast; no obsolete standalone product. |
| `apps/web/src/app/robots.ts` | REFACTOR | Only current public URLs; exclude frozen/private/staff surfaces. |
| `apps/web/src/app/roles/[slug]/page.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/signup/page.tsx` | REFACTOR | Redirect/compatibility alias to /login; no obsolete standalone product. |
| `apps/web/src/app/sitemap.ts` | REFACTOR | Only current public URLs; exclude frozen/private/staff surfaces. |
| `apps/web/src/app/template.tsx` | REFACTOR | 150–200ms light transitions, honor reduced motion. |
| `apps/web/src/app/terms/page.tsx` | REFACTOR | Actual purposes/providers/retention, one-time pass terms and non-affiliation. |
| `apps/web/src/app/tracks/page.tsx` | REFACTOR | Redirect/compatibility alias to /practice; no obsolete standalone product. |

### API handlers

| Existing path | Decision | Required action |
|---|---|---|
| `apps/web/src/app/api/ai/mock-interview/live/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/ai/mock-interview/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/ai/mock-interview/turn/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/ai/problem-assist/route.ts` | REFACTOR | Versioned bounded cached Socratic hints, no hidden tests. |
| `apps/web/src/app/api/ai/resume/export/route.ts` | ISOLATE | Authorized auxiliary/owner-only function, no primary product exposure. |
| `apps/web/src/app/api/ai/resume/roast/route.ts` | REFACTOR | Atomic meters, principal-scoped cache, Turnstile, strict real JSON results. |
| `apps/web/src/app/api/ai/resume/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/health/route.ts` | REFACTOR | Liveness/readiness separated; no false provider health. |
| `apps/web/src/app/api/og/roaster/route.tsx` | REFACTOR | 1200x630 PNG, server redaction, no personal query parameters. |
| `apps/web/src/app/api/og/route.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/api/platform/activity/route.ts` | ISOLATE | Authorized auxiliary/owner-only function, no primary product exposure. |
| `apps/web/src/app/api/platform/admin/route.ts` | ISOLATE | Authorized auxiliary/owner-only function, no primary product exposure. |
| `apps/web/src/app/api/platform/billing-summary/route.ts` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/api/platform/billing/order/route.ts` | REFACTOR | Canonical server price/amount, durable expected order and identity binding. |
| `apps/web/src/app/api/platform/billing/verify/route.ts` | REFACTOR | Verified captured provider payment; converge idempotently with webhook. |
| `apps/web/src/app/api/platform/billing/webhook/route.ts` | REFACTOR | Keep HMAC; verify before event registration; durable event/payment transaction. |
| `apps/web/src/app/api/platform/bootstrap-profile/route.ts` | REFACTOR | Explicit18+ and independent unticked purposes. |
| `apps/web/src/app/api/platform/campus/analytics/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/platform/campus/intervention/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/platform/campus/nirf-export/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/platform/campus/workspace/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/platform/dashboard/route.ts` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/api/platform/delete-account/route.ts` | REFACTOR | Immediate visibility revocation and cascading erasure jobs. |
| `apps/web/src/app/api/platform/gauntlet/route.ts` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/app/api/platform/leaderboard/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/platform/preferences/route.ts` | REFACTOR | Theme/locale separate from affirmative consent. |
| `apps/web/src/app/api/platform/problems/[problemId]/route.ts` | KEEP | Preserve free core/canonical sample behavior; never leak hidden tests. |
| `apps/web/src/app/api/platform/problems/route.ts` | KEEP | Preserve free core/canonical sample behavior; never leak hidden tests. |
| `apps/web/src/app/api/platform/profile/route.ts` | REFACTOR | Owner data separate from public allowlisted projection. |
| `apps/web/src/app/api/platform/proof-badge/[handle]/route.ts` | REFACTOR | Real public consent only; no synthetic fallback. |
| `apps/web/src/app/api/platform/readiness-score/route.ts` | REFACTOR | Evidence rubric40/40/20; nullable total until prerequisites. |
| `apps/web/src/app/api/platform/recruiter/export/route.ts` | FREEZE/HIDE | Disabled launch capability; remove callable data/voice/export path. |
| `apps/web/src/app/api/platform/recruiter/review/route.ts` | REFACTOR | Org-authorized review; no premature contact reveal. |
| `apps/web/src/app/api/platform/recruiter/workspace/route.ts` | REFACTOR | Only real recruiter-opted-in eligible profiles, strictly masked. |
| `apps/web/src/app/api/platform/resume/parse/route.ts` | REFACTOR | pdf-parse v2; bounded PDF bytes/pages/text and parser cleanup. |
| `apps/web/src/app/api/platform/run/route.ts` | KEEP | Preserve free core/canonical sample behavior; never leak hidden tests. |
| `apps/web/src/app/api/platform/submit/route.ts` | REFACTOR | Keep canonical hidden judging; reject unknown official IDs/client expectedOutput bypass. |
| `apps/web/src/app/api/waitlist/route.ts` | ISOLATE | Authorized auxiliary/owner-only function, no primary product exposure. |

### Components

| Existing path | Decision | Required action |
|---|---|---|
| `apps/web/src/components/activity/activity-overview.tsx` | ISOLATE | Auxiliary purpose only; never cache private API/profile/resume payloads. |
| `apps/web/src/components/admin/admin-overview.tsx` | ISOLATE | Auxiliary purpose only; never cache private API/profile/resume payloads. |
| `apps/web/src/components/auth/auth-guard.tsx` | REFACTOR | OAuth-first, explicit18+, unticked purposes; anonymous roast remains public. |
| `apps/web/src/components/auth/login-form.tsx` | REFACTOR | OAuth-first, explicit18+, unticked purposes; anonymous roast remains public. |
| `apps/web/src/components/auth/signup-form.tsx` | REFACTOR | OAuth-first, explicit18+, unticked purposes; anonymous roast remains public. |
| `apps/web/src/components/beta/campus-beta-workspace.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/beta/recruiter-beta-workspace.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/dashboard/account-privacy-settings.tsx` | REFACTOR | Independent purpose consents, withdrawal and complete erasure progress. |
| `apps/web/src/components/dashboard/dashboard-spotlight.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/interview/interactive-mock-interview.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/interview/mock-interview-overview.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/layout/app-frame.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/components/layout/footer.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/components/layout/migration-placeholder.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/layout/topbar.tsx` | REFACTOR | Exactly Roast/Practice/Readiness for students; separate landing/recruiter header. |
| `apps/web/src/components/leaderboard/leaderboard-overview.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/marketing/feature-grid.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/marketing/landing-hero.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/components/prep/prep-tracks-overview.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/components/pricing/pricing-overview.tsx` | REFACTOR | One-time exact catalog; counts and expiry shown, no recurring/unlimited claims. |
| `apps/web/src/components/problems/problem-bank.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/components/problems/problem-code-editor.tsx` | KEEP | Retain accessible engine/provider/status behavior; verify mobile. |
| `apps/web/src/components/problems/problem-workspace-preview.tsx` | REFACTOR | Preserve runtime; progressive levels/multi-file workspace with verified server state. |
| `apps/web/src/components/providers/app-providers.tsx` | KEEP | Retain accessible engine/provider/status behavior; verify mobile. |
| `apps/web/src/components/resume/resume-builder-overview.tsx` | FREEZE/HIDE | Remove obsolete demo/voice/ERP/bento from active rendering. |
| `apps/web/src/components/resume/resume-roaster-view.tsx` | REFACTOR | Anonymous PDF, Hinglish, direct quotes, two rewrites, cache/meter state, redacted PNG. |
| `apps/web/src/components/site/structured-data.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/components/site/waitlist-form.tsx` | ISOLATE | Auxiliary purpose only; never cache private API/profile/resume payloads. |
| `apps/web/src/components/system/privacy-banner.tsx` | REFACTOR | Implement V2 contract described below; remove obsolete claims and validate real data. |
| `apps/web/src/components/system/pwa-register.tsx` | ISOLATE | Auxiliary purpose only; never cache private API/profile/resume payloads. |
| `apps/web/src/components/ui/toast-bus.tsx` | KEEP | Retain accessible engine/provider/status behavior; verify mobile. |

### Helpers/configuration/scripts/schema

| Existing path | Decision | Required action |
|---|---|---|
| `apps/web/.env.example` | REFACTOR | Provider variable names/placeholders only; no secret values. |
| `apps/web/.env.production.example` | REFACTOR | Provider variable names/placeholders only; no secret values. |
| `apps/web/components.json` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `apps/web/eslint.config.mjs` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `apps/web/next-env.d.ts` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `apps/web/next.config.ts` | KEEP | Preserve CSP/security headers, narrow documented additions only. |
| `apps/web/package.json` | REFACTOR | Use supported pdf-parse v2 API/types, keep compatible Next15 dependency scope. |
| `apps/web/postcss.config.js` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `apps/web/public/brand-mark.svg` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `apps/web/public/manifest.webmanifest` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `apps/web/public/sw.js` | REFACTOR | Never cache private documents/authenticated APIs; invalidate obsolete cache. |
| `apps/web/src/data/gauntlet-roles.ts` | REFACTOR | Authored core/scenario catalog only; actual flags/counts and no synthetic evidence. |
| `apps/web/src/data/hiring-os.ts` | REFACTOR | Remove synthetic profiles, histories, metrics and unsupported claims. |
| `apps/web/src/data/platform-config.ts` | REFACTOR | Authored core/scenario catalog only; actual flags/counts and no synthetic evidence. |
| `apps/web/src/data/prep-catalog.ts` | REFACTOR | Authored core/scenario catalog only; actual flags/counts and no synthetic evidence. |
| `apps/web/src/data/pricing-plans.ts` | REFACTOR | Single V2 catalog; no monthly/lifetime/default alias conversion. |
| `apps/web/src/hooks/use-interview-integrity.ts` | FREEZE/HIDE | No live voice/microphone/webcam/gaze processing. |
| `apps/web/src/lib/auth-context.tsx` | REFACTOR | OAuth onboarding and age/consent submission; server remains authority. |
| `apps/web/src/lib/client-sandbox.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/code-harness.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/firebase/auth-errors.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/firebase/client.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/firebase/env.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/monaco-loader.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/platform-api.ts` | REFACTOR | Typed V2 contracts and honest failure/retry states. |
| `apps/web/src/lib/preferences-context.tsx` | REFACTOR | Theme/locale; separate privacy persistence. |
| `apps/web/src/lib/problem-runtime.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/server/access-control.ts` | REFACTOR | Object-level org/owner/privacy/entitlement authorization. |
| `apps/web/src/lib/server/ai-shield.ts` | REFACTOR | Atomic distributed meters and private versioned cache; no guessed assessment. |
| `apps/web/src/lib/server/auth-guard.ts` | REFACTOR | Verified Firebase identity, no client-header role trust. |
| `apps/web/src/lib/server/b2b-platform.ts` | REFACTOR | Real orgs, consent-first matching and accepted introductions. |
| `apps/web/src/lib/server/code-harness.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/server/gauntlet-engine.ts` | REFACTOR | Remove founder identity credits; actual grants and canonical scenario judging. |
| `apps/web/src/lib/server/gemini.ts` | REFACTOR | Supported model adapter, token/time budgets, strict validation, real errors. |
| `apps/web/src/lib/server/judge0-result.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/server/judge0.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/server/mock-interview-ai.ts` | FREEZE/HIDE | No live voice/microphone/webcam/gaze processing. |
| `apps/web/src/lib/server/platform-data.ts` | REFACTOR | Split durable repositories/ledger/scoring; remove filesystem fallback and fabricated proxies. |
| `apps/web/src/lib/server/problem-test-suites.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/server/rate-limit.ts` | REFACTOR | Persistent distributed quota; server grant-derived tier. |
| `apps/web/src/lib/server/resume-ai.ts` | REFACTOR | Quote source accurately, injection separation, bounded schema-validated output. |
| `apps/web/src/lib/server/resume-utils.ts` | REFACTOR | Safe normalization and redaction. |
| `apps/web/src/lib/server/upload-security.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/lib/site-config.ts` | REFACTOR | Verify actual canonical domain; never assume ownership. |
| `apps/web/src/lib/utils.ts` | KEEP | Preserve runtime/security contract; regression-check supported formats and errors. |
| `apps/web/src/middleware.ts` | REFACTOR | Public roast, protected owned endpoints, no user-supplied auth trust. |
| `apps/web/src/types/pdf-parse.d.ts` | REFACTOR | Use supported pdf-parse v2 API/types, keep compatible Next15 dependency scope. |
| `apps/web/tailwind.config.js` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `apps/web/tsconfig.json` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `apps/web/vercel.json` | KEEP | Retain asset/tooling unless V2 compatibility requires narrow change; verify. |
| `packages/schema/README.md` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `packages/schema/package.json` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `packages/schema/src/index.ts` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `packages/schema/supabase/0001_core.sql` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `packages/schema/supabase/0002_seed_problems.sql` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `packages/schema/supabase/0003_rls_and_indexes.sql` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `packages/schema/supabase/0004_tenancy_and_dpdp.sql` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `packages/schema/supabase/apply_all_migrations.sql` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `packages/schema/tsconfig.json` | ISOLATE | Read-only shared dependency; forward V2 migration/types in apps/web. |
| `scripts/adversarial-security-test.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/dev-server.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/run-all-verifications.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-ai-shield.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-all-14-problems.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-auth-crypto.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-auth-hardening.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-b2b-portal.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-billing-convergence.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-e2e-smoke.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-judge0-output-validation.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-leetcode-harness.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-mock-interview.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-persistence.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-phase2-growth.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-rate-limiting.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-razorpay-webhook.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-resume-roaster.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-submission-readiness.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-tenancy-dpdp.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/test-workspace-hints.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/verify-phase-2-security.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/verify-phase-3-reliability.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/verify-phase-4-billing.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/verify-phase-5-seo.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/verify-phase-6-campus.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/verify-production-env.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |
| `scripts/verify-truth-table.mjs` | REFACTOR | Preserve relevant regression intent, update obsolete V1 expectations; add behavioral V2 cases, record blocked checks honestly. |

## Schema and durable business contracts

Create forward SQL `apps/web/src/lib/server/migrations/0005_v2_market.sql`, typed V2 contracts under apps/web and schema verification under scripts. Existing core tables: users, companies, problems, problem_tags, problem_companies, submissions, user_progress, subscriptions, payments, referrals, interview_sessions, resume_versions, analytics_events, admin_audit_logs. Existing0004 adds tenants, tenant_memberships, contests, proctor_events, dpdp_consent_logs. It uses broad `using(true)` membership/consent policies and unrestricted proctor insertion: replace/revoke these policies in forward migration before exposure. Firebase identity does not automatically equal Supabase auth.uid(); map verified Firebase UID to users server-side with deny-by-default client grants. Service-role bypasses RLS, so server object authorization remains mandatory.

Every mutable row needs UUID primary key, UTC timestamps, status constraints, bounded validated JSON and appropriate FK deletion behavior. All quotas, payments, scores, verification states and intro transitions are server-owned. Database outage cannot become a filesystem success.

| Table/change | Exact minimum columns/constraints | Access/purpose |
|---|---|---|
| users additions | handle_normalized unique; age_confirmed_at; onboarding_version; deletion_requested_at | Explicit18+; no birth date needed; case-insensitive reserved handles. |
| consent_events | user_id,purpose(peer_public/recruiter_discovery/ai_processing),decision,notice_version,occurred_at,source | Append-only affirmative/withdrawal events; no bundled purpose default. |
| privacy_preferences | user_id unique,peer_public=false,recruiter_discovery=false,consent_version,updated_at | Transactional projection of latest consent. |
| anonymous_principals | id,token_hash unique,created_at,expires_at,claimed_by_user_id nullable | Signed HttpOnly anonymous credential; no persistent rawIP identity. |
| resume_assets | id,user_id nullable,anonymous_principal_id nullable,sha256_bytes,sha256_normalized_text,object_key nullable,text_ciphertext nullable,expires_at; exactly one owner | Private bounded retention; hash is not anonymization. |
| roast_jobs | owner,asset_id,mode,locale,jd_hash,schema_version,model_version,dedup_key unique,status,result_json,usage_reservation_id,error_code,created_at,completed_at | Cache key includes principal/text/JD/locale/prompt/rubric/model versions; no cross-user document sharing. |
| usage_buckets | principal_key,feature,period_start,period_end,allowance,reserved,consumed; unique principal/feature/period; nonnegative counters | Atomic conditional reserve; durable distributed meter. |
| usage_events | bucket_id,request_key unique,kind(reserve/consume/release/grant),units,job_id | Provider success consumes once; failure releases once. |
| purchase_orders | user_id/org_id,plan_id,catalog_version,amount_paise,currency,provider_order_id unique,status,created_at | Immutable server expected order and owner. |
| payment_events | provider,event_id,payment_id,payload_hash,verified_at,processed_at,status,error_code; unique provider/event | Authenticate raw body before durable processing; unique actual payment separately. |
| entitlement_grants | purchase_id,principal_id,plan_id,feature,quantity,valid_from,expires_at,revoked_at; unique purchase/feature | Nonrecurring actual grants. |
| scenario_versions | scenario_id,version,slug,category,prompt_json,public_starter_files,level_count,access_class,non_affiliation_notice,published_at; unique scenario/version | Original authored prompts; explicit IP-safe provenance. |
| scenario_hidden_tests | scenario_version_id,level,test_id,input,expected,harness_version | Server-only storage and retrieval. |
| scenario_attempts | user_id,scenario_version_id,started_at,submitted_at,current_level,code_hash,judge_status,verified_test_summary,timed_assessment_id | Prior-level tests remain passing to unlock next level. |
| project_connections | user_id,github_account_id,encrypted_token_ref,scopes,expires_at,revoked_at | No token in browser/public DB/logs; explicit private-repo access. |
| project_audits | user_id,repo_id,repo_full_name,commit_sha,audit_version,status,stages_json,job_id,started_at,completed_at,expires_at | Immutable snapshot; at most three selected projects; pending/fail/pass distinguished. |
| project_evidence | audit_id,kind,path,commit_sha,redacted_summary,observed_at,source_url,confidence | Never retain raw detected secrets in report/logs. |
| project_defenses | audit_id,questions_json,answers_json,rubric_version,evaluated_at,evidence_json,digest | Three questions grounded in retrieved file paths/functions; two-line supported digest. |
| readiness_snapshots | user_id,rubric_version,dsa_score0..40,projects_score0..40,resume_score0..20,composite nullable,eligible,evidence_refs,generated_at | No total before prerequisites; no paid/streak/mock-count input. |
| searchable_profiles | user_id unique,consent_version,graduation_year,location,ctc_band,readiness_snapshot_id,verified_project_count,search_document tsvector,embedding vector(1536) nullable,embedding_model,source_hash | Only eligible consented real profiles; GIN+vector index; no email/phone in embedding/document. |
| recruiter_orgs/recruiter_memberships | org name,domain,verification_status; membership(org_id,user_id) unique,role,status | Server-verified organization and member access. |
| recruiter_jobs/hiring_kits | org/owner,JD text/hash,stack_filters,kit_version,result,status,source_benchmarks,created_at | Real role for introductions; private kit is free utility. |
| intro_credit_batches | org_id,purchase_id unique,granted,available,reserved,consumed,valid_from,expires_at,revoked_at; nonnegative/conservation constraints | Lock batches consistently; expiration cannot create new value. |
| intro_requests | org_id,job_id,candidate_id,batch_id,status(pending/accepted/declined/expired/revoked),requested_at,decision_at,expires_at; unique(org_id,job_id,candidate_id) | Candidate-only decision; seven-day response window constrained by explicit grant expiry policy. |
| intro_credit_events | batch_id,intro_id,kind,units,idempotency_key unique,created_at | Ledger event and intro state update in same transaction. |
| concierge_requests | org_id,job_id,requester_id,status,assigned_to nullable,requested_at,target_response_at nullable,responded_at | Real human workflow, no fictitious fulfilment. |
| campus_drives/drive_members | creator,title,type(mock_oa/roast_off),90min start/end,problem/scenarioIDs,invite_token_hash,status; member(drive_id,user_id) unique,joined_at | Club organizer does not imply institutional admin authority. |
| referral_events/referral_rewards | referrer,referred_user,campaign,qualifying_action,created_at; unique referred_user/campaign and reward referrer/campaign/threshold | Two distinct qualifying classmates; self-referral/duplicate reward prohibited. |
| background_jobs/outbox | kind,owner,payload_ref,idempotency_key unique,status,attempts,next_run_at,lease_expires_at,redacted_error | Durable jobs, bounded retries, scheduler authentication. |
| erasure_jobs/security_audit | user pseudonymous reference,state,cleanup_checklist,requested/completed times; event type/time/outcome,retention_expiry | Full deletion verification; minimal approved retained security/billing set. |

### Transaction rules

Roast: validate bounded upload → verify Turnstile hostname/action → derive signed principal → private cache lookup → unique job and atomic quota reservation → bounded provider request → validate JSON and exact source quotes → persist result and consume once. Concurrent same input returns existing job/status. Provider failure releases reservation and returns honest retryable error. Free first roast anonymous; OAuth unlocks second plus one JD match, joining anonymous history only after proof of cookie possession. Duplicate PDF hash alone cannot expose another person's resume. Locale/JD/model/rubric changes alter cache identity. Turnstile is not transaction idempotency. Referral URL visit alone earns no reward.

Payment: create expected server catalog order → verify callback/webhook signature → lock order/payment → validate captured status, amount paise, INR, plan/owner binding → grant once → acknowledge. Event-ID dedup alone is insufficient because separate event types can reference same payment. Processed state commits with entitlement. Refund resolves original payment/grants, never substitutes refund ID as payment ID. Unknown plans rejected, never mapped to legacy monthly.

Introduction: verified org+real job+currently eligible consenting candidate → return existing tuple if present → lock valid batch → reserve one+insert request+ledger atomically. Candidate accept locks request/batch and consumes once; decline/seven-day timeout releases once. Released credit from an expired batch remains expired. Recheck consent/erasure at accept and contact retrieval. No contact data in search/preload/export/analytics. Scheduler plus lazy expiry checks handles missed jobs.

Search: consent and graduation/location/CTC/readiness/project filters before ranking; combine actual vector and full-text rankings with RRF and stable tie-breaks. If embeddings unavailable, clearly label lexical matching on actual profiles; never fabricate vectors/matches. Recheck current consent at response time.

Erasure: immediately revoke discoverability/contact grants → invalidate sessions/connections → delete private resumes/assets/cards/vectors/queued payloads → cancel pending jobs/intros → request processor cleanup → verify completion. Retain only documented minimal security/billing data with separate access and scheduled expiry. Document backups/provider retention. Row cascade alone is insufficient.

## New routes, APIs and module boundaries

Create app entry pages for roast,practice,readiness,recruiters,campus-drive and u/[handle]; existing dynamic problem page serves two-sum. Add focused uploader/result/card, scenario workspace, evidence rubric/project audit, recruiter JD/shortlist/intro, and event components. New server modules under lib/server/v2: db/contracts/catalog/consent/roasts/entitlements/billing/scenarios/project-audits/safe-fetch/readiness/matching/introductions/campus-drives/erasure/jobs. Avoid one replacement megafile. All service-key imports server-only.

Recommended new API paths and contracts (equivalent reuse of existing handlers acceptable):

- POST /api/v2/roasts; GET /api/v2/roasts/[id]; GET /api/v2/roasts/[id]/card: principal-owned multipart jobs/results/redacted PNG.
- GET/POST /api/v2/consents: purpose-specific current state and append-only decisions.
- POST /api/v2/projects/audits; GET /api/v2/projects/audits/[id]; POST /api/v2/projects/audits/[id]/defense: max3 repos, durable stages, owner questions/answers.
- GET /api/v2/readiness; GET /api/v2/profiles/[handle]: owner rubric and separate consent-only public projection.
- POST /api/v2/recruiters/kits; GET /api/v2/recruiters/kits/[id]/export: bounded free JD utility, actual PDF/Markdown, no contact list.
- POST /api/v2/recruiters/matches: org-bound consent-first filters and masked DTO.
- POST /api/v2/recruiters/introductions; POST /api/v2/introductions/[id]/decision; GET /api/v2/recruiters/introductions/[id]/contact: reserve, candidate decision, accepted-org-only reveal.
- POST /api/v2/recruiters/concierge: persisted request/status, honest operational estimate.
- POST/GET /api/v2/campus-drives; POST /api/v2/campus-drives/[id]/join: real90-minute event, signed invite and participant consent.
- POST /api/v2/referrals/claim: verified distinct qualifying peers, unique reward.
- POST /api/v2/account/erase: authenticated deletion request and cleanup status.
- POST /api/v2/internal/jobs: authenticated scheduler worker, never unrestricted public job execution.

Authorization must be object-level on every request, not only a page guard.

## Pricing and scoring contract

| Recommended stable plan ID | Paise | Validity | Grant |
|---|---:|---:|---|
| roast-pro | 9900 | Unspecified in original brief | Proposed default: one deep JD rewrite usable30days; record as product decision and display before checkout. |
| sprint-30 | 29900 | 30days | Paid scenario practice; only actually implemented bounded extras. |
| season-120 | 79900 | 120days | Same paid practice across season; show exact expiresAt. |
| recruiter-starter-15 | 299900 | 60days | 15 accepted intros. |
| recruiter-growth-60 | 799900 | 30days | 60 accepted intros; JD Radar only if real. |

Prices/counts/durations except Roast Pro quantity/expiry come from user. IDs are architecture choices. Do not sell an undefined pack or silently call proposed default user-specified. No recurring UPI mandate, lifetime, unlimited voice, paid rank boost or unsupported campus-report bundle. Tax/refund terms must reflect actual business setup.

Readiness =40DSA (Easy≤10,Medium/Hardbreadth15,timedsituational15)+40projects(contributions10,liveness/hygiene10,architecture/tests10,defense10)+20resume evidence alignment. At least10 distinct canonical server-verified problems and one eligible completed project audit before composite. Job completed with failed/missing evidence is not verified audit. Up to3 projects aggregated by declared deterministic rubric, not multiplying40 by repo count. Publish versioned point criteria and fixtures. Streaks/payments/mock-count/resume-count contribute zero. Equivalent free situational assessment ensures payment-independent ceiling. Show category progress with Not Assessed total before eligibility. This is evidence/performance score, not validated employment probability.

## Source-grounded V1 smells and replacements

| Source | Observed issue | Replacement |
|---|---|---|
| components/layout/topbar.tsx | Mixed Problems/Roaster/AIInterview/Campuses/Pricing/Admin plus upgrade emoji | Three student tabs and separate shells. |
| data/hiring-os.ts | Fixed sample proof scores/company scores/history/candidate structures | No live synthetic profiles; labeled anonymized example only in demo. |
| data/pricing-plans.ts | Old499/1499 student pricing, monthly/lifetime aliases, topups/campusERP/recruiterbulk plans | One immutable V2 catalog with actual validity. |
| lib/server/platform-data.ts | .codeorbit-cache filesystem writes, swallowed failures/defaults; fixed mockInterviewsCompleted:1 and count-based scores | Durable repositories, failures explicit, evidence rubric. |
| lib/server/ai-shield.ts | Process-local quota/file cache and heuristic assessment fallback | Durable meters/private caches and honest unavailable state. |
| billing/webhook route | Process Set records event before HMAC; restart/eviction loses replay; unknown plans default monthly | Authenticate first, durable idempotent payment/grant transaction. |
| gauntlet-engine | Founder-name/identity credits helper | Persisted grants, test fixtures outside production. |
| campus/nirf-export | Fixed78.4/340-style metrics and certification framing | Freeze callable endpoint and claims. |
| schema0004 | Broad using(true) membership/consent and unrestricted proctor insert; bundled purpose defaults | Restrictive forward migration, independent consent. |
| submit route | Canonical judging valuable; unknown problem fallback can use caller input/expectedOutput | Reject unofficial IDs for verified submit. |
| resume/parse route | pdf-parse v1-style default function; no integrated durable hash/Turnstile meter | v2 bounded parser and atomic roast pipeline. |
| gemini helper | Old model defaults/fixed RPM assumptions | Model-specific adapter and actual account capability checks. |
| interview components/APIs/hook | Voice/webcam/gaze paths persist | Freeze imports, APIs, token issuance and permissions. |
| landing/layout/loading/styles | Dense multifeature framing, gradients/badges/blocking load | Render-reviewed monochrome+accent, task skeletons, oneCTA. |
| public/leaderboard/recruiter views | PII/consent must be verified at all projections, not only visual masking | Allowlisted DTOs; no email/phone before accepted intro. |
| tests/verification scripts | V1 pricing/feature assertions and source-shape checks | Preserve behavioral security intent, test changed outcomes and real concurrency. |

This is a source audit, not a claim that every rendered page has been inspected or all runtime security proven. Appearance alone cannot determine whether AI authored a design. Agent3 must collect rendered/response evidence.

## Provider feasibility and verified primary sources

- [Gemini3.1Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) exists and documents structured outputs. [Thinking controls](https://ai.google.dev/gemini-api/docs/thinking) list minimal support; configure the actual API correctly. Minimal does not guarantee zero tokens. Model documentation distinguishes free/paid data handling; choose appropriate processing/disclosures for resumes. Account access not tested by Agent1.
- [Turnstile server validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) requires Siteverify, five-minute tokens and intended single use; concurrent redemption can propagate, so app-level dedup remains necessary. Validate hostname/action. Explicit local-only test configuration; production missing keys fails closed.
- [GitHub REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) generally allow authenticated5000/hour, with secondary/endpoint limits; anonymous public IP budget is small. Cache commitSHA, paginate and honor retry headers. No unlimited audit assumption.
- [Official DPDP Rules publication](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025%3B): phased rules require legal interpretation; implementing controls is not certification. Minimize retained metadata and separately review statutory billing/security retention.

Actual provider readiness must be demonstrated: real Gemini JSON; parser runtime/build; Firebase Google/GitHub callback on preview domain; real Turnstile hostname; Supabase migration/RLS/atomic RPC; vector extension and embedding endpoint if enabled; safe GitHub tokens; Razorpay test checkout/webhook/refund convergence; background scheduler and constrained demo fetch. Vercel team403 previously occurred and user chose to continue without access; do not assume access/deployability. Agent1 has not read provider keys, private repositories or real customer data.

Repo audits: immutableSHA, capped files/history/bytes, meaningful diff analysis excluding generated/vendor files, declared scan coverage, explicit private-repo access, never execute repo instructions/scripts. Treat resume/JD/code as untrusted model input. Secret result is no findings within scanned scope, not guaranteed zero secrets. Question files must actually be retrieved. Missing provider evidence stays pending/unavailable.

Demo validation: allowlistedhttp/https, no URL credentials, publicDNS/IP checks at every redirect, block private/loopback/linklocal/metadata, redirect/bytes/type limits and45s deadline. Rendered checks require isolated worker with no user credentials and outbound controls. This is an async job, not an unbounded request chain.

## Agent2/3 handoff and acceptance evidence

Agent2 records exact changes, migration status, env names, implementation choices and deviations. Required names: existing Firebase config; GEMINI_API_KEY and model configuration; NEXT_PUBLIC_TURNSTILE_SITE_KEY; TURNSTILE_SECRET_KEY; SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY; optional OPENAI_API_KEY+embedding model; existing RAZORPAY_*; OAuth callback configuration; scheduler secret; encrypted token key/reference. Prefer retained Razorpay over redundant new Cashfree integration. Never print values. No provider error becomes fabricated success.

Agent3 runs typecheck:web, build:web or applicable build, run-all-verifications and new behavioral suites. Evidence required: samePDF/concurrent roast charges once; cache privacy+version/locale/JD; failed provider releases quota; exact anonymous→OAuth allowance; hidden expectedOutput spoof rejected; unknown canonicalID rejected; server entitlements; progressive previous-level tests; deterministic evidence gating; score independent of payment/streak; org isolation/consent withdrawal; intro concurrent request/accept/decline/expiry conservation; callback/webhook/replay/refund convergence; erasure across files/vectors/jobs; PII redaction; frozen API denial; actual PDF/Markdown and1200x630PNG outputs.

Browser walkthrough all10 routes at1440,390,658px: keyboard/focus/reduced motion, no console errors or overflow/broken links; anonymous roast/Hinglish/OAuth; Python run+server submit; actual project audit; recruiter kit+honest empty shortlist. Measure4G target with stated device/network/cache; local screenshot is not performance proof. Source grep is not end-to-end evidence.

CEO cannot approve without all10 gates evidenced. Missing provider account, applied migration, scheduler, OAuth/checkout or browser run is BLOCKED/FAIL, not fabricated PASS. Rejection tickets identify exact defect; three identical failures trigger architecture redesign. This agent neither pushes nor deploys nor merges.


---

## Delta Audit & Completion Spec (Loop 1 Resume)

Verified against `codeorbit-v2.nosync` after resolving iCloud `dataless` storage eviction via `.nosync` worktree isolation. Baseline `./node_modules/.bin/tsc -p apps/web/tsconfig.json --noEmit` executed in `3.75s` with 1 baseline error:
- `apps/web/src/types/pdf-parse.d.ts` shadows `pdf-parse@^2.4.5` built-in ESM typings (`PDFParse` export), failing `api/v2/[...action]/route.ts:65` and mismatching `lib/server/resume-utils.ts`. Fix by replacing legacy declaration cleanly and updating `resume-utils.ts` to use `PDFParse` v2.

### Critical V2 Gaps Scheduled for Agent 2 Execution
1. **Database & RPC Extensions (`apps/web/src/db/v2.sql`):**
   - Add `v2_ip_buckets` (anonymous IP rate limits for `/roast`), `v2_referrals` + `v2_claim_referral` (+1 Deep Roast after 2 distinct signed-in classmate referees complete a roast), `v2_project_evidences` & `v2_project_defenses` (4-stage GitHub proof + 3-Q file-grounded defense), `v2_scenario_attempts` (Free + Paid scenarios, progressive level 1..4 unlock + situational score), `v2_search_profiles` (`tsvector` GIN index + optional pgvector HNSW), transactional `v2_request_intro`, `v2_resolve_intro`, and 7-day auto-expiry `v2_expire_intros`.
2. **Backend Decomposition (`apps/web/src/lib/server/v2/`):**
   - `roasts.ts`: magic-byte + `<=5MB` PDF validation, `pdf-parse` v2 (`PDFParse`), SHA-256 text cache, Cloudflare Turnstile check + IP rate limit (`v2_ip_buckets` / in-memory fallback), `locale=en|hinglish`, signed-in Roast #2 + 1 Free JD Match (`jdMatch`), `?ref=HANDLE` credit claim, 2 non-fabricated rewritten bullets.
   - `scenarios.ts`: Free Equivalent Situational Drill (`free-situational`) + Paid 2026 Simulations (`ledger`, `ttl-store`, `dispatch`) with 4 progressive levels, Node VM server test runner, cached Socratic hints (`ai_cache`), equal 15-pt readiness ceiling regardless of payment tier.
   - `project-audits.ts`: Stage 1 GitHub OAuth REST forensics (`>=8` commits across `>=7` days, fork post-commit attribution), Stage 2 regex secret-leak & hygiene scan, Stage 3 SSRF-safe 45s DNS-checked HTTPS live demo body check, Stage 4 Gemini 2.5 Flash (`thinkingBudget: 0`) 3-Q repo-file-grounded defense + 2-line recruiter digest.
   - `readiness.ts`: Server-computed 100-pt rubric (`Coding 40 [Easy cap 10, Breadth 15, Situational 15] + Projects 40 [up to 3 repos] + Resume Alignment 20`), returning `total: null` ("Not Assessed") until `uniqueVerifiedDsa >= 10 && eligibleProjects >= 1`.
   - `matching.ts` & `introductions.ts`: Recruiter 4-part Anti-AI Hiring Kit + explicitly labeled India 2026 indicative fresher CTC calibration + Markdown/PDF export; hybrid `tsvector` + semantic RRF candidate search (`opt_in_recruiter = true`, `over_18 = true`, strict masked DTO, `<3` matches -> 48h `v2_concierge` form); transactional Reserve -> Candidate Accept (reveals `contact_email`) / Decline / 7-day auto-release credits.
   - `billing.ts` + `api/platform/billing/webhook/route.ts`: Shared Razorpay HMAC-SHA256 verification and idempotent `v2_payment_events` convergence calling `v2_capture_payment` & `v2_refund_payment` on unified V2 INR passes (`₹99`, `₹299`, `₹799`, `₹2,999`, `₹7,999`).
   - `account.ts`: 18+ gate, separate Peer & Recruiter opt-ins, referral stats, and 1-click cascading DPDP erasure + anonymized 1-year `v2_security_log` + Firebase/Supabase auth cleanup.
3. **Frontend Craft & Security Reconciliation:**
   - Replace stale ₹499/₹1,499/fake profile (`aarav-mehta`) references across `data/pricing-plans.ts`, `data/platform-config.ts`, `data/hiring-os.ts`, and frozen UI components.
   - Upgrade `lib/auth-context.tsx` to provide first-class GitHub OAuth (`read:user public_repo`) capturing provider `accessToken` safely, alongside Google OAuth and email/password.
   - Split monolithic `components/v2/workflows.tsx` into modular accessible components, add route `loading.tsx` shimmer skeletons for all V2 routes, upgrade `api/v2-card/route.tsx` PII-redacted 1200x630 PNG social card, and ensure responsive perfection across 1440px, 658px, and 390px viewports.
4. **Verification Suite Reconciliation:**
   - Update `scripts/verify-truth-table.mjs`, `scripts/verify-phase-4-billing.mjs`, `scripts/test-e2e-smoke.mjs`, `scripts/adversarial-security-test.mjs` and add `scripts/test-v2-market-reset.mjs` to `scripts/run-all-verifications.mjs` matching V2 architecture with zero relaxed security assertions.

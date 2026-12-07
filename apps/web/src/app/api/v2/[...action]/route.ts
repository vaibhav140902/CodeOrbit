import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, extractViewerFromHeaders, AuthenticationError } from "@/lib/server/auth-guard";
import { V2Error, eq, listActiveGrants, store } from "@/lib/server/v2-store";
import {
  accountSchema,
  introDecisionSchema,
  introRequestSchema,
  projectAuditInputSchema,
  projectDefenseSubmitSchema,
  scenarioActionSchema,
  scenarioHintSchema,
  searchCandidatesSchema,
} from "@/lib/v2/schemas";
import { enforceIpBucket, executeRoast } from "@/lib/server/v2/roasts";
import { getScenarioHint, runScenarioEvaluation, submitScenarioAttempt } from "@/lib/server/v2/scenarios";
import { listGithubReposForUser, startProjectAudit, submitProjectDefense } from "@/lib/server/v2/project-audits";
import { computeUserReadiness } from "@/lib/server/v2/readiness";
import { generateHiringKit, searchCandidatesHybrid } from "@/lib/server/v2/matching";
import {
  decideCandidateIntro,
  ensureRecruiterOrg,
  getRecruiterIntroOverview,
  listCandidateIntros,
  requestDoubleOptInIntro,
} from "@/lib/server/v2/introductions";
import { createV2Order, verifyV2Payment } from "@/lib/server/v2/billing";
import { getReferralProgress, performDpdpAccountErasure, saveV2Account } from "@/lib/server/v2/account";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function fail(e: unknown) {
  if (e instanceof AuthenticationError) {
    return respond({ message: "Please sign in to continue." }, 401);
  }
  if (e instanceof z.ZodError) {
    return respond({ message: e.issues[0]?.message || "Please check the supplied fields." }, 400);
  }
  if (e instanceof V2Error) {
    return respond({ message: e.message }, e.status);
  }
  return respond({ message: "This operation could not be completed safely. Please retry later." }, 503);
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ action: string[] }> }) {
  try {
    const action = (await params).action.join("/");

    if (action.startsWith("public/")) {
      const handle = action.slice(7);
      if (!/^[a-z0-9-]{3,30}$/.test(handle)) {
        return respond({ message: "Profile unavailable." }, 404);
      }
      const rows = await store<
        Array<{ user_id: string; handle: string; target_role?: string | null; headline?: string | null; skills?: string[] }>
      >(
        `v2_profiles?handle=eq.${eq(handle)}&peer_consent=eq.true&adult_confirmed=eq.true&deleted_at=is.null&limit=1`
      );
      if (!rows[0]) return respond({ message: "Profile unavailable." }, 404);

      const assessment = await computeUserReadiness(rows[0].user_id);
      return respond({
        handle: rows[0].handle,
        targetRole: rows[0].target_role || "Software Engineer",
        headline: rows[0].headline || "",
        skills: rows[0].skills || [],
        readiness: {
          ...assessment,
          // Never expose raw emails or internal IDs in public peer view
          latestRoast: assessment.latestRoast
            ? {
                score: assessment.latestRoast.result?.score ?? null,
                roleTag: assessment.latestRoast.result?.roleTag ?? null,
              }
            : null,
        },
      });
    }

    if (action.startsWith("drive/")) {
      const token = z.string().uuid().parse(action.slice(6));
      const rows = await store<Array<Record<string, unknown>>>(
        `v2_drives?invite=eq.${token}&select=id,title,kind,starts_at,ends_at,invite,referrer`
      );
      if (!rows[0]) return respond({ message: "Drive not found." }, 404);
      const countRows = await store<Array<{ user_id: string }>>(
        `v2_drive_members?drive_id=eq.${eq(String(rows[0].id))}&select=user_id`
      ).catch(() => []);
      return respond({ ...rows[0], participantCount: countRows.length });
    }

    const viewer = await requireAuth(req.headers);
    const uid = viewer.uid!;

    if (action === "account") {
      const rows = await store<Array<Record<string, unknown>>>(
        `v2_profiles?user_id=eq.${eq(uid)}&deleted_at=is.null&limit=1`
      );
      return respond(rows[0] || null);
    }

    if (action === "readiness") {
      return respond(await computeUserReadiness(uid));
    }

    if (action === "history") {
      return respond(
        await store(
          `v2_jobs?owner=eq.${eq("user:" + uid)}&status=eq.complete&select=id,kind,result,created_at&order=created_at.desc&limit=20`
        )
      );
    }

    if (action === "billing") {
      const [grants, orders] = await Promise.all([
        listActiveGrants(uid),
        store<Array<Record<string, unknown>>>(
          `v2_orders?user_id=eq.${eq(uid)}&select=id,plan_id,amount,currency,status,created_at&order=created_at.desc&limit=15`
        ).catch(() => []),
      ]);
      return respond({ grants, orders });
    }

    if (action === "referrals") {
      return respond(await getReferralProgress(uid));
    }

    if (action === "github-repos") {
      const ghToken = req.headers.get("x-github-token") || "";
      return respond({ repos: await listGithubReposForUser(ghToken) });
    }

    if (action === "intros") {
      return respond({ intros: await listCandidateIntros(uid) });
    }

    if (action === "recruiter/overview") {
      return respond(await getRecruiterIntroOverview(uid));
    }

    if (action === "scenario-progress") {
      return respond({
        attempts: await store(
          `v2_scenario_attempts?user_id=eq.${eq(uid)}&select=scenario_id,highest_level,passed_levels,score,updated_at`
        ),
      });
    }

    return respond({ message: "Route not found." }, 404);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string[] }> }) {
  try {
    const action = (await params).action.join("/");

    if (action === "roast") {
      const viewer = await extractViewerFromHeaders(req.headers);
      const { payload, cookie } = await executeRoast(req, viewer.uid);
      const response = respond(payload);
      if (cookie) {
        response.cookies.set("co_v2_anon", cookie, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 86400 * 30,
        });
      }
      return response;
    }

    if (action === "scenario-run") {
      const body = scenarioActionSchema.parse(await req.json());
      const viewer = await extractViewerFromHeaders(req.headers);
      await enforceIpBucket(req, "scenario_run", viewer.uid ? 120 : 30, 3600);
      if (body.scenarioId !== "free-situational") {
        // Paid scenarios require auth + active pass to run interactive suites
        const { assertScenarioEntitlement } = await import("@/lib/server/v2/scenarios");
        await assertScenarioEntitlement(body.scenarioId, viewer.uid);
      }
      return respond(await runScenarioEvaluation(body.scenarioId, body.level, body.code));
    }

    const viewer = await requireAuth(req.headers);
    const uid = viewer.uid!;
    const body = await req.json();

    if (action === "account") {
      const input = accountSchema.parse(body);
      return respond(await saveV2Account(uid, input));
    }

    if (action === "erase") {
      if (body?.confirm !== "ERASE") {
        throw new V2Error("Confirm account erasure by passing confirmation.", 400);
      }
      const res = respond(await performDpdpAccountErasure(uid));
      res.cookies.delete("co_v2_anon");
      return res;
    }

    if (action === "project-audit") {
      const input = projectAuditInputSchema.parse(body);
      const ghToken = req.headers.get("x-github-token") || undefined;
      return respond(await startProjectAudit(uid, input.repo, input.demoUrl || undefined, ghToken));
    }

    if (action === "project-defense") {
      const input = projectDefenseSubmitSchema.parse(body);
      return respond(await submitProjectDefense(uid, input.projectId, input.answers));
    }

    if (action === "scenario-submit") {
      const input = scenarioActionSchema.parse(body);
      return respond(await submitScenarioAttempt(uid, input.scenarioId, input.level, input.code));
    }

    if (action === "scenario-hint") {
      const input = scenarioHintSchema.parse(body);
      return respond(await getScenarioHint(uid, input.scenarioId, input.level, input.code));
    }

    if (action === "hiring-kit") {
      const { jd } = z.object({ jd: z.string().min(80).max(15000) }).parse(body);
      return respond(await generateHiringKit(uid, jd));
    }

    if (action === "recruiter/org") {
      const { companyName } = z.object({ companyName: z.string().trim().min(2).max(100) }).parse(body);
      const org = await ensureRecruiterOrg(uid, companyName);
      return respond({ org });
    }

    if (action === "search") {
      const input = searchCandidatesSchema.parse(body);
      return respond(await searchCandidatesHybrid(uid, input));
    }

    if (action === "intros/request") {
      const input = introRequestSchema.parse(body);
      return respond(await requestDoubleOptInIntro(uid, input));
    }

    if (action === "intros/decision") {
      const input = introDecisionSchema.parse(body);
      return respond(await decideCandidateIntro(uid, viewer.email, input));
    }

    if (action === "concierge") {
      const { jobId } = z.object({ jobId: z.string().uuid() }).parse(body);
      const jobs = await store<Array<{ id: string }>>(
        `v2_jobs?id=eq.${eq(jobId)}&owner=eq.${eq("user:" + uid)}&kind=eq.hiring-kit`
      );
      if (!jobs[0]) throw new V2Error("Hiring kit not found.", 404);
      await store("v2_concierge", {
        method: "POST",
        body: JSON.stringify({ user_id: uid, job_id: jobId, status: "requested" }),
      });
      return respond({
        message: "48-hour sourcing concierge request logged. Our curation desk will follow up on verified channels.",
      });
    }

    if (action === "campus-drive") {
      const input = z
        .object({
          title: z.string().min(4).max(100),
          kind: z.enum(["mock_oa", "roast_off"]),
          startsAt: z.string().datetime(),
          ref: z
            .string()
            .regex(/^[a-z0-9-]{3,30}$/)
            .optional(),
        })
        .parse(body);
      const start = new Date(input.startsAt);
      if (start.getTime() < Date.now() - 60_000) {
        throw new V2Error("Choose a future start time.", 400);
      }
      const rows = await store<Array<{ invite: string }>>("v2_drives", {
        method: "POST",
        body: JSON.stringify({
          owner: uid,
          title: input.title,
          kind: input.kind,
          starts_at: start.toISOString(),
          ends_at: new Date(start.getTime() + 90 * 60000).toISOString(),
          referrer: input.ref || null,
        }),
      });
      return respond({ invite: rows[0].invite });
    }

    if (action === "join-drive") {
      const { invite } = z.object({ invite: z.string().uuid() }).parse(body);
      const rows = await store<Array<{ id: string; ends_at: string }>>(
        `v2_drives?invite=eq.${invite}&select=id,ends_at`
      );
      if (!rows[0] || Date.parse(rows[0].ends_at) < Date.now()) {
        throw new V2Error("This drive has ended or is unavailable.", 404);
      }
      await store("v2_drive_members?on_conflict=drive_id,user_id", {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates" },
        body: JSON.stringify({ drive_id: rows[0].id, user_id: uid }),
      });
      return respond({ joined: true });
    }

    if (action === "checkout") {
      const { planId } = z.object({ planId: z.string().min(2).max(50) }).parse(body);
      return respond(await createV2Order(uid, planId));
    }

    if (action === "billing/verify") {
      const input = z
        .object({
          orderId: z.string().min(4),
          paymentId: z.string().min(4),
          signature: z.string().min(10),
        })
        .parse(body);
      return respond(await verifyV2Payment(uid, input));
    }

    return respond({ message: "Route not found." }, 404);
  } catch (e) {
    return fail(e);
  }
}

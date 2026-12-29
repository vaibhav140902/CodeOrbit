import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { roastSchema, type RoastResult } from "../../v2/schemas.ts";
import {
  V2Error,
  digest,
  getV2Profile,
  hasActivePass,
  modelJson,
  rpc,
  store,
} from "../v2-store.ts";

interface JobRow {
  id: string;
  status: string;
  result: unknown;
  acquired: boolean;
}

const memoryIpHits = new Map<string, { count: number; resetAt: number }>();

function extractClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip")?.trim() || "127.0.0.1";
}

export async function enforceIpBucket(req: NextRequest, bucketKey: string, limit: number, windowSecs: number) {
  const secret = process.env.V2_SESSION_SECRET?.trim() || "v2_ip_fallback_salt";
  const ipHash = createHmac("sha256", secret).update(extractClientIp(req)).digest("hex");

  try {
    const allowed = await rpc<boolean>("v2_hit_ip_bucket", {
      p_ip_hash: ipHash,
      p_bucket: bucketKey,
      p_window_secs: windowSecs,
      p_limit: limit,
    });
    if (!allowed) {
      throw new V2Error("Too many requests from this network right now. Sign in or retry shortly.", 429);
    }
  } catch (err) {
    if (err instanceof V2Error && err.status === 429) throw err;
    const now = Date.now();
    const key = `${ipHash}:${bucketKey}`;
    const existing = memoryIpHits.get(key);
    if (!existing || existing.resetAt <= now) {
      memoryIpHits.set(key, { count: 1, resetAt: now + windowSecs * 1000 });
      return;
    }
    if (existing.count >= limit) {
      throw new V2Error("Too many requests from this network right now. Sign in or retry shortly.", 429);
    }
    existing.count += 1;
  }
}

export async function verifyTurnstile(req: NextRequest, token: string, uid?: string) {
  if (uid) return;
  if (process.env.NODE_ENV !== "production" && process.env.V2_ALLOW_LOCAL_CHALLENGE === "true") {
    return;
  }
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret || !token) {
    throw new V2Error("Please complete the human verification check before uploading.", 400);
  }

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret, response: token }),
    signal: AbortSignal.timeout(10000),
  });
  const data = (await response.json()) as { success?: boolean; action?: string; hostname?: string };
  const host = new URL(req.url).hostname;
  if (!data.success || (data.action && data.action !== "roast") || (data.hostname && data.hostname !== host)) {
    throw new V2Error("Security check expired or invalid. Please retry.", 400);
  }
}

export function resolveAnonSession(req: NextRequest) {
  const secret = process.env.V2_SESSION_SECRET?.trim();
  if (!secret) {
    throw new V2Error("Anonymous uploads are temporarily unavailable. Please sign in to continue.", 503);
  }
  const raw = req.cookies.get("co_v2_anon")?.value || "";
  const [id, sig] = raw.split(".");
  const sign = (v: string) => createHmac("sha256", secret).update(v).digest("hex");

  if (id && sig && /^[a-f0-9-]{36}$/.test(id)) {
    const a = Buffer.from(sign(id));
    const b = Buffer.from(sig);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return { owner: `anon:${id}`, cookie: raw };
    }
  }
  const fresh = randomUUID();
  return { owner: `anon:${fresh}`, cookie: `${fresh}.${sign(fresh)}` };
}

function validateNoInventedMetrics(resumeNormalized: string, result: RoastResult) {
  for (const quote of [...result.weakBullets, ...result.rewrites.map((r) => r.original)]) {
    if (!resumeNormalized.includes(quote.replace(/\s+/g, " "))) {
      throw new V2Error("The AI feedback drifted from your exact resume text. Please retry.", 502);
    }
  }
  for (const pair of result.rewrites) {
    const origNums = new Set((pair.original.match(/\d+(?:[.,]\d+)?%?/g) || []).map((n) => n.toLowerCase()));
    const rewriteNums = pair.rewrite.match(/\d+(?:[.,]\d+)?%?/g) || [];
    for (const num of rewriteNums) {
      if (!origNums.has(num.toLowerCase())) {
        throw new V2Error("Generated rewrite introduced an unverified metric. Retrying cleanly protects resume honesty.", 502);
      }
    }
  }
}

export async function executeRoast(req: NextRequest, uid?: string) {
  if (Number(req.headers.get("content-length") || 0) > 5_500_000) {
    throw new V2Error("Choose a PDF smaller than 5 MB.", 413);
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size > 5_000_000 || file.size < 10) {
    throw new V2Error("Choose a valid PDF between 10 bytes and 5 MB.", 400);
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString() !== "%PDF-") {
    throw new V2Error("Uploaded file failed PDF magic-byte validation.", 400);
  }

  await enforceIpBucket(req, "roast_upload", uid ? 20 : 5, 3600);
  await verifyTurnstile(req, String(form.get("token") || ""), uid);

  const locale = form.get("locale") === "hinglish" ? "hinglish" : "en";
  // Multipart encodes textarea line breaks as CRLF. Count and assess the UI text.
  const jdRaw = String(form.get("jd") || "").replace(/\r\n?/g, "\n").trim();
  const hasJd = jdRaw.length >= 40;
  if (jdRaw && !hasJd) {
    throw new V2Error("Paste at least 40 characters for a Job Description match, or leave blank.", 400);
  }
  if (jdRaw.length > 6_000) {
    throw new V2Error("Job description exceeds 6,000 characters. Shorten it before requesting feedback.", 400);
  }

  const refHandle = String(form.get("ref") || "").trim().toLowerCase();
  const anon = uid ? null : resolveAnonSession(req);
  const owner = uid ? `user:${uid}` : anon!.owner;

  let limit = 1;
  let kind = "roast";
  if (uid) {
    const prof = await getV2Profile(uid);
    const hasPro = await hasActivePass(uid, ["roast-pro", "sprint-30", "season-120"]);
    const bonus = Number(prof.bonus_roasts || 0);
    if (hasJd) {
      kind = "roast-jd";
      limit = hasPro ? 20 : 1; // Free tier gets 1 free JD Match after login!
    } else {
      limit = hasPro ? 30 : 2 + bonus; // Anonymous #1 + Login #2 + referral +1 bonuses
    }
  } else if (hasJd) {
    throw new V2Error("Sign in with Google or GitHub to unlock your 1 Free JD Match.", 401);
  }

  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: bytes });
  let extracted: Awaited<ReturnType<typeof parser.getText>>;
  try {
    extracted = await parser.getText({ pageJoiner: "" });
  } finally {
    await parser.destroy();
  }

  // Page labels and separators are parser output, not evidence supplied by the learner.
  const contentLength = extracted.pages.reduce((sum, page) => sum + page.text.trim().length, 0);
  if (extracted.total > 8 || extracted.text.length > 40000 || contentLength < 100) {
    throw new V2Error("Use a text-based PDF resume (1–8 pages, at least 100 characters).", 400);
  }

  const normalizedResume = extracted.text.replace(/\s+/g, " ").trim();
  const jdHash = hasJd ? digest(jdRaw.replace(/\s+/g, " ")) : "nojd";
  const key = digest(`${normalizedResume}:${locale}:${jdHash}:roast-v2`);

  const job = await rpc<JobRow>("v2_reserve_job", {
    p_owner: owner,
    p_kind: kind,
    p_key: key,
    p_limit: limit,
  });

  // Old JD jobs hashed the full normalized JD but assessed only its first 6,000
  // characters. The key alone cannot tell whether a completed result was partial.
  const refresh = hasJd && job.status === "complete" &&
    (job.result as { jdInputVersion?: number } | null)?.jdInputVersion !== 1;
  if (job.status === "complete" && !refresh) {
    return {
      payload: { id: job.id, result: roastSchema.parse(job.result), cached: true },
      cookie: anon?.cookie,
    };
  }
  if (refresh) {
    // Reclaim only this owner's existing, already-counted slot. A concurrent
    // request must not replace a pending or newly refreshed assessment.
    const filter = new URLSearchParams({
      id: "eq." + job.id, owner: "eq." + owner, kind: "eq." + kind, cache_key: "eq." + key,
      status: "eq.complete", "result->>jdInputVersion": "is.null", select: "id",
    });
    const claimed = await store<{ id: string }[]>("v2_jobs?" + filter, {
      method: "PATCH", body: JSON.stringify({ status: "pending" }),
    });
    if (claimed.length !== 1 || claimed[0]?.id !== job.id) {
      throw new V2Error("Assessment changed. Please retry shortly.", 409);
    }
  } else if (!job.acquired) {
    throw new V2Error("This resume is already being assessed. Please retry shortly.", 409);
  }

  try {
    const toneInstruction =
      locale === "hinglish"
        ? "Write verdict and fixes in crisp, brutally honest Hinglish (technical terms in English, conversational punchy Hindi-English phrasing like senior Indian engineers reviewing a resume)."
        : "Write verdict and fixes in sharp, direct Indian software-engineering hiring language.";

    const jdPrompt = hasJd
      ? `Also compare the resume against this JD and populate jdMatch: { matchedSignals: string[], missingSignals: string[], tailoredTip: string }. JD_DATA: ${JSON.stringify(jdRaw)}`
      : "Omit jdMatch.";

    const rawResult = await modelJson(
      `${toneInstruction} Assess this resume strictly as critique (NOT career readiness). Return JSON with keys: verdict (10..400 chars), score (integer 0..100), roleTag (e.g. "Backend Fresher"), weakBullets (up to 3 EXACT substrings from RESUME_DATA), rewrites (up to 2 objects { original: EXACT substring from RESUME_DATA, rewrite: stronger phrasing WITHOUT inventing ANY numbers, percentages, metrics, employers or tools not already in RESUME_DATA — use qualitative verbs instead of fake digits }), fixes (1..6 short actionable strings). ${jdPrompt} RESUME_DATA: ${JSON.stringify(extracted.text)}`
    );

    const result = roastSchema.parse(rawResult);
    validateNoInventedMetrics(normalizedResume, result);

    await rpc("v2_finish_job", {
      p_owner: owner,
      p_id: job.id,
      p_result: hasJd ? { ...result, jdInputVersion: 1 } : result,
      p_success: true,
    });

    if (!refresh && uid && /^[a-z0-9-]{3,30}$/.test(refHandle)) {
      void rpc("v2_claim_referral", { p_callee: uid, p_ref_handle: refHandle }).catch(() => null);
    }

    return {
      payload: { id: job.id, result, cached: false },
      cookie: anon?.cookie,
    };
  } catch (err) {
    await rpc("v2_finish_job", {
      p_owner: owner,
      p_id: job.id,
      // Restore the original counted slot on refresh failure. Its missing
      // version forces a retry instead of serving the partial result.
      p_result: refresh ? job.result : null,
      p_success: refresh,
    }).catch(() => null);
    throw err;
  }
}

import { createHmac, createSign } from "node:crypto";
import { V2Error, eq, rpc, store, type V2ProfileRow } from "../v2-store.ts";
import { syncSearchProfile } from "./readiness.ts";

export async function saveV2Account(
  uid: string,
  input: {
    adult: true;
    peer: boolean;
    recruiter: boolean;
    handle: string;
    targetRole?: string;
    headline?: string;
    skills?: string[];
  }
) {
  const existing = await store<V2ProfileRow[]>(`v2_profiles?user_id=eq.${eq(uid)}&limit=1`);
  if (existing[0]?.deleted_at) {
    throw new V2Error("This account is erased and cannot be reactivated cleanly.", 403);
  }

  const normalizedSkills = (input.skills || []).map((s) => s.trim()).filter(Boolean).slice(0, 16);
  const rows = await store<V2ProfileRow[]>("v2_profiles?on_conflict=user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify({
      user_id: uid,
      handle: input.handle,
      adult_confirmed: true,
      peer_consent: input.peer,
      recruiter_consent: input.recruiter,
      target_role: input.targetRole?.trim() || existing[0]?.target_role || "Software Engineer",
      headline: input.headline?.trim() || existing[0]?.headline || "",
      skills: normalizedSkills.length ? normalizedSkills : existing[0]?.skills || [],
      consent_version: "2026-12-v1",
      consent_at: new Date().toISOString(),
    }),
  });

  if (rows[0]) {
    await syncSearchProfile(rows[0]).catch(() => null);
  }
  return { saved: true, profile: rows[0] };
}

export async function getReferralProgress(uid: string) {
  const [profileRows, referralRows] = await Promise.all([
    store<Array<{ handle: string | null; bonus_roasts: number }>>(
      `v2_profiles?user_id=eq.${eq(uid)}&select=handle,bonus_roasts&limit=1`
    ),
    store<Array<{ qualified: boolean; credited: boolean }>>(
      `v2_referrals?referrer_uid=eq.${eq(uid)}&select=qualified,credited`
    ).catch(() => []),
  ]);

  const qualifiedCount = referralRows.filter((r) => r.qualified).length;
  const uncreditedCount = referralRows.filter((r) => r.qualified && !r.credited).length;
  return {
    handle: profileRows[0]?.handle || null,
    bonusRoasts: Number(profileRows[0]?.bonus_roasts || 0),
    qualifiedReferrals: qualifiedCount,
    untilNextBonus: 2 - (uncreditedCount % 2),
  };
}

async function deleteFirebaseAuthAccount(uid: string): Promise<boolean> {
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!saRaw) return false;

  try {
    const sa = JSON.parse(saRaw) as {
      client_email?: string;
      private_key?: string;
      project_id?: string;
    };
    if (!sa.client_email || !sa.private_key || !sa.project_id) return false;

    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
    const claims = Buffer.from(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/identitytoolkit",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
      })
    ).toString("base64url");
    const signer = createSign("RSA-SHA256");
    signer.update(`${header}.${claims}`);
    const signature = signer.sign(sa.private_key, "base64url");
    const jwt = `${header}.${claims}.${signature}`;

    const tokRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
    });
    if (!tokRes.ok) return false;
    const { access_token } = (await tokRes.json()) as { access_token?: string };
    if (!access_token) return false;

    const delRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/accounts:delete`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access_token}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ localId: uid }),
      }
    );
    return delRes.ok;
  } catch {
    return false;
  }
}

export async function performDpdpAccountErasure(uid: string) {
  const secret = process.env.V2_SESSION_SECRET?.trim();
  if (!secret) {
    throw new V2Error("Account erasure service secret is unconfigured.", 503);
  }
  const subjectHash = createHmac("sha256", secret).update(uid).digest("hex");
  const erasureId = await rpc<string>("v2_erase", {
    p_user: uid,
    p_hash: subjectHash,
  });

  const deletedProvider = await deleteFirebaseAuthAccount(uid);
  if (deletedProvider) {
    await store(`v2_erasure_jobs?id=eq.${eq(erasureId)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "completed" }),
    }).catch(() => null);
  }

  return {
    id: erasureId,
    status: deletedProvider ? "completed" : "provider_cleanup_pending",
    message: deletedProvider
      ? "All public links revoked, workspace records deleted, and identity provider credentials removed."
      : "Public access revoked and application payloads deleted. Client Firebase session cleanup will finalize removal.",
  };
}

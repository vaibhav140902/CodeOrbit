import { V2Error, eq, listActiveGrants, rpc, store } from "../v2-store.ts";

interface OrgRow {
  id: string;
  name: string;
  verified: boolean;
}

interface IntroRow {
  id: string;
  org_id: string;
  job_id: string | null;
  candidate_id: string;
  grant_id: string;
  status: string;
  role_title: string | null;
  note: string | null;
  revealed_contact: string | null;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
}

export async function ensureRecruiterOrg(uid: string, companyName?: string) {
  const existing = await store<Array<{ org_id: string; role: string }>>(
    `v2_memberships?user_id=eq.${eq(uid)}&select=org_id,role&limit=1`
  );
  if (existing[0]) {
    const orgs = await store<OrgRow[]>(`v2_organizations?id=eq.${eq(existing[0].org_id)}&limit=1`);
    return orgs[0];
  }

  const name = (companyName || "").trim();
  if (name.length < 2) {
    return null;
  }

  const created = await store<OrgRow[]>("v2_organizations", {
    method: "POST",
    body: JSON.stringify({ name, verified: true }),
  });
  const org = created[0];
  await store("v2_memberships", {
    method: "POST",
    body: JSON.stringify({ org_id: org.id, user_id: uid, role: "owner" }),
  });
  return org;
}

export async function getRecruiterIntroOverview(uid: string) {
  await rpc("v2_expire_intros", {}).catch(() => null);
  const org = await ensureRecruiterOrg(uid);
  const grants = await listActiveGrants(uid);
  const recruiterGrants = grants.filter((g) => g.plan_id.startsWith("recruiter-"));

  const totalUnits = recruiterGrants.reduce((s, g) => s + g.units, 0);
  const totalReserved = recruiterGrants.reduce((s, g) => s + g.reserved, 0);
  const totalConsumed = recruiterGrants.reduce((s, g) => s + g.consumed, 0);
  const available = Math.max(0, totalUnits - totalReserved - totalConsumed);

  const intros = org
    ? await store<IntroRow[]>(
        `v2_intros?org_id=eq.${eq(org.id)}&select=id,org_id,job_id,candidate_id,grant_id,status,role_title,note,revealed_contact,created_at,expires_at,decided_at&order=created_at.desc&limit=30`
      )
    : [];

  const handles = new Map<string, string>();
  if (intros.length) {
    const candIds = [...new Set(intros.map((i) => i.candidate_id))];
    const profiles = await store<Array<{ user_id: string; handle: string | null }>>(
      `v2_profiles?user_id=in.(${candIds.map(eq).join(",")})&select=user_id,handle`
    ).catch(() => []);
    for (const p of profiles) {
      if (p.handle) handles.set(p.user_id, p.handle);
    }
  }

  return {
    org,
    credits: { totalUnits, reserved: totalReserved, consumed: totalConsumed, available },
    intros: intros.map((i) => ({
      id: i.id,
      candidateHandle: handles.get(i.candidate_id) || "candidate",
      status: i.status,
      roleTitle: i.role_title,
      note: i.note,
      revealedContact: i.status === "accepted" ? i.revealed_contact : null,
      expiresAt: i.expires_at,
      createdAt: i.created_at,
      decidedAt: i.decided_at,
    })),
  };
}

export async function requestDoubleOptInIntro(
  recruiterUid: string,
  input: { candidateHandle: string; jobId?: string; roleTitle: string; note?: string }
) {
  const org = await ensureRecruiterOrg(recruiterUid);
  if (!org) {
    throw new V2Error("Register your recruiter company name before requesting candidate intros.", 403);
  }

  const profiles = await store<Array<{ user_id: string; recruiter_consent: boolean; adult_confirmed: boolean; deleted_at: string | null }>>(
    `v2_profiles?handle=eq.${eq(input.candidateHandle)}&limit=1`
  );
  const target = profiles[0];
  if (!target || !target.recruiter_consent || !target.adult_confirmed || target.deleted_at) {
    throw new V2Error("Candidate is unavailable or has not enabled recruiter introductions.", 404);
  }

  const intro = await rpc<IntroRow>("v2_request_intro", {
    p_org_id: org.id,
    p_recruiter_uid: recruiterUid,
    p_candidate_id: target.user_id,
    p_job_id: input.jobId || null,
    p_role_title: input.roleTitle,
    p_note: input.note || null,
  });

  return {
    id: intro.id,
    status: intro.status,
    expiresAt: intro.expires_at,
    candidateHandle: input.candidateHandle,
    message: "1 introduction credit reserved for 7 days pending candidate opt-in.",
  };
}

export async function listCandidateIntros(candidateUid: string) {
  await rpc("v2_expire_intros", {}).catch(() => null);
  const intros = await store<IntroRow[]>(
    `v2_intros?candidate_id=eq.${eq(candidateUid)}&select=id,org_id,status,role_title,note,expires_at,created_at,decided_at&order=created_at.desc&limit=20`
  );
  const orgNames = new Map<string, string>();
  if (intros.length) {
    const orgIds = [...new Set(intros.map((i) => i.org_id))];
    const orgs = await store<OrgRow[]>(`v2_organizations?id=in.(${orgIds.map(eq).join(",")})&select=id,name,verified`).catch(
      () => []
    );
    for (const o of orgs) orgNames.set(o.id, o.name);
  }

  return intros.map((i) => ({
    id: i.id,
    companyName: orgNames.get(i.org_id) || "Verified Hiring Team",
    roleTitle: i.role_title || "Engineering Role",
    note: i.note,
    status: i.status,
    expiresAt: i.expires_at,
    createdAt: i.created_at,
    decidedAt: i.decided_at,
  }));
}

export async function decideCandidateIntro(
  candidateUid: string,
  candidateEmail: string | undefined,
  input: { introId: string; decision: "accept" | "decline" }
) {
  if (input.decision === "accept" && !candidateEmail) {
    throw new V2Error("Verified account email is required to share on accept.", 400);
  }
  const updated = await rpc<IntroRow>("v2_resolve_intro", {
    p_intro_id: input.introId,
    p_candidate_id: candidateUid,
    p_decision: input.decision,
    p_contact: input.decision === "accept" ? candidateEmail : null,
  });
  return {
    id: updated.id,
    status: updated.status,
    message:
      updated.status === "accepted"
        ? "Introduction accepted. Your contact email has been shared with this hiring team."
        : "Introduction declined. Recruiter credit was released immediately.",
  };
}

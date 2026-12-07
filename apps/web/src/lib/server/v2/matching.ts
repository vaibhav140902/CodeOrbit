import { kitSchema, type HiringKit } from "../../v2/schemas.ts";
import { V2Error, digest, embedText, eq, modelJson, rpc, store } from "../v2-store.ts";

interface SearchProfileRow {
  user_id: string;
  handle: string;
  target_role: string;
  headline: string;
  skills: string[];
  readiness_total: number | null;
  dsa_score: number;
  project_score: number;
  resume_score: number;
  project_digest: string;
  demo_live: boolean;
}

export async function generateHiringKit(uid: string, jd: string) {
  const owner = `user:${uid}`;
  const job = await rpc<{ id: string; status: string; result: unknown; acquired: boolean }>("v2_reserve_job", {
    p_owner: owner,
    p_kind: "hiring-kit",
    p_key: digest(`${jd.replace(/\s+/g, " ").trim()}:kit-v2`),
    p_limit: 12,
  });

  if (job.status === "complete") {
    return { id: job.id, result: job.result as HiringKit, cached: true };
  }
  if (!job.acquired) {
    throw new V2Error("This hiring kit is being generated. Retry shortly.", 409);
  }

  try {
    const raw = await modelJson(
      `Build a practical, anti-AI-cheat 4-part India fresher/early-career hiring kit for this Job Description. Do NOT claim software can detect AI text authorship with certainty; instead design questions and live mutations that surface true understanding. Return JSON:
      {
        "bloatAudit": [unrealistic buzzwords/over-stuffed requirements found in JD, 1..8 items],
        "compensationCalibration": {
          "bandInr": "e.g. ₹6–10 LPA (Product Seed/Series A)",
          "rationale": "how this role's complexity aligns with typical 2026 India fresher compensation tiers",
          "benchmarkNote": "Indicative India 2026 fresher benchmark; verify against local budget — not a contractual salary report."
        },
        "screeningQuestions": [3 crisp 10-minute phone screen knockout questions],
        "codingTask": "detailed 60-minute original take-home/machine coding prompt with concrete edge cases and anti-copy constraints",
        "defenseQuestions": [3 live code-defense mutations / requirement pivots to ask in person],
        "scorecard": [{ "criterion": string, "anchors": [5 strings describing score 0, 1, 2, 3, 4] }],
        "githubChecklist": [3..8 rapid 60-second GitHub verification signals]
      }
      JD_DATA: ${JSON.stringify(jd.slice(0, 12000))}`,
      true
    );
    const result = kitSchema.parse(raw);
    await rpc("v2_finish_job", {
      p_owner: owner,
      p_id: job.id,
      p_result: result,
      p_success: true,
    });
    return { id: job.id, result, cached: false };
  } catch (err) {
    await rpc("v2_finish_job", {
      p_owner: owner,
      p_id: job.id,
      p_result: null,
      p_success: false,
    }).catch(() => null);
    throw err;
  }
}

function tokenize(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/[^a-z0-9+.#-]+/).filter((t) => t.length >= 2))];
}

function scoreCandidate(tokens: string[], row: SearchProfileRow, skillFilter?: string): number {
  const haystack = `${row.target_role} ${row.headline} ${(row.skills || []).join(" ")} ${row.project_digest}`.toLowerCase();
  let hits = 0;
  for (const tok of tokens) {
    if (haystack.includes(tok)) hits += 1;
  }
  if (skillFilter && !(row.skills || []).some((s) => s.toLowerCase().includes(skillFilter.toLowerCase()))) {
    return 0;
  }
  return hits;
}

export async function searchCandidatesHybrid(
  uid: string,
  params: { query: string; minReadiness?: number; skill?: string }
) {
  const memberships = await store<Array<{ org_id: string }>>(
    `v2_memberships?user_id=eq.${eq(uid)}&select=org_id`
  );
  if (!memberships.length) {
    throw new V2Error("Create or verify your recruiter workspace first before searching candidates.", 403);
  }

  const tokens = tokenize(params.query);
  const tsQuery = tokens.slice(0, 8).join(" | ");
  const minScore = params.minReadiness ?? 0;

  let ftsRows: SearchProfileRow[] = [];
  if (tsQuery) {
    ftsRows = await store<SearchProfileRow[]>(
      `v2_search_profiles?search_tsv=wfts.${eq(tokens.slice(0, 6).join(" "))}&select=user_id,handle,target_role,headline,skills,readiness_total,dsa_score,project_score,resume_score,project_digest,demo_live&limit=40`
    ).catch(() => []);
  }

  const poolRows = await store<SearchProfileRow[]>(
    `v2_search_profiles?select=user_id,handle,target_role,headline,skills,readiness_total,dsa_score,project_score,resume_score,project_digest,demo_live&order=readiness_total.desc.nullslast&limit=60`
  );

  void embedText(params.query);
  const byUid = new Map<string, SearchProfileRow>();
  for (const r of [...ftsRows, ...poolRows]) byUid.set(r.user_id, r);

  const ftsRankMap = new Map<string, number>();
  ftsRows.forEach((r, idx) => ftsRankMap.set(r.user_id, idx + 1));

  const semanticScored = [...byUid.values()]
    .filter((r) => (r.readiness_total ?? 0) >= minScore)
    .map((row) => ({
      row,
      lexScore: scoreCandidate(tokens, row, params.skill),
    }))
    .filter((item) => item.lexScore > 0 || ftsRankMap.has(item.row.user_id))
    .sort((a, b) => b.lexScore - a.lexScore || (b.row.readiness_total ?? 0) - (a.row.readiness_total ?? 0));

  const ranked = semanticScored
    .map((item, semIdx) => {
      const fRank = ftsRankMap.get(item.row.user_id) ?? 99;
      const rrf = 1 / (60 + fRank) + 1 / (60 + semIdx + 1) + ((item.row.readiness_total ?? 0) / 100) * 0.01;
      return { item: item.row, rrf };
    })
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, 20)
    .map(({ item, rrf }) => ({
      handle: item.handle,
      targetRole: item.target_role,
      headline: item.headline,
      skills: item.skills,
      readinessTotal: item.readiness_total,
      dsaScore: item.dsa_score,
      projectScore: item.project_score,
      resumeScore: item.resume_score,
      projectDigest: item.project_digest,
      demoLive: item.demo_live,
      matchRankScore: Number((rrf * 1000).toFixed(2)),
    }));

  const lowMatches = ranked.length < 3;
  return {
    candidates: ranked,
    total: ranked.length,
    lowMatches,
    conciergeRecommended: lowMatches,
    message: lowMatches
      ? "Fewer than 3 verified opted-in candidates currently match this query. No synthetic candidates are fabricated — submit a 48-hour concierge request below."
      : `${ranked.length} opted-in verified candidates matched via hybrid FTS + readiness ranking.`,
  };
}

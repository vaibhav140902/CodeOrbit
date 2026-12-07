import { mockProblems } from "@codeorbit/ui/mock-problems";
import { PREP_QUESTIONS } from "../../../data/prep-catalog.ts";
import { computeReadiness } from "../../v2/catalog.ts";
import { eq, store, type V2ProfileRow } from "../v2-store.ts";

interface SubmissionRow {
  problem_id: string;
}

interface ScenarioRow {
  scenario_id: string;
  score: number;
  highest_level: number;
  passed_levels: number[];
}

export interface ProjectRow {
  id: string;
  repo: string;
  commit_sha: string | null;
  status: string;
  score_contribution: number;
  score_hygiene: number;
  score_architecture: number;
  score_defense: number;
  demo_url: string | null;
  demo_live: boolean;
  digest: string | null;
  defense_questions: string[];
  evidence: Record<string, unknown>;
  created_at: string;
}

interface JobRoastRow {
  id: string;
  kind: string;
  result: { score?: number; roleTag?: string; verdict?: string } | null;
  created_at: string;
}

const DIFFICULTY_MAP = new Map<string, "Easy" | "Medium" | "Hard">();
for (const p of mockProblems) DIFFICULTY_MAP.set(p.id, p.difficulty);
for (const q of PREP_QUESTIONS) if (!DIFFICULTY_MAP.has(q.slug)) DIFFICULTY_MAP.set(q.slug, q.difficulty);

const TOPIC_MAP = new Map<string, string[]>();
for (const p of mockProblems) TOPIC_MAP.set(p.id, p.tags);
for (const q of PREP_QUESTIONS) if (!TOPIC_MAP.has(q.slug)) TOPIC_MAP.set(q.slug, q.topics);

export async function computeUserReadiness(uid: string) {
  const [submissions, scenarios, projects, jobs] = await Promise.all([
    store<SubmissionRow[]>(`v2_submissions?user_id=eq.${eq(uid)}&passed=eq.true&select=problem_id`),
    store<ScenarioRow[]>(`v2_scenario_attempts?user_id=eq.${eq(uid)}&select=scenario_id,score,highest_level,passed_levels`),
    store<ProjectRow[]>(
      `v2_projects?user_id=eq.${eq(uid)}&select=id,repo,commit_sha,status,score_contribution,score_hygiene,score_architecture,score_defense,demo_url,demo_live,digest,defense_questions,evidence,created_at&order=created_at.desc`
    ),
    store<JobRoastRow[]>(
      `v2_jobs?owner=eq.${eq("user:" + uid)}&kind=in.(roast,roast-jd)&status=eq.complete&select=id,kind,result,created_at&order=created_at.desc&limit=5`
    ),
  ]);

  const uniqueIds = [...new Set(submissions.map((s) => s.problem_id))];
  let easyCount = 0;
  let mediumCount = 0;
  let hardCount = 0;
  const solvedTopics = new Set<string>();

  for (const pid of uniqueIds) {
    const diff = DIFFICULTY_MAP.get(pid) || "Easy";
    if (diff === "Easy") easyCount += 1;
    else if (diff === "Medium") mediumCount += 1;
    else hardCount += 1;

    if (diff !== "Easy") {
      for (const t of TOPIC_MAP.get(pid) || []) solvedTopics.add(t);
    }
  }

  const easy = Math.min(10, easyCount * 2);
  const breadth = Math.min(15, Math.round(mediumCount * 2.5 + hardCount * 4 + solvedTopics.size * 0.5));
  const situational = scenarios.reduce((best, s) => Math.max(best, Number(s.score || 0)), 0);

  const completedProjects = projects.filter((p) => p.status === "complete").slice(0, 3);
  const eligibleCount = completedProjects.length;
  const avg = (getter: (p: ProjectRow) => number) =>
    eligibleCount === 0
      ? 0
      : Math.round(completedProjects.reduce((acc, p) => acc + getter(p), 0) / eligibleCount);

  const contribution = avg((p) => Number(p.score_contribution || 0));
  const hygiene = avg((p) => Number(p.score_hygiene || 0));
  const architecture = avg((p) => Number(p.score_architecture || 0));
  const defense = avg((p) => Number(p.score_defense || 0));

  const latestRoastScore = Number(jobs[0]?.result?.score || 0);
  const resume = jobs.length > 0 ? Math.min(20, Math.round(latestRoastScore / 5)) : 0;

  const rubricScore = computeReadiness({
    uniqueVerified: uniqueIds.length,
    eligibleProjects: eligibleCount,
    easy,
    breadth,
    situational,
    contribution,
    hygiene,
    architecture,
    defense,
    resume,
  });

  return {
    ...rubricScore,
    verifiedProblems: uniqueIds.length,
    easyCount,
    mediumCount,
    hardCount,
    projects: projects.length,
    eligibleProjects: eligibleCount,
    projectList: projects,
    scenarios,
    subscores: {
      easy,
      breadth,
      situational,
      contribution,
      hygiene,
      architecture,
      defense,
      resume,
    },
    latestRoast: jobs[0] || null,
  };
}

export async function syncSearchProfile(profile: V2ProfileRow) {
  if (!profile.handle || !profile.adult_confirmed || profile.deleted_at) return;

  if (!profile.recruiter_consent) {
    await store(`v2_search_profiles?user_id=eq.${eq(profile.user_id)}`, { method: "DELETE" }).catch(() => null);
    return;
  }

  const assessment = await computeUserReadiness(profile.user_id);
  if (!assessment.eligible) return;

  const primaryProject = assessment.projectList.find((p) => p.status === "complete");
  const digestText =
    primaryProject?.digest ||
    assessment.projectList
      .filter((p) => p.status === "complete")
      .map((p) => p.repo)
      .join(", ");

  await store("v2_search_profiles?on_conflict=user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      user_id: profile.user_id,
      handle: profile.handle,
      target_role: profile.target_role || assessment.latestRoast?.result?.roleTag || "Software Engineer",
      headline: profile.headline || "",
      skills: profile.skills || [],
      readiness_total: assessment.total,
      dsa_score: assessment.coding,
      project_score: assessment.projects,
      resume_score: assessment.resume,
      project_digest: digestText,
      demo_live: Boolean(primaryProject?.demo_live),
      updated_at: new Date().toISOString(),
    }),
  }).catch(() => null);
}

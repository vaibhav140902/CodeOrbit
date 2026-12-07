import dns from "node:dns/promises";
import net from "node:net";
import { z } from "zod";
import { V2Error, eq, modelJson, store } from "../v2-store.ts";
import { computeUserReadiness, syncSearchProfile } from "./readiness.ts";

const SAFE_GH_TOKEN = /^[A-Za-z0-9_.-]{16,255}$/;

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "AWS Access Key", regex: /AKIA[0-9A-Z]{16}/ },
  { label: "Google API Key", regex: /AIza[0-9A-Za-z_-]{35}/ },
  { label: "GitHub PAT", regex: /gh[pousr]_[0-9A-Za-z]{30,}/ },
  { label: "Razorpay Live Secret", regex: /rzp_live_[0-9A-Za-z]+/ },
  { label: "Stripe Live Secret", regex: /sk_live_[0-9A-Za-z]{16,}/ },
  { label: "Private Key Block", regex: /-----BEGIN (?:RSA|EC|OPENSSH|DSA) PRIVATE KEY-----/ },
];

const defenseGenSchema = z.object({
  questions: z.array(z.string().min(15).max(320)).length(3),
});

const defenseEvalSchema = z.object({
  score: z.number().int().min(0).max(10),
  digest: z.string().min(20).max(260),
  feedback: z.array(z.string().min(6).max(240)).length(3),
});

function parseRepoSlug(raw: string): string {
  const m = /^(?:https:\/\/github\.com\/)?([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+?)(?:\.git|\/)?$/.exec(raw.trim());
  if (!m?.[1]) throw new V2Error("Enter a valid GitHub repository (owner/repo or https://github.com/owner/repo).", 400);
  return m[1];
}

function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.toLowerCase();
  if (cleaned.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(cleaned.slice(7));
  }
  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(cleaned)) {
    if (cleaned === "::1" || cleaned === "::") return true;
    if (cleaned.startsWith("fc") || cleaned.startsWith("fd")) return true;
    if (cleaned.startsWith("fe80")) return true;
    if (cleaned.startsWith("ff")) return true;
    return false;
  }
  return true;
}

async function assertSafePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new V2Error("Demo URL is invalid.", 400);
  }
  if (url.protocol !== "https:") {
    throw new V2Error("Live demo URL must use HTTPS.", 400);
  }
  if (url.port && url.port !== "443") {
    throw new V2Error("Custom ports are not allowed for demo checks.", 400);
  }
  if (url.hostname === "localhost" || url.hostname.endsWith(".local") || url.hostname.endsWith(".internal")) {
    throw new V2Error("Local or internal hostnames are blocked.", 400);
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(url.hostname, { all: true });
  } catch {
    throw new V2Error("Could not resolve live demo domain name.", 400);
  }
  if (!resolved.length || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
    throw new V2Error("Live demo host resolved to a restricted IP range.", 400);
  }
  return url;
}

export async function checkDemoLivenessSafe(rawUrl: string): Promise<{ live: boolean; status: number | null; note: string }> {
  let current = await assertSafePublicHttpsUrl(rawUrl);
  for (let hop = 0; hop < 3; hop += 1) {
    try {
      const res = await fetch(current.toString(), {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(45000),
        headers: { "User-Agent": "CodeOrbit-Liveness-Verifier/2.0" },
      });

      if (res.status >= 300 && res.status < 400) {
        const nextLoc = res.headers.get("location");
        if (!nextLoc) return { live: false, status: res.status, note: "Redirect missing target." };
        current = await assertSafePublicHttpsUrl(new URL(nextLoc, current).toString());
        continue;
      }

      if (res.status !== 200) {
        return { live: false, status: res.status, note: `HTTP ${res.status} returned.` };
      }

      const body = (await res.text()).slice(0, 120_000);
      const textOnly = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const blankOrNotFound =
        textOnly.length < 180 ||
        /\b404\b.*not found|application error: a client-side exception/i.test(textOnly.slice(0, 500));
      if (blankOrNotFound) {
        return { live: false, status: 200, note: "Responded 200 but rendered blank or error body." };
      }

      return { live: true, status: 200, note: "HTTPS 200 rendered application content verified." };
    } catch {
      return { live: false, status: null, note: "Timed out or failed TLS/network handshake within 45s." };
    }
  }
  return { live: false, status: null, note: "Too many redirects." };
}

async function ghFetch<T>(path: string, ghToken?: string): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "CodeOrbit-V2-Auditor",
  };
  if (ghToken && SAFE_GH_TOKEN.test(ghToken)) {
    headers.Authorization = `Bearer ${ghToken}`;
  } else if (process.env.GITHUB_PUBLIC_READ_TOKEN?.trim()) {
    headers.Authorization = `Bearer ${process.env.GITHUB_PUBLIC_READ_TOKEN.trim()}`;
  }

  const res = await fetch(`https://api.github.com${path}`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) {
    throw new V2Error("GitHub repository not found or private. Ensure repo is public or link GitHub.", 404);
  }
  if (res.status === 403 || res.status === 429) {
    throw new V2Error("GitHub API rate limit reached. Sign in with GitHub OAuth for authenticated quota.", 429);
  }
  if (!res.ok) {
    throw new V2Error("Failed to read GitHub repository metadata.", 502);
  }
  return (await res.json()) as T;
}

export async function listGithubReposForUser(ghToken: string) {
  if (!SAFE_GH_TOKEN.test(ghToken)) {
    throw new V2Error("Sign in with GitHub OAuth to load your repositories directly.", 401);
  }
  const repos = await ghFetch<
    Array<{ full_name: string; fork: boolean; default_branch: string; stargazers_count: number; updated_at: string; homepage: string | null }>
  >("/user/repos?sort=updated&per_page=15&affiliation=owner,collaborator", ghToken);

  return repos.map((r) => ({
    repo: r.full_name,
    fork: r.fork,
    branch: r.default_branch,
    stars: r.stargazers_count,
    updatedAt: r.updated_at,
    homepage: r.homepage,
  }));
}

export async function startProjectAudit(uid: string, rawRepo: string, demoUrl?: string, ghToken?: string) {
  const repoSlug = parseRepoSlug(rawRepo);
  const existing = await store<{ id: string }[]>(`v2_projects?user_id=eq.${eq(uid)}&select=id`);
  const alreadyThisRepo = await store<{ id: string }[]>(`v2_projects?user_id=eq.${eq(uid)}&repo=eq.${eq(repoSlug)}&select=id`);
  if (existing.length >= 3 && alreadyThisRepo.length === 0) {
    throw new V2Error("Maximum 3 audited projects allowed per readiness profile.", 400);
  }

  const repoMeta = await ghFetch<{
    full_name: string;
    fork: boolean;
    default_branch: string;
    owner?: { login?: string };
    size: number;
    homepage?: string | null;
  }>(`/repos/${repoSlug}`, ghToken);

  const authUser =
    ghToken && SAFE_GH_TOKEN.test(ghToken)
      ? await ghFetch<{ login?: string }>("/user", ghToken).catch(() => ({ login: undefined }))
      : { login: undefined };

  const commits = await ghFetch<
    Array<{
      sha: string;
      author?: { login?: string } | null;
      commit?: { author?: { date?: string; name?: string }; message?: string };
    }>
  >(`/repos/${repoSlug}/commits?per_page=100`, ghToken);

  const ownerLogin = (authUser.login || repoMeta.owner?.login || "").toLowerCase();
  const attributedCommits = commits.filter((c) => {
    const login = (c.author?.login || "").toLowerCase();
    return ownerLogin ? login === ownerLogin || !c.author : true;
  });
  const activeDays = new Set(
    attributedCommits
      .map((c) => c.commit?.author?.date?.slice(0, 10))
      .filter((d): d is string => Boolean(d))
  );

  let contributionScore = Math.min(5, Math.floor(attributedCommits.length / 2)) + Math.min(5, activeDays.size >= 7 ? 5 : activeDays.size);
  if (repoMeta.fork && attributedCommits.length < 5) {
    contributionScore = Math.min(contributionScore, 2);
  }
  contributionScore = Math.max(0, Math.min(10, contributionScore));

  const treeData = await ghFetch<{
    tree?: Array<{ path: string; type: string; size?: number }>;
  }>(`/repos/${repoSlug}/git/trees/${encodeURIComponent(repoMeta.default_branch)}?recursive=1`, ghToken).catch(() => ({
    tree: [] as Array<{ path: string; type: string; size?: number }>,
  }));

  const files = (treeData.tree || []).filter((t) => t.type === "blob");
  const hasGitignore = files.some((f) => f.path === ".gitignore");
  const hasLockfile = files.some((f) =>
    ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "poetry.lock", "requirements.txt", "go.sum", "Cargo.lock"].includes(f.path)
  );
  const testFiles = files.filter((f) => /(?:^|\/)(?:tests?|__tests__|spec)\/|(?:\.test\.|\.spec\.|_test\.)/i.test(f.path));
  const trackedSecretsFiles = files.filter((f) => /(?:^|\/)(?:\.env(?:\.local|\.production)?|.*\.pem|id_rsa)$/i.test(f.path));

  let readmeWords = 0;
  try {
    const readmeObj = await ghFetch<{ content?: string; encoding?: string }>(`/repos/${repoSlug}/readme`, ghToken);
    if (readmeObj.content && readmeObj.encoding === "base64") {
      const text = Buffer.from(readmeObj.content, "base64").toString("utf8");
      readmeWords = text.split(/\s+/).filter(Boolean).length;
    }
  } catch {}

  const codeCandidates = files
    .filter((f) => /\.(ts|tsx|js|jsx|py|go|java|json|ya?ml)$/i.test(f.path) && !f.path.includes("node_modules") && (f.size || 0) <= 32000)
    .slice(0, 6);

  const secretHits: string[] = [];
  const fileExcerpts: Array<{ path: string; snippet: string }> = [];

  for (const cand of codeCandidates) {
    try {
      const blob = await ghFetch<{ content?: string; encoding?: string }>(
        `/repos/${repoSlug}/contents/${encodeURIComponent(cand.path).replace(/%2F/g, "/")}`,
        ghToken
      );
      if (blob.content && blob.encoding === "base64") {
        const text = Buffer.from(blob.content, "base64").toString("utf8");
        for (const pat of SECRET_PATTERNS) {
          if (pat.regex.test(text)) {
            secretHits.push(`${pat.label} in ${cand.path}`);
          }
        }
        if (fileExcerpts.length < 4 && !cand.path.endsWith("package-lock.json")) {
          fileExcerpts.push({ path: cand.path, snippet: text.slice(0, 3500) });
        }
      }
    } catch {}
  }

  const cleanFromSecrets = trackedSecretsFiles.length === 0 && secretHits.length === 0;

  const normalizedDemo = (demoUrl || "").trim() || (repoMeta.homepage?.startsWith("https://") ? repoMeta.homepage : "");
  const liveness = normalizedDemo
    ? await checkDemoLivenessSafe(normalizedDemo)
    : { live: false, status: null, note: "No HTTPS demo URL provided." };

  let hygieneScore = 0;
  if (cleanFromSecrets) hygieneScore += 4;
  if (hasGitignore) hygieneScore += 2;
  if (hasLockfile) hygieneScore += 1;
  if (liveness.live) hygieneScore += 3;
  hygieneScore = Math.max(0, Math.min(10, hygieneScore));

  let architectureScore = 0;
  if (files.length >= 6) architectureScore += 3;
  if (testFiles.length >= 1) architectureScore += 4;
  if (readmeWords >= 120) architectureScore += 3;
  else if (readmeWords >= 40) architectureScore += 1;
  architectureScore = Math.max(0, Math.min(10, architectureScore));

  const fileManifest = files.map((f) => f.path).slice(0, 50);
  const rawQuestions = await modelJson(
    `Generate 3 sharp, non-generic technical ownership defense questions for candidate repository "${repoSlug}". Every question MUST explicitly cite a concrete file path or module from REPO_FILES or FILE_EXCERPTS below so AI copy-pasters cannot answer without understanding their own architecture or edge-case tradeoffs. Return JSON: { questions: [string, string, string] }. REPO_FILES: ${JSON.stringify(fileManifest)} FILE_EXCERPTS: ${JSON.stringify(fileExcerpts)}`,
    true
  );
  const parsedQs = defenseGenSchema.parse(rawQuestions);

  const commitSha = commits[0]?.sha || null;
  const evidencePayload = {
    isFork: repoMeta.fork,
    attributedCommits: attributedCommits.length,
    activeDays: activeDays.size,
    testFilesCount: testFiles.length,
    readmeWords,
    trackedSecretsCount: trackedSecretsFiles.length,
    secretHitsCount: secretHits.length,
    demoNote: liveness.note,
    fileManifest: fileManifest.slice(0, 20),
  };

  let projectId = alreadyThisRepo[0]?.id;
  if (projectId) {
    await store(`v2_projects?id=eq.${eq(projectId)}&user_id=eq.${eq(uid)}`, {
      method: "PATCH",
      body: JSON.stringify({
        commit_sha: commitSha,
        status: "awaiting_defense",
        score_contribution: contributionScore,
        score_hygiene: hygieneScore,
        score_architecture: architectureScore,
        score_defense: 0,
        demo_url: normalizedDemo || null,
        demo_live: liveness.live,
        defense_questions: parsedQs.questions,
        evidence: evidencePayload,
        updated_at: new Date().toISOString(),
      }),
    });
  } else {
    const inserted = await store<Array<{ id: string }>>("v2_projects", {
      method: "POST",
      body: JSON.stringify({
        user_id: uid,
        repo: repoSlug,
        commit_sha: commitSha,
        status: "awaiting_defense",
        score_contribution: contributionScore,
        score_hygiene: hygieneScore,
        score_architecture: architectureScore,
        score_defense: 0,
        demo_url: normalizedDemo || null,
        demo_live: liveness.live,
        defense_questions: parsedQs.questions,
        evidence: evidencePayload,
      }),
    });
    projectId = inserted[0].id;
  }

  await store("v2_project_evidences", {
    method: "POST",
    body: JSON.stringify([
      {
        project_id: projectId,
        user_id: uid,
        stage: "forensics_and_hygiene",
        passed: cleanFromSecrets && attributedCommits.length >= 4,
        findings: evidencePayload,
      },
      {
        project_id: projectId,
        user_id: uid,
        stage: "demo_liveness",
        passed: liveness.live,
        findings: { url: normalizedDemo || null, ...liveness },
      },
    ]),
  }).catch(() => null);

  return {
    projectId,
    repo: repoSlug,
    status: "awaiting_defense",
    scores: {
      contribution: contributionScore,
      hygiene: hygieneScore,
      architecture: architectureScore,
      defense: 0,
    },
    evidence: evidencePayload,
    questions: parsedQs.questions,
  };
}

export async function submitProjectDefense(uid: string, projectId: string, answers: string[]) {
  const rows = await store<
    Array<{
      id: string;
      repo: string;
      defense_questions: string[];
      evidence: Record<string, unknown>;
    }>
  >(`v2_projects?id=eq.${eq(projectId)}&user_id=eq.${eq(uid)}&limit=1`);

  const proj = rows[0];
  if (!proj) throw new V2Error("Audited project record not found.", 404);
  if (!Array.isArray(proj.defense_questions) || proj.defense_questions.length !== 3) {
    throw new V2Error("Project defense questions are missing. Re-run repository audit first.", 400);
  }

  const rawEval = await modelJson(
    `Evaluate this candidate's 3 answers explaining their own GitHub repository "${proj.repo}". Be strict against generic buzzwords or evasive answers; reward exact file/tradeoff reasoning. Also write a concise, factual 2-line recruiter digest (20..240 chars, no hype). Return JSON: { score: integer 0..10, digest: string, feedback: [string, string, string] }. QUESTIONS: ${JSON.stringify(proj.defense_questions)} ANSWERS: ${JSON.stringify(answers)} EVIDENCE: ${JSON.stringify(proj.evidence)}`,
    true
  );
  const evalData = defenseEvalSchema.parse(rawEval);

  await store(`v2_projects?id=eq.${eq(projectId)}&user_id=eq.${eq(uid)}`, {
    method: "PATCH",
    body: JSON.stringify({
      status: "complete",
      score_defense: evalData.score,
      digest: evalData.digest,
      defense_answers: answers,
      defense_eval: evalData,
      updated_at: new Date().toISOString(),
    }),
  });

  await store("v2_project_defenses?on_conflict=project_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      project_id: projectId,
      user_id: uid,
      questions: proj.defense_questions,
      answers,
      score: evalData.score,
      digest: evalData.digest,
      evaluated_at: new Date().toISOString(),
    }),
  }).catch(() => null);

  const profs = await store<Array<{ user_id: string; handle: string | null; adult_confirmed: boolean; peer_consent: boolean; recruiter_consent: boolean; deleted_at: string | null; target_role?: string; headline?: string; skills?: string[] }>>(
    `v2_profiles?user_id=eq.${eq(uid)}&limit=1`
  );
  if (profs[0]) await syncSearchProfile(profs[0]);
  const readiness = await computeUserReadiness(uid);

  return {
    projectId,
    repo: proj.repo,
    status: "complete",
    defenseScore: evalData.score,
    digest: evalData.digest,
    feedback: evalData.feedback,
    readiness,
  };
}

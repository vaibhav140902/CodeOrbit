"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { rubric } from "@/lib/v2/catalog";
import { v2Request } from "@/lib/v2/client";
import { usePlatformAuth } from "@/lib/auth-context";

interface ProjectItem {
  id: string;
  repo: string;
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
}

interface ReadinessData {
  coding: number;
  projects: number;
  resume: number;
  total: number | null;
  eligible: boolean;
  verifiedProblems: number;
  eligibleProjects: number;
  projectList: ProjectItem[];
  subscores: {
    easy: number;
    breadth: number;
    situational: number;
    contribution: number;
    hygiene: number;
    architecture: number;
    defense: number;
    resume: number;
  };
}

interface CandidateIntro {
  id: string;
  companyName: string;
  roleTitle: string;
  note: string | null;
  status: string;
  expiresAt: string;
}

export function ReadinessWorkspace() {
  const { user, githubToken, signInWithGithub } = usePlatformAuth();
  const [data, setData] = useState<ReadinessData | null>(null);
  const [ghRepos, setGhRepos] = useState<Array<{ repo: string; fork: boolean; homepage: string | null }>>([]);
  const [repoInput, setRepoInput] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [activeAudit, setActiveAudit] = useState<{
    projectId: string;
    repo: string;
    questions: string[];
    scores: { contribution: number; hygiene: number; architecture: number };
    evidence: Record<string, unknown>;
  } | null>(null);
  const [answers, setAnswers] = useState<[string, string, string]>(["", "", ""]);
  const [intros, setIntros] = useState<CandidateIntro[]>([]);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const loadAll = async () => {
    if (!user) return;
    try {
      const [readinessRes, introsRes] = await Promise.all([
        v2Request<ReadinessData>("readiness"),
        v2Request<{ intros: CandidateIntro[] }>("intros").catch(() => ({ intros: [] })),
      ]);
      setData(readinessRes);
      setIntros(introsRes.intros || []);

      const awaiting = readinessRes.projectList?.find(
        (p) => p.status === "awaiting_defense" && p.defense_questions?.length === 3
      );
      if (awaiting && !activeAudit) {
        setActiveAudit({
          projectId: awaiting.id,
          repo: awaiting.repo,
          questions: awaiting.defense_questions,
          scores: {
            contribution: awaiting.score_contribution,
            hygiene: awaiting.score_hygiene,
            architecture: awaiting.score_architecture,
          },
          evidence: awaiting.evidence,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load readiness state.");
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleLoadRepos = async () => {
    setError("");
    setBusy("repos");
    try {
      if (!githubToken) {
        await signInWithGithub();
        return;
      }
      const res = await v2Request<{ repos: typeof ghRepos }>("github-repos", undefined, { githubToken });
      setGhRepos(res.repos || []);
      if (res.repos?.[0]) {
        setRepoInput(res.repos[0].repo);
        if (res.repos[0].homepage?.startsWith("https://")) setDemoUrl(res.repos[0].homepage);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load GitHub repositories.");
    } finally {
      setBusy("");
    }
  };

  const handleStartAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setStatus("");
    setBusy("audit");
    try {
      const res = await v2Request<{
        projectId: string;
        repo: string;
        scores: { contribution: number; hygiene: number; architecture: number };
        evidence: Record<string, unknown>;
        questions: string[];
      }>("project-audit", { repo: repoInput, demoUrl }, { githubToken });
      setActiveAudit(res);
      setAnswers(["", "", ""]);
      setStatus(`Stages 1–3 complete for ${res.repo}. Answer the 3 file-grounded questions below to finalize Stage 4.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audit failed.");
    } finally {
      setBusy("");
    }
  };

  const handleSubmitDefense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAudit) return;
    setError("");
    setStatus("");
    setBusy("defense");
    try {
      const res = await v2Request<{ defenseScore: number; digest: string }>("project-defense", {
        projectId: activeAudit.projectId,
        answers,
      });
      setStatus(`Project defense scored ${res.defenseScore}/10. Digest: "${res.digest}"`);
      setActiveAudit(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Defense submission failed.");
    } finally {
      setBusy("");
    }
  };

  const handleIntroDecision = async (introId: string, decision: "accept" | "decline") => {
    setError("");
    setStatus("");
    try {
      const res = await v2Request<{ message: string }>("intros/decision", { introId, decision });
      setStatus(res.message);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update intro status.");
    }
  };

  if (!user) {
    return (
      <section className="v2-empty">
        <h2>Sign in to view and build your 100-pt verified record.</h2>
        <p>
          Complete your 18+ consent choices, solve at least 10 distinct canonical DSA problems, and finish 1 GitHub audit to unlock a composite score.
        </p>
        <div className="v2-actions">
          <Link href="/login?redirect=/readiness" className="v2-button accent">
            Sign in with Google or GitHub
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Verified Readiness Workspace">
      <div className="v2-grid-3 mb-8">
        <article className="v2-panel p-6">
          <span className="v2-tag">Composite Score</span>
          <div className="v2-stat">{data ? (data.total ?? "Not Assessed") : "—"}</div>
          <div className="mt-2 pt-3 border-t border-[#E6E3DC] font-mono text-[11px] text-[#5C5A55] tabular-nums">
            {data?.eligible
              ? "Eligible · 40 Coding + 40 Projects + 20 Resume"
              : `Requires >=10 DSA (${data?.verifiedProblems ?? 0}/10) & >=1 project (${data?.eligibleProjects ?? 0}/1)`}
          </div>
        </article>

        <article className="v2-panel p-6">
          <div className="flex items-center justify-between">
            <span className="v2-tag">Coding Mastery</span>
            <span className="font-mono text-xs font-medium text-[#141413] tabular-nums">{data?.coding ?? 0}/40</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 mt-3">
            <div className="v2-meter-track mt-0" title="Easy (max 10)">
              <div className="v2-meter-fill" style={{ width: `${Math.min(100, ((data?.subscores.easy ?? 0) / 10) * 100)}%` }} />
            </div>
            <div className="v2-meter-track mt-0" title="Med/Hard Breadth (max 15)">
              <div className="v2-meter-fill" style={{ width: `${Math.min(100, ((data?.subscores.breadth ?? 0) / 15) * 100)}%` }} />
            </div>
            <div className="v2-meter-track mt-0" title="Situational (max 15)">
              <div className="v2-meter-fill" style={{ width: `${Math.min(100, ((data?.subscores.situational ?? 0) / 15) * 100)}%` }} />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[#E6E3DC] grid grid-cols-3 gap-2 font-mono text-[11px] text-[#5C5A55] tabular-nums">
            <span>Easy {data?.subscores.easy ?? 0}/10</span>
            <span>Med {data?.subscores.breadth ?? 0}/15</span>
            <span>Sit {data?.subscores.situational ?? 0}/15</span>
          </div>
        </article>

        <article className="v2-panel p-6">
          <div className="flex items-center justify-between">
            <span className="v2-tag">Projects &amp; Resume</span>
            <span className="font-mono text-xs font-medium text-[#141413] tabular-nums">
              {(data?.projects ?? 0) + (data?.resume ?? 0)}/60
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 mt-3">
            <div className="v2-meter-track mt-0" title="Projects (max 40)">
              <div className="v2-meter-fill" style={{ width: `${Math.min(100, ((data?.projects ?? 0) / 40) * 100)}%` }} />
            </div>
            <div className="v2-meter-track mt-0" title="Resume Evidence Alignment (max 20)">
              <div className="v2-meter-fill" style={{ width: `${Math.min(100, ((data?.resume ?? 0) / 20) * 100)}%` }} />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[#E6E3DC] flex justify-between font-mono text-[11px] text-[#5C5A55] tabular-nums">
            <span>Projects {data?.projects ?? 0}/40</span>
            <span>Resume {data?.resume ?? 0}/20</span>
          </div>
        </article>
      </div>

      {status && <div className="v2-status">{status}</div>}
      {error && <div className="v2-status v2-error" role="alert">{error}</div>}

      <div className="v2-grid">
        <div className="v2-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <h2>4-Stage GitHub Project Auditor (Up to 3 repos)</h2>
            <button type="button" className="v2-button secondary v2-btn-sm" disabled={busy === "repos"} onClick={() => void handleLoadRepos()}>
              {githubToken ? "Load my GitHub repos" : "Connect GitHub OAuth"}
            </button>
          </div>
          <p>
            Audits real commit history (&ge;8 commits across &ge;7 active days), secret-leak hygiene, 45s HTTPS live demo liveness, and a 3-question repo-file ownership defense.
          </p>

          {ghRepos.length > 0 && (
            <div style={{ marginTop: "12px" }}>
              <label className="v2-label" htmlFor="gh-repo-select">Pick a connected repository</label>
              <select
                id="gh-repo-select"
                className="v2-field"
                value={repoInput}
                onChange={(e) => {
                  setRepoInput(e.target.value);
                  const found = ghRepos.find((r) => r.repo === e.target.value);
                  if (found?.homepage?.startsWith("https://")) setDemoUrl(found.homepage);
                }}
              >
                {ghRepos.map((r) => (
                  <option key={r.repo} value={r.repo}>
                    {r.repo} {r.fork ? "(Fork)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <form onSubmit={handleStartAudit}>
            <label className="v2-label" htmlFor="audit-repo">GitHub repo (`owner/repo` or HTTPS URL)</label>
            <input
              id="audit-repo"
              className="v2-field"
              placeholder="e.g. vercel/next.js or your-handle/ledger-api"
              required
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
            />

            <label className="v2-label" htmlFor="audit-demo">Live HTTPS Demo URL (optional, SSRF-safe checked)</label>
            <input
              id="audit-demo"
              type="url"
              className="v2-field"
              placeholder="https://your-live-project.vercel.app"
              value={demoUrl}
              onChange={(e) => setDemoUrl(e.target.value)}
            />

            <div className="v2-actions">
              <button type="submit" className="v2-button accent" disabled={busy === "audit"}>
                {busy === "audit" ? "Auditing commits, secrets & demo..." : "Run Stages 1–3 Audit"}
              </button>
            </div>
          </form>

          {activeAudit && (
            <form onSubmit={handleSubmitDefense} className="v2-panel v2-panel-soft" style={{ marginTop: "24px" }}>
              <span className="v2-pill ok">Stage 4 · File-Grounded Ownership Defense ({activeAudit.repo})</span>
              <p style={{ marginTop: "8px" }}>
                Contribution: {activeAudit.scores.contribution}/10 · Hygiene: {activeAudit.scores.hygiene}/10 · Architecture: {activeAudit.scores.architecture}/10
              </p>

              {activeAudit.questions.map((q, idx) => (
                <div key={idx}>
                  <label className="v2-label" htmlFor={`def-q-${idx}`}>
                    Q{idx + 1}. {q}
                  </label>
                  <textarea
                    id={`def-q-${idx}`}
                    rows={3}
                    required
                    minLength={20}
                    className="v2-field"
                    value={answers[idx]}
                    onChange={(e) => {
                      const next = [...answers] as [string, string, string];
                      next[idx] = e.target.value;
                      setAnswers(next);
                    }}
                    placeholder="Explain the concrete file structure, edge cases, and design tradeoff (min 20 chars)..."
                  />
                </div>
              ))}

              <div className="v2-actions">
                <button type="submit" className="v2-button accent" disabled={busy === "defense"}>
                  {busy === "defense" ? "Grading ownership defense..." : "Submit Defense & Generate Digest"}
                </button>
              </div>
            </form>
          )}
        </div>

        <aside className="v2-panel v2-panel-soft">
          <h2>Audited Repositories &amp; Intros</h2>

          {data?.projectList && data.projectList.length > 0 ? (
            <ul className="v2-list">
              {data.projectList.map((p) => (
                <li key={p.id}>
                  <div>
                    <strong>{p.repo}</strong>{" "}
                    <span className={p.status === "complete" ? "v2-pill ok" : "v2-pill warn"}>{p.status}</span>
                    {p.digest && <p style={{ color: "var(--v2-ink)", marginTop: "6px" }}>{p.digest}</p>}
                    <p>
                      C: {p.score_contribution}/10 · H: {p.score_hygiene}/10 · A: {p.score_architecture}/10 · D: {p.score_defense}/10
                      {p.demo_live ? " · Live Demo 200 OK" : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p>No audited GitHub repositories yet. Audit your first project on the left.</p>
          )}

          <div style={{ marginTop: "24px", paddingTop: "18px", borderTop: "1px solid var(--v2-line)" }}>
            <h3>Recruiter Intro Inbox (Double Opt-In)</h3>
            {intros.length === 0 ? (
              <p>
                No pending intro requests. Your email stays private unless you opt in on{" "}
                <Link href="/account" style={{ color: "var(--v2-accent)", fontWeight: 600 }}>Account &amp; DPDP</Link>{" "}
                and accept a specific request.
              </p>
            ) : (
              <ul className="v2-list">
                {intros.map((intro) => (
                  <li key={intro.id}>
                    <div style={{ width: "100%" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <strong>{intro.companyName} · {intro.roleTitle}</strong>
                        <span className="v2-pill">{intro.status}</span>
                      </div>
                      {intro.note && <p>{intro.note}</p>}
                      {intro.status === "pending" && (
                        <div className="v2-actions" style={{ marginTop: "10px" }}>
                          <button type="button" className="v2-button accent v2-btn-sm" onClick={() => void handleIntroDecision(intro.id, "accept")}>
                            Accept &amp; Share Email
                          </button>
                          <button type="button" className="v2-button secondary v2-btn-sm" onClick={() => void handleIntroDecision(intro.id, "decline")}>
                            Decline (Refund Credit)
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div style={{ marginTop: "20px", paddingTop: "16px", borderTop: "1px solid var(--v2-line)" }}>
            <span className="v2-tag">Rubric Reference</span>
            {rubric.map((r) => (
              <p key={r.name} style={{ margin: "6px 0", fontSize: "13px" }}>
                <strong>{r.name} ({r.maximum}):</strong> {r.detail}
              </p>
            ))}
          </div>
        </aside>
      </div>
    </section>
  );
}

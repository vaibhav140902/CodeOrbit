"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { v2Request } from "@/lib/v2/client";
import { usePlatformAuth } from "@/lib/auth-context";
import type { HiringKit } from "@/lib/v2/schemas";
import { PricingList } from "./PricingPanels";

interface SearchCandidate {
  handle: string;
  targetRole: string;
  headline: string;
  skills: string[];
  readinessTotal: number | null;
  dsaScore: number;
  projectScore: number;
  resumeScore: number;
  projectDigest: string;
  demoLive: boolean;
}

interface OverviewData {
  org: { id: string; name: string; verified: boolean } | null;
  credits: { totalUnits: number; reserved: number; consumed: number; available: number };
  intros: Array<{
    id: string;
    candidateHandle: string;
    status: string;
    roleTitle: string | null;
    revealedContact: string | null;
    expiresAt: string;
  }>;
}

function buildKitMarkdown(kit: HiringKit): string {
  return [
    "# CodeOrbit Anti-AI Fresher Hiring Kit",
    "",
    `## Indicative Compensation Calibration (India 2026)`,
    `- Band: ${kit.compensationCalibration.bandInr}`,
    `- Rationale: ${kit.compensationCalibration.rationale}`,
    `- Note: ${kit.compensationCalibration.benchmarkNote}`,
    "",
    "## JD Bloat & Signal Audit",
    ...kit.bloatAudit.map((x) => `- ${x}`),
    "",
    "## 3 Screening Knockout Questions",
    ...kit.screeningQuestions.map((q, i) => `${i + 1}. ${q}`),
    "",
    "## 60-Minute Original Machine Coding Task",
    kit.codingTask,
    "",
    "## 3 Live Code-Defense Mutations",
    ...kit.defenseQuestions.map((q, i) => `${i + 1}. ${q}`),
    "",
    "## 0–4 Anchored Scorecard",
    ...kit.scorecard.map((s) => `### ${s.criterion}\n` + s.anchors.map((a, idx) => `- ${idx}: ${a}`).join("\n")),
    "",
    "## 60-Second GitHub Inspection Checklist",
    ...kit.githubChecklist.map((c) => `- [ ] ${c}`),
  ].join("\n");
}

async function downloadKitPdf(kit: HiringKit) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([595.28, 841.89]);
  let y = 795;

  const drawLine = (text: string, isBold = false, size = 10) => {
    const clean = text.replace(/[^\x20-\x7E]/g, " ");
    const words = clean.split(/\s+/);
    let line = "";
    const usedFont = isBold ? bold : font;
    for (const w of words) {
      const cand = line ? `${line} ${w}` : w;
      if (usedFont.widthOfTextAtSize(cand, size) > 515) {
        if (y < 60) {
          page = doc.addPage([595.28, 841.89]);
          y = 795;
        }
        page.drawText(line, { x: 40, y, size, font: usedFont, color: rgb(0.08, 0.16, 0.14) });
        y -= size + 5;
        line = w;
      } else {
        line = cand;
      }
    }
    if (line) {
      if (y < 60) {
        page = doc.addPage([595.28, 841.89]);
        y = 795;
      }
      page.drawText(line, { x: 40, y, size, font: usedFont, color: rgb(0.08, 0.16, 0.14) });
      y -= size + 6;
    }
  };

  drawLine("CodeOrbit Anti-AI Fresher Hiring Kit", true, 16);
  y -= 6;
  drawLine(`India 2026 Indicative Band: ${kit.compensationCalibration.bandInr}`, true, 11);
  drawLine(`${kit.compensationCalibration.rationale} (${kit.compensationCalibration.benchmarkNote})`, false, 10);
  y -= 6;
  drawLine("3 Knockout Screening Questions", true, 12);
  kit.screeningQuestions.forEach((q, i) => drawLine(`${i + 1}. ${q}`));
  y -= 6;
  drawLine("60-Minute Machine Coding Task", true, 12);
  drawLine(kit.codingTask);
  y -= 6;
  drawLine("3 Code-Defense Follow-Up Mutations", true, 12);
  kit.defenseQuestions.forEach((q, i) => drawLine(`${i + 1}. ${q}`));
  y -= 6;
  drawLine("60-Second GitHub Red-Flag Checklist", true, 12);
  kit.githubChecklist.forEach((c) => drawLine(`- ${c}`));

  const bytes = await doc.save();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "codeorbit-hiring-kit.pdf";
  a.click();
  URL.revokeObjectURL(url);
}

export function RecruiterWorkspace() {
  const { user } = usePlatformAuth();
  const [tab, setTab] = useState<"kit" | "search" | "credits">("kit");
  const [jd, setJd] = useState("");
  const [kitResult, setKitResult] = useState<{ id: string; result: HiringKit } | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [query, setQuery] = useState("backend typescript node");
  const [minScore, setMinScore] = useState(40);
  const [searchRes, setSearchRes] = useState<{
    candidates: SearchCandidate[];
    lowMatches: boolean;
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const loadOverview = async () => {
    if (!user) return;
    try {
      const ov = await v2Request<OverviewData>("recruiter/overview");
      setOverview(ov);
    } catch {}
  };

  useEffect(() => {
    void loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleGenerateKit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setStatus("");
    setBusy("kit");
    try {
      const res = await v2Request<{ id: string; result: HiringKit }>("hiring-kit", { jd });
      setKitResult(res);
      setStatus("4-part Anti-AI Hiring Kit generated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate hiring kit.");
    } finally {
      setBusy("");
    }
  };

  const handleRegisterOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy("org");
    try {
      await v2Request("recruiter/org", { companyName });
      setStatus("Recruiter workspace registered.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save organization.");
    } finally {
      setBusy("");
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy("search");
    try {
      const res = await v2Request<{ candidates: SearchCandidate[]; lowMatches: boolean; message: string }>("search", {
        query,
        minReadiness: minScore,
        jobId: kitResult?.id,
      });
      setSearchRes(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setBusy("");
    }
  };

  const handleRequestIntro = async (handle: string, targetRole: string) => {
    setError("");
    setStatus("");
    try {
      const res = await v2Request<{ message: string }>("intros/request", {
        candidateHandle: handle,
        jobId: kitResult?.id,
        roleTitle: targetRole,
        note: "Reviewed your verified project digest and would love to invite you for our technical screen.",
      });
      setStatus(res.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request introduction.");
    }
  };

  const handleConcierge = async () => {
    if (!kitResult) {
      setError("Generate your free Hiring Kit first so sourcing has exact role criteria.");
      return;
    }
    setError("");
    try {
      const res = await v2Request<{ message: string }>("concierge", { jobId: kitResult.id });
      setStatus(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Concierge request failed.");
    }
  };

  return (
    <section aria-label="Recruiter Hiring Desk">
      <div className="v2-tabs" role="tablist" aria-label="Recruiter sections">
        <button type="button" role="tab" aria-pressed={tab === "kit"} onClick={() => setTab("kit")}>
          Anti-AI Hiring Kit
        </button>
        <button type="button" role="tab" aria-pressed={tab === "search"} onClick={() => setTab("search")}>
          Opted-In Talent
        </button>
        <button type="button" role="tab" aria-pressed={tab === "credits"} onClick={() => setTab("credits")}>
          Intro Credits ({overview?.credits.available ?? 0})
        </button>
      </div>

      {status && <div className="v2-status">{status}</div>}
      {error && <div className="v2-status v2-error" role="alert">{error}</div>}

      {tab === "kit" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8 items-start">
          <form onSubmit={handleGenerateKit} className="lg:col-span-7 v2-panel p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="v2-eyebrow m-0">Single-Player Free Utility</span>
              {!user && (
                <Link
                  href="/login?redirect=/recruiters"
                  className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#144A38] hover:underline"
                >
                  Recruiter Sign in Required →
                </Link>
              )}
            </div>
            <h2 className="font-serif text-3xl font-normal tracking-[-0.02em] text-[#141413]">
              Paste any fresher or SDE-1 JD
            </h2>
            <p className="text-sm text-[#5C5A55] leading-relaxed mt-2">
              Outputs an India 2026 indicative compensation band, JD bloat check, 3 knockout questions, a 60-minute machine coding brief, 3 live defense mutations, and a GitHub checklist.
            </p>
            <label className="v2-label" htmlFor="recruiter-jd">Job Description (min 80 chars)</label>
            <textarea
              id="recruiter-jd"
              rows={9}
              required
              minLength={80}
              className="v2-field"
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              placeholder="Paste the engineering role requirements, stack expectations, and team scope..."
            />
            <div className="mt-5">
              <button type="submit" className="v2-button accent w-full" disabled={!user || busy === "kit"}>
                {busy === "kit"
                  ? "Designing Anti-AI Hiring Kit..."
                  : user
                    ? "Generate Hiring Kit"
                    : "Sign in above to Generate Hiring Kit"}
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 v2-panel p-6 sm:p-7 bg-[#FFFFFF]">
            {!kitResult ? (
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-[#E6E3DC] pb-4 mb-5">
                  <div>
                    <span className="v2-tag block">Output Preview</span>
                    <h3 className="mt-1 text-base font-semibold text-[#141413]">
                      4-Part Hiring Kit (Markdown &amp; PDF)
                    </h3>
                  </div>
                  <span className="v2-pill">Ready</span>
                </div>

                <div className="divide-y divide-[#E6E3DC]">
                  <div className="pb-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="v2-tag">01 · CTC Band</span>
                      <span className="font-mono text-xs tabular-nums text-[#5C5A55]">India 2026 Indicative</span>
                    </div>
                    <p className="mt-1.5 text-sm text-[#5C5A55] leading-relaxed mb-0">
                      Calibrates role scope against domestic fresher engineering tiers and removes copy-pasted JD bloat.
                    </p>
                  </div>

                  <div className="py-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="v2-tag">02 · 3 Knockout Questions</span>
                      <span className="font-mono text-xs tabular-nums text-[#5C5A55]">5-Min Screen</span>
                    </div>
                    <p className="mt-1.5 text-sm text-[#5C5A55] leading-relaxed mb-0">
                      Diagnostic prompts calibrated to isolate hands-on debugging judgment from memorized definitions.
                    </p>
                  </div>

                  <div className="py-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="v2-tag">03 · 60-Min Machine Coding Brief</span>
                      <span className="font-mono text-xs tabular-nums text-[#5C5A55]">+ 3 Mutations</span>
                    </div>
                    <p className="mt-1.5 text-sm text-[#5C5A55] leading-relaxed mb-0">
                      Original stack-matched build task paired with 3 live code-defense follow-ups and a 0–4 panel rubric.
                    </p>
                  </div>

                  <div className="pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="v2-tag">04 · GitHub Red Flags</span>
                      <span className="font-mono text-xs tabular-nums text-[#5C5A55]">60s Review</span>
                    </div>
                    <p className="mt-1.5 text-sm text-[#5C5A55] leading-relaxed mb-0">
                      Concrete checks for commit spread, test coverage, and architectural ownership before interviews.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <span className="v2-pill ok">Free Hiring Kit Ready</span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      className="v2-button secondary v2-btn-sm"
                      onClick={() => {
                        const blob = new Blob([buildKitMarkdown(kitResult.result)], { type: "text/markdown" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "codeorbit-hiring-kit.md";
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                    >
                      Download .md
                    </button>
                    <button
                      type="button"
                      className="v2-button v2-btn-sm"
                      onClick={() => void downloadKitPdf(kitResult.result)}
                    >
                      Download PDF
                    </button>
                  </div>
                </div>

                <div className="v2-panel" style={{ marginTop: "14px", padding: "16px" }}>
                  <span className="v2-tag">India 2026 Indicative Benchmark</span>
                  <h3 style={{ marginTop: "4px" }}>{kitResult.result.compensationCalibration.bandInr}</h3>
                  <p style={{ margin: "6px 0 4px" }}>{kitResult.result.compensationCalibration.rationale}</p>
                  <p className="v2-tag" style={{ margin: 0 }}>{kitResult.result.compensationCalibration.benchmarkNote}</p>
                </div>

                <h3 style={{ marginTop: "16px" }}>3 Knockout Questions</h3>
                <ol style={{ paddingLeft: "18px", fontSize: "14px" }}>
                  {kitResult.result.screeningQuestions.map((q, i) => <li key={i}>{q}</li>)}
                </ol>

                <h3 style={{ marginTop: "16px" }}>60-Minute Coding Task</h3>
                <p>{kitResult.result.codingTask}</p>

                <h3 style={{ marginTop: "16px" }}>3 Live Defense Mutations</h3>
                <ol style={{ paddingLeft: "18px", fontSize: "14px" }}>
                  {kitResult.result.defenseQuestions.map((q, i) => <li key={i}>{q}</li>)}
                </ol>

                <h3 style={{ marginTop: "16px" }}>60-Second GitHub Red Flags</h3>
                <ul style={{ paddingLeft: "18px", fontSize: "14px" }}>
                  {kitResult.result.githubChecklist.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "search" && (
        <div className="v2-panel">
          {!overview?.org ? (
            <form onSubmit={handleRegisterOrg} className="v2-narrow">
              <h2>Verify your hiring organization</h2>
              <p>Only registered hiring organizations can search opted-in verified candidates (strictly masked handles, no raw emails).</p>
              <label className="v2-label" htmlFor="org-name">Company Name</label>
              <input id="org-name" className="v2-field" required minLength={2} value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
              <div className="v2-actions">
                <button type="submit" className="v2-button accent" disabled={!user || busy === "org"}>
                  Activate Recruiter Workspace
                </button>
              </div>
            </form>
          ) : (
            <div>
              <form onSubmit={handleSearch} className="v2-search-row">
                <div>
                  <label className="v2-label" htmlFor="cand-q" style={{ marginTop: 0 }}>Skills / Stack / Digest Query</label>
                  <input id="cand-q" className="v2-field" value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
                <div>
                  <label className="v2-label" htmlFor="min-sc" style={{ marginTop: 0 }}>Min Score</label>
                  <input id="min-sc" type="number" min={0} max={100} className="v2-field" value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} />
                </div>
                <button type="submit" className="v2-button accent" disabled={busy === "search"}>
                  {busy === "search" ? "Searching..." : "Search"}
                </button>
              </form>

              {searchRes && (
                <div style={{ marginTop: "20px" }}>
                  <p className="v2-note">{searchRes.message}</p>
                  {searchRes.candidates.length > 0 && (
                    <ul className="v2-list">
                      {searchRes.candidates.map((c) => (
                        <li key={c.handle}>
                          <div>
                            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                              <strong>@{c.handle}</strong>
                              <span className="v2-pill ok">Score {c.readinessTotal ?? "N/A"}/100</span>
                              <span className="v2-tag">{c.targetRole}</span>
                            </div>
                            <p>{c.projectDigest || c.headline}</p>
                            <p className="v2-tag">
                              DSA {c.dsaScore}/40 · Projects {c.projectScore}/40 · Resume {c.resumeScore}/20 · {c.skills.join(", ")}
                            </p>
                          </div>
                          <button type="button" className="v2-button secondary v2-btn-sm" onClick={() => void handleRequestIntro(c.handle, c.targetRole)}>
                            Request Intro (1 credit)
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {searchRes.lowMatches && (
                    <div className="v2-panel v2-panel-soft" style={{ marginTop: "18px" }}>
                      <h3>Need 48-Hour Concierge Sourcing?</h3>
                      <p>No synthetic profiles or cold lists are displayed. Request a manual shortlist calibrated to your Hiring Kit.</p>
                      <button type="button" className="v2-button v2-btn-sm" onClick={() => void handleConcierge()}>
                        Request 48-Hour Concierge Shortlist
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "credits" && (
        <div style={{ display: "grid", gap: "24px" }}>
          <div className="v2-grid-3">
            <article className="v2-panel">
              <span className="v2-tag">Available credits</span>
              <div className="v2-stat">{overview?.credits.available ?? 0}</div>
              <p>Reserved: {overview?.credits.reserved ?? 0} (auto-refund on decline or 7d expiry)</p>
            </article>
            <article className="v2-panel">
              <span className="v2-tag">Accepted &amp; Revealed</span>
              <div className="v2-stat">{overview?.credits.consumed ?? 0}</div>
              <p>Contact email revealed only after candidate accepts.</p>
            </article>
            <article className="v2-panel">
              <span className="v2-tag">Organization</span>
              <h3 style={{ marginTop: "10px" }}>{overview?.org?.name || "Not registered"}</h3>
              <p>DPDP 2025 strict consent enforced.</p>
            </article>
          </div>

          {overview?.intros && overview.intros.length > 0 && (
            <div className="v2-panel">
              <h3>Outreach Ledger</h3>
              <ul className="v2-list">
                {overview.intros.map((i) => (
                  <li key={i.id}>
                    <div>
                      <strong>@{i.candidateHandle} · {i.roleTitle}</strong>
                      <p>
                        Status: <strong>{i.status}</strong> ·{" "}
                        {i.revealedContact
                          ? `Verified Contact: ${i.revealedContact}`
                          : `Expires ${new Date(i.expiresAt).toLocaleDateString("en-IN")}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <PricingList defaultAudience="recruiter" lockedAudience="recruiter" />
        </div>
      )}
    </section>
  );
}

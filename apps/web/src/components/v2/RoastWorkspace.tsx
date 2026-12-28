"use client";

import Link from "next/link";
import { useFeedbackLogin } from "./useFeedbackLogin";
import { useEffect, useRef, useState } from "react";
import { captureReferralFromWindow, v2Request } from "@/lib/v2/client";
import { usePlatformAuth } from "@/lib/auth-context";
import type { RoastResult } from "@/lib/v2/schemas";

// Keep aligned with the Quick PDF Roast API.
const MAX_ROAST_JD_CHARS = 6_000;

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: string | HTMLElement,
        opts: { sitekey: string; action: string; callback: (token: string) => void }
      ) => string;
      reset: (id?: string) => void;
    };
  }
}

interface ReferralSummary {
  handle: string | null;
  bonusRoasts: number;
  qualifiedReferrals: number;
  untilNextBonus: number;
}

// Keep the critique in the signed-in view. Only the numeric score goes into the local image.
function ScoreCard({ score }: { score: number }) {
  const [failed, setFailed] = useState(false);

  function download(button: HTMLButtonElement) {
    setFailed(false);
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 630;
    const ctx = canvas.getContext("2d");
    if (!ctx || !Number.isFinite(score)) {
      setFailed(true);
      return;
    }

    ctx.fillStyle = "#142a24";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = "center";
    ctx.fillStyle = "#c8d4ca";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText("CodeOrbit  /  Quick PDF Roast", 600, 128);
    ctx.fillStyle = "#fafbf8";
    ctx.font = "bold 152px sans-serif";
    ctx.fillText(Math.round(score) + "/100", 600, 362);
    ctx.font = "36px sans-serif";
    ctx.fillText("Resume critique score", 600, 478);

    canvas.toBlob(blob => {
      // Clear, logout or a change of owner can remove the result during PNG encoding.
      if (!button.isConnected) return;
      if (!blob) {
        setFailed(true);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = "codeorbit-score.png";
      link.href = url;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    }, "image/png");
  }

  return (
    <>
      <button type="button" className="v2-button secondary v2-btn-sm" onClick={event => download(event.currentTarget)}>
        Download score-only card
      </button>
      {failed && <span role="alert">Could not create the score card. Please retry.</span>}
    </>
  );
}

export function RoastUpload({ heroMode = false, active = true }: { heroMode?: boolean; active?: boolean }) {
  const { user } = usePlatformAuth();
  const [file, setFile] = useState<File | null>(null);
  const inputRevision = useRef(0);
  const [dragOver, setDragOver] = useState(false);
  const [locale, setLocale] = useState<"en" | "hinglish">("en");
  const [showJd, setShowJd] = useState(false);
  const [jd, setJd] = useState("");
  const [stage, setStage] = useState<string>("");
  const [error, setError] = useState<string>("");
  const login = useFeedbackLogin(setError);
  const [refCode, setRefCode] = useState<string | null>(null);
  const [referralStats, setReferralStats] = useState<ReferralSummary | null>(null);
  const [response, setResult] = useState<{ owner: string; id: string; result: RoastResult; cached: boolean } | null>(null);

  const result = user && response?.owner === user.uid ? response : null;

  useEffect(() => {
    setRefCode(captureReferralFromWindow());
  }, []);

  useEffect(() => {
    if (!user) {
      setReferralStats(null);
      return;
    }
    void v2Request<ReferralSummary>("referrals").then(setReferralStats).catch(() => null);
  }, [user, result]);

  useEffect(() => {
    setResult(previous => previous?.owner === user?.uid ? previous : null);
  }, [user?.uid]);

  const effectiveJd = showJd ? jd.trim() : "";
  const lengthError = effectiveJd.length > MAX_ROAST_JD_CHARS
    ? "Shorten the job description to 6,000 characters or fewer before requesting feedback."
    : "";
  const visibleError = error || lengthError;

  function invalidateRoast() {
    inputRevision.current++;
    setResult(null);
    setError("");
  }

  const validateFile = (candidate: File | null) => {
    setError("");
    if (!candidate) return;
    // A file selection can complete after sign-in starts. Wait for the learner
    // to confirm which draft to assess, even if the replacement is invalid.
    login.cancelResume();
    if (candidate.size > 5_000_000 || candidate.size < 10) {
      setError("Choose a text-based PDF between 10 bytes and 5 MB.");
      return;
    }
    if (!candidate.name.toLowerCase().endsWith(".pdf") && candidate.type !== "application/pdf") {
      setError("Upload a text-based PDF (.pdf) resume.");
      return;
    }
    invalidateRoast();
    setFile(candidate);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (login.intent.current || stage) return;
    setError("");
    if (lengthError) return;
    if (!file) {
      setError("Select or drop your PDF resume first.");
      return;
    }
    if (!user) {
      setError("Sign in to get feedback on your resume.");
      return;
    }
    if (effectiveJd && effectiveJd.length < 40) {
      setError("Enter at least 40 characters for a job match or leave it blank.");
      return;
    }

    const revision = inputRevision.current;
    const stages = [
      "Extracting PDF layout cleanly...",
      "Checking evidence vs generic claims...",
      "Drafting honest bullet rewrites...",
    ];
    let idx = 0;
    setStage(stages[0]);
    const timer = window.setInterval(() => {
      idx = Math.min(stages.length - 1, idx + 1);
      setStage(stages[idx]);
    }, 1800);

    try {
      const form = new FormData();
      form.append("file", file);
      form.append("locale", locale);
      if (effectiveJd) {
        form.append("jd", effectiveJd);
      }
      if (refCode) {
        form.append("ref", refCode);
      }
      const data = await v2Request<{ id: string; result: RoastResult; cached: boolean }>("roast", form);
      if (revision === inputRevision.current) setResult({ ...data, owner: user.uid });
    } catch (err) {
      if (revision === inputRevision.current) {
        setError(err instanceof Error ? err.message : "Could not assess resume.");
      }
    } finally {
      window.clearInterval(timer);
      setStage("");
    }
  };

  const referralUrl =
    typeof window !== "undefined" && referralStats?.handle
      ? `${window.location.origin}/roast?ref=${referralStats.handle}`
      : "";

  const resultPanel = result ? (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="v2-pill ok">{result.result.roleTag}</span>
        {result.cached && <span className="v2-tag">Cached · 0 allowance used</span>}
      </div>

      <div className="v2-stat">{result.result.score}/100</div>
      <p className="v2-tag -mt-1">
        Resume critique score (separate from 100-pt verified readiness)
      </p>

      <p className="mt-4 font-medium text-[#141413] leading-relaxed">{result.result.verdict}</p>

      {result.result.jdMatch && (
        <div className="mt-5 p-4 bg-[#FAF9F6] rounded-xl border border-[#E6E3DC]">
          <p className="v2-tag">JD Signal Alignment</p>
          <p className="mt-2 text-sm text-[#141413]">
            <strong>Matched:</strong> {result.result.jdMatch.matchedSignals.join(", ") || "None clear"}
          </p>
          <p className="mt-1 text-sm text-[#5C5A55]">
            <strong>Missing:</strong> {result.result.jdMatch.missingSignals.join(", ") || "None"}
          </p>
          <p className="mt-1 text-sm text-[#5C5A55]">{result.result.jdMatch.tailoredTip}</p>
        </div>
      )}

      <div className="mt-5">
        <p className="v2-tag">2 Free Rewrites (Zero Invented Numbers)</p>
        {result.result.rewrites.map((item, idx) => (
          <div key={idx} className="v2-demo mt-3 space-y-1.5">
            <del>{item.original}</del>
            <ins>{item.rewrite}</ins>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <p className="v2-tag">Priority Fixes</p>
        <ul className="pl-5 mt-2 space-y-1.5 text-sm text-[#141413] list-disc">
          {result.result.fixes.map((fix, idx) => (
            <li key={idx}>{fix}</li>
          ))}
        </ul>
      </div>

      <div className="v2-actions">
        <ScoreCard key={result.id} score={result.result.score} />
        <Link href="/readiness" className="v2-button v2-btn-sm">
          Verify GitHub &amp; DSA →
        </Link>
      </div>
    </div>
  ) : null;

  const formElement = (
    <div className="min-w-0 space-y-3">
    <form ref={login.form} inert={login.pending} onSubmit={handleSubmit} className="v2-panel p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h2 className="font-serif text-2xl sm:text-[26px] font-normal tracking-[-0.02em] leading-[1.1] text-[#141413] m-0">
            Upload your resume PDF
          </h2>
          <p className="mt-1 mb-0 text-sm text-[#5C5A55]">
            {user ? "Choose a PDF to get feedback." : "Select a PDF, then sign in to get personalized feedback."}
          </p>
        </div>
        <div className="v2-segmented" role="group" aria-label="Roast feedback language">
          <button type="button" aria-pressed={locale === "en"} onClick={() => setLocale("en")}>
            English
          </button>
          <button type="button" aria-pressed={locale === "hinglish"} onClick={() => setLocale("hinglish")}>
            Hinglish
          </button>
        </div>
      </div>

      <label
        className="v2-dropzone h-40"
        data-drag={dragOver ? "true" : "false"}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          validateFile(e.dataTransfer.files?.[0] || null);
        }}
      >
        <input
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => validateFile(e.target.files?.[0] || null)}
        />
        <span className="v2-pill ok">Text-based PDF · Max 5 MB</span>
        <strong className="text-[15px] font-medium text-[#141413]">
          {file ? file.name : "Drop resume.pdf here or click to choose"}
        </strong>
        <span className="font-mono text-[11px] text-[#8A8780]">
          {file
            ? `${Math.max(1, Math.round(file.size / 1024))} KB selected · SHA-256 deduplicated`
            : "Up to 8 pages · Zero fabricated numbers"}
        </span>
      </label>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className="text-xs font-medium text-[#5C5A55] hover:text-[#141413] underline underline-offset-4 transition-colors"
          aria-expanded={showJd}
          onClick={() => {
            if (jd.trim()) invalidateRoast();
            setShowJd(!showJd);
          }}
        >
          {showJd ? "Hide Job Description match" : "+ Target a specific JD (1 Free after sign-in)"}
        </button>
      </div>

      {showJd && (
        <div className="mt-3">
          <label className="v2-label" htmlFor="roast-jd-input">
            Paste target Job Description (40–6,000 chars)
          </label>
          <textarea
            id="roast-jd-input"
            rows={4}
            className="v2-field"
            value={jd}
            onChange={(e) => {
              const nextJd = e.target.value;
              if (nextJd.trim() !== effectiveJd) invalidateRoast();
              setJd(nextJd);
            }}
            placeholder="Backend Intern / SDE-1 JD requirements, stack, ownership expectations..."
          />
        </div>
      )}


      {refCode && (
        <div className="v2-status mb-0">
          Referred by <strong>@{refCode}</strong> — completing your roast counts toward their peer bonus.
        </div>
      )}

      {visibleError && <div className="v2-status v2-error" role="alert">{visibleError}</div>}
      {stage && <div className="v2-status" aria-live="polite">{stage}</div>}

      <div className="mt-5 space-y-3">
        {user && (
          <button type="submit" className="v2-button accent w-full" disabled={Boolean(stage)}>
            {stage ? "Analyzing PDF..." : "Roast my resume"}
          </button>
        )}
      </div>

      {heroMode && resultPanel && (
        <div className="mt-6 pt-6 border-t border-[#E6E3DC]" aria-live="polite">
          {resultPanel}
        </div>
      )}
    </form>
    {active && (login.pending || (!user && !lengthError)) && login.controls}
    </div>
  );

  if (heroMode) {
    return formElement;
  }

  return (
    <section aria-label="Resume Roaster">
      <div className="v2-grid">
        {formElement}

        <aside className="v2-panel v2-panel-soft p-6 sm:p-7" aria-live="polite">
          {!resultPanel ? (
            <div>
              <p className="v2-eyebrow mb-2">What This Roast Checks</p>
              <h3 className="text-base font-semibold text-[#141413]">Critique first. Real code proof next.</h3>
              <ul className="v2-list mt-4">
                <li>
                  <div>
                    <strong className="text-sm text-[#141413]">1. Evidence vs fluff</strong>
                    <p>Flags vague words like &quot;built scalable app&quot; matched verbatim to your bullet quotes.</p>
                  </div>
                </li>
                <li>
                  <div>
                    <strong className="text-sm text-[#141413]">2. 2 honest bullet rewrites</strong>
                    <p>Rewrites weak phrasing sharply without ever fabricating fake % metrics.</p>
                  </div>
                </li>
                <li>
                  <div>
                    <strong className="text-sm text-[#141413]">3. Viral peer boost</strong>
                    <p>2 classmates verify a roast via your link → unlocks +1 Deep Roast for free.</p>
                  </div>
                </li>
              </ul>

              {referralStats?.handle && (
                <div className="mt-5 pt-4 border-t border-[#E6E3DC]">
                  <p className="v2-tag">Your referral link ({referralStats.untilNextBonus} more for +1 Deep Roast)</p>
                  <p className="v2-code my-2 text-xs text-[#141413]">{referralUrl}</p>
                  <button
                    type="button"
                    className="v2-button secondary v2-btn-sm"
                    onClick={() => void navigator.clipboard?.writeText(referralUrl)}
                  >
                    Copy invite link
                  </button>
                </div>
              )}
            </div>
          ) : (
            resultPanel
          )}
        </aside>
      </div>
    </section>
  );
}

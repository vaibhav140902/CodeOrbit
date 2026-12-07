"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { captureReferralFromWindow, v2Request } from "@/lib/v2/client";
import { usePlatformAuth } from "@/lib/auth-context";
import type { RoastResult } from "@/lib/v2/schemas";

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

export function RoastUpload() {
  const { user, signInWithGoogle, signInWithGithub } = usePlatformAuth();
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [locale, setLocale] = useState<"en" | "hinglish">("en");
  const [showJd, setShowJd] = useState(false);
  const [jd, setJd] = useState("");
  const [token, setToken] = useState("");
  const [stage, setStage] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [refCode, setRefCode] = useState<string | null>(null);
  const [referralStats, setReferralStats] = useState<ReferralSummary | null>(null);
  const [result, setResult] = useState<{ id: string; result: RoastResult; cached: boolean } | null>(null);

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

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
    if (user || !siteKey) return;
    let cancelled = false;
    const scriptId = "co-turnstile-js";
    const mount = () => {
      if (cancelled || !window.turnstile) return;
      const box = document.getElementById("co-turnstile-box");
      if (!box) return;
      box.innerHTML = "";
      window.turnstile.render(box, {
        sitekey: siteKey,
        action: "roast",
        callback: (tok: string) => setToken(tok),
      });
    };
    if (window.turnstile) {
      mount();
      return;
    }
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }
    script.addEventListener("load", mount);
    return () => {
      cancelled = true;
      script?.removeEventListener("load", mount);
    };
  }, [siteKey, user]);

  const validateFile = (candidate: File | null) => {
    setError("");
    if (!candidate) return;
    if (candidate.size > 5_000_000 || candidate.size < 10) {
      setError("Choose a text-based PDF between 10 bytes and 5 MB.");
      return;
    }
    if (!candidate.name.toLowerCase().endsWith(".pdf") && candidate.type !== "application/pdf") {
      setError("Upload a text-based PDF (.pdf) resume.");
      return;
    }
    setFile(candidate);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!file) {
      setError("Select or drop your PDF resume first.");
      return;
    }
    if (showJd && jd.trim().length > 0 && !user) {
      setError("Sign in with Google or GitHub below to unlock your 1 Free JD Match.");
      return;
    }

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
      form.append("token", token);
      if (showJd && jd.trim().length >= 40) {
        form.append("jd", jd.trim());
      }
      if (refCode) {
        form.append("ref", refCode);
      }
      const data = await v2Request<{ id: string; result: RoastResult; cached: boolean }>("roast", form);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assess resume.");
    } finally {
      window.clearInterval(timer);
      setStage("");
    }
  };

  const cardUrl = result
    ? `/api/v2-card?score=${encodeURIComponent(String(result.result.score))}&roleTag=${encodeURIComponent(result.result.roleTag)}&verdict=${encodeURIComponent(result.result.verdict)}&fix1=${encodeURIComponent(result.result.fixes[0] || "")}&fix2=${encodeURIComponent(result.result.fixes[1] || "")}`
    : "";

  const referralUrl =
    typeof window !== "undefined" && referralStats?.handle
      ? `${window.location.origin}/roast?ref=${referralStats.handle}`
      : "";

  return (
    <section aria-label="Resume Roaster">
      <div className="v2-grid">
        <form onSubmit={handleSubmit} className="v2-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "18px" }}>
            <div>
              <h2>Upload your resume PDF</h2>
              <p style={{ margin: "2px 0 0" }}>
                Roast #1 is free without an account. Sign in to unlock Roast #2 + 1 Free JD Match.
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
            className="v2-dropzone"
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
            <strong style={{ fontSize: "15px" }}>
              {file ? file.name : "Drop resume.pdf here or click to choose"}
            </strong>
            <span className="v2-note" style={{ margin: 0 }}>
              {file
                ? `${Math.max(1, Math.round(file.size / 1024))} KB selected · SHA-256 deduplicated`
                : "Up to 8 pages. Zero fabricated numbers or invented achievements."}
            </span>
          </label>

          <div style={{ marginTop: "16px" }}>
            <button
              type="button"
              className="v2-button secondary v2-btn-sm"
              aria-expanded={showJd}
              onClick={() => setShowJd((v) => !v)}
            >
              {showJd ? "Hide Job Description match" : "+ Target a specific JD (1 Free after sign-in)"}
            </button>
            {showJd && (
              <div style={{ marginTop: "10px" }}>
                <label className="v2-label" htmlFor="roast-jd-input">
                  Paste target Job Description (40–8,000 chars)
                </label>
                <textarea
                  id="roast-jd-input"
                  rows={4}
                  className="v2-field"
                  value={jd}
                  onChange={(e) => setJd(e.target.value)}
                  placeholder="Backend Intern / SDE-1 JD requirements, stack, ownership expectations..."
                />
              </div>
            )}
          </div>

          {!user && siteKey && <div id="co-turnstile-box" style={{ marginTop: "16px" }} />}

          {refCode && (
            <div className="v2-status" style={{ marginBottom: 0 }}>
              Referred by <strong>@{refCode}</strong> — completing your roast counts toward their peer bonus.
            </div>
          )}

          {error && <div className="v2-status v2-error" role="alert">{error}</div>}
          {stage && <div className="v2-status" aria-live="polite">{stage}</div>}

          <div className="v2-actions">
            <button type="submit" className="v2-button accent" disabled={Boolean(stage)}>
              {stage ? "Roasting..." : "Roast my resume"}
            </button>
            {!user && (
              <>
                <button
                  type="button"
                  className="v2-button secondary"
                  onClick={() => void signInWithGoogle().catch((err) => setError(err.message))}
                >
                  Continue with Google
                </button>
                <button
                  type="button"
                  className="v2-button secondary"
                  onClick={() => void signInWithGithub().catch((err) => setError(err.message))}
                >
                  GitHub
                </button>
              </>
            )}
          </div>
        </form>

        <aside className="v2-panel v2-panel-soft" aria-live="polite">
          {!result ? (
            <div>
              <p className="v2-eyebrow" style={{ marginBottom: "8px" }}>What this roast checks</p>
              <h3>Critique first. Real code proof next.</h3>
              <ul className="v2-list" style={{ marginTop: "14px" }}>
                <li>
                  <div>
                    <strong>1. Evidence vs fluff</strong>
                    <p>Flags vague words like &quot;built scalable app&quot; matched verbatim to your bullet quotes.</p>
                  </div>
                </li>
                <li>
                  <div>
                    <strong>2. 2 honest bullet rewrites</strong>
                    <p>Rewrites weak phrasing sharply without ever fabricating fake % metrics.</p>
                  </div>
                </li>
                <li>
                  <div>
                    <strong>3. Viral peer boost</strong>
                    <p>2 classmates verify a roast via your link → unlocks +1 Deep Roast for free.</p>
                  </div>
                </li>
              </ul>

              {referralStats?.handle && (
                <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid var(--v2-line)" }}>
                  <p className="v2-tag">Your referral link ({referralStats.untilNextBonus} more for +1 Deep Roast)</p>
                  <p className="v2-code" style={{ margin: "6px 0 8px", fontSize: "12px" }}>{referralUrl}</p>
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
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                <span className="v2-pill ok">{result.result.roleTag}</span>
                {result.cached && <span className="v2-tag">Cached · 0 allowance used</span>}
              </div>

              <div className="v2-stat">{result.result.score}/100</div>
              <p className="v2-tag" style={{ marginTop: "-4px" }}>
                Resume critique score (separate from 100-pt verified readiness)
              </p>

              <p style={{ marginTop: "14px", color: "var(--v2-ink)", fontWeight: 500 }}>{result.result.verdict}</p>

              {result.result.jdMatch && (
                <div style={{ marginTop: "18px", padding: "14px", background: "#fff", borderRadius: "6px", border: "1px solid var(--v2-line)" }}>
                  <p className="v2-tag">JD Signal Alignment</p>
                  <p style={{ marginTop: "6px" }}>
                    <strong>Matched:</strong> {result.result.jdMatch.matchedSignals.join(", ") || "None clear"}
                  </p>
                  <p style={{ marginTop: "4px" }}>
                    <strong>Missing:</strong> {result.result.jdMatch.missingSignals.join(", ") || "None"}
                  </p>
                  <p style={{ marginTop: "4px" }}>{result.result.jdMatch.tailoredTip}</p>
                </div>
              )}

              <div style={{ marginTop: "18px" }}>
                <p className="v2-tag">2 Free Rewrites (Zero Invented Numbers)</p>
                {result.result.rewrites.map((item, idx) => (
                  <div key={idx} className="v2-demo" style={{ marginTop: "10px", fontSize: "14px" }}>
                    <div><del>{item.original}</del></div>
                    <div style={{ marginTop: "4px" }}><ins>{item.rewrite}</ins></div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: "18px" }}>
                <p className="v2-tag">Priority Fixes</p>
                <ul style={{ paddingLeft: "18px", margin: "8px 0", fontSize: "14px", color: "var(--v2-ink)" }}>
                  {result.result.fixes.map((fix, idx) => (
                    <li key={idx} style={{ marginBottom: "5px" }}>{fix}</li>
                  ))}
                </ul>
              </div>

              <div className="v2-actions">
                <a href={cardUrl} target="_blank" rel="noreferrer" className="v2-button secondary v2-btn-sm">
                  Open 1200x630 Redacted Card
                </a>
                <Link href="/readiness" className="v2-button v2-btn-sm">
                  Verify GitHub &amp; DSA →
                </Link>
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

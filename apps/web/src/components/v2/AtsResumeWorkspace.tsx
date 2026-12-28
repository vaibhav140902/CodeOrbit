"use client";

import { useFeedbackLogin } from "./useFeedbackLogin";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePlatformAuth } from "@/lib/auth-context";
import { generateResumeLatex } from "@/lib/resume/latex";
import {
  ROLE_OPTIONS,
  TEMPLATE_OPTIONS,
  type TemplateId,
  type TailorResponse,
  type TargetRole,
} from "@/lib/resume/schema";
import { v2Request } from "@/lib/v2/client";
import { ResumePreviewSheet } from "./ResumePreviewSheet";

// Keep aligned with TailorRequestSchema in the feedback API.
const MAX_TAILOR_RESUME_CHARS = 14_000;
const MAX_TAILOR_JD_CHARS = 8_000;

interface EntitlementState {
  signedIn: boolean;
  entitled: boolean;
  planIds: string[];
  usedTailorRuns: number;
  maxRuns: number;
  freeRemaining: number;
}

interface TailorApiPayload extends TailorResponse {
  cached: boolean;
  entitlement: EntitlementState;
}

type RzpConstructor = new (opts: Record<string, unknown>) => { open: () => void };

async function loadRazorpayCheckout(): Promise<RzpConstructor | null> {
  if (typeof window === "undefined") return null;
  const win = window as unknown as { Razorpay?: RzpConstructor };
  if (win.Razorpay) return win.Razorpay;

  const ok = await new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

  if (!ok) return null;
  return (window as unknown as { Razorpay?: RzpConstructor }).Razorpay ?? null;
}

export function AtsResumeWorkspace({ active = true }: { active?: boolean }) {
  const { user, signInWithGoogle, signInWithGithub } = usePlatformAuth();

  const [fileName, setFileName] = useState<string>("");
  const [extractMeta, setExtractMeta] = useState<{ words: number; chars: number } | null>(null);
  const [resumeText, setResumeText] = useState<string>("");
  const [showRawText, setShowRawText] = useState<boolean>(false);
  const [dragOver, setDragOver] = useState<boolean>(false);

  const [targetRole, setTargetRole] = useState<TargetRole>("backend");
  const [jobDescription, setJobDescription] = useState<string>("");
  const [template, setTemplate] = useState<TemplateId>("classic");

  const [tailorResponse, setTailorResult] = useState<{ owner: string; data: TailorApiPayload } | null>(null);
  const tailorResult = user && tailorResponse?.owner === user.uid ? tailorResponse.data : null;
  useEffect(() => {
    setTailorResult(previous => previous?.owner === user?.uid ? previous : null);
  }, [user?.uid]);
  const [entitlement, setEntitlement] = useState<EntitlementState | null>(null);

  const [extracting, setExtracting] = useState<boolean>(false);
  const [generating, setGenerating] = useState<boolean>(false);
  const [exportingKind, setExportingKind] = useState<"pdf" | "docx" | null>(null);
  const pendingExtraction = useRef<AbortController | null>(null);
  const pendingExport = useRef<AbortController | null>(null);
  const draftRevision = useRef(0);
  const entitlementRevision = useRef(0);
  // The studio remounts on Clear and viewer changes. Cancel before the next
  // viewer can receive a file, including while a token or blob is pending.
  useLayoutEffect(() => () => {
    draftRevision.current++;
    entitlementRevision.current++;
    pendingExport.current?.abort();
  }, [user?.uid]);
  useLayoutEffect(() => () => pendingExtraction.current?.abort(), []);
  const [copiedLatex, setCopiedLatex] = useState<boolean>(false);

  const [upgradeOpen, setUpgradeOpen] = useState<boolean>(false);
  const [signInPrompt, setSignInPrompt] = useState<"guest" | "expired" | null>(null);
  const [checkoutBusyPlan, setCheckoutBusyPlan] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");

  const login = useFeedbackLogin(setErrorMessage);

  const getBearerHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (!user) return {};
    const tok = await user.getIdToken();
    return { Authorization: `Bearer ${tok}` };
  }, [user]);

  const refreshEntitlement = useCallback(async () => {
    const revision = ++entitlementRevision.current;
    try {
      const headers = await getBearerHeaders();
      const res = await fetch("/api/resume/tailor", {
        method: "GET",
        headers,
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as EntitlementState;
      if (revision === entitlementRevision.current) setEntitlement(data);
    } catch {
      // Passive status fetch must never surface an initial load error banner.
    }
  }, [getBearerHeaders]);

  useEffect(() => {
    void refreshEntitlement();
  }, [refreshEntitlement]);

  const activeResume = tailorResult?.resume;
  const resumeLength = resumeText.trim().length;
  const jdLength = jobDescription.trim().length;
  const lengthError = resumeLength > MAX_TAILOR_RESUME_CHARS
    ? "Shorten your résumé to 14,000 characters or fewer before tailoring."
    : jdLength > MAX_TAILOR_JD_CHARS
      ? "Shorten the job description to 8,000 characters or fewer before tailoring."
      : "";
  const visibleError = errorMessage || lengthError;

  function invalidateFeedback() {
    draftRevision.current++;
    pendingExport.current?.abort();
    setTailorResult(null);
    setStatusMessage("");
    setCopiedLatex(false);
  }

  function cancelExtraction() {
    pendingExtraction.current?.abort();
    pendingExtraction.current = null;
    setExtracting(false);
  }

  const handleResumeFile = async (candidate: File | null) => {
    if (!candidate) return;
    // A replacement requires a new submission, even if text extraction fails.
    draftRevision.current++;
    login.cancelResume();
    setSignInPrompt(null);
    cancelExtraction();
    setErrorMessage("");
    setStatusMessage("");

    if (candidate.size < 10 || candidate.size > 5_000_000) {
      setErrorMessage("Upload a PDF or DOCX resume between 10 bytes and 5 MB.");
      return;
    }

    const lower = candidate.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      setErrorMessage("Only text-based .pdf or .docx resumes are supported.");
      return;
    }

    const controller = new AbortController();
    pendingExtraction.current = controller;
    setExtracting(true);
    try {
      const form = new FormData();
      form.append("file", candidate);
      const res = await fetch("/api/resume/extract", {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      const payload = (await res.json().catch(() => ({}))) as {
        message?: string;
        fileName?: string;
        text?: string;
        words?: number;
        chars?: number;
      };
      if (controller.signal.aborted) return;
      if (!res.ok || !payload.text) {
        throw new Error(payload.message || "Could not extract text from resume file.");
      }

      if (typeof payload.chars === "number" && payload.chars !== payload.text.length) {
        throw new Error("Could not load the complete résumé. Try a shorter file or paste the text directly.");
      }

      invalidateFeedback();
      setFileName(payload.fileName || candidate.name);
      setResumeText(payload.text);
      if (payload.text.trim().length > MAX_TAILOR_RESUME_CHARS) setShowRawText(true);
      setExtractMeta({
        words: payload.words ?? payload.text.split(/\s+/).filter(Boolean).length,
        chars: payload.text.length,
      });
      setStatusMessage(`Loaded ${payload.fileName || candidate.name}.`);
    } catch (err) {
      if (controller.signal.aborted) return;
      setErrorMessage(
        err instanceof Error ? err.message : "Could not read this resume file cleanly."
      );
    } finally {
      if (pendingExtraction.current === controller) {
        pendingExtraction.current = null;
        setExtracting(false);
      }
    }
  };

  function requestReauthentication() {
    entitlementRevision.current++;
    pendingExport.current?.abort();
    setTailorResult(null);
    setEntitlement(null);
    setSignInPrompt("expired");
    setErrorMessage("Your session expired. Sign in again with the same account to retry this draft.");
  }

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (login.intent.current || generating || pendingExtraction.current) return;
    setErrorMessage("");
    setStatusMessage("");
    setSignInPrompt(null);

    if (lengthError) return;
    if (resumeLength < 80) {
      setErrorMessage("Upload a text-based PDF/DOCX or paste at least 80 characters of your resume.");
      return;
    }
    if (jdLength < 40) {
      setErrorMessage("Paste a target job description (at least 40 characters).");
      return;
    }
    if (!user) {
      setSignInPrompt("guest");
      return;
    }

    // The draft can change while waiting for a token or the tailored result.
    const revision = draftRevision.current;
    setGenerating(true);
    try {
      const authHeaders = await getBearerHeaders();
      if (revision !== draftRevision.current) return;
      const res = await fetch("/api/resume/tailor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          resumeText,
          jobDescription,
          targetRole,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as TailorApiPayload & { message?: string };

      if (res.status === 401) {
        requestReauthentication();
        return;
      }
      // A completed run reports the new allowance. Ignore older status reads.
      if (res.ok && data.entitlement) {
        entitlementRevision.current++;
        setEntitlement(data.entitlement);
      }
      if (revision !== draftRevision.current) return;
      if (res.status === 402) {
        setUpgradeOpen(true);
        setStatusMessage(
          data.message ||
            "Your 1 free JD-tailored run has been used. Unlock extra runs and PDF/DOCX exports below."
        );
        return;
      }
      if (!res.ok) {
        throw new Error(data.message || "Could not tailor your resume right now.");
      }

      setTailorResult({ owner: user.uid, data });
      setStatusMessage(
        data.cached
          ? "Loaded exact match from SHA-256 cache (zero extra usage)."
          : "ATS resume structured and verified against your source text."
      );
    } catch (err) {
      if (err && typeof err === "object" && "code" in err &&
          (err.code === "auth/user-token-expired" || err.code === "auth/invalid-user-token")) {
        requestReauthentication();
        return;
      }
      if (revision === draftRevision.current) {
        setErrorMessage(err instanceof Error ? err.message : "Resume tailoring failed.");
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyLatex = async () => {
    if (!activeResume) return;
    setErrorMessage("");
    try {
      const tex = generateResumeLatex(activeResume, template);
      await navigator.clipboard.writeText(tex);
      setCopiedLatex(true);
      window.setTimeout(() => setCopiedLatex(false), 2000);
    } catch {
      setErrorMessage("Clipboard access blocked. Use Download .tex instead.");
    }
  };

  const handleDownloadLatex = () => {
    if (!activeResume) return;
    setErrorMessage("");
    const tex = generateResumeLatex(activeResume, template);
    const blob = new Blob([tex], { type: "application/x-tex;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug =
      activeResume.header.fullName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "resume";
    a.href = url;
    a.download = `${slug}-${template}-ats.tex`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handlePaidExport = async (kind: "pdf" | "docx") => {
    if (!activeResume || pendingExport.current) return;
    setErrorMessage("");
    setStatusMessage("");

    if (!user || !entitlement?.entitled) {
      setUpgradeOpen(true);
      return;
    }

    const controller = new AbortController();
    pendingExport.current = controller;
    setExportingKind(kind);
    try {
      const authHeaders = await getBearerHeaders();
      if (controller.signal.aborted) return;
      const res = await fetch(`/api/resume/${kind}`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          resume: activeResume,
          template,
        }),
      });

      if (controller.signal.aborted) return;
      if (res.status === 401 || res.status === 402) {
        setUpgradeOpen(true);
        return;
      }

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(errPayload.message || `Could not generate ${kind.toUpperCase()} file.`);
      }

      const blob = await res.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug =
        activeResume.header.fullName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || "resume";
      a.href = url;
      a.download = `${slug}-${template}-ats.${kind}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (controller.signal.aborted) return;
      setErrorMessage(
        err instanceof Error ? err.message : `Failed to export ${kind.toUpperCase()}.`
      );
    } finally {
      pendingExport.current = null;
      setExportingKind(null);
    }
  };

  const startUpgradeCheckout = async (planId: "ats-pro" | "placement-pro") => {
    setErrorMessage("");
    setStatusMessage("");
    if (!user) {
      setErrorMessage("Sign in before choosing a pass.");
      return;
    }

    setCheckoutBusyPlan(planId);
    try {
      const order = await v2Request<{
        orderId: string;
        amount: number;
        currency: string;
        keyId: string;
        planId: string;
        planName: string;
      }>("checkout", { planId });

      const Razorpay = await loadRazorpayCheckout();
      if (!Razorpay) {
        throw new Error("Razorpay checkout script could not be loaded cleanly.");
      }

      const instance = new Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "CodeOrbit",
        description: `${order.planName} (One-Time UPI Pass)`,
        order_id: order.orderId,
        handler: async (resp: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await v2Request("billing/verify", {
              orderId: resp.razorpay_order_id,
              paymentId: resp.razorpay_payment_id,
              signature: resp.razorpay_signature,
            });
            setUpgradeOpen(false);
            setStatusMessage(
              `${order.planName} activated. Text-layer PDF and native DOCX downloads are unlocked.`
            );
            await refreshEntitlement();
          } catch (verifyErr) {
            setErrorMessage(
              verifyErr instanceof Error
                ? verifyErr.message
                : "Payment verification failed. Contact support cleanly."
            );
          }
        },
      });
      instance.open();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not start UPI checkout.");
    } finally {
      setCheckoutBusyPlan(null);
    }
  };

  const scoreDelta = tailorResult
    ? tailorResult.atsScoreAfter - tailorResult.atsScoreBefore
    : null;

  return (
    <section aria-label="ATS CV Engine" className="space-y-6">
      {/* Compact status strip — never an error banner on load */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-[#E6E3DC] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-[#5C5A55]">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#144A38] bg-[#EDF3F0] px-2.5 py-1 rounded-full border border-[#B7DBD6]">
            Single-Column Parser Safe
          </span>
          <span>Preview your draft without signing in. After tailoring, LaTeX is free. Tailored PDF and DOCX exports require a pass.</span>
        </div>

        <div className="font-mono text-xs text-[#5C5A55] tabular-nums">
          {entitlement?.entitled ? (
            <span className="text-[#0F766E] font-medium">
              Pass active ({entitlement.planIds.join(", ")})
            </span>
          ) : entitlement?.signedIn ? (
            <span>
              Free JD runs remaining:{" "}
              <strong className="text-[#141413]">{entitlement.freeRemaining}</strong>
            </span>
          ) : (
            <span>Sign in to run 1 free JD tailor</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANE: Upload + Role + JD + Diagnostic */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          <form
            ref={login.form}
            inert={login.pending}
            onSubmit={(e) => void handleGenerate(e)}
            className="bg-white border border-[#E6E3DC] rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_-4px_rgba(20,20,18,0.06)] space-y-5"
          >
            {/* Step 1A: Resume upload / text status */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55]">
                  1. Source Resume
                </span>
                <button
                  type="button"
                  onClick={() => setShowRawText((v) => !v)}
                  className="text-xs font-medium text-[#144A38] hover:underline"
                >
                  {showRawText ? "Hide raw text" : "Paste / edit text"}
                </button>
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void handleResumeFile(e.dataTransfer.files?.[0] ?? null);
                }}
                className={`block cursor-pointer rounded-xl border border-dashed p-4 text-center transition-colors ${
                  dragOver
                    ? "border-[#144A38] bg-[#EDF3F0]"
                    : "border-[#CFCBC2] bg-[#FAF9F6] hover:border-[#144A38]/60"
                }`}
              >
                <input
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  onChange={(e) => {
                    void handleResumeFile(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
                {extracting ? (
                  <p className="text-xs font-medium text-[#144A38]">
                    Reading text layer from file...
                  </p>
                ) : fileName && extractMeta ? (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#141413] truncate">{fileName}</p>
                    <p className="font-mono text-[11px] text-[#0F766E] tabular-nums">
                      Loaded · {extractMeta.words} words · {extractMeta.chars} chars (click to replace)
                    </p>
                  </div>
                ) : resumeLength >= 80 ? (
                  <p className="font-mono text-xs text-[#0F766E] tabular-nums">
                    Pasted résumé · {resumeLength} chars (or drop .pdf / .docx)
                  </p>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[#141413]">
                      Drop resume PDF or DOCX here
                    </p>
                    <p className="text-xs text-[#8A8780]">
                      Text-based PDF or Word (.docx), max 5 MB
                    </p>
                  </div>
                )}
              </label>

              {showRawText && (
                <textarea
                  value={resumeText}
                  onChange={(e) => {
                    invalidateFeedback();
                    cancelExtraction();
                    setFileName("");
                    setExtractMeta(null);
                    setErrorMessage("");
                    setStatusMessage("");
                    setResumeText(e.target.value);
                  }}
                  placeholder="Paste plain resume text (education, projects, experience, skills)..."
                  rows={6}
                  className="mt-3 w-full rounded-xl border border-[#E6E3DC] bg-white px-3.5 py-2.5 text-xs leading-relaxed text-[#141413] focus:outline-none focus:border-[#144A38]"
                />
              )}
            </div>

            {/* Step 1B: Target Role Selector */}
            <div>
              <label className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55] mb-2">
                2. Target Role
              </label>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Target role">
                {ROLE_OPTIONS.map((role) => {
                  const active = targetRole === role.id;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        if (!active) invalidateFeedback();
                        setTargetRole(role.id);
                      }}
                      className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                        active
                          ? "bg-[#144A38] text-white border-[#144A38]"
                          : "bg-[#FAF9F6] text-[#5C5A55] border-[#E6E3DC] hover:border-[#CFCBC2] hover:text-[#141413]"
                      }`}
                    >
                      {role.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 1C: Job Description */}
            <div>
              <label
                htmlFor="ats-jd-input"
                className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55] mb-2"
              >
                3. Target Job Description (40–8,000 chars)
              </label>
              <textarea
                id="ats-jd-input"
                value={jobDescription}
                onChange={(e) => {
                  invalidateFeedback();
                  setErrorMessage("");
                  setJobDescription(e.target.value);
                }}
                placeholder="Paste the exact job description here (tech stack, responsibilities, qualifications)..."
                rows={7}
                className="w-full min-h-[164px] rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm leading-relaxed text-[#141413] placeholder:text-[#8A8780] focus:bg-white focus:outline-none focus:border-[#144A38] transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={generating || extracting}
              className="w-full min-h-[44px] rounded-lg bg-[#144A38] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0F382A] disabled:opacity-60 transition-colors"
            >
              {generating ? "Tailoring against JD facts..." : "Generate ATS Resume"}
            </button>

            {statusMessage && (
              <p
                role="status"
                className="rounded-xl border border-[#B7DBD6] bg-[#EDF7F6] px-3.5 py-2.5 text-xs text-[#0F766E]"
              >
                {statusMessage}
              </p>
            )}

            {visibleError && (
              <p
                role="alert"
                className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
              >
                {visibleError}
              </p>
            )}
          </form>
          {active && signInPrompt && (login.pending || (!lengthError && (signInPrompt === "expired" || !user))) && login.controls}

          {/* Compact Score Delta & Keyword Audit */}
          <div className="bg-white border border-[#E6E3DC] rounded-2xl p-5 sm:p-6 space-y-4">
            {tailorResult ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6E3DC]">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55]">
                      ATS Alignment Score
                    </p>
                    <div className="mt-1 flex items-baseline gap-2.5 font-mono tabular-nums">
                      <span className="text-lg text-[#8A8780] line-through">
                        {tailorResult.atsScoreBefore}
                      </span>
                      <span className="text-sm text-[#8A8780]">to</span>
                      <span className="text-2xl font-semibold text-[#141413]">
                        {tailorResult.atsScoreAfter}
                      </span>
                      {scoreDelta !== null && scoreDelta >= 0 && (
                        <span className="rounded-full bg-[#EDF7F6] border border-[#B7DBD6] px-2 py-0.5 text-[11px] font-medium text-[#0F766E]">
                          +{scoreDelta} pts
                        </span>
                      )}
                    </div>
                  </div>
                  {tailorResult.cached && (
                    <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5C5A55] bg-[#F4F2EC] border border-[#E6E3DC] px-2.5 py-1 rounded-full">
                      SHA-256 Cached
                    </span>
                  )}
                </div>

                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55] mb-2">
                    Matched JD Keywords ({tailorResult.matchedKeywords.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {tailorResult.matchedKeywords.length > 0 ? (
                      tailorResult.matchedKeywords.map((kw) => (
                        <span
                          key={kw}
                          className="rounded-full border border-[#B7DBD6] bg-[#EDF7F6] px-2.5 py-0.5 font-mono text-[11px] text-[#0F766E]"
                        >
                          {kw}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#8A8780]">No overlapping keywords detected yet.</span>
                    )}
                  </div>
                </div>

                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55] mb-1">
                    Missing JD Keywords ({tailorResult.missingKeywords.length})
                  </p>
                  <p className="text-[11px] text-[#8A8780] mb-2">
                    Kept out of your resume automatically unless present in your source text.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {tailorResult.missingKeywords.length > 0 ? (
                      tailorResult.missingKeywords.map((kw) => (
                        <span
                          key={kw}
                          className="rounded-full border border-[#EAD0B3] bg-[#FEF6EE] px-2.5 py-0.5 font-mono text-[11px] text-[#B45309]"
                        >
                          {kw}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#0F766E]">Core JD keywords are covered.</span>
                    )}
                  </div>
                </div>

                {tailorResult.topFixes.length > 0 && (
                  <div className="pt-3 border-t border-[#E6E3DC]">
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55] mb-2">
                      Top Fixes Applied
                    </p>
                    <ol className="list-decimal pl-4 space-y-1.5 text-xs text-[#5C5A55]">
                      {tailorResult.topFixes.map((fix, idx) => (
                        <li key={idx}>{fix}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55]">
                  Zero-Hallucination Contract
                </p>
                <p className="text-sm font-medium text-[#141413]">
                  Sharp phrasing without invented numbers
                </p>
                <ul className="space-y-1.5 text-xs text-[#5C5A55] pt-1">
                  <li>1. Only projects, metrics, and tools in your uploaded resume appear in rewrites.</li>
                  <li>2. Single-column headers, standard section titles, and right-aligned dates pass Workday, Naukri, and Lever.</li>
                  <li>3. Identical resume and JD pairs return from SHA-256 cache without burning extra quota.</li>
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: Template Switcher + Export Toolbar + Live A4 HTML Preview */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          <div hidden={!activeResume} className="bg-white border border-[#E6E3DC] rounded-2xl p-4 sm:p-5 shadow-[0_2px_12px_-4px_rgba(20,20,18,0.06)] space-y-4">
            {/* Template segmented switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex flex-wrap rounded-xl bg-[#F4F2EC] p-1 border border-[#E6E3DC]"
                role="tablist"
                aria-label="Resume template"
              >
                {TEMPLATE_OPTIONS.map((opt) => {
                  const selected = template === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setTemplate(opt.id)}
                      className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? "bg-white text-[#141413] shadow-sm border border-[#E6E3DC]"
                          : "text-[#5C5A55] hover:text-[#141413]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <span className="text-xs text-[#8A8780]">
                {TEMPLATE_OPTIONS.find((t) => t.id === template)?.description}
              </span>
            </div>

            {/* Export action bar */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E6E3DC]">
              <button
                type="button"
                onClick={() => void handleCopyLatex()}
                className="min-h-[40px] rounded-lg border border-[#CFCBC2] bg-white px-3.5 py-2 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6] transition-colors"
              >
                {copiedLatex ? "Copied LaTeX" : "Copy LaTeX (Free)"}
              </button>

              <button
                type="button"
                onClick={handleDownloadLatex}
                className="min-h-[40px] rounded-lg border border-[#CFCBC2] bg-white px-3.5 py-2 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6] transition-colors"
              >
                Download .tex (Free)
              </button>

              <button
                type="button"
                disabled={exportingKind !== null}
                onClick={() => void handlePaidExport("docx")}
                className="min-h-[40px] rounded-lg bg-[#144A38] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0F382A] disabled:opacity-60 transition-colors"
              >
                {exportingKind === "docx"
                  ? "Building DOCX..."
                  : "Download DOCX (Best for Naukri/Workday)"}
              </button>

              <button
                type="button"
                disabled={exportingKind !== null}
                onClick={() => void handlePaidExport("pdf")}
                className="min-h-[40px] rounded-lg border border-[#144A38] bg-[#EDF3F0] px-3.5 py-2 text-xs font-medium text-[#144A38] hover:bg-[#E2ECE7] disabled:opacity-60 transition-colors"
              >
                {exportingKind === "pdf" ? "Rendering PDF..." : "Download PDF"}
              </button>
            </div>
          </div>

          <div hidden={!upgradeOpen}>
            {/* Also available when the API reports a run limit before any result. */}
            {upgradeOpen && (
              <div
                aria-label="Unlock PDF and DOCX Exports"
                className="rounded-xl border border-[#CFCBC2] bg-[#FAF9F6] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#144A38]">
                      One-Time UPI Pass · Zero Auto-Renewal
                    </p>
                    <h3 className="mt-1 text-base font-semibold text-[#141413]">
                      Unlock selectable PDF, Workday-safe DOCX, and extra JD runs
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUpgradeOpen(false)}
                    className="rounded-lg border border-[#E6E3DC] bg-white px-2.5 py-1 text-xs text-[#5C5A55] hover:text-[#141413]"
                  >
                    Dismiss
                  </button>
                </div>

                {!user && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E6E3DC] bg-white px-3.5 py-2.5">
                    <span className="text-xs text-[#5C5A55]">Sign in first to attach your UPI pass:</span>
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle().catch((err) => setErrorMessage(err.message))}
                      className="rounded-md border border-[#CFCBC2] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-[#141413]"
                    >
                      Google
                    </button>
                    <button
                      type="button"
                      onClick={() => void signInWithGithub().catch((err) => setErrorMessage(err.message))}
                      className="rounded-md border border-[#CFCBC2] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-[#141413]"
                    >
                      GitHub
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#E6E3DC] bg-white p-4 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-[#141413]">ATS Pro Pack</span>
                        <span className="font-mono text-base font-semibold text-[#141413] tabular-nums">
                          ₹99
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[#8A8780]">
                        30 Days · One-Time UPI
                      </p>
                      <p className="mt-2 text-xs text-[#5C5A55]">
                        10 tailored JD resume runs plus instant text-layer PDF and single-column DOCX exports.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={checkoutBusyPlan !== null}
                      onClick={() => void startUpgradeCheckout("ats-pro")}
                      className="w-full min-h-[40px] rounded-lg border border-[#141413] bg-white px-3 py-2 text-xs font-medium text-[#141413] hover:bg-[#F4F2EC] disabled:opacity-60 transition-colors"
                    >
                      {checkoutBusyPlan === "ats-pro" ? "Opening UPI..." : "Unlock ATS Pro — ₹99"}
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#144A38] bg-white p-4 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-[#141413]">Placement Pro Pass</span>
                        <span className="font-mono text-base font-semibold text-[#144A38] tabular-nums">
                          ₹349
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[#144A38]">
                        60 Days · One-Time UPI
                      </p>
                      <p className="mt-2 text-xs text-[#5C5A55]">
                        Unlimited ATS PDF/DOCX exports, 2025–2026 company scenarios, and Socratic hints.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={checkoutBusyPlan !== null}
                      onClick={() => void startUpgradeCheckout("placement-pro")}
                      className="w-full min-h-[40px] rounded-lg bg-[#144A38] px-3 py-2 text-xs font-medium text-white hover:bg-[#0F382A] disabled:opacity-60 transition-colors"
                    >
                      {checkoutBusyPlan === "placement-pro"
                        ? "Opening UPI..."
                        : "Unlock Placement Pro — ₹349"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {activeResume ? (
            <ResumePreviewSheet resume={activeResume} template={template} />
          ) : (
            <section aria-label="Draft preview" className="rounded-2xl border border-[#E6E3DC] bg-white p-5 sm:p-8">
              <h2 className="mb-4 text-sm font-semibold text-[#144A38]">Draft preview</h2>
              <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-[#141413]">
                {resumeText.trim() ? resumeText : "Upload a resume or paste your text to see it here."}
              </p>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}

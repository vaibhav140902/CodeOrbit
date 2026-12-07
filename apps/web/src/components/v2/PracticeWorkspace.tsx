"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { scenarios, V2_NON_AFFILIATION_NOTICE, type ScenarioSpec } from "@/lib/v2/catalog";
import { v2Request } from "@/lib/v2/client";
import { usePlatformAuth } from "@/lib/auth-context";

interface AttemptProgress {
  scenario_id: string;
  highest_level: number;
  passed_levels: number[];
  score: number;
}

interface EvalOutcome {
  level: number;
  label: string;
  passed: boolean;
  error?: string;
}

export function ScenarioCatalog() {
  const { user } = usePlatformAuth();
  const [selectedId, setSelectedId] = useState<ScenarioSpec["id"]>("free-situational");
  const [activeFile, setActiveFile] = useState<"code" | "test">("code");
  const [level, setLevel] = useState<number>(1);
  const [codeMap, setCodeMap] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const s of scenarios) initial[s.id] = s.starterCode;
    return initial;
  });
  const [progress, setProgress] = useState<Record<string, AttemptProgress>>({});
  const [outcomes, setOutcomes] = useState<EvalOutcome[] | null>(null);
  const [hint, setHint] = useState<{ hint: string; invariant: string; cached: boolean } | null>(null);
  const [busy, setBusy] = useState<"run" | "submit" | "hint" | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    void v2Request<{ attempts: AttemptProgress[] }>("scenario-progress")
      .then((res) => {
        const next: Record<string, AttemptProgress> = {};
        for (const a of res.attempts || []) next[a.scenario_id] = a;
        setProgress(next);
      })
      .catch(() => null);
  }, [user]);

  const activeScenario = scenarios.find((s) => s.id === selectedId) || scenarios[0];
  const currentCode = codeMap[activeScenario.id] ?? activeScenario.starterCode;
  const specProgress = progress[activeScenario.id];

  const selectScenario = (s: ScenarioSpec) => {
    setSelectedId(s.id);
    setActiveFile("code");
    setOutcomes(null);
    setHint(null);
    setError("");
    setStatus("");
    const passed = progress[s.id]?.highest_level || 0;
    setLevel(Math.min(4, passed + 1));
  };

  const handleRunSample = async () => {
    setBusy("run");
    setError("");
    setStatus("");
    try {
      const res = await v2Request<{ outcomes: EvalOutcome[]; highestPassed: number; passedAll: boolean }>(
        "scenario-run",
        { scenarioId: activeScenario.id, level, code: currentCode }
      );
      setOutcomes(res.outcomes);
      setStatus(
        res.passedAll
          ? `All ${res.outcomes.length} checked level invariant(s) passed locally. Submit to save progress.`
          : "Sample evaluation completed — check failing assertions below."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleSubmit = async () => {
    setBusy("submit");
    setError("");
    setStatus("");
    try {
      const res = await v2Request<{
        outcomes: EvalOutcome[];
        highestPassed: number;
        passedAll: boolean;
        savedScore: number;
        passedLevels: number[];
      }>("scenario-submit", { scenarioId: activeScenario.id, level, code: currentCode });
      setOutcomes(res.outcomes);
      setProgress((prev) => ({
        ...prev,
        [activeScenario.id]: {
          scenario_id: activeScenario.id,
          highest_level: Math.max(prev[activeScenario.id]?.highest_level || 0, res.highestPassed),
          passed_levels: res.passedLevels,
          score: res.savedScore,
        },
      }));
      setStatus(`Saved situational progress: ${res.savedScore}/15 pts across ${res.passedLevels.length}/4 levels.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save attempt.");
    } finally {
      setBusy(null);
    }
  };

  const handleHint = async () => {
    setBusy("hint");
    setError("");
    try {
      const res = await v2Request<{ hint: string; invariant: string; cached: boolean }>("scenario-hint", {
        scenarioId: activeScenario.id,
        level,
        code: currentCode,
      });
      setHint(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Hint unavailable.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="2025–2026 Engineering Scenario Simulator">
      <div className="v2-status" style={{ marginTop: 0 }}>
        {V2_NON_AFFILIATION_NOTICE}
      </div>

      <div className="v2-grid-2" style={{ marginBottom: "28px" }}>
        {scenarios.map((s) => {
          const att = progress[s.id];
          const isSelected = s.id === activeScenario.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => selectScenario(s)}
              className="v2-panel"
              style={{
                textAlign: "left",
                cursor: "pointer",
                borderColor: isSelected ? "var(--v2-accent)" : undefined,
                background: isSelected ? "var(--v2-accent-soft)" : "var(--v2-surface)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span className="v2-tag">{s.sector}</span>
                <span className={s.tier === "free" ? "v2-pill ok" : "v2-pill warn"}>
                  {s.tier === "free" ? "Free Equivalent · Max 15 pts" : "Sprint / Season Pass"}
                </span>
              </div>
              <h3 style={{ marginTop: "8px" }}>{s.title}</h3>
              <p style={{ marginTop: "6px", marginBottom: 0 }}>{s.summary}</p>
              {att && (
                <p className="v2-tag" style={{ marginTop: "10px", color: "var(--v2-accent)" }}>
                  Saved: {att.passed_levels.length}/4 levels · {att.score}/15 pts
                </p>
              )}
            </button>
          );
        })}
      </div>

      <div className="v2-grid">
        <div className="v2-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <div>
              <span className="v2-tag">{activeScenario.kind}</span>
              <h2 style={{ marginTop: "4px", marginBottom: 0 }}>{activeScenario.title}</h2>
            </div>
            {specProgress && (
              <span className="v2-pill ok">{specProgress.score}/15 situational pts</span>
            )}
          </div>

          <p style={{ marginTop: "10px" }}>{activeScenario.summary}</p>

          <div style={{ marginTop: "18px" }}>
            <p className="v2-tag">Select progressive verification level</p>
            <div className="v2-tabs" role="group" aria-label="Scenario levels">
              {activeScenario.levels.map((lvlTitle, index) => {
                const lvlNum = index + 1;
                const passed = specProgress?.passed_levels.includes(lvlNum);
                return (
                  <button
                    key={lvlNum}
                    type="button"
                    aria-pressed={level === lvlNum}
                    onClick={() => setLevel(lvlNum)}
                  >
                    L{lvlNum} {passed ? "✓" : ""}
                  </button>
                );
              })}
            </div>
            <div className="v2-panel v2-panel-soft" style={{ padding: "14px 16px" }}>
              <span className="v2-tag">Level {level} Requirement</span>
              <p style={{ margin: "6px 0 0", color: "var(--v2-ink)", fontWeight: 500 }}>
                {activeScenario.levels[level - 1]}
              </p>
            </div>
          </div>

          <div className="v2-tabs" style={{ marginBottom: "10px" }}>
            <button type="button" aria-pressed={activeFile === "code"} onClick={() => setActiveFile("code")}>
              {activeScenario.files[0].name}
            </button>
            <button type="button" aria-pressed={activeFile === "test"} onClick={() => setActiveFile("test")}>
              {activeScenario.files[1].name} (read-only spec)
            </button>
          </div>

          {activeFile === "test" && (
            <pre className="v2-panel v2-panel-soft v2-code" style={{ marginTop: 0 }}>
              {activeScenario.files[1].initialCode}
            </pre>
          )}

          <div className="v2-actions">
            <button
              type="button"
              className="v2-button secondary v2-btn-sm"
              disabled={busy !== null}
              onClick={() => void handleHint()}
            >
              {busy === "hint" ? "Loading hint..." : "Get Socratic Hint"}
            </button>
            {activeScenario.tier === "paid" && (
              <Link href="/pricing" className="v2-link-muted">
                Unlock Sprint Pass (₹299) →
              </Link>
            )}
          </div>

          {hint && (
            <div className="v2-status" style={{ marginTop: "14px" }}>
              <strong>Invariant:</strong> {hint.invariant}
              <p style={{ margin: "6px 0 0", color: "var(--v2-ink)" }}>{hint.hint}</p>
            </div>
          )}
        </div>

        <div className="v2-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "10px", flexWrap: "wrap" }}>
            <span className="v2-tag">Editable workspace · {activeScenario.files[0].name}</span>
            <button
              type="button"
              className="v2-button secondary v2-btn-sm"
              onClick={() =>
                setCodeMap((prev) => ({ ...prev, [activeScenario.id]: activeScenario.starterCode }))
              }
            >
              Reset template
            </button>
          </div>

          <textarea
            aria-label={`Code editor for ${activeScenario.files[0].name}`}
            className="v2-code-editor"
            spellCheck={false}
            value={currentCode}
            onChange={(e) =>
              setCodeMap((prev) => ({ ...prev, [activeScenario.id]: e.target.value }))
            }
          />

          {error && <div className="v2-status v2-error" role="alert">{error}</div>}
          {status && <div className="v2-status">{status}</div>}

          {outcomes && (
            <ul className="v2-list" style={{ marginTop: "10px" }}>
              {outcomes.map((o) => (
                <li key={o.level} style={{ padding: "10px 0" }}>
                  <div>
                    <strong>Level {o.level}: {o.label}</strong>
                    {o.error && <p style={{ color: "var(--v2-danger)" }}>{o.error}</p>}
                  </div>
                  <span className={o.passed ? "v2-pill ok" : "v2-pill warn"}>
                    {o.passed ? "Pass" : "Fail"}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="v2-actions">
            <button
              type="button"
              className="v2-button secondary"
              disabled={busy !== null}
              onClick={() => void handleRunSample()}
            >
              {busy === "run" ? "Running..." : `Run Levels 1–${level}`}
            </button>
            <button
              type="button"
              className="v2-button accent"
              disabled={busy !== null || !user}
              onClick={() => void handleSubmit()}
            >
              {busy === "submit" ? "Submitting..." : user ? "Submit & Save Score" : "Sign in to Save Score"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

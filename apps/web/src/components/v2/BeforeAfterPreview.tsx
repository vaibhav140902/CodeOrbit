"use client";

import { useState } from "react";

const SAMPLES = [
  {
    id: "backend",
    label: "Backend Fresher",
    roleTag: "Node.js / PostgreSQL",
    before:
      "Built a scalable fintech microservices backend using Node.js, Redis, and Docker with best practices.",
    after:
      "Implemented idempotency-key request deduplication and integer-paise balance checks in PostgreSQL ledger transfers, preventing duplicate debits during payment retry tests.",
    note: "Replaced empty adjectives ('scalable', 'best practices') with concrete mechanism — zero fabricated latency or % claims.",
  },
  {
    id: "frontend",
    label: "Frontend Intern",
    roleTag: "React / Next.js",
    before:
      "Worked on creating responsive dashboards using React and Tailwind CSS resulting in high user satisfaction.",
    after:
      "Built accessible split-pane code workspace tabs and keyboard-navigable test drawers in Next.js App Router with WCAG focus states across desktop and 390px viewports.",
    note: "Replaced unverifiable 'high user satisfaction' with observable UI behavior and engineering scope.",
  },
  {
    id: "cloud",
    label: "Full-Stack / API",
    roleTag: "TypeScript / Security",
    before:
      "Developed REST APIs and integrated third-party webhooks securely for company portal.",
    after:
      "Validated Razorpay webhooks via timing-safe HMAC-SHA256 signature verification and database event-id uniqueness to block replay activations.",
    note: "Named exact cryptographic invariant and failure guard rather than generic 'securely'.",
  },
] as const;

export function BeforeAfter() {
  const [selected, setSelected] = useState<(typeof SAMPLES)[number]["id"]>("backend");
  const active = SAMPLES.find((s) => s.id === selected) || SAMPLES[0];

  return (
    <section className="v2-section" aria-label="Interactive redacted transformation preview">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "16px", marginBottom: "20px" }}>
        <div>
          <p className="v2-eyebrow">Interactive preview (PII-redacted)</p>
          <h2>How CodeOrbit turns buzzword bullets into verifiable claims.</h2>
        </div>
        <div className="v2-segmented" role="group" aria-label="Switch sample resume bullet">
          {SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              aria-pressed={sample.id === selected}
              onClick={() => setSelected(sample.id)}
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      <div className="v2-panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
          <span className="v2-pill ok">{active.roleTag}</span>
          <span className="v2-tag">Redacted candidate snippet · Zero invented numbers</span>
        </div>

        <div className="v2-demo">
          <div style={{ marginBottom: "12px" }}>
            <span className="v2-tag" style={{ display: "block", marginBottom: "4px" }}>Before (ATS Noise)</span>
            <del>{active.before}</del>
          </div>
          <div>
            <span className="v2-tag" style={{ display: "block", marginBottom: "4px", color: "var(--v2-accent)" }}>
              After (Concrete Engineering Evidence)
            </span>
            <ins>{active.after}</ins>
          </div>
        </div>
        <p className="v2-note" style={{ marginBottom: 0 }}>{active.note}</p>
      </div>
    </section>
  );
}

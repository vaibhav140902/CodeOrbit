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
    <section
      className="border-t border-[#E6E3DC] pt-12 pb-8"
      aria-label="Interactive redacted transformation preview"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <p className="v2-eyebrow">Interactive Preview · PII-Redacted</p>
          <h2 className="font-serif text-3xl sm:text-4xl font-normal tracking-[-0.02em] leading-[1.08] text-[#141413]">
            Buzzword bullets turned into verifiable claims.
          </h2>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 v2-panel flex flex-col justify-between p-6 sm:p-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <span className="v2-pill ok">{active.roleTag}</span>
              <span className="v2-tag">Redacted Snippet · Zero Invented Metrics</span>
            </div>

            <div className="v2-demo space-y-4">
              <div>
                <span className="v2-tag block mb-1.5">Before · Vague Claim</span>
                <del>{active.before}</del>
              </div>
              <div>
                <span className="v2-tag block mb-1.5 text-[#0F766E]">
                  After · Observable Engineering Scope
                </span>
                <ins>{active.after}</ins>
              </div>
            </div>
          </div>

          <p className="mt-5 pt-4 border-t border-[#E6E3DC] text-sm text-[#5C5A55] leading-relaxed mb-0">
            {active.note}
          </p>
        </div>

        <aside
          className="lg:col-span-5 v2-panel p-6 sm:p-7 flex flex-col justify-between bg-[#FFFFFF]"
          aria-label="Sample Readiness Structure Preview"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <span className="v2-tag">Verified Readiness Structure</span>
              <span className="v2-pill">Illustrative Preview</span>
            </div>

            <div className="flex items-baseline gap-2 border-b border-[#E6E3DC] pb-4 mb-5">
              <span className="font-mono text-4xl font-semibold tracking-[-0.03em] tabular-nums text-[#141413]">
                100
              </span>
              <span className="font-mono text-xs uppercase tracking-[0.08em] text-[#5C5A55]">
                pt rubric · Merit-equal
              </span>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs font-mono text-[#141413] tabular-nums">
                  <span>Server-Verified Coding</span>
                  <span>0–40 pts</span>
                </div>
                <div className="v2-meter-track">
                  <div className="v2-meter-fill" style={{ width: "40%" }} />
                </div>
                <p className="mt-1 text-xs text-[#5C5A55]">
                  Easy cap 10 + Med/Hard breadth 15 + Situational 15
                </p>
              </div>

              <div>
                <div className="flex justify-between text-xs font-mono text-[#141413] tabular-nums">
                  <span>4-Stage GitHub Audits</span>
                  <span>0–40 pts</span>
                </div>
                <div className="v2-meter-track">
                  <div className="v2-meter-fill" style={{ width: "40%" }} />
                </div>
                <p className="mt-1 text-xs text-[#5C5A55]">
                  Commits, secret hygiene, live demo &amp; 3-Q file defense
                </p>
              </div>

              <div>
                <div className="flex justify-between text-xs font-mono text-[#141413] tabular-nums">
                  <span>Resume Evidence Alignment</span>
                  <span>0–20 pts</span>
                </div>
                <div className="v2-meter-track">
                  <div className="v2-meter-fill" style={{ width: "20%" }} />
                </div>
                <p className="mt-1 text-xs text-[#5C5A55]">
                  Zero points from streaks, payments, or roast count
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

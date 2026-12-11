import Link from "next/link";
import { V2Page } from "@/components/v2/page";

export default function CompetePage() {
  return (
    <V2Page
      eyebrow="Step 4 Preview"
      title="Compete"
      description="Timed multi-file challenges, verified campus drives, and evidence-backed seasonal standings."
    >
      <section className="bg-white border border-[#E6E3DC] rounded-2xl p-6 sm:p-8 shadow-[0_2px_12px_-4px_rgba(20,20,18,0.06)] max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E3DC]">
          <span className="font-mono text-[11px] tracking-[0.08em] uppercase text-[#144A38] bg-[#EDF3F0] px-3 py-1 rounded-full border border-[#B7DBD6]">
            Coming in Step 4
          </span>
          <span className="font-mono text-xs text-[#8A8780] tabular-nums">
            Zero synthetic rows
          </span>
        </div>

        <h2 className="mt-5 text-2xl sm:text-3xl font-normal tracking-[-0.02em] text-[#141413]">
          Proof-backed contests without fake leaderboards
        </h2>
        <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-[#5C5A55]">
          Compete launches in Step 4 with proctored weekend engineering rounds, transparent runtime
          and invariant scoring, and verifiable rankings sourced strictly from live server-graded
          submissions.
        </p>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 border-t border-[#E6E3DC]">
          <div className="rounded-xl bg-[#F4F2EC] p-4 border border-[#E6E3DC]">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5C5A55]">
              Available Now
            </p>
            <p className="mt-1 text-sm font-medium text-[#141413]">
              Tailor your ATS resume first
            </p>
            <p className="mt-1 text-xs text-[#5C5A55]">
              Convert raw projects into clean, single-column LaTeX, PDF, and Workday-safe DOCX.
            </p>
            <Link
              href="/roast"
              className="mt-3 inline-flex items-center justify-center rounded-lg bg-[#144A38] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0F382A] transition-colors"
            >
              Open Resume Studio
            </Link>
          </div>

          <div className="rounded-xl bg-[#F4F2EC] p-4 border border-[#E6E3DC]">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5C5A55]">
              Free Practice Arena
            </p>
            <p className="mt-1 text-sm font-medium text-[#141413]">
              Core DSA &amp; Scenario Drills
            </p>
            <p className="mt-1 text-xs text-[#5C5A55]">
              Instant in-browser sample execution with server-judged hidden suites.
            </p>
            <Link
              href="/practice"
              className="mt-3 inline-flex items-center justify-center rounded-lg border border-[#CFCBC2] bg-white px-3.5 py-2 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6] transition-colors"
            >
              Go to Practice
            </Link>
          </div>
        </div>
      </section>
    </V2Page>
  );
}

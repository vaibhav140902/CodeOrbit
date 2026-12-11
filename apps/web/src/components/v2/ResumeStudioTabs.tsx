"use client";

import { useState } from "react";
import { AtsResumeWorkspace } from "./AtsResumeWorkspace";
import { RoastUpload } from "./RoastWorkspace";

export function ResumeStudioTabs() {
  const [tab, setTab] = useState<"tailor" | "roast">("tailor");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6E3DC]">
        <div className="flex items-center gap-6" role="tablist" aria-label="Resume tools">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "tailor"}
            onClick={() => setTab("tailor")}
            className={`min-h-[44px] pb-3 text-sm font-medium border-b-2 transition-colors ${
              tab === "tailor"
                ? "border-[#144A38] text-[#141413]"
                : "border-transparent text-[#5C5A55] hover:text-[#141413]"
            }`}
          >
            ATS CV Tailor &amp; Export
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "roast"}
            onClick={() => setTab("roast")}
            className={`min-h-[44px] pb-3 text-sm font-medium border-b-2 transition-colors ${
              tab === "roast"
                ? "border-[#144A38] text-[#141413]"
                : "border-transparent text-[#5C5A55] hover:text-[#141413]"
            }`}
          >
            Quick PDF Roast
          </button>
        </div>

        <p className="pb-2 font-mono text-[11px] uppercase tracking-[0.06em] text-[#8A8780]">
          {tab === "tailor"
            ? "Overleaf LaTeX · Vector PDF · Workday DOCX"
            : "English & Hinglish Critique · PII-Redacted Card"}
        </p>
      </div>

      {tab === "tailor" ? <AtsResumeWorkspace /> : <RoastUpload />}
    </div>
  );
}

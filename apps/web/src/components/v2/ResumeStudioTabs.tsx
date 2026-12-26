"use client";

import { useId, useState } from "react";
import { usePlatformAuth } from "@/lib/auth-context";
import { AtsResumeWorkspace } from "./AtsResumeWorkspace";
import { FeedbackSession } from "./useFeedbackLogin";
import { RoastUpload } from "./RoastWorkspace";

export function ResumeStudioTabs() {
  const [tab, setTab] = useState<"tailor" | "roast">("tailor");

  const { user } = usePlatformAuth();
  const uid = user?.uid ?? null;
  const id = useId();
  const [session, setSession] = useState({ owner: uid, revision: 0 });

  // Adopt a guest draft on sign-in. Remount both tools before a different
  // viewer can see the previous owner's files, inputs or late responses.
  if (session.owner !== uid) {
    setSession({
      owner: uid,
      revision: session.owner === null ? session.revision : session.revision + 1,
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6E3DC]">
        <div className="flex items-center gap-6" role="tablist" aria-label="Resume tools">
          <button
            type="button"
            role="tab"
            id={`${id}-tailor-tab`}
            aria-controls={`${id}-tailor`}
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
            id={`${id}-roast-tab`}
            aria-controls={`${id}-roast`}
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

        <button
          type="button"
          onClick={() => setSession(current => ({ ...current, revision: current.revision + 1 }))}
          className="min-h-[44px] text-sm font-medium text-[#144A38] underline underline-offset-4"
        >
          Clear both drafts
        </button>

        <p className="pb-2 font-mono text-[11px] uppercase tracking-[0.06em] text-[#8A8780]">
          {tab === "tailor"
            ? "Overleaf LaTeX · Vector PDF · Workday DOCX"
            : "English & Hinglish Critique · Score-only card"}
        </p>
      </div>

      <FeedbackSession key={session.revision}>
        <div role="tabpanel" id={`${id}-tailor`} aria-labelledby={`${id}-tailor-tab`} hidden={tab !== "tailor"}>
          <AtsResumeWorkspace active={tab === "tailor"} />
        </div>
        <div role="tabpanel" id={`${id}-roast`} aria-labelledby={`${id}-roast-tab`} hidden={tab !== "roast"}>
          <RoastUpload active={tab === "roast"} />
        </div>
      </FeedbackSession>
    </div>
  );
}

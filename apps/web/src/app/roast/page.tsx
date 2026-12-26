import Link from "next/link";
import { V2Page } from "@/components/v2/page";
import { ResumeStudioTabs } from "@/components/v2/ResumeStudioTabs";

export default function Page() {
  return (
    <V2Page
      eyebrow="ATS Resume Studio"
      title="Tailor once. Pass every parser cleanly."
      description="Convert raw resume text into single-column Overleaf LaTeX, selectable vector PDF, and Workday-safe DOCX without invented metrics."
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B7DBD6] bg-[#EDF3F0] p-4">
        <p className="text-sm">Starting from scratch? Build a resume and download a free Classic PDF without signing in.</p>
        <Link className="v2-button" href="/resume-builder" target="_blank" rel="noopener noreferrer">
          Build a resume <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span>
        </Link>
      </div>
      <ResumeStudioTabs />
    </V2Page>
  );
}

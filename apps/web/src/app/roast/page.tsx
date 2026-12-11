import { V2Page } from "@/components/v2/page";
import { ResumeStudioTabs } from "@/components/v2/ResumeStudioTabs";

export default function Page() {
  return (
    <V2Page
      eyebrow="ATS Resume Studio"
      title="Tailor once. Pass every parser cleanly."
      description="Convert raw resume text into single-column Overleaf LaTeX, selectable vector PDF, and Workday-safe DOCX without invented metrics."
    >
      <ResumeStudioTabs />
    </V2Page>
  );
}

"use client";

import type { ResumeData, TemplateId } from "@/lib/resume/schema";

interface ResumePreviewSheetProps {
  resume: ResumeData;
  template: TemplateId;
  isSample?: boolean;
}

function formatContactLine(header: ResumeData["header"]): string[] {
  return [
    header.email,
    header.phone,
    header.location,
    header.linkedin,
    header.github,
    header.portfolio,
  ]
    .map((item) => item?.trim())
    .filter((item): item is string => Boolean(item));
}

function SectionHeading({
  title,
  template,
}: {
  title: string;
  template: TemplateId;
}) {
  if (template === "editorial") {
    return (
      <h3 className="mt-4 mb-1.5 pb-0.5 border-b border-[#8A8780] font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#141413]">
        {title}
      </h3>
    );
  }

  return (
    <h3 className="mt-4 mb-1.5 pb-0.5 border-b border-[#141413] text-[11px] font-bold uppercase tracking-[0.08em] text-[#141413]">
      {title}
    </h3>
  );
}

export function ResumePreviewSheet({
  resume,
  template,
  isSample = false,
}: ResumePreviewSheetProps) {
  const contacts = formatContactLine(resume.header);

  return (
    <div className="bg-white border border-[#E6E3DC] rounded-xl shadow-[0_2px_12px_-4px_rgba(20,20,18,0.06)] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#F4F2EC] border-b border-[#E6E3DC]">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#5C5A55]">
          {isSample
            ? "Sample Structure Preview (Single-Column ATS)"
            : "Live A4 Preview — Single Column"}
        </span>
        <span className="font-mono text-[11px] text-[#8A8780] tabular-nums">
          {template === "classic"
            ? "Classic Minimal"
            : template === "editorial"
              ? "Editorial Hairline"
              : "Boxed Header"}
        </span>
      </div>

      <div className="p-6 sm:p-8 text-[#141413] text-[12.5px] leading-[1.45] max-w-[794px] mx-auto [overflow-wrap:anywhere]">
        {/* Header */}
        {template === "boxed" ? (
          <header className="border-[1.5px] border-[#141413] px-4 py-3 text-center mb-3">
            <div className="text-lg font-bold uppercase tracking-[0.05em]">
              {resume.header.fullName}
            </div>
            {contacts.length > 0 && (
              <p className="mt-1 text-[11px] text-[#5C5A55] break-all sm:break-words">
                {contacts.join(" | ")}
              </p>
            )}
          </header>
        ) : template === "editorial" ? (
          <header className="pb-2.5 border-b border-[#CFCBC2] mb-2">
            <div className="font-serif text-[23px] leading-tight text-[#141413]">
              {resume.header.fullName}
            </div>
            {contacts.length > 0 && (
              <p className="mt-1 text-[11px] text-[#5C5A55] break-all sm:break-words">
                {contacts.join("  ·  ")}
              </p>
            )}
          </header>
        ) : (
          <header className="text-center mb-2">
            <div className="text-[19px] font-bold tracking-[-0.01em] text-[#141413]">
              {resume.header.fullName}
            </div>
            {contacts.length > 0 && (
              <p className="mt-0.5 text-[11px] text-[#5C5A55] break-all sm:break-words">
                {contacts.join(" | ")}
              </p>
            )}
          </header>
        )}

        {/* Summary */}
        {resume.summary && resume.summary.trim().length > 0 && (
          <section>
            <SectionHeading title="Summary" template={template} />
            <p className="text-[12px] text-[#141413]">{resume.summary}</p>
          </section>
        )}

        {/* Education */}
        {resume.education.length > 0 && (
          <section>
            <SectionHeading title="Education" template={template} />
            <div className="space-y-2">
              {resume.education.map((edu, idx) => (
                <div key={`${edu.institution}-${idx}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-semibold text-[#141413]">{edu.institution}</span>
                    <span className="font-mono text-[11px] text-[#5C5A55] tabular-nums">
                      {edu.startDate} – {edu.endDate}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[11.5px] text-[#5C5A55]">
                    <span className="italic">
                      {edu.degree}
                      {edu.score ? ` · ${edu.score}` : ""}
                    </span>
                    {edu.location && <span>{edu.location}</span>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Experience */}
        {resume.experience.length > 0 && (
          <section>
            <SectionHeading title="Experience" template={template} />
            <div className="space-y-2.5">
              {resume.experience.map((exp, idx) => (
                <div key={`${exp.company}-${exp.role}-${idx}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-semibold text-[#141413]">{exp.role}</span>
                    <span className="font-mono text-[11px] text-[#5C5A55] tabular-nums">
                      {exp.startDate} – {exp.endDate}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[11.5px] text-[#5C5A55]">
                    <span className="italic">{exp.company}</span>
                    {exp.location && <span>{exp.location}</span>}
                  </div>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[12px] text-[#141413]">
                    {exp.bullets.map((bullet, bIdx) => (
                      <li key={bIdx}>{bullet}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Projects */}
        {resume.projects.length > 0 && (
          <section>
            <SectionHeading title="Projects" template={template} />
            <div className="space-y-2.5">
              {resume.projects.map((proj, idx) => {
                const links = [proj.liveUrl, proj.repoUrl]
                  .map((v) => v?.trim())
                  .filter(Boolean)
                  .join(" | ");
                return (
                  <div key={`${proj.name}-${idx}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-semibold text-[#141413]">
                        {proj.name}
                        {proj.techStack.length > 0 && (
                          <span className="font-normal text-[#5C5A55]">
                            {" "}
                            · {proj.techStack.join(", ")}
                          </span>
                        )}
                      </span>
                      {proj.date && (
                        <span className="font-mono text-[11px] text-[#5C5A55] tabular-nums">
                          {proj.date}
                        </span>
                      )}
                    </div>
                    {links && (
                      <p className="font-mono text-[10.5px] text-[#8A8780] break-all">
                        {links}
                      </p>
                    )}
                    <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[12px] text-[#141413]">
                      {proj.bullets.map((bullet, bIdx) => (
                        <li key={bIdx}>{bullet}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Technical Skills */}
        {resume.skills.length > 0 && (
          <section>
            <SectionHeading title="Technical Skills" template={template} />
            <div className="space-y-1 text-[12px]">
              {resume.skills.map((group, idx) => (
                <p key={`${group.category}-${idx}`}>
                  <strong className="font-semibold text-[#141413]">
                    {group.category}:{" "}
                  </strong>
                  <span className="text-[#141413]">{group.items.join(", ")}</span>
                </p>
              ))}
            </div>
          </section>
        )}

        {/* Achievements */}
        {resume.achievements && resume.achievements.length > 0 && (
          <section>
            <SectionHeading title="Achievements" template={template} />
            <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[12px] text-[#141413]">
              {resume.achievements.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

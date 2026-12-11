import type { ResumeData, TemplateId } from "./schema";

const LATEX_ESCAPE_MAP: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "&": "\\&",
  "%": "\\%",
  $: "\\$",
  "#": "\\#",
  _: "\\_",
  "{": "\\{",
  "}": "\\}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

/**
 * Escapes all 10 reserved LaTeX characters in a single pass so inputs such as
 * C++, C#, 99.9%, AT&T, user_id, and $10k compile cleanly in Overleaf without errors.
 */
export function escapeLatex(input: string): string {
  if (!input) return "";
  return input.replace(/[\\&%$#_{}~^]/g, (ch) => LATEX_ESCAPE_MAP[ch] ?? ch);
}

function buildContactParts(resume: ResumeData): string[] {
  const { header } = resume;
  const parts: string[] = [];
  if (header.email) parts.push(escapeLatex(header.email));
  if (header.phone) parts.push(escapeLatex(header.phone));
  if (header.location) parts.push(escapeLatex(header.location));
  if (header.linkedin) parts.push(escapeLatex(header.linkedin));
  if (header.github) parts.push(escapeLatex(header.github));
  if (header.portfolio) parts.push(escapeLatex(header.portfolio));
  return parts;
}

export function generateResumeLatex(resume: ResumeData, template: TemplateId = "classic"): string {
  const name = escapeLatex(resume.header.fullName);
  const contactLine = buildContactParts(resume).join(" \\quad|\\quad ");

  const headerBlock =
    template === "boxed"
      ? [
          "\\noindent\\fbox{\\begin{minipage}{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}",
          "  \\vspace{4pt}",
          "  \\centering",
          `  {\\LARGE \\bfseries ${name}} \\\\[4pt]`,
          `  {\\small ${contactLine}}`,
          "  \\vspace{4pt}",
          "\\end{minipage}}",
          "\\vspace{8pt}",
        ].join("\n")
      : template === "editorial"
        ? [
            "\\begin{flushleft}",
            `  {\\Huge \\rmfamily ${name}} \\\\[4pt]`,
            `  {\\small ${contactLine}}`,
            "\\end{flushleft}",
            "\\vspace{-4pt}",
            "\\hrule",
            "\\vspace{8pt}",
          ].join("\n")
        : [
            "\\begin{center}",
            `  {\\LARGE \\bfseries ${name}} \\\\[4pt]`,
            `  {\\small ${contactLine}}`,
            "\\end{center}",
            "\\vspace{4pt}",
          ].join("\n");

  const lines: string[] = [
    "\\documentclass[10pt,letterpaper]{article}",
    "\\usepackage[margin=0.5in]{geometry}",
    "\\usepackage[T1]{fontenc}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage{titlesec}",
    "\\usepackage{enumitem}",
    "\\usepackage[hidelinks]{hyperref}",
    "\\pagestyle{empty}",
    "\\raggedbottom",
    "\\raggedright",
    "\\setlength{\\parindent}{0pt}",
    "",
    template === "editorial"
      ? "\\titleformat{\\section}{\\vspace{-4pt}\\rmfamily\\bfseries\\normalsize}{}{0em}{}[\\titlerule\\vspace{4pt}]"
      : "\\titleformat{\\section}{\\vspace{-4pt}\\scshape\\bfseries\\normalsize}{}{0em}{}[\\titlerule\\vspace{4pt}]",
    "\\titlespacing*{\\section}{0pt}{8pt}{4pt}",
    "\\setlist[itemize]{leftmargin=14pt,topsep=2pt,itemsep=2pt,parsep=0pt}",
    "",
    "\\begin{document}",
    "",
    headerBlock,
    "",
  ];

  if (resume.summary?.trim()) {
    lines.push("\\section*{Summary}");
    lines.push(escapeLatex(resume.summary.trim()));
    lines.push("");
  }

  if (resume.education.length > 0) {
    lines.push("\\section*{Education}");
    for (const edu of resume.education) {
      const dateRange = `${escapeLatex(edu.startDate)} -- ${escapeLatex(edu.endDate)}`;
      const rightMeta = edu.location ? `${escapeLatex(edu.location)}` : "";
      const degreeLine = edu.score
        ? `${escapeLatex(edu.degree)} (${escapeLatex(edu.score)})`
        : escapeLatex(edu.degree);

      lines.push(`\\textbf{${escapeLatex(edu.institution)}} \\hfill ${rightMeta ? `${rightMeta}` : dateRange} \\\\`);
      if (rightMeta) {
        lines.push(`\\textit{${degreeLine}} \\hfill \\textit{${dateRange}}`);
      } else {
        lines.push(`\\textit{${degreeLine}}`);
      }
      lines.push("\\vspace{4pt}");
    }
    lines.push("");
  }

  if (resume.experience.length > 0) {
    lines.push("\\section*{Experience}");
    for (const exp of resume.experience) {
      const dateRange = `${escapeLatex(exp.startDate)} -- ${escapeLatex(exp.endDate)}`;
      lines.push(`\\textbf{${escapeLatex(exp.role)}} \\hfill ${dateRange} \\\\`);
      const companyLine = exp.location
        ? `${escapeLatex(exp.company)}, ${escapeLatex(exp.location)}`
        : escapeLatex(exp.company);
      lines.push(`\\textit{${companyLine}}`);
      lines.push("\\begin{itemize}");
      for (const b of exp.bullets) {
        lines.push(`  \\item ${escapeLatex(b)}`);
      }
      lines.push("\\end{itemize}");
      lines.push("\\vspace{3pt}");
    }
    lines.push("");
  }

  if (resume.projects.length > 0) {
    lines.push("\\section*{Projects}");
    for (const proj of resume.projects) {
      const stack = proj.techStack.map(escapeLatex).join(", ");
      const dateStr = proj.date ? escapeLatex(proj.date) : "";
      lines.push(
        `\\textbf{${escapeLatex(proj.name)}} $|$ \\textit{${stack}}${dateStr ? ` \\hfill ${dateStr}` : ""}`
      );
      if (proj.repoUrl || proj.liveUrl) {
        const links = [proj.repoUrl, proj.liveUrl].filter(Boolean).map((u) => escapeLatex(u!)).join(" \\,|\\, ");
        lines.push(`\\\\ {\\small ${links}}`);
      }
      lines.push("\\begin{itemize}");
      for (const b of proj.bullets) {
        lines.push(`  \\item ${escapeLatex(b)}`);
      }
      lines.push("\\end{itemize}");
      lines.push("\\vspace{3pt}");
    }
    lines.push("");
  }

  if (resume.skills.length > 0) {
    lines.push("\\section*{Technical Skills}");
    lines.push("\\begin{itemize}[leftmargin=0pt,label={}]");
    for (const group of resume.skills) {
      lines.push(
        `  \\item \\textbf{${escapeLatex(group.category)}:} ${group.items.map(escapeLatex).join(", ")}`
      );
    }
    lines.push("\\end{itemize}");
    lines.push("");
  }

  if (resume.achievements && resume.achievements.length > 0) {
    lines.push("\\section*{Achievements}");
    lines.push("\\begin{itemize}");
    for (const ach of resume.achievements) {
      lines.push(`  \\item ${escapeLatex(ach)}`);
    }
    lines.push("\\end{itemize}");
    lines.push("");
  }

  lines.push("\\end{document}");
  return lines.join("\n");
}

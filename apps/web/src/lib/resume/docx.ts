import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TabStopType,
  TextRun,
} from "docx";
import type { ResumeData, TemplateId } from "./schema";

// A4 width (11906 twips) minus 0.5in margins on left & right (720 twips each)
const RIGHT_TAB_POS = 10466;
const MARGIN_TWIPS = 720;

function sectionHeading(title: string, fontFamily: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 180, after: 70 },
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: 6,
        color: "141413",
      },
    },
    children: [
      new TextRun({
        text: title.toUpperCase(),
        bold: true,
        size: 20,
        font: fontFamily,
        color: "141413",
      }),
    ],
  });
}

function twoColTabParagraph(
  leftRuns: TextRun[],
  rightText: string,
  fontFamily: string,
  spacingAfter = 30
): Paragraph {
  const children = [...leftRuns];
  if (rightText) {
    children.push(
      new TextRun({
        text: `\t${rightText}`,
        size: 19,
        font: fontFamily,
        color: "52525B",
      })
    );
  }
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: RIGHT_TAB_POS }],
    spacing: { before: 40, after: spacingAfter },
    children,
  });
}

function bulletParagraph(text: string, fontFamily: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { before: 15, after: 25 },
    children: [
      new TextRun({
        text,
        size: 19,
        font: fontFamily,
        color: "18181B",
      }),
    ],
  });
}

/**
 * Generates an Indian-ATS compliant native DOCX (Workday/Naukri/Greenhouse safe):
 * strictly single-column Paragraphs with Heading styles, BorderStyle.SINGLE dividers,
 * and right-aligned TabStops for dates — ZERO layout tables or text boxes.
 */
export async function renderResumeDocxBuffer(
  resume: ResumeData,
  template: TemplateId = "classic"
): Promise<Uint8Array> {
  const headingFont = template === "editorial" ? "Georgia" : "Calibri";
  const bodyFont = "Calibri";

  const contactItems = [
    resume.header.email,
    resume.header.phone,
    resume.header.location,
    resume.header.linkedin,
    resume.header.github,
    resume.header.portfolio,
  ].filter(Boolean);

  const alignment = template === "editorial" ? AlignmentType.LEFT : AlignmentType.CENTER;
  const headerBorder =
    template === "boxed"
      ? {
          top: { style: BorderStyle.SINGLE, size: 8, color: "141413" },
          bottom: { style: BorderStyle.SINGLE, size: 8, color: "141413" },
          left: { style: BorderStyle.SINGLE, size: 8, color: "141413" },
          right: { style: BorderStyle.SINGLE, size: 8, color: "141413" },
        }
      : {
          bottom: { style: BorderStyle.SINGLE, size: 6, color: "D4D4D8" },
        };

  const docParagraphs: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment,
      spacing: { before: 0, after: 40 },
      border: template === "boxed" ? { top: headerBorder.top, left: headerBorder.left, right: headerBorder.right } : undefined,
      children: [
        new TextRun({
          text: resume.header.fullName,
          bold: template !== "editorial",
          size: template === "editorial" ? 36 : 32,
          font: headingFont,
          color: "141413",
        }),
      ],
    }),
    new Paragraph({
      alignment,
      spacing: { before: 0, after: 120 },
      border: template === "boxed"
        ? { bottom: headerBorder.bottom, left: headerBorder.left, right: headerBorder.right }
        : { bottom: headerBorder.bottom },
      children: [
        new TextRun({
          text: contactItems.join("  |  "),
          size: 18,
          font: bodyFont,
          color: "52525B",
        }),
      ],
    }),
  ];

  if (resume.summary?.trim()) {
    docParagraphs.push(sectionHeading("Summary", headingFont));
    docParagraphs.push(
      new Paragraph({
        spacing: { before: 20, after: 40 },
        children: [
          new TextRun({
            text: resume.summary.trim(),
            size: 19,
            font: bodyFont,
            color: "18181B",
          }),
        ],
      })
    );
  }

  if (resume.education.length > 0) {
    docParagraphs.push(sectionHeading("Education", headingFont));
    for (const edu of resume.education) {
      docParagraphs.push(
        twoColTabParagraph(
          [new TextRun({ text: edu.institution, bold: true, size: 20, font: bodyFont, color: "141413" })],
          `${edu.startDate} – ${edu.endDate}`,
          bodyFont,
          20
        )
      );
      docParagraphs.push(
        twoColTabParagraph(
          [
            new TextRun({
              text: edu.score ? `${edu.degree} (${edu.score})` : edu.degree,
              italics: true,
              size: 19,
              font: bodyFont,
              color: "3F3F46",
            }),
          ],
          edu.location || "",
          bodyFont,
          50
        )
      );
    }
  }

  if (resume.experience.length > 0) {
    docParagraphs.push(sectionHeading("Experience", headingFont));
    for (const exp of resume.experience) {
      docParagraphs.push(
        twoColTabParagraph(
          [
            new TextRun({ text: exp.role, bold: true, size: 20, font: bodyFont, color: "141413" }),
            new TextRun({
              text: ` — ${exp.company}${exp.location ? `, ${exp.location}` : ""}`,
              italics: true,
              size: 19,
              font: bodyFont,
              color: "3F3F46",
            }),
          ],
          `${exp.startDate} – ${exp.endDate}`,
          bodyFont,
          25
        )
      );
      for (const b of exp.bullets) {
        docParagraphs.push(bulletParagraph(b, bodyFont));
      }
    }
  }

  if (resume.projects.length > 0) {
    docParagraphs.push(sectionHeading("Projects", headingFont));
    for (const proj of resume.projects) {
      const linkSuffix = [proj.repoUrl, proj.liveUrl].filter(Boolean).join(" | ");
      docParagraphs.push(
        twoColTabParagraph(
          [
            new TextRun({ text: proj.name, bold: true, size: 20, font: bodyFont, color: "141413" }),
            new TextRun({
              text: ` | ${proj.techStack.join(", ")}${linkSuffix ? ` | ${linkSuffix}` : ""}`,
              italics: true,
              size: 18,
              font: bodyFont,
              color: "52525B",
            }),
          ],
          proj.date || "",
          bodyFont,
          25
        )
      );
      for (const b of proj.bullets) {
        docParagraphs.push(bulletParagraph(b, bodyFont));
      }
    }
  }

  if (resume.skills.length > 0) {
    docParagraphs.push(sectionHeading("Technical Skills", headingFont));
    for (const group of resume.skills) {
      docParagraphs.push(
        new Paragraph({
          spacing: { before: 20, after: 25 },
          children: [
            new TextRun({
              text: `${group.category}: `,
              bold: true,
              size: 19,
              font: bodyFont,
              color: "141413",
            }),
            new TextRun({
              text: group.items.join(", "),
              size: 19,
              font: bodyFont,
              color: "18181B",
            }),
          ],
        })
      );
    }
  }

  if (resume.achievements && resume.achievements.length > 0) {
    docParagraphs.push(sectionHeading("Achievements", headingFont));
    for (const ach of resume.achievements) {
      docParagraphs.push(bulletParagraph(ach, bodyFont));
    }
  }

  const doc = new Document({
    creator: "CodeOrbit ATS CV Engine",
    title: `${resume.header.fullName} Resume`,
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: {
              top: MARGIN_TWIPS,
              right: MARGIN_TWIPS,
              bottom: MARGIN_TWIPS,
              left: MARGIN_TWIPS,
            },
          },
        },
        children: docParagraphs,
      },
    ],
  });

  const buf = await Packer.toBuffer(doc);
  return new Uint8Array(buf);
}

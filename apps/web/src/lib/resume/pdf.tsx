import React from "react";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ResumeData, TemplateId } from "./schema";

function createStyles(template: TemplateId) {
  const isEditorial = template === "editorial";
  const isBoxed = template === "boxed";

  const bodyText = { fontSize: 9, lineHeight: 1.34, color: "#18181B" };

  return StyleSheet.create({
    page: {
      paddingTop: 34,
      paddingBottom: 32,
      paddingHorizontal: 36,
      fontFamily: "Helvetica",
      fontSize: 9.5,
      lineHeight: 1.38,
      color: "#141413",
      backgroundColor: "#FFFFFF",
    },
    headerClassic: {
      alignItems: "center",
      marginBottom: 10,
      paddingBottom: 6,
      borderBottomWidth: 0.75,
      borderBottomColor: "#D4D4D8",
    },
    headerEditorial: {
      alignItems: "flex-start",
      marginBottom: 10,
      paddingBottom: 8,
      borderBottomWidth: 1,
      borderBottomColor: "#141413",
    },
    headerBoxed: {
      alignItems: "center",
      marginBottom: 10,
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: "#141413",
    },
    name: {
      fontFamily: isEditorial ? "Times-Roman" : "Helvetica-Bold",
      fontSize: isEditorial ? 21 : 18,
      letterSpacing: -0.3,
      // Keep the Classic email separate from the name in extracted PDF text.
      marginBottom: template === "classic" ? 10 : 4,
      color: "#141413",
    },
    contact: {
      fontSize: 8.5,
      color: "#52525B",
      textAlign: isEditorial ? "left" : "center",
    },
    section: {
      marginTop: isBoxed ? 8 : 7,
    },
    sectionTitle: {
      fontFamily: isEditorial ? "Times-Bold" : "Helvetica-Bold",
      fontSize: 9.5,
      textTransform: "uppercase",
      letterSpacing: 0.6,
      color: "#141413",
      paddingBottom: 2,
      marginBottom: 4,
      borderBottomWidth: 0.75,
      borderBottomColor: "#A1A1AA",
    },
    rowBetween: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "baseline",
      gap: 8,
    },
    itemBlock: {
      marginBottom: 5,
    },
    bold: {
      fontFamily: "Helvetica-Bold",
      fontSize: 9.5,
      color: "#141413",
    },
    italic: {
      fontFamily: "Helvetica-Oblique",
      fontSize: 9,
      color: "#3F3F46",
    },
    dateText: {
      fontSize: 8.5,
      color: "#52525B",
    },
    bulletRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      marginTop: 1.5,
      paddingLeft: 6,
    },
    bulletDot: {
      width: 10,
      fontSize: 9,
      color: "#3F3F46",
    },
    // A summary needs its natural height in a column. Only bullets share a row.
    summaryText: bodyText,
    bulletText: { ...bodyText, flex: 1 },
    skillRow: {
      marginBottom: 2,
      fontSize: 9,
      lineHeight: 1.35,
    },
  });
}

// A4 leaves 523 pt after margins. At 8.5 pt Courier, 96 characters
// occupy 489.6 pt. Keep each URL together and never insert a hyphen.
function ClassicLinks({ links }: { links: (string | undefined)[] }) {
  return links.map((link, index) => link ? (
    <Text key={index} wrap={false} hyphenationCallback={word => [word]}
      style={{ fontFamily: "Courier", fontSize: 8.5, color: "#52525B" }}>
      {link.match(/.{1,96}/gu)?.join("\n")}
    </Text>
  ) : null);
}

// Courier uses 0.6 em per character. Fit up to 120 characters in 510 of
// the available 523 pt so a copied value never gains a line break or hyphen.
function classicFontSize(value: string, maximum: number) {
  return Math.min(maximum, 510 / (0.6 * value.length));
}

function ClassicLine({ value, bold = false }: { value: string; bold?: boolean }) {
  const fontSize = classicFontSize(value, bold ? 9.5 : 8.5);
  return (
    <Text wrap={false} hyphenationCallback={word => [word]}
      style={{ fontFamily: bold ? "Courier-Bold" : "Courier", fontSize, color: bold ? "#141413" : "#52525B" }}>
      {value}
    </Text>
  );
}

// Keep fields whole within ClassicLine's 120-character budget. A lone
// employer like "Demo Projects" can otherwise end the ATS work section.
// Keep the separator on continuations and the date range last.
function ClassicJobHeading({ job }: { job: ResumeData["experience"][number] }) {
  const lines = [job.role];
  for (const field of [job.company, job.location, `${job.startDate} – ${job.endDate}`]) {
    if (!field) continue;
    const last = lines.length - 1;
    const joined = `${lines[last]} | ${field}`;
    if (joined.length <= 120) lines[last] = joined;
    else lines.push(field.length <= 118 ? `| ${field}` : field);
  }
  return lines.map((line, index) => <ClassicLine key={index} value={line} bold={index === 0} />);
}

// Break compact lists at separators without inventing hyphens (GitLab → Git- / Lab).
// A 50-character run fits even wide 9 pt glyphs in a Classic bullet and
// leaves room for a full 45-character skill plus its separator.
function classicWordParts(word: string) {
  const maxRun = 50;
  const parts = [];
  // Only break on slashes in long runs so CI/CD and similar short terms stay whole.
  const items = word.split(/(?<=[,;|·•])/u)
    .flatMap(item => item.length > maxRun ? item.split(/(?<=\/)/u) : [item]);
  for (const item of items) {
    for (let start = 0; start < item.length; start += maxRun) {
      parts.push({ string: item.slice(start, start + maxRun), hyphen: null });
    }
  }
  return parts;
}

function ResumePdfDocument({ resume, template }: { resume: ResumeData; template: TemplateId }) {
  const styles = createStyles(template);
  const wrapBody = template === "classic" ? classicWordParts : undefined;
  // Keep the original heading for short names. Beyond 28 characters,
  // wide 18 pt glyphs can exceed the available width.
  const fullName = resume.header.fullName;
  const nameStyle = template === "classic" && fullName.length > 28
    ? { ...styles.name, fontFamily: "Courier-Bold", fontSize: classicFontSize(fullName, 18), letterSpacing: 0 }
    : styles.name;
  const profileLinks = [resume.header.linkedin, resume.header.github, resume.header.portfolio];
  const contactItems = [
    template === "classic" ? undefined : resume.header.email,
    resume.header.phone,
    resume.header.location,
    ...(template === "classic" ? [] : profileLinks),
  ].filter(Boolean);

  const headerStyle =
    template === "boxed"
      ? styles.headerBoxed
      : template === "editorial"
        ? styles.headerEditorial
        : styles.headerClassic;

  return (
    <Document title={`${resume.header.fullName} — Resume`} author={resume.header.fullName}>
      <Page size="A4" style={styles.page}>
        <View style={headerStyle}>
          <Text style={nameStyle} hyphenationCallback={template === "classic" ? word => [word] : undefined}>
            {fullName}
          </Text>
          {template === "classic" && <ClassicLine value={resume.header.email} />}
          {contactItems.length > 0 && <Text style={styles.contact}>{contactItems.join("  |  ")}</Text>}
          {template === "classic" && <ClassicLinks links={profileLinks} />}
        </View>

        {resume.summary ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Summary</Text>
            <Text style={template === "classic" ? styles.summaryText : styles.bulletText} hyphenationCallback={wrapBody}>
              {resume.summary}
            </Text>
          </View>
        ) : null}

        {resume.education.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Education</Text>
            {resume.education.map((edu, idx) => (
              <View key={idx} style={styles.itemBlock}>
                <View style={styles.rowBetween}>
                  <Text style={styles.bold}>{edu.institution}</Text>
                  <Text style={styles.dateText}>
                    {edu.startDate} – {edu.endDate}
                  </Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.italic}>
                    {edu.degree}
                    {edu.score ? ` (${edu.score})` : ""}
                  </Text>
                  {edu.location ? <Text style={styles.dateText}>{edu.location}</Text> : null}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {resume.experience.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Experience</Text>
            {resume.experience.map((exp, idx) => (
              <View key={idx} style={styles.itemBlock}>
                {template === "classic" ? (
                  // ATS closes a job at its date range. Keep all identifying fields
                  // together before the dates, even near a page break.
                  <View wrap={false}>
                    {exp.role.length > 48 || exp.company.length > 48 || (exp.location?.length ?? 0) > 48 ? (
                      <ClassicJobHeading job={exp} />
                    ) : (
                      <Text hyphenationCallback={word => [word]}>
                        <Text style={styles.bold}>{exp.role}</Text>
                        {" | "}{exp.company}{exp.location ? `, ${exp.location}` : ""}
                        <Text style={styles.dateText}> | {exp.startDate} – {exp.endDate}</Text>
                      </Text>
                    )}
                  </View>
                ) : (
                  <>
                    <View style={styles.rowBetween}>
                      <Text style={styles.bold}>{exp.role}</Text>
                      <Text style={styles.dateText}>
                        {exp.startDate} – {exp.endDate}
                      </Text>
                    </View>
                    <View style={styles.rowBetween}>
                      <Text style={styles.italic}>
                        {exp.company}
                        {exp.location ? `, ${exp.location}` : ""}
                      </Text>
                    </View>
                  </>
                )}
                {exp.bullets.map((bullet, bIdx) => (
                  <View key={bIdx} style={styles.bulletRow}>
                    <Text style={styles.bulletDot}>-</Text>
                    <Text style={styles.bulletText} hyphenationCallback={wrapBody}>{bullet}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        {resume.projects.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Projects</Text>
            {resume.projects.map((proj, idx) => (
              <View key={idx} style={styles.itemBlock}>
                {template === "classic" && proj.name.length > 48 ? (
                  <>
                    <ClassicLine value={proj.name} bold />
                    <View style={styles.rowBetween}>
                      <Text style={styles.italic} hyphenationCallback={wrapBody}>{proj.techStack.join(", ")}</Text>
                      {proj.date ? <Text style={styles.dateText}>{proj.date}</Text> : null}
                    </View>
                  </>
                ) : (
                  <View style={styles.rowBetween}>
                    <Text style={styles.bold}>
                      {proj.name} | <Text style={styles.italic}>{proj.techStack.join(", ")}</Text>
                    </Text>
                    {proj.date ? <Text style={styles.dateText}>{proj.date}</Text> : null}
                  </View>
                )}
                {template === "classic" ? (
                  <ClassicLinks links={[proj.repoUrl, proj.liveUrl]} />
                ) : proj.repoUrl || proj.liveUrl ? (
                  <Text style={styles.dateText}>
                    {[proj.repoUrl, proj.liveUrl].filter(Boolean).join(" | ")}
                  </Text>
                ) : null}
                {proj.bullets.map((bullet, bIdx) => (
                  <View key={bIdx} style={styles.bulletRow}>
                    <Text style={styles.bulletDot}>-</Text>
                    <Text style={styles.bulletText} hyphenationCallback={wrapBody}>{bullet}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        {resume.skills.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Technical Skills</Text>
            {resume.skills.map((group, idx) => (
              <Text key={idx} style={styles.skillRow} hyphenationCallback={wrapBody}>
                <Text style={styles.bold}>{group.category}: </Text>
                {group.items.join(", ")}
              </Text>
            ))}
          </View>
        ) : null}

        {resume.achievements && resume.achievements.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Achievements</Text>
            {resume.achievements.map((ach, idx) => (
              <View key={idx} style={styles.bulletRow}>
                <Text style={styles.bulletDot}>-</Text>
                <Text style={styles.bulletText} hyphenationCallback={wrapBody}>{ach}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

/**
 * Renders a 100% text-selectable, single-column ATS-safe PDF using @react-pdf/renderer.
 */
export async function renderResumePdfBuffer(resume: ResumeData, template: TemplateId = "classic"): Promise<Uint8Array> {
  const buf = await renderToBuffer(<ResumePdfDocument resume={resume} template={template} />);
  return new Uint8Array(buf);
}

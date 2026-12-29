"use client";

import Link from "next/link";
import { z } from "zod";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { usePlatformAuth } from "@/lib/auth-context";
import { ResumeDataSchema, type ResumeData } from "@/lib/resume/schema";
import { ResumePreviewSheet } from "@/components/v2/ResumePreviewSheet";

type Fields = Record<string, string>;
type Group = "education" | "projects" | "experience";
const groups: Group[] = ["education", "projects", "experience"];
const sections = {
  education: { title: "Education", add: "Add education", limit: 5 },
  projects: { title: "Projects", add: "Add project", limit: 6 },
  experience: { title: "Work experience", add: "Add experience", limit: 6 },
};
const list = (text = "", separator = ",") => text.split(separator).map(s => s.trim()).filter(Boolean);

// Match Classic's stricter contact rules before sending the draft.
const classicEmail = z.email();
const CLASSIC_EMAIL_MAX_LENGTH = 120;
const CLASSIC_PHONE_MAX_LENGTH = 40;
const CLASSIC_LINK_MAX_LENGTH = 200;
const PDF_DOWNLOAD_TIMEOUT_MS = 30_000;

function validClassicLink(value: string) {
  if (!value) return true;
  if (!/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function classicFieldError(type: string, value: string, limit?: number): string {
  const trimmed = value.trim();
  if (limit !== undefined && trimmed.length > limit) {
    return `Use ${limit} characters or fewer.`;
  }
  if (type === "email") {
    if (trimmed.length > CLASSIC_EMAIL_MAX_LENGTH) {
      return `Use an email address of ${CLASSIC_EMAIL_MAX_LENGTH} characters or fewer.`;
    }
    if (!classicEmail.safeParse(trimmed).success) {
      return "Enter a complete email address, such as name@example.com.";
    }
  }
  if (type === "tel" && trimmed.length > CLASSIC_PHONE_MAX_LENGTH) {
    return `Use a phone number of ${CLASSIC_PHONE_MAX_LENGTH} characters or fewer.`;
  }
  if (type === "url") {
    if (trimmed.length > CLASSIC_LINK_MAX_LENGTH) {
      return `Use a URL of ${CLASSIC_LINK_MAX_LENGTH} characters or fewer.`;
    }
    if (!validClassicLink(trimmed)) {
      return "Use a full HTTP or HTTPS link without spaces or sign-in details, or leave this field blank.";
    }
  }
  return "";
}

function revealLink(input: HTMLInputElement) {
  const panel = input.closest("details");
  if (panel) panel.open = true;
}

export function ClassicBuilder() {
  const { user } = usePlatformAuth();
  const uid = user?.uid ?? null;
  const [session, setSession] = useState({ uid, revision: 0 });
  // Keep the guest draft when signing in, but never pass a signed-in draft to another viewer.
  if (session.uid !== uid) {
    setSession({ uid, revision: session.revision + (session.uid === null ? 0 : 1) });
  }
  return <Editor key={session.revision} clear={() => setSession({ uid, revision: session.revision + 1 })} />;
}

function Editor({ clear }: { clear: () => void }) {
  const [details, setDetails] = useState<Fields>({});
  const [rows, setRows] = useState<Record<Group, Fields[]>>({ education: [], projects: [], experience: [] });
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  // Cancel before a late response can download the previous viewer's draft.
  useLayoutEffect(() => () => pending.current?.abort(), []);

  const skills = list(details.skills);
  const resume: ResumeData = {
    header: {
      fullName: details.fullName ?? "", email: details.email ?? "",
      phone: details.phone, location: details.location, portfolio: details.portfolio,
      github: details.github, linkedin: details.linkedin,
    },
    summary: details.summary,
    skills: skills.length ? [{ category: "Skills", items: skills }] : [],
    education: rows.education.map(row => ({
      institution: row.institution ?? "", degree: row.degree ?? "", score: row.score,
      startDate: row.startDate ?? "", endDate: row.endDate ?? "",
    })),
    projects: rows.projects.map(row => ({
      name: row.name ?? "", techStack: list(row.stack), repoUrl: row.repoUrl,
      bullets: list(row.bullets, "\n"),
    })),
    experience: rows.experience.map(row => ({
      role: row.role ?? "", company: row.company ?? "",
      startDate: row.startDate ?? "", endDate: row.endDate ?? "", bullets: list(row.bullets, "\n"),
    })),
  };

  function changeRows(group: Group, next: Fields[]) {
    if (next.length < rows[group].length && invalidField.startsWith(`classic-${group}-`)) {
      setInvalidField("");
    }
    setRows(previous => ({ ...previous, [group]: next }));
    setError("");
  }

  function field(name: string, label: string, limit: number | undefined, required = false,
    type: "text" | "email" | "url" | "tel" | "textarea" = "text", group?: Group, index = 0) {
    const row = group ? rows[group][index] : details;
    const fieldId = `classic-${group ?? "details"}-${name}-${index}`;
    const fieldError = fieldId === invalidField ? classicFieldError(type, row[name] ?? "", limit) : "";
    const props = {
      // Preserve pasted text. ResumeData validates the trimmed value on export.
      id: fieldId, value: row[name] ?? "", required, className: "v2-field mt-1.5",
      "data-classic-limit": limit,
      "aria-invalid": fieldError ? true : undefined,
      "aria-describedby": fieldError ? "classic-field-error" : undefined,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const next = { ...row, [name]: e.target.value };
        if (fieldId === invalidField) setInvalidField("");
        if (group) changeRows(group, rows[group].map((item, i) => i === index ? next : item));
        else setDetails(next);
        setError("");
      },
    };
    return (
      <label className="block min-w-0 text-sm font-medium">
        {label}{required && <span aria-hidden="true"> *</span>}
        {type === "textarea" ? <textarea {...props} rows={4} /> : (
          <input {...props} type={type}
            onInvalid={type === "url" ? e => revealLink(e.currentTarget) : undefined} />
        )}
        {fieldError && (
          <span id="classic-field-error" role="alert" className="block text-sm text-red-800">{fieldError}</span>
        )}
      </label>
    );
  }

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setError("");
    for (const input of event.currentTarget.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      '[data-classic-limit], input[type="email"], input[type="tel"], input[type="url"]',
    )) {
      const limit = input.dataset.classicLimit;
      if (!classicFieldError(input.type, input.value, limit === undefined ? undefined : Number(limit))) continue;
      if (input instanceof HTMLInputElement) revealLink(input);
      setInvalidField(input.id);
      input.focus();
      return;
    }
    const parsed = ResumeDataSchema.safeParse(resume);
    if (!parsed.success) {
      const section = parsed.error.issues[0]?.path[0];
      if (section === "skills") setError("Enter 1–12 skills, up to 45 characters each.");
      else if (section === "projects" || section === "experience") {
        setError("Check the " + section + " fields. Use 1–6 highlights of up to 320 characters per line." +
          (section === "projects" ? " Enter 1–10 technologies of up to 40 characters each." : ""));
      } else setError("Check your personal details and education. Required fields cannot contain only spaces.");
      return;
    }
    const body = JSON.stringify({ resume: parsed.data, template: "classic" });
    if (new TextEncoder().encode(body).length > 65536) {
      setError("This draft is larger than 64 KiB. Shorten it before downloading.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    const timeout = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      controller.abort();
      setError("PDF download timed out. Your draft is still here. Please try again.");
    }, PDF_DOWNLOAD_TIMEOUT_MS);
    try {
      const response = await fetch("/api/resume/classic", {
        method: "POST", body, headers: { "Content-Type": "application/json" },
        credentials: "omit", redirect: "error", cache: "no-store", signal: controller.signal,
      });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("application/pdf")) {
        const result = await response.json().catch(() => null);
        if (!controller.signal.aborted) setError(typeof result?.message === "string" ?
          result.message : "PDF unavailable. Your draft is still here. Please try again.");
        return;
      }
      const file = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "resume-classic.pdf";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      if (!controller.signal.aborted) setError("Download failed. Your draft is still here. Please try again.");
    } finally {
      window.clearTimeout(timeout);
      pending.current = null;
      setBusy(false);
    }
  }

  return (
    <main className="v2-page">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="v2-eyebrow">Classic · Free PDF</p>
          <h1>Resume builder</h1>
          <p className="mt-3 text-sm text-[#5C5A55]">No sign-in needed. Your draft is sent only when you download. Reloading clears your edits.</p>
        </div>
        <Link className="v2-button secondary" href="/roast" target="_blank" rel="noopener noreferrer">
          Check an existing CV ↗<span className="sr-only"> (opens in a new tab)</span>
        </Link>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <form autoComplete="off" onSubmit={download} className="min-w-0">
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <section className="v2-panel space-y-4">
              <h2>Personal details</h2>
              <p className="text-xs">Fields marked * are required. Classic PDF supports Latin text only.</p>
              {field("fullName", "Full name", 100, true)}
              {field("email", "Email", undefined, true, "email")}
              <div className="grid gap-3 sm:grid-cols-2">
                {field("phone", "Phone", undefined, false, "tel")}
                {field("location", "Location", 80)}
              </div>
              <details className="space-y-3">
                <summary className="cursor-pointer text-sm font-medium text-[#144A38]">Profile links</summary>
                {field("linkedin", "LinkedIn URL", undefined, false, "url")}
                {field("github", "GitHub URL", undefined, false, "url")}
                {field("portfolio", "Portfolio URL", undefined, false, "url")}
              </details>
              {field("summary", "Summary", 340, false, "textarea")}
              {/* Validate the parsed skill items on download so separators never cut off a valid paste. */}
              {field("skills", "Skills, separated by commas", undefined, true)}
            </section>
            {groups.map(group => {
              const section = sections[group];
              return (
                <section key={group} className="v2-panel">
                  <h2>{section.title}</h2>
                  {group === "experience" && <p className="mb-3 text-sm">Optional. Skip this if you have no work history.</p>}
                  {rows[group].map((_, index) => {
                    const item = (key: string, label: string, limit: number | undefined, required = true,
                      type: "text" | "url" | "textarea" = "text") => field(key, label, limit, required, type, group, index);
                    return (
                      <fieldset className="mb-5 min-w-0 space-y-3 border-t pt-3" key={index}>
                        <legend className="pr-2 text-sm">{section.title} {index + 1}</legend>
                        {group === "education" && <>
                          {item("institution", "School or university", 140)}
                          {item("degree", "Degree", 140)}
                          {item("score", "Grade", 40, false)}
                        </>}
                        {group === "projects" && <>
                          {item("name", "Project name", 120)}
                          {item("stack", "Technologies, separated by commas", undefined)}
                          {item("repoUrl", "Project URL", undefined, false, "url")}
                        </>}
                        {group === "experience" && <>
                          {item("role", "Role", 120)}
                          {item("company", "Company", 120)}
                        </>}
                        {group !== "projects" && <div className="grid grid-cols-2 gap-3">
                          {item("startDate", "Start date", 32)}
                          {item("endDate", "End date", 32)}
                        </div>}
                        {group !== "education" && item("bullets", "Highlights, one per line", undefined, true, "textarea")}
                        <button type="button" className="text-sm text-red-800 underline"
                          onClick={() => changeRows(group, rows[group].filter((_, i) => i !== index))}>
                          Remove {section.title.toLowerCase()} {index + 1}
                        </button>
                      </fieldset>
                    );
                  })}
                  {rows[group].length < section.limit &&
                    <button type="button" className="v2-button secondary" onClick={() => changeRows(group, [...rows[group], {}])}>
                      {section.add}
                    </button>}
                </section>
              );
            })}
          </fieldset>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="v2-button" type="submit" disabled={busy}>
              {busy ? "Preparing PDF…" : "Download free Classic PDF"}
            </button>
            <button className="v2-button ghost" type="button" onClick={() => {
              if (!window.confirm("Clear this draft? Your edits will be lost.")) return;
              pending.current?.abort();
              clear();
            }}>Clear draft</button>
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
        </form>
        <aside aria-label="Resume preview" className="min-w-0 [overflow-wrap:anywhere] lg:sticky lg:top-24">
          {Object.values(details).some(Boolean) || groups.some(group => rows[group].length) ?
            <ResumePreviewSheet resume={resume} template="classic" /> :
            <div className="v2-panel grid min-h-64 place-content-center text-center lg:aspect-[210/297]">
              <p className="v2-eyebrow">Live preview</p>
              <h2>Your first page</h2>
              <p className="max-w-xs text-sm">Start with your name and skills. Your resume will appear here as you type.</p>
            </div>}
        </aside>
      </div>
    </main>
  );
}

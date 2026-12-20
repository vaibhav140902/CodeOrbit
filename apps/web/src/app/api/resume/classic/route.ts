import { z } from "zod";
import { renderResumePdfBuffer } from "@/lib/resume/pdf";
import {
  ResumeDataSchema,
  ResumeEducationSchema,
  ResumeExperienceSchema,
  ResumeHeaderSchema,
  ResumeProjectSchema,
  ResumeSkillCategorySchema,
} from "@/lib/resume/schema";

export const runtime = "nodejs";

const MAX_BYTES = 64 * 1024;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

const link = z.string().trim().max(200).refine(value => {
  if (!value) return true;
  if (!/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}).optional();

// Do not accept the paid route's template selector or extra fields at any level.
const classic = z.strictObject({
  template: z.literal("classic"),
  resume: z.strictObject({
    ...ResumeDataSchema.shape,
    header: z.strictObject({
      ...ResumeHeaderSchema.shape,
      email: z.email().max(120),
      github: link, linkedin: link, portfolio: link,
    }),
    projects: z.array(z.strictObject({
      ...ResumeProjectSchema.shape, repoUrl: link, liveUrl: link,
    })).max(6).default([]),
    education: z.array(ResumeEducationSchema.strict()).max(5).default([]),
    experience: z.array(ResumeExperienceSchema.strict()).max(6).default([]),
    skills: z.array(ResumeSkillCategorySchema.strict()).min(1).max(6),
  }),
});

function error(status: number, message: string) {
  return Response.json({ message }, { status, headers });
}

// Count actual bytes even when Content-Length is absent or inaccurate.
async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(MAX_BYTES);
  let offset = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > MAX_BYTES - offset) {
        void reader.cancel().catch(() => {});
        return undefined;
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset));
    return JSON.parse(text) as unknown;
  } finally {
    reader.releaseLock();
  }
}

// Classic uses built-in Helvetica. Reject unsupported glyphs instead of corrupting names.
function printable(value: unknown): boolean {
  if (typeof value === "string") {
    return /^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ\r\n]*$/u.test(value);
  }
  return !value || typeof value !== "object" || Object.values(value).every(printable);
}

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return error(415, "Send the resume as JSON.");
  }
  if (Number(request.headers.get("content-length")) > MAX_BYTES) {
    return error(413, "Resume exceeds the 64 KiB limit.");
  }

  const body = await readBody(request).catch(() => null);
  if (body === undefined) return error(413, "Resume exceeds the 64 KiB limit.");
  const parsed = classic.safeParse(body);
  if (!parsed.success) {
    return error(400, "Check the Classic template, resume fields, email and full HTTP or HTTPS links.");
  }
  if (!printable(parsed.data.resume)) {
    return error(422, "Classic PDF supports Latin text only. Check for unsupported characters or symbols.");
  }

  try {
    const pdf = await renderResumePdfBuffer(parsed.data.resume, "classic");
    return new Response(new Uint8Array(pdf), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="resume-classic.pdf"',
      },
    });
  } catch {
    return error(500, "Could not generate the Classic PDF. Please retry.");
  }
}

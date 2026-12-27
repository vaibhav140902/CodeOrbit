import { z } from "zod";

export const TargetRoleSchema = z.enum(["backend", "frontend", "fullstack", "data-ai", "sde"]);
export type TargetRole = z.infer<typeof TargetRoleSchema>;

export const TemplateIdSchema = z.enum(["classic", "editorial", "boxed"]);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

export const ResumeHeaderSchema = z.object({
  fullName: z.string().trim().min(1).max(100),
  email: z.string().trim().min(3).max(120),
  phone: z.string().trim().max(40).optional(),
  location: z.string().trim().max(80).optional(),
  linkedin: z.string().trim().max(200).optional(),
  github: z.string().trim().max(200).optional(),
  portfolio: z.string().trim().max(200).optional(),
});

export const ResumeEducationSchema = z.object({
  institution: z.string().trim().min(1).max(140),
  degree: z.string().trim().min(1).max(140),
  location: z.string().trim().max(80).optional(),
  startDate: z.string().trim().min(1).max(32),
  endDate: z.string().trim().min(1).max(32),
  score: z.string().trim().max(40).optional(),
});

export const ResumeExperienceSchema = z.object({
  role: z.string().trim().min(1).max(120),
  company: z.string().trim().min(1).max(120),
  location: z.string().trim().max(80).optional(),
  startDate: z.string().trim().min(1).max(32),
  endDate: z.string().trim().min(1).max(32),
  bullets: z.array(z.string().trim().min(1).max(320)).min(1).max(6),
});

export const ResumeProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  techStack: z.array(z.string().trim().min(1).max(40)).min(1).max(10),
  liveUrl: z.string().trim().max(200).optional(),
  repoUrl: z.string().trim().max(200).optional(),
  date: z.string().trim().max(32).optional(),
  bullets: z.array(z.string().trim().min(1).max(320)).min(1).max(6),
});

export const ResumeSkillCategorySchema = z.object({
  category: z.string().trim().min(1).max(50),
  items: z.array(z.string().trim().min(1).max(45)).min(1).max(12),
});

export const ResumeDataSchema = z.object({
  header: ResumeHeaderSchema,
  summary: z.string().trim().max(340).optional(),
  education: z.array(ResumeEducationSchema).max(5).default([]),
  experience: z.array(ResumeExperienceSchema).max(6).default([]),
  projects: z.array(ResumeProjectSchema).max(6).default([]),
  skills: z.array(ResumeSkillCategorySchema).min(1).max(6),
  achievements: z.array(z.string().trim().min(1).max(240)).max(8).optional(),
});

export type ResumeData = z.infer<typeof ResumeDataSchema>;

// Match the model input budgets; reject oversize inputs instead of silently omitting evidence.
export const MAX_TAILOR_RESUME_CHARS = 14_000;
export const MAX_TAILOR_JD_CHARS = 8_000;

export const TailorRequestSchema = z.object({
  resumeText: z
    .string()
    .trim()
    .min(80, "Paste or upload at least 80 characters of resume text.")
    .max(MAX_TAILOR_RESUME_CHARS, "Resume text exceeds 14,000 characters. Shorten it before requesting feedback."),
  jobDescription: z
    .string()
    .trim()
    .min(40, "Paste at least 40 characters of the target job description.")
    .max(MAX_TAILOR_JD_CHARS, "Job description exceeds 8,000 characters. Shorten it before requesting feedback."),
  targetRole: TargetRoleSchema.optional().default("sde"),
});

export type TailorRequest = z.infer<typeof TailorRequestSchema>;

export const TailorResponseSchema = z.object({
  atsScoreBefore: z.number().int().min(0).max(100),
  atsScoreAfter: z.number().int().min(0).max(100),
  matchedKeywords: z.array(z.string().trim().min(1).max(50)).max(24),
  missingKeywords: z.array(z.string().trim().min(1).max(50)).max(24),
  topFixes: z.array(z.string().trim().min(1).max(240)).min(1).max(6),
  resume: ResumeDataSchema,
});

export type TailorResponse = z.infer<typeof TailorResponseSchema>;

export const ResumeExportRequestSchema = z.object({
  resume: ResumeDataSchema,
  template: TemplateIdSchema.default("classic"),
});

export const TEMPLATE_OPTIONS: ReadonlyArray<{
  id: TemplateId;
  label: string;
  description: string;
}> = [
  {
    id: "classic",
    label: "Classic Minimal",
    description: "Centered name, tight contact bar, single-column academic clarity.",
  },
  {
    id: "editorial",
    label: "Editorial Hairline",
    description: "Left-aligned serif heading, 1px hairline rules, generous scan breathing room.",
  },
  {
    id: "boxed",
    label: "Boxed Header",
    description: "Structured 1px framed contact block built for clean ATS header parsing.",
  },
];

export const ROLE_OPTIONS: ReadonlyArray<{ id: TargetRole; label: string }> = [
  { id: "backend", label: "Backend" },
  { id: "frontend", label: "Frontend" },
  { id: "fullstack", label: "Full-Stack" },
  { id: "data-ai", label: "Data / AI" },
  { id: "sde", label: "SDE" },
];

export const SAMPLE_PREVIEW_RESUME: ResumeData = {
  header: {
    fullName: "Candidate Name",
    email: "candidate@example.edu",
    location: "Bengaluru, IN",
    github: "github.com/handle",
    linkedin: "linkedin.com/in/handle",
  },
  summary:
    "Final-year Computer Science undergraduate focused on backend reliability, integer-safe financial workflows, and automated test coverage.",
  education: [
    {
      institution: "Sample Institute of Technology",
      degree: "B.Tech in Computer Science & Engineering",
      location: "Bengaluru, IN",
      startDate: "Aug 2022",
      endDate: "May 2026",
      score: "CGPA 8.4 / 10",
    },
  ],
  experience: [
    {
      role: "Backend Engineering Intern",
      company: "Payments Infrastructure Team",
      location: "Remote",
      startDate: "May 2025",
      endDate: "Jul 2025",
      bullets: [
        "Implemented idempotency-key request deduplication on REST transfer endpoints to prevent duplicate ledger debits under retries.",
        "Added integration tests covering concurrency boundary cases and webhook HMAC signature checks across TypeScript API routes.",
      ],
    },
  ],
  projects: [
    {
      name: "Deterministic Ledger Engine",
      techStack: ["TypeScript", "PostgreSQL", "Node.js"],
      repoUrl: "github.com/handle/ledger-engine",
      date: "Feb 2026",
      bullets: [
        "Designed an append-only double-entry balance service storing integer minor units instead of floating-point amounts.",
        "Added automated rollback invariants and sliding-window quota middleware verified with deterministic clock injection.",
      ],
    },
  ],
  skills: [
    { category: "Languages", items: ["TypeScript", "Python", "SQL", "JavaScript"] },
    { category: "Backend & Data", items: ["Node.js", "PostgreSQL", "REST APIs", "Redis"] },
    { category: "Frontend & Tooling", items: ["Next.js", "React", "Git", "Docker"] },
  ],
  achievements: [
    "Solved core algorithmic and concurrency patterns using verified server-side test harnesses.",
  ],
};

import { z } from "zod";

export const roastSchema = z.object({
  verdict: z.string().min(10).max(400),
  score: z.number().int().min(0).max(100),
  roleTag: z.string().min(2).max(80),
  weakBullets: z.array(z.string().min(5).max(400)).max(3),
  rewrites: z
    .array(
      z.object({
        original: z.string().min(5).max(400),
        rewrite: z.string().min(5).max(500),
      })
    )
    .max(2),
  fixes: z.array(z.string().min(4).max(300)).min(1).max(6),
  jdMatch: z
    .object({
      matchedSignals: z.array(z.string()).max(8),
      missingSignals: z.array(z.string()).max(8),
      tailoredTip: z.string().max(400),
    })
    .optional(),
});

export type RoastResult = z.infer<typeof roastSchema>;

export const kitSchema = z.object({
  bloatAudit: z.array(z.string().min(4).max(300)).min(1).max(8),
  compensationCalibration: z.object({
    bandInr: z.string().min(3).max(80),
    rationale: z.string().min(10).max(350),
    benchmarkNote: z.string().min(10).max(240),
  }),
  screeningQuestions: z.array(z.string().min(10).max(400)).length(3),
  codingTask: z.string().min(60).max(3000),
  defenseQuestions: z.array(z.string().min(10).max(400)).length(3),
  scorecard: z
    .array(
      z.object({
        criterion: z.string().min(2).max(100),
        anchors: z.array(z.string().min(4).max(240)).length(5),
      })
    )
    .min(3)
    .max(6),
  githubChecklist: z.array(z.string().min(6).max(260)).min(3).max(8),
});

export type HiringKit = z.infer<typeof kitSchema>;

export const accountSchema = z.object({
  adult: z.literal(true),
  peer: z.boolean(),
  recruiter: z.boolean(),
  handle: z.string().regex(/^[a-z0-9-]{3,30}$/),
  targetRole: z.string().min(2).max(80).optional(),
  headline: z.string().max(180).optional(),
  skills: z.array(z.string().min(1).max(40)).max(16).optional(),
});

export const projectAuditInputSchema = z.object({
  repo: z
    .string()
    .trim()
    .regex(/^(?:https:\/\/github\.com\/)?([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+?)(?:\.git|\/)?$/),
  demoUrl: z.string().trim().url().max(300).optional().or(z.literal("")),
});

export const projectDefenseSubmitSchema = z.object({
  projectId: z.string().uuid(),
  answers: z
    .array(z.string().trim().min(20).max(2000))
    .length(3),
});

export const scenarioActionSchema = z.object({
  scenarioId: z.enum(["free-situational", "ledger", "ttl-store", "dispatch"]),
  level: z.number().int().min(1).max(4),
  code: z.string().min(10).max(25000),
});

export const scenarioHintSchema = z.object({
  scenarioId: z.enum(["free-situational", "ledger", "ttl-store", "dispatch"]),
  level: z.number().int().min(1).max(4),
  code: z.string().max(25000),
});

export const searchCandidatesSchema = z.object({
  query: z.string().trim().min(2).max(500),
  jobId: z.string().uuid().optional(),
  minReadiness: z.number().int().min(0).max(100).optional(),
  skill: z.string().trim().max(40).optional(),
});

export const introRequestSchema = z.object({
  candidateHandle: z.string().regex(/^[a-z0-9-]{3,30}$/),
  jobId: z.string().uuid().optional(),
  roleTitle: z.string().trim().min(2).max(100),
  note: z.string().trim().max(500).optional(),
});

export const introDecisionSchema = z.object({
  introId: z.string().uuid(),
  decision: z.enum(["accept", "decline"]),
});

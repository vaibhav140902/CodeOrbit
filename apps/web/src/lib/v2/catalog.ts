export type PlanAudience = "student" | "recruiter";

export interface V2Plan {
  id:
    | "roast-pro"
    | "ats-pro"
    | "placement-pro"
    | "sprint-30"
    | "season-120"
    | "recruiter-starter-15"
    | "recruiter-growth-60";
  name: string;
  price: number;
  amountPaise: number;
  days: number;
  units: number;
  audience: PlanAudience;
  description: string;
  highlights: string[];
  recommended?: boolean;
}

export const plans: readonly V2Plan[] = [
  {
    id: "roast-pro",
    name: "Deep JD rewrite",
    price: 99,
    amountPaise: 9900,
    days: 30,
    units: 10,
    audience: "student",
    description:
      "Unlimited deep JD-matched roasts and Hinglish feedback for 30 days. One-time UPI pass.",
    highlights: [
      "Up to 10 deep JD-matched roasts in 30 days",
      "English or Hinglish bullet-by-bullet critiques",
      "Clean PII-redacted shareable roast card",
      "One-time payment — zero autopay mandates",
    ],
  },
  {
    id: "sprint-30",
    name: "Sprint Pass",
    price: 299,
    amountPaise: 29900,
    days: 30,
    units: 1,
    audience: "student",
    recommended: true,
    description:
      "Original 2025–2026 scenario drills, Socratic hints, and unlimited JD roasts for 30 days.",
    highlights: [
      "All 2025–2026 progressive multi-file scenario drills",
      "Cached Socratic hints when stuck on edge cases",
      "Includes Deep JD resume matching & Hinglish mode",
      "Does not boost Readiness ceiling over free equivalent",
    ],
  },
  {
    id: "season-120",
    name: "Season Pass",
    price: 799,
    amountPaise: 79900,
    days: 120,
    units: 1,
    audience: "student",
    description:
      "Full 4-month placement season access across scenario engineering drills and deep JD roasts.",
    highlights: [
      "120 days of scenario engineering simulations",
      "Full campus drive semester coverage",
      "Unlimited JD matching & critique revisions",
      "One-time UPI payment — auto-expires after 120 days",
    ],
  },
  {
    id: "recruiter-starter-15",
    name: "Starter Shortlist",
    price: 2999,
    amountPaise: 299900,
    days: 60,
    units: 15,
    audience: "recruiter",
    description:
      "15 candidate-accepted double-opt-in introductions. Credits refund automatically on decline or 7-day expiry.",
    highlights: [
      "15 double-opt-in verified candidate introductions",
      "7-day auto-release & instant decline credit refund",
      "Verified GitHub ownership digests + coding proof",
      "Valid for 60 days — one-time invoice, zero lock-in",
    ],
  },
  {
    id: "recruiter-growth-60",
    name: "Growth Hiring",
    price: 7999,
    amountPaise: 799900,
    days: 30,
    units: 60,
    audience: "recruiter",
    recommended: true,
    description:
      "60 candidate-accepted introductions for active fresher drives, plus 48-hour concierge backup.",
    highlights: [
      "60 double-opt-in verified candidate introductions",
      "Hybrid semantic + keyword candidate matching",
      "48-hour sourcing concierge on thin role matches",
      "Valid for 30 days — consumes credit only on accept",
    ],
  },
] as const;

export const atsAddonPlans: readonly V2Plan[] = [
  {
    id: "ats-pro",
    name: "ATS Pro Pack",
    price: 99,
    amountPaise: 9900,
    days: 30,
    units: 10,
    audience: "student",
    description:
      "Up to 10 JD-tailored ATS resume runs plus selectable vector PDF and native Workday/Naukri DOCX exports for 30 days.",
    highlights: [
      "10 JD-tailored AI ATS audits and rewrites",
      "Text-layer vector PDF export across 3 templates",
      "Zero-table DOCX export built for Indian ATS parsers",
      "One-time UPI pass — auto-expires after 30 days",
    ],
  },
  {
    id: "placement-pro",
    name: "Placement Pro Pass",
    price: 349,
    amountPaise: 34900,
    days: 60,
    units: 10,
    audience: "student",
    recommended: true,
    description:
      "Complete 60-day placement toolkit: unlimited ATS PDF/DOCX exports, 2025–2026 scenario drills, and Socratic hints.",
    highlights: [
      "Unlimited ATS tailored PDF, DOCX, and LaTeX exports",
      "All 2025–2026 progressive multi-file scenario drills",
      "Cached Socratic hints without spoiling full answers",
      "One-time UPI pass — auto-expires after 60 days",
    ],
  },
] as const;

export function findV2Plan(planId: string): V2Plan | undefined {
  return [...plans, ...atsAddonPlans].find((p) => p.id === planId);
}

export const V2_NON_AFFILIATION_NOTICE =
  "Original 2025–2026 engineering simulation created by CodeOrbit — not affiliated with or endorsed by any third-party company.";

export interface ScenarioSpec {
  id: "free-situational" | "ledger" | "ttl-store" | "dispatch";
  title: string;
  sector: string;
  kind: string;
  tier: "free" | "paid";
  summary: string;
  levels: string[];
  files: Array<{
    name: string;
    role: "editable" | "readonly";
    initialCode: string;
  }>;
  starterCode: string;
}

export const scenarios: readonly ScenarioSpec[] = [
  {
    id: "free-situational",
    title: "The Burst Traffic Guardrail",
    sector: "Reliability (Free Equivalent)",
    kind: "Scored situational drill",
    tier: "free",
    summary:
      "Build a sliding-window retry and quota guard with an injected clock so burst traffic settles cleanly without dropping valid retries. Earns the same max 15-pt situational score as paid tracks.",
    levels: [
      "Allow requests within window capacity",
      "Evict stale timestamps beyond the window",
      "Deduplicate idempotent retry keys within TTL",
      "Reject bursts while tracking retryAfterMs accurately",
    ],
    starterCode: `// Edit guard.ts — implement createRateGuard({ limit, windowMs })
export interface GuardDecision {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export function createRateGuard(config: { limit: number; windowMs: number }) {
  const hits = new Map();
  const seenKeys = new Map();

  return {
    check(clientId: string, nowMs: number, idempotencyKey?: string): GuardDecision {
      const cutoff = nowMs - config.windowMs;
      const list = (hits.get(clientId) || []).filter((ts: number) => ts > cutoff);

      if (idempotencyKey) {
        const key = clientId + ":" + idempotencyKey;
        const prev = seenKeys.get(key);
        if (prev && prev.expiresAt > nowMs) {
          hits.set(clientId, list);
          return prev.decision;
        }
      }

      if (list.length >= config.limit) {
        hits.set(clientId, list);
        const retryAfterMs = Math.max(1, list[0] + config.windowMs - nowMs);
        return { allowed: false, remaining: 0, retryAfterMs };
      }

      list.push(nowMs);
      hits.set(clientId, list);
      const decision = {
        allowed: true,
        remaining: config.limit - list.length,
        retryAfterMs: 0,
      };

      if (idempotencyKey) {
        seenKeys.set(clientId + ":" + idempotencyKey, {
          expiresAt: nowMs + config.windowMs,
          decision,
        });
      }

      return decision;
    },
  };
}`,
    files: [
      {
        name: "guard.ts",
        role: "editable",
        initialCode: "",
      },
      {
        name: "guard.test.ts",
        role: "readonly",
        initialCode: `// Read-only verification suite (Levels 1..4)
// Level 1: Within limit -> allowed: true, decrements remaining
// Level 2: Sliding window expiration advances cleanly using explicit nowMs
// Level 3: Repeated idempotencyKey returns cached decision without burning quota
// Level 4: Burst above limit returns allowed: false and accurate retryAfterMs`,
      },
    ],
  },
  {
    id: "ledger",
    title: "The double-charge incident",
    sector: "FinTech · UPI Payouts",
    kind: "Progressive 4-level simulation",
    tier: "paid",
    summary:
      "Build an integer-paise wallet ledger that survives network retries, concurrent-order edge cases, insufficient-funds protection, and one-time reversals without floating-point drift.",
    levels: [
      "Create accounts and query integer-paise balances",
      "Deduplicate repeated deposit/transfer requests by idempotency key",
      "Transfer safely with non-negative integer & insufficient-funds checks",
      "Reverse a settled transfer once while preserving immutable audit entries",
    ],
    starterCode: `// Edit ledger.ts — implement createLedger() using integer paise only
export function createLedger() {
  const balances = new Map<string, number>();
  const ops = new Map<string, any>();
  const reversed = new Set<string>();
  const entries: Array<{ id: string; kind: string; from?: string; to?: string; paise: number }> = [];

  return {
    createAccount(id: string, initialPaise = 0) {
      if (!Number.isInteger(initialPaise) || initialPaise < 0) {
        throw new Error("invalid_paise");
      }
      if (!balances.has(id)) {
        balances.set(id, initialPaise);
      }
      return { id, balance: balances.get(id)! };
    },
    getBalance(id: string) {
      if (!balances.has(id)) throw new Error("missing_account");
      return balances.get(id)!;
    },
    transfer(req: { idempotencyKey: string; from: string; to: string; paise: number }) {
      if (ops.has(req.idempotencyKey)) {
        return { ...ops.get(req.idempotencyKey), replayed: true };
      }
      if (!Number.isInteger(req.paise) || req.paise <= 0) throw new Error("invalid_paise");
      if (req.from === req.to) throw new Error("self_transfer");
      const src = balances.get(req.from);
      const dst = balances.get(req.to);
      if (src === undefined || dst === undefined) throw new Error("missing_account");
      if (src < req.paise) throw new Error("insufficient_funds");

      balances.set(req.from, src - req.paise);
      balances.set(req.to, dst + req.paise);
      const tx = {
        txId: "tx_" + req.idempotencyKey,
        from: req.from,
        to: req.to,
        paise: req.paise,
        replayed: false,
      };
      ops.set(req.idempotencyKey, tx);
      entries.push({ id: tx.txId, kind: "transfer", from: req.from, to: req.to, paise: req.paise });
      return tx;
    },
    reverse(txId: string) {
      if (reversed.has(txId)) throw new Error("already_reversed");
      const entry = entries.find((e) => e.id === txId && e.kind === "transfer");
      if (!entry || !entry.from || !entry.to) throw new Error("missing_tx");
      const dstBal = balances.get(entry.to) ?? 0;
      if (dstBal < entry.paise) throw new Error("insufficient_funds_for_reversal");

      balances.set(entry.to, dstBal - entry.paise);
      balances.set(entry.from, (balances.get(entry.from) ?? 0) + entry.paise);
      reversed.add(txId);
      entries.push({ id: "rev_" + txId, kind: "reversal", from: entry.to, to: entry.from, paise: entry.paise });
      return { reversed: true, txId };
    },
    auditLog() {
      return [...entries];
    },
  };
}`,
    files: [
      {
        name: "ledger.ts",
        role: "editable",
        initialCode: "",
      },
      {
        name: "ledger.test.ts",
        role: "readonly",
        initialCode: `// Read-only invariant suite:
// 1. Floating-point amounts (e.g. 10.5) must throw.
// 2. Retrying transfer() with same idempotencyKey debits only once & flags replayed: true.
// 3. Overdrafting returns error leaving both balances untouched.
// 4. reverse(txId) refunds once and throws on second reverse().`,
      },
    ],
  },
  {
    id: "ttl-store",
    title: "The cache that forgot to expire",
    sector: "Infrastructure · Storage",
    kind: "Debugging 4-level drill",
    tier: "paid",
    summary:
      "Repair silent TTL boundary leaks and corrupted snapshot restoration in a deterministic key-value cache driven by an injected clock.",
    levels: [
      "Store and retrieve keys without stale leaks",
      "Expire entries strictly at nowMs >= expiresAt",
      "Prefix-scan keys while filtering expired entries lazily",
      "Serialize & restore snapshots preserving remaining TTL accurately",
    ],
    starterCode: `// Fix the cache expiration & snapshot bugs in store.ts
export function createTtlStore(nowFn: () => number) {
  const data = new Map<string, { value: string; expiresAt: number | null }>();

  function isExpired(entry: { expiresAt: number | null }, now: number) {
    return entry.expiresAt !== null && now >= entry.expiresAt;
  }

  return {
    set(key: string, value: string, ttlMs?: number) {
      const expiresAt = typeof ttlMs === "number" && ttlMs > 0 ? nowFn() + ttlMs : null;
      data.set(key, { value, expiresAt });
    },
    get(key: string): string | null {
      const entry = data.get(key);
      if (!entry) return null;
      if (isExpired(entry, nowFn())) {
        data.delete(key);
        return null;
      }
      return entry.value;
    },
    scanPrefix(prefix: string): Array<{ key: string; value: string }> {
      const now = nowFn();
      const out: Array<{ key: string; value: string }> = [];
      for (const [k, entry] of data.entries()) {
        if (isExpired(entry, now)) {
          data.delete(k);
          continue;
        }
        if (k.startsWith(prefix)) {
          out.push({ key: k, value: entry.value });
        }
      }
      return out.sort((a, b) => a.key.localeCompare(b.key));
    },
    snapshot() {
      const now = nowFn();
      const rows: Array<{ key: string; value: string; remainingMs: number | null }> = [];
      for (const [k, entry] of data.entries()) {
        if (isExpired(entry, now)) continue;
        rows.push({
          key: k,
          value: entry.value,
          remainingMs: entry.expiresAt === null ? null : Math.max(1, entry.expiresAt - now),
        });
      }
      return JSON.stringify(rows);
    },
    restore(raw: string) {
      const now = nowFn();
      data.clear();
      const rows = JSON.parse(raw) as Array<{ key: string; value: string; remainingMs: number | null }>;
      for (const r of rows) {
        data.set(r.key, {
          value: r.value,
          expiresAt: r.remainingMs === null ? null : now + r.remainingMs,
        });
      }
    },
  };
}`,
    files: [
      {
        name: "store.ts",
        role: "editable",
        initialCode: "",
      },
      {
        name: "clock.test.ts",
        role: "readonly",
        initialCode: `// Clock invariant suite:
// Keys expire exactly at now >= createdAt + ttlMs.
// Snapshot taken at T1 and restored on fresh store at T2 expires each key after remainingMs from T2.`,
      },
    ],
  },
  {
    id: "dispatch",
    title: "A city with one more delivery",
    sector: "Commerce · Logistics",
    kind: "Changing requirements drill",
    tier: "paid",
    summary:
      "Maintain stable fair courier matching when capacity limits, cancellations, and duplicate dispatch requests arrive concurrently.",
    levels: [
      "Assign the nearest available courier by Euclidean distance",
      "Enforce active capacity limits per courier",
      "Release capacity cleanly on order cancellation",
      "Return identical assignment on duplicate requestId retries",
    ],
    starterCode: `// Edit dispatch.ts — implement createDispatcher(couriers)
export interface CourierInput {
  id: string;
  x: number;
  y: number;
  capacity: number;
}

export function createDispatcher(initial: CourierInput[]) {
  const couriers = initial.map((c) => ({ ...c, active: 0 }));
  const orders = new Map<string, string>(); // orderId -> courierId

  return {
    assign(order: { orderId: string; x: number; y: number }): string | null {
      const existing = orders.get(order.orderId);
      if (existing) return existing;

      let best: (typeof couriers)[number] | null = null;
      let bestDist = Infinity;
      for (const c of couriers) {
        if (c.active >= c.capacity) continue;
        const dist = (c.x - order.x) ** 2 + (c.y - order.y) ** 2;
        if (dist < bestDist || (dist === bestDist && best && c.id < best.id)) {
          best = c;
          bestDist = dist;
        }
      }
      if (!best) return null;
      best.active += 1;
      orders.set(order.orderId, best.id);
      return best.id;
    },
    cancel(orderId: string): boolean {
      const courierId = orders.get(orderId);
      if (!courierId) return false;
      orders.delete(orderId);
      const courier = couriers.find((c) => c.id === courierId);
      if (courier && courier.active > 0) {
        courier.active -= 1;
      }
      return true;
    },
  };
}`,
    files: [
      {
        name: "dispatch.ts",
        role: "editable",
        initialCode: "",
      },
      {
        name: "requests.test.ts",
        role: "readonly",
        initialCode: `// Dispatch invariant suite:
// 1. Tie-break on distance lexicographically by courier id.
// 2. Respect max capacity and skip full couriers.
// 3. Re-calling assign() with same orderId stays idempotent even after capacity fills.
// 4. cancel() frees capacity so subsequent orders can be assigned.`,
      },
    ],
  },
] as const;

export const rubric = [
  {
    name: "Coding",
    maximum: 40,
    detail:
      "Easy problems: up to 10 (5 verified). Medium/hard breadth: up to 15. Timed situational engineering: up to 15 (free or paid).",
  },
  {
    name: "Projects",
    maximum: 40,
    detail:
      "Up to 3 verified GitHub repos scored across Contribution (10), Liveness & Hygiene (10), Architecture & Tests (10), and Ownership Defense (10).",
  },
  {
    name: "Resume alignment",
    maximum: 20,
    detail:
      "Resume truthfulness, role clarity, and alignment with verified coding and project evidence.",
  },
] as const;

export interface ReadinessInput {
  uniqueVerified: number;
  eligibleProjects: number;
  easy: number;
  breadth: number;
  situational: number;
  contribution: number;
  hygiene: number;
  architecture: number;
  defense: number;
  resume: number;
}

export function computeReadiness(e: ReadinessInput) {
  const cap = (n: number, m: number) =>
    Math.max(0, Math.min(m, Number.isFinite(n) ? Math.round(n) : 0));
  const coding = cap(e.easy, 10) + cap(e.breadth, 15) + cap(e.situational, 15);
  const projects =
    cap(e.contribution, 10) +
    cap(e.hygiene, 10) +
    cap(e.architecture, 10) +
    cap(e.defense, 10);
  const resume = cap(e.resume, 20);
  const eligible = e.uniqueVerified >= 10 && e.eligibleProjects >= 1;

  return {
    coding,
    projects,
    resume,
    eligible,
    total: eligible ? coding + projects + resume : null,
    rubricVersion: "2026-12-v1",
  };
}

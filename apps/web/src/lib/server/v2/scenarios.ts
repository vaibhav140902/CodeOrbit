import vm from "node:vm";
import { scenarios } from "../../v2/catalog.ts";
import { V2Error, digest, eq, hasActivePass, modelJson, store } from "../v2-store.ts";

export type ScenarioId = (typeof scenarios)[number]["id"];

export interface ScenarioAttemptRow {
  scenario_id: ScenarioId;
  highest_level: number;
  passed_levels: number[];
  score: number;
  updated_at: string;
}

export interface ScenarioCheckOutcome {
  level: number;
  label: string;
  passed: boolean;
  error?: string;
}

const tsStrip = async (source: string): Promise<string> => {
  try {
    const getBuiltin = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
    const nodeMod =
      typeof getBuiltin === "function"
        ? (getBuiltin("node:module") as { stripTypeScriptTypes?: (s: string) => string } | undefined)
        : undefined;
    if (typeof nodeMod?.stripTypeScriptTypes === "function") {
      return nodeMod.stripTypeScriptTypes(source);
    }
  } catch {}
  try {
    const mod = await import(/* webpackIgnore: true */ "node:module");
    if (typeof (mod as { stripTypeScriptTypes?: (s: string) => string }).stripTypeScriptTypes === "function") {
      return (mod as { stripTypeScriptTypes: (s: string) => string }).stripTypeScriptTypes(source);
    }
  } catch {}
  return source
    .replace(/^\s*export\s+(?:interface|type)\s+[A-Za-z0-9_]+\s*(?:=\s*[^;]+;|\{[^}]*\})/gm, "")
    .replace(/\bexport\s+(?=(?:async\s+)?function\b|const\b|let\b)/g, "")
    .replace(/(new\s+(?:Map|Set|Array|WeakMap|WeakSet))<[^()>\n]+>\s*\(/g, "$1(")
    .replace(/(\w+)\?\s*:\s*[^,)=;]+/g, "$1")
    .replace(/(\w+)\s*:\s*\{[^}]*\}(?=\s*[,)])/g, "$1")
    .replace(/\):\s*(?:GuardDecision|CourierInput\[\]|[A-Za-z0-9_<>\[\]|\s]+)(?=\s*\{)/g, ")")
    .replace(/:\s*(?:string|number|boolean|unknown|any|void|null|never|GuardDecision|CourierInput\[\]|Array<[^>]+>)(?:\s*\|\s*(?:null|undefined|string|number))*/g, "")
    .replace(/([A-Za-z0-9_)\]])!/g, "$1")
    .replace(/\s+as\s+[A-Za-z0-9_<>\[\]|\s{}.,:;?]+/g, "");
};

function runIsolatedHarness(jsCode: string, harnessCode: string): { passed: boolean; error?: string } {
  const cleanCode = jsCode.replace(/\bexport\s+/g, "");
  const wrapped = `
    "use strict";
    ${cleanCode}
    ${harnessCode}
  `;

  try {
    const sandbox: Record<string, unknown> = {
      Map,
      Set,
      Array,
      Math,
      JSON,
      Number,
      String,
      Boolean,
      Error,
      Infinity,
      Object,
    };
    const context = vm.createContext(sandbox);
    vm.runInContext(wrapped, context, { timeout: 250 });
    return { passed: true };
  } catch (err) {
    return {
      passed: false,
      error: err instanceof Error ? err.message : "Test assertion failed.",
    };
  }
}

const SCENARIO_HARNESSES: Record<ScenarioId, Array<{ level: number; label: string; harness: string }>> = {
  "free-situational": [
    {
      level: 1,
      label: "Allow requests within capacity",
      harness: `
        const g = createRateGuard({ limit: 2, windowMs: 1000 });
        const d1 = g.check("u1", 100);
        const d2 = g.check("u1", 200);
        if (!d1.allowed || d1.remaining !== 1) throw new Error("First check failed");
        if (!d2.allowed || d2.remaining !== 0) throw new Error("Second check failed");
      `,
    },
    {
      level: 2,
      label: "Evict expired window entries using injected clock",
      harness: `
        const g = createRateGuard({ limit: 2, windowMs: 1000 });
        g.check("u1", 100);
        g.check("u1", 200);
        const blocked = g.check("u1", 900);
        if (blocked.allowed) throw new Error("Expected rate limit before expiry");
        const recovered = g.check("u1", 1101);
        if (!recovered.allowed) throw new Error("Expected oldest hit at 100 to expire by 1101");
      `,
    },
    {
      level: 3,
      label: "Deduplicate idempotent retry keys within window",
      harness: `
        const g = createRateGuard({ limit: 1, windowMs: 1000 });
        const first = g.check("u2", 500, "req-abc");
        const retry = g.check("u2", 600, "req-abc");
        if (!first.allowed || !retry.allowed) throw new Error("Idempotent retry must succeed without consuming new capacity");
      `,
    },
    {
      level: 4,
      label: "Report positive retryAfterMs when saturated",
      harness: `
        const g = createRateGuard({ limit: 1, windowMs: 1000 });
        g.check("u3", 1000);
        const rejected = g.check("u3", 1250);
        if (rejected.allowed || rejected.retryAfterMs !== 750) throw new Error("retryAfterMs should equal 750ms");
      `,
    },
  ],
  ledger: [
    {
      level: 1,
      label: "Integer paise accounts",
      harness: `
        const l = createLedger();
        l.createAccount("a", 5000);
        l.createAccount("b", 1000);
        if (l.getBalance("a") !== 5000) throw new Error("Balance mismatch");
        let threw = false;
        try { l.createAccount("bad", 10.5); } catch { threw = true; }
        if (!threw) throw new Error("Must reject non-integer paise");
      `,
    },
    {
      level: 2,
      label: "Idempotent transfers",
      harness: `
        const l = createLedger();
        l.createAccount("a", 5000);
        l.createAccount("b", 1000);
        const t1 = l.transfer({ idempotencyKey: "k1", from: "a", to: "b", paise: 1500 });
        const t2 = l.transfer({ idempotencyKey: "k1", from: "a", to: "b", paise: 1500 });
        if (l.getBalance("a") !== 3500 || l.getBalance("b") !== 2500 || !t2.replayed || !t1.txId) {
          throw new Error("Duplicate idempotency key double-debited");
        }
      `,
    },
    {
      level: 3,
      label: "Insufficient-funds atomicity",
      harness: `
        const l = createLedger();
        l.createAccount("a", 1000);
        l.createAccount("b", 500);
        let err = false;
        try { l.transfer({ idempotencyKey: "k2", from: "a", to: "b", paise: 2000 }); } catch { err = true; }
        if (!err || l.getBalance("a") !== 1000 || l.getBalance("b") !== 500) {
          throw new Error("Failed transfer mutated balances");
        }
      `,
    },
    {
      level: 4,
      label: "Single reversal preserving audit log",
      harness: `
        const l = createLedger();
        l.createAccount("a", 2000);
        l.createAccount("b", 0);
        const tx = l.transfer({ idempotencyKey: "k3", from: "a", to: "b", paise: 1200 });
        l.reverse(tx.txId);
        if (l.getBalance("a") !== 2000 || l.getBalance("b") !== 0) throw new Error("Reversal balance incorrect");
        let doubleRev = false;
        try { l.reverse(tx.txId); } catch { doubleRev = true; }
        if (!doubleRev || l.auditLog().length !== 2) throw new Error("Double reversal must throw and keep 2 entries");
      `,
    },
  ],
  "ttl-store": [
    {
      level: 1,
      label: "Set & Get basic keys",
      harness: `
        let t = 100;
        const s = createTtlStore(() => t);
        s.set("k", "v");
        if (s.get("k") !== "v" || s.get("missing") !== null) throw new Error("Basic get/set failed");
      `,
    },
    {
      level: 2,
      label: "Strict explicit clock expiration",
      harness: `
        let t = 1000;
        const s = createTtlStore(() => t);
        s.set("sess", "abc", 500);
        t = 1499;
        if (s.get("sess") !== "abc") throw new Error("Expired too early");
        t = 1500;
        if (s.get("sess") !== null) throw new Error("Should expire at exact boundary now >= expiresAt");
      `,
    },
    {
      level: 3,
      label: "Prefix scan excludes expired keys",
      harness: `
        let t = 0;
        const s = createTtlStore(() => t);
        s.set("user:1", "ok", 100);
        s.set("user:2", "keep", 500);
        s.set("other:1", "skip", 500);
        t = 100;
        const rows = s.scanPrefix("user:");
        if (rows.length !== 1 || rows[0].key !== "user:2") throw new Error("scanPrefix leaked expired or unrelated key");
      `,
    },
    {
      level: 4,
      label: "Snapshot restore preserves remaining TTL",
      harness: `
        let t1 = 1000;
        const s1 = createTtlStore(() => t1);
        s1.set("tok", "live", 1000);
        t1 = 1600;
        const snap = s1.snapshot();
        let t2 = 50000;
        const s2 = createTtlStore(() => t2);
        s2.restore(snap);
        if (s2.get("tok") !== "live") throw new Error("Expected live after restore");
        t2 = 50400;
        if (s2.get("tok") !== null) throw new Error("Expected expiration after remaining 400ms elapsed on target clock");
      `,
    },
  ],
  dispatch: [
    {
      level: 1,
      label: "Nearest available courier assignment",
      harness: `
        const d = createDispatcher([{ id: "c1", x: 10, y: 10, capacity: 1 }, { id: "c2", x: 1, y: 1, capacity: 1 }]);
        if (d.assign({ orderId: "o1", x: 0, y: 0 }) !== "c2") throw new Error("Did not pick nearest courier");
      `,
    },
    {
      level: 2,
      label: "Respect max capacity per courier",
      harness: `
        const d = createDispatcher([{ id: "c1", x: 0, y: 0, capacity: 1 }, { id: "c2", x: 5, y: 5, capacity: 1 }]);
        if (d.assign({ orderId: "o1", x: 0, y: 0 }) !== "c1") throw new Error("o1 mismatch");
        if (d.assign({ orderId: "o2", x: 0, y: 0 }) !== "c2") throw new Error("Full courier c1 assigned again");
        if (d.assign({ orderId: "o3", x: 0, y: 0 }) !== null) throw new Error("Expected null when all couriers full");
      `,
    },
    {
      level: 3,
      label: "Release capacity on cancellation",
      harness: `
        const d = createDispatcher([{ id: "c1", x: 0, y: 0, capacity: 1 }]);
        d.assign({ orderId: "o1", x: 0, y: 0 });
        if (!d.cancel("o1")) throw new Error("Cancel should return true");
        if (d.assign({ orderId: "o2", x: 0, y: 0 }) !== "c1") throw new Error("Cancelled capacity not released");
      `,
    },
    {
      level: 4,
      label: "Stable idempotent assignment on retry",
      harness: `
        const d = createDispatcher([{ id: "c1", x: 0, y: 0, capacity: 1 }, { id: "c2", x: 10, y: 10, capacity: 1 }]);
        const a1 = d.assign({ orderId: "o1", x: 0, y: 0 });
        d.assign({ orderId: "o2", x: 10, y: 10 });
        const retry = d.assign({ orderId: "o1", x: 0, y: 0 });
        if (a1 !== "c1" || retry !== "c1") throw new Error("Order retry changed assignment");
      `,
    },
  ],
};

export async function runScenarioEvaluation(
  scenarioId: ScenarioId,
  targetLevel: number,
  code: string
): Promise<{ outcomes: ScenarioCheckOutcome[]; highestPassed: number; passedAll: boolean }> {
  const jsCode = await tsStrip(code);
  const suite = SCENARIO_HARNESSES[scenarioId].filter((h) => h.level <= targetLevel);
  const outcomes: ScenarioCheckOutcome[] = [];
  let highestPassed = 0;

  for (const item of suite) {
    const res = runIsolatedHarness(jsCode, item.harness);
    outcomes.push({
      level: item.level,
      label: item.label,
      passed: res.passed,
      error: res.error,
    });
    if (res.passed && item.level === highestPassed + 1) {
      highestPassed = item.level;
    }
  }

  return {
    outcomes,
    highestPassed,
    passedAll: outcomes.length === targetLevel && outcomes.every((o) => o.passed),
  };
}

export async function assertScenarioEntitlement(scenarioId: ScenarioId, uid?: string) {
  const spec = scenarios.find((s) => s.id === scenarioId);
  if (!spec) throw new V2Error("Unknown scenario.", 404);
  if (spec.tier === "free") return;
  if (!uid) {
    throw new V2Error("Sign in and activate a Sprint or Season Pass for paid 2025–2026 scenarios.", 401);
  }
  const entitled = await hasActivePass(uid, ["sprint-30", "season-120"]);
  if (!entitled) {
    throw new V2Error(
      "Activate the ₹299 Sprint Pass or ₹799 Season Pass for paid scenario drills. Core DSA and the free situational drill stay free.",
      402
    );
  }
}

export async function submitScenarioAttempt(uid: string, scenarioId: ScenarioId, level: number, code: string) {
  await assertScenarioEntitlement(scenarioId, uid);
  const evalRes = await runScenarioEvaluation(scenarioId, level, code);

  const existing = await store<ScenarioAttemptRow[]>(
    `v2_scenario_attempts?user_id=eq.${eq(uid)}&scenario_id=eq.${eq(scenarioId)}&limit=1`
  );
  const prevLevels = existing[0]?.passed_levels || [];
  const mergedSet = new Set(prevLevels);
  for (const o of evalRes.outcomes) {
    if (o.passed) mergedSet.add(o.level);
  }
  const mergedLevels = [...mergedSet].sort((a, b) => a - b);
  const highestLevel = Math.max(existing[0]?.highest_level || 0, evalRes.highestPassed);
  const score = Math.min(15, Math.round((mergedLevels.length / 4) * 15));

  await store("v2_scenario_attempts?on_conflict=user_id,scenario_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify({
      user_id: uid,
      scenario_id: scenarioId,
      highest_level: highestLevel,
      passed_levels: mergedLevels,
      score,
      last_code_hash: digest(code),
      updated_at: new Date().toISOString(),
    }),
  });

  return {
    ...evalRes,
    savedScore: score,
    passedLevels: mergedLevels,
  };
}

export async function getScenarioHint(uid: string | undefined, scenarioId: ScenarioId, level: number, code: string) {
  await assertScenarioEntitlement(scenarioId, uid);
  const spec = scenarios.find((s) => s.id === scenarioId)!;
  const cacheKey = digest(`hint:${scenarioId}:${level}:${code.replace(/\s+/g, " ").trim()}`);

  const cached = await store<{ payload: { hint: string; invariant: string } }[]>(
    `v2_ai_cache?cache_key=eq.${eq(cacheKey)}&limit=1`
  ).catch(() => []);
  if (cached[0]?.payload) {
    return { ...cached[0].payload, cached: true };
  }

  const levelGoal = spec.levels[level - 1] || spec.summary;
  const raw = await modelJson(
    `Give a crisp 2-sentence Socratic hint (never write the complete answer code!) for engineering scenario "${spec.title}" Level ${level}: "${levelGoal}". Return JSON: { hint: string, invariant: string }. CODE_DATA: ${JSON.stringify(code.slice(0, 6000))}`
  );
  const obj = raw as { hint?: string; invariant?: string };
  if (!obj.hint || !obj.invariant) {
    throw new V2Error("Hint could not be formatted cleanly. Retry shortly.", 503);
  }

  const payload = { hint: String(obj.hint).slice(0, 400), invariant: String(obj.invariant).slice(0, 200) };
  await store("v2_ai_cache?on_conflict=cache_key", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates" },
    body: JSON.stringify({ cache_key: cacheKey, kind: "scenario-hint", payload }),
  }).catch(() => null);

  return { ...payload, cached: false };
}

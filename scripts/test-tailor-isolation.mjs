// Run with node --test scripts/test-tailor-isolation.mjs (Node 22.13+).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../apps/web/src/lib/server/resume/tailor-service.ts", import.meta.url), "utf8");
const input = {
  resumeText: "Mira Demo built a Java and SQL library project with search, borrowing and return features.",
  jobDescription: "Backend developer working with Java, SQL and Redis services.",
  targetRole: "backend",
};

// Exercise the service with synthetic storage and model responses. No live environment or network.
function fixture(persistent, failFirst = false) {
  const jobs = new Map();
  const shared = new Map();
  let calls = 0;
  class V2Error extends Error {
    constructor(message, status) {
      super(message);
      this.status = status;
    }
  }
  const context = {
    V2Error, AbortSignal,
    process: { env: { NODE_ENV: persistent ? "production" : "test", GEMINI_API_KEY: "fixture" } },
    digest: value => createHash("sha256").update(value).digest("hex"),
    eq: encodeURIComponent,
    hasSupabaseEnv: () => persistent,
    listActiveGrants: async () => [],
    ROLE_OPTIONS: [],
    TailorResponseSchema: { safeParse: data => ({ success: true, data }) },
    async store(path, options) {
      if (path.startsWith("v2_jobs?")) return [];
      if (options) {
        const row = JSON.parse(options.body);
        shared.set(row.cache_key, row);
        return [];
      }
      const key = path.match(/cache_key=eq\.([^&]+)/)?.[1];
      return shared.has(key) ? [shared.get(key)] : [];
    },
    async rpc(name, args) {
      if (name === "v2_reserve_job") {
        const id = JSON.stringify([args.p_owner, args.p_key]);
        if (jobs.has(id)) return { id, status: "complete", result: jobs.get(id), acquired: false };
        return { id, status: "pending", acquired: true };
      }
      assert.equal(name, "v2_finish_job");
      if (args.p_success) jobs.set(args.p_id, args.p_result);
    },
    async fetch() {
      calls++;
      if (failFirst && calls === 1) return { ok: false };
      const text = JSON.stringify({ topFixes: ["feedback-" + calls], resume: { experience: [], projects: [] } });
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
    },
  };
  const js = stripTypeScriptTypes(source).replace(/^import [^;]+;/gm, "").replace(/^export /gm, "");
  return runInNewContext(js + "\ntailorResumeWithAi", context);
}

for (const persistent of [false, true]) {
  test("model outage leaves no reusable " + (persistent ? "database" : "local") + " result", async () => {
    const tailor = fixture(persistent, true);
    await assert.rejects(tailor("retry", input), { status: 503 });
    const retry = await tailor("retry", input);
    assert.equal(retry.cached, false);
    assert.equal(retry.topFixes[0], "feedback-2");
  });

  test("identical inputs stay private to each " + (persistent ? "database" : "local") + " owner", async () => {
    const tailor = fixture(persistent);
    const first = await tailor("first", input);
    const second = await tailor("second", input);
    assert.equal(first.cached, false);
    assert.equal(second.cached, false);
    assert.notEqual(first.topFixes[0], second.topFixes[0]);
    for (const [owner, result] of [["first", first], ["second", second]]) {
      const repeat = await tailor(owner, input);
      assert.equal(repeat.cached, true);
      assert.equal(repeat.topFixes[0], result.topFixes[0]);
      if (!persistent) {
        assert.equal(repeat.entitlement.freeRemaining, 0);
        await assert.rejects(tailor(owner, { ...input, targetRole: "sde" }), { status: 402 });
      }
    }
  });
}

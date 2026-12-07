#!/usr/bin/env node
/**
 * Regression checks for the application-level output comparison layered on
 * top of Judge0's execution status.
 */

import assert from "node:assert/strict";

import { resolveJudge0Outcome } from "../apps/web/src/lib/server/judge0-result.ts";

const incorrectOutput = resolveJudge0Outcome({
  statusId: 3,
  judgeStatus: "Accepted",
  hasExpectedOutput: true,
  isEquivalent: false,
});
assert.equal(incorrectOutput.status, "Wrong Answer");
assert.equal(incorrectOutput.judgeStatus, "Wrong Answer");
assert.equal(incorrectOutput.passed, false);

const emptyOutput = resolveJudge0Outcome({
  statusId: 3,
  judgeStatus: "Accepted",
  hasExpectedOutput: true,
  isEquivalent: true,
});
assert.equal(emptyOutput.status, "Accepted");
assert.equal(emptyOutput.passed, true);

console.log("✓ Judge0 output validation reports mismatches as wrong answers.");
console.log("✓ Empty expected output remains a verified accepted result.");

export interface Judge0OutcomeInput {
  statusId: number | undefined;
  judgeStatus: string;
  hasExpectedOutput: boolean;
  isEquivalent: boolean;
}

export const resolveJudge0Outcome = ({
  statusId,
  judgeStatus,
  hasExpectedOutput,
  isEquivalent,
}: Judge0OutcomeInput) => {
  const passed = hasExpectedOutput ? statusId === 3 && isEquivalent : null;
  const outputMismatch = hasExpectedOutput && statusId === 3 && !isEquivalent;

  return {
    passed,
    status: passed ? "Accepted" : outputMismatch ? "Wrong Answer" : undefined,
    judgeStatus: passed ? "Accepted" : outputMismatch ? "Wrong Answer" : judgeStatus,
  };
};

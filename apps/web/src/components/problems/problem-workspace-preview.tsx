"use client";

import type { AiAssistMode, BillingSummary, ProblemDetail } from "@codeorbit/schema";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { companyDirectory, trackItems } from "@/data/hiring-os";
import { getProblemRuntimeSpec, getProblemTemplate } from "@/lib/problem-runtime";
import { usePlatformAuth } from "@/lib/auth-context";
import { platformApi } from "@/lib/platform-api";
import { toast } from "@/components/ui/toast-bus";
import { canExecuteClientSide, executeInClientSandbox } from "@/lib/client-sandbox";

const defaultBillingSummary: BillingSummary = {
  planId: "free",
  planName: "Free",
  status: "inactive",
  premiumActive: false,
  validUntilIso: null,
};

const languageOptions = [
  { value: "typescript", label: "TypeScript" },
  { value: "javascript", label: "JavaScript" },
  { value: "python", label: "Python" },
  { value: "java", label: "Java" },
  { value: "cpp", label: "C++" },
];

const getTemplateForLanguage = (problem: ProblemDetail, language: string) =>
  getProblemTemplate(problem, language);

const LOCAL_SUBMISSION_KEY = "codeorbit.local-submissions";
const LOCAL_DRAFT_STORAGE_PREFIX = "codeorbit.problem-draft.v1";

type LocalProblemDraft = {
  code: string;
  customInput: string;
  expectedOutput: string;
  updatedAtIso: string;
};

const getProblemDraftStorageKey = (problemId: string, language: string) =>
  `${LOCAL_DRAFT_STORAGE_PREFIX}:${problemId}:${language}`;

const readLocalProblemDraft = (problemId: string, language: string): LocalProblemDraft | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const rawDraft = window.localStorage.getItem(getProblemDraftStorageKey(problemId, language));
    if (!rawDraft) {
      return null;
    }

    const parsedDraft = JSON.parse(rawDraft) as Partial<LocalProblemDraft>;
    if (
      typeof parsedDraft.code !== "string" ||
      typeof parsedDraft.customInput !== "string" ||
      typeof parsedDraft.expectedOutput !== "string" ||
      typeof parsedDraft.updatedAtIso !== "string"
    ) {
      return null;
    }

    return {
      code: parsedDraft.code,
      customInput: parsedDraft.customInput,
      expectedOutput: parsedDraft.expectedOutput,
      updatedAtIso: parsedDraft.updatedAtIso,
    };
  } catch {
    return null;
  }
};

const writeLocalProblemDraft = (problemId: string, language: string, draft: LocalProblemDraft): boolean => {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    window.localStorage.setItem(getProblemDraftStorageKey(problemId, language), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
};

const ProblemCodeEditor = dynamic(
  () => import("@/components/problems/problem-code-editor").then((module) => module.ProblemCodeEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-[#5C5A55] bg-[#FFFFFF]">
        Loading Monaco editor...
      </div>
    ),
  }
);

interface ExecutionResultData {
  status: string;
  judgeStatus: string;
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  expectedOutput?: string | null;
  timeSeconds?: string | null;
  memoryKb?: number | null;
  passed?: boolean | null;
}

export function ProblemWorkspacePreview({
  initialProblem,
  problemId,
}: {
  initialProblem: ProblemDetail;
  problemId: string;
}) {
  const preferTextareaEditor = false;
  const { loading: authLoading, user } = usePlatformAuth();
  const initialRuntimeSpec = getProblemRuntimeSpec(initialProblem);

  const [problem, setProblem] = useState<ProblemDetail>(initialProblem);
  const [code, setCode] = useState(getTemplateForLanguage(initialProblem, "typescript"));
  const [selectedLanguage, setSelectedLanguage] = useState("typescript");
  const [activeTestCaseTab, setActiveTestCaseTab] = useState<"case-1" | "case-2" | "case-3" | "custom">("case-1");
  const [customInput, setCustomInput] = useState(initialRuntimeSpec.sampleInput);
  const [expectedOutput, setExpectedOutput] = useState(initialRuntimeSpec.expectedOutput);
  const [notice, setNotice] = useState<string | null>(null);
  const [billingSummary, setBillingSummary] = useState<BillingSummary>(defaultBillingSummary);

  // Execution & Console State
  const [consoleStatus, setConsoleStatus] = useState("Idle");
  const [runtimeLabel, setRuntimeLabel] = useState("--");
  const [executionResult, setExecutionResult] = useState<ExecutionResultData | null>(null);
  const [rawConsoleOutput, setRawConsoleOutput] = useState("No output yet. Press [Cmd + Enter] or Run to test your solution.");
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failedAttemptsCount, setFailedAttemptsCount] = useState(0);

  // Socratic Progressive Hints State
  const [activeHintLevel, setActiveHintLevel] = useState<1 | 2 | 3>(1);
  const [highestUnlockedHintLevel, setHighestUnlockedHintLevel] = useState<1 | 2 | 3>(1);
  const [assistMode, setAssistMode] = useState<AiAssistMode>("hint_1");
  const [assistLoading, setAssistLoading] = useState(false);
  const [assistTitle, setAssistTitle] = useState("Level 1: Mental Model & Complexity");
  const [assistOutput, setAssistOutput] = useState(
    "Click 'Reveal Level 1' to receive a subtle conceptual nudge and the target time/space complexity without spoiling the code."
  );
  const [solutionForfeited, setSolutionForfeited] = useState(false);
  const [confirmForfeitPrompt, setConfirmForfeitPrompt] = useState(false);

  // Autosave and UI states
  const [autosaveState, setAutosaveState] = useState<"saving" | "saved" | "unavailable">("saved");
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [editorReady, setEditorReady] = useState(false);
  const [editorFallback, setEditorFallback] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [leftTab, setLeftTab] = useState<"description" | "hints" | "submissions">("description");
  const [recentSubmissions, setRecentSubmissions] = useState<
    Array<{ id: string; problemId: string; problemName: string; status: string; submittedAtIso: string }>
  >([]);
  const [mobileTab, setMobileTab] = useState<"problem" | "code" | "console">("problem");
  const skipAutosaveRef = useRef(true);
  const hasEditedSinceLoadRef = useRef(false);
  const hasManuallySelectedLanguageRef = useRef(false);
  const skipTemplateLoadOnLangSwitchRef = useRef(false);

  const editorTheme = "codeorbit-light";
  const guestMode = !authLoading && !user;

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(LOCAL_SUBMISSION_KEY) ?? "[]") as typeof recentSubmissions;
      setRecentSubmissions(Array.isArray(saved) ? saved.filter((s) => s.problemId === problemId) : []);
    } catch {
      setRecentSubmissions([]);
    }
  }, [problemId]);

  // Load problem details & billing summary
  useEffect(() => {
    let cancelled = false;
    setProblem(initialProblem);

    void (async () => {
      try {
        const response = await platformApi.getProblemDetail(problemId);
        if (!cancelled) {
          setProblem((current) => {
            if (current.id === response.id && hasEditedSinceLoadRef.current) {
              return current;
            }
            return response;
          });
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Using local problem fallback:", error);
        }
      }
    })();

    setBillingSummary(defaultBillingSummary);

    return () => {
      cancelled = true;
    };
  }, [initialProblem, problemId]);

  // Proctoring telemetry: tracks tab blurs and external paste operations
  const [proctorTelemetry, setProctorTelemetry] = useState({
    tabSwitches: 0,
    pasteEvents: 0,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setProctorTelemetry((prev) => {
          const next = { ...prev, tabSwitches: prev.tabSwitches + 1 };
          toast.warning(`Assessment Proctor: Tab switch recorded (${next.tabSwitches})`, "Integrity Guard");
          return next;
        });
      }
    };

    const handlePaste = () => {
      setProctorTelemetry((prev) => ({ ...prev, pasteEvents: prev.pasteEvents + 1 }));
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("paste", handlePaste);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("paste", handlePaste);
    };
  }, []);

  const detectCodeLanguage = (source: string): "python" | "javascript" | "typescript" | "java" | "cpp" | null => {
    const trimmed = source.trim();
    if (!trimmed) return null;
    if (
      /^\s*def\s+[a-zA-Z0-9_]+\s*\(/m.test(trimmed) ||
      /^\s*class\s+[Ss]olution\s*:/m.test(trimmed) ||
      /^\s*from\s+(?:typing|__future__|collections|math|heapq|itertools)\s+import\b/m.test(trimmed) ||
      /:\s*list\[int\]/m.test(trimmed) ||
      /\b(elif|enumerate|range|len)\s*\(/m.test(trimmed)
    ) {
      return "python";
    }
    if (
      /public\s+(class\s+Solution|static|int\[\]|void|String|boolean)\b/m.test(trimmed) ||
      /System\.out\.print/m.test(trimmed)
    ) {
      return "java";
    }
    if (
      /#include\s*<[a-z]+>/m.test(trimmed) ||
      /class\s+Solution\s*\{\s*public:/m.test(trimmed) ||
      /std::/m.test(trimmed)
    ) {
      return "cpp";
    }
    if (/function\s+[a-zA-Z0-9_]+\s*\(/.test(trimmed) || /const\s+[a-zA-Z0-9_]+\s*=\s*\(/.test(trimmed)) {
      if (/:\s*(number|string|boolean|void|any|number\[\])\b/.test(trimmed)) {
        return "typescript";
      }
      return "javascript";
    }
    return null;
  };

  // Load draft when problem or language changes
  useEffect(() => {
    if (skipTemplateLoadOnLangSwitchRef.current) {
      skipTemplateLoadOnLangSwitchRef.current = false;
      return;
    }
    const storedDraft = readLocalProblemDraft(problem.id, selectedLanguage);
    const nextRuntimeSpec = getProblemRuntimeSpec(problem);
    const initialCode = storedDraft?.code ?? getTemplateForLanguage(problem, selectedLanguage);

    if (!hasManuallySelectedLanguageRef.current) {
      const detected = detectCodeLanguage(initialCode);
      if (detected && detected !== selectedLanguage) {
        skipTemplateLoadOnLangSwitchRef.current = true;
        setSelectedLanguage(detected);
        return;
      }
    }

    skipAutosaveRef.current = true;
    hasEditedSinceLoadRef.current = false;
    setDraftHydrated(false);
    setCode(initialCode);
    setCustomInput(storedDraft?.customInput ?? nextRuntimeSpec.sampleInput);
    setExpectedOutput(storedDraft?.expectedOutput ?? nextRuntimeSpec.expectedOutput);
    setAutosaveState("saved");
    setDraftHydrated(true);
  }, [problem, selectedLanguage]);

  // Debounced draft autosave
  useEffect(() => {
    if (!draftHydrated || typeof window === "undefined") {
      return;
    }

    if (skipAutosaveRef.current) {
      skipAutosaveRef.current = false;
      return;
    }

    const timeout = window.setTimeout(() => {
      const wasSaved = writeLocalProblemDraft(problem.id, selectedLanguage, {
        code,
        customInput,
        expectedOutput,
        updatedAtIso: new Date().toISOString(),
      });
      setAutosaveState(wasSaved ? "saved" : "unavailable");
    }, 450);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [code, customInput, draftHydrated, expectedOutput, problem.id, selectedLanguage]);

  useEffect(() => {
    if (preferTextareaEditor) {
      setEditorReady(true);
      setEditorFallback(true);
      return;
    }

    setEditorReady(false);
    setEditorFallback(false);
    const timeout = window.setTimeout(() => {
      setEditorFallback(true);
    }, 3500);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [preferTextareaEditor, problemId, selectedLanguage]);

  // Keyboard shortcut listener for universal Cmd+Enter / Ctrl+Enter and Cmd+' / Ctrl+'
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isCmdOrCtrl = event.metaKey || event.ctrlKey;
      if (!isCmdOrCtrl) return;

      // Cmd + Enter -> Run
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        void handleRun();
      }
      // Cmd + ' -> Submit (Standard CP shortcut)
      else if (event.key === "'" || event.code === "Quote") {
        event.preventDefault();
        void handleSubmit();
      }
      // Cmd + Shift + Enter -> Submit
      else if (event.key === "Enter" && event.shiftKey) {
        event.preventDefault();
        void handleSubmit();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  });

  const selectedLanguageLabel =
    languageOptions.find((option) => option.value === selectedLanguage)?.label ?? "TypeScript";
  const premiumLocked = false; // 100% Free DSA Funnel: all 44 seeded DSA problems accessible with zero paywall blocks for all signed-in users
  const runtimeSpec = useMemo(() => getProblemRuntimeSpec(problem), [problem]);

  // Derived Company Context
  const linkedTracks = useMemo(
    () =>
      trackItems
        .filter((track) => track.problemId === problemId)
        .map((track) => ({
          ...track,
          companyName:
            companyDirectory.find((company) => company.slug === track.companySlug)?.name ??
            track.companySlug,
        })),
    [problemId]
  );

  const targetCompanies = useMemo(() => {
    const names = linkedTracks.map((t) => t.companyName);
    if (names.length > 0) return names;
    // Default localized Indian tech campus placement targets
    if (problem.difficulty === "Easy") return ["TCS Digital", "Infosys SP", "Cognizant GenC", "Wipro Turbo"];
    if (problem.difficulty === "Medium") return ["Amazon SDE-1", "Flipkart GRiD", "Swiggy", "Razorpay"];
    return ["Google India", "Microsoft IDC", "Amazon L5", "Flipkart Core"];
  }, [linkedTracks, problem.difficulty]);

  const detectedLanguage = useMemo(() => detectCodeLanguage(code), [code]);
  const hasLanguageMismatch = useMemo(() => {
    if (!detectedLanguage) return false;
    if (selectedLanguage === detectedLanguage) return false;
    if (
      (selectedLanguage === "javascript" && detectedLanguage === "typescript") ||
      (selectedLanguage === "typescript" && detectedLanguage === "javascript")
    ) {
      return false;
    }
    return true;
  }, [detectedLanguage, selectedLanguage]);

  const updateCode = (value: string) => {
    hasEditedSinceLoadRef.current = true;
    setAutosaveState("saving");

    // Auto-switch on paste when untouched by manual selection without overwriting the pasted code
    if (!hasManuallySelectedLanguageRef.current && value.length - code.length > 20) {
      const detected = detectCodeLanguage(value);
      if (detected && detected !== selectedLanguage) {
        skipTemplateLoadOnLangSwitchRef.current = true;
        setSelectedLanguage(detected);
        toast.info(
          `Detected ${languageOptions.find((o) => o.value === detected)?.label ?? detected} syntax — switched editor runner.`,
          "Language Auto-Detected"
        );
      }
    }

    setCode(value);
  };

  const updateCustomInput = (value: string) => {
    hasEditedSinceLoadRef.current = true;
    setAutosaveState("saving");
    setCustomInput(value);
  };

  const updateExpectedOutput = (value: string) => {
    hasEditedSinceLoadRef.current = true;
    setAutosaveState("saving");
    setExpectedOutput(value);
  };

  // Test case tab selection
  const handleSelectCaseTab = (tab: "case-1" | "case-2" | "case-3" | "custom") => {
    setActiveTestCaseTab(tab);
    if (tab === "case-1") {
      updateCustomInput(problem.examples[0]?.input ?? runtimeSpec.sampleInput);
      updateExpectedOutput(problem.examples[0]?.output ?? runtimeSpec.expectedOutput);
    } else if (tab === "case-2") {
      if (problem.examples[1]) {
        updateCustomInput(problem.examples[1].input);
        updateExpectedOutput(problem.examples[1].output);
      } else {
        updateCustomInput(runtimeSpec.sampleInput);
        updateExpectedOutput(runtimeSpec.expectedOutput);
      }
    } else if (tab === "case-3") {
      if (problem.examples[2]) {
        updateCustomInput(problem.examples[2].input);
        updateExpectedOutput(problem.examples[2].output);
      } else {
        updateCustomInput(runtimeSpec.sampleInput);
        updateExpectedOutput(runtimeSpec.expectedOutput);
      }
    }
  };

  // Code Execution Handler (Run)
  const handleRun = async () => {
    if (running) return;
    setRunning(true);
    setConsoleStatus("Running");

    let effectiveLanguage = selectedLanguage;
    // Auto-detect if user wrote Python syntax while TypeScript/JavaScript was selected
    if (
      (selectedLanguage === "typescript" || selectedLanguage === "javascript") &&
      detectCodeLanguage(code) === "python"
    ) {
      effectiveLanguage = "python";
      skipTemplateLoadOnLangSwitchRef.current = true;
      setSelectedLanguage("python");
      toast.info("Detected Python syntax — switched runner to Python 3.12.", "Language Auto-Detected");
    }

    if (canExecuteClientSide(effectiveLanguage)) {
      setRuntimeLabel(
        effectiveLanguage === "python"
          ? "Client Pyodide Sandbox (WASM)"
          : "Instant Client Sandbox (0ms)"
      );
      setRawConsoleOutput(
        effectiveLanguage === "python"
          ? "Preparing Python Pyodide WASM sandbox..."
          : "Running code in client sandbox..."
      );
      try {
        const clientRes = await executeInClientSandbox(
          effectiveLanguage,
          code,
          customInput,
          expectedOutput,
          problem.id,
          (statusMsg) => {
            setRawConsoleOutput(statusMsg);
          }
        );

        const stderrText = clientRes.stderr ?? "";
        const isEnvRestriction =
          !clientRes.stdout &&
          (stderrText.includes("Content Security Policy") ||
            stderrText.includes("unsafe-eval") ||
            stderrText.includes("EvalError") ||
            stderrText.includes("Worker initialization blocked") ||
            stderrText.includes("Pyodide worker") ||
            stderrText.includes("Pyodide WASM") ||
            stderrText.includes("importScripts") ||
            stderrText.includes("Failed to fetch") ||
            stderrText.includes("not supported in the instant client sandbox") ||
            stderrText.includes("unavailable"));

        if (!isEnvRestriction) {
          const effectiveLabel =
            languageOptions.find((o) => o.value === effectiveLanguage)?.label ?? effectiveLanguage;
          setConsoleStatus(clientRes.status);
          setRuntimeLabel(`Instant Sandbox • ${effectiveLabel} (${clientRes.timeSeconds}s)`);
          setExecutionResult({
            status: clientRes.status,
            judgeStatus: clientRes.judgeStatus,
            stdout: clientRes.stdout,
            stderr: clientRes.stderr,
            compileOutput: null,
            expectedOutput,
            timeSeconds: clientRes.timeSeconds,
            memoryKb: clientRes.memoryKb,
            passed: clientRes.passed,
          });
          setRawConsoleOutput(clientRes.stdout || clientRes.stderr || clientRes.message);
          setNotice(
            clientRes.passed === false ||
              clientRes.status === "Runtime Error" ||
              clientRes.status === "Time Limit Exceeded"
              ? `Client sandbox finished: ${clientRes.status}.`
              : "Sample test evaluated instantly in client sandbox (0ms server latency)."
          );
          if (clientRes.passed) {
            toast.success(
              `Verdict: ${clientRes.status} • ${Math.round(parseFloat(clientRes.timeSeconds) * 1000)}ms`,
              "Test Passed"
            );
          } else {
            toast.error(`Verdict: ${clientRes.status}`, "Test Output Check");
          }
          setMobileTab("console");
          setRunning(false);
          return;
        }

        if (isEnvRestriction) {
          console.warn("Client sandbox CSP/worker fallback to Judge0:", clientRes.stderr);
        }
      } catch (clientErr) {
        console.warn("Client sandbox fallback to Judge0:", clientErr);
      }
    }

    setRuntimeLabel("Judge0 isolated runner");
    setRawConsoleOutput("Executing your code against testcase in sandbox...");
    toast.info("Executing code in Judge0 sandbox...", "Running Sandbox");

    try {
      const response = await platformApi.runCode({
        problemId: problem.id,
        language: effectiveLanguage,
        submission: code,
        stdin: customInput,
        expectedOutput,
      });

      setConsoleStatus(response.status);
      setRuntimeLabel(`Judge0 • ${selectedLanguageLabel}`);
      setExecutionResult({
        status: response.status,
        judgeStatus: response.judgeStatus,
        stdout: response.stdout,
        stderr: response.stderr,
        compileOutput: response.compileOutput,
        expectedOutput: response.expectedOutput,
        timeSeconds: response.timeSeconds,
        memoryKb: response.memoryKb,
        passed: response.passed,
      });
      setRawConsoleOutput(response.stdout || response.stderr || response.compileOutput || response.message);
      setNotice(
        response.passed === true || response.status === "Accepted"
          ? "Run completed successfully via authenticated Judge0 runner."
          : `Judge0 execution finished: ${response.status}. Check Execution Output below.`
      );

      if (response.passed) {
        const ms = response.timeSeconds ? `${Math.round(parseFloat(response.timeSeconds) * 1000)}ms` : "";
        toast.success(`Verdict: ${response.status} ${ms ? `• ${ms}` : ""}`, "Test Passed");
      } else {
        toast.error(`Verdict: ${response.status}`, "Test Output Check");
      }
      setMobileTab("console");
    } catch (error) {
      console.error("Run failed:", error);
      setConsoleStatus("Error");
      setRuntimeLabel("Execution error");
      setExecutionResult(null);
      const msg = (error as Error).message || "Code execution failed.";
      setRawConsoleOutput(msg);
      toast.error(msg, "Execution Error");
    } finally {
      setRunning(false);
    }
  };

  // Code Submission Handler (Submit)
  const handleSubmit = async () => {
    if (submitting) return;

    if (guestMode) {
      setConsoleStatus("Sign-in required");
      setRuntimeLabel("Public preview");
      setRawConsoleOutput("Sign in to submit your solution, verify testcases, and build your verified Readiness Score.");
      setNotice("Sign in to unlock permanent submissions, campus placement analytics, and verified scoring.");
      toast.warning("Sign in to unlock verified submissions and readiness scoring.", "Sign-In Required");
      return;
    }

    if (premiumLocked) {
      setConsoleStatus("Locked");
      setRuntimeLabel("Pro tier required");
      setRawConsoleOutput("Free tier covers Easy problems. Upgrade to Pro to submit Medium and Hard problems.");
      toast.warning("Pro Sprint required for Medium/Hard problems.", "Pro Access Required");
      return;
    }

    setSubmitting(true);
    setConsoleStatus("Queueing");
    setRuntimeLabel("Judge0 test suite");
    setRawConsoleOutput("Submitting solution to full automated test suite...");
    toast.info("Submitting solution to automated test suite...", "Judge0 Evaluation");

    let effectiveLanguage = selectedLanguage;
    if (
      (selectedLanguage === "typescript" || selectedLanguage === "javascript") &&
      detectCodeLanguage(code) === "python"
    ) {
      effectiveLanguage = "python";
      skipTemplateLoadOnLangSwitchRef.current = true;
      setSelectedLanguage("python");
    }

    try {
      const response = await platformApi.submitSolution({
        problemId,
        language: effectiveLanguage,
        submission: code,
        stdin: customInput,
        expectedOutput,
      });

      setConsoleStatus(response.status);
      setRuntimeLabel(`Judge0 • ${selectedLanguageLabel}`);
      setExecutionResult({
        status: response.status,
        judgeStatus: response.judgeStatus,
        stdout: response.stdout,
        stderr: response.stderr,
        compileOutput: response.compileOutput,
        expectedOutput: response.expectedOutput,
        timeSeconds: response.timeSeconds,
        memoryKb: response.memoryKb,
        passed: response.passed,
      });
      setRawConsoleOutput(response.stdout || response.stderr || response.compileOutput || response.message);

      const isAccepted = response.status === "Accepted";
      if (!isAccepted) {
        setFailedAttemptsCount((count) => count + 1);
        toast.error(`Verdict: ${response.status}`, "Submission Failed");
      } else {
        toast.success("Solution Accepted! Placement readiness score updated.", "Accepted");
      }
      setMobileTab("console");

      setNotice(
        isAccepted
          ? "Solution Accepted. Your placement readiness scorecard has been updated."
          : "Submission evaluated. Check test output and review hints to optimize your approach."
      );

      // Save to local storage for quick access
      if (typeof window !== "undefined") {
        const existing = JSON.parse(window.localStorage.getItem(LOCAL_SUBMISSION_KEY) ?? "[]") as Array<{
          id: string;
          problemId: string;
          problemName: string;
          status: string;
          submittedAtIso: string;
        }>;

        const next = [
          {
            id: response.id,
            problemId,
            problemName: problem.problemName,
            status: response.status,
            submittedAtIso: new Date().toISOString(),
          },
          ...existing,
        ].slice(0, 20);

        window.localStorage.setItem(LOCAL_SUBMISSION_KEY, JSON.stringify(next));
        setRecentSubmissions(next.filter((s) => s.problemId === problemId));
      }

      // Automatically request Gemini Submission Review
      setAssistMode("review");
      setAssistLoading(true);
      setAssistTitle("Submission Review & Complexity Analysis");
      setAssistOutput("Gemini is analyzing your algorithm, runtime benchmarks, and time/space complexity...");

      try {
        const review = await platformApi.getAiProblemAssist({
          problemId,
          mode: "review",
          code,
          language: selectedLanguage,
          problemName: problem.problemName,
          problemDifficulty: problem.difficulty,
          problemDescription: problem.description,
          problemTags: problem.tags,
          problemConstraints: problem.constraints,
          stdin: customInput || undefined,
          expectedOutput,
          actualOutput: response.stdout ?? response.stderr ?? response.compileOutput ?? undefined,
          stderr: response.stderr ?? undefined,
          compileOutput: response.compileOutput ?? undefined,
          judgeStatus: response.judgeStatus,
        });

        setAssistTitle(review.title);
        setAssistOutput(review.content);
      } catch (reviewError) {
        setAssistTitle("Submission Review");
        setAssistOutput((reviewError as Error).message || "Automated review temporarily unavailable.");
      } finally {
        setAssistLoading(false);
      }
    } catch (error) {
      console.error("Submission failed:", error);
      setConsoleStatus("Error");
      setRuntimeLabel("Submission failed");
      setRawConsoleOutput((error as Error).message || "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  // Socratic Progressive AI Assist Handler
  const handleProgressiveAssist = async (mode: AiAssistMode, level?: 1 | 2 | 3) => {
    if (guestMode) {
      setAssistMode(mode);
      setAssistTitle("AI Coach Preview");
      setAssistOutput("Sign in to unlock interactive Socratic hints, data structure suggestions, and automated complexity reviews.");
      return;
    }

    if (level) {
      setActiveHintLevel(level);
      if (level > highestUnlockedHintLevel) {
        setHighestUnlockedHintLevel(level);
      }
    }

    setAssistMode(mode);
    setAssistLoading(true);

    try {
      const response = await platformApi.getAiProblemAssist({
        problemId,
        mode,
        code,
        language: selectedLanguage,
        problemName: problem.problemName,
        problemDifficulty: problem.difficulty,
        problemDescription: problem.description,
        problemTags: problem.tags,
        problemConstraints: problem.constraints,
        stdin: customInput || undefined,
        expectedOutput,
      });

      setAssistTitle(response.title);
      setAssistOutput(response.content);
    } catch (error) {
      console.error("AI Assist request failed:", error);
      setAssistTitle("AI Coach");
      setAssistOutput((error as Error).message || "AI Coach assistance temporarily unavailable.");
    } finally {
      setAssistLoading(false);
    }
  };

  const isSolutionUnlocked = failedAttemptsCount >= 3 || solutionForfeited;

  return (
    <div className="bg-[#FAF9F6] text-[#141413] flex flex-col xl:h-[calc(100vh-56px)] xl:overflow-hidden">
      {/* Slim 48px IDE Control Bar */}
      <div className="min-h-[48px] border-b border-[#E6E3DC] bg-[#FFFFFF] px-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 py-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <Link
            href="/practice"
            className="text-xs font-medium text-[#5C5A55] hover:text-[#141413] transition-colors shrink-0"
          >
            ← Practice
          </Link>
          <span className="h-4 w-px bg-[#E6E3DC] hidden sm:inline-block" aria-hidden="true" />
          <h1 className="font-serif text-xl sm:text-2xl font-normal tracking-[-0.02em] text-[#141413] truncate m-0">
            {problem.problemName}
          </h1>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums shrink-0 ${
              problem.difficulty === "Easy"
                ? "border-[#b7dbd6] bg-[#edf7f6] text-[#0F766E]"
                : problem.difficulty === "Medium"
                  ? "border-[#ead0b3] bg-[#fef6ee] text-[#B45309]"
                  : "border-[#fecaca] bg-[#fef2f2] text-[#B91C1C]"
            }`}
          >
            {problem.difficulty}
          </span>
          <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-[11px] text-[#8A8780] tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0F766E]" />
            {autosaveState === "saving"
              ? "Saving..."
              : autosaveState === "unavailable"
                ? "Autosave off"
                : "Autosaved"}
            {proctorTelemetry.tabSwitches > 0 && ` · ${proctorTelemetry.tabSwitches} blurs`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Select programming language"
            value={selectedLanguage}
            onChange={(event) => {
              hasManuallySelectedLanguageRef.current = true;
              setSelectedLanguage(event.target.value);
            }}
            className="h-8 rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] px-2.5 text-xs font-medium text-[#141413] focus:border-[#144A38] focus:outline-none"
          >
            {languageOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              hasManuallySelectedLanguageRef.current = true;
              updateCode(getTemplateForLanguage(problem, selectedLanguage));
            }}
            className="h-8 rounded-lg border border-[#E6E3DC] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#5C5A55] hover:bg-[#F4F2EC] hover:text-[#141413] transition-colors"
          >
            Reset
          </button>

          <button
            type="button"
            onClick={() => setFocusMode((current) => !current)}
            className="hidden sm:inline-flex items-center h-8 rounded-lg border border-[#E6E3DC] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#5C5A55] hover:bg-[#F4F2EC] hover:text-[#141413] transition-colors"
          >
            {focusMode ? "Exit Focus" : "Focus"}
          </button>

          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={running}
            className="h-8 rounded-lg border border-[#E6E3DC] bg-[#FFFFFF] px-3 text-xs font-medium text-[#141413] hover:bg-[#F4F2EC] hover:border-[#CFCBC2] disabled:opacity-50 transition-colors"
          >
            {running ? "Running..." : "Run"}
          </button>

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="h-8 rounded-lg bg-[#144A38] px-3.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#0F382A] disabled:opacity-50 transition-colors"
          >
            {submitting ? "Evaluating..." : "Submit"}
          </button>
        </div>
      </div>

      {notice && (
        <div className="border-b border-[#E6E3DC] bg-[#F4F2EC] px-4 sm:px-6 py-2 text-xs text-[#141413] shrink-0">
          {notice}
        </div>
      )}

      {premiumLocked && (
        <div className="border-b border-[#ead0b3] bg-[#fef6ee] px-4 sm:px-6 py-2 text-xs text-[#B45309] shrink-0">
          Pro access details available on{" "}
          <Link href="/pricing" className="underline font-medium">
            Passes
          </Link>
          .
        </div>
      )}

      {/* Mobile Segment Switcher */}
      <div className="xl:hidden border-b border-[#E6E3DC] bg-[#FFFFFF] px-4 py-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMobileTab("problem")}
          className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${
            mobileTab === "problem"
              ? "bg-[#144A38] text-[#FFFFFF]"
              : "bg-[#F4F2EC] text-[#5C5A55] hover:text-[#141413]"
          }`}
        >
          Description
        </button>
        <button
          type="button"
          onClick={() => {
            setMobileTab("code");
            setTimeout(() => window.dispatchEvent(new Event("resize")), 60);
          }}
          className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${
            mobileTab === "code"
              ? "bg-[#144A38] text-[#FFFFFF]"
              : "bg-[#F4F2EC] text-[#5C5A55] hover:text-[#141413]"
          }`}
        >
          Code ({code.split("\n").length}L)
        </button>
        <button
          type="button"
          onClick={() => {
            setMobileTab("console");
            setTimeout(() => window.dispatchEvent(new Event("resize")), 60);
          }}
          className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
            mobileTab === "console"
              ? "bg-[#144A38] text-[#FFFFFF]"
              : "bg-[#F4F2EC] text-[#5C5A55] hover:text-[#141413]"
          }`}
        >
          <span>Console</span>
          {executionResult && (
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                executionResult.passed ? "bg-[#0F766E]" : "bg-[#B91C1C]"
              }`}
            />
          )}
        </button>
      </div>

      {/* Main 2-Column Split Pane (Zero double-scrollbars on desktop) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4 p-4 sm:px-6 overflow-visible xl:overflow-hidden">
        {/* Left Pane: Description, Hints & Submissions */}
        <aside
          className={`${focusMode ? "hidden" : ""} ${
            mobileTab !== "problem" ? "hidden xl:flex" : "flex"
          } flex-col min-h-0 xl:col-span-5 rounded-2xl border border-[#E6E3DC] bg-[#FFFFFF] shadow-[0_2px_12px_-4px_rgba(20,20,18,0.06)] overflow-hidden`}
        >
          <div className="flex items-center gap-6 border-b border-[#E6E3DC] px-5 shrink-0">
            <button
              type="button"
              onClick={() => setLeftTab("description")}
              className={`py-3 text-xs font-medium border-b-2 -mb-px transition-colors ${
                leftTab === "description"
                  ? "border-[#144A38] text-[#141413]"
                  : "border-transparent text-[#5C5A55] hover:text-[#141413]"
              }`}
            >
              Description
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("hints")}
              className={`py-3 text-xs font-medium border-b-2 -mb-px transition-colors ${
                leftTab === "hints"
                  ? "border-[#144A38] text-[#141413]"
                  : "border-transparent text-[#5C5A55] hover:text-[#141413]"
              }`}
            >
              Hints
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("submissions")}
              className={`py-3 text-xs font-medium border-b-2 -mb-px transition-colors font-mono tabular-nums ${
                leftTab === "submissions"
                  ? "border-[#144A38] text-[#141413]"
                  : "border-transparent text-[#5C5A55] hover:text-[#141413]"
              }`}
            >
              Submissions ({recentSubmissions.length})
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {leftTab === "description" && (
              <>
                <section>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    {targetCompanies.map((company) => (
                      <span
                        key={company}
                        className="rounded-full border border-[#E6E3DC] bg-[#F4F2EC] px-2.5 py-0.5 font-mono text-[11px] text-[#5C5A55]"
                      >
                        {company}
                      </span>
                    ))}
                  </div>
                  <p className="whitespace-pre-line text-[14px] leading-[1.65] text-[#141413]">
                    {problem.description}
                  </p>
                </section>

                <section className="border-t border-[#E6E3DC] pt-5 space-y-3">
                  <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#5C5A55]">
                    Examples
                  </h3>
                  {problem.examples.map((entry, index) => (
                    <div
                      key={`${problem.id}-example-${index}`}
                      className="rounded-md border border-[#E6E3DC] bg-[#F4F2EC] p-3.5 text-xs space-y-2"
                    >
                      <p className="font-semibold text-[#141413]">Example {index + 1}</p>
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#8A8780] block">
                          Input
                        </span>
                        <pre className="mt-1 overflow-auto whitespace-pre-wrap font-mono text-[#141413]">
                          {entry.input}
                        </pre>
                      </div>
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#8A8780] block">
                          Output
                        </span>
                        <pre className="mt-1 overflow-auto whitespace-pre-wrap font-mono text-[#0F766E]">
                          {entry.output}
                        </pre>
                      </div>
                      {entry.explanation && <p className="text-[#5C5A55] leading-relaxed">{entry.explanation}</p>}
                    </div>
                  ))}
                </section>

                <section className="border-t border-[#E6E3DC] pt-5">
                  <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#5C5A55] mb-2">
                    Constraints
                  </h3>
                  <ul className="list-disc space-y-1 pl-5 text-xs leading-6 text-[#5C5A55] font-mono">
                    {problem.constraints.map((entry) => (
                      <li key={`${problem.id}-${entry}`}>{entry}</li>
                    ))}
                  </ul>
                </section>
              </>
            )}

            {leftTab === "hints" && (
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#141413]">Socratic Progressive Hints</h3>
                    <p className="text-xs text-[#5C5A55]">Nudges unlock progressively without spoiling full code.</p>
                  </div>
                  <span className="v2-pill">{assistMode.replace("_", " ")}</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleProgressiveAssist("hint_1", 1)}
                    disabled={assistLoading}
                    className={`rounded-lg border p-2.5 text-left text-xs transition-colors ${
                      activeHintLevel === 1
                        ? "border-[#144A38] bg-[#edf3f0] text-[#141413] font-medium"
                        : "border-[#E6E3DC] bg-[#FAF9F6] text-[#5C5A55] hover:border-[#CFCBC2]"
                    }`}
                  >
                    <div className="font-semibold">Level 1</div>
                    <div className="text-[11px] text-[#8A8780]">Mental Model</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleProgressiveAssist("hint_2", 2)}
                    disabled={assistLoading}
                    className={`rounded-lg border p-2.5 text-left text-xs transition-colors ${
                      activeHintLevel === 2
                        ? "border-[#144A38] bg-[#edf3f0] text-[#141413] font-medium"
                        : "border-[#E6E3DC] bg-[#FAF9F6] text-[#5C5A55] hover:border-[#CFCBC2]"
                    }`}
                  >
                    <div className="font-semibold">Level 2</div>
                    <div className="text-[11px] text-[#8A8780]">Data Structure</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleProgressiveAssist("hint_3", 3)}
                    disabled={assistLoading}
                    className={`rounded-lg border p-2.5 text-left text-xs transition-colors ${
                      activeHintLevel === 3
                        ? "border-[#144A38] bg-[#edf3f0] text-[#141413] font-medium"
                        : "border-[#E6E3DC] bg-[#FAF9F6] text-[#5C5A55] hover:border-[#CFCBC2]"
                    }`}
                  >
                    <div className="font-semibold">Level 3</div>
                    <div className="text-[11px] text-[#8A8780]">Pseudocode</div>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleProgressiveAssist("eli5")}
                    disabled={assistLoading}
                    className="h-8 rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] px-3 text-xs font-medium text-[#141413] hover:bg-[#F4F2EC] transition-colors"
                  >
                    Explain Like I&apos;m 5
                  </button>

                  {isSolutionUnlocked ? (
                    <button
                      type="button"
                      onClick={() => void handleProgressiveAssist("solver")}
                      disabled={assistLoading}
                      className="h-8 rounded-lg border border-[#144A38] bg-[#edf3f0] px-3 text-xs font-medium text-[#144A38] transition-colors"
                    >
                      View Full Solution
                    </button>
                  ) : confirmForfeitPrompt ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#B91C1C]">Forfeit score?</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSolutionForfeited(true);
                          setConfirmForfeitPrompt(false);
                          void handleProgressiveAssist("solver");
                        }}
                        className="rounded-md bg-[#B91C1C] px-2.5 py-1 text-xs font-medium text-[#FFFFFF]"
                      >
                        Confirm reveal
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmForfeitPrompt(false)}
                        className="text-xs text-[#5C5A55] hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmForfeitPrompt(true)}
                      className="text-xs text-[#5C5A55] hover:text-[#141413] underline"
                    >
                      Solution locked ({failedAttemptsCount}/3 attempts). Reveal anyway?
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-[#E6E3DC] bg-[#F4F2EC] p-4">
                  <div className="flex items-center justify-between">
                    <p className="v2-tag">{assistTitle}</p>
                    {assistLoading && <span className="text-xs text-[#5C5A55]">Thinking...</span>}
                  </div>
                  <div className="mt-2 whitespace-pre-line text-[14px] leading-[1.6] text-[#141413]">
                    {assistOutput}
                  </div>
                </div>
              </section>
            )}

            {leftTab === "submissions" && (
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-[#141413]">Local Submission History</h3>
                {recentSubmissions.length === 0 ? (
                  <p className="text-sm text-[#5C5A55]">
                    No verified submissions recorded on this browser yet. Submit when ready to evaluate against hidden tests.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E6E3DC]">
                    {recentSubmissions.map((sub) => (
                      <li key={sub.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${
                              sub.status === "Accepted"
                                ? "border-[#b7dbd6] bg-[#edf7f6] text-[#0F766E]"
                                : "border-[#fecaca] bg-[#fef2f2] text-[#B91C1C]"
                            }`}
                          >
                            {sub.status}
                          </span>
                        </div>
                        <span className="font-mono text-[#8A8780] tabular-nums">
                          {new Date(sub.submittedAtIso).toLocaleTimeString("en-IN")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </aside>

        {/* Right Pane: Top 65% Monaco Editor + Bottom 35% Testcase & Console */}
        <section
          className={`${focusMode ? "xl:col-span-12" : "xl:col-span-7"} ${
            mobileTab === "problem" ? "hidden xl:flex" : "flex"
          } flex-col min-h-0 gap-4`}
        >
          {/* Language Mismatch Warning */}
          {hasLanguageMismatch && detectedLanguage && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ead0b3] bg-[#fef6ee] px-4 py-2 text-xs text-[#B45309] shrink-0">
              <span>
                Code looks like{" "}
                <strong>{languageOptions.find((o) => o.value === detectedLanguage)?.label ?? detectedLanguage}</strong>,
                editor set to <strong>{selectedLanguageLabel}</strong>.
              </span>
              <button
                type="button"
                onClick={() => {
                  hasManuallySelectedLanguageRef.current = true;
                  skipTemplateLoadOnLangSwitchRef.current = true;
                  setSelectedLanguage(detectedLanguage);
                }}
                className="rounded-md border border-[#ead0b3] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F4F2EC]"
              >
                Switch to {languageOptions.find((o) => o.value === detectedLanguage)?.label ?? detectedLanguage}
              </button>
            </div>
          )}

          {/* Top 65%: Monaco Code Editor */}
          <div
            className={`${
              mobileTab === "console" ? "hidden xl:flex" : "flex"
            } flex-col min-h-[380px] xl:min-h-0 xl:flex-[65] rounded-2xl border border-[#E6E3DC] bg-[#FFFFFF] shadow-[0_2px_12px_-4px_rgba(20,20,18,0.06)] overflow-hidden`}
          >
            <div className="flex items-center justify-between border-b border-[#E6E3DC] bg-[#F4F2EC] px-4 py-2 text-xs text-[#5C5A55] shrink-0">
              <span className="font-mono">{selectedLanguageLabel}</span>
              <div className="flex items-center gap-4 font-mono tabular-nums">
                <span className="hidden sm:inline text-[#8A8780]">Cmd+Enter Run · Cmd+&apos; Submit</span>
                <span>{code.split("\n").length} lines</span>
              </div>
            </div>
            <div className="flex-1 min-h-0">
              {preferTextareaEditor || (editorFallback && !editorReady) ? (
                <textarea
                  value={code}
                  onChange={(event) => updateCode(event.target.value)}
                  className="h-full w-full resize-none bg-[#FFFFFF] p-4 font-mono text-sm text-[#141413] outline-none"
                  spellCheck={false}
                />
              ) : (
                <ProblemCodeEditor
                  code={code}
                  language={selectedLanguage}
                  theme={editorTheme}
                  onReady={() => {
                    setEditorReady(true);
                    setEditorFallback(false);
                  }}
                  onChange={updateCode}
                  onRun={() => void handleRun()}
                  onSubmit={() => void handleSubmit()}
                />
              )}
            </div>
          </div>

          {/* Bottom 35%: Testcases & Output */}
          <div
            className={`${
              mobileTab === "code" ? "hidden xl:grid" : "grid"
            } grid-cols-1 lg:grid-cols-2 gap-4 xl:flex-[35] min-h-0`}
          >
            <div className="rounded-2xl border border-[#E6E3DC] bg-[#FFFFFF] p-4 shadow-[0_2px_12px_-4px_rgba(20,20,18,0.06)] flex flex-col min-h-0 overflow-y-auto">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] font-mono text-[#5C5A55]">
                  Testcases
                </h3>
                <div className="flex items-center gap-1">
                  {(["case-1", "case-2", "case-3", "custom"] as const).map((tabId, i) => (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => handleSelectCaseTab(tabId)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        activeTestCaseTab === tabId
                          ? "bg-[#144A38] text-[#FFFFFF]"
                          : "bg-[#F4F2EC] text-[#5C5A55] hover:text-[#141413]"
                      }`}
                    >
                      {i < 3 ? `Case ${i + 1}` : "Custom"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1 min-h-0">
                <div className="flex flex-col min-h-0">
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.08em] text-[#8A8780]">
                    Input
                  </label>
                  <textarea
                    rows={3}
                    value={customInput}
                    onChange={(event) => updateCustomInput(event.target.value)}
                    className="field-textarea flex-1 p-2 font-mono text-xs resize-none"
                  />
                </div>
                <div className="flex flex-col min-h-0">
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.08em] text-[#8A8780]">
                    Expected
                  </label>
                  <textarea
                    rows={3}
                    value={expectedOutput}
                    onChange={(event) => updateExpectedOutput(event.target.value)}
                    className="field-textarea flex-1 p-2 font-mono text-xs resize-none"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E6E3DC] bg-[#FFFFFF] p-4 shadow-[0_2px_12px_-4px_rgba(20,20,18,0.06)] flex flex-col min-h-0 overflow-y-auto">
              <div className="mb-2.5 flex items-center justify-between gap-2 shrink-0">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] font-mono text-[#5C5A55]">
                  Execution Output
                </h3>
                <div className="flex items-center gap-2">
                  {executionResult && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                        executionResult.status === "Accepted"
                          ? "border-[#b7dbd6] bg-[#edf7f6] text-[#0F766E]"
                          : executionResult.status === "Wrong Answer"
                            ? "border-[#fecaca] bg-[#fef2f2] text-[#B91C1C]"
                            : "border-[#ead0b3] bg-[#fef6ee] text-[#B45309]"
                      }`}
                    >
                      {executionResult.status}
                    </span>
                  )}
                  <span className="rounded-md border border-[#E6E3DC] bg-[#F4F2EC] px-2 py-0.5 font-mono text-[11px] text-[#5C5A55] tabular-nums">
                    {consoleStatus}
                  </span>
                </div>
              </div>

              {executionResult ? (
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#5C5A55] border-b border-[#E6E3DC] pb-1.5 tabular-nums">
                    <span>
                      Runtime:{" "}
                      {executionResult.timeSeconds ? `${Math.round(parseFloat(executionResult.timeSeconds) * 1000)}ms` : "--"}
                    </span>
                    <span>Memory: {executionResult.memoryKb ? `${executionResult.memoryKb} KB` : "--"}</span>
                    <span>{executionResult.judgeStatus}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#8A8780] block mb-1">
                        Stdout
                      </span>
                      <pre className="max-h-20 overflow-auto whitespace-pre-wrap rounded-md border border-[#E6E3DC] bg-[#FAF9F6] p-2 font-mono text-xs text-[#141413]">
                        {executionResult.stdout === null
                          ? "(hidden)"
                          : executionResult.stdout || "(empty)"}
                      </pre>
                    </div>
                    {executionResult.expectedOutput !== null && (
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#8A8780] block mb-1">
                          Expected
                        </span>
                        <pre className="max-h-20 overflow-auto whitespace-pre-wrap rounded-md border border-[#b7dbd6] bg-[#edf7f6] p-2 font-mono text-xs text-[#0F766E]">
                          {executionResult.expectedOutput || "(empty)"}
                        </pre>
                      </div>
                    )}
                  </div>

                  {executionResult.stderr && (
                    <pre className="max-h-16 overflow-auto whitespace-pre-wrap rounded-md border border-[#fecaca] bg-[#fef2f2] p-2 font-mono text-xs text-[#B91C1C]">
                      {executionResult.stderr}
                    </pre>
                  )}

                  {executionResult.compileOutput && (
                    <pre className="max-h-16 overflow-auto whitespace-pre-wrap rounded-md border border-[#ead0b3] bg-[#fef6ee] p-2 font-mono text-xs text-[#B45309]">
                      {executionResult.compileOutput}
                    </pre>
                  )}

                  {executionResult.status === "Accepted" && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#b7dbd6] bg-[#edf7f6] px-3 py-2">
                      <span className="text-xs font-medium text-[#0F766E]">
                        Verified problem recorded toward 100-pt Readiness.
                      </span>
                      <Link href="/readiness" className="text-xs font-medium text-[#144A38] hover:underline shrink-0">
                        View Readiness →
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-center">
                  <div className="mb-1.5 font-mono text-[11px] text-[#8A8780]">Runner: {runtimeLabel}</div>
                  <pre className="overflow-auto whitespace-pre-wrap rounded-md border border-[#E6E3DC] bg-[#FAF9F6] p-3 font-mono text-xs text-[#5C5A55]">
                    {rawConsoleOutput}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

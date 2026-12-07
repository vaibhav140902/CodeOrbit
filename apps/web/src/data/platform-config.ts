/**
 * CodeOrbit Single Source of Truth Configuration (V2)
 */

import { mockProblems } from "@codeorbit/ui";
import { PREP_QUESTIONS } from "./prep-catalog";

export const PLATFORM_METRICS = {
  interactiveProblemCount: mockProblems.length,
  curriculumQuestionCount: PREP_QUESTIONS.length,
  companyProfileCount: 8,
  supportedLanguages: ["Python", "C++", "Java", "JavaScript"] as const,
  readinessDimensionsCount: 3,
} as const;

export const COMMERCIAL_PLANS = {
  free: {
    id: "free",
    title: "Free Core DSA & Roast",
    priceLabel: "₹0",
    cadence: "Free Forever",
    description:
      "All core DSA problems, 0ms Pyodide/Worker sandbox, free situational assessment, and anonymous resume roast.",
    cta: "Start Free Practice",
    features: [
      `${PLATFORM_METRICS.interactiveProblemCount} interactive IDE challenges with zero paywall`,
      "Free Resume Roast #1 + Login unlocks Roast #2 & 1 JD Match",
      "Free scored situational engineering drill (same max readiness ceiling)",
      "Consent-gated public /u/[handle] readiness page",
    ],
  },
  roastPro: {
    id: "roast-pro",
    title: "Deep JD rewrite",
    priceLabel: "₹99",
    cadence: "one-time · 30 days",
    description:
      "Up to 10 deep JD-matched roasts and Hinglish feedback critiques valid for 30 days.",
    cta: "Unlock Deep JD Rewrite",
    features: [
      "Up to 10 deep JD-matched roasts across target roles",
      "English or Hinglish bullet-by-bullet critiques",
      "Clean PII-redacted shareable roast card",
      "One-time UPI payment — zero auto-renewal",
    ],
  },
  pro: {
    id: "sprint-30",
    title: "Sprint Pass",
    priceLabel: "₹299",
    cadence: "one-time · 30 days",
    description:
      "Original 2025–2026 progressive multi-file scenarios, cached Socratic hints, and unlimited JD roasts for 30 days.",
    cta: "Get Sprint Pass",
    recommended: true,
    features: [
      "FinTech, Infrastructure & Commerce scenario engineering simulations",
      "Progressive 4-level requirements & cached Socratic hints",
      "Deep JD resume matching & Hinglish feedback",
      "One-time UPI payment — expires automatically after 30 days",
    ],
  },
  interviewSprint: {
    id: "season-120",
    title: "Season Pass",
    priceLabel: "₹799",
    cadence: "one-time · 120 days",
    description:
      "Complete 4-month campus placement season coverage across all scenario simulations and deep JD roasts.",
    cta: "Get Season Pass",
    features: [
      "Everything in Sprint Pass for 120 days",
      "Unlimited deep JD resume rewrites",
      "Zero subscription lock-in or autopay mandates",
      "Maximum Readiness score remains 100% merit-equal with free tier",
    ],
  },
} as const;

export const HONEST_MARKETING_CLAIMS = {
  heroProblemBadge: `${PLATFORM_METRICS.interactiveProblemCount} Free Interactive IDE Challenges · ${PLATFORM_METRICS.curriculumQuestionCount} Curated Questions`,
  heroExecutionBadge: `Isolated Code Sandbox (${PLATFORM_METRICS.supportedLanguages.join(", ")})`,
  heroAtsBadge: "Direct Plaintext PDF Parsing (Non-Fabricated Bullets)",
  heroAccessBadge: "Free Core DSA & Proof · Paid Scenario Drills Only",
  atsScreenContext:
    "Generic inflated resumes fail initial screening before an engineer ever opens your GitHub.",
  resumeDiscardContext:
    "Weak generic claims and unverified repos cost campus candidates interviews before technical rounds.",
  tracksLastReviewed: "Updated for 2025–2026 Hiring",
} as const;

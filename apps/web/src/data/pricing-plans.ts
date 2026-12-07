import type { BillingPlanId, PaidBillingPlanId } from "@codeorbit/schema";

export interface PricingPlan {
  id: BillingPlanId | string;
  title: string;
  priceLabel: string;
  cadence: string;
  highlight?: string;
  cta: string;
  recommended?: boolean;
  paid: boolean;
  features: string[];
}

export interface B2BPlan {
  id: string;
  title: string;
  priceLabel: string;
  cadence: string;
  highlight?: string;
  description: string;
  features: string[];
  cta: string;
  href: string;
}

export const STUDENT_PRICING_PLANS: PricingPlan[] = [
  {
    id: "free",
    title: "Free Core Practice",
    priceLabel: "₹0",
    cadence: "Free Forever",
    highlight: "Student Baseline",
    cta: "Start Free Practice",
    paid: false,
    features: [
      "All core LeetCode-grade DSA problems with 0ms Pyodide/Worker sandbox",
      "Anonymous Resume Roast #1 + 1-click OAuth unlocks Roast #2 & 1 Free JD Match",
      "Free scored situational engineering drill (same max Readiness ceiling)",
      "4-Stage GitHub Project Audit & consent-gated /u/[handle] readiness page",
    ],
  },
  {
    id: "roast-pro",
    title: "Deep JD rewrite",
    priceLabel: "₹99",
    cadence: "one-time · 30 days",
    highlight: "Resume Critique Pack",
    cta: "Get Deep JD Rewrite",
    paid: true,
    features: [
      "Up to 10 deep JD-matched roasts across target roles",
      "English or Hinglish bullet-by-bullet critique",
      "Non-fabricated bullet rewrites + PII-redacted 1200x630 card",
      "One-time UPI pass — auto-expires cleanly in 30 days",
    ],
  },
  {
    id: "sprint-30",
    title: "Sprint Pass",
    priceLabel: "₹299",
    cadence: "one-time · 30 days",
    highlight: "Most Popular",
    cta: "Get Sprint Pass",
    paid: true,
    recommended: true,
    features: [
      "All 2025–2026 progressive scenario simulations (FinTech, Infra, Commerce)",
      "Cached Socratic hints when debugging progressive levels",
      "Includes Deep JD resume matching & Hinglish mode",
      "Does not boost max Readiness score over free equivalent",
    ],
  },
  {
    id: "season-120",
    title: "Season Pass",
    priceLabel: "₹799",
    cadence: "one-time · 120 days",
    highlight: "Placement Season",
    cta: "Get Season Pass",
    paid: true,
    features: [
      "120 days of scenario engineering simulations",
      "Unlimited deep JD resume critiques across applications",
      "One-time UPI / card pass with zero auto-renew mandates",
      "Consent-gated recruiter discovery stays 100% free & optional",
    ],
  },
];

export const PRICING_PLANS: PricingPlan[] = STUDENT_PRICING_PLANS;

export const PAID_PRICING_PLAN_IDS: PaidBillingPlanId[] = [
  "sprint-pass-30d",
  "season-pass-120d",
];

export const CAMPUS_PRICING_PLANS: B2BPlan[] = [];

export const RECRUITER_PRICING_PLANS: B2BPlan[] = [
  {
    id: "recruiter-hiring-kit",
    title: "Anti-AI Hiring Kit",
    priceLabel: "₹0",
    cadence: "Free Forever",
    highlight: "JD Screening Wedge",
    description:
      "Paste any JD to generate India 2026 fresher CTC calibration, 3 knockout questions, a 60-min machine coding task, and 60s GitHub red-flag checks.",
    features: [
      "Instant Markdown & PDF export",
      "Indicative India 2026 compensation band calibration",
      "Zero fake AI-detector claims — relies on defense prompts",
      "0-4 anchored scorecard rubric",
    ],
    cta: "Generate Free Hiring Kit",
    href: "/recruiters",
  },
  {
    id: "recruiter-starter-15",
    title: "Starter Shortlist",
    priceLabel: "₹2,999",
    cadence: "one-time · 60 days",
    highlight: "15 Double-Opt-In Intros",
    description:
      "15 candidate-accepted introductions across verified opted-in profiles.",
    features: [
      "Credit reserved on request, consumed only when candidate accepts",
      "Instant refund on decline or 7-day expiry",
      "Verified GitHub digest & readiness breakdown",
      "DPDP 2025 strict consent & audit logging",
    ],
    cta: "Purchase Starter Shortlist",
    href: "/recruiters",
  },
  {
    id: "recruiter-growth-60",
    title: "Growth Hiring",
    priceLabel: "₹7,999",
    cadence: "one-time · 30 days",
    highlight: "60 Double-Opt-In Intros",
    description:
      "High-velocity shortlist capacity plus 48-hour sourcing concierge when search criteria yield under 3 matches.",
    features: [
      "60 candidate-accepted introductions valid for 30 days",
      "Hybrid FTS + semantic ranking over verified profiles",
      "48-hour sourcing concierge on thin role searches",
      "One-time payment, zero auto-renew subscriptions",
    ],
    cta: "Purchase Growth Hiring",
    href: "/recruiters",
  },
];

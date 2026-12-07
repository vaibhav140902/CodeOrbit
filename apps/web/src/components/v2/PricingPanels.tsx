"use client";

import { useEffect, useState } from "react";
import { plans, type V2Plan } from "@/lib/v2/catalog";
import { v2Request } from "@/lib/v2/client";
import { usePlatformAuth } from "@/lib/auth-context";

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

async function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PricingList({
  defaultAudience = "student",
  lockedAudience,
}: {
  defaultAudience?: "student" | "recruiter";
  lockedAudience?: "student" | "recruiter";
}) {
  const { user } = usePlatformAuth();
  const [audience, setAudience] = useState<"student" | "recruiter">(lockedAudience || defaultAudience);
  const [grants, setGrants] = useState<Array<{ plan_id: string; units: number; reserved: number; consumed: number; expires_at: string }>>([]);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const refreshGrants = async () => {
    if (!user) return;
    try {
      const res = await v2Request<{ grants: typeof grants }>("billing");
      setGrants(res.grants || []);
    } catch {}
  };

  useEffect(() => {
    void refreshGrants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const startCheckout = async (plan: V2Plan) => {
    setError("");
    setStatus("");
    if (!user) {
      setError("Sign in first, then return here to complete one-time UPI checkout.");
      return;
    }
    setBusyPlan(plan.id);
    try {
      const order = await v2Request<{
        orderId: string;
        amount: number;
        currency: string;
        keyId: string;
        planId: string;
        planName: string;
      }>("checkout", { planId: plan.id });

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error("Razorpay checkout script could not be loaded.");
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "CodeOrbit",
        description: `${order.planName} (One-time pass)`,
        order_id: order.orderId,
        handler: async (resp: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          try {
            await v2Request("billing/verify", {
              orderId: resp.razorpay_order_id,
              paymentId: resp.razorpay_payment_id,
              signature: resp.razorpay_signature,
            });
            setStatus(`Pass activated: ${order.planName}. No recurring charges.`);
            await refreshGrants();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Payment verification failed.");
          }
        },
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout could not be started.");
    } finally {
      setBusyPlan(null);
    }
  };

  const visiblePlans = plans.filter((p) => p.audience === audience);

  return (
    <section aria-label="One-time UPI passes">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "22px" }}>
        <span className="v2-pill ok">100% One-time UPI / Card · Zero autopay mandates</span>
        {!lockedAudience && (
          <div className="v2-segmented" role="group" aria-label="Switch plan audience">
            <button type="button" aria-pressed={audience === "student"} onClick={() => setAudience("student")}>
              Student Passes
            </button>
            <button type="button" aria-pressed={audience === "recruiter"} onClick={() => setAudience("recruiter")}>
              Recruiter Intro Packs
            </button>
          </div>
        )}
      </div>

      {status && <div className="v2-status">{status}</div>}
      {error && <div className="v2-status v2-error" role="alert">{error}</div>}

      <div className={visiblePlans.length === 2 ? "v2-grid-2" : "v2-grid-3"}>
        {visiblePlans.map((plan) => (
          <article key={plan.id} className="v2-panel" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <span className="v2-tag">{plan.days} days validity</span>
                {plan.recommended && <span className="v2-pill ok">Recommended</span>}
              </div>
              <h2 style={{ marginTop: "10px" }}>{plan.name}</h2>
              <div className="v2-price">
                ₹{plan.price.toLocaleString("en-IN")}
              </div>
              <p style={{ marginTop: "8px" }}>{plan.description}</p>
              <ul className="v2-list" style={{ marginTop: "10px" }}>
                {plan.highlights.map((h) => (
                  <li key={h} style={{ padding: "8px 0", fontSize: "13px" }}>
                    <span>✓ {h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="v2-actions">
              <button
                type="button"
                className={plan.recommended ? "v2-button accent" : "v2-button"}
                style={{ width: "100%" }}
                disabled={busyPlan === plan.id}
                onClick={() => void startCheckout(plan)}
              >
                {busyPlan === plan.id ? "Starting Razorpay..." : `Unlock for ₹${plan.price.toLocaleString("en-IN")}`}
              </button>
            </div>
          </article>
        ))}
      </div>

      {grants.length > 0 && (
        <div className="v2-panel v2-panel-soft" style={{ marginTop: "24px" }}>
          <p className="v2-eyebrow">Active passes on your account</p>
          <ul className="v2-list">
            {grants.map((g, i) => (
              <li key={i} style={{ padding: "10px 0" }}>
                <span><strong>{g.plan_id}</strong> ({g.units - g.reserved - g.consumed} remaining)</span>
                <span className="v2-tag">Expires {new Date(g.expires_at).toLocaleDateString("en-IN")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

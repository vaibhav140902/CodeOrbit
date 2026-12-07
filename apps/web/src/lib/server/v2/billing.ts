import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { plans } from "../../v2/catalog.ts";
import { V2Error, eq, rpc, store } from "../v2-store.ts";
import { ensureRecruiterOrg } from "./introductions.ts";

function razorpayKeys() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  if (!keyId || !keySecret) {
    throw new V2Error("UPI/Razorpay checkout is not configured in this environment yet.", 503);
  }
  return { keyId, keySecret };
}

export async function createV2Order(uid: string, planId: string) {
  const plan = plans.find((p) => p.id === planId);
  if (!plan) {
    throw new V2Error("Unknown purchase plan selected.", 400);
  }
  if (plan.audience === "recruiter") {
    const org = await ensureRecruiterOrg(uid);
    if (!org) {
      throw new V2Error("Register your recruiter company name before purchasing intro credits.", 403);
    }
  }

  const { keyId, keySecret } = razorpayKeys();
  const receipt = `co2_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const rzRes = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      amount: plan.amountPaise,
      currency: "INR",
      receipt,
      notes: { uid, planId: plan.id },
    }),
  });

  if (!rzRes.ok) {
    throw new V2Error("Razorpay order creation failed. Please retry in a moment.", 502);
  }

  const rzOrder = (await rzRes.json()) as { id: string; amount: number; currency: string };
  await store("v2_orders", {
    method: "POST",
    body: JSON.stringify({
      user_id: uid,
      plan_id: plan.id,
      amount: plan.amountPaise,
      currency: "INR",
      provider_order: rzOrder.id,
      status: "pending",
    }),
  });

  return {
    orderId: rzOrder.id,
    amount: plan.amountPaise,
    currency: "INR",
    keyId,
    planId: plan.id,
    planName: plan.name,
  };
}

export async function verifyV2Payment(
  uid: string,
  input: { orderId: string; paymentId: string; signature: string }
) {
  const { keySecret } = razorpayKeys();
  const expected = createHmac("sha256", keySecret)
    .update(`${input.orderId}|${input.paymentId}`)
    .digest("hex");

  const a = Buffer.from(expected);
  const b = Buffer.from(input.signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new V2Error("Invalid payment cryptographic signature.", 400);
  }

  const orders = await store<Array<{ user_id: string; plan_id: string; amount: number; currency: string }>>(
    `v2_orders?provider_order=eq.${eq(input.orderId)}&limit=1`
  );
  const order = orders[0];
  if (!order || order.user_id !== uid) {
    throw new V2Error("Order record not found for your account.", 404);
  }

  await rpc("v2_capture_payment", {
    p_event: `client:${input.orderId}:${input.paymentId}`,
    p_order: input.orderId,
    p_payment: input.paymentId,
    p_amount: order.amount,
    p_currency: order.currency,
  });

  return {
    verified: true,
    planId: order.plan_id,
    orderId: input.orderId,
    paymentId: input.paymentId,
  };
}

export async function reconcileV2WebhookEvent(params: {
  eventId: string | null;
  eventName: string;
  orderId?: string;
  paymentId?: string;
  amountPaise?: number;
  currency?: string;
}) {
  if (params.eventId) {
    const seen = await store<Array<{ id: string }>>(
      `v2_payment_events?id=eq.${eq(params.eventId)}&limit=1`
    ).catch(() => []);
    if (seen.length > 0) {
      return { handled: true, duplicate: true };
    }
  }

  const eventKey = params.eventId || `rzp:${params.eventName}:${params.orderId || params.paymentId || randomUUID()}`;

  if (params.eventName === "payment.captured" || params.eventName === "order.paid") {
    if (!params.orderId || !params.paymentId) return { handled: false, duplicate: false };
    const orders = await store<Array<{ id: string; amount: number; currency: string }>>(
      `v2_orders?provider_order=eq.${eq(params.orderId)}&limit=1`
    ).catch(() => []);
    if (!orders[0]) return { handled: false, duplicate: false };

    await rpc("v2_capture_payment", {
      p_event: eventKey,
      p_order: params.orderId,
      p_payment: params.paymentId,
      p_amount: params.amountPaise || orders[0].amount,
      p_currency: params.currency || orders[0].currency || "INR",
    });
    return { handled: true, duplicate: false };
  }

  if (
    params.eventName === "payment.refunded" ||
    params.eventName === "refund.processed" ||
    params.eventName === "refund.created"
  ) {
    if (!params.paymentId) return { handled: false, duplicate: false };
    const orders = await store<Array<{ id: string }>>(
      `v2_orders?provider_payment=eq.${eq(params.paymentId)}&limit=1`
    ).catch(() => []);
    if (!orders[0]) return { handled: false, duplicate: false };

    await rpc("v2_refund_payment", {
      p_payment: params.paymentId,
      p_event: eventKey,
    });
    return { handled: true, duplicate: false };
  }

  return { handled: false, duplicate: false };
}

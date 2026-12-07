import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { reconcileV2WebhookEvent } from "@/lib/server/v2/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROCESSED_EVENT_IDS = new Set<string>();
const MAX_EVENT_CACHE = 5000;

function recordProcessedEventId(eventId: string): boolean {
  if (PROCESSED_EVENT_IDS.has(eventId)) {
    return false;
  }
  if (PROCESSED_EVENT_IDS.size >= MAX_EVENT_CACHE) {
    const oldest = PROCESSED_EVENT_IDS.values().next().value;
    if (oldest) PROCESSED_EVENT_IDS.delete(oldest);
  }
  PROCESSED_EVENT_IDS.add(eventId);
  return true;
}

export async function POST(request: NextRequest) {
  try {
    const eventIdHeader = request.headers.get("x-razorpay-event-id");
    if (eventIdHeader && !recordProcessedEventId(eventIdHeader)) {
      return NextResponse.json({ received: true, duplicate: true, eventId: eventIdHeader });
    }

    const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET ?? "").trim();
    if (!webhookSecret) {
      return NextResponse.json({ message: "Razorpay webhook is not configured." }, { status: 503 });
    }

    const signature = request.headers.get("x-razorpay-signature") || "";
    if (!signature) {
      return NextResponse.json({ message: "Missing Razorpay webhook signature." }, { status: 400 });
    }

    const rawBody = await request.text();
    if (!rawBody) {
      return NextResponse.json({ message: "Empty webhook payload." }, { status: 400 });
    }

    const digest = createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
    const expected = Buffer.from(digest);
    const provided = Buffer.from(signature);
    const isSignatureValid =
      expected.length === provided.length &&
      timingSafeEqual(expected as unknown as Uint8Array, provided as unknown as Uint8Array);

    if (!isSignatureValid) {
      return NextResponse.json({ message: "Invalid cryptographic signature." }, { status: 400 });
    }

    const event = JSON.parse(rawBody) as {
      event?: string;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string; notes?: Record<string, string> } };
        order?: { entity?: { id?: string; amount?: number; currency?: string; notes?: Record<string, string> } };
        refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
      };
    };

    const eventName = event.event ?? "unknown";
    const paymentEntity = event.payload?.payment?.entity;
    const orderEntity = event.payload?.order?.entity;
    const refundEntity = event.payload?.refund?.entity;

    const result = await reconcileV2WebhookEvent({
      eventId: eventIdHeader,
      eventName,
      orderId: paymentEntity?.order_id || orderEntity?.id,
      paymentId: paymentEntity?.id || refundEntity?.payment_id,
      amountPaise: paymentEntity?.amount || orderEntity?.amount || refundEntity?.amount,
      currency: paymentEntity?.currency || orderEntity?.currency || "INR",
    });

    return NextResponse.json({
      received: true,
      event: eventName,
      handled: result.handled,
      duplicate: result.duplicate,
    });
  } catch (error) {
    console.error("Razorpay V2 webhook handler error:", error);
    return NextResponse.json(
      { message: (error as Error).message || "Webhook processing failed." },
      { status: 500 }
    );
  }
}

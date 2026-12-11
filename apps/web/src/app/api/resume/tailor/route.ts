import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthenticationError, extractViewerFromHeaders, requireAuth } from "@/lib/server/auth-guard";
import { V2Error } from "@/lib/server/v2-store";
import { TailorRequestSchema } from "@/lib/resume/schema";
import { getAtsEntitlementStatus, tailorResumeWithAi } from "@/lib/server/resume/tailor-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonNoStore(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function handleRouteError(err: unknown) {
  if (err instanceof AuthenticationError) {
    return jsonNoStore({ message: "Sign in to tailor and export your ATS resume." }, 401);
  }
  if (err instanceof z.ZodError) {
    return jsonNoStore(
      { message: err.issues[0]?.message || "Please check your resume text and job description." },
      400
    );
  }
  if (err instanceof V2Error) {
    return jsonNoStore({ message: err.message }, err.status);
  }
  return jsonNoStore({ message: "Resume tailoring failed safely. Please retry." }, 503);
}

export async function GET(req: NextRequest) {
  try {
    const viewer = await extractViewerFromHeaders(req.headers);
    const status = await getAtsEntitlementStatus(viewer.uid);
    return jsonNoStore(status, 200);
  } catch {
    return jsonNoStore(
      {
        signedIn: false,
        entitled: false,
        planIds: [],
        usedTailorRuns: 0,
        maxRuns: 0,
        freeRemaining: 0,
      },
      200
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const viewer = await requireAuth(req.headers);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return jsonNoStore({ message: "Invalid JSON request body." }, 400);
    }

    const input = TailorRequestSchema.parse(body);
    const result = await tailorResumeWithAi(viewer.uid!, input);
    return jsonNoStore(result, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}

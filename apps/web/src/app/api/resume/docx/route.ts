import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthenticationError, requireAuth } from "@/lib/server/auth-guard";
import { V2Error } from "@/lib/server/v2-store";
import { ResumeExportRequestSchema } from "@/lib/resume/schema";
import { renderResumeDocxBuffer } from "@/lib/resume/docx";
import { assertAtsExportEntitlement } from "@/lib/server/resume/tailor-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sanitizeFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "resume";
}

export async function POST(req: NextRequest) {
  try {
    const viewer = await requireAuth(req.headers);
    await assertAtsExportEntitlement(viewer.uid!);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ message: "Invalid export payload." }, { status: 400 });
    }

    const { resume, template } = ResumeExportRequestSchema.parse(body);
    const buffer = await renderResumeDocxBuffer(resume, template);
    const filename = `${sanitizeFilename(resume.header.fullName)}-${template}-ats.docx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof AuthenticationError) {
      return NextResponse.json({ message: "Sign in required before downloading DOCX." }, { status: 401 });
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { message: err.issues[0]?.message || "Invalid resume export payload." },
        { status: 400 }
      );
    }
    if (err instanceof V2Error) {
      return NextResponse.json({ message: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { message: "Could not render ATS DOCX right now. Please retry." },
      { status: 500 }
    );
  }
}

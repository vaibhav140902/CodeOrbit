import { NextRequest, NextResponse } from "next/server";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import { V2Error } from "@/lib/server/v2-store";
import { enforceIpBucket } from "@/lib/server/v2/roasts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_RESUME_BYTES = 5_000_000;
const MAX_EXTRACTED_TEXT_CHARS = 40_000;

function cleanText(text: string) {
  return text.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
}

export async function POST(req: NextRequest) {
  try {
    await enforceIpBucket(req, "resume-extract", 30, 3600);

    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json({ message: "Expected multipart form-data with a resume file." }, { status: 400 });
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ message: "Attach a PDF or DOCX resume file." }, { status: 400 });
    }

    if (file.size < 10 || file.size > MAX_RESUME_BYTES) {
      return NextResponse.json(
        { message: "Resume file must be between 10 bytes and 5 MB." },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const nameLower = file.name.toLowerCase();
    const isPdf =
      nameLower.endsWith(".pdf") ||
      file.type === "application/pdf" ||
      Buffer.from(bytes.subarray(0, 5)).toString("ascii") === "%PDF-";
    const isDocx =
      nameLower.endsWith(".docx") ||
      file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    let rawText = "";
    let pageCount = 1;
    let pdfContentLength: number | undefined;

    if (isPdf) {
      if (Buffer.from(bytes.subarray(0, 5)).toString("ascii") !== "%PDF-") {
        return NextResponse.json(
          { message: "Invalid PDF signature. Upload a standard text-based PDF." },
          { status: 400 }
        );
      }
      const parser = new PDFParse({ data: bytes });
      try {
        // Keep page breaks for editing, but never count generated separators toward the minimum.
        const parsed = await parser.getText({ pageJoiner: "" });
        pdfContentLength = parsed.pages.reduce((sum, page) => sum + cleanText(page.text).length, 0);
        rawText = parsed.text || "";
        pageCount = parsed.total || 1;
      } finally {
        await parser.destroy().catch(() => null);
      }
    } else if (isDocx) {
      if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        return NextResponse.json(
          { message: "Invalid DOCX archive. Save as a standard Word (.docx) document." },
          { status: 400 }
        );
      }
      const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      rawText = result.value || "";
    } else {
      return NextResponse.json(
        { message: "Unsupported format. Upload a .pdf or .docx resume." },
        { status: 400 }
      );
    }

    const cleaned = cleanText(rawText);
    const contentLength = pdfContentLength ?? cleaned.length;
    if (contentLength < 80) {
      const message = contentLength === 0
        ? "This file appears scanned or image-only. Upload a text-based PDF/DOCX or paste your resume text directly."
        : "Please upload or paste at least 80 characters of resume text.";
      return NextResponse.json(
        { message },
        { status: 422, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (cleaned.length > MAX_EXTRACTED_TEXT_CHARS) {
      return NextResponse.json(
        { message: "Extracted resume exceeds 40,000 characters. Upload a shorter resume or paste the relevant text directly." },
        { status: 422, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const words = cleaned.split(/\s+/).filter(Boolean).length;

    return NextResponse.json(
      {
        fileName: file.name,
        text: cleaned,
        pages: pageCount,
        words,
        chars: cleaned.length,
      },
      { status: 200, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof V2Error) {
      return NextResponse.json({ message: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { message: "Could not read text from this file cleanly. Try pasting your resume text." },
      { status: 422 }
    );
  }
}

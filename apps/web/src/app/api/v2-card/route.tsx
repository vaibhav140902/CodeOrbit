import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const runtime = "edge";

function redactPii(input: string, maxLen: number): string {
  return input
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, "[redacted-phone]")
    .replace(/@[a-z0-9_-]{3,30}/gi, "@candidate")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawScore = Number(searchParams.get("score") || "0");
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 0;
  const roleTag = redactPii(searchParams.get("roleTag") || "Engineering Resume", 60);
  const verdict = redactPii(
    searchParams.get("verdict") || "Redacted critique summary verified by CodeOrbit.",
    180
  );
  const fix1 = redactPii(searchParams.get("fix1") || "Replace vague claims with concrete stack scope.", 110);
  const fix2 = redactPii(searchParams.get("fix2") || "Highlight real deployment or test coverage.", 110);

  const response = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#fafbf8",
          color: "#142a24",
          padding: "56px 64px",
          fontFamily: "system-ui, -apple-system, sans-serif",
          border: "12px solid #eef4ee",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", fontSize: "28px", fontWeight: 700 }}>
            <span style={{ color: "#142a24" }}>CodeOrbit</span>
            <span style={{ color: "#12634a", fontSize: "18px", textTransform: "uppercase", letterSpacing: "2px" }}>
              PII-Redacted Resume Critique
            </span>
          </div>
          <div
            style={{
              backgroundColor: "#eef4ee",
              color: "#12634a",
              border: "1px solid #c8d4ca",
              padding: "10px 18px",
              borderRadius: "6px",
              fontSize: "18px",
              fontWeight: 600,
            }}
          >
            {roleTag}
          </div>
        </div>

        <div style={{ display: "flex", gap: "48px", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              width: "220px",
              height: "220px",
              borderRadius: "16px",
              backgroundColor: "#142a24",
              color: "#fafbf8",
            }}
          >
            <span style={{ fontSize: "76px", fontWeight: 700, lineHeight: 1 }}>{score}</span>
            <span style={{ fontSize: "18px", color: "#c8d4ca", marginTop: "8px" }}>RESUME CRITIQUE</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: "18px" }}>
            <div style={{ fontSize: "28px", fontWeight: 600, lineHeight: 1.35, color: "#142a24" }}>
              {verdict}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "20px", color: "#53635a" }}>
              <div style={{ display: "flex" }}>{`• ${fix1}`}</div>
              <div style={{ display: "flex" }}>{`• ${fix2}`}</div>
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #dce3dc",
            paddingTop: "20px",
            fontSize: "18px",
            color: "#59675f",
          }}
        >
          <span>Free ATS-safe critique & non-fabricated bullet fixes · codeorbit.app/roast</span>
          <span style={{ color: "#12634a", fontWeight: 600 }}>Critique only — not career readiness</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );

  return response;
}

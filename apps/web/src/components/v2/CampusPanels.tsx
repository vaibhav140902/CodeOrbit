"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { captureReferralFromWindow, v2Request } from "@/lib/v2/client";
import { usePlatformAuth } from "@/lib/auth-context";

export function CampusDrive() {
  const { user } = usePlatformAuth();
  const [title, setTitle] = useState("GDG Weekend Engineering Roast-Off");
  const [kind, setKind] = useState<"mock_oa" | "roast_off">("roast_off");
  const [startsAt, setStartsAt] = useState(() =>
    new Date(Date.now() + 86400_000).toISOString().slice(0, 16)
  );
  const [refHandle, setRefHandle] = useState("");
  const [invite, setInvite] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = captureReferralFromWindow();
    if (saved) setRefHandle(saved);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const iso = new Date(startsAt).toISOString();
      const res = await v2Request<{ invite: string }>("campus-drive", {
        title,
        kind,
        startsAt: iso,
        ...(refHandle && /^[a-z0-9-]{3,30}$/.test(refHandle) ? { ref: refHandle } : {}),
      });
      setInvite(res.invite);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not schedule drive.");
    } finally {
      setBusy(false);
    }
  };

  const link =
    typeof window !== "undefined" && invite
      ? `${window.location.origin}/campus-drive/${invite}${refHandle ? `?ref=${refHandle}` : ""}`
      : "";

  return (
    <section className="v2-panel v2-narrow">
      <h2>Create a 90-minute batch sprint</h2>
      <p>
        For GDG on Campus, ACM chapters, IEEE student branches, and Placement Coordinators. Students join under their own private consent settings.
      </p>

      {!user && (
        <div className="v2-status">
          <Link href="/login?redirect=/campus-drive" style={{ color: "var(--v2-accent)", fontWeight: 600 }}>
            Sign in first
          </Link>{" "}
          as organizer to generate an invite link.
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <label className="v2-label" htmlFor="cd-title">Event Title</label>
        <input id="cd-title" className="v2-field" required minLength={4} value={title} onChange={(e) => setTitle(e.target.value)} />

        <label className="v2-label" htmlFor="cd-kind">Format</label>
        <div className="v2-segmented" role="group" aria-label="Campus format">
          <button type="button" aria-pressed={kind === "roast_off"} onClick={() => setKind("roast_off")}>
            Batch Resume Roast-Off
          </button>
          <button type="button" aria-pressed={kind === "mock_oa"} onClick={() => setKind("mock_oa")}>
            90-Min Company Mock OA
          </button>
        </div>

        <label className="v2-label" htmlFor="cd-start">Start Date &amp; Time</label>
        <input
          id="cd-start"
          type="datetime-local"
          className="v2-field"
          required
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
        />

        <label className="v2-label" htmlFor="cd-ref">Organizer Handle (optional ?ref tracking)</label>
        <input id="cd-ref" className="v2-field" placeholder="e.g. your-handle" value={refHandle} onChange={(e) => setRefHandle(e.target.value.toLowerCase())} />

        {error && <div className="v2-status v2-error" role="alert">{error}</div>}

        <div className="v2-actions">
          <button type="submit" className="v2-button accent" disabled={!user || busy}>
            {busy ? "Creating Invite..." : "Create Invite Link"}
          </button>
        </div>
      </form>

      {invite && (
        <div className="v2-status" style={{ marginTop: "20px" }}>
          <strong>Invite ready:</strong> <span className="v2-code">{link}</span>
        </div>
      )}
    </section>
  );
}

export function DriveJoin({ invite }: { invite: string }) {
  const { user } = usePlatformAuth();
  const [drive, setDrive] = useState<{
    title: string;
    kind: string;
    starts_at: string;
    ends_at: string;
    participantCount?: number;
  } | null>(null);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void captureReferralFromWindow();
    void v2Request<typeof drive>(`drive/${invite}`)
      .then(setDrive)
      .catch((err) => setError(err instanceof Error ? err.message : "Invite not found."));
  }, [invite]);

  const handleJoin = async () => {
    setError("");
    try {
      await v2Request("join-drive", { invite });
      setJoined(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join event.");
    }
  };

  return (
    <section className="v2-panel v2-narrow">
      {!drive ? (
        <p>{error || "Loading drive details..."}</p>
      ) : (
        <div>
          <span className="v2-pill ok">{drive.kind === "roast_off" ? "Batch Roast-Off" : "90-Min Mock OA"}</span>
          <h2 style={{ marginTop: "10px" }}>{drive.title}</h2>
          <p>
            Window: {new Date(drive.starts_at).toLocaleString("en-IN")} – {new Date(drive.ends_at).toLocaleTimeString("en-IN")}
            {typeof drive.participantCount === "number" ? ` · ${drive.participantCount} joined` : ""}
          </p>
          {error && <div className="v2-status v2-error" role="alert">{error}</div>}
          {joined ? (
            <div className="v2-status">
              Joined! Start with{" "}
              <Link href={drive.kind === "roast_off" ? "/roast" : "/practice"} style={{ color: "var(--v2-accent)", fontWeight: 600 }}>
                {drive.kind === "roast_off" ? "Resume Roaster →" : "Practice Workspace →"}
              </Link>
            </div>
          ) : (
            <div className="v2-actions">
              {user ? (
                <button type="button" className="v2-button accent" onClick={() => void handleJoin()}>
                  Join Campus Sprint
                </button>
              ) : (
                <Link href={`/login?redirect=/campus-drive/${invite}`} className="v2-button accent">
                  Sign in to Join
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

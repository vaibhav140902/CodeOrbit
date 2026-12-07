"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { v2Request } from "@/lib/v2/client";
import { usePlatformAuth } from "@/lib/auth-context";

export function PrivacyAccount() {
  const { user, signOutCurrentUser } = usePlatformAuth();
  const [adult, setAdult] = useState(false);
  const [peer, setPeer] = useState(false);
  const [recruiter, setRecruiter] = useState(false);
  const [handle, setHandle] = useState("");
  const [targetRole, setTargetRole] = useState("Software Engineer");
  const [skillsRaw, setSkillsRaw] = useState("TypeScript, Node.js, React");
  const [eraseText, setEraseText] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    void v2Request<{
      adult_confirmed?: boolean;
      peer_consent?: boolean;
      recruiter_consent?: boolean;
      handle?: string;
      target_role?: string;
      skills?: string[];
    } | null>("account")
      .then((acc) => {
        if (!acc) return;
        setAdult(Boolean(acc.adult_confirmed));
        setPeer(Boolean(acc.peer_consent));
        setRecruiter(Boolean(acc.recruiter_consent));
        setHandle(acc.handle || "");
        if (acc.target_role) setTargetRole(acc.target_role);
        if (acc.skills?.length) setSkillsRaw(acc.skills.join(", "));
      })
      .catch(() => null);
  }, [user]);

  if (!user) {
    return (
      <section className="v2-empty">
        <h2>Sign in to manage DPDP consent choices.</h2>
        <p>Peer visibility and recruiter discovery both default to OFF until explicitly opted in.</p>
        <div className="v2-actions">
          <Link href="/login?redirect=/account" className="v2-button accent">Sign in</Link>
        </div>
      </section>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setStatus("");
    try {
      await v2Request("account", {
        adult,
        peer,
        recruiter,
        handle: handle.trim().toLowerCase(),
        targetRole: targetRole.trim(),
        skills: skillsRaw.split(",").map((s) => s.trim()).filter(Boolean),
      });
      setStatus("Saved your DPDP consent settings cleanly.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save choices.");
    }
  };

  const handleErase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setStatus("");
    try {
      const res = await v2Request<{ message: string }>("erase", { confirm: eraseText });
      try {
        await user.delete();
      } catch {}
      await signOutCurrentUser();
      setStatus(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erasure request failed.");
    }
  };

  return (
    <div className="v2-grid">
      <form onSubmit={handleSave} className="v2-panel">
        <h2>Consent &amp; Discovery Controls (DPDP 2025)</h2>
        <p>We store zero phone numbers and never send SMS OTPs. Your email is never exposed in public cards or recruiter search.</p>

        <label className="v2-label" htmlFor="acc-handle">Public Handle (`3–30` lowercase letters, digits, hyphens)</label>
        <input id="acc-handle" className="v2-field" required pattern="[a-z0-9-]{3,30}" value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase())} />

        <label className="v2-label" htmlFor="acc-role">Target Engineering Role</label>
        <input id="acc-role" className="v2-field" value={targetRole} onChange={(e) => setTargetRole(e.target.value)} />

        <label className="v2-label" htmlFor="acc-skills">Verified Skills (comma separated)</label>
        <input id="acc-skills" className="v2-field" value={skillsRaw} onChange={(e) => setSkillsRaw(e.target.value)} />

        <label className="v2-check">
          <input type="checkbox" required checked={adult} onChange={(e) => setAdult(e.target.checked)} />
          <span>I confirm I am at least 18 years old (mandatory eligibility gate).</span>
        </label>

        <label className="v2-check">
          <input type="checkbox" checked={peer} onChange={(e) => setPeer(e.target.checked)} />
          <span>Allow peer sharing via public `/u/{handle || "your-handle"}` proof link (non-indexed).</span>
        </label>

        <label className="v2-check">
          <input type="checkbox" checked={recruiter} onChange={(e) => setRecruiter(e.target.checked)} />
          <span>Allow verified recruiters to discover my masked readiness card &amp; send double-opt-in intro requests.</span>
        </label>

        {status && <div className="v2-status">{status}</div>}
        {error && <div className="v2-status v2-error" role="alert">{error}</div>}

        <div className="v2-actions">
          <button type="submit" className="v2-button accent">Save DPDP Preferences</button>
          {peer && /^[a-z0-9-]{3,30}$/.test(handle) && (
            <Link href={`/u/${handle}`} className="v2-button secondary">Preview /u/{handle}</Link>
          )}
        </div>
      </form>

      <form onSubmit={handleErase} className="v2-panel v2-panel-soft">
        <h2>1-Click Data Erasure</h2>
        <p>
          Permanently revokes `/u/[handle]`, purges resumes, GitHub audits, code submissions, search records, and writes an anonymized 1-year security log reference.
        </p>
        <label className="v2-label" htmlFor="erase-confirm">Type `ERASE` to confirm deletion</label>
        <input id="erase-confirm" className="v2-field" value={eraseText} onChange={(e) => setEraseText(e.target.value)} />
        <div className="v2-actions">
          <button type="submit" className="v2-button danger" disabled={eraseText !== "ERASE"}>
            Erase Account &amp; Data
          </button>
        </div>
      </form>
    </div>
  );
}

export function PublicProfile({ handle }: { handle: string }) {
  const [data, setData] = useState<{
    handle: string;
    targetRole: string;
    skills: string[];
    readiness: {
      total: number | null;
      coding: number;
      projects: number;
      resume: number;
      verifiedProblems: number;
      eligibleProjects: number;
      projectList?: Array<{ repo: string; digest: string | null; demo_live: boolean; status: string }>;
    };
  } | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void v2Request<typeof data>(`public/${handle}`)
      .then(setData)
      .catch((e) => setMessage(e.message));
  }, [handle]);

  if (!data) {
    return <section className="v2-panel">{message || "Checking consent-gated profile visibility..."}</section>;
  }

  return (
    <section className="v2-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <span className="v2-tag">{data.targetRole}</span>
          <h2 style={{ marginTop: "4px" }}>@{data.handle}</h2>
        </div>
        <span className="v2-pill ok">Verified Peer Proof</span>
      </div>

      <div className="v2-stat">{data.readiness.total ?? "Not Assessed"}</div>
      <p>
        Coding {data.readiness.coding}/40 · Projects {data.readiness.projects}/40 · Resume Alignment {data.readiness.resume}/20
      </p>
      <p className="v2-note">
        {data.readiness.verifiedProblems} verified DSA problems · {data.readiness.eligibleProjects} audited project(s). This record summarizes verified work, not a hiring prediction. Zero raw emails exposed.
      </p>

      {data.skills?.length > 0 && (
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "12px" }}>
          {data.skills.map((s) => (
            <span key={s} className="v2-pill">{s}</span>
          ))}
        </div>
      )}

      {data.readiness.projectList && data.readiness.projectList.filter((p) => p.status === "complete").length > 0 && (
        <ul className="v2-list" style={{ marginTop: "18px" }}>
          {data.readiness.projectList
            .filter((p) => p.status === "complete")
            .map((p) => (
              <li key={p.repo}>
                <div>
                  <strong>{p.repo}</strong> {p.demo_live && <span className="v2-pill ok">Live 200 OK</span>}
                  {p.digest && <p>{p.digest}</p>}
                </div>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}

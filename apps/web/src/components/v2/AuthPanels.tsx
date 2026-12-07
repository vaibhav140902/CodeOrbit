"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { usePlatformAuth } from "@/lib/auth-context";
import { getFirebaseAuthMessage } from "@/lib/firebase/auth-errors";

export function LoginChoices() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = searchParams.get("redirect");
  const target = redirect && redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/roast";

  const { user, authEnabled, signInWithGoogle, signInWithGithub, signInWithEmail } = usePlatformAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showEmail, setShowEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user) {
      router.replace(target);
    }
  }, [user, router, target]);

  const runAuth = async (fn: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await fn();
      router.replace(target);
    } catch (err) {
      setError(getFirebaseAuthMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="v2-panel v2-narrow">
      <h2>One-click sign in</h2>
      <p>
        Sign in with Google or GitHub (recommended to verify repositories in 1 click). We never send SMS OTPs.
      </p>

      {!authEnabled && (
        <div className="v2-status v2-error">
          Authentication keys are missing in this environment.
        </div>
      )}

      {error && (
        <div className="v2-status v2-error" role="alert">
          {error}
        </div>
      )}

      <div className="v2-actions" style={{ marginTop: "20px" }}>
        <button
          type="button"
          className="v2-button"
          disabled={busy || !authEnabled}
          onClick={() => void runAuth(signInWithGoogle)}
        >
          Continue with Google
        </button>
        <button
          type="button"
          className="v2-button accent"
          disabled={busy || !authEnabled}
          onClick={() => void runAuth(signInWithGithub)}
        >
          Continue with GitHub
        </button>
      </div>

      <div style={{ marginTop: "20px", paddingTop: "16px", borderTop: "1px solid var(--v2-line)" }}>
        <button
          type="button"
          className="v2-button secondary v2-btn-sm"
          onClick={() => setShowEmail((v) => !v)}
        >
          {showEmail ? "Hide email sign in" : "Use email & password instead"}
        </button>

        {showEmail && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAuth(() => signInWithEmail(email, password));
            }}
            style={{ marginTop: "12px" }}
          >
            <label className="v2-label" htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              required
              className="v2-field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <label className="v2-label" htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              required
              className="v2-field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="v2-actions">
              <button type="submit" className="v2-button" disabled={busy}>
                Sign in with email
              </button>
              <Link href="/forgot-password" className="v2-link-muted">
                Forgot password?
              </Link>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

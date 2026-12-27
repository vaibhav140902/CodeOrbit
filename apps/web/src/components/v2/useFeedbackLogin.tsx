"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  EmailAuthProvider, GithubAuthProvider, GoogleAuthProvider,
  reauthenticateWithCredential, reauthenticateWithPopup,
} from "firebase/auth";
import { usePlatformAuth } from "@/lib/auth-context";

const LoginLock = createContext<{ current: boolean } | null>(null);

// Only one tool should consume a sign-in. Clear and account changes remount this scope.
export function FeedbackSession({ children }: { children: ReactNode }) {
  const lock = useRef(false);
  return <LoginLock.Provider value={lock}>{children}</LoginLock.Provider>;
}

export function useFeedbackLogin(setError: (message: string) => void) {
  const { user, signInWithEmail, signInWithGoogle, signInWithGithub } = usePlatformAuth();
  const standalone = useRef(false);
  const lock = useContext(LoginLock) ?? standalone;
  const form = useRef<HTMLFormElement>(null);
  const intent = useRef(false);
  const [phase, setPhase] = useState<"idle" | "signing" | "ready">("idle");
  const [emailOpen, setEmailOpen] = useState(false);
  const pending = phase !== "idle";

  // A 401 can leave the original viewer mounted. Reauthenticate that user
  // instead of signing a different account into a draft that already has an owner.
  function google() {
    return user ? reauthenticateWithPopup(user, new GoogleAuthProvider()) : signInWithGoogle();
  }

  function github() {
    return user ? reauthenticateWithPopup(user, new GithubAuthProvider()) : signInWithGithub();
  }

  function emailLogin(email: string, password: string) {
    return user
      ? reauthenticateWithCredential(user, EmailAuthProvider.credential(email, password))
      : signInWithEmail(email, password);
  }

  function cancelResume() {
    intent.current = false;
    setEmailOpen(false);
  }

  async function begin(signIn: () => Promise<unknown>) {
    if (lock.current) {
      setError("Finish the current sign-in before starting another.");
      return;
    }
    setError("");
    lock.current = true;
    intent.current = true;
    setPhase("signing");
    try {
      await signIn();
      setEmailOpen(false);
      setPhase("ready");
    } catch {
      if (intent.current) setError("Sign-in did not finish. Your draft is still here. Try again.");
      intent.current = false;
      lock.current = false;
      setPhase("idle");
    }
  }

  // Auth notification and sign-in completion may arrive in either order.
  // Consume the intent before dispatch so a rerender cannot repeat the request.
  useEffect(() => {
    if (phase !== "ready" || (intent.current && !user)) return;
    const shouldResume = intent.current;
    intent.current = false;
    lock.current = false;
    setPhase("idle");
    if (shouldResume) form.current?.requestSubmit();
  }, [user, phase, lock]);

  const controls = (
    <div className="v2-panel space-y-3 p-4">
      <p className="text-sm">
        {user ? "Use the same account to retry. Switching accounts clears this draft."
          : "Sign in once to submit this draft for feedback. Your free allowance applies."}
      </p>
      {pending ? <p role="status">Finishing sign-in…</p> : emailOpen ? (
        <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void begin(() => emailLogin(String(fields.get("email")).trim(), String(fields.get("password"))));
        }}>
          <label className="block">Email<input className="v2-input" type="email" name="email" autoComplete="username" required /></label>
          <label className="block">Password<input className="v2-input" type="password" name="password" autoComplete="current-password" required /></label>
          <button className="v2-button accent" type="submit">Sign in</button>
          <button className="v2-button secondary" type="button" onClick={() => setEmailOpen(false)}>Cancel</button>
        </form>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button type="button" className="v2-button secondary v2-btn-sm" onClick={() => void begin(google)}>
            Continue with Google
          </button>
          <button type="button" className="v2-button secondary v2-btn-sm" onClick={() => void begin(github)}>
            Continue with GitHub
          </button>
          <button type="button" className="underline sm:col-span-2" onClick={() => setEmailOpen(true)}>Sign in with email</button>
        </div>
      )}
    </div>
  );

  return { form, pending, controls, intent, cancelResume };
}

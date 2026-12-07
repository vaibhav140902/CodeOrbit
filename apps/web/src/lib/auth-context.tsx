"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  GithubAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type User,
  type IdTokenResult,
} from "firebase/auth";
import type { UserProfile } from "@codeorbit/schema";
import { getFirebaseClientServices } from "./firebase/client";


interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  githubToken: string | null;
  loading: boolean;
  authEnabled: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithGithub: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutCurrentUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

type HydratableUser = Pick<User, "uid" | "email" | "displayName" | "getIdTokenResult">;

const fallbackDisplayName = (email: string | null | undefined) =>
  (email ?? "User").split("@")[0].replace(/[^a-zA-Z0-9-_ ]/g, "").trim() || "User";

const buildFallbackProfile = (currentUser: HydratableUser, tokenResult?: IdTokenResult | null): UserProfile => {
  const isAdmin = tokenResult?.claims?.admin === true || tokenResult?.claims?.role === "admin";
  return {
    uid: currentUser.uid,
    email: currentUser.email ?? "",
    displayName: currentUser.displayName ?? fallbackDisplayName(currentUser.email),
    isAdmin: Boolean(isAdmin),
    locale: "en",
    role:
      tokenResult?.claims?.workspaceRole === "admin" ||
      tokenResult?.claims?.workspaceRole === "recruiter_beta" ||
      tokenResult?.claims?.workspaceRole === "campus_beta"
        ? (tokenResult.claims.workspaceRole as UserProfile["role"])
        : isAdmin
          ? "admin"
          : "user",
  };
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [githubToken, setGithubToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.sessionStorage.getItem("co_v2_gh_token");
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [authEnabled, setAuthEnabled] = useState(true);

  const persistGithubToken = useCallback((token: string | null) => {
    setGithubToken(token);
    if (typeof window === "undefined") return;
    try {
      if (token) window.sessionStorage.setItem("co_v2_gh_token", token);
      else window.sessionStorage.removeItem("co_v2_gh_token");
    } catch {}
  }, []);


  const hydrateProfile = useCallback(async (currentUser: HydratableUser) => {
    const tokenResult = await currentUser.getIdTokenResult().catch(() => null);
    const fallback = buildFallbackProfile(currentUser, tokenResult);
    setProfile(fallback);

    return fallback;
  }, []);

  const refreshProfile = useCallback(async () => {
    const services = await getFirebaseClientServices();
    if (!services?.auth.currentUser) {
      setProfile(null);
      return;
    }

    const currentUser = services.auth.currentUser;
    await hydrateProfile(currentUser);
  }, [hydrateProfile]);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      const services = await getFirebaseClientServices();
      if (!services) {
        setAuthEnabled(false);
        setLoading(false);
        return;
      }

      setAuthEnabled(true);
      unsubscribe = onAuthStateChanged(services.auth, async (currentUser) => {
        setUser(currentUser);

        if (!currentUser) {
          setProfile(null);
          setLoading(false);
          return;
        }

        try {
          await hydrateProfile(currentUser);
        } finally {
          setLoading(false);
        }
      });

      void getRedirectResult(services.auth)
        .then((res) => {
          if (res) {
            const ghCred = GithubAuthProvider.credentialFromResult(res);
            if (ghCred?.accessToken) {
              persistGithubToken(ghCred.accessToken);
            }
          }
        })
        .catch((error) => {
          console.warn("OAuth redirect result unavailable:", error);
        });
    })();

    return () => {
      unsubscribe?.();
    };
  }, [hydrateProfile, persistGithubToken]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      githubToken,
      loading,
      authEnabled,
      signInWithEmail: async (email, password) => {
        const services = await getFirebaseClientServices();
        if (!services) {
          throw new Error("Firebase auth is not configured.");
        }
        await signInWithEmailAndPassword(services.auth, email, password);
      },
      signUpWithEmail: async (email, password, displayName) => {
        const services = await getFirebaseClientServices();
        if (!services) {
          throw new Error("Firebase auth is not configured.");
        }

        const credential = await createUserWithEmailAndPassword(services.auth, email, password);
        await updateProfile(credential.user, { displayName });
        await hydrateProfile(credential.user);
      },
      signInWithGoogle: async () => {
        const services = await getFirebaseClientServices();
        if (!services) {
          throw new Error("Firebase auth is not configured.");
        }

        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });

        try {
          const credential = await signInWithPopup(services.auth, provider);
          await hydrateProfile(credential.user);
        } catch (error) {
          const code =
            typeof error === "object" && error !== null && "code" in error
              ? String((error as { code?: string }).code)
              : "";

          if (code === "auth/popup-blocked" || code === "auth/cancelled-popup-request") {
            await signInWithRedirect(services.auth, provider);
            return;
          }

          throw error;
        }
      },
      signInWithGithub: async () => {
        const services = await getFirebaseClientServices();
        if (!services) {
          throw new Error("Firebase auth is not configured.");
        }

        const provider = new GithubAuthProvider();
        provider.addScope("read:user");
        provider.addScope("public_repo");

        try {
          const credential = await signInWithPopup(services.auth, provider);
          const ghCred = GithubAuthProvider.credentialFromResult(credential);
          if (ghCred?.accessToken) {
            persistGithubToken(ghCred.accessToken);
          }
          await hydrateProfile(credential.user);
        } catch (error) {
          const code =
            typeof error === "object" && error !== null && "code" in error
              ? String((error as { code?: string }).code)
              : "";

          if (code === "auth/popup-blocked" || code === "auth/cancelled-popup-request") {
            await signInWithRedirect(services.auth, provider);
            return;
          }

          throw error;
        }
      },
      sendPasswordReset: async (email: string) => {
        const services = await getFirebaseClientServices();
        if (!services) {
          throw new Error("Firebase auth is not configured.");
        }
        await sendPasswordResetEmail(services.auth, email);
      },
      signOutCurrentUser: async () => {
        persistGithubToken(null);
        const services = await getFirebaseClientServices();
        if (!services) {
          return;
        }
        await signOut(services.auth);
      },
      refreshProfile,
    }),
    [authEnabled, githubToken, hydrateProfile, loading, persistGithubToken, profile, refreshProfile, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const usePlatformAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("usePlatformAuth must be used within AuthProvider.");
  }
  return context;
};

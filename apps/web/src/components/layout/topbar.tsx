"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { usePlatformAuth } from "@/lib/auth-context";

const STUDENT_TABS = [
  { href: "/roast", label: "Resume" },
  { href: "/practice", label: "Practice" },
  { href: "/readiness", label: "Readiness" },
  { href: "/compete", label: "Compete" },
] as const;

export function Topbar() {
  const pathname = usePathname() || "/";
  const { user, profile, signOutCurrentUser } = usePlatformAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [menuOpen]);

  const isRecruiterRoute = pathname.startsWith("/recruiters");
  const isLandingGuest = pathname === "/" && !user;

  if (isRecruiterRoute) {
    return (
      <header className="v2-header">
        <div className="v2-header-inner">
          <div className="v2-brand-wrap">
            <Link href="/recruiters" className="v2-brand">
              Code<span>Orbit</span>
            </Link>
            <span className="v2-badge-soft">For Recruiters</span>
          </div>
          <div className="v2-account">
            <Link href="/" className="v2-link-muted">
              Student Roaster
            </Link>
            {user ? (
              <button
                type="button"
                className="v2-avatar-btn"
                onClick={() => void signOutCurrentUser()}
              >
                Sign out
              </button>
            ) : (
              <Link href="/login?redirect=/recruiters" className="v2-button ghost v2-btn-sm">
                Recruiter Sign in
              </Link>
            )}
          </div>
        </div>
      </header>
    );
  }

  const initial = (profile?.displayName || user?.email || "C").slice(0, 1).toUpperCase();

  return (
    <header className="v2-header">
      <div className="v2-header-inner">
        <Link href="/" className="v2-brand">
          Code<span>Orbit</span>
        </Link>

        {!isLandingGuest && (
          <nav className="v2-nav" aria-label="Primary student navigation">
            {STUDENT_TABS.map((item) => {
              const active =
                pathname === item.href ||
                (item.href === "/practice" && pathname.startsWith("/problems"));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="v2-account" ref={menuRef}>
          {isLandingGuest && (
            <Link href="/recruiters" className="v2-link-muted">
              For Recruiters
            </Link>
          )}
          {!user ? (
            <Link href="/login" className="v2-button ghost v2-btn-sm">
              Sign in
            </Link>
          ) : (
            <div className="v2-avatar-wrap">
              <button
                type="button"
                className="v2-avatar-btn"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <span className="v2-avatar-dot" aria-hidden="true">
                  {initial}
                </span>
                <span className="v2-avatar-label">
                  {profile?.displayName?.split(" ")[0] || "Account"}
                </span>
                <span aria-hidden="true" className="v2-caret">
                  ▾
                </span>
              </button>

              {menuOpen && (
                <div className="v2-menu" role="menu" aria-label="Account menu">
                  <Link href="/account" role="menuitem" className="v2-menu-item">
                    Privacy &amp; DPDP Consent
                  </Link>
                  <Link href="/pricing" role="menuitem" className="v2-menu-item">
                    UPI Passes &amp; Billing
                  </Link>
                  <Link href="/recruiters" role="menuitem" className="v2-menu-item">
                    Recruiter Desk
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="v2-menu-item v2-menu-danger"
                    onClick={() => {
                      setMenuOpen(false);
                      void signOutCurrentUser();
                    }}
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

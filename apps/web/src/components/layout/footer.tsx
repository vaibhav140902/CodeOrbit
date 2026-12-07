import Link from "next/link";

export function Footer() {
  return (
    <footer className="v2-footer">
      <span>CodeOrbit · Verifiable placement engineering · India 2026</span>
      <nav aria-label="Footer navigation">
        <Link href="/roast">Roast</Link>
        <Link href="/practice">Practice</Link>
        <Link href="/pricing">Passes</Link>
        <Link href="/campus-drive">Campus drives</Link>
        <Link href="/recruiters">For recruiters</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </nav>
    </footer>
  );
}

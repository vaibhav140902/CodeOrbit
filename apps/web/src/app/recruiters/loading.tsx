export default function Loading() {
  return (
    <main className="v2-page" aria-label="Loading Recruiter Workspace" aria-busy="true">
      <div className="v2-skeleton v2-skeleton-eyebrow" />
      <div className="v2-skeleton v2-skeleton-title" />
      <div className="v2-skeleton" style={{ height: "220px" }} />
      <div className="v2-skeleton" style={{ height: "180px" }} />
    </main>
  );
}

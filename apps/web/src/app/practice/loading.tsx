export default function Loading() {
  return (
    <main className="v2-page" aria-label="Loading Practice Workspace" aria-busy="true">
      <div className="v2-skeleton v2-skeleton-eyebrow" />
      <div className="v2-skeleton v2-skeleton-title" />
      <div className="v2-skeleton" style={{ height: "64px" }} />
      <div className="v2-grid" style={{ marginTop: "24px" }}>
        <div className="v2-skeleton" style={{ height: "340px" }} />
        <div className="v2-skeleton" style={{ height: "340px" }} />
      </div>
    </main>
  );
}

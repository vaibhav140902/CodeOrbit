export default function Loading() {
  return (
    <main className="v2-page" aria-label="Loading Resume Roaster" aria-busy="true">
      <div className="v2-skeleton v2-skeleton-eyebrow" />
      <div className="v2-skeleton v2-skeleton-title" />
      <div className="v2-grid" style={{ marginTop: "32px" }}>
        <div className="v2-skeleton" style={{ height: "280px" }} />
        <div className="v2-skeleton" style={{ height: "280px" }} />
      </div>
    </main>
  );
}

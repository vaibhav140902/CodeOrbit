export default function Loading() {
  return (
    <main className="v2-page" aria-label="Loading Verified Readiness" aria-busy="true">
      <div className="v2-skeleton v2-skeleton-eyebrow" />
      <div className="v2-skeleton v2-skeleton-title" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "18px", marginTop: "24px" }}>
        <div className="v2-skeleton" style={{ height: "130px" }} />
        <div className="v2-skeleton" style={{ height: "130px" }} />
        <div className="v2-skeleton" style={{ height: "130px" }} />
      </div>
      <div className="v2-skeleton" style={{ height: "260px", marginTop: "24px" }} />
    </main>
  );
}

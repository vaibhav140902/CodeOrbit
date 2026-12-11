export default function DashboardLoading() {
  return (
    <div className="v2-page" aria-label="Loading Dashboard" aria-busy="true">
      <div className="v2-skeleton v2-skeleton-eyebrow" />
      <div className="v2-skeleton v2-skeleton-title" />
      <div className="v2-grid-3" style={{ marginTop: "24px" }}>
        <div className="v2-skeleton" style={{ height: "120px" }} />
        <div className="v2-skeleton" style={{ height: "120px" }} />
        <div className="v2-skeleton" style={{ height: "120px" }} />
      </div>
      <div className="v2-skeleton" style={{ height: "280px", marginTop: "24px" }} />
    </div>
  );
}

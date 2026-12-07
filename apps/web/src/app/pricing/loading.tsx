export default function Loading() {
  return (
    <main className="v2-page" aria-label="Loading Passes" aria-busy="true">
      <div className="v2-skeleton v2-skeleton-title" />
      <div className="v2-skeleton" style={{ height: "320px" }} />
    </main>
  );
}

export default function Loading() {
  return (
    <main className="v2-page" aria-label="Loading Account" aria-busy="true">
      <div className="v2-skeleton v2-skeleton-title" />
      <div className="v2-skeleton" style={{ height: "280px" }} />
    </main>
  );
}

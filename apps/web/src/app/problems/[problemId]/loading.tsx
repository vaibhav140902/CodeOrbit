export default function ProblemWorkspaceLoading() {
  return (
    <div className="min-h-[calc(100vh-56px)] w-full max-w-[1800px] mx-auto px-4 sm:px-6 py-4 bg-[#FAF9F6]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-[#E6E3DC] pb-3">
        <div className="flex items-center gap-3">
          <div className="h-5 w-40 rounded-lg bg-[#F4F2EC]" />
          <div className="h-5 w-16 rounded-full bg-[#F4F2EC]" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 rounded-lg bg-[#F4F2EC]" />
          <div className="h-9 w-28 rounded-lg bg-[#F4F2EC]" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-start">
        <div className="xl:col-span-5 v2-skeleton" style={{ height: "540px", margin: 0 }} />
        <div className="xl:col-span-7 space-y-4">
          <div className="v2-skeleton" style={{ height: "380px", margin: 0 }} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="v2-skeleton" style={{ height: "144px", margin: 0 }} />
            <div className="v2-skeleton" style={{ height: "144px", margin: 0 }} />
          </div>
        </div>
      </div>
    </div>
  );
}

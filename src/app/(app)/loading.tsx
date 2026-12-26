/** Shown at once on every page change, because the free database can take a moment to answer. */
export default function Loading() {
  return (
    <div className="page" role="status">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="max-w-3xl">
        <div className="working-dot h-9 w-56 rounded-xl bg-line" />
        <div className="mt-6 divide-y divide-line rounded-2xl bg-card px-5">
          {["w-40", "w-52", "w-36", "w-48"].map((width) => (
            <div key={width} className="space-y-2 py-5">
              <div className={`h-5 rounded-md bg-brand-soft ${width}`} />
              <div className="h-4 w-28 rounded-md bg-paper" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Placeholder shown while a page loads. Fades in after a beat so quick loads don't flash it. */
export function PageSkeleton() {
  return (
    <div data-skeleton role="status" className="skeleton-in space-y-6">
      <span className="sr-only">Loading…</span>
      <div className="animate-pulse space-y-6 motion-reduce:animate-none" aria-hidden>
        <div className="space-y-3">
          <div className="h-7 w-56 max-w-full rounded-lg bg-stone-200" />
          <div className="h-4 w-80 max-w-full rounded bg-stone-200" />
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card overflow-hidden">
              <div className="aspect-[16/10] bg-stone-200" />
              <div className="space-y-3 p-4">
                <div className="h-4 w-2/3 rounded bg-stone-200" />
                <div className="h-3 w-1/3 rounded bg-stone-200" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

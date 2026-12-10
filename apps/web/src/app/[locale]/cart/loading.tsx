export default function CartLoading() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6" aria-busy>
      <div className="mb-4 h-8 w-48 animate-pulse rounded-md bg-muted" />
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-lg bg-surface" />
          ))}
        </div>
        <div className="h-48 animate-pulse rounded-lg bg-surface" />
      </div>
    </div>
  );
}

/** The brass tiffin that holds a cart. Each child is one tier. */
export function Tiffin({ title, note, base, children }: { title: string; note?: React.ReactNode; base?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div aria-hidden className="tiffin-handle" />
      <div className="tiffin-tier rounded-t-3xl text-center">
        <h2 className="font-display text-xl leading-tight font-bold">{title}</h2>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      {children}
      {base && <div className="mt-1 rounded-t-xl rounded-b-3xl bg-sun px-5 py-4 text-ink">{base}</div>}
    </div>
  );
}

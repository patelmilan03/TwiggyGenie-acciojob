/** A message in place of a page, beside the app's own menu. */
export function AppNotice({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="page">
      <h1 className="page-title">{title}</h1>
      <p className="mt-3 max-w-lg text-lg text-muted">{text}</p>
      <div className="mt-6 flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

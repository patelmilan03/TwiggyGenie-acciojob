import Link from "next/link";

/** A tiffin with a lamp's spark. The colour of the name comes from where it is placed. */
export function Wordmark({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} aria-label="Twiggy Genie" className="flex min-h-11 w-fit items-center gap-2.5 font-display text-2xl leading-none font-bold">
      <svg viewBox="0 0 32 32" className="size-9 shrink-0" aria-hidden>
        <path d="M11 9V7a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v2" fill="none" stroke="var(--color-rim)" strokeWidth="2.4" />
        <path d="M5 13a4 4 0 0 1 4-4h14a4 4 0 0 1 4 4v2H5Z" fill="var(--color-metal)" />
        <rect x="5" y="16" width="22" height="5.5" rx="1.5" fill="var(--color-metal)" />
        <path d="M5 22.5h22V25a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4Z" fill="var(--color-sun)" />
      </svg>
      <span className={compact ? "max-lg:sr-only" : ""}>Twiggy Genie</span>
    </Link>
  );
}

import Link from "next/link";

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex min-h-11 items-center gap-2 font-display text-xl font-extrabold tracking-tight">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <rect width="32" height="32" rx="9" fill="#0b6b43" />
        <path d="M16 25V13" stroke="#ffb31a" strokeWidth="3" strokeLinecap="round" />
        <path d="M16 15c0-5 3-8 8-8 0 5-3 8-8 8Z" fill="#ffb31a" />
        <path d="M16 20c0-4-3-7-8-7 0 4 3 7 8 7Z" fill="#fff" />
      </svg>
      Twiggy Genie
    </Link>
  );
}

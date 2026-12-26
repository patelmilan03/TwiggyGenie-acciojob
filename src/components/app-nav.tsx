"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/chat", text: "Genie" },
  { href: "/restaurants", text: "Restaurants" },
  { href: "/orders", text: "Orders" },
  { href: "/profile", text: "Profile" },
];

export function AppNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex overflow-x-auto [scrollbar-width:none] lg:flex-col lg:gap-1.5">
      {LINKS.map(({ href, text }) => (
        <Link
          key={href}
          href={href}
          aria-current={path.startsWith(href) ? "page" : undefined}
          className="flex min-h-11 items-center rounded-xl px-1.5 text-[0.9375rem] font-medium min-[400px]:px-2.5 sm:text-base text-white hover:bg-brand-deep focus-visible:-outline-offset-2 focus-visible:outline-white aria-[current=page]:bg-card aria-[current=page]:font-semibold aria-[current=page]:text-brand sm:px-4 lg:text-lg"
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}

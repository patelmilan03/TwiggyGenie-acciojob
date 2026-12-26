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
    <nav aria-label="Main" className="-mx-1 flex overflow-x-auto [scrollbar-width:none]">
      {LINKS.map(({ href, text }) => (
        <Link
          key={href}
          href={href}
          aria-current={path.startsWith(href) ? "page" : undefined}
          className="flex min-h-11 items-center rounded-lg px-2 font-medium text-muted hover:text-ink sm:px-3 aria-[current=page]:bg-leaf-soft aria-[current=page]:text-leaf-deep"
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}

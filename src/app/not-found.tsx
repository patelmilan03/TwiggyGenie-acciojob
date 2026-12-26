import type { Metadata } from "next";
import Link from "next/link";
import { NoticePage } from "@/components/notice-page";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <NoticePage title="That’s not on the menu." text="This page doesn't exist, or the link has a mistake in it.">
      <Link href="/chat" className="btn-primary min-h-13 px-6 text-lg">
        Ask Genie
      </Link>
      <Link href="/restaurants" className="btn min-h-13 border border-white px-6 text-lg text-white hover:bg-brand-deep">
        See restaurants
      </Link>
    </NoticePage>
  );
}

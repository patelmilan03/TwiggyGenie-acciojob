import Link from "next/link";
import { AppNotice } from "@/components/app-notice";

export default function NotFound() {
  return (
    <AppNotice title="That’s not on the menu." text="This page doesn't exist, or the link has a mistake in it.">
      <Link href="/chat" className="btn-brand">
        Ask Genie
      </Link>
      <Link href="/restaurants" className="btn-quiet">
        See restaurants
      </Link>
    </AppNotice>
  );
}

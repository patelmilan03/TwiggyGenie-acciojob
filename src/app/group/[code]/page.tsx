import type { Metadata } from "next";
import Link from "next/link";
import { GuestMenu } from "@/components/group/guest-loader";
import { Wordmark } from "@/components/wordmark";
import { groupMenu, viewGroup } from "@/lib/commerce/group";
import { CommerceError } from "@/lib/errors";

export const metadata: Metadata = { title: "Group order", robots: { index: false } };

export default async function GroupPage({ params }: PageProps<"/group/[code]">) {
  const { code } = await params;
  const group = await viewGroup(code).catch((error: unknown) => {
    if (error instanceof CommerceError && error.code === "NOT_FOUND") return null;
    throw error;
  });
  return (
    <>
      <header className="bg-brand px-4 py-3 text-white">
        <div className="mx-auto max-w-2xl">
          <Wordmark />
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        {group?.open ? (
          <GuestMenu initial={group} menu={await groupMenu(code)} />
        ) : (
          <div className="space-y-4">
            <h1 className="page-title">{group ? "This group order is closed" : "This link isn't valid"}</h1>
            <p className="text-muted">
              {group ? `${group.host_name} has placed the order, or the link has expired.` : "Ask your friend to send the link again."}
            </p>
            <Link href="/" className="btn-quiet">
              Go to Twiggy Genie
            </Link>
          </div>
        )}
      </main>
    </>
  );
}

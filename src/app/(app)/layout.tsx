import Link from "next/link";
import { redirect } from "next/navigation";
import { AppNav } from "@/components/app-nav";
import { label, rupees } from "@/components/format";
import { DIET_TEXT } from "@/components/profile-fields";
import { Wordmark } from "@/components/wordmark";
import { currentUser } from "@/lib/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-1 bg-brand px-2.5 py-1.5 text-white lg:h-dvh lg:flex-col lg:items-stretch lg:justify-start lg:gap-8 lg:px-4 lg:py-6">
        <div className="lg:px-2">
          <Wordmark href="/chat" compact />
        </div>
        <AppNav />
        <Link href="/profile" className="mt-auto rounded-xl px-4 py-2 text-white hover:bg-brand-deep max-lg:hidden">
          <span className="block font-semibold">{DIET_TEXT[user.diet]}</span>
          {user.allergens.length > 0 && <span className="block">No {user.allergens.map(label).join(", ")}</span>}
          <span className="block">{user.budget === null ? "No budget limit" : `Budget ${rupees(user.budget)}`}</span>
        </Link>
      </header>
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}

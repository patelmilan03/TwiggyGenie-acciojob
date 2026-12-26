import { redirect } from "next/navigation";
import { AppNav } from "@/components/app-nav";
import { Wordmark } from "@/components/wordmark";
import { currentUser } from "@/lib/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  if (!(await currentUser())) redirect("/login");
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-paper">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 py-1.5">
          <Wordmark href="/chat" />
          <AppNav />
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
    </>
  );
}

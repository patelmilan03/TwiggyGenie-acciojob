import { Wordmark } from "@/components/wordmark";

/** A whole page with one message, for a wrong address or a failure. */
export function NoticePage({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-brand text-white">
      <header className="mx-auto w-full max-w-6xl px-4 py-5">
        <Wordmark />
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 pt-10 pb-16 lg:pt-20">
        <h1 className="text-5xl leading-none font-bold sm:text-7xl">{title}</h1>
        <p className="mt-6 max-w-lg text-xl">{text}</p>
        <div className="mt-8 flex flex-wrap gap-3">{children}</div>
      </main>
    </div>
  );
}

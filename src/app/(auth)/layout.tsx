import { Wordmark } from "@/components/wordmark";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[2fr_3fr]">
      <header className="bg-brand px-4 py-3 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between lg:p-12">
        <Wordmark />
        <p className="max-w-md font-display text-5xl leading-[1.05] font-bold text-balance max-lg:hidden">Your diet, allergies and budget come along with every order.</p>
      </header>
      <main className="mx-auto w-full max-w-lg px-4 py-10 lg:py-16">{children}</main>
    </div>
  );
}

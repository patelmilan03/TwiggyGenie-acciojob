import { Wordmark } from "@/components/wordmark";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-6">
      <Wordmark />
      <main className="mt-8 pb-12">{children}</main>
    </div>
  );
}

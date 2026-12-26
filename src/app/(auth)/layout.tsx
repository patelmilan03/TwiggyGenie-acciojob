import { rupees } from "@/components/format";
import { Tiffin } from "@/components/tiffin";
import { Wordmark } from "@/components/wordmark";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[2fr_3fr]">
      <header className="bg-brand px-4 py-3 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:px-12 lg:pt-10 lg:pb-0">
        <Wordmark />
        <p className="mt-3 max-w-md pb-3 font-display text-2xl leading-tight font-bold text-balance lg:mt-[8vh] lg:pb-8 lg:text-5xl lg:leading-[1.05]">
          Your diet, allergies and budget come along with every order.
        </p>
        <div className="mt-auto w-full max-w-md text-ink max-lg:hidden [@media(max-height:640px)]:hidden" aria-hidden>
          <Tiffin title="Every order" stacking base={<Line name="Your budget" value={rupees(500)} />}>
            <div className="tiffin-tier mt-1 py-4">
              <Line name="Your diet" value="Vegetarian" />
            </div>
            <div className="tiffin-tier mt-1 py-4">
              <Line name="Your allergies" value="No peanuts" />
            </div>
          </Tiffin>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-col px-4 py-10 lg:py-16">{children}</main>
    </div>
  );
}

function Line({ name, value }: { name: string; value: string }) {
  return (
    <p className="flex items-baseline justify-between gap-4 text-lg">
      <span>{name}</span>
      <span className="font-semibold">{value}</span>
    </p>
  );
}

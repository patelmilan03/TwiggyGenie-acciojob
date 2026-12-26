import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoButton } from "@/components/demo-button";
import { Tiffin } from "@/components/tiffin";
import { VegMark } from "@/components/veg-mark";
import { Wordmark } from "@/components/wordmark";
import { currentUser } from "@/lib/session";

const RULES = [
  ["Your allergies are a hard stop", "A dish with something you're allergic to can't go in the cart, however nicely anyone asks."],
  ["Your budget holds", "Genie won't go over it unless you raise it yourself. Above ₹2,000, it asks you twice."],
  ["Nothing is ordered without a yes", "You see the dishes, the total and the delivery time first. Then you decide."],
];

export default async function Home() {
  if (await currentUser()) redirect("/chat");
  return (
    <>
      <header className="bg-brand text-white">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5">
          <Wordmark />
          <Link href="/login" className="btn px-4 text-white hover:bg-brand-deep">
            Log in
          </Link>
        </div>
      </header>
      <main>
        <div className="bg-brand text-white">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-10 pb-16 lg:grid-cols-[1.2fr_1fr] lg:pt-16 lg:pb-24">
            <div>
              <h1 className="text-5xl leading-none font-bold sm:text-7xl">Say what you’re craving. Dinner’s sorted.</h1>
              <p className="mt-6 max-w-lg text-xl">
                Genie finds the dish, fills the cart and tracks the delivery, in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.
              </p>
              <div className="mt-8 flex flex-wrap gap-3 max-sm:flex-col">
                <Link href="/signup" className="btn-primary min-h-13 px-6 text-lg">
                  Create an account
                </Link>
                <DemoButton className="btn min-h-13 border border-white px-6 text-lg text-white hover:bg-brand-deep" />
              </div>
            </div>
            <ExampleChat />
          </div>
        </div>
        <ul className="mx-auto w-full max-w-6xl divide-y divide-line px-4 py-8 lg:py-14">
          {RULES.map(([title, text]) => (
            <li key={title} className="grid gap-x-12 gap-y-2 py-8 lg:grid-cols-[1.2fr_1fr] lg:items-baseline">
              <h2 className="text-3xl leading-tight font-bold sm:text-4xl">{title}</h2>
              <p className="max-w-lg text-lg text-muted">{text}</p>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

function ExampleChat() {
  return (
    <figure className="mx-auto w-full max-w-sm">
      <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-card px-4 py-2.5 text-lg text-ink">
        something spicy under 300, no peanuts, I&apos;m vegetarian
      </p>
      <div className="mt-6 text-ink">
        <Tiffin
          title="Tadka Cafe 73"
          note="About 24 minutes away"
          base={
            <p className="flex items-baseline justify-between font-semibold">
              <span>Total</span>
              <span className="font-display text-3xl leading-none font-bold">₹272</span>
            </p>
          }
        >
          <p className="tiffin-tier tier-settle mt-1 flex items-center gap-2 py-5 text-lg font-semibold">
            <VegMark type="veg" /> Kadai Paneer
            <span className="ml-auto">₹272</span>
          </p>
        </Tiffin>
      </div>
      <figcaption className="mt-3 text-center text-sm">An example order</figcaption>
    </figure>
  );
}

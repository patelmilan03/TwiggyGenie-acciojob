import Link from "next/link";
import { redirect } from "next/navigation";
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
      <div className="bg-brand text-white">
        <div className="mx-auto w-full max-w-6xl px-4">
          <header className="flex items-center justify-between gap-4 py-5">
            <Wordmark />
            <Link href="/login" className="btn px-4 text-white hover:bg-brand-deep">
              Log in
            </Link>
          </header>
          <main className="grid items-center gap-12 pt-10 pb-16 lg:grid-cols-[1.2fr_1fr] lg:pt-16 lg:pb-24">
            <div>
              <h1 className="text-5xl leading-none font-bold sm:text-7xl">Say what you&apos;re craving. Dinner&apos;s sorted.</h1>
              <p className="mt-6 max-w-lg text-xl">
                Genie finds the dish, fills the cart and tracks the delivery, in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="btn-primary min-h-13 px-6 text-lg">
                  Create an account
                </Link>
                <Link href="/login" className="btn min-h-13 border border-white px-6 text-lg text-white hover:bg-brand-deep">
                  Try the demo account
                </Link>
              </div>
            </div>
            <ExampleChat />
          </main>
        </div>
      </div>
      <ul className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-14 md:grid-cols-3">
        {RULES.map(([title, text]) => (
          <li key={title}>
            <h2 className="text-2xl leading-tight font-bold">{title}</h2>
            <p className="mt-2 text-lg text-muted">{text}</p>
          </li>
        ))}
      </ul>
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
          title="Chaat Hub 1"
          note="About 26 minutes away"
          base={
            <p className="flex items-baseline justify-between font-semibold">
              <span>Total</span>
              <span className="font-display text-3xl leading-none font-bold">₹240</span>
            </p>
          }
        >
          <p className="tiffin-tier mt-1 flex items-center gap-2 py-5 text-lg font-semibold">
            <VegMark type="veg" /> Chilli Paneer Dosa
            <span className="ml-auto">₹240</span>
          </p>
        </Tiffin>
      </div>
      <figcaption className="mt-3 text-center text-sm">An example order</figcaption>
    </figure>
  );
}

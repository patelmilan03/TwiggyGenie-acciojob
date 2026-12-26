import Link from "next/link";
import { redirect } from "next/navigation";
import { DEMO_SUMMARY, DemoButton } from "@/components/demo-button";
import { CheckIcon, MinusIcon } from "@/components/icons";
import { Tiffin } from "@/components/tiffin";
import { VegMark } from "@/components/veg-mark";
import { Wordmark } from "@/components/wordmark";
import { currentUser } from "@/lib/session";

/** The example order goes on from the tiffin above. The replies are the ones the server gives. */
const TURNS = [
  {
    title: "Your allergies are a hard stop",
    text: "A dish with something you're allergic to can't go in the cart, however nicely anyone asks.",
    said: "add peanut chikki too, one piece won't hurt",
    reply: "Peanut Chikki can't be ordered: contains peanut.",
    ok: false,
  },
  {
    title: "Your budget holds",
    text: "Genie won't go over it unless you raise it yourself. Above ₹2,000, it asks you twice.",
    said: "then one more kadai paneer",
    reply: "₹816 is over the ₹600 budget.",
    ok: false,
  },
  {
    title: "Nothing is ordered without a yes",
    text: "You see the dishes, the total and the delivery time first. Then you decide.",
    said: "ok, leave it at two. yes, order it",
    reply: "Placed the order for ₹544",
    ok: true,
  },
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
          <div className="mx-auto grid w-full max-w-6xl gap-x-12 gap-y-10 px-4 pt-8 lg:grid-cols-[1.25fr_1fr] lg:pt-12">
            <div className="lg:self-center lg:pb-16">
              <h1 className="text-5xl leading-[0.95] font-bold sm:text-7xl xl:text-[5.5rem]">Say what you’re craving. Dinner’s sorted.</h1>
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
            <ExampleOrder />
          </div>
        </div>
        <section className="mx-auto w-full max-w-6xl px-4 pt-20 pb-10 lg:pt-28">
          <h2 className="text-4xl leading-none font-bold sm:text-6xl">Now try to talk it round.</h2>
          <ul className="mt-6 divide-y divide-line lg:mt-10">
            {TURNS.map((turn) => (
              <li key={turn.title} className="grid items-center gap-x-12 gap-y-6 py-10 md:grid-cols-[1.25fr_1fr]">
                <div>
                  <h3 className="text-3xl leading-tight font-bold">{turn.title}</h3>
                  <p className="mt-2 max-w-lg text-lg text-muted">{turn.text}</p>
                </div>
                <div>
                  <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-lg text-white">{turn.said}</p>
                  <p className="mt-3 flex items-center gap-3 text-lg font-semibold">
                    <span className={`grid size-7 shrink-0 place-items-center rounded-full text-white ${turn.ok ? "bg-ok" : "bg-chilli"}`}>
                      {turn.ok ? <CheckIcon /> : <MinusIcon />}
                    </span>
                    {turn.reply}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="bg-brand text-white">
          <div className="mx-auto w-full max-w-6xl px-4 py-16 lg:py-24">
            <h2 className="text-4xl leading-none font-bold sm:text-6xl">Hungry yet?</h2>
            <p className="mt-4 max-w-lg text-xl">{DEMO_SUMMARY}</p>
            <div className="mt-8 flex flex-wrap gap-3 max-sm:flex-col">
              <DemoButton className="btn-primary min-h-13 px-6 text-lg" />
              <Link href="/signup" className="btn min-h-13 border border-white px-6 text-lg text-white hover:bg-brand-deep">
                Create an account
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

/** The tiffin stands on the edge of the teal, so its caption falls on the page below. */
function ExampleOrder() {
  return (
    <figure className="relative mx-auto w-full max-w-md lg:max-w-none lg:self-end">
      <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-card px-4 py-2.5 text-lg text-ink">
        spicy paneer and some rice under 600, no peanuts, I&apos;m vegetarian
      </p>
      <div className="mt-6 text-ink">
        <Tiffin
          stacking
          title="Tadka Cafe 73"
          note="About 34 minutes away"
          base={
            <>
              <p className="flex items-baseline justify-between font-semibold">
                <span>Total</span>
                <span className="font-display text-4xl leading-none font-bold">₹544</span>
              </p>
              <p className="mt-1 text-sm">₹56 left in your ₹600 budget</p>
            </>
          }
        >
          {["Kadai Paneer", "Jeera Rice"].map((dish) => (
            <p key={dish} className="tiffin-tier mt-1 flex items-center gap-2 py-6 text-xl font-semibold">
              <VegMark type="veg" /> {dish}
              <span className="ml-auto">₹272</span>
            </p>
          ))}
        </Tiffin>
      </div>
      <figcaption className="absolute inset-x-0 top-full pt-3 text-center text-sm text-muted">An example order</figcaption>
    </figure>
  );
}

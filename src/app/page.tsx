import Link from "next/link";
import { redirect } from "next/navigation";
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
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6">
      <header className="flex items-center justify-between gap-4">
        <Wordmark />
        <Link href="/login" className="btn-quiet">
          Log in
        </Link>
      </header>
      <main className="grid flex-1 items-center gap-12 py-12 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="text-5xl leading-[1.02] font-extrabold tracking-tight sm:text-7xl">Say what you&apos;re craving. Dinner&apos;s sorted.</h1>
          <p className="mt-6 max-w-lg text-lg text-muted">
            Genie finds the dish, fills the cart and tracks the delivery, in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn-primary">
              Create an account
            </Link>
            <Link href="/login" className="btn-quiet">
              Try the demo account
            </Link>
          </div>
        </div>
        <ExampleChat />
      </main>
      <ul className="grid gap-6 border-t border-line py-10 md:grid-cols-3">
        {RULES.map(([title, text]) => (
          <li key={title}>
            <h2 className="text-lg font-bold">{title}</h2>
            <p className="mt-1 text-muted">{text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExampleChat() {
  return (
    <figure className="mx-auto w-full max-w-md">
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-leaf px-4 py-2.5 text-white">
        something spicy under 300, no peanuts, I&apos;m vegetarian
      </p>
      <p className="mt-4 max-w-[85%]">Found you a fiery one, and it&apos;s peanut-free. Shall I place it?</p>
      <div className="ticket mt-4 rounded-t-xl px-5 pt-5">
        <p className="flex items-center gap-2 text-lg font-bold">
          <VegMark type="veg" /> 1 × Chilli Paneer Dosa
        </p>
        <p className="mt-3 flex justify-between border-t border-dashed border-line pt-3 text-xl font-bold">
          <span>Total</span>
          <span>₹240</span>
        </p>
        <p className="mt-1 text-sm text-muted">About 26 minutes</p>
      </div>
      <figcaption className="mt-3 text-sm text-muted">An example conversation</figcaption>
    </figure>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "@/components/api";
import { rupees } from "@/components/format";
import { DEMO_LOGIN } from "@/lib/demo";

/** What is in the demo account, from DEMO_LOGIN. */
export const DEMO_SUMMARY = `The demo account is vegetarian, avoids ${DEMO_LOGIN.allergens.join(" and ")}s and has a ${rupees(DEMO_LOGIN.budget)} budget. No sign‑up needed.`;

/** Signs the visitor in to a fresh copy of the demo account and opens the chat. */
export function DemoButton({ className }: { className: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      await api("/api/auth/login", "POST", { email: DEMO_LOGIN.email, password: DEMO_LOGIN.password });
      router.push("/chat");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={start}>
        {busy ? "Opening the demo…" : "Try the demo account"}
      </button>
      {error && (
        <p role="alert" className="mt-3 w-full rounded-xl bg-chilli-soft px-3 py-2 text-chilli">
          {error}
        </p>
      )}
    </>
  );
}

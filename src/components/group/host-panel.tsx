"use client";

import { useEffect, useState } from "react";
import { api, messageOf } from "@/components/api";
import type { GroupView } from "@/lib/commerce/group";
import type { Cart } from "@/lib/contracts";
import { GroupList } from "./group-list";

const REFRESH_MS = 6_000;

/** Lets the host share a link, then shows friends' dishes as they come in. */
export function HostPanel({ restaurantId, onCart }: { restaurantId: string; onCart: (cart: Cart) => void }) {
  const [group, setGroup] = useState<GroupView>();
  const [note, setNote] = useState<string>();
  const code = group?.open ? group.code : undefined;

  useEffect(() => {
    if (!code) return;
    const timer = setInterval(async () => {
      if (document.hidden) return; // don't keep the database awake for a tab nobody is looking at
      try {
        const [next, cart] = await Promise.all([api<GroupView>(`/api/groups/${code}`), api<Cart>("/api/cart")]);
        setGroup(next);
        onCart(cart);
      } catch {
        // Try again on the next tick.
      }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [code, onCart]);

  async function start() {
    setNote(undefined);
    try {
      setGroup(await api<GroupView>("/api/groups", "POST", { restaurant_id: restaurantId }));
    } catch (e) {
      setNote(messageOf(e));
    }
  }

  async function stop() {
    try {
      setGroup(await api<GroupView>(`/api/groups/${code}`, "DELETE"));
      setNote("Sharing stopped. Dishes already added stay in your cart.");
    } catch (e) {
      setNote(messageOf(e));
    }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Link copied. Send it to your friends.");
    } catch {
      setNote("Copying is blocked here. Select the link and copy it yourself.");
    }
  }

  const link = code ? `${window.location.origin}/group/${code}` : "";
  return (
    <section aria-labelledby="group-title" className="rounded-xl border border-line bg-card p-4">
      <h2 id="group-title" className="text-lg font-bold">
        Order with friends
      </h2>
      {!code ? (
        <>
          <p className="mt-1 text-sm text-muted">Share a link and let friends add dishes to this cart. Their dishes follow their own diet and allergies, and you place the order.</p>
          <button type="button" className="btn-quiet mt-3 w-full" onClick={() => void start()}>
            Create a group link
          </button>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm break-all">{link}</p>
          <button type="button" className="btn-quiet mt-3 w-full" onClick={() => void copy(link)}>
            Copy link
          </button>
          <button type="button" className="mt-1 min-h-9 text-sm text-muted underline underline-offset-4" onClick={() => void stop()}>
            Stop sharing
          </button>
          {group && group.items.length > 0 ? <GroupList group={group} /> : <p className="mt-3 text-sm text-muted">Waiting for friends to add dishes…</p>}
        </>
      )}
      {note && (
        <p role="status" className="mt-2 text-sm">
          {note}
        </p>
      )}
    </section>
  );
}

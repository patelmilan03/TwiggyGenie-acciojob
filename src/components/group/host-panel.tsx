"use client";

import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { api, messageOf } from "@/components/api";
import type { GroupStart, GroupView } from "@/lib/commerce/group";
import type { Cart } from "@/lib/contracts";
import { GroupList } from "./group-list";

const REFRESH_MS = 6_000;
const never = () => () => {};

/** The host's open link. Kept outside the card because the chat page shows the card in more than one place. */
export function useHostGroup(initial: GroupView | null, onCart?: (cart: Cart) => void) {
  const [group, setGroup] = useState(initial);
  const [note, setNote] = useState<string>();
  const code = group?.open ? group.code : undefined;

  useEffect(() => {
    if (!code) return;
    const timer = setInterval(async () => {
      if (document.hidden) return; // don't keep the database awake for a tab nobody is looking at
      try {
        const [next, cart] = await Promise.all([api<GroupView>(`/api/groups/${code}`), onCart && api<Cart>("/api/cart")]);
        setGroup(next);
        if (cart) onCart?.(cart);
      } catch {
        // Try again on the next tick.
      }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [code, onCart]);

  async function change(request: () => Promise<GroupView>, done?: string) {
    setNote(undefined);
    try {
      setGroup(await request());
      setNote(done);
    } catch (e) {
      setNote(messageOf(e));
    }
  }

  return {
    group: group?.open ? group : null,
    note,
    setNote,
    start: (restaurantId: string) => change(() => api<GroupView>("/api/groups", "POST", { restaurant_id: restaurantId })),
    stop: () => change(() => api<GroupView>(`/api/groups/${code}`, "DELETE"), "Sharing stopped. Dishes already added stay in your cart."),
  };
}

type PanelProps = {
  host: ReturnType<typeof useHostGroup>;
  /** Where a link can start when neither the page nor the cart settles it. */
  restaurants: GroupStart["restaurants"];
  /** The restaurant of this page or of the cart. A cart holds only one, so the link has to match it. */
  restaurant?: { id: string; name: string } | null;
  /** For pages that don't show the cart. */
  linkToOrder?: boolean;
};

/** Lets the host share a link, then shows friends' dishes as they come in. */
export function HostPanel({ host, restaurants, restaurant, linkToOrder }: PanelProps) {
  const titleId = useId();
  const [picked, setPicked] = useState("");
  const { note, setNote, start, stop } = host;
  const group = host.group && (!restaurant || restaurant.id === host.group.restaurant.id) ? host.group : null;

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Link copied. Send it to your friends.");
    } catch {
      setNote("Copying is blocked here. Select the link and copy it yourself.");
    }
  }

  // Only the browser knows the address, so the server leaves it out.
  const origin = useSyncExternalStore(never, () => window.location.origin, () => "");
  const link = group ? `${origin}/group/${group.code}` : "";
  return (
    <section aria-labelledby={titleId} className="panel">
      <h2 id={titleId} className="text-lg font-bold">
        Order with friends
      </h2>
      {!group ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void start(restaurant?.id ?? picked);
          }}
        >
          <p className="mt-1 text-sm text-muted">
            Share a link and let friends add dishes {restaurant ? `from ${restaurant.name} ` : ""}to your cart. Their dishes follow their own diet and allergies, and you place the order.
          </p>
          {!restaurant && (
            <select aria-label="Restaurant for the group order" className="field-select mt-3 text-base" value={picked} onChange={(event) => setPicked(event.target.value)} required>
              <option value="">Choose a restaurant</option>
              {restaurants.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <button type="submit" className="btn-quiet mt-3 w-full">
            Create a group link
          </button>
        </form>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">Friends with this link can add dishes from {group.restaurant.name}.</p>
          <p className="mt-2 text-sm break-all">{link}</p>
          <button type="button" className="btn-quiet mt-3 w-full" onClick={() => void copy(link)}>
            Copy link
          </button>
          <button type="button" className="mt-1 min-h-11 text-sm text-muted underline" onClick={() => void stop()}>
            Stop sharing
          </button>
          {group.items.length > 0 ? <GroupList group={group} /> : <p className="mt-3 text-sm text-muted">Waiting for friends to add dishes…</p>}
          {linkToOrder && group.items.length > 0 && (
            <Link href="/checkout" className="btn-quiet mt-3 w-full">
              Review order
            </Link>
          )}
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

type CardProps = Omit<PanelProps, "host" | "restaurants"> & { start: GroupStart; onCart?: (cart: Cart) => void };

/** The card with its own state, for a page that shows it once. */
export function HostCard({ start, onCart, ...panel }: CardProps) {
  return <HostPanel host={useHostGroup(start.group, onCart)} restaurants={start.restaurants} {...panel} />;
}

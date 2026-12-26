import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { indianTime, rupees, STATUS_TEXT } from "@/components/format";
import { listOrders } from "@/lib/commerce/orders";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const orders = await listOrders(user.id);
  return (
    <div className="page">
      <div className="max-w-3xl">
        <h1 className="page-title">Your orders</h1>
        {orders.length === 0 ? (
          <div className="mt-6 space-y-4">
            <p className="text-muted">You haven&apos;t ordered yet.</p>
            <Link href="/chat" className="btn-primary">
              Ask Genie for something good
            </Link>
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-line rounded-2xl bg-card px-5">
            {orders.map((order) => (
              <li key={order.order_id}>
                <Link href={`/orders/${order.order_id}`} className="flex justify-between gap-4 py-4 hover:text-brand">
                  <span className="min-w-0">
                    <span className="block font-display text-xl font-bold">{order.restaurant.name}</span>
                    <span className="block text-muted">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}</span>
                    <time dateTime={order.placed_at} className="text-sm text-muted">
                      {indianTime(order.placed_at)}
                    </time>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-semibold tabular-nums">{rupees(order.total)}</span>
                    <span className="text-sm text-muted">{STATUS_TEXT[order.status]}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

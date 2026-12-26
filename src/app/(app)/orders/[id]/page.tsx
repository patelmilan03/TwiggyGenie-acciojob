import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { rupees } from "@/components/format";
import { OrderTracker } from "@/components/order-tracker";
import { getOrder } from "@/lib/commerce/orders";
import { CommerceError } from "@/lib/errors";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Track order" };

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const order = await getOrder(user.id, id).catch((error: unknown) => {
    if (error instanceof CommerceError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-8">
      <h1 className="text-4xl font-extrabold tracking-tight">Track your order</h1>
      <OrderTracker initial={order} linked={false} />
      <h2 className="mt-8 text-xl font-bold">What you ordered</h2>
      <ul className="mt-2 space-y-1">
        {order.items.map((item) => (
          <li key={item.dish_id} className="flex justify-between gap-4">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="tabular-nums">{rupees(item.line_total)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-muted">Delivering to {order.address}</p>
    </div>
  );
}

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
    <div className="page">
      <h1 className="page-title">Track your order</h1>
      <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,30rem)_20rem]">
        <OrderTracker initial={order} linked={false} />
        <section>
          <h2 className="text-xl font-bold">What you ordered</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {order.items.map((item) => (
              <li key={item.dish_id} className="flex justify-between gap-4 py-2.5">
                <span>
                  {item.quantity} × {item.name}
                </span>
                <span className="tabular-nums">{rupees(item.line_total)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-muted">Delivering to {order.address}</p>
        </section>
      </div>
    </div>
  );
}

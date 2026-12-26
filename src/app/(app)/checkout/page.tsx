import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Checkout } from "@/components/checkout";
import { viewCart } from "@/lib/commerce/cart";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Review order" };

export default async function CheckoutPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return <Checkout initialCart={await viewCart(user)} address={user.address} />;
}

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MenuView } from "@/components/menu-view";
import { viewCart } from "@/lib/commerce/cart";
import { groupStart } from "@/lib/commerce/group";
import { getMenu } from "@/lib/commerce/search";
import { CommerceError } from "@/lib/errors";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Menu" };

export default async function MenuPage({ params }: PageProps<"/restaurants/[id]">) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const [menu, cart, group] = await Promise.all([
    getMenu(user, id.toUpperCase()).catch((error: unknown) => {
      if (error instanceof CommerceError && error.code === "NOT_FOUND") notFound();
      throw error;
    }),
    viewCart(user),
    groupStart(user),
  ]);
  return <MenuView menu={menu} diet={user.diet} initialCart={cart} sameCity={menu.restaurant.city === user.city} groupStart={group} />;
}

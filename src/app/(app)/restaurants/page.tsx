import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DishRow } from "@/components/dish-row";
import { Rating } from "@/components/icons";
import { listRestaurants } from "@/lib/commerce/browse";
import { searchRestaurants } from "@/lib/commerce/search";
import type { SearchInput } from "@/lib/contracts";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Restaurants" };

const FILTERS = [
  {
    name: "max_price",
    text: "Price",
    any: "Any price",
    options: [
      ["150", "Up to ₹150"],
      ["300", "Up to ₹300"],
      ["500", "Up to ₹500"],
    ],
  },
  {
    name: "max_eta_minutes",
    text: "Delivery time",
    any: "Any time",
    options: [
      ["30", "Within 30 min"],
      ["45", "Within 45 min"],
    ],
  },
  {
    name: "min_rating",
    text: "Rating",
    any: "Any rating",
    options: [
      ["3.5", "3.5 and up"],
      ["4", "4 and up"],
      ["4.5", "4.5 and up"],
    ],
  },
] as const;

export default async function RestaurantsPage({ searchParams }: PageProps<"/restaurants">) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? params[key].trim().slice(0, 100) : "");
  const number = (key: string) => (Number(text(key)) > 0 ? Number(text(key)) : undefined);

  const search: SearchInput = {
    query: text("query") || undefined,
    max_price: number("max_price"),
    max_eta_minutes: number("max_eta_minutes"),
    min_rating: number("min_rating"),
  };
  const searching = Object.values(search).some((value) => value !== undefined);

  return (
    <div className="page">
      <div className="max-w-4xl">
        <h1 className="page-title">Restaurants in {user.city}</h1>
        <form className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-[1fr_auto_auto_auto_auto]" role="search">
          <label className="max-sm:col-span-2">
            <span className="sr-only">Dish, cuisine or restaurant</span>
            <input name="query" className="field" placeholder="Dish, cuisine or restaurant" defaultValue={search.query} />
          </label>
          {FILTERS.map(({ name, text: title, any, options }) => (
            <label key={name}>
              <span className="sr-only">{title}</span>
              <select name={name} className="field-select" defaultValue={text(name)}>
                <option value="">{any}</option>
                {options.map(([value, option]) => (
                  <option key={value} value={value}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button type="submit" className="btn-brand">
            Search
          </button>
        </form>
        {searching ? <Results result={await searchRestaurants(user, search)} /> : <Everything restaurants={await listRestaurants(user.city)} />}
      </div>
    </div>
  );
}

function Everything({ restaurants }: { restaurants: Awaited<ReturnType<typeof listRestaurants>> }) {
  return (
    <ul className="mt-6 divide-y divide-line rounded-2xl bg-card px-5">
      {restaurants.map((restaurant) => (
        <li key={restaurant.id}>
          <Link href={`/restaurants/${restaurant.id}`} className="flex items-center justify-between gap-4 py-4 hover:text-brand">
            <span>
              <span className={`block font-display text-xl font-bold ${restaurant.isOpen ? "" : "text-muted"}`}>{restaurant.name}</span>
              <span className="text-muted">{restaurant.cuisine}</span>
            </span>
            <span className="text-right">
              <Rating value={restaurant.rating} className="font-semibold" />
              <span className={`block text-sm ${restaurant.isOpen ? "text-ok" : "text-chilli"}`}>{restaurant.isOpen ? "Open" : "Closed"}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Results({ result }: { result: Awaited<ReturnType<typeof searchRestaurants>> }) {
  return (
    <div className="mt-6">
      <p className="text-muted">
        {result.no_match_reason
          ? `${result.no_match_reason}.`
          : `Best ${result.restaurants.length} of ${result.total_restaurants} matching restaurants, with dishes that fit your profile.`}{" "}
        <Link href="/restaurants" className="font-semibold text-brand underline">
          Clear search
        </Link>
      </p>
      {result.restaurants.map((restaurant) => (
        <section key={restaurant.restaurant_id} className="mt-8">
          <h2 className="text-2xl font-bold">
            <Link href={`/restaurants/${restaurant.restaurant_id}`} className="hover:text-brand">
              {restaurant.name}
            </Link>
          </h2>
          <p className="text-muted">
            {restaurant.cuisine}, rated {restaurant.rating.toFixed(1)}, {restaurant.matching_dishes} matching{" "}
            {restaurant.matching_dishes === 1 ? "dish" : "dishes"}
          </p>
          <ul className="mt-3 divide-y divide-line rounded-2xl bg-card px-5">
            {restaurant.dishes.map((dish) => (
              <DishRow key={dish.dish_id} dish={dish} />
            ))}
          </ul>
        </section>
      ))}
      {result.alternatives.length > 0 && (
        <section className="mt-8">
          <h2 className="text-2xl font-bold">You could try</h2>
          <ul className="mt-3 divide-y divide-line rounded-2xl bg-card px-5">
            {result.alternatives.map((dish) => (
              <DishRow key={dish.dish_id} dish={dish} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

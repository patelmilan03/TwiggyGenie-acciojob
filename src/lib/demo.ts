/**
 * Public demo login for judges, documented in the README. Each login gets a
 * fresh copy of this profile, so visitors can't change it for one another.
 */
export const DEMO_LOGIN = {
  name: "Asha (demo)",
  email: "demo@twiggy.example",
  password: "twiggy-demo-2026",
  diet: "veg",
  allergens: ["peanut"],
  city: "Bengaluru",
  address: "12 Church Street, Bengaluru",
  budget: 500,
} as const;

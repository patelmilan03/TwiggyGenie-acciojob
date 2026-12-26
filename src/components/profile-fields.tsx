import { label } from "@/components/format";
import { ALLERGENS, CITIES, type Diet, DIETS } from "@/lib/domain";

export const DIET_TEXT: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Everything",
};

export type Profile = { city: string; address: string | null; diet: string; allergens: string[]; budget: number | null };

export function ProfileFields({ value }: { value?: Profile }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <label className="block">
          <span className="mb-1 block font-medium">City</span>
          <select name="city" className="field-select" defaultValue={value?.city ?? "Bengaluru"}>
            {CITIES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block font-medium">Delivery address</span>
          <input name="address" className="field" defaultValue={value?.address ?? ""} maxLength={200} autoComplete="street-address" required />
        </label>
      </div>
      <DietChoices value={value?.diet} />
      <AllergenChoices value={value?.allergens} hint="Dishes that contain these can never be ordered from your account." />
      <label className="block max-w-60">
        <span className="mb-1 block font-medium">Usual budget per order (₹)</span>
        <input name="budget" type="number" inputMode="numeric" min={1} max={100000} className="field" defaultValue={value?.budget ?? 500} />
        <span className="mt-1 block text-sm text-muted">Leave it empty for no limit.</span>
      </label>
    </>
  );
}

export function DietChoices({ value = "veg" }: { value?: string }) {
  return (
    <fieldset>
      <legend className="mb-1 font-medium">What do you eat?</legend>
      <div className="flex flex-wrap gap-2">
        {DIETS.map((diet) => (
          <Choice key={diet} type="radio" name="diet" value={diet} defaultChecked={value === diet}>
            {DIET_TEXT[diet]}
          </Choice>
        ))}
      </div>
    </fieldset>
  );
}

export function AllergenChoices({ value = [], hint }: { value?: string[]; hint: string }) {
  return (
    <fieldset>
      <legend className="mb-1 font-medium">Any allergies?</legend>
      <p className="mb-2 text-sm text-muted">{hint}</p>
      <div className="flex flex-wrap gap-2">
        {ALLERGENS.map((allergen) => (
          <Choice key={allergen} type="checkbox" name="allergens" value={allergen} defaultChecked={value.includes(allergen)}>
            <span className="first-letter:uppercase">{label(allergen)}</span>
          </Choice>
        ))}
      </div>
    </fieldset>
  );
}

function Choice({ children, ...input }: React.ComponentProps<"input">) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-edge bg-card px-4 has-checked:border-brand has-checked:bg-brand-soft">
      <input className="size-4 accent-brand" {...input} />
      {children}
    </label>
  );
}

export function readProfile(form: FormData) {
  const budget = String(form.get("budget") ?? "").trim();
  return {
    city: String(form.get("city")),
    address: String(form.get("address") ?? "").trim(),
    diet: String(form.get("diet")),
    allergens: form.getAll("allergens").map(String),
    budget: budget ? Number(budget) : null,
  };
}

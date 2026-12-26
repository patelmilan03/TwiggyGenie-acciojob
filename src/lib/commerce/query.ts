import { type Allergen, parseAllergen, SPICY_LEVEL } from "../domain";

const MILD_LEVEL = 2;

/** Words that carry no meaning for matching dish names. */
const FILLER = new Set(
  (
    "a an the and or with of from in at on to for by my me i im am is are we us it that this please want need get give order find show " +
    "something some any anything food dish meal lunch dinner breakfast snack item option restaurant place " +
    "good nice best great tasty light fresh cheap quick fast hot jain non nonveg nonvegetarian veg vegetarian spicy mild " +
    "one two three four five six seven eight nine ten person people office home family friend party serving plate portion rupee r inr minute min allergic allergy"
  ).split(" "),
);

const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, "") : word);
export const words = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(singular);

export type ParsedQuery = {
  /** Words that must appear in a dish name or cuisine. */
  terms: string[];
  /** Every meaningful word, numbers included, for matching a restaurant like "Dosa Junction 7". */
  nameTerms: string[];
  /** Words the user doesn't want in a dish name. */
  unwanted: string[];
  excludeAllergens: Allergen[];
  vegOnly: boolean;
  minSpice?: number;
  maxSpice?: number;
  maxPrice?: number;
  maxEta?: number;
};

/**
 * Reads limits out of a sentence-like query. Assistants should use the typed
 * filters, but many pass on what the user typed, such as "paneer without nuts under 300".
 */
export function parseQuery(query = ""): ParsedQuery {
  const parsed: ParsedQuery = { terms: [], nameTerms: [], unwanted: [], excludeAllergens: [], vegOnly: false };
  let text = query.toLowerCase().replace(/[₹,]/g, " ");

  /** Removes each match from the text after reading it, so it isn't matched against names later. */
  const take = (pattern: RegExp, read: (match: string[]) => void) => {
    text = text.replace(pattern, (...match) => {
      read(match.slice(0, -2) as string[]);
      return " ";
    });
  };

  take(
    /\b(?:under|below|within|in|upto|up to|less than|max)\s+(?:rs\.?\s*|inr\s*)?(\d+)\s*(min\w*)?/g,
    ([, amount, minutes]) => {
      if (minutes) parsed.maxEta = Number(amount);
      else parsed.maxPrice = Number(amount);
    },
  );
  take(
    /\b(?:non|not|less|no)[\s-]+(?:too\s+|very\s+)?(?:spicy|spice)\b|\bmild\b/g,
    () => (parsed.maxSpice = MILD_LEVEL),
  );
  take(/\bspicy\b/g, () => (parsed.minSpice = SPICY_LEVEL));

  const avoid = (phrase: string) => {
    const allergens = parseAllergen(phrase);
    if (allergens) parsed.excludeAllergens.push(...allergens);
    else parsed.unwanted.push(...words(phrase).filter((word) => !FILLER.has(word)));
  };
  take(/\b(tree nut|[a-z]+)[\s-]free\b/g, ([, thing]) => avoid(thing));
  take(
    /\b(?:without|no|allergic to)\s+(?:any\s+)?(tree nuts?|[a-z]+)(?:\s*(?:,|and|or)\s*(?:no\s+)?(tree nuts?|[a-z]+))?/g,
    ([, first, second]) => {
      avoid(first);
      if (second) avoid(second);
    },
  );

  const all = words(text);
  parsed.vegOnly = all.some((word) => word === "veg" || word === "vegetarian") && !all.includes("non");
  parsed.nameTerms = all.filter((word) => !FILLER.has(word));
  parsed.terms = parsed.nameTerms.filter((word) => !/^\d+$/.test(word));
  return parsed;
}

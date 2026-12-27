import { type Allergen, parseAllergen, SPICY_LEVEL } from "../domain";

const MILD_LEVEL = 2;

/** Words that carry no meaning for matching dish names. */
const FILLER = new Set(
  (
    "a an the and or with of from in at on to for by my me i im am is are we us it that this please want need get give order find show " +
    "something some any anything food dish meal lunch dinner breakfast snack item option restaurant place " +
    "good nice best great tasty light fresh cheap quick fast hot jain non nonveg nonvegetarian veg vegetarian spicy mild but very extra cheapest delivery " +
    "one two three four five six seven eight nine ten person people office home family friend party serving plate portion rupee r inr minute min allergic allergy allergie " +
    "no not have all both known rush hurry preference problem issue worry restriction limit particular nothing none"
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
  /** Allergies the dataset has no label for. Searching anyway would hide the risk. */
  uncheckable: string[];
  excludeAllergens: Allergen[];
  vegOnly: boolean;
  minSpice?: number;
  maxSpice?: number;
  maxPrice?: number;
  maxEta?: number;
};

const ITEM = "(tree nuts?|[a-z]+)";
const NEGATED_LIST = new RegExp(
  `\\b(without|no|avoid|allergic to|(?:can't|cannot|can not|don't|do not) (?:eat|have|want))\\s+(?:any\\s+)?${ITEM}((?:\\s*(?:,|\\band\\b|\\bor\\b)+\\s*(?:no\\s+)?${ITEM})*)`,
  "g",
);
const LIST_ITEM = new RegExp(`\\s*(?:,|\\band\\b|\\bor\\b)+\\s*(?:no\\s+)?${ITEM}`, "g");

/**
 * Reads limits out of a sentence-like query. Assistants should use the typed
 * filters, but many pass on what the user typed, such as "paneer without nuts under 300".
 */
export function parseQuery(query = ""): ParsedQuery {
  const parsed: ParsedQuery = {
    terms: [],
    nameTerms: [],
    unwanted: [],
    uncheckable: [],
    excludeAllergens: [],
    vegOnly: false,
  };
  let text = query
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/₹/g, " ")
    .replace(/’/g, "'")
    .replace(/\bi'(?:m|ve|d|ll)\b/g, "i")
    .replace(/\b(?:cow|buffalo|goat)(?:'?s'?)?\s+(?=milk|cheese|butter|ghee)/g, "");

  /** Removes each match from the text after reading it, so it isn't matched against names later. */
  const take = (pattern: RegExp, read: (match: string[]) => void) => {
    text = text.replace(pattern, (...match) => {
      read(match.slice(0, -2) as string[]);
      return " ";
    });
  };

  take(
    /\b(?:under|below|within|in|around|about|upto|up to|at most|less than|max|(?:no|not) more than)\s+(?:rs\.?\s*|inr\s*)?(\d+)\s*(min\w*)?/g,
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

  const isFiller = (phrase: string) => words(phrase).every((word) => FILLER.has(word));
  const avoid = (phrase: string, isAllergy: boolean) => {
    const allergens = parseAllergen(phrase);
    if (allergens) parsed.excludeAllergens.push(...allergens);
    else if (isFiller(phrase)) return;
    else if (isAllergy) parsed.uncheckable.push(phrase);
    else parsed.unwanted.push(...words(phrase));
  };
  take(/\b(tree nut|[a-z]+)(?:[\s-]free|\s+(?:allergy|allergies|intolerant|intolerance))\b/g, ([, thing]) =>
    avoid(thing, true),
  );
  // "no peanuts, dairy or gluten". Later items must be allergens, so "no peanuts, noodles" still looks for noodles.
  text = text.replace(NEGATED_LIST, (_match, lead: string, first: string, rest: string) => {
    // "no rush, paneer" names nothing to avoid, so what follows is the request itself.
    if (isFiller(first)) return ` ${rest}`;
    avoid(first, lead.startsWith("allergic"));
    return rest.replace(LIST_ITEM, (part, item: string) => {
      if (!parseAllergen(item)) return ` ${part}`;
      avoid(item, true);
      return " ";
    });
  });

  const all = words(text);
  parsed.vegOnly = all.some((word) => word === "veg" || word === "vegetarian") && !all.includes("non");
  parsed.nameTerms = all.filter((word) => !FILLER.has(word));
  parsed.terms = parsed.nameTerms.filter((word) => !/^\d+$/.test(word));
  return parsed;
}

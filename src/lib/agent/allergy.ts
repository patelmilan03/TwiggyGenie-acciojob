import { parseAllergen } from "@/lib/domain";

const set = (words: string) => new Set(words.split(" "));

/** Join the items of a list, in English and Hinglish. */
const AND = set("and or & aur ya nor");
/** The rest of the sentence is about something else. */
const LIST_ENDS = set(
  ". ! ? ; : so but then please pls can could would give get i im we you want need show find which what that who it this there suggest order add make " +
    "have now thanks thank in for with under below only is are am was like such because since hai hain ho hoon hu mujhe muje mera meri kuch koi chahiye do",
);
/** Say how much, how bad or which part, not what. */
const QUALIFIERS = set(
  "a an the any all both some every most my our his her their other kind kinds type types of raw fresh cow buffalo goat " +
    "seed seeds oil sauce powder paste flour product products item items protein based",
);
/** Stand before "allergy" or after "allergic to" without naming a food. */
const NOT_A_FOOD = set(
  "nothing anything none everything something food foods no not never have has had having got is am are be im was with without very highly severely extremely mildly " +
    "severe mild bad serious strong new known existing saved this that these those your its about of for to from due and or if se ki ka ke ko koi kya bhi hai mujhe " +
    "add remove update save set change ignore forget check mention list show clear delete store keep tell what which profile skin seasonal dust pollen cat cats dog dogs pet pets",
);
/** After "allergic to peanuts, ..." these start the order itself. */
const MEALS = set(
  "biryani biryanis dosa dosas idli rice noodle noodles curry thali paratha parathas roti naan pizza burger sandwich pasta momo momos chaat samosa vada upma pulao " +
    "soup salad dessert desserts sweets lunch dinner breakfast snack snacks starter starters food veg vegetarian nonveg jain spicy",
);
const ALLERGY = /^all?erg(?:y|ies|ie|ic)$/;

/**
 * Foods that the message says someone is allergic to but no dish is labelled for,
 * such as sesame. It reads "allergic to peanuts and sesame", "a sesame allergy"
 * and "til se allergy hai". The server refuses these too, but only if the model
 * passes them on.
 */
export function uncheckableAllergies(message: string): string[] {
  const words =
    message
      .toLowerCase()
      .replace(/n['’]t\b/g, " not")
      .replace(/['’]s\b/g, "")
      .replace(/['’]/g, "")
      .replace(/\n/g, " . ")
      .match(/[a-z]+|[,.!?;:&]/g) ?? [];
  const found = words.flatMap((word, i) => {
    if (!ALLERGY.test(word) || denied(words.slice(0, i))) return [];
    if (words[i + 1] === "to") return listAfter(words.slice(i + 2));
    return listBefore(words.slice(0, words[i - 1] === "se" ? i - 1 : i));
  });
  return [...new Set(found.filter((food) => !isLabelled(food)))];
}

/** "Not allergic to sesame" and "no allergies". */
function denied(before: string[]): boolean {
  const clause = before.slice(before.findLastIndex((word) => /\W/.test(word)) + 1);
  return clause.slice(-3).some((word) => ["no", "not", "never"].includes(word));
}

const isLabelled = (food: string) => [food, ...food.split(" ").slice(-1)].some((name) => parseAllergen(name));

function listAfter(words: string[]): string[] {
  const foods: string[] = [];
  let item: string[] = [];
  const finish = () => {
    const [food, isFirst] = [item.join(" "), foods.length === 0];
    item = [];
    if (!food) return true; // "peanuts, and sesame"
    // Only the first item can be long. A long one later on is a new sentence.
    if (!isFirst && (food.includes(" ") || MEALS.has(food))) return false;
    foods.push(food);
    return true;
  };
  for (const word of words) {
    if (LIST_ENDS.has(word)) break;
    if (word === "," || AND.has(word)) {
      if (!finish()) return foods.filter(isFood);
    } else if (!QUALIFIERS.has(word)) item.push(word);
  }
  finish();
  return foods.filter(isFood);
}

function listBefore(words: string[]): string[] {
  const rest = [...words];
  const foods: string[] = [];
  do {
    if (["seed", "seeds"].includes(rest.at(-1) ?? "")) rest.pop();
    const food = rest.pop();
    if (!food || !isFood(food) || LIST_ENDS.has(food) || QUALIFIERS.has(food) || MEALS.has(food)) break;
    foods.unshift(food);
  } while (AND.has(rest.at(-1) ?? "") && rest.pop());
  return foods;
}

const isFood = (word: string) => /^[a-z]/.test(word) && !NOT_A_FOOD.has(word.split(" ")[0]);

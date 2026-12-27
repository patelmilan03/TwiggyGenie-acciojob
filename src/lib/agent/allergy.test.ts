import { describe, expect, it } from "vitest";
import { uncheckableAllergies } from "./allergy";

describe("allergies that no dish is labelled for", () => {
  it.each([
    ["I want a dosa, and I am allergic to sesame", ["sesame"]],
    ["I have a sesame allergy, want a dosa", ["sesame"]],
    ["sesame allergy, one dosa please", ["sesame"]],
    ["I'm allergic to peanuts and sesame", ["sesame"]],
    ["allergic to peanuts, sesame and mustard. Lunch ideas?", ["sesame", "mustard"]],
    ["I've got a peanut and sesame allergy", ["sesame"]],
    ["dosa please, I have an allergy to sesame seeds", ["sesame"]],
    ["I am allergic to peanuts and sesame so give me something safe", ["sesame"]],
    ["mujhe til se allergy hai, dosa chahiye", ["til"]],
    ["mujhe peanut aur til se allergy hai", ["til"]],
    ["allergic to coconut milk?", []], // milk is labelled, so the server's own check applies
  ])("%s", (message, foods) => expect(uncheckableAllergies(message)).toEqual(foods));

  it.each([
    "I'm allergic to cow's milk",
    "allergic to nothing",
    "I am not allergic to anything",
    "I'm not allergic to sesame",
    "no allergies, something spicy",
    "I have no food allergies",
    "allergic to all nuts and dairy products",
    "allergic to peanuts, biryani please",
    "allergic to peanuts and want a dosa",
    "I am allergic to soy but love noodles",
    "I have a tree nut allergy and want dessert",
    "mujhe moongfali se allergy hai",
    "doodh aur anda se allergy hai",
    "please remember my allergy",
    "what about my allergies?",
    "I have a severe allergy to prawns",
    "chinese food, I am allergic to soy",
    "add sesame noodles",
  ])("doesn't block: %s", (message) => expect(uncheckableAllergies(message)).toEqual([]));
});

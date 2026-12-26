import { describe, expect, it } from "vitest";
import { mealAt } from "./moment";
import { themeFor } from "./suggestions";

const at = (utc: string) => mealAt(new Date(`2026-12-26T${utc}:00Z`));

describe("suggestions for the moment", () => {
  it("uses the time in India, whatever the server's time zone", () => {
    expect(at("02:30")).toBe("breakfast"); // 8:00 in India
    expect(at("07:00")).toBe("lunch"); // 12:30
    expect(at("11:00")).toBe("snack"); // 16:30
    expect(at("15:00")).toBe("dinner"); // 20:30
    expect(at("20:00")).toBe("late-night"); // 1:30 the next day
  });

  it("lets notable weather win over the time of day", () => {
    const rain = themeFor({ meal: "lunch", weather: { celsius: 24, raining: true } }, "Mumbai");
    expect(rain.search).toEqual({ min_spice: 4 });
    expect(themeFor({ meal: "lunch", weather: { celsius: 38, raining: false } }, "Delhi").line).toContain("38°C");
  });

  it("falls back to the time of day when the weather is mild or unknown", () => {
    expect(themeFor({ meal: "snack", weather: { celsius: 25, raining: false } }, "Pune").search).toEqual({ cuisine: "Street Food" });
    expect(themeFor({ meal: "snack", weather: null }, "Pune")).toEqual({ line: "Evening snack time.", search: { cuisine: "Street Food" } });
  });
});

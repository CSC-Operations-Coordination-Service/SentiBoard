import { describe, expect, it } from "vitest";
import {
  acqDayRange,
  buildAllowedDays,
  flattenPlanDays,
  isValidAcqDay,
  monthsOfDays,
  resolveAcqDay,
  resolveAcqDayWithPlans,
} from "./acq-day-range";

const TODAY = "2026-11-26";

describe("acqDayRange", () => {
  it("last equals todayKey", () => {
    expect(acqDayRange(TODAY).last).toBe(TODAY);
  });

  it("first is today minus 15 days", () => {
    expect(acqDayRange(TODAY).first).toBe("2026-11-11");
  });

  it("range spans 16 days inclusive", () => {
    const { first, last } = acqDayRange(TODAY);
    const firstMs = Date.parse(`${first}T00:00:00Z`);
    const lastMs = Date.parse(`${last}T00:00:00Z`);
    expect((lastMs - firstMs) / 86_400_000 + 1).toBe(16);
  });

  it("months contains only 2026-11 when range stays in one month", () => {
    expect(acqDayRange(TODAY).months).toEqual(new Set(["2026-11"]));
  });

  it("months spans two months when range crosses a month boundary", () => {
    // today = 2026-12-05 → first = 2026-11-20 → spans Nov + Dec
    const { months } = acqDayRange("2026-12-05");
    expect(months.has("2026-11")).toBe(true);
    expect(months.has("2026-12")).toBe(true);
  });
});

describe("isValidAcqDay", () => {
  it("accepts today", () => {
    expect(isValidAcqDay(TODAY, TODAY)).toBe(true);
  });

  it("accepts today minus 15 (first day)", () => {
    expect(isValidAcqDay("2026-11-11", TODAY)).toBe(true);
  });

  it("rejects today minus 16", () => {
    expect(isValidAcqDay("2026-11-10", TODAY)).toBe(false);
  });

  it("rejects tomorrow", () => {
    expect(isValidAcqDay("2026-11-27", TODAY)).toBe(false);
  });

  it("rejects non-date strings", () => {
    expect(isValidAcqDay("today", TODAY)).toBe(false);
    expect(isValidAcqDay("2026-11", TODAY)).toBe(false);
    expect(isValidAcqDay("", TODAY)).toBe(false);
  });
});

describe("resolveAcqDay", () => {
  it("returns dayRaw when it is in range", () => {
    expect(resolveAcqDay("2026-11-15", TODAY)).toBe("2026-11-15");
  });

  it("returns todayKey for null", () => {
    expect(resolveAcqDay(null, TODAY)).toBe(TODAY);
  });

  it("returns todayKey for a date before the range", () => {
    expect(resolveAcqDay("2026-11-10", TODAY)).toBe(TODAY);
  });

  it("returns todayKey for a future date", () => {
    expect(resolveAcqDay("2026-12-01", TODAY)).toBe(TODAY);
  });

  it("returns todayKey for an invalid string", () => {
    expect(resolveAcqDay("not-a-date", TODAY)).toBe(TODAY);
  });
});

// Helper: generate all days in [today − 15, today] for a given todayKey.
function rangeFor(todayKey: string): string[] {
  const { first, last } = acqDayRange(todayKey);
  const days: string[] = [];
  const firstMs = Date.parse(`${first}T00:00:00Z`);
  const lastMs = Date.parse(`${last}T00:00:00Z`);
  for (let ms = firstMs; ms <= lastMs; ms += 86_400_000) {
    days.push(new Date(ms).toISOString().slice(0, 10));
  }
  return days;
}

describe("buildAllowedDays", () => {
  it("null plan days returns exactly the 15-day range", () => {
    expect(buildAllowedDays(null, "S1C", TODAY)).toEqual(rangeFor(TODAY));
  });

  it("satellite with no plans returns exactly the 15-day range", () => {
    expect(buildAllowedDays({ S1C: ["2026-11-27"] }, "S3A", TODAY)).toEqual(rangeFor(TODAY));
  });

  it("future plan days are appended and the result is sorted", () => {
    const result = buildAllowedDays({ S1C: ["2026-11-28", "2026-11-27"] }, "S1C", TODAY);
    const expected = [...rangeFor(TODAY), "2026-11-27", "2026-11-28"];
    expect(result).toEqual(expected);
  });

  it("plan days older than the range are ignored", () => {
    // 2026-11-05 is before first=2026-11-11 and before todayKey → ignored
    const result = buildAllowedDays({ S1C: ["2026-11-05", "2026-11-27"] }, "S1C", TODAY);
    const expected = [...rangeFor(TODAY), "2026-11-27"];
    expect(result).toEqual(expected);
  });

  it("todayKey is included exactly once even when present in plan days", () => {
    const result = buildAllowedDays({ S1C: [TODAY, "2026-11-27"] }, "S1C", TODAY);
    // TODAY is not > TODAY so it won't be re-added; it is already in the range
    expect(result.filter((d) => d === TODAY)).toHaveLength(1);
  });

  it("plan days within the range (past) are not duplicated", () => {
    // 2026-11-15 is inside the range; it should appear exactly once
    const result = buildAllowedDays({ S1C: ["2026-11-15"] }, "S1C", TODAY);
    expect(result.filter((d) => d === "2026-11-15")).toHaveLength(1);
    expect(result).toEqual(rangeFor(TODAY));
  });

  it("empty planDaysBySat returns exactly the 15-day range", () => {
    expect(buildAllowedDays({}, "S1C", TODAY)).toEqual(rangeFor(TODAY));
  });
});

describe("resolveAcqDayWithPlans", () => {
  const PLAN = { S1C: ["2026-11-28", "2026-11-29"], S2A: ["2026-11-30"] };

  it("null plans, day in 15-day range, returns day", () => {
    expect(resolveAcqDayWithPlans("2026-11-15", TODAY, null, null)).toBe("2026-11-15");
  });

  it("null plans, day older than range, returns today", () => {
    expect(resolveAcqDayWithPlans("2026-11-01", TODAY, null, null)).toBe(TODAY);
  });

  it("null plans, future day with satellite, returns today", () => {
    expect(resolveAcqDayWithPlans("2026-12-01", TODAY, null, "S1C")).toBe(TODAY);
  });

  it("future plan day accepted for its satellite (S1C)", () => {
    expect(resolveAcqDayWithPlans("2026-11-28", TODAY, PLAN, "S1C")).toBe("2026-11-28");
  });

  it("future plan day rejected for satellite without that plan (S3A)", () => {
    expect(resolveAcqDayWithPlans("2026-11-28", TODAY, PLAN, "S3A")).toBe(TODAY);
  });

  it("no satellite: accepted if any satellite has that future plan day", () => {
    expect(resolveAcqDayWithPlans("2026-11-28", TODAY, PLAN, null)).toBe("2026-11-28");
  });

  it("garbage string returns today", () => {
    expect(resolveAcqDayWithPlans("not-a-date", TODAY, PLAN, "S1C")).toBe(TODAY);
  });

  it("null dayRaw returns today", () => {
    expect(resolveAcqDayWithPlans(null, TODAY, PLAN, "S1C")).toBe(TODAY);
  });
});

describe("monthsOfDays", () => {
  it("days spanning two months returns both months", () => {
    expect(monthsOfDays(["2026-11-28", "2026-12-01", "2026-12-05"])).toEqual(
      new Set(["2026-11", "2026-12"]),
    );
  });

  it("days spanning a year boundary returns both months", () => {
    expect(monthsOfDays(["2026-12-28", "2027-01-03"])).toEqual(
      new Set(["2026-12", "2027-01"]),
    );
  });

  it("empty array returns empty Set", () => {
    expect(monthsOfDays([])).toEqual(new Set());
  });

  it("single day returns its month", () => {
    expect(monthsOfDays(["2026-11-26"])).toEqual(new Set(["2026-11"]));
  });

  it("multiple days in same month deduplicate to one entry", () => {
    expect(monthsOfDays(["2026-11-01", "2026-11-15", "2026-11-30"])).toEqual(
      new Set(["2026-11"]),
    );
  });
});

describe("flattenPlanDays", () => {
  it("flattens mission nesting into satellite keys", () => {
    const result = flattenPlanDays({ S1: { S1C: ["2026-11-27"] }, S2: { S2A: ["2026-11-28"] } });
    expect(result).toEqual({ S1C: ["2026-11-27"], S2A: ["2026-11-28"] });
  });

  it("sorts days ascending within each satellite", () => {
    const result = flattenPlanDays({ S1: { S1C: ["2026-11-29", "2026-11-27", "2026-11-28"] } });
    expect(result["S1C"]).toEqual(["2026-11-27", "2026-11-28", "2026-11-29"]);
  });

  it("deduplicates days across missions for the same satellite", () => {
    const result = flattenPlanDays({
      S1: { S1C: ["2026-11-27", "2026-11-28"] },
      X: { S1C: ["2026-11-28", "2026-11-29"] },
    });
    expect(result["S1C"]).toEqual(["2026-11-27", "2026-11-28", "2026-11-29"]);
  });

  it("drops strings that are not YYYY-MM-DD", () => {
    const result = flattenPlanDays({ S1: { S1C: ["2026-11-27", "not-a-date", "2026-11", ""] } });
    expect(result["S1C"]).toEqual(["2026-11-27"]);
  });

  it("returns an empty object for an empty response", () => {
    expect(flattenPlanDays({})).toEqual({});
  });

  it("null input returns {}", () => {
    expect(flattenPlanDays(null)).toEqual({});
  });

  it("string input returns {}", () => {
    expect(flattenPlanDays("bad")).toEqual({});
  });

  it("array input returns {}", () => {
    expect(flattenPlanDays(["2026-11-27"])).toEqual({});
  });

  it("mission value that is null is skipped", () => {
    expect(flattenPlanDays({ S1: null })).toEqual({});
  });

  it("mission value that is a string is skipped", () => {
    expect(flattenPlanDays({ S1: "bad" })).toEqual({});
  });

  it("satellite value that is not an array is skipped", () => {
    expect(flattenPlanDays({ S1: { S1C: "2026-11-27" } })).toEqual({});
  });

  it("non-string days (number, null) are dropped", () => {
    const result = flattenPlanDays({ S1: { S1C: [42, null, "2026-11-27"] } });
    expect(result["S1C"]).toEqual(["2026-11-27"]);
  });
});

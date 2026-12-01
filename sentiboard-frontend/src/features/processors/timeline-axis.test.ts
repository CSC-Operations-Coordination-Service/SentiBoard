import { describe, it, expect } from "vitest";
import { filterYearMarks, LABEL_COL_PX, YL_MIN_SLICE_PX } from "./timeline-axis";

const mark = (pct: number, label: string) => ({ pct, label });

describe("filterYearMarks", () => {
  it("ALL-like window: 18px first slice → drops '2013', preserves order of remaining labels", () => {
    const years = [
      mark(0, "2013"),
      mark(1.863, "2014"),
      mark(9.32, "2015"),
      mark(16.77, "2016"),
    ];
    // minWidth 1067 → track 967px; slice = 1.863/100 * 967 ≈ 18px < 34
    const result = filterYearMarks(years, 1067);
    expect(result).toHaveLength(3);
    expect(result[0].label).toBe("2014");
    expect(result[1].label).toBe("2015");
    expect(result[2].label).toBe("2016");
  });

  it("2Y in December: 1-month first slice → drops first label", () => {
    // minWidth 600, track 500px; pcts represent a ~27-month window where first slice = 1 month
    const years = [mark(0, "2024"), mark(100 / 27, "2025"), mark((100 * 13) / 27, "2026")];
    // slice = (100/27)/100 * 500 ≈ 18.5px < 34
    const result = filterYearMarks(years, 600);
    expect(result).toHaveLength(2);
    expect(result[0].label).toBe("2025");
  });

  it("2Y in October: 3-month first slice → keeps first label", () => {
    // first slice = 3 months out of 27; track 500px → slice ≈ 55.6px ≥ 34
    const years = [
      mark(0, "2024"),
      mark((100 * 3) / 27, "2025"),
      mark((100 * 15) / 27, "2026"),
    ];
    const result = filterYearMarks(years, 600);
    expect(result).toHaveLength(3);
    expect(result[0].label).toBe("2024");
  });

  it("slice exactly YL_MIN_SLICE_PX px → kept", () => {
    // slice = 34px exactly; use track 500px → pct diff = 34/500 * 100 = 6.8
    const years = [mark(0, "2024"), mark(6.8, "2025"), mark(13.6, "2026")];
    const result = filterYearMarks(years, LABEL_COL_PX + 500);
    expect(result[0].label).toBe("2024");
  });

  it("slice one px below threshold → dropped", () => {
    // slice = 33px; track 500px → pct diff = 33/500 * 100 = 6.6
    const years = [mark(0, "2024"), mark(6.6, "2025"), mark(13.2, "2026")];
    const result = filterYearMarks(years, LABEL_COL_PX + 500);
    expect(result[0].label).toBe("2025");
  });

  it("empty array → returned unchanged", () => {
    expect(filterYearMarks([], 1067)).toEqual([]);
  });

  it("single label → returned unchanged", () => {
    const years = [mark(50, "2025")];
    expect(filterYearMarks(years, 1067)).toEqual(years);
  });

  it("never drops labels beyond index 0: remaining labels are slice(1) verbatim", () => {
    // Both first and second slices are narrow, but only first is ever dropped
    const years = [
      mark(0, "2013"),
      mark(1.863, "2014"),
      mark(3.726, "2015"),
    ];
    const result = filterYearMarks(years, 1067);
    // Only "2013" dropped; "2014" and "2015" kept as-is even though their gap is also ~18px
    expect(result).toHaveLength(2);
    expect(result[0].label).toBe("2014");
    expect(result[1].label).toBe("2015");
  });

  it("YL_MIN_SLICE_PX is 34", () => {
    expect(YL_MIN_SLICE_PX).toBe(34);
  });
});

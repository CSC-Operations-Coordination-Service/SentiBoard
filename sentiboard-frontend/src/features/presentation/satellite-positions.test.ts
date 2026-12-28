import { describe, expect, it } from "vitest";
import { ALL_SATELLITES } from "@/lib/missions";
import { buildSatPositions, filterConstellationUnits } from "./satellite-positions";

describe("buildSatPositions", () => {
  it("includes units whose propagator returns a position", () => {
    const { positions, skipped } = buildSatPositions(["S1A", "S2A"], (unit) => ({
      lat: unit === "S1A" ? 45 : -30,
      lon: unit === "S1A" ? 10 : 120,
      periodMin: 100.6,
      ascending: unit === "S1A",
    }));
    expect(positions).toHaveLength(2);
    expect(positions[0]).toEqual({ unit: "S1A", lat: 45, lon: 10, periodMin: 100.6, ascending: true });
    expect(positions[1]).toEqual({ unit: "S2A", lat: -30, lon: 120, periodMin: 100.6, ascending: false });
    expect(skipped).toHaveLength(0);
  });

  it("skips units whose propagator returns null", () => {
    const { positions, skipped } = buildSatPositions(["S1A", "S3C"], (unit) =>
      unit === "S1A" ? { lat: 45, lon: 10, periodMin: 100.6, ascending: true } : null,
    );
    expect(positions).toHaveLength(1);
    expect(positions[0].unit).toBe("S1A");
    expect(skipped).toEqual(["S3C"]);
  });

  it("returns empty result for empty units list", () => {
    const { positions, skipped } = buildSatPositions([], () => null);
    expect(positions).toHaveLength(0);
    expect(skipped).toHaveLength(0);
  });

  it("skips all units when all propagations fail", () => {
    const { positions, skipped } = buildSatPositions(["S1A", "S2A"], () => null);
    expect(positions).toHaveLength(0);
    expect(skipped).toEqual(["S1A", "S2A"]);
  });

  it("preserves unit order from the input list", () => {
    const units = ["S5P", "S3A", "S1B"];
    const { positions } = buildSatPositions(units, (u) => ({
      lat: 0,
      lon: 0,
      periodMin: u === "S5P" ? 99 : 100,
      ascending: true,
    }));
    expect(positions.map((p) => p.unit)).toEqual(units);
  });
});

describe("filterConstellationUnits", () => {
  it("excludes S1B (mission ended 2022; Celestrak still provides its TLE)", () => {
    const input = ["S1A", "S1B", "S1C", "S1D"];
    expect(filterConstellationUnits(input, ALL_SATELLITES)).toEqual(["S1A", "S1C", "S1D"]);
  });

  it("excludes S6A and S6B (Sentinel-6 is not a SentiBoard mission)", () => {
    expect(filterConstellationUnits(["S6A", "S6B", "S5P"], ALL_SATELLITES)).toEqual(["S5P"]);
  });

  it("excludes unknown unit ids", () => {
    expect(filterConstellationUnits(["S1A", "UNKNOWN", "S2A"], ALL_SATELLITES)).toEqual(["S1A", "S2A"]);
  });

  it("passes through the full SentiBoard constellation unchanged", () => {
    expect(filterConstellationUnits([...ALL_SATELLITES], ALL_SATELLITES)).toEqual([...ALL_SATELLITES]);
  });
});

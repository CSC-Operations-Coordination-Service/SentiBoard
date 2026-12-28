import { describe, expect, it } from "vitest";
import { buildSatPositions } from "./satellite-positions";

describe("buildSatPositions", () => {
  it("includes units whose propagator returns a position", () => {
    const { positions, skipped } = buildSatPositions(["S1A", "S2A"], (unit) => ({
      lat: unit === "S1A" ? 45 : -30,
      lon: unit === "S1A" ? 10 : 120,
      periodMin: 100.6,
    }));
    expect(positions).toHaveLength(2);
    expect(positions[0]).toEqual({ unit: "S1A", lat: 45, lon: 10, periodMin: 100.6 });
    expect(positions[1]).toEqual({ unit: "S2A", lat: -30, lon: 120, periodMin: 100.6 });
    expect(skipped).toHaveLength(0);
  });

  it("skips units whose propagator returns null", () => {
    const { positions, skipped } = buildSatPositions(["S1A", "S3C"], (unit) =>
      unit === "S1A" ? { lat: 45, lon: 10, periodMin: 100.6 } : null,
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
    const { positions } = buildSatPositions(units, (u) => ({ lat: 0, lon: 0, periodMin: u === "S5P" ? 99 : 100 }));
    expect(positions.map((p) => p.unit)).toEqual(units);
  });
});

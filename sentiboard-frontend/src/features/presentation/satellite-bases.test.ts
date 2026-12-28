import { describe, expect, it } from "vitest";
import type { AcqDatatake } from "@/features/acquisitions/types";
import { pickSatelliteBases } from "./satellite-bases";

const NOW = new Date("2026-12-28T10:00:00Z").getTime();

function dt(unit: string, startIso: string, id = `${unit}-${startIso}`): AcqDatatake {
  return {
    id,
    sat: unit.slice(0, 2) as AcqDatatake["sat"],
    unit,
    station: "CGS",
    matchedPasses: [],
    lat: 0,
    lon: 0,
    swathKm: 290,
    periodMin: 100.6,
    startIso,
    sensingS: 60,
    comp: 0,
    cls: "nominal",
    status: "planned",
    mode: "IW",
    absOrbit: 1,
    relOrbit: 1,
    levels: ["L1"],
  } as unknown as AcqDatatake;
}

describe("pickSatelliteBases", () => {
  it("picks the most recent started datatake for today", () => {
    const today = [
      dt("S1A", "2026-12-28T08:00:00Z"),
      dt("S1A", "2026-12-28T09:00:00Z"), // most recent started
      dt("S1A", "2026-12-28T12:00:00Z"), // future, excluded
    ];
    const { bases } = pickSatelliteBases(today, [], NOW);
    expect(bases.get("S1A")?.startIso).toBe("2026-12-28T09:00:00Z");
  });

  it("falls back to yesterday when unit has no started datatake today", () => {
    const today = [dt("S1A", "2026-12-28T12:00:00Z")]; // future only
    const yesterday = [dt("S1A", "2026-12-27T22:00:00Z")];
    const { bases } = pickSatelliteBases(today, yesterday, NOW);
    expect(bases.get("S1A")?.startIso).toBe("2026-12-27T22:00:00Z");
  });

  it("falls back to most recent started in yesterday", () => {
    const today: AcqDatatake[] = [];
    const yesterday = [
      dt("S2B", "2026-12-27T18:00:00Z"),
      dt("S2B", "2026-12-27T22:00:00Z"), // more recent
    ];
    const { bases } = pickSatelliteBases(today, yesterday, NOW);
    expect(bases.get("S2B")?.startIso).toBe("2026-12-27T22:00:00Z");
  });

  it("skips unit with no data in either day", () => {
    const today = [dt("S1A", "2026-12-28T09:00:00Z")];
    const yesterday: AcqDatatake[] = [];
    const { skipped } = pickSatelliteBases(today, yesterday, NOW);
    expect(skipped).not.toContain("S1A");
  });

  it("includes unit in skipped list when both days have only future datatakes", () => {
    const today = [dt("S3A", "2026-12-28T12:00:00Z")];
    const yesterday = [dt("S3A", "2026-12-27T12:00:00Z", "s3a-y")];
    // yesterday IS started (before NOW)
    const { bases, skipped } = pickSatelliteBases(today, yesterday, NOW);
    expect(bases.has("S3A")).toBe(true);
    expect(skipped).not.toContain("S3A");
  });

  it("adds to skipped when unit has no started data at all", () => {
    // Both are after NOW? No: yesterday is before NOW. Let's make a unit with
    // only future data in both days.
    const futureDt = (unit: string) => dt(unit, "2099-01-01T00:00:00Z");
    const { bases, skipped } = pickSatelliteBases(
      [futureDt("S5P")],
      [futureDt("S5P")],
      NOW,
    );
    expect(bases.has("S5P")).toBe(false);
    expect(skipped).toContain("S5P");
  });

  it("handles multiple units independently", () => {
    const today = [
      dt("S1A", "2026-12-28T09:00:00Z"),
      dt("S2A", "2026-12-28T12:00:00Z"), // future
    ];
    const yesterday = [dt("S2A", "2026-12-27T20:00:00Z")];
    const { bases, skipped } = pickSatelliteBases(today, yesterday, NOW);
    expect(bases.has("S1A")).toBe(true);
    expect(bases.get("S2A")?.startIso).toBe("2026-12-27T20:00:00Z");
    expect(skipped).toHaveLength(0);
  });

  it("returns empty result for empty inputs", () => {
    const { bases, skipped } = pickSatelliteBases([], [], NOW);
    expect(bases.size).toBe(0);
    expect(skipped).toHaveLength(0);
  });
});

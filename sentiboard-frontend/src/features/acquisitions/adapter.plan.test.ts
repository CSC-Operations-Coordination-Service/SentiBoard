import { describe, expect, it } from "vitest";
import { adaptAcquisitions, mergePlansWithDatatakes, planToDatatake, type ApiAcquisitionPlan, type RawAcqDatatake } from "./adapter";
import type { Station } from "./types";

// ── fixtures ──────────────────────────────────────────────────────────────────

function makePlan(overrides: Partial<ApiAcquisitionPlan> = {}): ApiAcquisitionPlan {
  return {
    id: "plan-1",
    satellite_unit: "S1C",
    datatake_id: "85001",
    mode: "IW",
    polarisation: "VV VH",
    observation_time_start: "2026-12-18T10:00:00Z",
    observation_time_stop: "2026-12-18T10:05:00Z",
    absolute_orbit: 12345,
    relative_orbit: 67,
    footprint: null,
    file_name: null,
    file_url: null,
    ...overrides,
  };
}

function makeReal(id = "S1C-99999"): RawAcqDatatake {
  return {
    id,
    sat: "Sentinel-1C",
    unit: "S1C",
    station: "Svalbard",
    matchedPasses: [],
    lat: 60,
    lon: 10,
    swathKm: 250,
    periodMin: 98.6,
    startIso: "2026-12-18T08:00:00Z",
    sensingS: 300,
    status: "Published",
    mode: "IW · VV VH",
    absOrbit: "12300",
    relOrbit: "60",
    levels: [],
    pubPct: 100,
    pubStatus: "PUBLISHED",
  };
}

const NO_STATIONS: Station[] = [];
const NOW_MS = Date.parse("2026-12-18T12:00:00Z");

// ── planToDatatake ────────────────────────────────────────────────────────────

describe("planToDatatake", () => {
  it("builds correct S1 id from satellite_unit and datatake_id", () => {
    const dt = planToDatatake(makePlan({ satellite_unit: "S1C", datatake_id: "85001" }));
    expect(dt?.id).toBe("S1C-85001");
  });

  it("builds correct S2 id including dash-suffixed datatake_id", () => {
    const dt = planToDatatake(makePlan({ satellite_unit: "S2B", datatake_id: "51093-1" }));
    expect(dt?.id).toBe("S2B-51093-1");
  });

  it("sets status to 'Planned'", () => {
    const dt = planToDatatake(makePlan());
    expect(dt?.status).toBe("Planned");
  });

  it("sets pubStatus to null", () => {
    const dt = planToDatatake(makePlan());
    expect(dt?.pubStatus).toBeNull();
  });

  it("sets planned flag to true", () => {
    const dt = planToDatatake(makePlan());
    expect(dt?.planned).toBe(true);
  });

  it("computes correct sensingS from times", () => {
    const dt = planToDatatake(makePlan({
      observation_time_start: "2026-12-18T10:00:00Z",
      observation_time_stop: "2026-12-18T10:05:00Z",
    }));
    expect(dt?.sensingS).toBe(300);
  });

  it("returns null when satellite_unit is missing", () => {
    expect(planToDatatake(makePlan({ satellite_unit: null }))).toBeNull();
  });

  it("returns null when datatake_id is missing", () => {
    expect(planToDatatake(makePlan({ datatake_id: null }))).toBeNull();
  });

  it("returns null when observation_time_start is missing", () => {
    expect(planToDatatake(makePlan({ observation_time_start: null }))).toBeNull();
  });

  it("returns null when observation_time_stop is missing", () => {
    expect(planToDatatake(makePlan({ observation_time_stop: null }))).toBeNull();
  });
});

// ── mergePlansWithDatatakes ───────────────────────────────────────────────────

describe("mergePlansWithDatatakes", () => {
  it("real datatake wins when it shares the id with a plan", () => {
    const real = [makeReal("S1C-85001")];
    const plans = [makePlan({ satellite_unit: "S1C", datatake_id: "85001" })];
    const merged = mergePlansWithDatatakes(plans, real);
    // only one entry for S1C-85001, and it comes from real (no planned flag)
    const entries = merged.filter((d) => d.id === "S1C-85001");
    expect(entries).toHaveLength(1);
    expect(entries[0]!.planned).toBeUndefined();
  });

  it("empty plans returns real datatakes unchanged", () => {
    const real = [makeReal(), makeReal("S2A-100")];
    expect(mergePlansWithDatatakes([], real)).toEqual(real);
  });

  it("plan entry is appended when no real entry shares the id", () => {
    const real = [makeReal("S1C-99999")];
    const plans = [makePlan({ satellite_unit: "S1C", datatake_id: "85001" })];
    const merged = mergePlansWithDatatakes(plans, real);
    expect(merged).toHaveLength(2);
    const planned = merged.find((d) => d.id === "S1C-85001");
    expect(planned?.planned).toBe(true);
  });
});

// ── adaptAcquisitions filter ──────────────────────────────────────────────────

describe("adaptAcquisitions — planned and not-started filter", () => {
  it("plan entry is added even when its start is after nowMs", () => {
    const plan = makePlan({
      observation_time_start: "2026-12-18T23:00:00Z",
      observation_time_stop: "2026-12-18T23:05:00Z",
    });
    const result = adaptAcquisitions({ datatakes: [], plans: [plan], stations: NO_STATIONS }, NOW_MS);
    expect(result.datatakes.map((d) => d.id)).toContain("S1C-85001");
    expect(result.datatakes.find((d) => d.id === "S1C-85001")?.planned).toBe(true);
  });

  it("real datatake is still filtered out when its start is in the future", () => {
    const raw = { ...makeReal("S1C-99999"), startIso: "2026-12-18T23:00:00Z" };
    const result = adaptAcquisitions({ datatakes: [raw], plans: [], stations: NO_STATIONS }, NOW_MS);
    expect(result.datatakes).toHaveLength(0);
  });

  it("comp is exactly 0 (not NaN) for a planned entry", () => {
    const result = adaptAcquisitions({ datatakes: [], plans: [makePlan()], stations: NO_STATIONS }, NOW_MS);
    const dt = result.datatakes.find((d) => d.id === "S1C-85001");
    expect(dt).toBeDefined();
    expect(dt!.comp).toBe(0);
    expect(Number.isNaN(dt!.comp)).toBe(false);
  });

  it("planned entry gets cls 'planned', not 'none'", () => {
    const result = adaptAcquisitions({ datatakes: [], plans: [makePlan()], stations: NO_STATIONS }, NOW_MS);
    const dt = result.datatakes.find((d) => d.id === "S1C-85001");
    expect(dt!.cls).toBe("planned");
  });

  it("real entry with null pubStatus gets cls 'none' (unchanged)", () => {
    const raw = { ...makeReal("S1C-99999"), pubStatus: null };
    const result = adaptAcquisitions({ datatakes: [raw], plans: [], stations: NO_STATIONS }, NOW_MS);
    const dt = result.datatakes.find((d) => d.id === "S1C-99999");
    expect(dt!.cls).toBe("none");
  });

  it("real with start > nowMs and plan with same id → planned entry shown, real dropped", () => {
    const futureReal = { ...makeReal("S1C-85001"), startIso: "2026-12-18T23:00:00Z" };
    const result = adaptAcquisitions(
      { datatakes: [futureReal], plans: [makePlan()], stations: NO_STATIONS },
      NOW_MS,
    );
    expect(result.datatakes).toHaveLength(1);
    expect(result.datatakes[0]!.id).toBe("S1C-85001");
    expect(result.datatakes[0]!.planned).toBe(true);
  });

  it("real with start <= nowMs and plan with same id → real wins, one entry only", () => {
    const startedReal = makeReal("S1C-85001"); // startIso "2026-12-18T08:00:00Z" < NOW_MS
    const result = adaptAcquisitions(
      { datatakes: [startedReal], plans: [makePlan()], stations: NO_STATIONS },
      NOW_MS,
    );
    expect(result.datatakes).toHaveLength(1);
    expect(result.datatakes[0]!.id).toBe("S1C-85001");
    expect(result.datatakes[0]!.planned).toBeUndefined();
  });
});

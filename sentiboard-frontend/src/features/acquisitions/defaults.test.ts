import { describe, expect, it } from "vitest";
import {
  compareDatatakesByTime,
  pickArrivalView,
  pickViewForSatellite,
} from "./defaults";
import type { AcqDatatake } from "./types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function mkDtk(overrides: Partial<AcqDatatake> & { id: string; unit: string; startIso: string }): AcqDatatake {
  return {
    sat: `Sentinel-${overrides.unit.slice(1)}`,
    station: "SGS",
    matchedPasses: [],
    lat: 0,
    lon: 0,
    swathKm: 290,
    periodMin: 100,
    sensingS: 100,
    comp: 100,
    cls: "ok",
    status: "Published",
    mode: "IW · DV",
    absOrbit: "00001",
    relOrbit: "",
    levels: [],
    ascending: false,
    ...overrides,
  };
}

const TODAY = "2026-11-25";
const YESTERDAY = "2026-11-24";

// A set that includes both today and yesterday, two satellites
const MIXED: AcqDatatake[] = [
  mkDtk({ id: "S1A-00001", unit: "S1A", startIso: `${TODAY}T10:00:00Z` }),
  mkDtk({ id: "S1A-00002", unit: "S1A", startIso: `${TODAY}T12:00:00Z` }),
  mkDtk({ id: "S1A-00003", unit: "S1A", startIso: `${YESTERDAY}T08:00:00Z` }),
  mkDtk({ id: "S2A-00001", unit: "S2A", startIso: `${TODAY}T09:00:00Z` }),
];

// Only yesterday data
const ONLY_YESTERDAY: AcqDatatake[] = [
  mkDtk({ id: "S1A-00010", unit: "S1A", startIso: `${YESTERDAY}T05:00:00Z` }),
  mkDtk({ id: "S1A-00011", unit: "S1A", startIso: `${YESTERDAY}T18:00:00Z` }),
];

// ---------------------------------------------------------------------------
// pickArrivalView
// ---------------------------------------------------------------------------

describe("pickArrivalView — empty data", () => {
  it("returns null when datatakes is empty", () => {
    expect(pickArrivalView([], TODAY, { satellite: null, day: null, datatake: null })).toBeNull();
  });
});

describe("pickArrivalView — blank URL", () => {
  it("fills satellite, day, datatake when all params are absent", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: null, day: null, datatake: null });
    // S1A is first in ALL_SATELLITES; has data on TODAY; S1A-00001 starts at 10:00, S1A-00002 at 12:00
    expect(result).toEqual({ satellite: "S1A", day: TODAY, datatake: "S1A-00001" });
  });

  it("picks todayKey if satellite has data today", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: null, day: null, datatake: null });
    expect(result?.day).toBe(TODAY);
  });

  it("picks latest day when satellite has no data today", () => {
    const result = pickArrivalView(ONLY_YESTERDAY, TODAY, { satellite: null, day: null, datatake: null });
    expect(result?.day).toBe(YESTERDAY);
    expect(result?.datatake).toBe("S1A-00010"); // 05:00 < 18:00 → S1A-00010 first
  });
});

describe("pickArrivalView — partial URL", () => {
  it("satellite valid but day absent → fills day and datatake", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S2A", day: null, datatake: null });
    expect(result?.satellite).toBe("S2A");
    expect(result?.day).toBe(TODAY);
    expect(result?.datatake).toBe("S2A-00001");
  });

  it("satellite valid, day valid but datatake absent → fills datatake", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S1A", day: TODAY, datatake: null });
    expect(result?.datatake).toBe("S1A-00001");
  });

  it("day outside loaded data, datatake already null → returns null (URL fix is handled by arrival effect)", () => {
    // No data for 2024-01-01 in MIXED; datatake already null → day-wins path returns null
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S1A", day: "2024-01-01", datatake: null });
    expect(result).toBeNull();
  });

  it("satellite invalid → uses first valid satellite", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S9Z", day: null, datatake: null });
    expect(result?.satellite).toBe("S1A");
  });
});

describe("pickArrivalView — full valid URL (no change)", () => {
  it("returns null when all params are already correct", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S1A", day: TODAY, datatake: "S1A-00001" });
    expect(result).toBeNull();
  });
});

describe("pickArrivalView — datatake deep link", () => {
  it("datatake-only deep link: fills satellite and day from the datatake", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: null, day: null, datatake: "S1A-00003" });
    // S1A-00003 is on YESTERDAY
    expect(result).toEqual({ satellite: "S1A", day: YESTERDAY, datatake: "S1A-00003" });
  });

  it("datatake deep link overrides conflicting satellite param", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S2A", day: null, datatake: "S1A-00001" });
    // datatake S1A-00001 belongs to S1A, not S2A
    expect(result?.satellite).toBe("S1A");
    expect(result?.datatake).toBe("S1A-00001");
  });

  it("datatake outside data window → falls through to defaults", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: null, day: null, datatake: "S9Z-99999" });
    // Falls back: first satellite S1A, day TODAY, first datatake S1A-00001
    expect(result?.satellite).toBe("S1A");
    expect(result?.datatake).toBe("S1A-00001");
  });

  it("deep link red (crit) datatake is kept, not replaced by first green", () => {
    const green = mkDtk({ id: "S1A-GREEN", unit: "S1A", startIso: `${TODAY}T08:00:00Z`, cls: "ok",   status: "Published" });
    const red   = mkDtk({ id: "S1A-RED",   unit: "S1A", startIso: `${TODAY}T10:00:00Z`, cls: "crit", status: "Failed" });
    const result = pickArrivalView([green, red], TODAY, {
      satellite: "S1A", day: TODAY, datatake: "S1A-RED",
    });
    // datatake found by id → returned as-is, no defaultDatatake called
    expect(result).toBeNull(); // satellite/day/datatake all already match → null
  });

  it("deep link grey (none) datatake is kept, not replaced by first green", () => {
    const green = mkDtk({ id: "S1A-GREEN", unit: "S1A", startIso: `${TODAY}T08:00:00Z`, cls: "ok",   status: "Published" });
    const grey  = mkDtk({ id: "S1A-GREY",  unit: "S1A", startIso: `${TODAY}T10:00:00Z`, cls: "none", status: "Processing" });
    const result = pickArrivalView([green, grey], TODAY, {
      satellite: null, day: null, datatake: "S1A-GREY",
    });
    // deep link found: satellite+day derived from grey datatake → returned with S1A-GREY id
    expect(result?.datatake).toBe("S1A-GREY");
  });
});

describe("pickArrivalView — default pick is chronologically first (compareDatatakesByTime)", () => {
  it("default datatake = chronologically first regardless of colour group", () => {
    // S1A-000 is at 08:00 (crit/red) — earliest by time, picked even though green exists
    const pool: AcqDatatake[] = [
      mkDtk({ id: "S1A-003", unit: "S1A", startIso: `${TODAY}T11:00:00Z`, cls: "none", status: "Processing" }),
      mkDtk({ id: "S1A-002", unit: "S1A", startIso: `${TODAY}T10:00:00Z`, cls: "warn", status: "Partial" }),
      mkDtk({ id: "S1A-001", unit: "S1A", startIso: `${TODAY}T09:00:00Z`, cls: "ok",   status: "Published" }),
      mkDtk({ id: "S1A-000", unit: "S1A", startIso: `${TODAY}T08:00:00Z`, cls: "crit", status: "Failed" }),
    ];
    const result = pickArrivalView(pool, TODAY, { satellite: null, day: null, datatake: null });
    expect(result?.datatake).toBe("S1A-000"); // earliest by startIso
  });

  it("chronologically first wins even when it has a later status group", () => {
    // S1A-000 at 08:00 is grey (processing); S1A-001 and S1A-002 at 09:00/10:00 are orange
    const pool: AcqDatatake[] = [
      mkDtk({ id: "S1A-002", unit: "S1A", startIso: `${TODAY}T10:00:00Z`, cls: "warn", status: "Partial" }),
      mkDtk({ id: "S1A-001", unit: "S1A", startIso: `${TODAY}T09:00:00Z`, cls: "warn", status: "Partial" }),
      mkDtk({ id: "S1A-000", unit: "S1A", startIso: `${TODAY}T08:00:00Z`, cls: "none", status: "Processing" }),
    ];
    const result = pickArrivalView(pool, TODAY, { satellite: null, day: null, datatake: null });
    expect(result?.datatake).toBe("S1A-000"); // earliest by startIso
  });

  it("two entries of the same group: earliest startIso chosen", () => {
    const pool: AcqDatatake[] = [
      mkDtk({ id: "S1A-002", unit: "S1A", startIso: `${TODAY}T10:00:00Z`, cls: "crit", status: "Failed" }),
      mkDtk({ id: "S1A-001", unit: "S1A", startIso: `${TODAY}T09:00:00Z`, cls: "crit", status: "Failed" }),
    ];
    const result = pickArrivalView(pool, TODAY, { satellite: null, day: null, datatake: null });
    expect(result?.datatake).toBe("S1A-001"); // earliest startIso
  });

  it("all processing (grey) → earliest by startIso", () => {
    const pool: AcqDatatake[] = [
      mkDtk({ id: "S1A-002", unit: "S1A", startIso: `${TODAY}T11:00:00Z`, cls: "none", status: "Processing" }),
      mkDtk({ id: "S1A-001", unit: "S1A", startIso: `${TODAY}T10:00:00Z`, cls: "none", status: "Processing" }),
    ];
    const result = pickArrivalView(pool, TODAY, { satellite: null, day: null, datatake: null });
    expect(result?.datatake).toBe("S1A-001"); // earliest startIso
  });
});

// ---------------------------------------------------------------------------
// pickArrivalView — day wins (current.day set, day wins over defaults)
// ---------------------------------------------------------------------------

describe("pickArrivalView — day wins (current.day set)", () => {
  it("satellite has data for the day → keeps satellite, picks first datatake", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S1A", day: TODAY, datatake: null });
    expect(result?.satellite).toBe("S1A");
    expect(result?.day).toBe(TODAY);
    expect(result?.datatake).toBe("S1A-00001");
  });

  it("satellite has no data for the day, another satellite does → switches satellite", () => {
    // S2A has no data on YESTERDAY; S1A does (S1A-00003)
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S2A", day: YESTERDAY, datatake: null });
    expect(result?.satellite).toBe("S1A");
    expect(result?.day).toBe(YESTERDAY);
    expect(result?.datatake).toBe("S1A-00003");
  });

  it("no satellite has data for the day, datatake null → returns null", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S1A", day: "2024-01-01", datatake: null });
    expect(result).toBeNull();
  });

  it("no satellite has data for the day, stale datatake → drops datatake", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S1A", day: "2024-01-01", datatake: "S1A-00001" });
    expect(result).toEqual({ satellite: "S1A", day: "2024-01-01", datatake: null });
  });

  it("satellite and datatake already correct → returns null", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S1A", day: TODAY, datatake: "S1A-00001" });
    expect(result).toBeNull();
  });

  it("stale datatake is on a different day → day wins, picks new datatake for the URL day", () => {
    // S1A-00003 is on YESTERDAY not TODAY; current.day=TODAY so day wins
    // datatake deep-link sees dtkDay≠current.day and falls through to day-wins path
    const result = pickArrivalView(MIXED, TODAY, { satellite: "S1A", day: TODAY, datatake: "S1A-00003" });
    expect(result?.satellite).toBe("S1A");
    expect(result?.day).toBe(TODAY);
    expect(result?.datatake).toBe("S1A-00001");
  });

  it("datatake found in this day, satellite null → fills satellite from dtk.unit", () => {
    const result = pickArrivalView(MIXED, TODAY, { satellite: null, day: TODAY, datatake: "S1A-00002" });
    expect(result).toEqual({ satellite: "S1A", day: TODAY, datatake: "S1A-00002" });
  });

  it("satellite null, no datatake → picks defaultSatellite for the day, picks first datatake", () => {
    // Simulates pushDayRef target after the fix: satellite=null, day set, datatake=null
    const result = pickArrivalView(MIXED, TODAY, { satellite: null, day: TODAY, datatake: null });
    expect(result?.satellite).toBe("S1A");
    expect(result?.day).toBe(TODAY);
    expect(result?.datatake).toBe("S1A-00001");
  });
});

// ---------------------------------------------------------------------------
// pickViewForSatellite
// ---------------------------------------------------------------------------

describe("pickViewForSatellite", () => {
  it("keeps currentDay if the new satellite has data that day", () => {
    const result = pickViewForSatellite(MIXED, TODAY, "S2A", TODAY);
    expect(result.satellite).toBe("S2A");
    expect(result.day).toBe(TODAY);
    expect(result.datatake).toBe("S2A-00001");
  });

  it("falls back to default day when satellite has no data on currentDay", () => {
    // S2A has no data on YESTERDAY
    const result = pickViewForSatellite(MIXED, TODAY, "S2A", YESTERDAY);
    expect(result.day).toBe(TODAY);
    expect(result.datatake).toBe("S2A-00001");
  });

  it("currentDay null → uses default day", () => {
    const result = pickViewForSatellite(MIXED, TODAY, "S1A", null);
    expect(result.day).toBe(TODAY);
    expect(result.datatake).toBe("S1A-00001");
  });

  it("picks first datatake by startIso then id (chronological)", () => {
    const result = pickViewForSatellite(MIXED, TODAY, "S1A", TODAY);
    // S1A has S1A-00001 (10:00) and S1A-00002 (12:00); 10:00 < 12:00 → S1A-00001
    expect(result.datatake).toBe("S1A-00001");
  });
});

// ---------------------------------------------------------------------------
// defaultDatatake — planned-entry preference
// ---------------------------------------------------------------------------

describe("defaultDatatake — planned entries are deprioritised", () => {
  it("pool with real + planned (planned sorts first chronologically) → a real entry is chosen, via pickArrivalView", () => {
    // Planned has earlier startIso → sorts first under compareDatatakesByTime.
    // Real has later startIso. defaultDatatake must still return the real one.
    const pool: AcqDatatake[] = [
      mkDtk({ id: "S1A-PLAN", unit: "S1A", startIso: `${TODAY}T08:00:00Z`, cls: "ok",   status: "Published", planned: true }),
      mkDtk({ id: "S1A-REAL", unit: "S1A", startIso: `${TODAY}T10:00:00Z`, cls: "warn", status: "Partial" }),
    ];
    const result = pickArrivalView(pool, TODAY, { satellite: null, day: null, datatake: null });
    expect(result?.datatake).toBe("S1A-REAL");
  });

  it("pool with only planned entries → a planned entry is chosen", () => {
    const pool: AcqDatatake[] = [
      mkDtk({ id: "S1A-PLAN-B", unit: "S1A", startIso: `${TODAY}T12:00:00Z`, cls: "none", status: "Planned", planned: true }),
      mkDtk({ id: "S1A-PLAN-A", unit: "S1A", startIso: `${TODAY}T09:00:00Z`, cls: "none", status: "Planned", planned: true }),
    ];
    const result = pickArrivalView(pool, TODAY, { satellite: null, day: null, datatake: null });
    // Both planned; compareDatatakesByTime picks earliest startIso → S1A-PLAN-A
    expect(result?.datatake).toBe("S1A-PLAN-A");
  });

  it("pickViewForSatellite on a day with real + planned → a real entry is chosen", () => {
    const pool: AcqDatatake[] = [
      mkDtk({ id: "S1A-PLAN", unit: "S1A", startIso: `${TODAY}T08:00:00Z`, cls: "ok",   status: "Published", planned: true }),
      mkDtk({ id: "S1A-REAL", unit: "S1A", startIso: `${TODAY}T10:00:00Z`, cls: "warn", status: "Partial" }),
    ];
    const result = pickViewForSatellite(pool, TODAY, "S1A", TODAY);
    expect(result.datatake).toBe("S1A-REAL");
  });
});

describe("compareDatatakesByTime (DEVOCS-312: chronological list)", () => {
  type Dt = Parameters<typeof compareDatatakesByTime>[0];
  const dt = (id: string, startIso: string, cls: string) => ({ id, startIso, cls } as unknown as Dt);

  it("orders by start time, ignoring the status colour", () => {
    const late = dt("S1C-2", "2026-12-01T10:00:00Z", "ok");
    const early = dt("S1C-1", "2026-12-01T08:00:00Z", "crit");
    const mid = dt("S1C-3", "2026-12-01T09:00:00Z", "unk");
    const sorted = [late, early, mid].sort(compareDatatakesByTime);
    expect(sorted.map((d) => d.id)).toEqual(["S1C-1", "S1C-3", "S1C-2"]);
  });

  it("breaks ties on equal start time by id", () => {
    const b = dt("S1C-20", "2026-12-01T08:00:00Z", "ok");
    const a = dt("S1C-10", "2026-12-01T08:00:00Z", "warn");
    expect([b, a].sort(compareDatatakesByTime).map((d) => d.id)).toEqual(["S1C-10", "S1C-20"]);
  });
});

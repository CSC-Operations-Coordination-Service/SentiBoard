import { describe, it, expect } from "vitest";
import { planFilesForDay, newestPerSatellite, sortBySatelliteOrder, planFileLabelDates, planFilesFromPlans, type PlanFile, type ApiPlan } from "./plan-filter";

function makePlan(overrides: Partial<PlanFile> & Pick<PlanFile, "validFrom" | "validTo" | "firstSeen">): PlanFile {
  return {
    satellite: "S1A",
    fileName: "plan.kml",
    url: "https://example.invalid/plan.kml",
    ...overrides,
  };
}

function makeApiPlan(overrides: Partial<ApiPlan>): ApiPlan {
  return {
    satellite_unit: "S1A",
    file_name: "s1a_mp_user_20261205t160000_20261219t180000",
    file_url: "https://sentinels.copernicus.eu/documents/d/sentinel/s1a_mp_user_20261205t160000_20261219t180000",
    valid_from: "2026-12-05T16:00:00Z",
    valid_to: "2026-12-19T18:00:00Z",
    ingestion_time: "2026-12-14T10:00:00Z",
    ...overrides,
  };
}

describe("planFilesForDay", () => {
  it("1. includes a file whose window starts mid-day (validFrom 10:00Z)", () => {
    const plan = makePlan({
      validFrom: "2026-12-14T10:00:00Z",
      validTo:   "2026-12-30T00:00:00Z",
      firstSeen: "2026-12-14T10:00:00Z",
    });
    expect(planFilesForDay([plan], "2026-12-14")).toEqual([plan]);
  });

  it("2. includes a file whose window ends mid-day (validTo 23:30Z)", () => {
    const plan = makePlan({
      validFrom: "2026-11-01T00:00:00Z",
      validTo:   "2026-12-14T23:30:00Z",
      firstSeen: "2026-11-01T00:00:00Z",
    });
    expect(planFilesForDay([plan], "2026-12-14")).toEqual([plan]);
  });

  it("3. excludes a file whose validTo is exactly 00:00Z of the queried day (no overlap)", () => {
    // validTo = 2026-12-15T00:00:00Z means the window ends exactly at start of Dec 15.
    // Querying Dec 15: dayStart = Dec15T00:00Z, dayEnd = Dec16T00:00Z.
    // Overlap: validFrom < dayEnd AND validTo > dayStart → validTo (Dec15T00:00Z) > dayStart (Dec15T00:00Z) is false.
    const plan = makePlan({
      validFrom: "2026-11-01T00:00:00Z",
      validTo:   "2026-12-15T00:00:00Z",
      firstSeen: "2026-11-01T00:00:00Z",
    });
    expect(planFilesForDay([plan], "2026-12-15")).toEqual([]);
  });

  it("4a. excludes a file for the day before validFrom", () => {
    const plan = makePlan({
      validFrom: "2026-12-15T00:00:00Z",
      validTo:   "2026-12-30T00:00:00Z",
      firstSeen: "2026-12-15T00:00:00Z",
    });
    expect(planFilesForDay([plan], "2026-12-14")).toEqual([]);
  });

  it("4b. excludes a file for the day after validTo", () => {
    const plan = makePlan({
      validFrom: "2026-11-01T00:00:00Z",
      validTo:   "2026-12-13T23:59:59Z",
      firstSeen: "2026-11-01T00:00:00Z",
    });
    expect(planFilesForDay([plan], "2026-12-14")).toEqual([]);
  });

  it("5. returns both overlapping files, newer firstSeen first", () => {
    const older = makePlan({
      validFrom: "2026-11-20T00:00:00Z",
      validTo:   "2026-12-20T00:00:00Z",
      firstSeen: "2026-11-20T00:00:00Z",
    });
    const newer = makePlan({
      validFrom: "2026-12-01T00:00:00Z",
      validTo:   "2026-12-25T00:00:00Z",
      firstSeen: "2026-12-01T00:00:00Z",
    });
    expect(planFilesForDay([older, newer], "2026-12-14")).toEqual([newer, older]);
  });

  it("6. tie-breaks same firstSeen by later validFrom first", () => {
    const sameTime = "2026-12-01T00:00:00Z";
    const earlier = makePlan({ validFrom: "2026-11-15T00:00:00Z", validTo: "2026-12-20T00:00:00Z", firstSeen: sameTime });
    const later   = makePlan({ validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-25T00:00:00Z", firstSeen: sameTime });
    expect(planFilesForDay([earlier, later], "2026-12-14")).toEqual([later, earlier]);
  });

  it("7. returns [] for an empty list", () => {
    expect(planFilesForDay([], "2026-12-14")).toEqual([]);
  });

  it("8. returns all matching files regardless of satellite", () => {
    const s1a = makePlan({ satellite: "S1A", validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-20T00:00:00Z", firstSeen: "2026-12-01T00:00:00Z" });
    const s2b = makePlan({ satellite: "S2B", validFrom: "2026-12-05T00:00:00Z", validTo: "2026-12-18T00:00:00Z", firstSeen: "2026-12-05T00:00:00Z" });
    const s3a = makePlan({ satellite: "S3A", validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-20T00:00:00Z", firstSeen: "2026-12-01T00:00:00Z" });
    const result = planFilesForDay([s1a, s2b, s3a], "2026-12-14");
    expect(result).toHaveLength(3);
    expect(result.map((p) => p.satellite).sort()).toEqual(["S1A", "S2B", "S3A"]);
  });

  it("10. uses UTC: a window ending 23:30Z is still included on that day, not on the next", () => {
    // This catches a local-timezone trap: if Date.parse were replaced with new Date().getDate()
    // in a +12h timezone, the 23:30Z end would appear as 11:30 the next day locally.
    const plan = makePlan({
      validFrom: "2026-11-01T00:00:00Z",
      validTo:   "2026-12-14T23:30:00Z",
      firstSeen: "2026-11-01T00:00:00Z",
    });
    // Dec 14: dayStart = Dec14T00:00Z < validTo (Dec14T23:30Z) → included
    expect(planFilesForDay([plan], "2026-12-14")).toHaveLength(1);
    // Dec 15: dayStart = Dec15T00:00Z > validTo (Dec14T23:30Z) → excluded (validTo < dayEnd doesn't satisfy validTo > dayStart)
    expect(planFilesForDay([plan], "2026-12-15")).toHaveLength(0);
  });
});

describe("newestPerSatellite", () => {
  it("9. keeps one file per satellite (the first in the already-sorted list)", () => {
    const s1a1 = makePlan({ satellite: "S1A", validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-20T00:00:00Z", firstSeen: "2026-12-05T00:00:00Z" });
    const s1a2 = makePlan({ satellite: "S1A", validFrom: "2026-11-15T00:00:00Z", validTo: "2026-12-10T00:00:00Z", firstSeen: "2026-11-15T00:00:00Z" });
    const s2a  = makePlan({ satellite: "S2A", validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-15T00:00:00Z", firstSeen: "2026-12-01T00:00:00Z" });
    // Input is already sorted as planFilesForDay would return: s1a1 (newer) before s1a2 (older).
    const result = newestPerSatellite([s1a1, s1a2, s2a]);
    expect(result).toEqual([s1a1, s2a]);
    expect(result.map((p) => p.satellite)).toEqual(["S1A", "S2A"]);
  });
});

describe("sortBySatelliteOrder", () => {
  it("E. orders by position in the supplied array, unknowns last", () => {
    const order = ["S1A", "S1C", "S2A"];
    const s2a = makePlan({ satellite: "S2A", validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-20T00:00:00Z", firstSeen: "2026-12-01T00:00:00Z" });
    const s1c = makePlan({ satellite: "S1C", validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-20T00:00:00Z", firstSeen: "2026-12-01T00:00:00Z" });
    const s1a = makePlan({ satellite: "S1A", validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-20T00:00:00Z", firstSeen: "2026-12-01T00:00:00Z" });
    const unk = makePlan({ satellite: "S9Z", validFrom: "2026-12-01T00:00:00Z", validTo: "2026-12-20T00:00:00Z", firstSeen: "2026-12-01T00:00:00Z" });
    const result = sortBySatelliteOrder([s2a, s1c, unk, s1a], order);
    expect(result.map((p) => p.satellite)).toEqual(["S1A", "S1C", "S2A", "S9Z"]);
  });
});

describe("planFileLabelDates", () => {
  it("A. midnight end: validTo 00:00Z shows the previous day", () => {
    // validTo 2026-12-25T00:00:00Z − 1 ms = last ms of Dec 24
    const file = makePlan({ validFrom: "2026-12-04T00:00:00Z", validTo: "2026-12-25T00:00:00Z", firstSeen: "2026-12-04T00:00:00Z" });
    expect(planFileLabelDates(file)).toEqual({ from: "04 Dec", to: "24 Dec 2026" });
  });

  it("B. mid-day end: validTo 18:00Z shows the same day", () => {
    // validTo 2026-12-25T18:00:00Z − 1 ms = 2026-12-25T17:59:59.999Z, still Dec 25
    const file = makePlan({ validFrom: "2026-12-04T00:00:00Z", validTo: "2026-12-25T18:00:00Z", firstSeen: "2026-12-04T00:00:00Z" });
    expect(planFileLabelDates(file)).toEqual({ from: "04 Dec", to: "25 Dec 2026" });
  });

  it("C. year-boundary window: year appears on both ends", () => {
    // from 2026, to 2027 → different years → both sides carry the year
    // validTo 2027-01-15T00:00:00Z − 1 ms = last ms of Jan 14 2027
    const file = makePlan({ validFrom: "2026-12-30T00:00:00Z", validTo: "2027-01-15T00:00:00Z", firstSeen: "2026-12-30T00:00:00Z" });
    expect(planFileLabelDates(file)).toEqual({ from: "30 Dec 2026", to: "14 Jan 2027" });
  });

  it("D. same-day window: year only on the to side", () => {
    const file = makePlan({ validFrom: "2026-12-14T06:00:00Z", validTo: "2026-12-14T23:00:00Z", firstSeen: "2026-12-14T06:00:00Z" });
    expect(planFileLabelDates(file)).toEqual({ from: "14 Dec", to: "14 Dec 2026" });
  });
});

describe("planFilesFromPlans", () => {
  it("F1. two plans same file_name: one PlanFile with the later ingestion_time as firstSeen", () => {
    const p1 = makeApiPlan({ ingestion_time: "2026-12-10T08:00:00Z" });
    const p2 = makeApiPlan({ ingestion_time: "2026-12-14T10:00:00Z" });
    const result = planFilesFromPlans([p1, p2]);
    expect(result).toHaveLength(1);
    expect(result[0].firstSeen).toBe("2026-12-14T10:00:00.000Z");
    expect(result[0].satellite).toBe("S1A");
    expect(result[0].fileName).toBe("s1a_mp_user_20261205t160000_20261219t180000");
  });

  it("F2. plan with file_name null is skipped", () => {
    const withFile = makeApiPlan({});
    const noFile   = makeApiPlan({ file_name: null });
    expect(planFilesFromPlans([withFile, noFile])).toHaveLength(1);
    expect(planFilesFromPlans([noFile])).toHaveLength(0);
  });

  it("F3. two satellites, different file_name: two PlanFile entries", () => {
    const s1 = makeApiPlan({ satellite_unit: "S1A", file_name: "s1a_file", file_url: "https://example.invalid/s1a" });
    const s2 = makeApiPlan({ satellite_unit: "S2A", file_name: "s2a_file", file_url: "https://example.invalid/s2a" });
    const result = planFilesFromPlans([s1, s2]);
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.satellite).sort()).toEqual(["S1A", "S2A"]);
  });

  it("F4. ingestion_time without 'Z' is treated as UTC; firstSeen ends in 'Z'", () => {
    const p = makeApiPlan({ ingestion_time: "2026-12-14T10:00:00" });
    const result = planFilesFromPlans([p]);
    expect(result).toHaveLength(1);
    expect(result[0].firstSeen).toBe("2026-12-14T10:00:00.000Z");
  });

  it("F5. ingestion_time with '+00:00' offset is handled correctly", () => {
    const p = makeApiPlan({ ingestion_time: "2026-12-14T10:00:00+00:00" });
    const result = planFilesFromPlans([p]);
    expect(result).toHaveLength(1);
    expect(result[0].firstSeen).toBe("2026-12-14T10:00:00.000Z");
  });

  it("F6. valid_from without 'Z' → validFrom ends in 'Z' and planFilesForDay picks the right day", () => {
    const p = makeApiPlan({
      valid_from: "2026-12-05T16:00:00",
      valid_to:   "2026-12-19T18:00:00",
    });
    const result = planFilesFromPlans([p]);
    expect(result).toHaveLength(1);
    expect(result[0].validFrom.endsWith("Z")).toBe(true);
    expect(result[0].validTo.endsWith("Z")).toBe(true);
    // 2026-12-14 is within [2026-12-05T16:00:00Z, 2026-12-19T18:00:00Z)
    expect(planFilesForDay(result, "2026-12-14")).toHaveLength(1);
    // 2026-12-04 is before validFrom
    expect(planFilesForDay(result, "2026-12-04")).toHaveLength(0);
  });

  it("F7. valid_from with '+00:00' is kept correct; planFilesForDay still works", () => {
    const p = makeApiPlan({
      valid_from: "2026-12-05T16:00:00+00:00",
      valid_to:   "2026-12-19T18:00:00+00:00",
    });
    const result = planFilesFromPlans([p]);
    expect(result).toHaveLength(1);
    expect(planFilesForDay(result, "2026-12-14")).toHaveLength(1);
  });

  it("F8. null ingestion_time → firstSeen is epoch sentinel, still returns a PlanFile", () => {
    const p = makeApiPlan({ ingestion_time: null });
    const result = planFilesFromPlans([p]);
    expect(result).toHaveLength(1);
    expect(result[0].firstSeen).toBe("1970-01-01T00:00:00Z");
  });

  it("F8b. malformed ingestion_time (NaN from Date.parse) → falls back to epoch sentinel", () => {
    const p = makeApiPlan({ ingestion_time: "not-a-date" });
    const result = planFilesFromPlans([p]);
    expect(result).toHaveLength(1);
    expect(result[0].firstSeen).toBe("1970-01-01T00:00:00Z");
  });

  it("F9. empty input → empty output", () => {
    expect(planFilesFromPlans([])).toHaveLength(0);
  });
});

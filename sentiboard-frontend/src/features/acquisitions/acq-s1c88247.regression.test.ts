/**
 * Regression test for S1C-88247 (2026-12-14 00:04:58–00:12:25 UTC, IW ascending pass).
 *
 * Bug: the ascending formula change must produce a northward track over North America.
 * This confirms that with a fresh S1C TLE the sensing midpoint is in western Canada and
 * the orbit track moves north during sensing (ascending pass toward Inuvik).
 *
 * S1C TLE: Celestrak, epoch 2026-12-29 (NORAD 62261).
 */
import { describe, expect, it } from "vitest";
import { prepDatatake, subPoint } from "./acqGeometry";
import { buildDatatakes, type ApiOrbit, type ApiDatatake } from "./adapter";

const S1C_TLE: ApiOrbit = {
  name: "SENTINEL-1C",
  satellite_unit: "S1C",
  norad_id: "62261",
  epoch: "2026-12-29T05:14:00Z",
  line1: "1 62261U 24235A   26363.21831205  .00000051  00000+0  20442-4 0  9996",
  line2: "2 62261  98.1824   7.7333 0001250  89.8543 270.2800 14.59200627109857",
};

const START_ISO = "2026-12-14T00:04:58Z";
const STOP_ISO  = "2026-12-14T00:12:25Z";

function makeRecord(over: Partial<ApiDatatake> = {}): ApiDatatake {
  return {
    id: "S1C-88247",
    datatake_id: "88247",
    mission: "S1",
    satellite_unit: "S1C",
    observation_time_start: START_ISO,
    observation_time_stop: STOP_ISO,
    instrument_mode: "IW",
    polarization: "DV",
    absolute_orbit: "50000",
    products: [],
    completeness: { L0: 100, L1: 100, L2: null },
    completeness_status: {
      acquisition: { status: "ACQUIRED", percentage: 100 },
      publication: { status: "PUBLISHED", percentage: 100 },
    },
    cams_tickets: [],
    ...over,
  };
}

describe("S1C-88247 regression — ascending pass, Dec-14 2026", () => {
  it("sensing midpoint is over North America (lat > 45°N, lon in western Canada)", () => {
    const [d] = buildDatatakes([makeRecord()], [], [S1C_TLE]).datatakes;
    // S1C at 2026-12-14 00:08:41 UTC: ascending over Saskatchewan/BC
    expect(d.lat).toBeGreaterThan(45);
    expect(d.lat).toBeLessThan(80);
    expect(d.lon).toBeGreaterThan(-150);
    expect(d.lon).toBeLessThan(-80);
  });

  it("track moves north during sensing (ascending pass toward Inuvik)", () => {
    const [d] = buildDatatakes([makeRecord()], [], [S1C_TLE]).datatakes;
    expect(d.ascending).toBe(true);

    const todayMs = Date.parse("2026-12-14T00:00:00Z");
    const prep = prepDatatake(d, todayMs);
    const startMin = prep.t;
    const endMin = prep.t + d.sensingS / 60;
    const startPt = subPoint(prep, startMin);
    const endPt   = subPoint(prep, endMin);
    // End lat > start lat: satellite moving northward
    expect(endPt[1]).toBeGreaterThan(startPt[1]);
  });
});

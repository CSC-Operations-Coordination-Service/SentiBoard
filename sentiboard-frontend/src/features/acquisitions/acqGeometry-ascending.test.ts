/**
 * Proves bug 2 in acqGeometry.ts:
 *   prepDatatake always uses uc = π − asin(su) (the descending branch).
 *   For datatakes on an ascending pass the satellite moves in the wrong direction
 *   and the computed footprint is mirrored north/south.
 *
 * Strategy: for each test datatake, the mid-sensing sub-satellite point is known
 * exactly from SGP4 (that is how adapter.ts builds lat/lon).  Seeding prepDatatake
 * with that exact lat/lon means subPoint(prep, tc) must reproduce it at t = tc.
 * We then advance to tc + 5 min and tc + 30 min and compare the interpolated
 * track against SGP4, checking:
 *   - error in km (how far off is the interpolated position?)
 *   - north/south direction agreement (sign of Δlat vs SGP4)
 *
 * The TLEs below are real values used by the presentation branch's orbit-interp.test.ts
 * (feature/DEVOCS-224-presentation-mock), fetched from /orbit/ on 2026-12-28.
 */

import { describe, expect, it } from "vitest";
import { satrecsByUnit, subSatellitePoint, periodMinutes } from "./orbit";
import { prepDatatake, subPoint } from "./acqGeometry";
import type { Tle } from "./orbit";

// ── fixtures ──────────────────────────────────────────────────────────────────

const FIXTURE: Tle[] = [
  {
    // S1A — inclination 98.16° in TLE
    satellite_unit: "S1A",
    line1: "1 39634U 14016A   26361.97348312  .00000190  00000+0  46652-4 0  9998",
    line2: "2 39634  98.1574   6.5241 0001339  83.2717 276.8637 14.62523511678294",
  },
  {
    // S2A — inclination 98.56° in TLE
    satellite_unit: "S2A",
    line1: "1 40697U 15028A   26361.92077716 -.00000143  00000+0 -38054-4 0  9992",
    line2: "2 40697  98.5622  73.9230 0001190  86.7921 273.3398 14.30819774601431",
  },
  {
    // S5P — inclination 98.82° in TLE (sun-synchronous, always ascending at equator)
    satellite_unit: "S5P",
    line1: "1 42969U 17064A   26361.82728725  .00000013  00000+0  27101-4 0  9995",
    line2: "2 42969  98.8162 302.7627 0001382  81.9952 278.1380 14.19506814477030",
  },
];

// REF (12:00 UTC) — all three satellites on a descending pass.
// REF + 50 min (12:50 UTC) — all three on an ascending pass.
// Verified by the presentation branch's test suite.
const DAY_START = new Date("2026-12-28T00:00:00Z");
const REF_DESC = new Date("2026-12-28T12:00:00Z");
const REF_ASC = new Date("2026-12-28T12:50:00Z");

// ── helpers ───────────────────────────────────────────────────────────────────

function haversineKm(
  lat1: number, lon1: number,
  lat2: number, lon2: number,
): number {
  const R = 6371;
  const d2r = Math.PI / 180;
  const φ1 = lat1 * d2r, φ2 = lat2 * d2r;
  const dφ = (lat2 - lat1) * d2r;
  const dλ = (lon2 - lon1) * d2r;
  const a =
    Math.sin(dφ / 2) ** 2 +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe("prepDatatake ascending/descending branch (bug 2)", () => {
  const satrecs = satrecsByUnit(FIXTURE);

  for (const unit of ["S1A", "S2A", "S5P"] as const) {
    for (const { label, refDate, expectAscending } of [
      { label: "descending @ 12:00 UTC", refDate: REF_DESC, expectAscending: false },
      { label: "ascending  @ 12:50 UTC", refDate: REF_ASC,  expectAscending: true  },
    ]) {
      it(`${unit} ${label}: t+5 and t+30 error, north/south direction`, () => {
        const satrec = satrecs.get(unit);
        expect(satrec).toBeDefined();

        // Mid-sensing reference: exactly what adapter.ts puts in lat/lon.
        const tc = (refDate.getTime() - DAY_START.getTime()) / 60_000;
        const p0 = subSatellitePoint(satrec!, refDate);
        const p1m = subSatellitePoint(satrec!, new Date(refDate.getTime() + 60_000));
        expect(p0).not.toBeNull();
        expect(p1m).not.toBeNull();

        // Confirm which branch we are on (ascending = latitude increasing).
        const actuallyAscending = p1m!.lat > p0!.lat;
        expect(actuallyAscending).toBe(expectAscending);

        const periodMin = periodMinutes(satrec!);
        // Per-satellite inclination from TLE (satrec.inclo is in radians).
        const inclDeg = satrec!.inclo * (180 / Math.PI);

        // Build a minimal datatake object the way adapter.ts does.
        const dt = {
          lat: p0!.lat,
          lon: p0!.lon,
          swathKm: 290,
          periodMin,
          // startIso such that mid-sensing (tc = t + sensingS/120) equals refDate.
          // Using sensingS = 0 for simplicity; tc then equals t.
          startIso: refDate.toISOString(),
          sensingS: 0,
          ascending: actuallyAscending,
          inclDeg,
        };
        const todayMs = DAY_START.getTime();
        const prep = prepDatatake(dt, todayMs);

        // t = 0: seed point must be reproduced exactly.
        const [lon0, lat0] = subPoint(prep, tc);
        const errAt0 = haversineKm(p0!.lat, p0!.lon, lat0, lon0);
        expect(errAt0).toBeLessThan(0.1); // seeding accuracy

        // t + 5 min: check direction (north or south) and total error.
        const refPlus5 = new Date(refDate.getTime() + 5 * 60_000);
        const sgp4At5 = subSatellitePoint(satrec!, refPlus5);
        expect(sgp4At5).not.toBeNull();
        const [lon5, lat5] = subPoint(prep, tc + 5);
        const errAt5 = haversineKm(sgp4At5!.lat, sgp4At5!.lon, lat5, lon5);

        // North/south direction: sign(Δlat from SGP4) must match sign(Δlat from interp)
        const sgp4Dir5 = sgp4At5!.lat - p0!.lat;
        const interpDir5 = lat5 - lat0;

        console.log(
          `\n${unit} @ ${label} (ascending=${actuallyAscending}, incl=${inclDeg.toFixed(2)}°, period=${periodMin.toFixed(2)} min):\n` +
          `  t+5  min: SGP4 (${sgp4At5!.lat.toFixed(2)}°, ${sgp4At5!.lon.toFixed(2)}°)` +
          ` | interp (${lat5.toFixed(2)}°, ${lon5.toFixed(2)}°)` +
          ` | error ${errAt5.toFixed(1)} km | sgp4Δlat ${sgp4Dir5.toFixed(2)}° interpΔlat ${interpDir5.toFixed(2)}°`,
        );

        // t + 30 min.
        const refPlus30 = new Date(refDate.getTime() + 30 * 60_000);
        const sgp4At30 = subSatellitePoint(satrec!, refPlus30);
        expect(sgp4At30).not.toBeNull();
        const [lon30, lat30] = subPoint(prep, tc + 30);
        const errAt30 = haversineKm(sgp4At30!.lat, sgp4At30!.lon, lat30, lon30);

        console.log(
          `  t+30 min: SGP4 (${sgp4At30!.lat.toFixed(2)}°, ${sgp4At30!.lon.toFixed(2)}°)` +
          ` | interp (${lat30.toFixed(2)}°, ${lon30.toFixed(2)}°)` +
          ` | error ${errAt30.toFixed(1)} km`,
        );

        // Both ascending and descending passes must agree on direction and stay < 100 km at t+5.
        expect(Math.sign(sgp4Dir5), `${expectAscending ? "ascending" : "descending"} pass: north/south direction should agree`).toBe(
          Math.sign(interpDir5),
        );
        expect(errAt5, `error at t+5 should be < 100 km`).toBeLessThan(100);
        expect(errAt30, `error at t+30 should be < 500 km`).toBeLessThan(500);
      });
    }
  }

  it("fallback: omitting inclDeg still uses 98.6° default and passes", () => {
    // S2A (incl 98.56°) is closest to 98.6° — the fallback should give similar results.
    const satrec = satrecs.get("S2A")!;
    const p0 = subSatellitePoint(satrec, REF_DESC);
    expect(p0).not.toBeNull();
    const periodMin = periodMinutes(satrec);
    const tc = (REF_DESC.getTime() - DAY_START.getTime()) / 60_000;

    // No inclDeg — relies on INC_DEFAULT_DEG = 98.6
    const dt = {
      lat: p0!.lat,
      lon: p0!.lon,
      swathKm: 290,
      periodMin,
      startIso: REF_DESC.toISOString(),
      sensingS: 0,
      ascending: false,
    };
    const prep = prepDatatake(dt, DAY_START.getTime());
    const [lon0, lat0] = subPoint(prep, tc);
    const errAt0 = haversineKm(p0!.lat, p0!.lon, lat0, lon0);
    expect(errAt0).toBeLessThan(0.1);

    const sgp4At5 = subSatellitePoint(satrec, new Date(REF_DESC.getTime() + 5 * 60_000));
    const [lon5, lat5] = subPoint(prep, tc + 5);
    const errAt5 = haversineKm(sgp4At5!.lat, sgp4At5!.lon, lat5, lon5);
    // S2A incl is very close to 98.6° so error should still be < 100 km
    expect(errAt5).toBeLessThan(100);
  });
});

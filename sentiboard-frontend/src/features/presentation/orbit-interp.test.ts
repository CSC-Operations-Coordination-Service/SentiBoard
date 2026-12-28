// Proves that the client-side orbit interpolation (makeOrbitRef / subPointOrb) stays close
// to SGP4 (satellite.js) over a 30-minute window.
// TLEs are real values fetched from /orbit/ on 2026-12-28.
import { describe, expect, it } from "vitest";
import { satrecsByUnit, subSatellitePoint, periodMinutes } from "@/features/acquisitions/orbit";
import { makeOrbitRef, subPointOrb } from "./orbit-interp";
import type { Tle } from "@/features/acquisitions/orbit";

const FIXTURE: Tle[] = [
  {
    satellite_unit: "S1A",
    line1: "1 39634U 14016A   26361.97348312  .00000190  00000+0  46652-4 0  9998",
    line2: "2 39634  98.1574   6.5241 0001339  83.2717 276.8637 14.62523511678294",
  },
  {
    satellite_unit: "S2A",
    line1: "1 40697U 15028A   26361.92077716 -.00000143  00000+0 -38054-4 0  9992",
    line2: "2 40697  98.5622  73.9230 0001190  86.7921 273.3398 14.30819774601431",
  },
  {
    satellite_unit: "S5P",
    line1: "1 42969U 17064A   26361.82728725  .00000013  00000+0  27101-4 0  9995",
    line2: "2 42969  98.8162 302.7627 0001382  81.9952 278.1380 14.19506814477030",
  },
];

const DAY_START = new Date("2026-12-28T00:00:00Z");

// Two reference times ~half an orbit apart; all three satellites are
// descending at REF and ascending at REF_PLUS_50.
const REF_CASES = [
  { label: "REF (12:00 UTC)", ref: new Date("2026-12-28T12:00:00Z"), expectedAscending: false },
  { label: "REF+50 min (12:50 UTC)", ref: new Date("2026-12-28T12:50:00Z"), expectedAscending: true },
] as const;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const d2r = Math.PI / 180;
  const φ1 = lat1 * d2r;
  const φ2 = lat2 * d2r;
  const dφ = (lat2 - lat1) * d2r;
  const dλ = (lon2 - lon1) * d2r;
  const a = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

describe("orbit-interp accuracy vs SGP4", () => {
  const satrecs = satrecsByUnit(FIXTURE);

  for (const unit of ["S1A", "S2A", "S5P"] as const) {
    for (const { label, ref, expectedAscending } of REF_CASES) {
      it(`${unit} @ ${label}: direction correct, error < 100/250 km`, () => {
        const satrec = satrecs.get(unit);
        expect(satrec).toBeDefined();

        const tc = (ref.getTime() - DAY_START.getTime()) / 60_000;

        const p0 = subSatellitePoint(satrec!, ref);
        const p1m = subSatellitePoint(satrec!, new Date(ref.getTime() + 60_000));
        expect(p0).not.toBeNull();
        expect(p1m).not.toBeNull();

        const ascending = p1m!.lat > p0!.lat;
        const periodMin = periodMinutes(satrec!);

        // Confirm the fixture covers both branches
        expect(ascending).toBe(expectedAscending);

        const sat = { unit, lat: p0!.lat, lon: p0!.lon, periodMin, ascending };
        const orb = makeOrbitRef(sat, tc);

        const DTS = [0, 5, 30] as const;
        const rows: { dt: number; sgp4Lat: number; sgp4Lon: number; orbLat: number; orbLon: number; errorKm: number }[] = [];

        for (const dt of DTS) {
          const testMs = ref.getTime() + dt * 60_000;
          const sgp4 = subSatellitePoint(satrec!, new Date(testMs));
          expect(sgp4).not.toBeNull();
          const [orbLon, orbLat] = subPointOrb(orb, tc + dt);
          const errorKm = haversineKm(sgp4!.lat, sgp4!.lon, orbLat, orbLon);
          rows.push({ dt, sgp4Lat: sgp4!.lat, sgp4Lon: sgp4!.lon, orbLat, orbLon, errorKm });
        }

        // Report errors to the test runner output
        console.log(`\n${unit} @ ${label} (ascending=${ascending}, period=${periodMin.toFixed(2)} min):`);
        for (const r of rows) {
          console.log(
            `  t+${String(r.dt).padStart(2, " ")} min: SGP4 (${r.sgp4Lat.toFixed(2)}°, ${r.sgp4Lon.toFixed(2)}°)` +
            ` | interp (${r.orbLat.toFixed(2)}°, ${r.orbLon.toFixed(2)}°) | error ${r.errorKm.toFixed(1)} km`,
          );
        }

        // t=0: exact — interp is seeded from this point
        expect(rows[0].errorKm).toBeLessThan(0.1);

        // t+5 min: north/south direction must agree (sign check)
        const sgp4Dir5 = rows[1].sgp4Lat - rows[0].sgp4Lat;
        const orbDir5 = rows[1].orbLat - rows[0].orbLat;
        expect(Math.sign(sgp4Dir5)).toBe(Math.sign(orbDir5));

        // Accuracy limits: positions are recomputed from the TLE every 5 min,
        // and 100 km is about 6 px on the presentation globe.
        expect(rows[1].errorKm).toBeLessThan(100);
        expect(rows[2].errorKm).toBeLessThan(250);
      });
    }
  }
});

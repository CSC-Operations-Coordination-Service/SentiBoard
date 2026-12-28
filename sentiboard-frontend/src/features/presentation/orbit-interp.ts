// Pure orbit interpolation — no browser or server dependencies.
// Formulae from acqGeometry.ts:36-38,86-113; ascending-branch fix added here.
import type { SatellitePosition } from "./satellite-positions";

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const INC = 98.6 * D2R;   // shared Sentinel inclination
const WE = 360 / 1436.07; // Earth rotation, deg/min

export interface OrbitRef {
  uc: number;
  lon0: number;
  tc: number;       // reference time, minutes from day start
  periodMin: number;
}

/** Build an orbital reference frame from a known sub-satellite point.
 *  Uses the ascending/descending branch from sat.ascending (computed server-side). */
export function makeOrbitRef(sat: SatellitePosition, tc: number): OrbitRef {
  const su = Math.sin(sat.lat * D2R) / Math.sin(INC);
  const asinSu = Math.asin(Math.max(-1, Math.min(1, su)));
  const uc = sat.ascending ? asinSu : Math.PI - asinSu;
  const lon0 =
    sat.lon
    - Math.atan2(Math.cos(INC) * Math.sin(uc), Math.cos(uc)) * R2D
    + WE * tc;
  return { uc, lon0, tc, periodMin: sat.periodMin };
}

/** Predict [lon, lat] in degrees at time t (minutes from day start). */
export function subPointOrb(orb: OrbitRef, t: number): [lon: number, lat: number] {
  const u = orb.uc + (2 * Math.PI * (t - orb.tc)) / orb.periodMin;
  const lat = Math.asin(Math.sin(INC) * Math.sin(u)) * R2D;
  const lon =
    orb.lon0
    + Math.atan2(Math.cos(INC) * Math.sin(u), Math.cos(u)) * R2D
    - WE * t;
  return [((lon + 540) % 360) - 180, lat];
}

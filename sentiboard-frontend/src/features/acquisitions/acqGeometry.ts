/**
 * Orbital-mechanics helpers for the acquisitions globe.
 * Ported verbatim from §5 of docs/acquisitions-prototype-ref.md.
 * All angles in degrees unless noted; [lon, lat] order throughout.
 */

import { ShapeUtils, Vector2 } from "three";
import type { AcqDatatake } from "./types";

/**
 * Globe zoom at which the whole globe is visible (HOME_VIEW / ⌖ reset).
 * Used as the lower clamp in fitZoom so that full-orbit footprints fly to
 * exactly the whole-globe view rather than to a fixed magic number.
 */
export const HOME_ZOOM = 1;

/**
 * Vertical FOV (degrees) of the Three.js PerspectiveCamera in ThreeEarth.tsx.
 * ThreeEarth imports this constant so the two files stay in sync.
 */
export const GLOBE_FOV_DEG = 45;

/**
 * Globe radius as a fraction of min(W, H) at zoom=1.
 * applyView in AcquisitionsGlobe.tsx imports this constant.
 */
export const GLOBE_RADIUS_FRAC = 0.39;

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

const TAN_HALF_FOV = Math.tan((GLOBE_FOV_DEG / 2) * D2R);
const GLOBE_FIT_FRAC = 0.3;

/** Fallback inclination (degrees) used when no per-satellite value is available (e.g. mock data). */
const INC_DEFAULT_DEG = 98.6;
/** Earth rotation, degrees per sidereal minute. */
const WE = 360 / 1436.07;
/** Earth circumference (km), used to compute along-track distance from sensing duration. */
const EARTH_CIRC_KM = 2 * Math.PI * 6371;
/** Maximum along-track arc per row (km) — keeps every chord midpoint above the FILL_R sphere. */
const MAX_ROW_KM = 100;
/** Maximum across-track arc per slerp step (km). */
export const MAX_STEP_KM = 500;
/** Minimum along-track rows; keeps outline and pick area smooth for short datatakes. */
const MIN_ROWS = 12;
/** Maximum along-track rows; bounds the vertex count. */
const MAX_ROWS = 500;

/** [lon, lat] geographic point. */
export type GeoPoint = [lon: number, lat: number];

/** Pre-computed orbital constants for one datatake, derived from its centre lat/lon and t. */
export interface PreparedDatatake {
  t: number;          // minutes from the page's todayMs (negative = yesterday)
  dur: number;        // sensing duration, seconds
  lat: number;
  lon: number;
  swathKm: number;
  periodMin: number;
  tc: number;         // time of sub-point crossing the centre latitude
  uc: number;         // argument of latitude at tc
  lon0: number;       // longitude reference
  inc: number;        // orbital inclination, radians
}

/** Left/right edge points and closed ring describing the swept footprint. */
export interface FootprintGeometry {
  left: GeoPoint[];  // left-edge points  (n+1 for n along-track rows)
  right: GeoPoint[]; // right-edge points (n+1)
  ring: GeoPoint[];  // closed ring: left + reversed(right) + left[0]
}

/**
 * Minutes from the page's todayMs to this datatake's sensing start.
 * Negative when the sensing started yesterday.
 */
export function minutesFromMidnight(startIso: string, todayMs: number): number {
  return (Date.parse(startIso) - todayMs) / 60_000;
}

/**
 * Pre-compute the orbital constants needed by subPoint and buildFootprint.
 * One call per datatake per page load.
 */
export function prepDatatake(
  dt: Pick<AcqDatatake, "lat" | "lon" | "swathKm" | "periodMin" | "startIso" | "sensingS" | "ascending"> & { inclDeg?: number },
  todayMs: number,
): PreparedDatatake {
  const t = minutesFromMidnight(dt.startIso, todayMs);
  const dur = dt.sensingS;
  const tc = t + dur / 120;
  const inc = (dt.inclDeg ?? INC_DEFAULT_DEG) * D2R;
  const su = Math.sin(dt.lat * D2R) / Math.sin(inc);
  const asinSu = Math.asin(Math.max(-1, Math.min(1, su)));
  const uc = dt.ascending ? asinSu : Math.PI - asinSu;
  const lon0 =
    dt.lon -
    Math.atan2(Math.cos(inc) * Math.sin(uc), Math.cos(uc)) * R2D +
    WE * tc;
  return { t, dur, lat: dt.lat, lon: dt.lon, swathKm: dt.swathKm, periodMin: dt.periodMin, tc, uc, lon0, inc };
}

/**
 * Sub-satellite point at time t (minutes from todayMs).
 * Returns [lon, lat].
 */
export function subPoint(d: PreparedDatatake, t: number): GeoPoint {
  const u = d.uc + (2 * Math.PI * (t - d.tc)) / d.periodMin;
  const lat = Math.asin(Math.sin(d.inc) * Math.sin(u)) * R2D;
  const lon =
    d.lon0 +
    Math.atan2(Math.cos(d.inc) * Math.sin(u), Math.cos(u)) * R2D -
    WE * t;
  return [((lon + 540) % 360) - 180, lat];
}

/**
 * Destination point at distance km along bearing brng from p.
 * Returns [lon, lat].
 */
export function dest(p: GeoPoint, brng: number, km: number): GeoPoint {
  const d = km / 6371;
  const la1 = p[1] * D2R;
  const lo1 = p[0] * D2R;
  const b = brng * D2R;
  const la2 = Math.asin(
    Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(b),
  );
  const lo2 =
    lo1 +
    Math.atan2(
      Math.sin(b) * Math.sin(d) * Math.cos(la1),
      Math.cos(d) - Math.sin(la1) * Math.sin(la2),
    );
  return [((lo2 * R2D + 540) % 360) - 180, la2 * R2D];
}

/**
 * Initial bearing from a to b, in degrees.
 */
export function bearing(a: GeoPoint, b: GeoPoint): number {
  const la1 = a[1] * D2R;
  const la2 = b[1] * D2R;
  const dl = (b[0] - a[0]) * D2R;
  return (
    Math.atan2(
      Math.sin(dl) * Math.cos(la2),
      Math.cos(la1) * Math.sin(la2) -
        Math.sin(la1) * Math.cos(la2) * Math.cos(dl),
    ) * R2D
  );
}

/** Fill radius: just above the earth sphere (1.0) but below the outline. */
export const FILL_R = 1.004;
/** Outline radius: above FILL_R so the outline always draws over the fill. */
export const OUTLINE_R = 1.005;

/**
 * Convert [lon, lat] to earth-local XYZ at radius r.
 * Uses the same (lon + 90) longitude offset as the globe's ThreeEarth coordinate system.
 */
export function geoToXyz(lon: number, lat: number, r: number): [number, number, number] {
  const φ = lat * D2R;
  const λ = (lon + 90) * D2R;
  return [Math.cos(φ) * Math.sin(λ) * r, Math.sin(φ) * r, Math.cos(φ) * Math.cos(λ) * r];
}

/**
 * Build the indexed fill mesh for one datatake footprint.
 *
 * Row count is fp.left.length (adaptive from buildFootprint).
 * Across-track slerp steps: ceil(swathKm / MAX_STEP_KM), min 1.
 * Every chord midpoint stays above the earth sphere (radius 1.0 scene units).
 *
 * Returns earth-local XYZ positions at FILL_R and a Uint16 index buffer.
 * No browser or Three.js dependencies — safe to call in Vitest.
 */
export function buildFootprintFill(
  fp: FootprintGeometry,
  swathKm: number,
): { positions: Float32Array; indices: Uint16Array } {
  const slerpSteps = Math.max(1, Math.ceil(swathKm / MAX_STEP_KM));
  const cols = slerpSteps + 1;
  const rows = fp.left.length;

  const positions = new Float32Array(rows * cols * 3);
  for (let k = 0; k < rows; k++) {
    const [lx, ly, lz] = geoToXyz(fp.left[k][0], fp.left[k][1], FILL_R);
    const [rx, ry, rz] = geoToXyz(fp.right[k][0], fp.right[k][1], FILL_R);
    for (let s = 0; s <= slerpSteps; s++) {
      const f = s / slerpSteps;
      const mx = lx + f * (rx - lx);
      const my = ly + f * (ry - ly);
      const mz = lz + f * (rz - lz);
      const len = Math.sqrt(mx * mx + my * my + mz * mz);
      const base = (k * cols + s) * 3;
      positions[base    ] = (mx / len) * FILL_R;
      positions[base + 1] = (my / len) * FILL_R;
      positions[base + 2] = (mz / len) * FILL_R;
    }
  }

  // Index buffer: (rows−1) × slerpSteps × 2 triangles × 3 indices
  const indices = new Uint16Array((rows - 1) * slerpSteps * 6);
  let ii = 0;
  for (let k = 0; k < rows - 1; k++) {
    for (let s = 0; s < slerpSteps; s++) {
      const tl = k * cols + s;
      const tr = k * cols + s + 1;
      const bl = (k + 1) * cols + s;
      const br = (k + 1) * cols + s + 1;
      indices[ii++] = tl; indices[ii++] = bl; indices[ii++] = br;
      indices[ii++] = tl; indices[ii++] = br; indices[ii++] = tr;
    }
  }

  return { positions, indices };
}

/**
 * Build the swept footprint for one datatake.
 * Row count n is adaptive: ceil(trackKm / MAX_ROW_KM), clamped to [MIN_ROWS, MAX_ROWS].
 * left[]/right[] each have n+1 points; ring is closed (2n+3 pts).
 */
export function buildFootprint(d: PreparedDatatake): FootprintGeometry {
  const trackKm = (d.dur / 60 / d.periodMin) * EARTH_CIRC_KM;
  const n = Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.ceil(trackKm / MAX_ROW_KM)));
  const left: GeoPoint[] = [];
  const right: GeoPoint[] = [];
  const t0 = d.t;
  const t1 = d.t + d.dur / 60;
  for (let k = 0; k <= n; k++) {
    const t = t0 + ((t1 - t0) * k) / n;
    const p = subPoint(d, t);
    const q = subPoint(d, t + 0.05);
    const b = bearing(p, q);
    left.push(dest(p, b - 90, d.swathKm / 2));
    right.push(dest(p, b + 90, d.swathKm / 2));
  }
  const ring: GeoPoint[] = [...left, ...right.slice().reverse(), left[0]];
  return { left, right, ring };
}

/**
 * Seconds-into-day for the simulation clock when a datatake is selected.
 *
 * Uses the mid-sensing crossing point (prep.tc) so the satellite dot appears
 * at the footprint centre for every mission. The result is clamped to
 * [0, 86399]: no wrapping. The sim day (simDayMs) is fixed to the datatake's
 * acquisition day, so a value of e.g. 86430 would place the satellite ~1 orbit
 * too early (the rAF's % 86400 would wrap it to 30 s, which is correct for
 * local midnight but would be read as 00:00:30 on the datatake's day — a
 * different instant than the actual mid-sensing). Clamping to 86399 keeps
 * the dot at the last second of the datatake's day, which is visually
 * indistinguishable from the true mid-sensing for any near-midnight case.
 */
export function simSecondsForDatatake(prep: PreparedDatatake): number {
  return Math.max(0, Math.min(86399, prep.tc * 60));
}

/**
 * Convert a pointer event position to Three.js NDC [-1, 1].
 * No view-offset parameter: setViewOffset modifies the camera's projection
 * matrix, so raycaster.setFromCamera already handles it via projectionMatrixInverse.
 * Passing anything other than standard +1 would double-correct and shift the hit area.
 */
export function pointerToNdc(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  return {
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: -((clientY - rect.top) / rect.height) * 2 + 1,
  };
}

/** Camera distance (globe-radii) for a candidate zoom, using the same formula as applyView. */
function cameraDistForZoom(zoom: number, W: number, H: number): number {
  const radiusPx = GLOBE_RADIUS_FRAC * Math.min(W, H) * zoom;
  return Math.sqrt(1 + (H / (2 * radiusPx * TAN_HALF_FOV)) ** 2);
}

/**
 * True when every visible ring point projects within want pixels of centre.
 * Points at or past the horizon (cos θ ≤ 1/d) are treated as "doesn't fit".
 */
function footprintFits(thetas: number[], want: number, d: number, H: number): boolean {
  const cosHorizon = 1 / d;
  return thetas.every((θ) => {
    if (Math.cos(θ) <= cosHorizon) return false;
    return (Math.sin(θ) / (d - Math.cos(θ)) / TAN_HALF_FOV) * (H / 2) <= want;
  });
}

/** Haversine great-circle distance in radians. Arguments: (lat1, lon1, lat2, lon2) in degrees. */
function geoDistRad(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const φ1 = lat1 * D2R;
  const φ2 = lat2 * D2R;
  const dφ = (lat2 - lat1) * D2R;
  const dλ = (lon2 - lon1) * D2R;
  const a = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

/**
 * Camera zoom so the footprint fills ≤30% of the smaller canvas dimension.
 *
 * Uses the same camera-distance formula as applyView (perspective projection,
 * not the orthographic sin(far) approximation) and bisects in [HOME_ZOOM, 5]
 * for the largest zoom where every visible ring point projects within
 * GLOBE_FIT_FRAC × min(W, H) pixels of the globe centre.
 *
 * Full-orbit footprints extend to or past the visible horizon at HOME_ZOOM,
 * so footprintFits returns false → HOME_ZOOM (same view as the ⌖ reset button).
 *
 * Pure function: no Three.js or DOM imports.
 */
export function fitZoom(prep: PreparedDatatake, W: number, H: number): number {
  const { ring } = buildFootprint(prep);
  return fitZoomForRing(ring, [prep.lon, prep.lat], W, H);
}

// ── Camera visibility ─────────────────────────────────────────────────────────

/**
 * Returns true when a world-space point P (px, py, pz) is not hidden by a sphere of
 * radius R centred at the origin, as seen from the camera at C (cx, cy, cz).
 *
 * 1. P·C > R²: P is in front of the horizon plane, so it is always visible.
 * 2. Otherwise P is beyond the horizon. It is visible only if the line C → P misses the
 *    sphere, i.e. its distance from the centre, |P × C| / |P − C|, is at least R.
 *
 * Exact for points on the surface (ground stations) and above it (satellites, which can be
 * past the horizon but still visible beside the Earth). Works at any zoom, because it uses
 * the current camera position.
 */
export function isVisibleFromCamera(
  px: number, py: number, pz: number,
  cx: number, cy: number, cz: number,
  R: number,
): boolean {
  const r2 = R * R;

  // In front of the horizon: always visible
  if (px * cx + py * cy + pz * cz > r2) return true;

  // Beyond the horizon: visible only if the line camera -> point misses the Earth
  const crossX = py * cz - pz * cy;
  const crossY = pz * cx - px * cz;
  const crossZ = px * cy - py * cx;
  const cross2 = crossX * crossX + crossY * crossY + crossZ * crossZ;

  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const dist2 = dx * dx + dy * dy + dz * dz;

  return cross2 >= r2 * dist2;
}

// ── Plan polygon helpers ───────────────────────────────────────────────────────

/**
 * Zoom for a pre-computed ring with known centre.
 * Extracted from fitZoom so planned footprints (which have no PreparedDatatake) can use the
 * same bisection. fitZoom delegates here; existing fitZoom tests remain valid.
 */
export function fitZoomForRing(ring: GeoPoint[], centre: GeoPoint, W: number, H: number): number {
  const thetas = ring.map(([lo, la]) => geoDistRad(centre[1], centre[0], la, lo));
  const want = GLOBE_FIT_FRAC * Math.min(W, H);
  if (!footprintFits(thetas, want, cameraDistForZoom(HOME_ZOOM, W, H), H)) {
    return HOME_ZOOM;
  }
  if (footprintFits(thetas, want, cameraDistForZoom(5, W, H), H)) {
    return 5;
  }
  let lo = HOME_ZOOM, hi = 5;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (footprintFits(thetas, want, cameraDistForZoom(mid, W, H), H)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Unwrap GeoJSON outer-ring coordinates so no consecutive longitude step exceeds 180°.
 * Drops the closing duplicate that GeoJSON requires (last point === first point).
 * Input is in [lon, lat] order (GeoJSON convention).
 */
export function unwrapRing(coords: number[][]): GeoPoint[] {
  if (coords.length === 0) return [];
  const result: GeoPoint[] = [[coords[0][0], coords[0][1]]];
  for (let i = 1; i < coords.length; i++) {
    // Drop the GeoJSON closing duplicate
    if (
      i === coords.length - 1 &&
      Math.abs(coords[i][0] - coords[0][0]) < 1e-9 &&
      Math.abs(coords[i][1] - coords[0][1]) < 1e-9
    ) break;
    const prevLon = result[result.length - 1][0];
    const diff = ((coords[i][0] - prevLon + 540) % 360) - 180;
    result.push([prevLon + diff, coords[i][1]]);
  }
  return result;
}

/**
 * Densify each edge of an open ring by inserting great-circle intermediate points
 * wherever the edge exceeds maxStepKm. Returns an open ring (no closing duplicate).
 */
export function densifyRing(ring: GeoPoint[], maxStepKm = MAX_STEP_KM): GeoPoint[] {
  if (ring.length < 2) return [...ring];
  const result: GeoPoint[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    result.push(p);
    const distKm = geoDistRad(p[1], p[0], q[1], q[0]) * 6371;
    if (distKm > maxStepKm) {
      const n = Math.ceil(distKm / maxStepKm);
      const b = bearing(p, q);
      for (let k = 1; k < n; k++) {
        result.push(dest(p, b, (k / n) * distKm));
      }
    }
  }
  return result;
}

/**
 * Polygon centroid as the mean of the ring's points as 3D unit vectors, converted back to
 * lon/lat. Pole- and antimeridian-safe. Returns null when the polygon is absent, not a
 * "Polygon" type, has fewer than 3 points, or is degenerate (e.g. north + south pole average).
 */
export function planPolygonCentre(
  polygon: { type: string; coordinates: number[][][] } | null | undefined,
): GeoPoint | null {
  if (polygon?.type !== "Polygon") return null;
  const rawRing = polygon.coordinates[0];
  if (!rawRing || rawRing.length < 3) return null;
  const pts = unwrapRing(rawRing);
  if (pts.length < 3) return null;
  let sx = 0, sy = 0, sz = 0;
  for (const [lo, la] of pts) {
    const φ = la * D2R;
    const λ = lo * D2R;
    sx += Math.cos(φ) * Math.cos(λ);
    sy += Math.cos(φ) * Math.sin(λ);
    sz += Math.sin(φ);
  }
  const n = pts.length;
  const len = Math.sqrt((sx / n) ** 2 + (sy / n) ** 2 + (sz / n) ** 2);
  if (len < 1e-9) return null;
  const lat = Math.asin(Math.max(-1, Math.min(1, (sz / n) / len))) * R2D;
  const lon = Math.atan2(sy / n, sx / n) * R2D;
  return [lon, lat];
}

/**
 * Build an indexed fill mesh for a planned-footprint GeoJSON polygon ring.
 *
 * Takes an open, unwrapped, densified ring (no closing duplicate).
 * Triangulates in lon/lat 2D space using THREE.ShapeUtils.triangulateShape (earcut),
 * which is correct for the near-convex strips that Sentinel planned footprints produce.
 * Maps each vertex to earth-local XYZ at FILL_R with the same coordinate convention as
 * buildFootprintFill (geoToXyz). Returns null for fewer than 3 points or failed triangulation.
 */
export function buildPlanRingFill(
  ring: GeoPoint[],
): { positions: Float32Array; indices: Uint32Array } | null {
  if (ring.length < 3) return null;
  const contour = ring.map(([lo, la]) => new Vector2(lo, la));
  const triArrays = ShapeUtils.triangulateShape(contour, []);
  if (!triArrays.length) return null;
  const positions = new Float32Array(ring.length * 3);
  for (let i = 0; i < ring.length; i++) {
    const [x, y, z] = geoToXyz(ring[i][0], ring[i][1], FILL_R);
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  }
  const indices = new Uint32Array(triArrays.length * 3);
  for (let i = 0; i < triArrays.length; i++) {
    indices[i * 3    ] = triArrays[i][0];
    indices[i * 3 + 1] = triArrays[i][1];
    indices[i * 3 + 2] = triArrays[i][2];
  }
  return { positions, indices };
}

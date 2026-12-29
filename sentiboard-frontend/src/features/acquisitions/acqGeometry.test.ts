import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  minutesFromMidnight,
  prepDatatake,
  subPoint,
  dest,
  bearing,
  buildFootprint,
  buildFootprintFill,
  isVisibleFromCamera,
  FILL_R,
  pointerToNdc,
  simSecondsForDatatake,
  fitZoom,
  fitZoomForRing,
  unwrapRing,
  densifyRing,
  planPolygonCentre,
  buildPlanRingFill,
  HOME_ZOOM,
  GLOBE_FOV_DEG,
  GLOBE_RADIUS_FRAC,
} from "./acqGeometry";
import type { GeoPoint, PreparedDatatake } from "./acqGeometry";

// 2024-06-15 00:00:00 UTC
const TODAY_MS = Date.UTC(2024, 5, 15);

const DT_BASE = {
  lat: 45,
  lon: 10,
  swathKm: 290,
  periodMin: 101.3,
  startIso: "2024-06-15T10:00:00Z",
  sensingS: 60,
  ascending: false as const,
};

describe("minutesFromMidnight", () => {
  it("returns 0 for midnight", () => {
    expect(minutesFromMidnight("2024-06-15T00:00:00Z", TODAY_MS)).toBeCloseTo(0);
  });

  it("returns 600 for 10:00Z", () => {
    expect(minutesFromMidnight("2024-06-15T10:00:00Z", TODAY_MS)).toBeCloseTo(600);
  });

  it("returns negative for yesterday", () => {
    expect(minutesFromMidnight("2024-06-14T23:00:00Z", TODAY_MS)).toBeCloseTo(-60);
  });
});

describe("prepDatatake", () => {
  it("returns PreparedDatatake with correct t and dur", () => {
    const p = prepDatatake(DT_BASE, TODAY_MS);
    expect(p.t).toBeCloseTo(600);
    expect(p.dur).toBe(60);
    expect(p.lat).toBe(45);
    expect(p.lon).toBe(10);
    expect(p.swathKm).toBe(290);
    expect(p.periodMin).toBe(101.3);
  });

  it("tc is midpoint of sensing interval in minutes", () => {
    const p = prepDatatake(DT_BASE, TODAY_MS);
    // dur = 60s = 1min, half = 0.5min
    expect(p.tc).toBeCloseTo(600.5);
  });

  it("produces finite values for polar orbit crossing", () => {
    const p = prepDatatake({ ...DT_BASE, lat: 80 }, TODAY_MS);
    expect(Number.isFinite(p.uc)).toBe(true);
    expect(Number.isFinite(p.lon0)).toBe(true);
  });

  it("clamps asin argument to [-1, 1] for high-latitude inputs", () => {
    // lat > inclination (98.6°/2 ≈ 49.3° effective coverage); should not throw
    const p = prepDatatake({ ...DT_BASE, lat: 85 }, TODAY_MS);
    expect(Number.isFinite(p.uc)).toBe(true);
  });
});

describe("subPoint", () => {
  let p: PreparedDatatake;
  beforeAll(() => { p = prepDatatake(DT_BASE, TODAY_MS); });

  it("returns a valid [lon, lat] pair at sensing start", () => {
    const [lon, lat] = subPoint(p, p.t);
    expect(lon).toBeGreaterThanOrEqual(-180);
    expect(lon).toBeLessThanOrEqual(180);
    expect(lat).toBeGreaterThanOrEqual(-90);
    expect(lat).toBeLessThanOrEqual(90);
  });

  it("lat at tc ≈ input centre lat", () => {
    const [, lat] = subPoint(p, p.tc);
    expect(Math.abs(lat - DT_BASE.lat)).toBeLessThan(0.5);
  });

  it("advances along-track over time", () => {
    const [, lat1] = subPoint(p, p.t);
    const [, lat2] = subPoint(p, p.t + 1);
    // Descending or ascending — just ensure it moved
    expect(lat1).not.toBeCloseTo(lat2, 2);
  });

  it("wraps longitude to [-180, 180]", () => {
    // Push lon0 far out of range
    const farEast = prepDatatake({ ...DT_BASE, lon: 170 }, TODAY_MS);
    const [lon] = subPoint(farEast, farEast.t + 10);
    expect(lon).toBeGreaterThanOrEqual(-180);
    expect(lon).toBeLessThanOrEqual(180);
  });
});

describe("dest", () => {
  it("stays at origin when km = 0", () => {
    const [lon, lat] = dest([10, 45], 90, 0);
    expect(lon).toBeCloseTo(10, 4);
    expect(lat).toBeCloseTo(45, 4);
  });

  it("moves east on bearing 90", () => {
    const [lon] = dest([10, 0], 90, 1000);
    expect(lon).toBeGreaterThan(10);
  });

  it("moves west on bearing 270", () => {
    const [lon] = dest([10, 0], 270, 1000);
    expect(lon).toBeLessThan(10);
  });

  it("moves north on bearing 0", () => {
    const [, lat] = dest([0, 0], 0, 1000);
    expect(lat).toBeGreaterThan(0);
  });

  it("wraps longitude past 180", () => {
    const [lon] = dest([175, 0], 90, 1000);
    expect(lon).toBeLessThan(0); // wrapped
  });
});

describe("bearing", () => {
  it("bearing from equator eastward ≈ 90°", () => {
    expect(bearing([0, 0], [10, 0])).toBeCloseTo(90, 0);
  });

  it("bearing northward ≈ 0°", () => {
    expect(bearing([0, 0], [0, 10])).toBeCloseTo(0, 0);
  });

  it("bearing southward ≈ 180° or -180°", () => {
    const b = bearing([0, 10], [0, 0]);
    expect(Math.abs(Math.abs(b) - 180)).toBeLessThan(1);
  });
});

describe("buildFootprint", () => {
  let fp: ReturnType<typeof buildFootprint>;
  let p: PreparedDatatake;

  beforeAll(() => {
    p = prepDatatake(DT_BASE, TODAY_MS);
    fp = buildFootprint(p);
  });

  it("left and right have n+1 points each (n=12 for DT_BASE's 60 s sensing)", () => {
    // trackKm ≈ 395 km → n = max(MIN_ROWS=12, ceil(395/100)=4) = 12 → 13 points
    expect(fp.left).toHaveLength(13);
    expect(fp.right).toHaveLength(13);
  });

  it("ring has 2(n+1)+1 = 27 points", () => {
    expect(fp.ring).toHaveLength(27);
  });

  it("ring closes (first and last point equal)", () => {
    const first = fp.ring[0];
    const last = fp.ring[fp.ring.length - 1];
    expect(last[0]).toBeCloseTo(first[0], 4);
    expect(last[1]).toBeCloseTo(first[1], 4);
  });

  it("all ring points have valid lon/lat", () => {
    for (const [lon, lat] of fp.ring) {
      expect(lon).toBeGreaterThanOrEqual(-180);
      expect(lon).toBeLessThanOrEqual(180);
      expect(lat).toBeGreaterThanOrEqual(-90);
      expect(lat).toBeLessThanOrEqual(90);
    }
  });

  it("left and right edges are separated by ≈ swathKm", () => {
    // Mid-track point of left vs right should be ≈ swathKm apart
    const D2R = Math.PI / 180;
    const R = 6371;
    const mid = Math.floor(fp.left.length / 2);
    const lMid = fp.left[mid];
    const rMid = fp.right[mid];
    const dlat = (rMid[1] - lMid[1]) * D2R;
    const dlon = (rMid[0] - lMid[0]) * D2R;
    const a =
      Math.sin(dlat / 2) ** 2 +
      Math.cos(lMid[1] * D2R) * Math.cos(rMid[1] * D2R) * Math.sin(dlon / 2) ** 2;
    const dist = 2 * R * Math.asin(Math.sqrt(a));
    expect(dist).toBeCloseTo(DT_BASE.swathKm, -1); // within ~10 km
  });
});

// vitest needs beforeAll from vitest
import { beforeAll } from "vitest";

// ── buildFootprintFill ─────────────────────────────────────────────────────────

/**
 * Chord-midpoint sag: a chord between two vertices at FILL_R must not pierce
 * the globe sphere (radius 1.0 scene units).  Max safe arc per edge = 1138 km
 * (FILL_R × cos(α/2) = 1.0 → L = 2 × acos(1/1.004) × 6371 ≈ 1138 km).
 * Adaptive row/step sizes (≤ MAX_ROW_KM 100 km and ≤ MAX_STEP_KM 500 km)
 * keep every edge well inside this limit.  We test chord midpoint ≥ 1.0
 * (with 1e-9 slack) so any regression immediately fails.
 */
const EARTH_R = 1.0;

function vertRadius(pos: Float32Array, i: number): number {
  const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
  return Math.sqrt(x * x + y * y + z * z);
}

function chordMidRadius(pos: Float32Array, a: number, b: number): number {
  const mx = (pos[a * 3] + pos[b * 3]) / 2;
  const my = (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2;
  const mz = (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2;
  return Math.sqrt(mx * mx + my * my + mz * mz);
}

const WIDE_SWATHS: Array<{ label: string; swathKm: number }> = [
  { label: "normal (290 km)", swathKm: 290 },
  { label: "S3-class (1270 km)", swathKm: 1270 },
  { label: "S5P-class (2600 km)", swathKm: 2600 },
];

describe("buildFootprintFill", () => {
  const DT_FILL = { ...DT_BASE }; // reuse existing fixture (lat 45, lon 10, 290 km swath)

  WIDE_SWATHS.forEach(({ label, swathKm }) => {
    describe(`swath: ${label}`, () => {
      let pos: Float32Array;
      let idx: Uint16Array;
      let vertexCount: number;

      beforeAll(() => {
        const prep = prepDatatake({ ...DT_FILL, swathKm }, TODAY_MS);
        const fp = buildFootprint(prep);
        ({ positions: pos, indices: idx } = buildFootprintFill(fp, swathKm));
        vertexCount = pos.length / 3;
      });

      it("has no NaN or Infinity in positions", () => {
        for (let i = 0; i < pos.length; i++) {
          expect(Number.isFinite(pos[i])).toBe(true);
        }
      });

      it("has no NaN or Infinity in indices", () => {
        for (let i = 0; i < idx.length; i++) {
          expect(Number.isFinite(idx[i])).toBe(true);
        }
      });

      it("every vertex lies at FILL_R within 1e-5", () => {
        for (let v = 0; v < vertexCount; v++) {
          expect(vertRadius(pos, v)).toBeCloseTo(FILL_R, 5);
        }
      });

      it("every triangle edge chord midpoint stays above earth radius", () => {
        for (let t = 0; t < idx.length; t += 3) {
          const a = idx[t], b = idx[t + 1], c = idx[t + 2];
          expect(chordMidRadius(pos, a, b)).toBeGreaterThanOrEqual(EARTH_R - 1e-9);
          expect(chordMidRadius(pos, b, c)).toBeGreaterThanOrEqual(EARTH_R - 1e-9);
          expect(chordMidRadius(pos, a, c)).toBeGreaterThanOrEqual(EARTH_R - 1e-9);
        }
      });

      it("vertex count matches adaptive row/column formula", () => {
        // DT_FILL has 60 s sensing → trackKm ≈ 395 km → n = MAX(MIN_ROWS=12, 4) = 12 → 13 rows
        const expectedSlerpSteps = Math.max(1, Math.ceil(swathKm / 500));
        const expectedCols = expectedSlerpSteps + 1;
        const expectedRows = 13;
        expect(vertexCount).toBe(expectedRows * expectedCols);
      });

      it("index buffer references only valid vertex indices", () => {
        for (let i = 0; i < idx.length; i++) {
          expect(idx[i]).toBeGreaterThanOrEqual(0);
          expect(idx[i]).toBeLessThan(vertexCount);
        }
      });
    });
  });
});

// ── Long-sensing fixtures: along-track sag fix ────────────────────────────────
//
// S3A-146-117 and S5P-47055 (5820 s sensing) produced bow-tie / hourglass fill
// artefacts because the old fixed 24-row grid gave ~1600 km per row, whose chord
// midpoint sags ~25 km below the earth sphere — beyond the 25.5 km FILL_R margin.
// The adaptive row count (≤ MAX_ROW_KM 100 km) brings every row to ≤ 100 km,
// well inside the 1138 km safe limit (FILL_R × cos(α/2) ≥ 1.0).

const LONG_SENSING_CASES: Array<{
  label: string;
  swathKm: number;
  sensingS: number;
  periodMin: number;
  expectedRows: number;   // fp.left.length after buildFootprint
  expectedSlerpSteps: number;
}> = [
  {
    label: "S3 long (1270 km swath, 5820 s sensing, like S3A-146-117)",
    swathKm: 1270,
    sensingS: 5820,
    periodMin: 100.98,
    // trackKm = (5820/60)/100.98 × 40030 ≈ 38 449 km
    // n = min(500, max(12, ceil(38449/100))) = 385 → rows = 386
    expectedRows: 386,
    expectedSlerpSteps: 3, // ceil(1270/500) = 3
  },
  {
    label: "S5P full-orbit (2600 km swath, 5820 s sensing, like S5P-47055)",
    swathKm: 2600,
    sensingS: 5820,
    periodMin: 100.5,
    // trackKm = (5820/60)/100.5 × 40030 ≈ 38 635 km
    // n = min(500, max(12, ceil(38635/100))) = 387 → rows = 388
    expectedRows: 388,
    expectedSlerpSteps: 6, // ceil(2600/500) = 6
  },
];

describe("buildFootprintFill — long sensing (along-track sag fix)", () => {
  LONG_SENSING_CASES.forEach(({ label, swathKm, sensingS, periodMin, expectedRows, expectedSlerpSteps }) => {
    describe(label, () => {
      let pos: Float32Array;
      let idx: Uint16Array;
      let vertexCount: number;

      beforeAll(() => {
        const prep = prepDatatake({ ...DT_BASE, swathKm, sensingS, periodMin }, TODAY_MS);
        const fp = buildFootprint(prep);
        ({ positions: pos, indices: idx } = buildFootprintFill(fp, swathKm));
        vertexCount = pos.length / 3;
      });

      it("has no NaN or Infinity in positions", () => {
        for (let i = 0; i < pos.length; i++) {
          expect(Number.isFinite(pos[i])).toBe(true);
        }
      });

      it("every vertex lies at FILL_R within 1e-5", () => {
        for (let v = 0; v < vertexCount; v++) {
          expect(vertRadius(pos, v)).toBeCloseTo(FILL_R, 5);
        }
      });

      it("every triangle edge chord midpoint stays above earth radius", () => {
        for (let t = 0; t < idx.length; t += 3) {
          const a = idx[t], b = idx[t + 1], c = idx[t + 2];
          expect(chordMidRadius(pos, a, b)).toBeGreaterThanOrEqual(EARTH_R - 1e-9);
          expect(chordMidRadius(pos, b, c)).toBeGreaterThanOrEqual(EARTH_R - 1e-9);
          expect(chordMidRadius(pos, a, c)).toBeGreaterThanOrEqual(EARTH_R - 1e-9);
        }
      });

      it("vertex count matches adaptive formula", () => {
        expect(vertexCount).toBe(expectedRows * (expectedSlerpSteps + 1));
      });

      it("all indices fit Uint16Array (< 65 536)", () => {
        for (let i = 0; i < idx.length; i++) {
          expect(idx[i]).toBeLessThan(65536);
        }
      });

      it("index buffer references only valid vertex indices", () => {
        for (let i = 0; i < idx.length; i++) {
          expect(idx[i]).toBeGreaterThanOrEqual(0);
          expect(idx[i]).toBeLessThan(vertexCount);
        }
      });
    });
  });
});

// ---------------------------------------------------------------------------
// pointerToNdc
// ---------------------------------------------------------------------------
describe("pointerToNdc", () => {
  // Simulated canvas: 800×600, top-left at screen (100, 50)
  const rect = { left: 100, top: 50, width: 800, height: 600 };
  const W = rect.width, H = rect.height;

  it("maps top-left corner to NDC (-1, +1)", () => {
    const { x, y } = pointerToNdc(rect.left, rect.top, rect);
    expect(x).toBeCloseTo(-1);
    expect(y).toBeCloseTo(1);
  });

  it("maps bottom-right corner to NDC (+1, -1)", () => {
    const { x, y } = pointerToNdc(rect.left + W, rect.top + H, rect);
    expect(x).toBeCloseTo(1);
    expect(y).toBeCloseTo(-1);
  });

  it("maps canvas centre to NDC (0, 0)", () => {
    const { x, y } = pointerToNdc(rect.left + W / 2, rect.top + H / 2, rect);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(0);
  });

  it("maps an asymmetric interior point correctly on both axes", () => {
    // 1/4 from left → x = -0.5; 3/4 from top → y = -0.5
    const { x, y } = pointerToNdc(rect.left + W * 0.25, rect.top + H * 0.75, rect);
    expect(x).toBeCloseTo(-0.5);
    expect(y).toBeCloseTo(-0.5);
  });

  // -------------------------------------------------------------------------
  // Round-trip with a real PerspectiveCamera that has setViewOffset applied.
  //
  // Why this matters: setViewOffset(W, H, 0, 0.04*H, W, H) modifies the
  // camera's projection matrix.  raycaster.setFromCamera unprojets via
  // projectionMatrixInverse, so the view offset is already captured in the
  // camera — pointerToNdc must return standard NDC (+1, not +0.92).
  // Using +0.92 would shift ndcY by -0.08 and cause each assertion below to
  // fail (the ray would miss the original world point by ~0.1 globe-radii).
  // -------------------------------------------------------------------------
  describe("round-trip through setViewOffset camera", () => {
    // Camera setup that matches the component (§applyView in AcquisitionsGlobe).
    const cam = new THREE.PerspectiveCamera(45, W / H, 0.01, 100);
    cam.position.set(0, 0, 3);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    // Apply the same view offset the component uses (shifts globe centre up 4%)
    cam.setViewOffset(W, H, 0, 0.04 * H, W, H);

    // Three world points on a unit globe, all visible from z=3
    const GLOBE_R = 1.0;
    const worldPoints = [
      new THREE.Vector3(0, 0, GLOBE_R),                                                             // centre
      new THREE.Vector3(0.5, 0.3, Math.sqrt(Math.max(0, GLOBE_R ** 2 - 0.5 ** 2 - 0.3 ** 2))),   // upper-right
      new THREE.Vector3(-0.4, -0.35, Math.sqrt(Math.max(0, GLOBE_R ** 2 - 0.4 ** 2 - 0.35 ** 2))), // lower-left
    ];

    for (const wp of worldPoints) {
      it(`ray through (${wp.x.toFixed(2)}, ${wp.y.toFixed(2)}, ${wp.z.toFixed(2)}) passes within 1e-4`, () => {
        // Project the world point to view-offset-adjusted NDC
        const proj = wp.clone().project(cam);

        // Convert that NDC to fake screen-pixel coordinates (inverse of pointerToNdc)
        const screenX = ((proj.x + 1) / 2) * W + rect.left;
        const screenY = ((1 - proj.y) / 2) * H + rect.top;

        // Convert back and cast a ray — must recover the original world point
        const ndc = pointerToNdc(screenX, screenY, rect);
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), cam);

        expect(raycaster.ray.distanceToPoint(wp)).toBeLessThan(1e-4);
      });
    }
  });
});

// ---------------------------------------------------------------------------
// simSecondsForDatatake
// ---------------------------------------------------------------------------
describe("simSecondsForDatatake", () => {
  it("returns tc*60 for a normal daytime datatake", () => {
    // start 10:00:00Z, sensing 120s → tc = 600 + 1 = 601 min → 36060 s
    const p = prepDatatake({ ...DT_BASE, startIso: "2024-06-15T10:00:00Z", sensingS: 120 }, TODAY_MS);
    expect(simSecondsForDatatake(p)).toBeCloseTo(p.tc * 60, 3);
  });

  it("clamps to 86399 when mid-sensing crosses midnight", () => {
    // start 23:59:00Z, sensing 120s → tc = 1439 + 1 = 1440 min → 86400 s → clamp to 86399
    const p = prepDatatake({ ...DT_BASE, startIso: "2024-06-15T23:59:00Z", sensingS: 120 }, TODAY_MS);
    expect(simSecondsForDatatake(p)).toBe(86399);
  });

  it("satellite subPoint at simSecondsForDatatake is near footprint centre", () => {
    // subPoint at tc should return near the datatake's centroid lat/lon
    const p = prepDatatake(DT_BASE, TODAY_MS);
    const tcMin = simSecondsForDatatake(p) / 60;
    const [lon, lat] = subPoint(p, tcMin);
    expect(lat).toBeCloseTo(DT_BASE.lat, 0);
    expect(lon).toBeCloseTo(DT_BASE.lon, 0);
  });
});

// ---------------------------------------------------------------------------
// fitZoom
// ---------------------------------------------------------------------------

// Test helpers that mirror cameraDistForZoom / footprintFits from acqGeometry.ts.
// Duplicated here rather than exported to keep the production surface minimal.
const _D2R = Math.PI / 180;
const _TAN_HALF = Math.tan((GLOBE_FOV_DEG / 2) * _D2R);

function _camDist(zoom: number, W: number, H: number): number {
  const rPx = GLOBE_RADIUS_FRAC * Math.min(W, H) * zoom;
  return Math.sqrt(1 + (H / (2 * rPx * _TAN_HALF)) ** 2);
}

function _projPx(theta: number, d: number, H: number): number {
  if (Math.cos(theta) <= 1 / d) return Infinity;
  return (Math.sin(theta) / (d - Math.cos(theta)) / _TAN_HALF) * (H / 2);
}

function _haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const φ1 = lat1 * _D2R, φ2 = lat2 * _D2R;
  const dφ = (lat2 - lat1) * _D2R, dλ = (lon2 - lon1) * _D2R;
  const a = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

describe("fitZoom", () => {
  // Short S2 (126 s, 290 km swath): old orthographic formula gave zoom=5 (too close;
  // footprint overflowed the stage). New perspective formula bisects to a zoom < 5
  // at which the projected footprint actually fits within 0.3×min(W,H) pixels.
  it("short S2 (126 s): zoom < 5 and perspective-projected footprint ≤ 0.3×min(W,H)", () => {
    const W = 1290, H = 768;
    const prep = prepDatatake({ ...DT_BASE, sensingS: 126, swathKm: 290, periodMin: 98.6 }, TODAY_MS);
    const z = fitZoom(prep, W, H);
    expect(z).toBeLessThan(5);
    const d = _camDist(z, W, H);
    const want = 0.3 * Math.min(W, H);
    const { ring } = buildFootprint(prep);
    for (const [lo, la] of ring) {
      const θ = _haversine(prep.lat, prep.lon, la, lo);
      expect(_projPx(θ, d, H)).toBeLessThanOrEqual(want + 1e-6);
    }
  });

  // Full-orbit S5P (5820 s, 2600 km swath): footprint ring extends past the visible
  // horizon at HOME_ZOOM → footprintFits(HOME_ZOOM) = false → lower clamp.
  // Regression guard: the old orthographic formula also returned HOME_ZOOM via the
  // π/2 cap; the new formula must keep this behaviour.
  it("returns HOME_ZOOM (lower clamp) for a full-orbit S5P datatake (5820 s, 2600 km)", () => {
    const prep = prepDatatake({ ...DT_BASE, sensingS: 5820, swathKm: 2600, periodMin: 101.46 }, TODAY_MS);
    expect(fitZoom(prep, 1920, 1080)).toBe(HOME_ZOOM);
  });

  // Full-orbit S3 (5820 s, 1270 km swath): same lower-clamp behaviour.
  it("returns HOME_ZOOM (lower clamp) for a full-orbit S3 datatake (5820 s, 1270 km)", () => {
    const prep = prepDatatake({ ...DT_BASE, sensingS: 5820, swathKm: 1270, periodMin: 100.98 }, TODAY_MS);
    expect(fitZoom(prep, 1920, 1080)).toBe(HOME_ZOOM);
  });

  // Medium datatake (600 s, far ≈ 18°): footprint fits at HOME_ZOOM but not at zoom=5
  // → bisection yields a value strictly between the two clamps.
  it("returns a value strictly between HOME_ZOOM and 5 for a medium datatake (600 s)", () => {
    const prep = prepDatatake({ ...DT_BASE, sensingS: 600, swathKm: 290, periodMin: 98.6 }, TODAY_MS);
    const z = fitZoom(prep, 1920, 1080);
    expect(z).toBeGreaterThan(HOME_ZOOM);
    expect(z).toBeLessThan(5);
  });

  // Monotonic: a longer datatake has a larger footprint and must not zoom in more.
  it("zoom is non-increasing as sensing duration grows (126 s ≥ 600 s ≥ 5820 s)", () => {
    const W = 1920, H = 1080;
    const z126  = fitZoom(prepDatatake({ ...DT_BASE, sensingS: 126,  swathKm: 290,  periodMin: 98.6   }, TODAY_MS), W, H);
    const z600  = fitZoom(prepDatatake({ ...DT_BASE, sensingS: 600,  swathKm: 290,  periodMin: 98.6   }, TODAY_MS), W, H);
    const z5820 = fitZoom(prepDatatake({ ...DT_BASE, sensingS: 5820, swathKm: 2600, periodMin: 101.46 }, TODAY_MS), W, H);
    expect(z126).toBeGreaterThanOrEqual(z600);
    expect(z600).toBeGreaterThanOrEqual(z5820);
  });

  // Viewport independence for landscape screens: when W > H, min(W,H) = H, and H
  // cancels throughout cameraDistForZoom and the projection formula, so any two
  // landscape screens with the same aspect ratio give the same result.
  // (Portrait screens with a different aspect ratio would not necessarily match.)
  it("same zoom for two landscape viewports with the same 16:9 aspect ratio", () => {
    const prep = prepDatatake({ ...DT_BASE, sensingS: 300, swathKm: 290, periodMin: 98.6 }, TODAY_MS);
    expect(fitZoom(prep, 1920, 1080)).toBeCloseTo(fitZoom(prep, 2560, 1440), 10);
  });
});

// ── THREE.ShapeUtils availability in Vitest ───────────────────────────────────

describe("THREE.ShapeUtils in Vitest", () => {
  it("triangulateShape is available and returns 2 triangles for a 4-vertex square", () => {
    const contour = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1, 0),
      new THREE.Vector2(1, 1),
      new THREE.Vector2(0, 1),
    ];
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    expect(Array.isArray(tris)).toBe(true);
    expect(tris).toHaveLength(2);
  });
});

// ── unwrapRing ────────────────────────────────────────────────────────────────

describe("unwrapRing", () => {
  it("unwraps a ring that crosses +180 (east to west across antimeridian)", () => {
    // 170° → 175° → 185° (crosses +180): without unwrap the third point would be -175
    const coords = [[170, 0], [175, 1], [185, 0], [170, 0]]; // last = closing duplicate
    const ring = unwrapRing(coords);
    expect(ring).toHaveLength(3);
    expect(ring[2][0]).toBeCloseTo(185, 6); // stays unwrapped, not -175
  });

  it("unwraps a ring that crosses -180 (west to east across antimeridian)", () => {
    // -170° → -175° → -185° (crosses -180): unwrapped the third is -185 (not +175)
    const coords = [[-170, 0], [-175, 1], [-185, 0], [-170, 0]];
    const ring = unwrapRing(coords);
    expect(ring).toHaveLength(3);
    expect(ring[2][0]).toBeCloseTo(-185, 6);
  });

  it("drops the GeoJSON closing duplicate", () => {
    const coords = [[10, 20], [15, 25], [20, 20], [10, 20]]; // 4 raw, last = first
    const ring = unwrapRing(coords);
    expect(ring).toHaveLength(3);
  });

  it("returns the ring unchanged when no wrapping is needed", () => {
    const coords = [[0, 10], [5, 15], [10, 10], [0, 10]];
    const ring = unwrapRing(coords);
    expect(ring.map(([lo]) => lo)).toEqual([0, 5, 10]);
  });

  it("returns empty array for empty input", () => {
    expect(unwrapRing([])).toEqual([]);
  });
});

// ── densifyRing ───────────────────────────────────────────────────────────────

describe("densifyRing", () => {
  it("inserts points when an edge exceeds maxStepKm", () => {
    // Two points ≈ 10 000 km apart (from equatorial lon 0 to lon 90 ≈ 10 008 km).
    // With MAX_STEP_KM = 500, the ring of 2 points produces 2 edges (wrapping); each
    // half-arc is ≈ 5 000 km, so each edge gets ~20 extra points.
    const ring: GeoPoint[] = [[0, 0], [90, 0]];
    const densified = densifyRing(ring, 500);
    expect(densified.length).toBeGreaterThan(2);
  });

  it("leaves a short edge unchanged", () => {
    // Two points < 100 km apart (1° apart at equator ≈ 111 km — just over 100 km,
    // so use 0.5° ≈ 55 km).
    const ring: GeoPoint[] = [[0, 0], [0.5, 0]];
    const densified = densifyRing(ring, 500);
    // Both original points should be present and no extras
    expect(densified).toHaveLength(2);
    expect(densified[0][0]).toBeCloseTo(0, 6);
    expect(densified[1][0]).toBeCloseTo(0.5, 6);
  });

  it("returns a copy for a single-point ring", () => {
    const ring: GeoPoint[] = [[5, 10]];
    expect(densifyRing(ring)).toEqual([[5, 10]]);
  });
});

// ── planPolygonCentre ─────────────────────────────────────────────────────────

describe("planPolygonCentre", () => {
  it("returns null for null input", () => {
    expect(planPolygonCentre(null)).toBeNull();
  });

  it("returns null for non-Polygon type", () => {
    expect(planPolygonCentre({ type: "MultiPolygon", coordinates: [] as unknown as number[][][] })).toBeNull();
  });

  it("returns null for fewer than 3 coordinates", () => {
    expect(planPolygonCentre({ type: "Polygon", coordinates: [[[0, 0], [1, 1], [0, 0]]] })).toBeNull();
    // Closing dup dropped → 2 unique points
    expect(planPolygonCentre({ type: "Polygon", coordinates: [[[0, 0], [1, 0]]] })).toBeNull();
  });

  it("returns a centre near lat 85 for a small near-polar ring", () => {
    // Small ring at ~lat 85
    const poly = {
      type: "Polygon" as const,
      coordinates: [[[10, 84], [15, 85], [20, 84], [15, 83], [10, 84]]],
    };
    const c = planPolygonCentre(poly);
    expect(c).not.toBeNull();
    expect(c![1]).toBeGreaterThan(80);
  });

  it("returns a centre near ±180 for an antimeridian-crossing ring", () => {
    // Ring straddling the antimeridian: lons 175, 180, -175 (= 185 unwrapped)
    const poly = {
      type: "Polygon" as const,
      coordinates: [[[175, -5], [180, 0], [-175, 5], [-175, -5], [175, -5]]],
    };
    const c = planPolygonCentre(poly);
    expect(c).not.toBeNull();
    // Centre lon should be near ±180, not near 0
    expect(Math.abs(c![0])).toBeGreaterThan(170);
  });
});

// ── buildPlanRingFill ─────────────────────────────────────────────────────────

// Ray-casting point-in-polygon for the centroid check.
function pointInPolygon(px: number, py: number, poly: GeoPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

describe("buildPlanRingFill", () => {
  it("returns null for fewer than 3 points", () => {
    expect(buildPlanRingFill([])).toBeNull();
    expect(buildPlanRingFill([[0, 0], [1, 0]])).toBeNull();
  });

  it("4-point parallelogram ring produces 2 triangles and 4 vertices", () => {
    const ring: GeoPoint[] = [[0, 0], [10, 0], [10, 5], [0, 5]];
    const result = buildPlanRingFill(ring);
    expect(result).not.toBeNull();
    expect(result!.positions).toHaveLength(4 * 3);
    expect(result!.indices).toHaveLength(2 * 3); // 2 triangles × 3 indices
  });

  it("every triangle centroid from a curved (banana-shaped) strip lies inside the ring", () => {
    // A banana-shaped strip: outer edge arcs higher than the inner edge.
    const left: GeoPoint[] = [[0, 0], [5, 2], [10, 5], [15, 2], [20, 0]];
    const right: GeoPoint[] = [[0, -2], [5, 0], [10, 3], [15, 0], [20, -2]];
    const ring: GeoPoint[] = [...left, ...[...right].reverse()];
    const result = buildPlanRingFill(ring);
    expect(result).not.toBeNull();
    const { indices } = result!;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const cx = (ring[a][0] + ring[b][0] + ring[c][0]) / 3;
      const cy = (ring[a][1] + ring[b][1] + ring[c][1]) / 3;
      expect(pointInPolygon(cx, cy, ring)).toBe(true);
    }
  });

  it("positions lie at FILL_R (within tolerance)", () => {
    const ring: GeoPoint[] = [[0, 0], [10, 0], [10, 5], [0, 5]];
    const result = buildPlanRingFill(ring);
    const { positions } = result!;
    for (let i = 0; i < positions.length; i += 3) {
      const r = Math.sqrt(positions[i] ** 2 + positions[i + 1] ** 2 + positions[i + 2] ** 2);
      expect(r).toBeCloseTo(FILL_R, 4);
    }
  });
});

// ── fitZoomForRing ────────────────────────────────────────────────────────────

describe("fitZoomForRing", () => {
  it("gives the same result as fitZoom for a standard datatake ring", () => {
    const prep = prepDatatake({ ...DT_BASE, sensingS: 300, swathKm: 290, periodMin: 98.6 }, TODAY_MS);
    const { ring } = buildFootprint(prep);
    const centre: GeoPoint = [prep.lon, prep.lat];
    expect(fitZoomForRing(ring, centre, 1920, 1080)).toBeCloseTo(fitZoom(prep, 1920, 1080), 10);
  });
});

// ── isVisibleFromCamera ───────────────────────────────────────────────────────

describe("isVisibleFromCamera", () => {
  // Camera at (0, 0, 3.25) — a typical zoom=1 position (≈3.25 Earth radii along +Z).
  // Earth surface radius R = 1.006 (GROUND_R).
  const R = 1.006;
  const cx = 0, cy = 0, cz = 3.25;

  it("front-facing surface point is visible", () => {
    // Point on the front of the globe, directly facing the camera
    expect(isVisibleFromCamera(0, 0, R, cx, cy, cz, R)).toBe(true);
  });

  it("back-facing surface point is hidden", () => {
    // Point on the far side of the globe, opposite the camera
    expect(isVisibleFromCamera(0, 0, -R, cx, cy, cz, R)).toBe(false);
  });

  it("equatorial point at 90 deg from camera is hidden (past horizon)", () => {
    // A surface point exactly at the equator on the side, perpendicular to the camera direction.
    // P·C = R * 0 * 3.25 = 0, which is not > R² = 1.012, so hidden.
    expect(isVisibleFromCamera(R, 0, 0, cx, cy, cz, R)).toBe(false);
  });

  it("near-edge point just inside the visible cap is visible", () => {
    // horizon angle = arccos(R/d) = arccos(1.006/3.25) ≈ 71.9°
    // A point at 70° from the camera direction: cos(70°)·R * 3.25 = 0.342 * 1.006 * 3.25 ≈ 1.12 > R² ≈ 1.012
    const angle70 = 70 * (Math.PI / 180);
    const px = Math.sin(angle70) * R;
    const pz = Math.cos(angle70) * R;
    expect(isVisibleFromCamera(px, 0, pz, cx, cy, cz, R)).toBe(true);
  });

  it("near-edge point just outside the visible cap is hidden", () => {
    // A point at 75° from the camera direction: cos(75°)·R * 3.25 ≈ 0.259 * 1.006 * 3.25 ≈ 0.849 < R² ≈ 1.012
    const angle75 = 75 * (Math.PI / 180);
    const px = Math.sin(angle75) * R;
    const pz = Math.cos(angle75) * R;
    expect(isVisibleFromCamera(px, 0, pz, cx, cy, cz, R)).toBe(false);
  });

  it("satellite just past the horizon but beside the Earth is visible", () => {
    // Satellite at GROUND_R + 0.025 ≈ 1.031, same 75° angle from camera
    const rs = 1.031;
    const angle75 = 75 * (Math.PI / 180);
    const px = Math.sin(angle75) * rs;
    const pz = Math.cos(angle75) * rs;
    // P·C ≈ 0.867 < R² ≈ 1.012 → past the horizon,
    // but the line camera → P passes ≈ 1.029 from the centre, more than R = 1.006 → visible
    expect(isVisibleFromCamera(px, 0, pz, cx, cy, cz, R)).toBe(true);
  });

  it("result is correct at a closer camera distance (high zoom)", () => {
    // Camera at distance 1.5 (high zoom): horizon angle ≈ arccos(1.006/1.5) ≈ 47.8°
    const czClose = 1.5;
    // Point at 45° from camera: cos(45°) * R * 1.5 ≈ 0.707 * 1.006 * 1.5 ≈ 1.067 > R² ≈ 1.012 → visible
    const angle45 = 45 * (Math.PI / 180);
    const pxA = Math.sin(angle45) * R;
    const pzA = Math.cos(angle45) * R;
    expect(isVisibleFromCamera(pxA, 0, pzA, 0, 0, czClose, R)).toBe(true);
    // Point at 50° from camera: cos(50°) * R * 1.5 ≈ 0.643 * 1.006 * 1.5 ≈ 0.970 < R² → hidden
    const angle50 = 50 * (Math.PI / 180);
    const pxB = Math.sin(angle50) * R;
    const pzB = Math.cos(angle50) * R;
    expect(isVisibleFromCamera(pxB, 0, pzB, 0, 0, czClose, R)).toBe(false);
  });

  it("keeps a higher satellite visible past the horizon while it is beside the Earth", () => {
    // Earth radius 1, camera at distance 3, satellite at 1.11 (about 700 km up)
    const z = 0.2;
    const x = Math.sqrt(1.11 * 1.11 - z * z);
    expect(isVisibleFromCamera(x, 0, z, 0, 0, 3, 1)).toBe(true);
  });

  it("hides a satellite once the Earth covers it", () => {
    const z = -0.6;
    const x = Math.sqrt(1.11 * 1.11 - z * z);
    expect(isVisibleFromCamera(x, 0, z, 0, 0, 3, 1)).toBe(false);
  });
});

// ── prepDatatake ascending/descending branch ──────────────────────────────────

describe("prepDatatake ascending vs descending branch", () => {
  it("descending branch: uc ≈ π − asin(su) for a northern-hemisphere datatake", () => {
    const p = prepDatatake({ ...DT_BASE, ascending: false }, TODAY_MS);
    const inc = (98.6 * Math.PI) / 180;
    const su = Math.sin(45 * Math.PI / 180) / Math.sin(inc);
    const expectedUc = Math.PI - Math.asin(su);
    expect(p.uc).toBeCloseTo(expectedUc, 6);
  });

  it("ascending branch: uc ≈ asin(su) for the same position", () => {
    const p = prepDatatake({ ...DT_BASE, ascending: true }, TODAY_MS);
    const inc = (98.6 * Math.PI) / 180;
    const su = Math.sin(45 * Math.PI / 180) / Math.sin(inc);
    const expectedUc = Math.asin(su);
    expect(p.uc).toBeCloseTo(expectedUc, 6);
  });

  it("per-satellite inclination is used instead of the 98.6° default", () => {
    const pDefault = prepDatatake({ ...DT_BASE, ascending: false }, TODAY_MS);
    const pCustom = prepDatatake({ ...DT_BASE, ascending: false, inclDeg: 98.18 }, TODAY_MS);
    // Different inclination → different uc and lon0
    expect(pCustom.uc).not.toBeCloseTo(pDefault.uc, 4);
  });

  it("stores inc in the PreparedDatatake for use by subPoint", () => {
    const inclDeg = 98.18;
    const p = prepDatatake({ ...DT_BASE, ascending: false, inclDeg }, TODAY_MS);
    expect(p.inc).toBeCloseTo(inclDeg * Math.PI / 180, 8);
  });
});

// ── footprint direction (ascending vs descending) ─────────────────────────────

describe("buildFootprint direction for ascending vs descending", () => {
  // For an ascending datatake starting at a southern latitude (-30°), the
  // sub-satellite point should move northward (latitude increasing) over time.
  // For descending the opposite.

  it("ascending footprint: first row latitude < last row latitude (south-to-north)", () => {
    const dt = {
      ...DT_BASE,
      lat: -30,
      lon: 20,
      sensingS: 600,   // 10 min — enough track to see direction clearly
      ascending: true as const,
    };
    const prep = prepDatatake(dt, TODAY_MS);
    const { left } = buildFootprint(prep);
    expect(left[0][1]).toBeLessThan(left[left.length - 1][1]);
  });

  it("descending footprint: first row latitude > last row latitude (north-to-south)", () => {
    const dt = {
      ...DT_BASE,
      lat: 30,
      lon: 20,
      sensingS: 600,
      ascending: false as const,
    };
    const prep = prepDatatake(dt, TODAY_MS);
    const { left } = buildFootprint(prep);
    expect(left[0][1]).toBeGreaterThan(left[left.length - 1][1]);
  });
});

export interface SatellitePosition {
  unit: string;
  lat: number;
  lon: number;
  periodMin: number;
  /** True when latitude is increasing at the reference time (ascending pass). */
  ascending: boolean;
}

export interface PositionsResult {
  positions: SatellitePosition[];
  /** Unit ids skipped because propagation returned null (bad TLE or SGP4 error). */
  skipped: string[];
}

/**
 * Keep only units present in the allowed set, in the order they appear in `units`.
 * Removes ended missions (e.g. S1B) and non-SentiBoard units (e.g. S6A, S6B)
 * that Celestrak may still carry.
 */
export function filterConstellationUnits(units: string[], allowedUnits: readonly string[]): string[] {
  const allowed = new Set(allowedUnits);
  return units.filter((u) => allowed.has(u));
}

/**
 * Build satellite positions from a propagation function.
 * Pure: accepts an injected propagator so it can be tested without satellite.js.
 * On the server, the caller passes a closure over `subSatellitePoint`/`periodMinutes`.
 */
export function buildSatPositions(
  units: string[],
  propagate: (unit: string) => { lat: number; lon: number; periodMin: number; ascending: boolean } | null,
): PositionsResult {
  const positions: SatellitePosition[] = [];
  const skipped: string[] = [];
  for (const unit of units) {
    const r = propagate(unit);
    if (r !== null) {
      positions.push({ unit, ...r });
    } else {
      skipped.push(unit);
    }
  }
  return { positions, skipped };
}

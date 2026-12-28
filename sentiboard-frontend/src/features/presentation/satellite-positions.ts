export interface SatellitePosition {
  unit: string;
  lat: number;
  lon: number;
  periodMin: number;
}

export interface PositionsResult {
  positions: SatellitePosition[];
  /** Unit ids skipped because propagation returned null (bad TLE or SGP4 error). */
  skipped: string[];
}

/**
 * Build satellite positions from a propagation function.
 * Pure: accepts an injected propagator so it can be tested without satellite.js.
 * On the server, the caller passes a closure over `subSatellitePoint`/`periodMinutes`.
 */
export function buildSatPositions(
  units: string[],
  propagate: (unit: string) => { lat: number; lon: number; periodMin: number } | null,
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

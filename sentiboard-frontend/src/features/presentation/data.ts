import "server-only";
import { apiGet } from "@/lib/api/client";
import { fmtDate } from "@/lib/missions";
import { satrecsByUnit, subSatellitePoint, periodMinutes } from "@/features/acquisitions/orbit";
import { logger } from "@/lib/log";
import { getKeyFigures, type KeyFigures } from "./mock-data";
import { buildSatPositions, type SatellitePosition } from "./satellite-positions";

export type { SatellitePosition };

const log = logger("presentation");

export interface PresentationData {
  satellites: SatellitePosition[];
  keyFigures: KeyFigures;
  dayKey: string;
  nowMs: number;
}

/** Load data needed by the Presentation view.
 *  Satellite positions come from TLEs via /orbit/ so they are always present
 *  regardless of whether datatakes exist for the current day.
 *  Key Figures are sampled until DEVOCS-223 wires real sources. */
export async function getPresentationData(now: Date): Promise<PresentationData> {
  const nowMs = now.getTime();
  const dayKey = fmtDate(now);

  const orbits = await apiGet("/orbit/");
  const satrecs = satrecsByUnit(orbits);
  const units = [...satrecs.keys()];

  const { positions, skipped } = buildSatPositions(units, (unit) => {
    const satrec = satrecs.get(unit)!;
    const point = subSatellitePoint(satrec, now);
    if (!point) return null;
    return { lat: point.lat, lon: point.lon, periodMin: periodMinutes(satrec) };
  });

  if (skipped.length > 0) {
    log.warn(`presentation: SGP4 propagation failed for units: ${skipped.join(", ")}`);
  }
  log.info(`presentation: ${positions.length} satellite(s) positioned, ${skipped.length} skipped`);

  return {
    satellites: positions,
    keyFigures: getKeyFigures(),
    dayKey,
    nowMs,
  };
}

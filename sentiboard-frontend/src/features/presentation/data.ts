import "server-only";
import { getAcquisitions } from "@/features/acquisitions/data";
import { adaptAcquisitions } from "@/features/acquisitions/adapter";
import { fmtDate, DAY_MS } from "@/lib/missions";
import { getKeyFigures, type KeyFigures } from "./mock-data";
import type { AcqDatatake } from "@/features/acquisitions/types";

export interface PresentationData {
  today: AcqDatatake[];
  yesterday: AcqDatatake[];
  keyFigures: KeyFigures;
  dayKey: string;
  prevDayKey: string;
  nowMs: number;
}

/** Load data needed by the Presentation view.
 *  Datatakes for today and yesterday so pickSatelliteBases can fall back to the previous day.
 *  Key Figures are sampled until DEVOCS-223 wires real sources. */
export async function getPresentationData(now: Date): Promise<PresentationData> {
  const nowMs = now.getTime();
  const dayKey = fmtDate(now);
  const prevDate = new Date(now.getTime() - DAY_MS);
  const prevDayKey = fmtDate(prevDate);

  const [todayResult, yesterdayResult] = await Promise.all([
    getAcquisitions(dayKey),
    getAcquisitions(prevDayKey),
  ]);

  const today = todayResult.ok
    ? adaptAcquisitions(todayResult, nowMs).datatakes
    : [];

  const yesterday = yesterdayResult.ok
    ? adaptAcquisitions(yesterdayResult, nowMs).datatakes
    : [];

  return {
    today,
    yesterday,
    keyFigures: getKeyFigures(),
    dayKey,
    prevDayKey,
    nowMs,
  };
}

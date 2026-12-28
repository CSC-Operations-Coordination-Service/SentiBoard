import type { AcqDatatake } from "@/features/acquisitions/types";

export interface PickResult {
  /** One entry per satellite unit that has data. */
  bases: Map<string, AcqDatatake>;
  /** Unit ids skipped because no datatake was found in either day. */
  skipped: string[];
}

/**
 * For each satellite unit present in `today` or `yesterday`, pick the
 * most recent datatake that had already started at `nowMs`.
 * Falls back to the most recent started datatake in `yesterday` for units
 * with no started datatake today.
 * Units absent from both arrays are not represented in the result.
 */
export function pickSatelliteBases(
  today: AcqDatatake[],
  yesterday: AcqDatatake[],
  nowMs: number,
): PickResult {
  const bases = new Map<string, AcqDatatake>();

  function bestStarted(candidates: AcqDatatake[]): AcqDatatake | undefined {
    let best: AcqDatatake | undefined;
    for (const d of candidates) {
      if (new Date(d.startIso).getTime() <= nowMs) {
        if (!best || d.startIso > best.startIso) best = d;
      }
    }
    return best;
  }

  const units = new Set([...today.map((d) => d.unit), ...yesterday.map((d) => d.unit)]);

  const skipped: string[] = [];

  for (const unit of units) {
    const todayForUnit = today.filter((d) => d.unit === unit);
    const pick = bestStarted(todayForUnit);
    if (pick) {
      bases.set(unit, pick);
      continue;
    }
    const yesterdayForUnit = yesterday.filter((d) => d.unit === unit);
    const fallback = bestStarted(yesterdayForUnit);
    if (fallback) {
      bases.set(unit, fallback);
    } else {
      skipped.push(unit);
    }
  }

  return { bases, skipped };
}

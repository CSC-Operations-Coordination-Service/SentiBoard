/* KML acquisition-plan file types and pure filter helpers.
   Satellite-agnostic: callers decide which satellites to show or announce.
   See docs/memory/HANDOFF.md for the real backend endpoint (DEVOCS-301) used by DEVOCS-221. */

export interface PlanFile {
  /** Satellite unit code, e.g. "S1A". Matches entries in ALL_SATELLITES (src/lib/missions.ts). */
  satellite: string;
  /** Original file name as published by ESA. */
  fileName: string;
  /** ESA direct-download URL for the KML file. */
  url: string;
  /** Start of validity window, ISO 8601 UTC. */
  validFrom: string;
  /** End of validity window, ISO 8601 UTC. */
  validTo: string;
  /** When the collector last wrote a plan from this file; ISO 8601 UTC. Used as the recency sort key. */
  firstSeen: string;
}

/** Minimal shape of one item from GET /acquisition-plan/.
 *  All fields are optional so the generated AcquisitionPlan schema type is directly assignable. */
export interface ApiPlan {
  satellite_unit?: string | null;
  file_name?: string | null;
  file_url?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  ingestion_time?: string | null;
}

/** Ensures an ISO 8601 datetime string carries a UTC designator.
 *  Pydantic returns "+00:00" or "Z"; older/hand-written values may omit both.
 *  A string that already ends in "Z" or carries "+…"/"-…" offset is returned unchanged. */
function asUtcIso(s: string): string {
  if (/Z$|[+-]\d{2}:\d{2}$/.test(s)) return s;
  return s + "Z";
}

/**
 * Converts raw backend AcquisitionPlan items into PlanFile records.
 *
 * Rules:
 * - Plans with file_name null are skipped (collected before the collector stored file names).
 * - Plans are grouped by file_name; each group becomes one PlanFile.
 * - satellite / url / validFrom / validTo come from the first plan in the group (all same).
 * - firstSeen = latest ingestion_time in the group (UTC; null ingestion_time sorts last).
 */
export function planFilesFromPlans(plans: ApiPlan[]): PlanFile[] {
  const groups = new Map<string, { plans: ApiPlan[]; latestIngestion: number }>();

  for (const p of plans) {
    if (!p.file_name || !p.satellite_unit || !p.file_url || !p.valid_from || !p.valid_to) continue;
    const key = p.file_name;
    const parsed = p.ingestion_time ? Date.parse(asUtcIso(p.ingestion_time)) : NaN;
    const ingestionMs = Number.isFinite(parsed) ? parsed : -Infinity;
    const existing = groups.get(key);
    if (existing) {
      existing.plans.push(p);
      if (ingestionMs > existing.latestIngestion) existing.latestIngestion = ingestionMs;
    } else {
      groups.set(key, { plans: [p], latestIngestion: ingestionMs });
    }
  }

  const result: PlanFile[] = [];
  for (const [, { plans: g, latestIngestion }] of groups) {
    const rep = g[0];
    result.push({
      satellite: rep.satellite_unit!,
      fileName:  rep.file_name!,
      url:       rep.file_url!,
      validFrom: asUtcIso(rep.valid_from!),
      validTo:   asUtcIso(rep.valid_to!),
      firstSeen: latestIngestion === -Infinity
        ? "1970-01-01T00:00:00Z"
        : new Date(latestIngestion).toISOString(),
    });
  }
  return result;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns every PlanFile whose validity window overlaps the UTC day `dayKey` (YYYY-MM-DD).
 *
 * Overlap: Date.parse(validFrom) < dayEnd AND Date.parse(validTo) > dayStart,
 * where dayStart = Date.parse(dayKey + "T00:00:00Z") and dayEnd = dayStart + 24 h.
 *
 * Sorted: newest firstSeen first; ties broken by later validFrom first.
 */
export function planFilesForDay(plans: PlanFile[], dayKey: string): PlanFile[] {
  const dayStart = Date.parse(`${dayKey}T00:00:00Z`);
  const dayEnd = dayStart + DAY_MS;
  return plans
    .filter((p) => Date.parse(p.validFrom) < dayEnd && Date.parse(p.validTo) > dayStart)
    .sort((a, b) => {
      const byFirstSeen = Date.parse(b.firstSeen) - Date.parse(a.firstSeen);
      if (byFirstSeen !== 0) return byFirstSeen;
      return Date.parse(b.validFrom) - Date.parse(a.validFrom);
    });
}

/**
 * From an already-sorted list (planFilesForDay output), keeps only the first entry per
 * satellite, preserving order. Use to show one link per satellite unit.
 */
export function newestPerSatellite(plans: PlanFile[]): PlanFile[] {
  const seen = new Set<string>();
  return plans.filter((p) => {
    if (seen.has(p.satellite)) return false;
    seen.add(p.satellite);
    return true;
  });
}

/**
 * Sorts plan files by their satellite's position in `order`, preserving relative order for
 * satellites not found in the list (they sort to the end). Does not mutate the input.
 */
export function sortBySatelliteOrder(plans: PlanFile[], order: readonly string[]): PlanFile[] {
  return [...plans].sort((a, b) => {
    const ia = order.indexOf(a.satellite);
    const ib = order.indexOf(b.satellite);
    return (ia === -1 ? Infinity : ia) - (ib === -1 ? Infinity : ib);
  });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function fmtDM(d: Date): string {
  return `${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()]}`;
}

/**
 * Returns display-ready date strings for a plan file's validity window.
 * validTo is exclusive, so 1 ms is subtracted to get the last moment of the window.
 * All date arithmetic uses UTC (getUTCDate, getUTCMonth, getUTCFullYear).
 * When from and to fall in different calendar years, the year appears on both sides.
 */
export function planFileLabelDates(file: PlanFile): { from: string; to: string } {
  const fromDate = new Date(Date.parse(file.validFrom));
  const toDate   = new Date(Date.parse(file.validTo) - 1);
  const toYear   = toDate.getUTCFullYear();
  const toStr    = `${fmtDM(toDate)} ${toYear}`;
  const fromStr  = fromDate.getUTCFullYear() === toYear
    ? fmtDM(fromDate)
    : `${fmtDM(fromDate)} ${fromDate.getUTCFullYear()}`;
  return { from: fromStr, to: toStr };
}

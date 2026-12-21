import { DAY_MS } from "@/lib/missions";

/** Days before today that the calendar offers. The range is [today − ACQ_DAY_COUNT, today]
 *  inclusive (ACQ_DAY_COUNT + 1 days total). */
export const ACQ_DAY_COUNT = 15;

/** Returns the first (oldest) and last (today) YYYY-MM-DD keys and all YYYY-MM month
 *  strings covered by the range. */
export function acqDayRange(todayKey: string): { first: string; last: string; months: Set<string> } {
  const todayMs = Date.parse(`${todayKey}T00:00:00Z`);
  const firstMs = todayMs - ACQ_DAY_COUNT * DAY_MS;
  const first = new Date(firstMs).toISOString().slice(0, 10);
  const months = new Set<string>();
  for (let ms = firstMs; ms <= todayMs; ms += DAY_MS) {
    months.add(new Date(ms).toISOString().slice(0, 7));
  }
  return { first, last: todayKey, months };
}

/** True if dayKey is a valid YYYY-MM-DD in [today − ACQ_DAY_COUNT, today]. */
export function isValidAcqDay(dayKey: string, todayKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;
  const { first, last } = acqDayRange(todayKey);
  return dayKey >= first && dayKey <= last;
}

/** Returns dayRaw if it is a valid in-range YYYY-MM-DD, else todayKey. */
export function resolveAcqDay(dayRaw: string | null, todayKey: string): string {
  if (dayRaw && isValidAcqDay(dayRaw, todayKey)) return dayRaw;
  return todayKey;
}

const YYYY_MM_DD = /^\d{4}-\d{2}-\d{2}$/;

/** Flattens {mission → {satelliteUnit → days[]}} into {satelliteUnit → days[]}.
 *  Accepts `unknown` and returns {} on any wrong shape. Days are sorted ascending;
 *  duplicates and strings that are not YYYY-MM-DD are dropped. */
export function flattenPlanDays(response: unknown): Record<string, string[]> {
  if (!isPlainObject(response)) return {};
  const bySat: Record<string, Set<string>> = {};
  for (const satMap of Object.values(response)) {
    if (!isPlainObject(satMap)) continue;
    for (const [sat, days] of Object.entries(satMap)) {
      if (!Array.isArray(days)) continue;
      if (!bySat[sat]) bySat[sat] = new Set();
      for (const d of days) {
        if (typeof d === "string" && YYYY_MM_DD.test(d)) bySat[sat].add(d);
      }
    }
  }
  const result: Record<string, string[]> = {};
  for (const [sat, daySet] of Object.entries(bySat)) {
    result[sat] = [...daySet].sort();
  }
  return result;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** All days the day selector should allow: the existing 15-day range (today − ACQ_DAY_COUNT …
 *  today, inclusive) plus any plan days for `satellite` that are strictly after `todayKey`.
 *  Plan days before the range are ignored. Returns sorted ascending. */
export function buildAllowedDays(
  planDaysBySat: Record<string, string[]> | null,
  satellite: string,
  todayKey: string,
): string[] {
  const { first } = acqDayRange(todayKey);
  const days = new Set<string>();
  const firstMs = Date.parse(`${first}T00:00:00Z`);
  const todayMs = Date.parse(`${todayKey}T00:00:00Z`);
  for (let ms = firstMs; ms <= todayMs; ms += DAY_MS) {
    days.add(new Date(ms).toISOString().slice(0, 10));
  }
  if (planDaysBySat) {
    for (const d of planDaysBySat[satellite] ?? []) {
      if (d > todayKey) days.add(d);
    }
  }
  return [...days].sort();
}

/** Returns dayRaw if it is a valid YYYY-MM-DD and allowed for the given context:
 *  - always allowed if in the existing 15-day range;
 *  - satellite given + planDaysBySat not null: allowed if it is a future plan day for that satellite;
 *  - no satellite + planDaysBySat not null: allowed if any satellite has it as a future plan day;
 *  - planDaysBySat null: behaves exactly as resolveAcqDay (15-day range only). */
export function resolveAcqDayWithPlans(
  dayRaw: string | null,
  todayKey: string,
  planDaysBySat: Record<string, string[]> | null,
  satellite: string | null,
): string {
  if (!dayRaw || !/^\d{4}-\d{2}-\d{2}$/.test(dayRaw)) return todayKey;
  if (isValidAcqDay(dayRaw, todayKey)) return dayRaw;
  if (!planDaysBySat) return todayKey;
  if (satellite !== null) {
    const satDays = planDaysBySat[satellite] ?? [];
    return satDays.includes(dayRaw) && dayRaw > todayKey ? dayRaw : todayKey;
  }
  for (const days of Object.values(planDaysBySat)) {
    if (dayRaw > todayKey && days.includes(dayRaw)) return dayRaw;
  }
  return todayKey;
}

/** The sorted, unique "YYYY-MM" months covering the given day strings, as a Set.
 *  Matches the shape of acqDayRange().months for use in the calendar month navigation. */
export function monthsOfDays(days: string[]): Set<string> {
  const months = new Set<string>();
  for (const d of days) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) months.add(d.slice(0, 7));
  }
  return months;
}

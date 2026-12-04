/* Filter and navigation state of the Data Availability page, as URL search params (Decision #7).

     range       1 | 7 | 30 | 90 | null  default: 7 (null = custom)
     offset      integer ≥ 0             default: 0 (0 = latest window)
     from        YYYY-MM-DD              custom range start (only when range = null)
     to          YYYY-MM-DD              custom range end   (only when range = null)
     missionsOff comma-separated ids     default: "" (all on)   e.g. "S1,S2"
     statusesOff comma-separated values  default: "" (all on)   e.g. "Planned,Partial"
     q           free text               default: ""
     pick        datatake id             default: null (no card open)

   Multi-select toggles: every item starts ON; the URL stores what is OFF so the default URL
   stays clean. Defaults are left out of the URL; unknown values fall back to defaults.

   Decision #14: DELAYED is mapped to Processing before reaching the UI; this module only knows
   the five display statuses. */

import { DAY_MS, MISSION_ORDER, STATUS_ORDER, daysOf, type MissionId, type Status } from "./model";
import { type ParamSource, reader, parseOffSet } from "@/lib/url-params";

export type RangeId = 1 | 7 | 30 | 90;

export interface AvailabilityView {
  range: RangeId | null; // null = custom
  offset: number;        // days to shift the window back; 0 = latest
  customFrom: string | null; // YYYY-MM-DD, only meaningful when range = null
  customTo: string | null;
  missionsOff: ReadonlySet<MissionId>;
  statusesOff: ReadonlySet<Status>;
  q: string;
  pick: string | null; // picked datatake id
}

export const DEFAULT_VIEW: AvailabilityView = {
  range: 7,
  offset: 0,
  customFrom: null,
  customTo: null,
  missionsOff: new Set(),
  statusesOff: new Set(),
  q: "",
  pick: null,
};

export const AVAILABILITY_PATH = "/availability";

const VALID_RANGES = new Set<number>([1, 7, 30, 90]);
const MISSION_ID_SET = new Set<MissionId>(MISSION_ORDER);
const STATUS_SET = new Set<Status>(STATUS_ORDER);

function isMissionId(v: string): v is MissionId {
  return MISSION_ID_SET.has(v as MissionId);
}

function isStatus(v: string): v is Status {
  return STATUS_SET.has(v as Status);
}

function isDateStr(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

export function parseView(src: ParamSource): AvailabilityView {
  const get = reader(src);

  const rangeRaw = get("range");
  const rangeN = rangeRaw ? parseInt(rangeRaw, 10) : NaN;
  const range: RangeId | null = VALID_RANGES.has(rangeN)
    ? (rangeN as RangeId)
    : rangeRaw === "custom"
      ? null
      : DEFAULT_VIEW.range;

  const offsetRaw = parseInt(get("offset") ?? "", 10);
  const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? offsetRaw : 0;

  const fromRaw = get("from");
  const toRaw = get("to");
  const customFrom = fromRaw && isDateStr(fromRaw) ? fromRaw : null;
  const customTo = toRaw && isDateStr(toRaw) ? toRaw : null;

  const missionsOff = parseOffSet(get("missionsOff"), isMissionId);
  const statusesOff = parseOffSet(get("statusesOff"), isStatus);

  return {
    range,
    offset,
    customFrom,
    customTo,
    missionsOff,
    statusesOff,
    q: get("q") ?? "",
    pick: get("pick") || null,
  };
}

/** Serialise a view to search params; defaults are left out. */
export function viewParams(view: AvailabilityView): URLSearchParams {
  const p = new URLSearchParams();
  if (view.range !== DEFAULT_VIEW.range) {
    p.set("range", view.range === null ? "custom" : String(view.range));
  }
  if (view.offset !== 0) p.set("offset", String(view.offset));
  if (view.range === null) {
    if (view.customFrom) p.set("from", view.customFrom);
    if (view.customTo) p.set("to", view.customTo);
  }
  if (view.missionsOff.size > 0) p.set("missionsOff", [...view.missionsOff].join(","));
  if (view.statusesOff.size > 0) p.set("statusesOff", [...view.statusesOff].join(","));
  if (view.q) p.set("q", view.q);
  if (view.pick) p.set("pick", view.pick);
  return p;
}

export function viewHref(view: AvailabilityView): string {
  const qs = viewParams(view).toString();
  return qs ? `${AVAILABILITY_PATH}?${qs}` : AVAILABILITY_PATH;
}

export const RANGE_LABEL: Record<string, string> = {
  "1": "Last 24 hours",
  "7": "Last 7 days",
  "30": "Last 30 days",
  "90": "Last 3 months",
  custom: "Custom range",
};

/**
 * Clamp a custom date range to [min, max] and guarantee from ≤ to.
 * Both `from` and `to` must be non-empty YYYY-MM-DD strings; callers must
 * guard against "" (Clear) before calling this function.
 */
export function clampCustomRange(
  from: string,
  to: string,
  min: string,
  max: string,
): { from: string; to: string } {
  const f = from < min ? min : from > max ? max : from;
  const t = to > max ? max : to < min ? min : to;
  if (f > t) return { from: t, to: f };
  return { from: f, to: t };
}

/** The window a view shows, [from, to], as in the prototype: `range` days back from `windowLast`
 *  shifted by `offset` days, three calendar months for 90, or the custom dates (a 30-day window
 *  when one is missing). */
export function viewWindow(view: AvailabilityView, windowLast: Date): { from: Date; to: Date } {
  if (view.range === null) {
    const to = view.customTo ? new Date(view.customTo + "T23:59:59Z") : windowLast;
    const from = view.customFrom
      ? new Date(view.customFrom + "T00:00:00Z")
      : new Date(to.getTime() - 30 * DAY_MS);
    return { from, to };
  }
  const to = new Date(windowLast.getTime() - view.offset * DAY_MS);
  if (view.range === 90) {
    const from = new Date(to);
    from.setUTCMonth(from.getUTCMonth() - 3);
    return { from, to };
  }
  return { from: new Date(to.getTime() - view.range * DAY_MS), to };
}

/** The data window is loaded in blocks of this many days, counted from its start. */
export const BLOCK_DAYS = 7;

/** The datatakes a view needs, as [from, to) ISO strings: the 7-day blocks of the data window
 *  (counted from windowStart, the last one cut at windowLast) that its strip touches. The strip
 *  is whole UTC days, the same days as the axis and filterDatatakes.
 *
 *  Blocks rather than the strip's exact days: a pager step inside the loaded blocks stays in the
 *  browser, and the backend and the frontend cache only ever see one fixed set of windows per day
 *  (at most 14), not one per range and offset. Exact ranges cost a cold backend build per step
 *  (~5 s for 30 days on OER) and left a window in the backend's cache for each, 2026-12-03.
 *  Empty (from = to) when the view lies outside the data window. ISO strings so they can key a
 *  cache. The server loads this range (data.ts); the Explorer compares it with the range it holds
 *  to decide whether a view change needs the server. */
export function viewDataRange(
  view: AvailabilityView,
  windowStart: Date,
  windowLast: Date,
): { from: string; to: string } {
  const { from, to } = viewWindow(view, windowLast);
  const days = daysOf(from, to);
  const stripFrom = days.length ? days[0].getTime() : from.getTime();
  const stripTo = days.length ? days[days.length - 1].getTime() + DAY_MS : from.getTime();
  const lo = windowStart.getTime();
  const hi = windowLast.getTime() + 1000; // windowLast is 23:59:59 → exclusive midnight
  const f = Math.min(Math.max(stripFrom, lo), hi);
  const t = Math.max(Math.min(stripTo, hi), f);
  if (t === f) return { from: new Date(f).toISOString(), to: new Date(f).toISOString() };
  const block = BLOCK_DAYS * DAY_MS;
  const blockFrom = lo + Math.floor((f - lo) / block) * block;
  const blockTo = Math.min(lo + Math.ceil((t - lo) / block) * block, hi);
  return { from: new Date(blockFrom).toISOString(), to: new Date(blockTo).toISOString() };
}

/** True when the loaded range [dataFrom, dataTo) holds every datatake of `range`. */
export function rangeCovered(
  range: { from: string; to: string },
  dataFrom: string,
  dataTo: string,
): boolean {
  if (range.from === range.to) return true; // empty: nothing to load
  return range.from >= dataFrom && range.to <= dataTo; // same ISO format: string order is time order
}

/* Filter and navigation state of the Events page, as URL search params.

     year           integer (≥ 2014)                    default: current UTC year
     month          1-12                                 default: current UTC month
     day            UTC YYYY-MM-DD                       default: null (no day selected)
     typesOff       comma-separated EventCategory codes default: "" (all on)
     missionsOff    comma-separated MissionId codes      default: "" (all on)
     satellitesOff  comma-separated satellite codes      default: "" (all on)
     q              free text                            default: ""
     event          <anomaly id>                         default: null (no selection)

   Multi-select toggles: every item starts ON; the URL stores what is OFF so the default URL
   stays clean. The satellite list shows only satellites of missions that are on; its count is
   over those visible satellites.

   Legacy URL params (read-only, never written):
     category=A,B    → typesOff = all categories not in {A,B}
     mission=s1      → missionsOff = all missions except s1
     satellite=S1A   → (used with mission=s1) satellitesOff = other satellites of s1
     showDayEvents=YYYY-MM-DD → day=YYYY-MM-DD (only when year and month are absent)

   Defaults are left out of the URL. Unknown values fall back to defaults. When year differs from
   now, month is always included in the URL so links are stable across months. An event whose
   startDate is not in the current year/month switches to that event's start month. When day is
   set, year and month are derived from it.
*/

import type { EventCard } from "./model";
import {
  CATEGORIES,
  MISSIONS,
  MISSION_ORDER,
  ALL_SATELLITES_SET,
  type EventCategory,
  type MissionId,
} from "./model";
import { utcDateStr } from "@/lib/utc-date";

export interface EventsView {
  year: number;
  month: number;
  /** UTC YYYY-MM-DD of the open day, or null. */
  day: string | null;
  /** Categories currently OFF (toggled off by the user). Empty = all on. */
  typesOff: ReadonlySet<EventCategory>;
  /** Mission IDs currently OFF. Empty = all on. */
  missionsOff: ReadonlySet<MissionId>;
  /** Satellite codes currently OFF. Empty = all on. */
  satellitesOff: ReadonlySet<string>;
  q: string;
  event: string | null;
}

export const EVENTS_PATH = "/events";

type ParamSource =
  | URLSearchParams
  | { get(name: string): string | null }
  | Record<string, string | string[] | undefined>;

function reader(src: ParamSource): (name: string) => string | null {
  if (typeof (src as URLSearchParams).get === "function") {
    return (name) => (src as URLSearchParams).get(name);
  }
  return (name) => {
    const v = (src as Record<string, string | string[] | undefined>)[name];
    return (Array.isArray(v) ? v[0] : v) ?? null;
  };
}

const MISSION_IDS: Set<MissionId> = new Set(["s1", "s2", "s3", "s5p"]);
const CATEGORY_SET: Set<EventCategory> = new Set(CATEGORIES);

/** Return the current UTC year/month. Exported so callers in dynamic server components can
 *  compute it once and pass it as `now` to parseView / viewParams. */
export function nowYM(): { year: number; month: number } {
  const d = new Date();
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

function parseOffSet<T extends string>(
  raw: string,
  validate: (v: string) => v is T,
): Set<T> {
  if (!raw) return new Set();
  return new Set(raw.split(",").map((s) => s.trim()).filter((s): s is T => validate(s)));
}

/** Validate a raw "YYYY-MM-DD" day string. Returns null for invalid or impossible dates. */
export function parseDayParam(raw: string | null): string | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  return utcDateStr(raw + "T00:00:00Z") === raw ? raw : null;
}

/** Extract { year, month } from a validated YYYY-MM-DD day string. */
export function yearMonthFromDay(day: string): { year: number; month: number } {
  return { year: parseInt(day.slice(0, 4), 10), month: parseInt(day.slice(5, 7), 10) };
}

export function parseView(src: ParamSource, now: { year: number; month: number }): EventsView {
  const get = reader(src);
  const { year: nowYear, month: nowMonth } = now;

  // Validate the explicit ?day param
  const parsedDay = parseDayParam(get("day"));

  // Legacy ?showDayEvents=YYYY-MM-DD → day (only when year/month absent and no explicit day)
  let effectiveDay = parsedDay;
  if (!parsedDay && !get("year") && !get("month")) {
    const showDayRaw = get("showDayEvents");
    if (showDayRaw) effectiveDay = parseDayParam(showDayRaw);
  }

  let year: number;
  let month: number;
  if (effectiveDay) {
    const ym = yearMonthFromDay(effectiveDay);
    year = ym.year;
    month = ym.month;
  } else {
    const yearRaw = parseInt(get("year") ?? "", 10);
    const monthRaw = parseInt(get("month") ?? "", 10);
    year = Number.isFinite(yearRaw) && yearRaw >= 2014 && yearRaw <= 2100 ? yearRaw : nowYear;
    month = Number.isFinite(monthRaw) && monthRaw >= 1 && monthRaw <= 12 ? monthRaw : nowMonth;
  }

  let typesOff: Set<EventCategory>;
  let missionsOff: Set<MissionId>;
  let satellitesOff: Set<string>;

  const hasNewParams =
    get("typesOff") !== null || get("missionsOff") !== null || get("satellitesOff") !== null;
  const hasLegacyParams = get("category") !== null || get("mission") !== null;

  if (hasNewParams || !hasLegacyParams) {
    // New-style params
    typesOff = parseOffSet(
      get("typesOff") ?? "",
      (v): v is EventCategory => CATEGORY_SET.has(v as EventCategory),
    );
    missionsOff = parseOffSet(
      get("missionsOff") ?? "",
      (v): v is MissionId => MISSION_IDS.has(v as MissionId),
    );
    satellitesOff = parseOffSet(
      get("satellitesOff") ?? "",
      (v): v is string => ALL_SATELLITES_SET.has(v),
    );
  } else {
    // Legacy params → convert to off-sets
    const mRaw = (get("mission") ?? "").toLowerCase() as MissionId;
    const legacyMission = MISSION_IDS.has(mRaw) ? mRaw : null;

    if (legacyMission) {
      missionsOff = new Set(MISSION_ORDER.filter((m) => m !== legacyMission) as MissionId[]);
      const legacySat = get("satellite") ?? "";
      if (legacySat && MISSIONS[legacyMission].includes(legacySat)) {
        satellitesOff = new Set(MISSIONS[legacyMission].filter((s) => s !== legacySat));
      } else {
        satellitesOff = new Set();
      }
    } else {
      missionsOff = new Set();
      satellitesOff = new Set();
    }

    const catRaw = get("category") ?? "";
    if (catRaw) {
      const onCats = new Set(
        catRaw
          .split(",")
          .map((c) => c.trim() as EventCategory)
          .filter((c) => CATEGORY_SET.has(c)),
      );
      typesOff =
        onCats.size > 0
          ? new Set(CATEGORIES.filter((c) => !onCats.has(c)))
          : new Set();
    } else {
      typesOff = new Set();
    }
  }

  return {
    year,
    month,
    day: effectiveDay,
    typesOff,
    missionsOff,
    satellitesOff,
    q: get("q") ?? "",
    event: get("event") || null,
  };
}

/** Serialise a view to search params; defaults (empty off-sets) are left out.
 *  When day is set, year/month are derived from it and never showDayEvents.
 *  When year differs from now, month is always included so the link means the same thing next month. */
export function viewParams(view: EventsView, now: { year: number; month: number }): URLSearchParams {
  const { year: nowYear, month: nowMonth } = now;
  const p = new URLSearchParams();
  if (view.day) {
    p.set("day", view.day);
    const ym = yearMonthFromDay(view.day);
    if (ym.year !== nowYear) {
      p.set("year", String(ym.year));
      p.set("month", String(ym.month));
    } else if (ym.month !== nowMonth) {
      p.set("month", String(ym.month));
    }
  } else {
    if (view.year !== nowYear) {
      p.set("year", String(view.year));
      p.set("month", String(view.month));
    } else if (view.month !== nowMonth) {
      p.set("month", String(view.month));
    }
  }
  if (view.typesOff.size > 0) p.set("typesOff", [...view.typesOff].join(","));
  if (view.missionsOff.size > 0) p.set("missionsOff", [...view.missionsOff].join(","));
  if (view.satellitesOff.size > 0) p.set("satellitesOff", [...view.satellitesOff].join(","));
  if (view.q) p.set("q", view.q);
  if (view.event) p.set("event", view.event);
  return p;
}

export function viewHref(view: EventsView, now: { year: number; month: number }): string {
  const qs = viewParams(view, now).toString();
  return qs ? `${EVENTS_PATH}?${qs}` : EVENTS_PATH;
}

/** Reconcile event and day with the loaded event list.
 *  - Event found → day = event.startDate; year/month derived from it.
 *  - Event not found → clear event, keep day.
 *  - No event (day-only view) → return as-is. */
export function resolveView(view: EventsView, events: EventCard[]): EventsView {
  if (!view.event) return view;
  const ev = events.find((e) => e.id === view.event);
  if (!ev) return { ...view, event: null };
  const ym = yearMonthFromDay(ev.startDate);
  return { ...view, year: ym.year, month: ym.month, day: ev.startDate };
}

/** Returns a copy of view with all filters, search, day and event cleared, keeping year/month. */
export function resetView(view: EventsView): EventsView {
  return {
    ...view,
    typesOff: new Set(),
    missionsOff: new Set(),
    satellitesOff: new Set(),
    q: "",
    day: null,
    event: null,
  };
}

/**
 * Returns true when history.replaceState is needed to bring the URL into canonical form.
 * Call only when data.ok — resolver needs complete event data to determine day from event.
 */
export function needsCanonicalisation(
  parsed: EventsView,
  resolved: EventsView,
  rawGet: (name: string) => string | null,
): boolean {
  // showDayEvents legacy param was present → rewrite to ?day=
  if (rawGet("showDayEvents")) return true;
  // Event value changed (unknown id cleared, or cross-month correction) — rewrite either way
  if (parsed.event !== resolved.event) return true;
  // Cross-month: event's startDate moved year/month
  if (parsed.year !== resolved.year || parsed.month !== resolved.month) return true;
  // Event present but day absent → day needs to be added
  if (resolved.event && !parsed.day) return true;
  // Raw URL has year/month params that disagree with what day implies
  if (resolved.day) {
    const ym = yearMonthFromDay(resolved.day);
    if (rawGet("year") !== null && rawGet("year") !== String(ym.year)) return true;
    if (rawGet("month") !== null && rawGet("month") !== String(ym.month)) return true;
  }
  return false;
}

/** Filter EventCard[] to those that START in (year, month) and match the active toggle filters.
 *  An event passes if its type, mission, and satellite are all ON (not in the off-sets).
 *  Unknown-mission events (mission === null) always pass the mission filter. */
export function filterEvents(events: EventCard[], view: EventsView): EventCard[] {
  const q = view.q.trim().toLowerCase();
  return events.filter((e) => {
    const [syStr, smStr] = e.startDate.split("-");
    if (parseInt(syStr, 10) !== view.year || parseInt(smStr, 10) !== view.month) return false;
    if (e.mission !== null && view.missionsOff.has(e.mission)) return false;
    if (view.typesOff.has(e.category)) return false;
    if (view.satellitesOff.has(e.satellite)) return false;
    if (q) {
      const s =
        e.title.toLowerCase() +
        " " +
        e.satellite.toLowerCase() +
        " " +
        e.category.toLowerCase();
      if (!s.includes(q)) return false;
    }
    return true;
  });
}

/** Calendar cells for a Monday-first month grid, padded to whole weeks. */
export type CalendarCell = { day: number; dim: boolean };

export function calendarCells(year: number, month: number): CalendarCell[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDow = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const prevLast = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const cells: CalendarCell[] = [];
  for (let i = 0; i < firstDow; i++) cells.push({ day: prevLast - firstDow + 1 + i, dim: true });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, dim: false });
  for (let d = 1; cells.length % 7 !== 0; d++) cells.push({ day: d, dim: true });
  return cells;
}

/**
 * Returns true when every event for the requested day is already in `dayEvents`, so the
 * component can skip a server round-trip and restore the drawer from the existing data.
 * A router.push to the same URL after close() used history.replaceState would be a no-op
 * (Next.js deduplicates it), so this guard is the escape hatch for that case.
 */
export function eventAlreadyLoaded(dayEvents: { id: string }[], eventId: string): boolean {
  return dayEvents.some((e) => e.id === eventId);
}

/**
 * Returns the ON satellite codes from visibleSats (satellites whose missions are active).
 * Returns null when all visible satellites are on — satellitesOff may still contain codes
 * for satellites hidden by the mission filter, which are ignored here.
 * Returns [] when every visible satellite is off.
 * Result order matches visibleSats order.
 */
export function selectedSatIds(
  visibleSats: string[],
  satellitesOff: ReadonlySet<string>,
): string[] | null {
  if (visibleSats.every((s) => !satellitesOff.has(s))) return null;
  return visibleSats.filter((s) => !satellitesOff.has(s));
}

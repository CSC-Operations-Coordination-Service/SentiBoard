import type { EventDetail } from "./model";

/** Frozen snapshot of a loaded day's data, retained during the drawer's fade-out. */
export type DaySnap = {
  /** All events for the day as returned by the server (unfiltered). */
  dayEvents: EventDetail[];
  /** The YYYY-MM-DD date this snapshot was loaded for. */
  forDay: string;
};

export type DayDrawerContent =
  | { kind: "loading" }
  | { kind: "events"; events: EventDetail[]; selectedId: string | null }
  | { kind: "empty"; allHidden: boolean };
// allHidden=true  → events exist for the day but all are hidden by the active filters
// allHidden=false → server returned no events for this day at all

/**
 * Pure function: derive what the drawer should show.
 *
 * @param snap      Frozen snapshot from the last server load, or null while loading.
 * @param viewDay   view.day — the YYYY-MM-DD the drawer is open for, or null.
 * @param viewEvent view.event — the URL-selected event id (highlight source), or null.
 * @param visibleDayIds  IDs of events on viewDay that pass the current client-side filters.
 */
export function drawerContent(
  snap: DaySnap | null,
  viewDay: string | null,
  viewEvent: string | null,
  visibleDayIds: ReadonlySet<string>,
): DayDrawerContent {
  if (!snap || snap.forDay !== viewDay) return { kind: "loading" };
  const events = snap.dayEvents.filter((e) => visibleDayIds.has(e.id));
  if (events.length > 0) {
    const selectedId =
      viewEvent !== null && events.some((e) => e.id === viewEvent) ? viewEvent : null;
    return { kind: "events", events, selectedId };
  }
  return { kind: "empty", allHidden: snap.dayEvents.length > 0 };
}

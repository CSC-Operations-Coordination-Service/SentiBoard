/* Builds context.filters in the new SERCO contract vocabulary: positive lists, same keys as
   buildPageLink attrs. Not wired into the widget yet — wired once SERCO's new API is live.

   Differences from buildPageContext's filters:
   - Uses positive lists (missions, statuses, categories) not *_off sets.
   - Always includes the view defaults (year/month, range_days, day, mission/range/baseline)
     so the chatbot always sees what is on screen.
   - Availability with offset > 0: returns the effective window as from/to, not range_days.
   - Omits only: lists where every item is on, an empty search, and absent selections.

   Pure and client-safe: no server-only import. */

import { parseView as parseProcessorsView } from "@/features/processors/url-state";
import { parseView as parseEventsView } from "@/features/events/url-state";
import { parseView as parseAvailabilityView } from "@/features/availability/url-state";
import { computeWindow } from "@/features/availability/url-state";
import { computeDataWindow } from "@/features/availability/model";
import { parseAcqView } from "@/features/acquisitions/url-state";
import { CATEGORIES, ALL_SATELLITES } from "@/features/events/model";
import { normaliseMission, type PageId } from "./page-context";

const MISSIONS_UPPER = ["S1", "S2", "S3", "S5P"] as const;
const STATUSES = ["Planned", "Processing", "Acquired", "Partial", "Unavailable"] as const;

/**
 * Context filters for the new SERCO contract (positive-list vocabulary).
 * @param pageId   route key from ROUTES, or null for an unknown page
 * @param params   the page's current URL search params
 * @param now      the user's current time (UTC)
 */
export function buildContextFilters(
  pageId: PageId | null,
  params: URLSearchParams,
  now: Date,
): Record<string, string> {
  const out: Record<string, string> = {};

  switch (pageId) {
    case "processors": {
      const v = parseProcessorsView(params);
      out.mission = normaliseMission(v.mission);     // always
      out.range = v.range;                            // always
      out.baseline = v.baseline;                      // always
      if (v.q) out.search = v.q;
      if (v.release) out.release = v.release;
      break;
    }

    case "events": {
      const v = parseEventsView(params, {
        year: now.getUTCFullYear(),
        month: now.getUTCMonth() + 1,
      });
      out.year = String(v.year);    // always
      out.month = String(v.month);  // always
      if (v.typesOff.size > 0) {
        const typesOff = new Set<string>(v.typesOff);
        out.categories = CATEGORIES.filter((c) => !typesOff.has(c)).join(",");
      }
      if (v.missionsOff.size > 0) {
        const missionsOff = new Set<string>(v.missionsOff); // lowercase ids
        out.missions = MISSIONS_UPPER.filter((m) => !missionsOff.has(m.toLowerCase())).join(",");
      }
      if (v.satellitesOff.size > 0) {
        const satellitesOff = new Set<string>(v.satellitesOff);
        out.satellites = ALL_SATELLITES.filter((s) => !satellitesOff.has(s)).join(",");
      }
      if (v.q) out.search = v.q;
      if (v.event) out.event = v.event;
      if (v.day) out.day = v.day;
      break;
    }

    case "acquisitionsGlobe":
    case "acquisitionsEarth": {
      const v = parseAcqView(params);
      if (v.satellite) out.satellite = v.satellite;
      out.day = v.day ?? now.toISOString().slice(0, 10); // always
      if (v.datatake) out.datatake = v.datatake;
      break;
    }

    case "availability": {
      const v = parseAvailabilityView(params);
      if (v.range === null) {
        // custom range: use the stored dates
        if (v.customFrom) out.from = v.customFrom;
        if (v.customTo) out.to = v.customTo;
      } else if (v.offset > 0) {
        // paged back: resolve to the effective window so the chatbot sees actual dates
        const { windowLast } = computeDataWindow(now);
        const { from, to } = computeWindow(v, windowLast);
        out.from = from.toISOString().slice(0, 10);
        out.to = to.toISOString().slice(0, 10);
      } else {
        // preset range, no paging
        out.range_days = String(v.range); // always
      }
      if (v.missionsOff.size > 0) {
        const missionsOff = new Set<string>(v.missionsOff); // uppercase ids
        out.missions = MISSIONS_UPPER.filter((m) => !missionsOff.has(m)).join(",");
      }
      if (v.statusesOff.size > 0) {
        const statusesOff = new Set<string>(v.statusesOff);
        out.statuses = STATUSES.filter((s) => !statusesOff.has(s)).join(",");
      }
      if (v.q) out.search = v.q;
      if (v.pick) out.datatake = v.pick;
      break;
    }

    // home, news: no filters
    default:
      break;
  }

  return out;
}

/* The Data Availability resource, server-side: backend GET /datatake/ → adapter → cached model.
   Mirrors the Processors/Events/Acquisitions data layer (docs/memory/DECISIONS.md). A failure is
   never cached. connection() is called by AvailabilityData in page.tsx before this runs. */

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { ApiError, type ApiErrorKind } from "@/lib/api/client";
import { fetchAll } from "@/lib/api/paginate";
import { logger } from "@/lib/log";
import { DAY_MS } from "@/lib/missions";
import { adaptDatatakes } from "./adapter";
import type { Datatake } from "./model";

export type DatatakesResult =
  | { ok: true; datatakes: Datatake[] }
  | { ok: false; kind: ApiErrorKind | "unknown"; message: string };

const log = logger("availability");

/** The backend serves at most 31 days per request. */
const MAX_SLICE_MS = 31 * DAY_MS;

/** [from, to) (ISO strings) cut into contiguous slices the backend accepts. None when empty. */
export function rangeSlices(from: string, to: string): { from: string; to: string }[] {
  const end = Date.parse(to);
  const slices: { from: string; to: string }[] = [];
  for (let t = Date.parse(from); t < end; t += MAX_SLICE_MS) {
    slices.push({
      from: new Date(t).toISOString(),
      to: new Date(Math.min(t + MAX_SLICE_MS, end)).toISOString(),
    });
  }
  return slices;
}

async function loadDatatakes(from: string, to: string): Promise<Datatake[]> {
  "use cache";
  // Statuses move (PROCESSING → PUBLISHED) within hours: refresh as the other data pages do.
  // Keyed by the range: the default view (last 7 days) is one entry per day for every visitor.
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  cacheTag("datatakes");

  // Only the view's range (url-state.ts viewDataRange), not the whole three-month window: about
  // 3,300 datatakes for the default 7 days instead of ~39,000 (13 MB of HTML on OER, 2026-12-03).
  // A range longer than 31 days is read in slices, in parallel, each page by page: the backend
  // builds a slice once (OpenSearch scan, ~3 s for 31 days of real data on OER) and serves its
  // pages from memory (60 s cache). Promise.all keeps the slice order.
  const records = (
    await Promise.all(
      rangeSlices(from, to).map((slice) =>
        fetchAll("/datatake/", { date_from: slice.from, date_to: slice.to }),
      ),
    )
  ).flat();
  const { datatakes, skipped } = adaptDatatakes(records);
  if (skipped.length) {
    log.warn(`${skipped.length} of ${records.length} datatakes have no satellite or times and are not shown`, {
      ids: skipped.slice(0, 10),
    });
  }
  return datatakes;
}

/** Every datatake whose observation starts in [from, to) (ISO strings), or the reason they could
 *  not be loaded. Never throws. */
export async function getDatatakes(from: string, to: string): Promise<DatatakesResult> {
  try {
    return { ok: true, datatakes: await loadDatatakes(from, to) };
  } catch (err) {
    log.error("could not load datatakes", { err });
    if (err instanceof ApiError) return { ok: false, kind: err.kind, message: err.message };
    return { ok: false, kind: "unknown", message: "Unexpected error." };
  }
}

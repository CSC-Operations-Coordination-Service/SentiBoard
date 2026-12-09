/* The Data Availability resource, server-side: backend GET /datatake/ → adapter → cached model.
   Mirrors the Processors/Events/Acquisitions data layer (docs/memory/DECISIONS.md). A failure is
   never cached. connection() is called by AvailabilityData in page.tsx before this runs. */

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { ApiError, type ApiErrorKind } from "@/lib/api/client";
import { fetchAll } from "@/lib/api/paginate";
import { logger } from "@/lib/log";
import { DAY_MS } from "@/lib/missions";
import { BLOCK_DAYS } from "./url-state";
import { adaptDatatakes } from "./adapter";
import type { Datatake } from "./model";

export type DatatakesResult =
  | { ok: true; datatakes: Datatake[] }
  | { ok: false; kind: ApiErrorKind | "unknown"; message: string };

const log = logger("availability");

/** [from, to) (ISO strings) cut into contiguous blocks of BLOCK_DAYS from `from`, the last one
 *  cut at `to`. None when empty. viewDataRange gives block-aligned ranges, so these are the data
 *  window's own blocks. */
export function rangeBlocks(from: string, to: string): { from: string; to: string }[] {
  const step = BLOCK_DAYS * DAY_MS;
  const end = Date.parse(to);
  const blocks: { from: string; to: string }[] = [];
  for (let t = Date.parse(from); t < end; t += step) {
    blocks.push({
      from: new Date(t).toISOString(),
      to: new Date(Math.min(t + step, end)).toISOString(),
    });
  }
  return blocks;
}

/** Blocks read at once. The backend runs one worker and its window build is mostly Python, so
 *  more at a time does not finish sooner, and every request must answer within the API client's
 *  10 s (body included): the 3M view's 14 blocks all at once would come close. */
const BLOCK_CONCURRENCY = 3;

/** One block's datatakes, read page by page: the backend builds the block's window once
 *  (OpenSearch scan) and serves its pages from memory (60 s cache). Cached per block, so the
 *  ranges that share it (7D, 30D, a pager step) share the entry. */
async function loadBlock(from: string, to: string): Promise<Datatake[]> {
  "use cache";
  // Statuses move (PROCESSING → PUBLISHED) within hours: refresh as the other data pages do.
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  cacheTag("datatakes");

  const records = await fetchAll("/datatake/", { date_from: from, date_to: to });
  const { datatakes, skipped } = adaptDatatakes(records);
  if (skipped.length) {
    log.warn(`${skipped.length} of ${records.length} datatakes have no satellite or times and are not shown`, {
      ids: skipped.slice(0, 10),
    });
  }
  return datatakes;
}

/** Run `fn` over `items`, at most `limit` at a time; results in the order of `items`. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** The datatakes of [from, to): its blocks, oldest first. Each block is sorted by the adapter and
 *  the blocks are contiguous, so the whole list is in observation order. */
async function loadDatatakes(from: string, to: string): Promise<Datatake[]> {
  const blocks = await mapLimit(rangeBlocks(from, to), BLOCK_CONCURRENCY, (b) => loadBlock(b.from, b.to));
  return blocks.flat();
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

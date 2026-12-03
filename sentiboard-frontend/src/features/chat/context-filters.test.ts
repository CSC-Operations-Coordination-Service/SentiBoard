/* Round-trip tests: buildPageLink(attrs) → parse URL → buildContextFilters → expect attrs back
   (plus the defaults that buildContextFilters always includes, minus keys that were absent). */

import { describe, it, expect } from "vitest";
import { buildPageLink } from "./page-link";
import { buildContextFilters } from "./context-filters";
import type { PageId } from "./page-context";

// Fixed "now" matching page-context.test.ts for consistency.
const NOW = new Date("2026-11-13T09:30:00Z");

/** Build a URL from link attrs, parse its search params, then get the context filters. */
function rt(attrs: Record<string, string>, now = NOW): Record<string, string> {
  const url = buildPageLink(attrs);
  if (!url) throw new Error(`buildPageLink returned null for page="${attrs.page}"`);
  const params = new URL(url, "http://x").searchParams;
  return buildContextFilters(attrs.page as PageId, params, now);
}

// ---------------------------------------------------------------------------
// processors
// ---------------------------------------------------------------------------

describe("round-trip — processors", () => {
  it("defaults: always includes mission, range, baseline", () => {
    expect(rt({ page: "processors" })).toEqual({
      mission: "S1",
      range: "ALL",
      baseline: "all",
    });
  });

  it("non-default mission, range, baseline, search, release all round-trip", () => {
    const attrs = {
      page: "processors",
      mission: "S2",
      range: "1Y",
      baseline: "current",
      search: "L2",
      release: "abc:IPF-1.2",
    };
    expect(rt(attrs)).toEqual({
      mission: "S2",
      range: "1Y",
      baseline: "current",
      search: "L2",
      release: "abc:IPF-1.2",
    });
  });

  it("S5P mission normalises correctly", () => {
    expect(rt({ page: "processors", mission: "S5P" })).toMatchObject({ mission: "S5P" });
  });
});

// ---------------------------------------------------------------------------
// events
// ---------------------------------------------------------------------------

describe("round-trip — events", () => {
  it("defaults: always includes year and month", () => {
    // No URL params → parseEventsView uses now.year/month
    expect(rt({ page: "events" })).toEqual({ year: "2026", month: "11" });
  });

  it("non-default year/month round-trip", () => {
    expect(rt({ page: "events", year: "2025", month: "3" })).toMatchObject({
      year: "2025",
      month: "3",
    });
  });

  it("categories positive list round-trips", () => {
    const filters = rt({ page: "events", categories: "Acquisition,Production" });
    expect(filters.categories).toBe("Acquisition,Production");
    // year/month present (defaults)
    expect(filters.year).toBe("2026");
  });

  it("missions positive list (uppercase) round-trips", () => {
    expect(rt({ page: "events", missions: "S1,S3" })).toMatchObject({
      missions: "S1,S3",
    });
  });

  it("satellites positive list round-trips", () => {
    const filters = rt({ page: "events", satellites: "S1A" });
    expect(filters.satellites).toBe("S1A");
  });

  it("search and selected event round-trip", () => {
    const filters = rt({ page: "events", year: "2025", month: "6", search: "orbit", event: "ANO-42" });
    expect(filters).toMatchObject({ year: "2025", month: "6", search: "orbit", event: "ANO-42" });
  });

  it("all params together round-trip", () => {
    const filters = rt({
      page: "events",
      year: "2025",
      month: "3",
      categories: "Acquisition,Production",
      missions: "S1,S3",
      satellites: "S1A",
      search: "orbit",
      event: "ANO-42",
    });
    expect(filters).toEqual({
      year: "2025",
      month: "3",
      categories: "Acquisition,Production",
      missions: "S1,S3",
      satellites: "S1A",
      search: "orbit",
      event: "ANO-42",
    });
  });

  it("day round-trips", () => {
    expect(rt({ page: "events", day: "2026-11-03" })).toMatchObject({ day: "2026-11-03" });
  });

  it("day without year/month attrs uses day's year/month", () => {
    const filters = rt({ page: "events", day: "2025-03-15" });
    expect(filters).toMatchObject({ year: "2025", month: "3", day: "2025-03-15" });
  });

  it("day plus event round-trip", () => {
    expect(rt({ page: "events", day: "2026-11-03", event: "ANO-42" })).toMatchObject({
      day: "2026-11-03",
      event: "ANO-42",
    });
  });

  it("absent day is absent in output", () => {
    expect(rt({ page: "events", year: "2025", month: "6" })).not.toHaveProperty("day");
  });
});

// ---------------------------------------------------------------------------
// acquisitionsGlobe
// ---------------------------------------------------------------------------

describe("round-trip — acquisitionsGlobe", () => {
  it("defaults: always includes day (today), no satellite", () => {
    expect(rt({ page: "acquisitionsGlobe" })).toEqual({ day: "2026-11-13" });
  });

  it("satellite, non-today day, and datatake all round-trip", () => {
    expect(
      rt({ page: "acquisitionsGlobe", satellite: "S2A", day: "2026-11-01", datatake: "DT-1" }),
    ).toEqual({ satellite: "S2A", day: "2026-11-01", datatake: "DT-1" });
  });

  it("satellite=today still includes today as day", () => {
    const filters = rt({ page: "acquisitionsGlobe", satellite: "S1A", day: "2026-11-13" });
    expect(filters).toEqual({ satellite: "S1A", day: "2026-11-13" });
  });
});

// ---------------------------------------------------------------------------
// availability
// ---------------------------------------------------------------------------

describe("round-trip — availability", () => {
  it("defaults: always includes range_days (7)", () => {
    expect(rt({ page: "availability" })).toEqual({ range_days: "7" });
  });

  it("non-default preset range round-trips", () => {
    expect(rt({ page: "availability", range_days: "30" })).toMatchObject({ range_days: "30" });
  });

  it("custom range (from/to) round-trips", () => {
    expect(
      rt({ page: "availability", from: "2026-10-01", to: "2026-10-15" }),
    ).toMatchObject({ from: "2026-10-01", to: "2026-10-15" });
  });

  it("missions positive list round-trips", () => {
    expect(rt({ page: "availability", missions: "S1,S2" })).toMatchObject({ missions: "S1,S2" });
  });

  it("statuses positive list round-trips", () => {
    expect(
      rt({ page: "availability", statuses: "Planned,Processing" }),
    ).toMatchObject({ statuses: "Planned,Processing" });
  });

  it("all params together round-trip", () => {
    const filters = rt({
      page: "availability",
      from: "2026-10-01",
      to: "2026-10-15",
      missions: "S1,S2",
      statuses: "Planned,Processing",
      search: "test",
      datatake: "DT-9",
    });
    expect(filters).toEqual({
      from: "2026-10-01",
      to: "2026-10-15",
      missions: "S1,S2",
      statuses: "Planned,Processing",
      search: "test",
      datatake: "DT-9",
    });
  });

  it("offset > 0 returns effective from/to, not range_days", () => {
    // range=7&offset=1: window is [2026-11-06, 2026-11-13] relative to now=2026-11-13
    const params = new URLSearchParams("range=7&offset=1");
    const filters = buildContextFilters("availability", params, NOW);
    expect(filters).toEqual({ from: "2026-11-06", to: "2026-11-13" });
    expect(filters).not.toHaveProperty("range_days");
  });
});

// ---------------------------------------------------------------------------
// home and news (no filters)
// ---------------------------------------------------------------------------

describe("round-trip — home and news", () => {
  it("home returns empty filters", () => {
    expect(rt({ page: "home" })).toEqual({});
  });

  it("news returns empty filters", () => {
    expect(rt({ page: "news" })).toEqual({});
  });
});

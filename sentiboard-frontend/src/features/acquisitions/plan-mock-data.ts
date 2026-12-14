// TEMPORARY mock for DEVOCS-221 until the backend exposes plan-file info. Delete when wired (see HANDOFF).

import type { PlanFile } from "./plan-filter";

const DAY_MS = 24 * 60 * 60 * 1000;

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function mockPlanFiles(todayKey: string): PlanFile[] {
  const todayMs = Date.parse(`${todayKey}T00:00:00Z`);
  const files: PlanFile[] = [];

  // S1A, S1C, S1D, S2A, S2B: older file (today-20d through today) + newer file (today-10d through today+10d).
  // Recent days (today-10d … today) have two overlapping files; older days have only the first.
  const twoFileSats = ["S1A", "S1C", "S1D", "S2A", "S2B"] as const;

  for (const sat of twoFileSats) {
    const olderFrom = isoDate(todayMs - 20 * DAY_MS);
    const olderTo   = isoDate(todayMs + 1 * DAY_MS); // exclusive bound: covers through today
    files.push({
      satellite: sat,
      fileName:  `MOCK_${sat}_${olderFrom}_${isoDate(todayMs)}.kml`,
      url:       "https://sentinels.copernicus.eu/",
      validFrom: `${olderFrom}T00:00:00Z`,
      validTo:   `${olderTo}T00:00:00Z`,
      firstSeen: new Date(todayMs - 19 * DAY_MS).toISOString(),
      lastSeen:  new Date(todayMs - 19 * DAY_MS).toISOString(),
    });

    const newerFrom = isoDate(todayMs - 10 * DAY_MS);
    const newerTo   = isoDate(todayMs + 11 * DAY_MS); // exclusive bound: covers through today+10d
    files.push({
      satellite: sat,
      fileName:  `MOCK_${sat}_${newerFrom}_${isoDate(todayMs + 10 * DAY_MS)}.kml`,
      url:       "https://sentinels.copernicus.eu/",
      validFrom: `${newerFrom}T00:00:00Z`,
      validTo:   `${newerTo}T00:00:00Z`,
      firstSeen: new Date(todayMs - 9 * DAY_MS).toISOString(),
      lastSeen:  new Date(todayMs - 9 * DAY_MS).toISOString(),
    });
  }

  // S1D emergency file: today-2d through today+1d, newest firstSeen among all S1D files.
  const emergFrom = isoDate(todayMs - 2 * DAY_MS);
  const emergTo   = isoDate(todayMs + 2 * DAY_MS); // exclusive bound: covers through today+1d
  files.push({
    satellite: "S1D",
    fileName:  `MOCK_S1D_${emergFrom}_${isoDate(todayMs + 1 * DAY_MS)}.kml`,
    url:       "https://sentinels.copernicus.eu/",
    validFrom: `${emergFrom}T00:00:00Z`,
    validTo:   `${emergTo}T00:00:00Z`,
    firstSeen: new Date(todayMs - 1 * DAY_MS).toISOString(),
    lastSeen:  new Date(todayMs - 1 * DAY_MS).toISOString(),
  });

  // S2C: newer file only. Days more than 10 days ago have no S2C file (tests the empty case).
  const s2cFrom = isoDate(todayMs - 10 * DAY_MS);
  const s2cTo   = isoDate(todayMs + 11 * DAY_MS);
  files.push({
    satellite: "S2C",
    fileName:  `MOCK_S2C_${s2cFrom}_${isoDate(todayMs + 10 * DAY_MS)}.kml`,
    url:       "https://sentinels.copernicus.eu/",
    validFrom: `${s2cFrom}T00:00:00Z`,
    validTo:   `${s2cTo}T00:00:00Z`,
    firstSeen: new Date(todayMs - 9 * DAY_MS).toISOString(),
    lastSeen:  new Date(todayMs - 9 * DAY_MS).toISOString(),
  });

  return files;
}

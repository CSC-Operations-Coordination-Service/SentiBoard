/* Backend → Acquisitions page model. Everything specific to this page lives here; the backend
   serves generic records (GET /datatake/, /acquisition-pass/, /orbit/).

   Two steps:
   - buildDatatakes (inside the cached loader, data.ts): positions each datatake on the globe from
     its satellite's TLE, picks its downlink station, maps statuses and levels.
   - adaptAcquisitions (per request, page.tsx): completeness tone, and hides datatakes that have
     not started yet at request time. */

import type { components } from "@/lib/api/schema";
import { meanCompleteness } from "./model";
import { periodMinutes, satrecsByUnit, subSatellitePoint } from "./orbit";
import type { SatRec } from "./orbit";
import type { AcqDatatake, AcqLevel, AcqProductType, AcquisitionsData, Station } from "./types";

export type ApiDatatake = components["schemas"]["Datatake"];
export type ApiAcquisitionPass = components["schemas"]["AcquisitionPass"];
export type ApiOrbit = components["schemas"]["SatelliteOrbit"];
export type ApiAcquisitionPlan = components["schemas"]["AcquisitionPlan"];

export type RawAcqDatatake = Omit<AcqDatatake, "comp" | "cls"> & {
  levels: AcqLevel[];
  /** Publication completeness (legacy PUB %, mean of the level values); null when unknown. */
  pubPct: number | null;
  /** Raw backend publication status word; null when completeness_status is absent. */
  pubStatus: string | null;
};

// ── page-specific constants ───────────────────────────────────────────────────────────────────

/** Swath width (km) drawn for a footprint: per instrument mode for S1, per mission otherwise.
 *  Nominal instrument values; the legacy registry gives S3 1270 km and S5P 2600 km. */
const S1_SWATH_KM: Record<string, number> = { IW: 250, EW: 400, SM: 80, WV: 20 };
const MISSION_SWATH_KM: Record<string, number> = { S1: 250, S2: 290, S3: 1270, S5: 2600 };
const DEFAULT_SWATH_KM = 250;

export function swathKm(mission: string | null | undefined, mode: string | null | undefined): number {
  if (mission === "S1" && mode && S1_SWATH_KM[mode] !== undefined) return S1_SWATH_KM[mode];
  return MISSION_SWATH_KM[mission ?? ""] ?? DEFAULT_SWATH_KM;
}

/** CADIP ground-station codes → the station names of stations.ts. Maspalomas is "MPS_" in the
 *  index; trailing underscores are dropped before the lookup. */
const STATION_NAME: Record<string, string> = {
  SGS: "Svalbard",
  MTI: "Matera",
  MPS: "Maspalomas",
  INS: "Inuvik",
  NSG: "Neustrelitz",
};

export function stationName(code: string | null | undefined): string {
  if (!code) return "";
  const key = code.toUpperCase().replace(/_+$/, "");
  return STATION_NAME[key] ?? code;
}

/** Legacy PUB status → the page's labels. */
const STATUS_LABEL: Record<string, string> = {
  PUBLISHED: "Published",
  PARTIAL: "Partial",
  UNAVAILABLE: "Failed",
  PLANNED: "Processing",
  PROCESSING: "Processing",
  DELAYED: "Processing",
};

export function statusLabel(status: ApiDatatake["completeness_status"]): string {
  return STATUS_LABEL[status?.publication.status ?? ""] ?? "Processing";
}

/** "S1A" → "Sentinel-1A". */
export function satelliteName(unit: string): string {
  return `Sentinel-${unit.slice(1)}`;
}

// ── downlink station ──────────────────────────────────────────────────────────────────────────

/** A datatake is downlinked within this time after its sensing stops, or not matched at all. */
const DOWNLINK_WITHIN_MS = 12 * 3600 * 1000;

export interface PassSpan {
  station: string;
  start: number;
  stop: number;
  downlinkOrbit: string | null;
}

export function passesByUnit(passes: ApiAcquisitionPass[]): Map<string, PassSpan[]> {
  const out = new Map<string, PassSpan[]>();
  for (const p of passes) {
    if (!p.satellite_id || !p.ground_station || !p.downlink_start || !p.downlink_stop) continue;
    const span: PassSpan = {
      station: stationName(p.ground_station),
      start: Date.parse(p.downlink_start),
      stop: Date.parse(p.downlink_stop),
      downlinkOrbit: p.downlink_orbit ?? null,
    };
    if (!Number.isFinite(span.start) || !Number.isFinite(span.stop)) continue;
    const list = out.get(p.satellite_id) ?? [];
    list.push(span);
    out.set(p.satellite_id, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.start - b.start);
  return out;
}

/** Returns passes for the same satellite whose orbit number matches the datatake's absolute orbit
 *  AND whose stop is at or after sensing start (a same-orbit pass that ended before sensing began
 *  carried different data). Falls back to the time-window heuristic (at most one pass) when no
 *  orbit match exists. The CDS indices hold no explicit datatake → pass link. */
export function matchedPasses(
  passes: PassSpan[] | undefined,
  absoluteOrbit: string,
  sensingStart: number,
  sensingStop: number,
): PassSpan[] {
  if (!passes) return [];
  const absNum = Number(absoluteOrbit);
  const byOrbit = passes.filter(
    (p) => p.downlinkOrbit != null && Number(p.downlinkOrbit) === absNum && p.stop >= sensingStart,
  );
  if (byOrbit.length > 0) return byOrbit;
  // fallback: original time heuristic — first pass within 12 h of sensing stop
  const single = passes.find(
    (p) => p.stop >= sensingStart && p.start <= sensingStop + DOWNLINK_WITHIN_MS,
  );
  return single ? [single] : [];
}

/** Heuristic: the first pass of the same satellite that is still running when sensing starts
 *  (real-time downlink) or starts after it (store and dump), within DOWNLINK_WITHIN_MS of the
 *  sensing stop. The CDS indices hold no explicit datatake → pass link. */
export function downlinkStation(
  passes: PassSpan[] | undefined,
  sensingStart: number,
  sensingStop: number,
): string {
  const pass = passes?.find(
    (p) => p.stop >= sensingStart && p.start <= sensingStop + DOWNLINK_WITHIN_MS,
  );
  return pass?.station ?? "";
}

// ── levels ────────────────────────────────────────────────────────────────────────────────────

const LEVEL_ORDER: AcqLevel["level"][] = ["L0", "L1", "L2", "UNKNOWN"];

export function groupLevels(products: ApiDatatake["products"]): AcqLevel[] {
  const byLevel = new Map<AcqLevel["level"], AcqProductType[]>();
  for (const p of products ?? []) {
    const level = p.product_level ?? "UNKNOWN";
    const list = byLevel.get(level) ?? [];
    list.push({ type: p.product_type, pct: p.percentage ?? null });
    byLevel.set(level, list);
  }
  return LEVEL_ORDER.filter((l) => byLevel.has(l)).map((level) => ({
    level,
    products: byLevel.get(level)!,
  }));
}

// ── step 1: backend records → raw page datatakes ──────────────────────────────────────────────

export type SkipReason = "no-time" | "no-orbit" | "propagation";

export function buildDatatakes(
  records: ApiDatatake[],
  passes: ApiAcquisitionPass[],
  orbits: ApiOrbit[],
): { datatakes: RawAcqDatatake[]; skipped: { id: string; reason: SkipReason }[]; satrecs: Map<string, SatRec> } {
  const satrecs = satrecsByUnit(orbits);
  const passIndex = passesByUnit(passes);
  const datatakes: RawAcqDatatake[] = [];
  const skipped: { id: string; reason: SkipReason }[] = [];

  for (const r of records) {
    const unit = r.satellite_unit;
    const start = r.observation_time_start ? Date.parse(r.observation_time_start) : NaN;
    const stop = r.observation_time_stop ? Date.parse(r.observation_time_stop) : NaN;
    if (!unit || !Number.isFinite(start) || !Number.isFinite(stop) || stop < start) {
      skipped.push({ id: r.id, reason: "no-time" });
      continue;
    }
    const satrec = satrecs.get(unit);
    if (!satrec) {
      skipped.push({ id: r.id, reason: "no-orbit" });
      continue;
    }
    // The globe's footprint model is centred on the mid-sensing sub-satellite point.
    const midMs = (start + stop) / 2;
    const centre = subSatellitePoint(satrec, new Date(midMs));
    if (!centre) {
      skipped.push({ id: r.id, reason: "propagation" });
      continue;
    }

    // Ascending flag: compare latitude at mid+60 s vs mid to determine pass direction.
    const centreNext = subSatellitePoint(satrec, new Date(midMs + 60_000));
    const ascending = centreNext !== null && centreNext.lat > centre.lat;

    const mp = matchedPasses(passIndex.get(unit), r.absolute_orbit ?? "", start, stop);
    datatakes.push({
      id: r.id,
      sat: satelliteName(unit),
      unit,
      station: mp[0]?.station ?? "",
      matchedPasses: mp.map(({ station, start: s, stop: e }) => ({ station, start: s, stop: e })),
      lat: Math.round(centre.lat * 1000) / 1000,
      lon: Math.round(centre.lon * 1000) / 1000,
      swathKm: swathKm(r.mission, r.instrument_mode),
      periodMin: Math.round(periodMinutes(satrec) * 100) / 100,
      startIso: new Date(start).toISOString(),
      sensingS: (stop - start) / 1000,
      status: statusLabel(r.completeness_status),
      mode: [r.instrument_mode, r.polarization].filter(Boolean).join(" · "),
      absOrbit: r.absolute_orbit ?? "",
      relOrbit: r.relative_orbit ?? "",
      levels: groupLevels(r.products),
      pubPct: r.completeness_status?.publication.percentage ?? null,
      pubStatus: r.completeness_status?.publication.status ?? null,
      ascending,
      inclDeg: satrec.inclo * (180 / Math.PI),
    });
  }
  return { datatakes, skipped, satrecs };
}

// ── plan records → planned datatakes ─────────────────────────────────────────────────────────

/** Convert one plan record to a RawAcqDatatake. Returns null when required fields are absent. */
export function planToDatatake(plan: ApiAcquisitionPlan, satrecs?: Map<string, SatRec>): RawAcqDatatake | null {
  if (!plan.satellite_unit || !plan.datatake_id || !plan.observation_time_start || !plan.observation_time_stop) {
    return null;
  }
  const start = Date.parse(plan.observation_time_start);
  const stop = Date.parse(plan.observation_time_stop);
  if (!Number.isFinite(start) || !Number.isFinite(stop) || stop < start) return null;

  const footprint = plan.footprint;
  const planPolygon =
    footprint && footprint.type === "Polygon" && Array.isArray(footprint.coordinates)
      ? (footprint as { type: "Polygon"; coordinates: number[][][] })
      : null;

  return {
    id: `${plan.satellite_unit}-${plan.datatake_id}`,
    sat: satelliteName(plan.satellite_unit),
    unit: plan.satellite_unit,
    station: "",
    matchedPasses: [],
    lat: 0,
    lon: 0,
    swathKm: 0,
    periodMin: 0,
    startIso: plan.observation_time_start,
    sensingS: (stop - start) / 1000,
    status: "Planned",
    mode: [plan.mode, plan.polarisation].filter(Boolean).join(" · "),
    absOrbit: plan.absolute_orbit != null ? String(plan.absolute_orbit) : "",
    relOrbit: plan.relative_orbit != null ? String(plan.relative_orbit) : "",
    levels: [],
    pubPct: 0,
    pubStatus: null,
    ...computePlanOrbit(plan, satrecs),
    planned: true,
    planPolygon,
  };
}

/** Compute ascending/inclDeg for a plan entry from two SGP4 positions at sensing midpoint.
 *  Returns fallback values when no TLE exists for the satellite. */
function computePlanOrbit(
  plan: ApiAcquisitionPlan,
  satrecs: Map<string, SatRec> | undefined,
): { ascending: boolean; inclDeg?: number } {
  const unit = plan.satellite_unit;
  const start = plan.observation_time_start ? Date.parse(plan.observation_time_start) : NaN;
  const stop = plan.observation_time_stop ? Date.parse(plan.observation_time_stop) : NaN;
  const satrec = unit && satrecs ? satrecs.get(unit) : undefined;
  if (!satrec || !Number.isFinite(start) || !Number.isFinite(stop)) {
    if (unit && satrecs && !satrecs.get(unit)) {
      // Log at the same level as buildDatatakes' no-orbit skips.
      console.warn(`[acquisitions] plan ${unit}: no TLE available, ascending defaults to false`);
    }
    return { ascending: false };
  }
  const midMs = (start + stop) / 2;
  const centre = subSatellitePoint(satrec, new Date(midMs));
  const centreNext = subSatellitePoint(satrec, new Date(midMs + 60_000));
  const ascending = centre !== null && centreNext !== null && centreNext.lat > centre.lat;
  return { ascending, inclDeg: satrec.inclo * (180 / Math.PI) };
}

/** Merge plan records with real datatakes. Real entry wins when both share the same id. */
export function mergePlansWithDatatakes(
  plans: ApiAcquisitionPlan[],
  real: RawAcqDatatake[],
  satrecs?: Map<string, SatRec>,
): RawAcqDatatake[] {
  const realIds = new Set(real.map((d) => d.id));
  const planned: RawAcqDatatake[] = [];
  for (const plan of plans) {
    const dt = planToDatatake(plan, satrecs);
    if (!dt || realIds.has(dt.id)) continue;
    planned.push(dt);
  }
  return [...real, ...planned];
}

// ── step 2: per request ───────────────────────────────────────────────────────────────────────

/** Dot colour / sort group derived from the raw backend publication status word.
 *  Mirrors the legacy decodeDatatakeCompletenessStatus: PUBLISHED→ok, PARTIAL/DELAYED→warn,
 *  UNAVAILABLE/LOST→crit, everything else (PROCESSING, PLANNED, null, unknown)→none. */
export function toneOf(pubStatus: string | null | undefined): AcqDatatake["cls"] {
  if (pubStatus === "PUBLISHED") return "ok";
  if (pubStatus === "PARTIAL" || pubStatus === "DELAYED") return "warn";
  if (pubStatus === "UNAVAILABLE" || pubStatus === "LOST") return "crit";
  return "none";
}

export function adaptAcquisitions(
  raw: { datatakes: RawAcqDatatake[]; plans: ApiAcquisitionPlan[]; stations: Station[]; satrecs?: Map<string, SatRec> },
  nowMs: number,
): AcquisitionsData {
  // Drop real datatakes that have not started yet, then merge plan entries.
  // Merging after the filter ensures a future-start real entry does not shadow its plan.
  const startedReal = raw.datatakes.filter((d) => Date.parse(d.startIso) <= nowMs);
  const merged = mergePlansWithDatatakes(raw.plans, startedReal, raw.satrecs);
  return {
    datatakes: merged.map(({ pubPct, pubStatus, ...d }) => {
      // planned entries have pubPct=0; ensure comp is exactly 0, not NaN from an empty average.
      const comp = d.planned ? 0 : Math.round((pubPct ?? meanCompleteness(d.levels)) * 10) / 10;
      return { ...d, comp, cls: d.planned ? ("planned" as const) : toneOf(pubStatus) };
    }),
    stations: raw.stations,
  };
}

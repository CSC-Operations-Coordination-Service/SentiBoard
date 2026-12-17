/* Pure table-model helpers for DataTable — no React, no network, no side effects. */

import type { WidgetField } from "./widget-data";

// ---- Column labels -----------------------------------------------------------

export const COLUMN_LABELS: Record<string, string> = {
  // Temporal plot
  bucket_start: "Day",
  // Availability / datatakes
  datatake_id: "Datatake",
  datatake_ref: "Data take ID",
  satellite_unit: "Platform",
  mission: "Mission",
  status: "Publication",
  acquisition_status: "Acquisition",
  observation_time_start: "Start date",
  observation_time_stop: "Stop date",
  completeness_percentage: "Publication completeness",
  acquisition_percentage: "Acquisition completeness",
  expected_sensing: "Expected sensing",
  available_sensing: "Available sensing",
  expected: "Expected sensing",
  available: "Available sensing",
  product_level: "Product level",
  anomaly_category: "Anomaly category",
  last_attached_ticket: "Ticket",
  // Events
  occurred_at: "Time",
  title: "Title",
  category: "Category",
  satellite_units: "Satellite(s)",
  impacted_item: "Impacted item",
  associated_datatake_count: "Impacted datatakes",
  event_id: "Event ID",
  ended_at: "End time",
  description: "Description",
  missions: "Mission(s)",
  news_link: "News link",
  datatake_ids: "Datatake IDs",
  // Processor releases
  processor: "Processor",
  version: "Version",
  processing_baseline: "Processor Baseline ID",
  validity_start: "Operational since",
  release_ref: "Release",
  release_date: "Release date",
  release_notes: "Release notes",
};

// Columns the KNOWN_COLUMNS list ordered (used for ordering within a set).
export const KNOWN_COLUMNS: readonly string[] = [
  "datatake_ref",
  "datatake_id",
  "satellite_unit",
  "mission",
  "status",
  "acquisition_status",
  "observation_time_start",
  "observation_time_stop",
  "completeness_percentage",
  "acquisition_percentage",
  "expected_sensing",
  "available_sensing",
  "expected",
  "available",
  "product_level",
  "anomaly_category",
  "last_attached_ticket",
  "occurred_at",
  "title",
  "category",
  "satellite_units",
  "impacted_item",
  "associated_datatake_count",
  "event_id",
  "ended_at",
  "description",
  "missions",
  "news_link",
  "datatake_ids",
  "processor",
  "version",
  "processing_baseline",
  "validity_start",
  "release_ref",
  "release_date",
  "release_notes",
];

// Pairwise hiding: suppress the raw column when its readable counterpart is present.
export const HIDDEN_WHEN_READABLE: readonly [string, string][] = [
  ["expected", "expected_sensing"],
  ["available", "available_sensing"],
];

// Per-kind default shown-by-default field names (contract §2.4 "Columns" table).
const KIND_DEFAULTS: Record<string, readonly string[]> = {
  availability: [
    "satellite_unit",
    "datatake_ref",
    "status",
    "observation_time_start",
    "observation_time_stop",
    "completeness_percentage",
    "acquisition_status",
    "acquisition_percentage",
  ],
  event_calendar: [
    "occurred_at",
    "title",
    "category",
    "satellite_units",
    "impacted_item",
    "associated_datatake_count",
  ],
  processor_releases: [
    "processor",
    "version",
    "satellite_units",
    "processing_baseline",
    "validity_start",
  ],
};

/** Human-readable label for a column. */
export function labelFor(col: string): string {
  if (col in COLUMN_LABELS) return COLUMN_LABELS[col];
  return col.replace(/_/g, " ").replace(/^(.)/, (c) => c.toUpperCase());
}

/** Order columns: known first (in KNOWN_COLUMNS order), then unknown in received order. */
function orderedSet(cols: string[]): string[] {
  const colSet = new Set(cols);
  const knownSet = new Set(KNOWN_COLUMNS);
  const result: string[] = [];
  for (const col of KNOWN_COLUMNS) {
    if (colSet.has(col)) result.push(col);
  }
  for (const col of cols) {
    if (!knownSet.has(col)) result.push(col);
  }
  return result;
}

/** Apply HIDDEN_WHEN_READABLE suppression to a set of column names. */
function applyReadableSuppress(cols: string[]): string[] {
  const colSet = new Set(cols);
  const hidden = new Set<string>();
  for (const [rawCol, readableCol] of HIDDEN_WHEN_READABLE) {
    if (colSet.has(rawCol) && colSet.has(readableCol)) hidden.add(rawCol);
  }
  return cols.filter((c) => !hidden.has(c));
}

/**
 * Splits config.columns into visible and hidden sets based on shown_by_default.
 * Falls back to per-kind defaults when no field has shown_by_default set.
 * Falls back to all columns visible when kind is unknown.
 */
export function selectColumns(
  fields: readonly WidgetField[],
  kind: string | undefined,
  allColumns: string[],
): { visible: string[]; hidden: string[] } {
  const fieldMap = new Map(fields.map((f) => [f.name, f]));
  const hasDefaultFlags = fields.some((f) => f.shown_by_default !== undefined);

  let visibleSet: Set<string>;

  if (hasDefaultFlags) {
    visibleSet = new Set(fields.filter((f) => f.shown_by_default).map((f) => f.name));
  } else if (kind && KIND_DEFAULTS[kind]) {
    visibleSet = new Set(KIND_DEFAULTS[kind]);
  } else {
    // All columns visible — no split.
    const ordered = applyReadableSuppress(orderedSet(allColumns));
    return { visible: ordered, hidden: [] };
  }

  const visible: string[] = [];
  const hidden: string[] = [];
  for (const col of allColumns) {
    const field = fieldMap.get(col);
    if (visibleSet.has(col) || (field && field.shown_by_default)) {
      visible.push(col);
    } else {
      hidden.push(col);
    }
  }

  if (hasDefaultFlags) {
    // When field metadata explicitly marks columns, preserve config.columns order
    // for both visible and hidden.
    return {
      visible: applyReadableSuppress(visible),
      hidden,
    };
  }

  return {
    visible: applyReadableSuppress(orderedSet(visible)),
    hidden: orderedSet(hidden),
  };
}

/** Returns columns in display order (known first, then unknown), with raw microsecond
 *  columns suppressed when their readable counterparts are present. */
export function orderedColumns(columns: string[]): string[] {
  return applyReadableSuppress(orderedSet(columns));
}

// ---- Value formatting --------------------------------------------------------

// Strict ISO 8601 UTC date-time (the shape we detect for display formatting).
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

/**
 * Format a cell value for display using the field's unit metadata.
 * unit "percentage" → "N.N %"; "microseconds" → "N min N.N s";
 * null/undefined unit → ISO datetime detection, then String.
 */
export function formatValue(unit: string | null | undefined, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (unit === "percentage" && typeof value === "number") {
    return `${value.toFixed(1)} %`;
  }
  if (unit === "microseconds" && typeof value === "number") {
    const totalSecs = value / 1_000_000;
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs - mins * 60;
    return `${mins} min ${secs.toFixed(1)} s`;
  }
  if (typeof value === "string" && ISO_DATETIME_RE.test(value)) {
    return `${value.slice(0, 10)} ${value.slice(11, 16)}`;
  }
  return String(value);
}

/** Format a cell value for display. Detection is by value shape for dates.
 *  Kept for backward compatibility; prefer formatValue with explicit unit. */
export function formatCell(col: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (col === "completeness_percentage" && typeof value === "number") {
    return `${value.toFixed(1)} %`;
  }
  if (typeof value === "string" && ISO_DATETIME_RE.test(value)) {
    return `${value.slice(0, 10)} ${value.slice(11, 16)} UTC`;
  }
  return String(value);
}

// ---- Sorting -----------------------------------------------------------------

/** Stable sort on raw values. Numbers compared numerically; mixed types compared as strings;
 *  nulls always last regardless of direction. */
export function sortRows(
  rows: readonly Record<string, unknown>[],
  col: string,
  order: "asc" | "desc",
): Record<string, unknown>[] {
  const copy = [...rows];
  copy.sort((a, b) => {
    const av = a[col] ?? null;
    const bv = b[col] ?? null;
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    if (typeof av === "number" && typeof bv === "number") {
      return order === "asc" ? av - bv : bv - av;
    }
    const cmp = String(av).localeCompare(String(bv));
    return order === "asc" ? cmp : -cmp;
  });
  return copy;
}

// ---- CSV ---------------------------------------------------------------------

const CSV_INJECTION_STARTS = /^[=+\-@\t\r]/;

/** Prefix `'` to string cells that could be interpreted as formulas by spreadsheet apps. */
export function safeCsvCell(value: string): string {
  return CSV_INJECTION_STARTS.test(value) ? `'${value}` : value;
}

function rfcCsvQuote(s: string): string {
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Returns the CSV header label for a column, including a unit suffix when applicable.
 * "microseconds" fields are expressed in seconds in the CSV.
 */
function csvHeaderLabel(col: string, fieldMap: Map<string, WidgetField>): string {
  const label = labelFor(col);
  const unit = fieldMap.get(col)?.unit;
  if (unit === "percentage") return `${label} (%)`;
  if (unit === "microseconds") return `${label} (s)`;
  return label;
}

/**
 * Encode a cell for CSV output: raw values, except microseconds converted to seconds.
 * Numbers stay as numbers; datetimes stay as ISO strings; null → empty.
 */
function csvEncodeCell(value: unknown, unit: string | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (unit === "microseconds" && typeof value === "number") {
    return rfcCsvQuote(String(value / 1_000_000));
  }
  if (typeof value === "string") return rfcCsvQuote(safeCsvCell(value));
  return rfcCsvQuote(String(value));
}

/** Generate a RFC 4180 CSV string with a UTF-8 BOM.
 *  Uses all supplied columns (visible + hidden). Header includes unit suffix.
 *  Values are raw (numbers as numbers, microseconds as seconds, datetimes as ISO). */
export function toCsv(
  rows: readonly Record<string, unknown>[],
  columns: string[],
  fieldMap: Map<string, WidgetField> = new Map(),
): string {
  const BOM = "﻿";
  const header = columns.map((col) => rfcCsvQuote(csvHeaderLabel(col, fieldMap))).join(",");
  const dataRows = rows.map((row) =>
    columns.map((col) => csvEncodeCell(row[col], fieldMap.get(col)?.unit)).join(","),
  );
  return BOM + [header, ...dataRows].join("\r\n");
}

/** Derive a filesystem-safe filename stem from a table title. */
export function safeFilename(title: string): string {
  return title
    .replace(/[^A-Za-z0-9_\- ]/g, "")
    .replace(/\s+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Compute the initial sort from config. Returns null when the column is absent. */
export function computeInitialSort(
  columns: string[],
  sortColumn: string | undefined,
  sortOrder: "asc" | "desc" | undefined,
): { col: string; order: "asc" | "desc" } | null {
  if (!sortColumn || !columns.includes(sortColumn)) return null;
  return { col: sortColumn, order: sortOrder ?? "asc" };
}

// ---- Row links ---------------------------------------------------------------

type RowLinkAttrs = Record<string, string | undefined>;

function missionFromSatellite(sat: string): string {
  if (sat === "S5P") return "S5P";
  const m = /^(S[123])/.exec(sat);
  return m ? m[1] : sat;
}

function isoDateOffset(isoString: string, offsetDays: number): string {
  const d = new Date(isoString);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

/**
 * Builds the page-link args for a row link.
 * Returns null when the ID column value is absent.
 * Sorting compares raw values (not formatted strings); buildRowLinkArgs is display-only.
 */
export function buildRowLinkArgs(
  idColumn: "datatake_ref" | "event_id" | "release_ref",
  row: Record<string, unknown>,
): RowLinkAttrs | null {
  if (idColumn === "datatake_ref") {
    const ref = row.datatake_ref;
    if (!ref) return null;
    const obsStart = typeof row.observation_time_start === "string"
      ? row.observation_time_start
      : null;
    const sat = typeof row.satellite_unit === "string" ? row.satellite_unit : "";
    const mission =
      typeof row.mission === "string" && row.mission
        ? row.mission
        : missionFromSatellite(sat);
    return {
      page: "availability",
      datatake: String(ref),
      missions: mission,
      ...(obsStart
        ? { from: isoDateOffset(obsStart, -3), to: isoDateOffset(obsStart, 3) }
        : {}),
    };
  }

  if (idColumn === "event_id") {
    const id = row.event_id;
    if (!id) return null;
    return { page: "events", event: String(id) };
  }

  if (idColumn === "release_ref") {
    const ref = row.release_ref;
    if (!ref) return null;
    const attrs: RowLinkAttrs = { page: "processors", release: String(ref) };
    if (typeof row.mission === "string" && row.mission) attrs.mission = row.mission;
    return attrs;
  }

  return null;
}

/** ID column names that trigger row links (in priority order). */
export const ROW_LINK_ID_COLUMNS = [
  "datatake_ref",
  "event_id",
  "release_ref",
] as const;

export type RowLinkIdColumn = (typeof ROW_LINK_ID_COLUMNS)[number];

/* WidgetData model — the response shape of GET /chat/data?view=TYPE (contract v4 §2.4).
   parseWidgetData validates the JSON; adapters bridge it to the existing component inputs. */

import type { TabularPayload, TemporalRow } from "./types";
import { isDataId } from "./data-id";

// ---- Types -------------------------------------------------------------------

export type WidgetField = {
  name: string;
  type: string;
  role: string;
  unit: string | null;
  shown_by_default?: boolean; // absent in real staging data — optional per contract
};

export type TabularConfig = {
  type: "tabular";
  columns: string[];
  sort_column: string | null;
  sort_order: "asc" | "desc" | null;
};

export type TemporalPlotConfig = {
  type: "temporal-plot";
  date_column: string;
  numeric_column: string;
  categorical_column?: string | null;
};

export type GaugeConfig = {
  type: "gauge";
  columns: string[];
};

export type CountHistogramConfig = {
  type: "count-histogram";
  count_column?: string | null;
  date_column?: string | null;
  category_column?: string | null;
};

export type WidgetConfig =
  | TabularConfig
  | TemporalPlotConfig
  | GaugeConfig
  | CountHistogramConfig;

export type WidgetData = {
  data_id: string;
  kind: string;
  title: string;
  row_count: number;
  view: string;
  config: WidgetConfig;
  fields: WidgetField[];
  records: Record<string, unknown>[];
};

// ---- Helpers -----------------------------------------------------------------

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// ---- Config parsers ----------------------------------------------------------

function parseTabularConfig(raw: Record<string, unknown>): TabularConfig | null {
  if (!Array.isArray(raw.columns)) return null;
  if (!(raw.columns as unknown[]).every((c) => typeof c === "string")) return null;
  const sort_column =
    raw.sort_column === null
      ? null
      : typeof raw.sort_column === "string"
      ? raw.sort_column
      : null;
  const sort_order =
    raw.sort_order === "asc" || raw.sort_order === "desc" ? raw.sort_order : null;
  return { type: "tabular", columns: raw.columns as string[], sort_column, sort_order };
}

function parseTemporalPlotConfig(raw: Record<string, unknown>): TemporalPlotConfig | null {
  if (typeof raw.date_column !== "string" || !raw.date_column) return null;
  if (typeof raw.numeric_column !== "string" || !raw.numeric_column) return null;
  const categorical_column =
    typeof raw.categorical_column === "string" ? raw.categorical_column : null;
  return {
    type: "temporal-plot",
    date_column: raw.date_column,
    numeric_column: raw.numeric_column,
    ...(categorical_column ? { categorical_column } : {}),
  };
}

function parseGaugeConfig(raw: Record<string, unknown>): GaugeConfig | null {
  if (!Array.isArray(raw.columns)) return null;
  if (!(raw.columns as unknown[]).every((c) => typeof c === "string")) return null;
  return { type: "gauge", columns: raw.columns as string[] };
}

function parseCountHistogramConfig(
  raw: Record<string, unknown>,
): CountHistogramConfig {
  return {
    type: "count-histogram",
    count_column: typeof raw.count_column === "string" ? raw.count_column : null,
    date_column: typeof raw.date_column === "string" ? raw.date_column : null,
    category_column: typeof raw.category_column === "string" ? raw.category_column : null,
  };
}

function parseConfig(raw: unknown, expectedView: string): WidgetConfig | null {
  if (!isPlainObject(raw)) return null;
  if (raw.type !== expectedView) return null;
  switch (expectedView) {
    case "tabular":          return parseTabularConfig(raw);
    case "temporal-plot":    return parseTemporalPlotConfig(raw);
    case "gauge":            return parseGaugeConfig(raw);
    case "count-histogram":  return parseCountHistogramConfig(raw);
    default:                 return null;
  }
}

// ---- Field parser ------------------------------------------------------------

function parseField(raw: unknown): WidgetField | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.name !== "string" || !raw.name) return null;
  if (typeof raw.type !== "string") return null;
  if (typeof raw.role !== "string") return null;
  const unit = raw.unit === null ? null : typeof raw.unit === "string" ? raw.unit : null;
  const result: WidgetField = { name: raw.name, type: raw.type, role: raw.role, unit };
  if (typeof raw.shown_by_default === "boolean") {
    result.shown_by_default = raw.shown_by_default;
  }
  return result;
}

// ---- Public API -------------------------------------------------------------

/**
 * Parses a /chat/data?view=TYPE response body into a typed WidgetData model.
 * Returns null on any validation failure. Extra top-level keys are silently ignored.
 * Never throws.
 */
export function parseWidgetData(json: unknown, expectedView: string): WidgetData | null {
  if (!isPlainObject(json)) return null;

  const data_id = typeof json.data_id === "string" ? json.data_id : null;
  if (!data_id || !isDataId(data_id)) return null;

  const kind = typeof json.kind === "string" ? json.kind : "";
  const title = typeof json.title === "string" ? json.title : "";

  const row_count = typeof json.row_count === "number" ? json.row_count : 0;

  if (typeof json.view !== "string" || json.view !== expectedView) return null;

  const config = parseConfig(json.config, expectedView);
  if (!config) return null;

  if (!Array.isArray(json.fields)) return null;
  const fields: WidgetField[] = [];
  for (const f of json.fields as unknown[]) {
    const field = parseField(f);
    if (!field) return null;
    fields.push(field);
  }

  if (!Array.isArray(json.records)) return null;
  const records = (json.records as unknown[]).filter(isPlainObject) as Record<
    string,
    unknown
  >[];

  return { data_id, kind, title, row_count, view: json.view, config, fields, records };
}

// ---- Adapters ----------------------------------------------------------------

/**
 * Adapts WidgetData (tabular/count-histogram view) to the TabularPayload used by DataTable.
 * Uses config.columns when present; falls back to field names.
 */
export function widgetDataToTabularPayload(data: WidgetData): TabularPayload {
  const cfg = data.config;
  const columns =
    "columns" in cfg && Array.isArray(cfg.columns)
      ? (cfg.columns as string[])
      : data.fields.map((f) => f.name);
  return {
    data_id: data.data_id,
    title: data.title,
    description: "",
    columns,
    rows: data.records,
    fields: data.fields,
    serverRowCount: data.row_count,
    kind: data.kind,
  };
}

/**
 * Adapts WidgetData (temporal-plot view) to a TabularPayload.
 * Sets temporal_rows so buildTemporalModel can read them.
 */
export function widgetDataToTemporalPayload(data: WidgetData): TabularPayload {
  return {
    data_id: data.data_id,
    title: data.title,
    description: "",
    columns: data.fields.map((f) => f.name),
    rows: data.records,
    temporal_rows: data.records as TemporalRow[],
    fields: data.fields,
  };
}

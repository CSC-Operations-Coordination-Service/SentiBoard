// Chatbot marker types — hand-written until the partner provides an OpenAPI schema that
// reflects the agreed architecture (session-less, message-list, streaming).
// See DECISIONS.md 2026-11-13 for context.

// ---- Marker types (one per supported tag name) --------------------------------

// Contract v4: sort_column / sort_order come from /chat/data config, not the marker text.
export type TabularMarker = {
  kind: "tabular";
  data_id: string;
  title?: string;
};

// Contract v4: date_column / numeric_column / categorical_column come from /chat/data config.
// They are kept as optional so chart components can populate them from config after fetching.
export type TemporalPlotMarker = {
  kind: "temporal-plot";
  data_id: string;
  title?: string;
  event_data_id?: string;
  context_event_data_id?: string;
  // Populated from /chat/data config after fetch, not from the marker text:
  date_column?: string;
  numeric_column?: string;
  categorical_column?: string;
};

// Contract v4: column names come from /chat/data config, not the marker text.
// They are kept as optional so CountChart can populate them from config after fetching.
export type CountHistogramMarker = {
  kind: "count-histogram";
  data_id: string;
  title?: string;
  // Populated from /chat/data config after fetch, not from the marker text:
  count_column?: string;
  date_column?: string;
  category_column?: string;
};

// Contract v4: gauge with data_id fetches its percentage(s) from /chat/data?view=gauge.
export type GaugeDataMarker = {
  kind: "gauge-data";
  data_id: string;
  title?: string;
};

export type KpiDirectMarker = {
  kind: "kpi-direct";
  label: string;
  value: string;
  color?: "green" | "orange" | "red" | "blue" | "gray";
  delta?: string;
};

// kpi-artifact (<kpi data_id="…">) was the v3 data-backed KPI form; it is now an
// invalid-marker in the parser (the partner should use <gauge data_id="…"> instead).
// The type is kept to avoid breaking old test references but is no longer in WidgetMarker.
export type KpiArtifactMarker = {
  kind: "kpi-artifact";
  data_id: string;
  title?: string;
};

export type WidgetMarker =
  | TabularMarker
  | TemporalPlotMarker
  | CountHistogramMarker
  | GaugeDataMarker
  | KpiDirectMarker;

// ---- Segments (the output of parseResponse) ----------------------------------

export type MarkdownSegment = { kind: "markdown"; text: string };
export type WidgetSegment = { kind: "widget"; marker: WidgetMarker };
// Emitted when a candidate carries a known tag name but fails attribute validation.
// The raw tag is never placed in the markdown stream; a placeholder is rendered instead.
export type InvalidMarkerSegment = { kind: "invalid-marker"; tag: string; missing: string[] };
export type Segment = MarkdownSegment | WidgetSegment | InvalidMarkerSegment;

export type TemporalRow = Record<string, unknown>;

/** A validated link action from the chatbot's `actions` array (contract v3 §2.1). */
export type LinkAction = {
  ref: string;
  text: string;
  action: { type: "link"; args: Record<string, string> };
};

// Legacy payload shape used by DataTable and chart components (v3 contract).
// In v4, the raw response is WidgetData (see widget-data.ts); adapters bridge to this shape.
export type TabularPayload = {
  data_id: string;
  title: string;
  description: string;
  columns: string[];
  rows: Record<string, unknown>[];
  temporal_rows?: TemporalRow[];
  aggregation?: Record<string, unknown>;
  /** Per-field metadata from /chat/data (unit, shown_by_default, role). */
  fields?: import("./widget-data").WidgetField[];
  /** row_count from the server — may exceed rows.length when the response is truncated. */
  serverRowCount?: number;
  /** Data-set kind from /chat/data (e.g. "availability", "event_calendar"). */
  kind?: string;
};

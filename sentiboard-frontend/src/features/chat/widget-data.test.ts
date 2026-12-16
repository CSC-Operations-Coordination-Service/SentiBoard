import { describe, expect, it } from "vitest";
import { parseWidgetData, widgetDataToTabularPayload, widgetDataToTemporalPayload } from "./widget-data";

// ---------------------------------------------------------------------------
// Minimal valid response bodies (contract v4 shape)
// ---------------------------------------------------------------------------

const TABULAR_BODY = {
  data_id: "datatakes-ogD3m22n",
  title: "Partial datatakes",
  view: "tabular",
  row_count: 2,
  config: {
    type: "tabular",
    columns: ["datatake_id", "status", "completeness_percentage"],
    sort_column: "completeness_percentage",
    sort_order: "asc",
  },
  fields: [
    { name: "datatake_id", type: "string", role: "identifier", unit: null },
    { name: "status", type: "category", role: "dimension", unit: null },
    { name: "completeness_percentage", type: "number", role: "measure", unit: "percentage" },
  ],
  records: [
    { datatake_id: "S2A-001", status: "Missing", completeness_percentage: 50.0 },
    { datatake_id: "S2A-002", status: "Complete", completeness_percentage: 100.0 },
  ],
  // Extra top-level keys that the contract allows and parseWidgetData should ignore:
  views: ["tabular"],
  allowed_widgets: ["DataTable"],
  scope: { mission: "S2" },
};

const TEMPORAL_BODY = {
  data_id: "trend-S1A-june",
  title: "S1A completeness – June 2026",
  view: "temporal-plot",
  row_count: 30,
  config: {
    type: "temporal-plot",
    date_column: "bucket_start",
    numeric_column: "mean_completeness_percentage",
    categorical_column: "mission",
  },
  fields: [
    { name: "bucket_start", type: "datetime", role: "time", unit: null },
    { name: "mean_completeness_percentage", type: "number", role: "measure", unit: "percentage" },
    { name: "mission", type: "category", role: "dimension", unit: null },
  ],
  records: [
    { bucket_start: "2026-06-01T00:00:00Z", mean_completeness_percentage: 98.5, mission: "S1A" },
  ],
};

// ---------------------------------------------------------------------------
// parseWidgetData
// ---------------------------------------------------------------------------

describe("parseWidgetData — tabular", () => {
  it("parses a valid tabular body into WidgetData", () => {
    const data = parseWidgetData(TABULAR_BODY, "tabular");
    expect(data).not.toBeNull();
    if (!data) return;
    expect(data.data_id).toBe("datatakes-ogD3m22n");
    expect(data.title).toBe("Partial datatakes");
    expect(data.view).toBe("tabular");
    expect(data.row_count).toBe(2);
    expect(data.config.type).toBe("tabular");
    expect(data.fields).toHaveLength(3);
    expect(data.records).toHaveLength(2);
  });

  it("extracts TabularConfig with sort_column and sort_order", () => {
    const data = parseWidgetData(TABULAR_BODY, "tabular");
    if (!data || data.config.type !== "tabular") return;
    expect(data.config.sort_column).toBe("completeness_percentage");
    expect(data.config.sort_order).toBe("asc");
    expect(data.config.columns).toEqual(["datatake_id", "status", "completeness_percentage"]);
  });

  it("accepts null sort_column and null sort_order", () => {
    const body = {
      ...TABULAR_BODY,
      config: { ...TABULAR_BODY.config, sort_column: null, sort_order: null },
    };
    const data = parseWidgetData(body, "tabular");
    expect(data).not.toBeNull();
    if (!data || data.config.type !== "tabular") return;
    expect(data.config.sort_column).toBeNull();
    expect(data.config.sort_order).toBeNull();
  });

  it("ignores extra top-level keys (views, allowed_widgets, scope, …)", () => {
    const data = parseWidgetData(TABULAR_BODY, "tabular");
    expect(data).not.toBeNull();
  });

  it("returns null when view does not match expectedView", () => {
    const data = parseWidgetData(TABULAR_BODY, "temporal-plot");
    expect(data).toBeNull();
  });

  it("returns null when config.type does not match view", () => {
    const body = { ...TABULAR_BODY, config: { ...TABULAR_BODY.config, type: "temporal-plot" } };
    const data = parseWidgetData(body, "tabular");
    expect(data).toBeNull();
  });

  it("returns null when data_id starts with underscore (must start with alphanumeric)", () => {
    const data = parseWidgetData({ ...TABULAR_BODY, data_id: "_abc" }, "tabular");
    expect(data).toBeNull();
  });

  it("uses empty string for missing title", () => {
    const body = Object.fromEntries(
      Object.entries(TABULAR_BODY).filter(([k]) => k !== "title"),
    );
    expect(parseWidgetData(body, "tabular")?.title).toBe("");
  });

  it("returns null when records array is missing", () => {
    const body = Object.fromEntries(
      Object.entries(TABULAR_BODY).filter(([k]) => k !== "records"),
    );
    expect(parseWidgetData(body, "tabular")).toBeNull();
  });

  it("returns null for non-object input", () => {
    for (const v of [null, undefined, "string", 42, []]) {
      expect(parseWidgetData(v, "tabular")).toBeNull();
    }
  });
});

describe("parseWidgetData — temporal-plot", () => {
  it("parses a valid temporal-plot body", () => {
    const data = parseWidgetData(TEMPORAL_BODY, "temporal-plot");
    expect(data).not.toBeNull();
    if (!data || data.config.type !== "temporal-plot") return;
    expect(data.config.date_column).toBe("bucket_start");
    expect(data.config.numeric_column).toBe("mean_completeness_percentage");
    expect(data.config.categorical_column).toBe("mission");
  });

  it("accepts temporal-plot config without categorical_column", () => {
    const body = {
      ...TEMPORAL_BODY,
      config: { type: "temporal-plot", date_column: "dt", numeric_column: "val" },
    };
    const data = parseWidgetData(body, "temporal-plot");
    expect(data).not.toBeNull();
    if (!data || data.config.type !== "temporal-plot") return;
    expect(data.config.categorical_column).toBeUndefined();
  });

  it("returns null when date_column is missing from temporal-plot config", () => {
    const body = {
      ...TEMPORAL_BODY,
      config: { type: "temporal-plot", numeric_column: "val" },
    };
    const data = parseWidgetData(body, "temporal-plot");
    expect(data).toBeNull();
  });
});

describe("parseWidgetData — count-histogram", () => {
  it("parses a valid count-histogram body with nullable columns", () => {
    const body = {
      data_id: "counts-abc",
      title: "Datatake counts",
      view: "count-histogram",
      row_count: 5,
      config: {
        type: "count-histogram",
        count_column: "record_count",
        date_column: null,
        category_column: "mission",
      },
      fields: [
        { name: "mission", type: "category", role: "dimension", unit: null },
        { name: "record_count", type: "number", role: "measure", unit: null },
      ],
      records: [{ mission: "S1A", record_count: 10 }],
    };
    const data = parseWidgetData(body, "count-histogram");
    expect(data).not.toBeNull();
    if (!data || data.config.type !== "count-histogram") return;
    expect(data.config.count_column).toBe("record_count");
    expect(data.config.date_column).toBeNull();
    expect(data.config.category_column).toBe("mission");
  });
});

// ---------------------------------------------------------------------------
// widgetDataToTabularPayload adapter
// ---------------------------------------------------------------------------

describe("widgetDataToTabularPayload", () => {
  it("maps data_id, title, columns from config, and rows from records", () => {
    const data = parseWidgetData(TABULAR_BODY, "tabular")!;
    const payload = widgetDataToTabularPayload(data);
    expect(payload.data_id).toBe("datatakes-ogD3m22n");
    expect(payload.title).toBe("Partial datatakes");
    expect(payload.columns).toEqual(["datatake_id", "status", "completeness_percentage"]);
    expect(payload.rows).toHaveLength(2);
    expect(payload.rows[0].status).toBe("Missing");
  });

  it("falls back to field names when config has no columns property (e.g. count-histogram)", () => {
    // CountHistogramConfig has no `columns` property → adapter uses field names.
    const data = parseWidgetData(TABULAR_BODY, "tabular")!;
    const dataWithCountConfig = {
      ...data,
      config: { type: "count-histogram" as const, count_column: "completeness_percentage", date_column: null, category_column: null },
    };
    const payload = widgetDataToTabularPayload(dataWithCountConfig);
    expect(payload.columns).toEqual(["datatake_id", "status", "completeness_percentage"]);
  });
});

// ---------------------------------------------------------------------------
// widgetDataToTemporalPayload adapter
// ---------------------------------------------------------------------------

describe("widgetDataToTemporalPayload", () => {
  it("sets temporal_rows from records so buildTemporalModel can read them", () => {
    const data = parseWidgetData(TEMPORAL_BODY, "temporal-plot")!;
    const payload = widgetDataToTemporalPayload(data);
    expect(payload.data_id).toBe("trend-S1A-june");
    expect(payload.temporal_rows).toBeDefined();
    expect(payload.temporal_rows).toHaveLength(1);
    expect(payload.temporal_rows![0].bucket_start).toBe("2026-06-01T00:00:00Z");
  });
});

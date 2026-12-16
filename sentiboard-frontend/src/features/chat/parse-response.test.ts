import { describe, expect, it } from "vitest";
import { parseResponse, TEXT_ATTR_MAX_LEN } from "./parse-response";
import type { Segment, WidgetSegment, InvalidMarkerSegment } from "./types";
import {
  RES_KPI_DIRECT,
  RES_KPI_ARTIFACT,
  RES_TABULAR,
  RES_TEMPORAL_PLOT,
  RES_COUNT_HISTOGRAM,
  RES_GAUGE_DATA,
  RES_MIXED,
  RES_PROSE_AROUND,
  RES_MALFORMED_UNKNOWN_TAG,
  RES_MALFORMED_DUPLICATE_ATTR,
  RES_MALFORMED_MISSING_REQUIRED,
  RES_MALFORMED_BAD_DATA_ID_DIGIT_START,
  RES_MALFORMED_BAD_DATA_ID_INVALID_CHAR,
  RES_MALFORMED_BAD_COLUMN_DIGIT,
  RES_MALFORMED_BAD_COLUMN_LONG,
  RES_MALFORMED_BAD_SORT_ORDER,
  RES_MALFORMED_BAD_KPI_COLOR,
  RES_MALFORMED_DOUBLE_QUOTE_IN_VALUE,
  RES_MALFORMED_HISTOGRAM_NO_GROUP,
  RES_MALFORMED_KPI_MIXED_FORMS,
  RES_MALFORMED_UNKNOWN_ATTR,
  RES_MALFORMED_EMPTY_REQUIRED,
  RES_EMPTY,
  RES_ONLY_WHITESPACE,
  RES_ONLY_MARKER,
  RES_ONLY_MARKERS,
  RES_UNCLOSED_TAG,
  RES_HUGE_STRING,
  RES_LIVE_TEMPORAL_PLOT_MISSING_COLS,
} from "./__fixtures__/responses";

function widget(segs: Segment[], idx = 0): WidgetSegment {
  const ws = segs.filter((s): s is WidgetSegment => s.kind === "widget");
  return ws[idx];
}

function markdowns(segs: Segment[]): string[] {
  return segs.filter((s) => s.kind === "markdown").map((s) => s.text);
}

// Asserts that a known-tag rejection produces an invalid-marker segment (not a widget,
// not raw tag text in markdown).
function expectInvalidMarker(raw: string, expectedTag?: string): InvalidMarkerSegment {
  const segs = parseResponse(raw);
  const inv = segs.find((s): s is InvalidMarkerSegment => s.kind === "invalid-marker");
  expect(inv, "expected an invalid-marker segment").toBeDefined();
  if (expectedTag !== undefined) expect(inv!.tag).toBe(expectedTag);
  expect(segs.some((s) => s.kind === "widget")).toBe(false);
  // No raw tag text must appear in the markdown stream
  const mdText = markdowns(segs).join("");
  if (expectedTag) expect(mdText).not.toContain(`<${expectedTag}`);
  return inv!;
}

// ---------------------------------------------------------------------------
// Each marker type parses
// ---------------------------------------------------------------------------

describe("parseResponse — tabular marker", () => {
  it("produces a widget segment with data_id and title (v4: no sort attrs)", () => {
    const segs = parseResponse(RES_TABULAR);
    const w = widget(segs);
    expect(w.marker.kind).toBe("tabular");
    if (w.marker.kind !== "tabular") return;
    expect(w.marker.data_id).toBe("datatakes-ogD3m22n");
    expect(w.marker.title).toBe("Partial datatakes");
  });

  it("parses tabular with only data_id", () => {
    const segs = parseResponse(`<tabular data_id="datatakes-xyz" />`);
    const w = widget(segs);
    expect(w.marker.kind).toBe("tabular");
    if (w.marker.kind !== "tabular") return;
    expect(w.marker.title).toBeUndefined();
  });

  it("accepts v4 data_id without artifact_ prefix", () => {
    const segs = parseResponse(`<tabular data_id="datatakes-ogD3m22n" />`);
    expect(widget(segs).marker.kind).toBe("tabular");
  });

  it("rejects sort_column as unknown attribute (v4: sort comes from /chat/data)", () => {
    expectInvalidMarker(`<tabular data_id="abc123" sort_column="col" />`, "tabular");
  });
});

describe("parseResponse — temporal-plot marker", () => {
  it("produces a widget segment with data_id, title, and event ids (v4: no column attrs)", () => {
    const segs = parseResponse(RES_TEMPORAL_PLOT);
    const w = widget(segs);
    expect(w.marker.kind).toBe("temporal-plot");
    if (w.marker.kind !== "temporal-plot") return;
    expect(w.marker.data_id).toBe("completeness-trend-ABC");
    expect(w.marker.title).toBe("Completeness trend");
    expect(w.marker.event_data_id).toBe("events-DEF456");
    expect(w.marker.context_event_data_id).toBe("ctx-events-GHI789");
    // Column names come from /chat/data config, not the marker text:
    expect(w.marker.date_column).toBeUndefined();
    expect(w.marker.numeric_column).toBeUndefined();
  });

  it("parses temporal-plot with only data_id (v4 minimal form)", () => {
    const raw = `<temporal-plot data_id="trend-A" />`;
    const segs = parseResponse(raw);
    const w = widget(segs);
    expect(w.marker.kind).toBe("temporal-plot");
    if (w.marker.kind !== "temporal-plot") return;
    expect(w.marker.categorical_column).toBeUndefined();
    expect(w.marker.event_data_id).toBeUndefined();
  });

  it("rejects date_column as unknown attribute (v4: columns come from /chat/data)", () => {
    expectInvalidMarker(`<temporal-plot data_id="trend-A" date_column="dt" />`, "temporal-plot");
  });

  it("validates event_data_id against DATA_ID_RE", () => {
    expectInvalidMarker(
      `<temporal-plot data_id="trend-A" event_data_id="bad id" />`,
      "temporal-plot",
    );
  });
});

describe("parseResponse — count-histogram marker", () => {
  it("produces a widget segment with data_id and title (v4: no column attrs)", () => {
    const segs = parseResponse(RES_COUNT_HISTOGRAM);
    const w = widget(segs);
    expect(w.marker.kind).toBe("count-histogram");
    if (w.marker.kind !== "count-histogram") return;
    expect(w.marker.data_id).toBe("datatake-counts-ABC");
    expect(w.marker.title).toBe("Datatake counts");
    // Column names come from /chat/data config, not the marker text:
    expect(w.marker.count_column).toBeUndefined();
    expect(w.marker.date_column).toBeUndefined();
    expect(w.marker.category_column).toBeUndefined();
  });

  it("parses count-histogram with only data_id (v4 minimal form)", () => {
    const raw = `<count-histogram data_id="counts-A" />`;
    const segs = parseResponse(raw);
    expect(widget(segs).marker.kind).toBe("count-histogram");
  });

  it("rejects count_column as unknown attribute (v4: columns come from /chat/data)", () => {
    expectInvalidMarker(`<count-histogram data_id="counts-A" count_column="n" />`, "count-histogram");
  });
});

describe("parseResponse — KPI markers", () => {
  it("parses direct KPI with all fields", () => {
    const segs = parseResponse(RES_KPI_DIRECT);
    const w = widget(segs);
    expect(w.marker.kind).toBe("kpi-direct");
    if (w.marker.kind !== "kpi-direct") return;
    expect(w.marker.label).toBe("Completeness");
    expect(w.marker.value).toBe("98.5%");
    expect(w.marker.color).toBe("green");
    expect(w.marker.delta).toBe("up 1.2 points");
  });

  it("kpi with data_id is now invalid-marker (deprecated kpi-artifact — use gauge instead)", () => {
    // Contract v4: <kpi data_id="…"> → invalid-marker; partner should use <gauge data_id="…">.
    const segs = parseResponse(RES_KPI_ARTIFACT);
    const inv = segs.find((s): s is InvalidMarkerSegment => s.kind === "invalid-marker");
    expect(inv, "must emit an invalid-marker segment").toBeDefined();
    expect(inv!.tag).toBe("kpi");
    expect(segs.some((s) => s.kind === "widget")).toBe(false);
  });

  it("distinguishes direct kpi from deprecated data-backed form", () => {
    const direct = parseResponse(`<kpi label="L" value="V" />`);
    expect(widget(direct).marker.kind).toBe("kpi-direct");
    // data_id form is now invalid-marker (use <gauge data_id="…"> instead):
    const deprecated = parseResponse(`<kpi data_id="datatake-X" />`);
    expect(deprecated.some((s) => s.kind === "invalid-marker")).toBe(true);
    expect(deprecated.some((s) => s.kind === "widget")).toBe(false);
  });

  it("parses all five valid direct KPI colors", () => {
    for (const color of ["green", "orange", "red", "blue", "gray"] as const) {
      const segs = parseResponse(`<kpi label="L" value="V" color="${color}" />`);
      const m = widget(segs).marker;
      expect(m.kind).toBe("kpi-direct");
      if (m.kind === "kpi-direct") expect(m.color).toBe(color);
    }
  });

  it("parses direct KPI without optional fields", () => {
    const segs = parseResponse(`<kpi label="L" value="V" />`);
    const m = widget(segs).marker;
    expect(m.kind).toBe("kpi-direct");
    if (m.kind === "kpi-direct") {
      expect(m.color).toBeUndefined();
      expect(m.delta).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------------------
// Gauge marker
// ---------------------------------------------------------------------------

describe("parseResponse — gauge marker", () => {
  it("parses real gauge from contract v4: value rounded to one decimal, label and color kept", () => {
    const raw = `<gauge label="S2 publication completeness (1-7 Dec 2026)" value="59.736" color="orange" />`;
    const segs = parseResponse(raw);
    const w = widget(segs);
    expect(w.marker.kind).toBe("kpi-direct");
    if (w.marker.kind !== "kpi-direct") return;
    expect(w.marker.value).toBe("59.7%");
    expect(w.marker.label).toBe("S2 publication completeness (1-7 Dec 2026)");
    expect(w.marker.color).toBe("orange");
  });

  it("accepts all five valid gauge colors", () => {
    for (const color of ["green", "orange", "red", "blue", "gray"] as const) {
      const segs = parseResponse(`<gauge label="L" value="50" color="${color}" />`);
      const w = widget(segs);
      expect(w.marker.kind).toBe("kpi-direct");
      if (w.marker.kind === "kpi-direct") expect(w.marker.color).toBe(color);
    }
  });

  it("parses gauge with no optional fields — value rounded, no color or delta", () => {
    const segs = parseResponse(`<gauge label="L" value="99.999" />`);
    const w = widget(segs);
    expect(w.marker.kind).toBe("kpi-direct");
    if (w.marker.kind === "kpi-direct") {
      expect(w.marker.value).toBe("100.0%");
      expect(w.marker.color).toBeUndefined();
      expect(w.marker.delta).toBeUndefined();
    }
  });

  it("rejects gauge with value > 100 — emits invalid-marker", () => {
    expectInvalidMarker(`<gauge label="L" value="150" />`, "gauge");
  });

  it("rejects gauge with non-numeric value 'abc' — emits invalid-marker", () => {
    expectInvalidMarker(`<gauge label="L" value="abc" />`, "gauge");
  });

  it("rejects gauge with partially-numeric value '59.7abc' — emits invalid-marker", () => {
    expectInvalidMarker(`<gauge label="L" value="59.7abc" />`, "gauge");
  });

  it("rejects gauge with unknown color 'purple' — emits invalid-marker", () => {
    expectInvalidMarker(`<gauge label="L" value="50" color="purple" />`, "gauge");
  });

  it("rejects gauge with an extra attribute — emits invalid-marker", () => {
    expectInvalidMarker(`<gauge label="L" value="50" extra="x" />`, "gauge");
  });

  it("accepts gauge with valid data_id — produces gauge-data widget (contract v4)", () => {
    const segs = parseResponse(RES_GAUGE_DATA);
    const w = widget(segs);
    expect(w.marker.kind).toBe("gauge-data");
    if (w.marker.kind !== "gauge-data") return;
    expect(w.marker.data_id).toBe("gauge-s2-completeness");
    expect(w.marker.title).toBe("S2 completeness");
  });

  it("accepts gauge with data_id and no title", () => {
    const segs = parseResponse(`<gauge data_id="gauge-abc" />`);
    const w = widget(segs);
    expect(w.marker.kind).toBe("gauge-data");
    if (w.marker.kind === "gauge-data") expect(w.marker.title).toBeUndefined();
  });

  it("rejects gauge with data_id and an unknown extra attribute", () => {
    expectInvalidMarker(`<gauge data_id="gauge-abc" label="L" />`, "gauge");
  });
});

// ---------------------------------------------------------------------------
// Segment order and merging
// ---------------------------------------------------------------------------

describe("parseResponse — segment order", () => {
  it("preserves source order across marker types", () => {
    const segs = parseResponse(RES_MIXED);
    const kinds = segs.map((s) => s.kind);
    // markdown, widget(kpi-direct), markdown, widget(temporal-plot), markdown, widget(tabular)
    expect(kinds).toEqual([
      "markdown", "widget", "markdown", "widget", "markdown", "widget",
    ]);
    expect(segs[1].kind === "widget" && segs[1].marker.kind).toBe("kpi-direct");
    expect(segs[3].kind === "widget" && segs[3].marker.kind).toBe("temporal-plot");
    expect(segs[5].kind === "widget" && segs[5].marker.kind).toBe("tabular");
  });

  it("produces prose before and after a widget", () => {
    const segs = parseResponse(RES_PROSE_AROUND);
    expect(segs[0].kind).toBe("markdown");
    expect(segs[1].kind).toBe("widget");
    expect(segs[2].kind).toBe("markdown");
    if (segs[2].kind === "markdown") {
      expect(segs[2].text).toContain("review the events carefully");
    }
  });

  it("merges adjacent markdown pieces into one segment", () => {
    // Two prose paragraphs with a malformed (non-widget) marker between them
    const raw = `First para\n<unknown_tag />\nSecond para`;
    const segs = parseResponse(raw);
    // All text should end up in one markdown segment (the bad tag is not a candidate)
    expect(segs).toHaveLength(1);
    expect(segs[0].kind).toBe("markdown");
  });

  it("emits an invalid-marker for a rejected kpi; prose before and after stays in markdown", () => {
    // empty label = invalid known tag → invalid-marker segment, prose preserved in markdown
    const raw = `Before text <kpi label="" value="V" /> after text`;
    const segs = parseResponse(raw);
    const mds = markdowns(segs);
    expect(mds.join("")).toContain("Before text");
    expect(mds.join("")).toContain("after text");
    const inv = segs.find((s): s is InvalidMarkerSegment => s.kind === "invalid-marker");
    expect(inv).toBeDefined();
    expect(inv?.tag).toBe("kpi");
    // No raw tag text in the markdown stream
    expect(mds.join("")).not.toContain("<kpi");
  });

  it("drops whitespace-only markdown segments", () => {
    const raw = `<kpi label="A" value="1" /><tabular data_id="datatake-abc" />`;
    const segs = parseResponse(raw);
    expect(segs.every((s) => s.kind === "widget")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Rejection rules
// ---------------------------------------------------------------------------

describe("parseResponse — rejection rules", () => {
  // Unknown tag names stay as literal text in the markdown stream (guide "fails visibly").
  function expectAllMarkdown(raw: string): void {
    const segs = parseResponse(raw);
    expect(segs.every((s) => s.kind === "markdown")).toBe(true);
  }

  it("rejects unknown tag name — stays as literal markdown text", () => {
    expectAllMarkdown(RES_MALFORMED_UNKNOWN_TAG);
  });

  // Known tag names that fail validation emit an invalid-marker segment (never raw XML).

  it("rejects duplicate attribute — emits invalid-marker for kpi", () => {
    expectInvalidMarker(RES_MALFORMED_DUPLICATE_ATTR, "kpi");
  });

  it("rejects missing required attribute — emits invalid-marker for tabular", () => {
    expectInvalidMarker(RES_MALFORMED_MISSING_REQUIRED, "tabular");
  });

  it("rejects data_id starting with underscore (must start with [A-Za-z0-9]) — emits invalid-marker for tabular", () => {
    expectInvalidMarker(RES_MALFORMED_BAD_DATA_ID_DIGIT_START, "tabular");
  });

  it("rejects data_id with an invalid character (space) — emits invalid-marker for tabular", () => {
    expectInvalidMarker(RES_MALFORMED_BAD_DATA_ID_INVALID_CHAR, "tabular");
  });

  it("rejects sort_column (now unknown attr in v4) — emits invalid-marker for tabular", () => {
    expectInvalidMarker(RES_MALFORMED_BAD_COLUMN_DIGIT, "tabular");
  });

  it("rejects sort_column (unknown attr, v4) with long value — emits invalid-marker for tabular", () => {
    expectInvalidMarker(RES_MALFORMED_BAD_COLUMN_LONG, "tabular");
  });

  it("rejects sort_order (unknown attr, v4) — emits invalid-marker for tabular", () => {
    expectInvalidMarker(RES_MALFORMED_BAD_SORT_ORDER, "tabular");
  });

  it("rejects KPI color not in the allowed set — emits invalid-marker for kpi", () => {
    expectInvalidMarker(RES_MALFORMED_BAD_KPI_COLOR, "kpi");
  });

  it("rejects apparent double quote inside a value — emits invalid-marker for kpi", () => {
    expectInvalidMarker(RES_MALFORMED_DOUBLE_QUOTE_IN_VALUE, "kpi");
  });

  it("rejects count-histogram with unknown attribute (count_column, v4) — emits invalid-marker", () => {
    // In v4, count_column is an unknown attribute (comes from /chat/data config).
    expectInvalidMarker(RES_MALFORMED_HISTOGRAM_NO_GROUP, "count-histogram");
  });

  it("rejects KPI with both data_id and label (mixed forms) — emits invalid-marker for kpi", () => {
    expectInvalidMarker(RES_MALFORMED_KPI_MIXED_FORMS, "kpi");
  });

  it("rejects unknown attribute on a known tag — emits invalid-marker for tabular", () => {
    expectInvalidMarker(RES_MALFORMED_UNKNOWN_ATTR, "tabular");
  });

  it("rejects empty required attribute — emits invalid-marker for tabular", () => {
    expectInvalidMarker(RES_MALFORMED_EMPTY_REQUIRED, "tabular");
  });

  it("rejects data_id of a single character — emits invalid-marker", () => {
    // DATA_ID_RE requires at least 2 chars (start char + 1-99 more)
    expectInvalidMarker(`<tabular data_id="a" />`, "tabular");
  });

  it("rejects data_id exceeding 100 chars — emits invalid-marker", () => {
    expectInvalidMarker(`<tabular data_id="${"a".repeat(101)}" />`, "tabular");
  });

  it("rejects sort_order ascending (verbose form) — unknown attr, emits invalid-marker", () => {
    expectInvalidMarker(
      `<tabular data_id="datatake-A" sort_column="col" sort_order="ascending" />`,
      "tabular",
    );
  });

  it("rejects temporal-plot with numeric_column attr (now unknown in v4) — emits invalid-marker", () => {
    // In v4, numeric_column is unknown in the marker; comes from /chat/data config.
    expectInvalidMarker(
      `<temporal-plot data_id="trend-A" numeric_column="val" />`,
      "temporal-plot",
    );
  });

  it("rejects temporal-plot with date_column attr (now unknown in v4) — emits invalid-marker", () => {
    // In v4, date_column is unknown in the marker; comes from /chat/data config.
    expectInvalidMarker(
      `<temporal-plot data_id="trend-A" date_column="dt" />`,
      "temporal-plot",
    );
  });

  it("rejects kpi with data_id and direct-only attr (color) — emits invalid-marker for kpi", () => {
    expectInvalidMarker(`<kpi data_id="datatake-A" color="green" />`, "kpi");
  });

  it("rejects kpi-direct with extra artifact-only attr (title) — emits invalid-marker for kpi", () => {
    expectInvalidMarker(`<kpi label="L" value="V" title="T" />`, "kpi");
  });

  it("rejects text attr exceeding TEXT_ATTR_MAX_LEN — emits invalid-marker for tabular", () => {
    const longTitle = "a".repeat(TEXT_ATTR_MAX_LEN + 1);
    expectInvalidMarker(`<tabular data_id="datatake-A" title="${longTitle}" />`, "tabular");
  });

  it("accepts text attr at exactly TEXT_ATTR_MAX_LEN", () => {
    const maxTitle = "a".repeat(TEXT_ATTR_MAX_LEN);
    const segs = parseResponse(
      `<tabular data_id="datatake-A" title="${maxTitle}" />`,
    );
    expect(segs.some((s) => s.kind === "widget")).toBe(true);
  });

  // event-calendar is not a marker in contract v3 §2.2 — the tag passes through as plain text.
  it("deprecated event-calendar tag: not a widget, not an invalid-marker, present as literal text", () => {
    const raw = `Some answer. <event-calendar data_id="artifact_A" /> See the Events page.`;
    const segs = parseResponse(raw);
    expect(segs.some((s) => s.kind === "widget")).toBe(false);
    expect(segs.some((s) => s.kind === "invalid-marker")).toBe(false);
    const mdText = segs
      .filter((s) => s.kind === "markdown")
      .map((s) => s.text)
      .join("");
    expect(mdText).toContain("<event-calendar");
  });

  // Live sample captured from staging chatbot on 2026-11-17.
  // Under contract v3 this was invalid (missing date_column, numeric_column).
  // Under contract v4 these columns come from /chat/data config — the marker is now valid.
  it("live sample: temporal-plot with no column attrs → valid widget in v4", () => {
    const segs = parseResponse(RES_LIVE_TEMPORAL_PLOT_MISSING_COLS);
    expect(segs.some((s) => s.kind === "widget")).toBe(true);
    expect(segs.some((s) => s.kind === "invalid-marker")).toBe(false);
    const mdText = markdowns(segs).join("");
    expect(mdText).not.toContain("<temporal-plot");
    const w = widget(segs);
    expect(w.marker.kind).toBe("temporal-plot");
    if (w.marker.kind === "temporal-plot") {
      expect(w.marker.data_id).toBe("artifact-5c7f03953f514cabb0d316327ef2d3c3");
    }
  });
});

// ---------------------------------------------------------------------------
// No-throw guarantee
// ---------------------------------------------------------------------------

describe("parseResponse — never throws", () => {
  it("handles empty string", () => {
    expect(() => parseResponse(RES_EMPTY)).not.toThrow();
    expect(parseResponse(RES_EMPTY)).toEqual([]);
  });

  it("handles whitespace-only input", () => {
    expect(() => parseResponse(RES_ONLY_WHITESPACE)).not.toThrow();
    expect(parseResponse(RES_ONLY_WHITESPACE)).toHaveLength(0);
  });

  it("handles input that is only a valid marker", () => {
    expect(() => parseResponse(RES_ONLY_MARKER)).not.toThrow();
    expect(parseResponse(RES_ONLY_MARKER)).toHaveLength(1);
  });

  it("handles input that is only markers with no prose", () => {
    expect(() => parseResponse(RES_ONLY_MARKERS)).not.toThrow();
    const segs = parseResponse(RES_ONLY_MARKERS);
    expect(segs.every((s) => s.kind === "widget")).toBe(true);
  });

  it("handles unclosed tag", () => {
    expect(() => parseResponse(RES_UNCLOSED_TAG)).not.toThrow();
    const segs = parseResponse(RES_UNCLOSED_TAG);
    expect(segs.every((s) => s.kind === "markdown")).toBe(true);
  });

  it("handles a very large string", () => {
    expect(() => parseResponse(RES_HUGE_STRING)).not.toThrow();
    const segs = parseResponse(RES_HUGE_STRING);
    expect(segs.some((s) => s.kind === "widget")).toBe(true);
  });

  it("handles a string with only prose (no markers)", () => {
    const raw = "This is a long answer with no widgets at all.\nJust text.\n\n## A heading\n\nMore text.";
    expect(() => parseResponse(raw)).not.toThrow();
    expect(parseResponse(raw)).toHaveLength(1);
  });
});

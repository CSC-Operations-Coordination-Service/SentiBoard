// Raw assistant response strings derived from docs/design/chatbot-integration-guide.md §3.

// ---- One marker per type -------------------------------------------------------

export const RES_KPI_DIRECT =
  `Completeness was high last week.\n` +
  `<kpi label="Completeness" value="98.5%" color="green" delta="up 1.2 points" />`;

export const RES_KPI_ARTIFACT =
  `Availability summary from the latest run.\n` +
  `<kpi data_id="artifact_ABC123" title="Availability overview" />`;

export const RES_TABULAR =
  `Here are the partial datatakes.\n` +
  `<tabular data_id="datatakes-ogD3m22n" title="Partial datatakes" />`;

export const RES_TEMPORAL_PLOT =
  `Completeness trend for the selected period.\n` +
  `<temporal-plot data_id="completeness-trend-ABC" title="Completeness trend" event_data_id="events-DEF456" context_event_data_id="ctx-events-GHI789" />`;

export const RES_COUNT_HISTOGRAM =
  `Datatake counts by mission and date.\n` +
  `<count-histogram data_id="datatake-counts-ABC" title="Datatake counts" />`;

export const RES_GAUGE_DATA =
  `S2 publication completeness.\n` +
  `<gauge data_id="gauge-s2-completeness" title="S2 completeness" />`;

// ---- Mix of several markers in source order ------------------------------------

export const RES_MIXED =
  `Overall completeness was high.\n` +
  `<kpi label="Completeness" value="98.5%" color="green" />\n` +
  `See the trend below.\n` +
  `<temporal-plot data_id="completeness-trend-ABC" />\n` +
  `Full datatake list:\n` +
  `<tabular data_id="datatakes-XYZ456" />`;

// ---- Prose before and after a marker -------------------------------------------

export const RES_PROSE_AROUND =
  `The following table shows the anomaly events for the selected period:\n` +
  `<tabular data_id="artifact_123abc" />\n` +
  `Please review the events carefully and report any discrepancies.`;

// ---- Malformed and rejection cases ---------------------------------------------

// Unknown tag name — stays as markdown
export const RES_MALFORMED_UNKNOWN_TAG =
  `Check this out: <unknown data_id="artifact_ABC" /> and more text.`;

// Duplicate attribute — stays as markdown
export const RES_MALFORMED_DUPLICATE_ATTR =
  `<kpi label="A" label="B" value="99%" />`;

// Missing required attribute (data_id absent for tabular)
export const RES_MALFORMED_MISSING_REQUIRED =
  `<tabular title="No data_id here" />`;

// data_id starting with underscore (not allowed: first char must be [A-Za-z0-9])
export const RES_MALFORMED_BAD_DATA_ID_DIGIT_START =
  `<tabular data_id="_abc" />`;

// data_id with an invalid character (space)
export const RES_MALFORMED_BAD_DATA_ID_INVALID_CHAR =
  `<tabular data_id="bad id" />`;

// sort_column is not a recognized attribute in contract v4 → unknown attr → invalid-marker
export const RES_MALFORMED_BAD_COLUMN_DIGIT =
  `<tabular data_id="artifact-abc" sort_column="1bad_col" />`;

// sort_column is not a recognized attribute in contract v4 → unknown attr → invalid-marker
export const RES_MALFORMED_BAD_COLUMN_LONG =
  `<tabular data_id="artifact-abc" sort_column="${"a".repeat(65)}" />`;

// sort_order and sort_column are not recognized in contract v4 → unknown attrs → invalid-marker
export const RES_MALFORMED_BAD_SORT_ORDER =
  `<tabular data_id="artifact-ABC" sort_column="col" sort_order="DESC" />`;

// KPI direct with unknown color
export const RES_MALFORMED_BAD_KPI_COLOR =
  `<kpi label="X" value="1" color="yellow" />`;

// KPI direct — the model outputs a double quote inside a quoted value.
// The regex matches label="He said " (stops at the inner quote), leaving
// trailing malformed content; parseAttributes returns null.
export const RES_MALFORMED_DOUBLE_QUOTE_IN_VALUE =
  `<kpi label="He said "hi"" value="1" />`;

// count-histogram with unknown attribute (count_column no longer in marker) → invalid-marker
export const RES_MALFORMED_HISTOGRAM_NO_GROUP =
  `<count-histogram data_id="datatake-ABC" count_column="count" />`;

// KPI with both data_id (artifact form) and label (direct form) — mixed forms
export const RES_MALFORMED_KPI_MIXED_FORMS =
  `<kpi data_id="datatake-ABC" label="X" value="1" />`;

// Unknown attribute on tabular
export const RES_MALFORMED_UNKNOWN_ATTR =
  `<tabular data_id="datatake-ABC" unknown_attr="x" />`;

// Empty required attribute (data_id present but empty string)
export const RES_MALFORMED_EMPTY_REQUIRED =
  `<tabular data_id="" />`; // still invalid: data_id="" fails isDataId (empty string)

// ---- Live sample captured from staging chatbot ---------------------------------

// Captured from the live staging chatbot on 2026-11-17; all other fixtures are hand-written.
// Under contract v3, date_column and numeric_column were required → invalid-marker.
// Under contract v4, columns come from /chat/data config, so this is now a VALID marker.
export const RES_LIVE_TEMPORAL_PLOT_MISSING_COLS =
  `Here is the Sentinel-1A daily completeness trend for June 2026.\n` +
  `<temporal-plot data_id="artifact-5c7f03953f514cabb0d316327ef2d3c3" title="Sentinel-1A daily completeness – June 2026" />`;

// ---- Edge cases for no-throw guarantee -----------------------------------------

export const RES_EMPTY = ``;

export const RES_ONLY_WHITESPACE = `   \n\n   `;

export const RES_ONLY_MARKER =
  `<kpi label="X" value="1" />`;

export const RES_ONLY_MARKERS =
  `<kpi label="X" value="1" /><tabular data_id="datatakes-xyz" />`;

// A tag that starts but never closes
export const RES_UNCLOSED_TAG =
  `Some text <kpi label="Completeness" value="98.5%" not properly closed`;

// A very large string with one valid marker in the middle
export const RES_HUGE_STRING =
  `${"x".repeat(5000)}<kpi label="A" value="1" />${"y".repeat(5000)}`;

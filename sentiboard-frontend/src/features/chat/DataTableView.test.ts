import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TabularMarker, TabularPayload } from "./types";
import type { WidgetField } from "./widget-data";
import {
  DataTableView,
  type TableState,
  clearDataCache,
  fetchOnce,
} from "./DataTable";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const getChatDataMock = vi.fn();
vi.mock("./actions", () => ({
  getChatData: (...args: unknown[]) => getChatDataMock(...args),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parse(html: string): Document {
  return new JSDOM(html).window.document;
}

const sampleMarker: TabularMarker = {
  kind: "tabular",
  data_id: "datatakes-abc123",
};

// Minimal payload with no field metadata — exercises the graceful fallback path.
const minimalPayload: TabularPayload = {
  data_id: "datatakes-abc123",
  title: "Payload title",
  description: "desc",
  columns: ["datatake_ref", "status"],
  rows: [
    { datatake_ref: "S3A-001", status: "Missing" },
    { datatake_ref: "S3A-002", status: "Complete" },
  ],
};

function field(name: string, unit: string | null = null, shown_by_default?: boolean): WidgetField {
  return { name, type: "category", role: "dimension", unit, shown_by_default };
}

function render(
  state: TableState,
  marker = sampleMarker,
  props?: Partial<{ onRetry: () => void; onSort: (c: string) => void; showAllCols: boolean; onToggleCols: () => void }>,
): string {
  return renderToStaticMarkup(
    createElement(DataTableView, { state, marker, ...props }),
  );
}

// ---------------------------------------------------------------------------
// State rendering
// ---------------------------------------------------------------------------

describe("DataTableView — state rendering", () => {
  it("renders loading message", () => {
    expect(render({ status: "loading" })).toContain("Loading table");
  });

  it("renders not_found message", () => {
    const html = render({ status: "not_found" });
    expect(html).toContain("no longer available");
    expect(html).toContain("ask again");
  });

  it("renders unavailable message with Try again button when onRetry is provided", () => {
    const html = render({ status: "unavailable" }, sampleMarker, { onRetry: () => {} });
    expect(html).toContain("Could not load the data");
    expect(html).toContain("Try again");
  });

  it("renders unavailable message without Try again button when onRetry is absent", () => {
    const html = render({ status: "unavailable" });
    expect(html).toContain("Could not load the data");
    expect(html).not.toContain("Try again");
  });

  it("renders invalid message", () => {
    expect(render({ status: "invalid" })).toContain("could not be displayed");
  });

  it("renders 'No rows.' when payload has empty rows", () => {
    const state: TableState = {
      status: "done",
      payload: { ...minimalPayload, rows: [] },
      sort: null,
    };
    expect(render(state)).toContain("No rows.");
  });
});

// ---------------------------------------------------------------------------
// Title precedence
// ---------------------------------------------------------------------------

describe("DataTableView — title", () => {
  it("uses marker title over payload title", () => {
    const state: TableState = {
      status: "done",
      payload: { ...minimalPayload, title: "Payload title" },
      sort: null,
    };
    const marker: TabularMarker = { kind: "tabular", data_id: "datatakes-abc123", title: "Marker title" };
    const html = render(state, marker);
    expect(html).toContain("Marker title");
    expect(html).not.toContain("Payload title");
  });

  it("uses payload title when marker has none", () => {
    const state: TableState = {
      status: "done",
      payload: { ...minimalPayload, title: "Payload title" },
      sort: null,
    };
    expect(render(state)).toContain("Payload title");
  });
});

// ---------------------------------------------------------------------------
// Column rendering
// ---------------------------------------------------------------------------

describe("DataTableView — columns", () => {
  it("renders readable column headers (not raw field names)", () => {
    const state: TableState = { status: "done", payload: minimalPayload, sort: null };
    const doc = parse(render(state));
    const headers = [...doc.querySelectorAll("th")].map((th) => th.textContent ?? "");
    expect(headers.some((h) => h.includes("Data take ID"))).toBe(true);
    expect(headers.every((h) => !h.includes("datatake_ref"))).toBe(true);
  });

  it("hides `expected` column when `expected_sensing` is present (via orderedColumns/selectColumns)", () => {
    const state: TableState = {
      status: "done",
      payload: {
        ...minimalPayload,
        columns: ["expected", "expected_sensing", "status"],
        rows: [{ expected: 1000000, expected_sensing: "16 min 40 sec", status: "Missing" }],
      },
      sort: null,
    };
    const doc = parse(render(state));
    const headers = [...doc.querySelectorAll("th")].map((th) => th.textContent ?? "");
    expect(headers.some((h) => h.includes("Expected sensing"))).toBe(true);
    expect(headers.every((h) => !h.trim().toLowerCase().startsWith("expected") || h.includes("sensing"))).toBe(true);
  });

  it("shows the row count", () => {
    const state: TableState = { status: "done", payload: minimalPayload, sort: null };
    expect(render(state)).toContain("2 rows");
  });

  it("renders a ⤓ CSV button", () => {
    const state: TableState = { status: "done", payload: minimalPayload, sort: null };
    expect(render(state)).toContain("CSV");
  });
});

// ---------------------------------------------------------------------------
// Sorting — aria-sort attribute
// ---------------------------------------------------------------------------

describe("DataTableView — sorting", () => {
  it("sets aria-sort='ascending' on the sorted column header", () => {
    const state: TableState = {
      status: "done",
      payload: minimalPayload,
      sort: { col: "datatake_ref", order: "asc" },
    };
    const doc = parse(render(state));
    const ths = [...doc.querySelectorAll("th")];
    const sortedTh = ths.find((th) => th.getAttribute("aria-sort") === "ascending");
    expect(sortedTh).toBeDefined();
    expect(sortedTh?.textContent).toContain("Data take ID");
  });

  it("sets aria-sort='descending' when order is desc", () => {
    const state: TableState = {
      status: "done",
      payload: minimalPayload,
      sort: { col: "status", order: "desc" },
    };
    const doc = parse(render(state));
    const sortedTh = [...doc.querySelectorAll("th")].find(
      (th) => th.getAttribute("aria-sort") === "descending",
    );
    expect(sortedTh).toBeDefined();
    expect(sortedTh?.textContent).toContain("Publication");
  });

  it("does not set aria-sort on unsorted columns", () => {
    const state: TableState = {
      status: "done",
      payload: minimalPayload,
      sort: { col: "datatake_ref", order: "asc" },
    };
    const doc = parse(render(state));
    const unsortedThs = [...doc.querySelectorAll("th")].filter(
      (th) => !th.getAttribute("aria-sort"),
    );
    expect(unsortedThs.length).toBeGreaterThan(0);
  });

  it("renders initial sort from config (passed as TableState.sort, populated by DataTable from /chat/data config)", () => {
    const state: TableState = {
      status: "done",
      payload: minimalPayload,
      sort: { col: "status", order: "asc" },
    };
    const doc = parse(render(state));
    const sortedTh = [...doc.querySelectorAll("th")].find(
      (th) => th.getAttribute("aria-sort") === "ascending",
    );
    expect(sortedTh?.textContent).toContain("Publication");
  });
});

// ---------------------------------------------------------------------------
// Truncation notice
// ---------------------------------------------------------------------------

describe("DataTableView — truncation notice", () => {
  it("shows 'N of M rows' when serverRowCount > rows.length", () => {
    const state: TableState = {
      status: "done",
      payload: { ...minimalPayload, serverRowCount: 215 },
      sort: null,
    };
    // minimalPayload has 2 rows, serverRowCount = 215
    expect(render(state)).toContain("2 of 215 rows");
  });

  it("shows plain 'N rows' when serverRowCount equals rows.length", () => {
    const state: TableState = {
      status: "done",
      payload: { ...minimalPayload, serverRowCount: 2 },
      sort: null,
    };
    const html = render(state);
    expect(html).toContain("2 rows");
    expect(html).not.toContain("2 of 2 rows");
  });

  it("shows plain 'N rows' when serverRowCount is absent", () => {
    const state: TableState = { status: "done", payload: minimalPayload, sort: null };
    expect(render(state)).toContain("2 rows");
    expect(render(state)).not.toContain("of");
  });
});

// ---------------------------------------------------------------------------
// Columns (+N) toggle button
// ---------------------------------------------------------------------------

describe("DataTableView — column toggle", () => {
  const payloadWithHidden: TabularPayload = {
    ...minimalPayload,
    columns: ["datatake_ref", "status", "product_level"],
    rows: [{ datatake_ref: "S2B-001", status: "Missing", product_level: "L1_" }],
    fields: [
      field("datatake_ref", null, true),
      field("status", null, true),
      field("product_level", null, false),
    ],
  };

  it("renders 'Columns (+N)' button when hidden columns exist", () => {
    const state: TableState = { status: "done", payload: payloadWithHidden, sort: null };
    const html = render(state);
    expect(html).toContain("Columns (+1)");
  });

  it("does not render column toggle button when no hidden columns", () => {
    const noHidden: TabularPayload = {
      ...minimalPayload,
      fields: [field("datatake_ref", null, true), field("status", null, true)],
    };
    const state: TableState = { status: "done", payload: noHidden, sort: null };
    expect(render(state)).not.toContain("Columns (");
  });

  it("shows all columns when showAllCols=true", () => {
    const state: TableState = { status: "done", payload: payloadWithHidden, sort: null };
    const doc = parse(render(state, sampleMarker, { showAllCols: true }));
    const headers = [...doc.querySelectorAll("th")].map((th) => th.textContent ?? "");
    expect(headers.some((h) => h.includes("Product level"))).toBe(true);
  });

  it("hides extra columns when showAllCols=false", () => {
    const state: TableState = { status: "done", payload: payloadWithHidden, sort: null };
    const doc = parse(render(state, sampleMarker, { showAllCols: false }));
    const headers = [...doc.querySelectorAll("th")].map((th) => th.textContent ?? "");
    expect(headers.every((h) => !h.includes("Product level"))).toBe(true);
  });

  it("shows 'Columns (−N)' label when showAllCols=true", () => {
    const state: TableState = { status: "done", payload: payloadWithHidden, sort: null };
    expect(render(state, sampleMarker, { showAllCols: true })).toContain("Columns (−1)");
  });
});

// ---------------------------------------------------------------------------
// Row links
// ---------------------------------------------------------------------------

describe("DataTableView — row links (datatake_ref)", () => {
  const payloadWithDatatake: TabularPayload = {
    data_id: "datatakes-abc123",
    title: "Test table",
    description: "",
    columns: ["datatake_ref", "satellite_unit", "observation_time_start", "completeness_percentage"],
    rows: [
      {
        datatake_ref: "S2B-48211",
        satellite_unit: "S2B",
        observation_time_start: "2026-07-04T10:12:31Z",
        completeness_percentage: 71.4,
      },
    ],
    fields: [
      field("datatake_ref", null, true),
      field("satellite_unit", null, true),
      field("observation_time_start", null, true),
      field("completeness_percentage", "percentage", true),
    ],
  };

  it("renders a link column before data columns", () => {
    const state: TableState = { status: "done", payload: payloadWithDatatake, sort: null };
    const doc = parse(render(state));
    const ths = [...doc.querySelectorAll("th")];
    expect(ths[0].getAttribute("aria-label")).toBe("Link");
  });

  it("renders 'See datatake' link with correct href (no base path doubling)", () => {
    const state: TableState = { status: "done", payload: payloadWithDatatake, sort: null };
    const doc = parse(render(state));
    const link = doc.querySelector("a");
    expect(link?.textContent).toBe("See datatake");
    const href = link?.getAttribute("href") ?? "";
    // Must contain datatake param and from/to, no double base path
    expect(href).toContain("pick=S2B-48211");
    expect(href).toContain("from=2026-07-01");
    expect(href).toContain("to=2026-07-07");
    expect(href).not.toMatch(/\/sentiboard\/frontend\/sentiboard\/frontend/);
  });

  it("builds the row link even when the ID column is hidden (not in activeCols)", () => {
    // datatake_ref has shown_by_default: false → hidden, but the link still appears
    const hiddenIdPayload: TabularPayload = {
      ...payloadWithDatatake,
      fields: [
        field("datatake_ref", null, false),
        field("satellite_unit", null, true),
        field("observation_time_start", null, true),
        field("completeness_percentage", "percentage", true),
      ],
    };
    const state: TableState = { status: "done", payload: hiddenIdPayload, sort: null };
    const doc = parse(render(state));
    // Link still present
    expect(doc.querySelector("a")?.textContent).toBe("See datatake");
    // datatake_ref column header should NOT appear
    const headers = [...doc.querySelectorAll("th")].map((th) => th.textContent ?? "");
    expect(headers.every((h) => !h.includes("Data take ID"))).toBe(true);
  });

  it("renders '—' in the link cell when buildPageLink returns null", () => {
    // Row missing datatake_ref value
    const badRow: TabularPayload = {
      ...payloadWithDatatake,
      rows: [{ datatake_ref: null, satellite_unit: "S2B", observation_time_start: "2026-07-04T10:12:31Z", completeness_percentage: 50 }],
    };
    const state: TableState = { status: "done", payload: badRow, sort: null };
    const doc = parse(render(state));
    expect(doc.querySelector("a")).toBeNull();
    // The link cell should contain "—"
    const tds = [...doc.querySelectorAll("td")];
    expect(tds[0]?.textContent).toBe("—");
  });
});

describe("DataTableView — row links (event_id)", () => {
  const payloadWithEvent: TabularPayload = {
    data_id: "events-abc123",
    title: "Events",
    description: "",
    columns: ["event_id", "title"],
    rows: [{ event_id: "50f59998_c164_11f1_bc43_0242ac110002", title: "S2B MSI unavailability" }],
    fields: [
      field("event_id", null, false),
      field("title", null, true),
    ],
  };

  it("renders 'See event' link with event param", () => {
    const state: TableState = { status: "done", payload: payloadWithEvent, sort: null };
    const doc = parse(render(state));
    const link = doc.querySelector("a");
    expect(link?.textContent).toBe("See event");
    expect(link?.getAttribute("href")).toContain("event=50f59998");
  });
});

describe("DataTableView — row links (release_ref)", () => {
  const payloadWithRelease: TabularPayload = {
    data_id: "releases-abc123",
    title: "Releases",
    description: "",
    columns: ["release_ref", "processor", "mission"],
    rows: [{ release_ref: "819e54ee_203a_11f0_8316_0242ac110002:S1_L1L2", processor: "S1_L1L2", mission: "S1" }],
    fields: [
      field("release_ref", null, false),
      field("processor", null, true),
      field("mission", null, true),
    ],
  };

  it("renders 'See release' link with release and mission params", () => {
    const state: TableState = { status: "done", payload: payloadWithRelease, sort: null };
    const doc = parse(render(state));
    const link = doc.querySelector("a");
    expect(link?.textContent).toBe("See release");
    const href = link?.getAttribute("href") ?? "";
    expect(href).toContain("release=");
    expect(href).toContain("mission=s1");
  });
});

// ---------------------------------------------------------------------------
// Fixture smoke test
// ---------------------------------------------------------------------------

describe("DataTableView — fixture smoke test (chat-data-tabular-v4)", () => {
  it("renders with kind-based defaults: shows availability defaults, 10 rows of 215, link column", async () => {
    const fixture = (await import("./__fixtures__/chat-data-tabular-v4.json", {
      with: { type: "json" },
    })).default;

    const { widgetDataToTabularPayload, parseWidgetData } = await import("./widget-data");
    const data = parseWidgetData(fixture, "tabular");
    expect(data).not.toBeNull();
    const payload = widgetDataToTabularPayload(data!);

    // Fixture has 10 records but row_count=215
    expect(payload.serverRowCount).toBe(215);
    expect(payload.rows).toHaveLength(10);

    const state: TableState = { status: "done", payload, sort: null };
    const html = renderToStaticMarkup(createElement(DataTableView, { state, marker: sampleMarker }));

    // Truncation notice
    expect(html).toContain("10 of 215 rows");

    // Link column (datatake_ref in fields)
    expect(html).toContain("See datatake");

    // Hidden columns toggle (there are hidden fields in the availability kind default)
    expect(html).toMatch(/Columns \(\+\d+\)/);

    // CSV button
    expect(html).toContain("CSV");
  });
});

// ---------------------------------------------------------------------------
// fetchOnce cache behaviour
// ---------------------------------------------------------------------------

describe("fetchOnce cache", () => {
  beforeEach(() => {
    clearDataCache();
    getChatDataMock.mockReset();
  });

  const VALID_DATA_ID = "datatakes-abc123";
  const VALID_REQUEST_ID = "22222222-2222-4222-8222-222222222222";
  const VIEW = "tabular";

  it("shares the in-flight promise for the same (requestId, dataId, view)", async () => {
    getChatDataMock.mockResolvedValue({
      ok: true,
      kind: "widget-data",
      data: minimalPayload,
    });
    const p1 = fetchOnce(VALID_DATA_ID, VALID_REQUEST_ID, VIEW);
    const p2 = fetchOnce(VALID_DATA_ID, VALID_REQUEST_ID, VIEW);
    expect(p1).toBe(p2);
    await p1;
    expect(getChatDataMock).toHaveBeenCalledOnce();
  });

  it("caches ok results so a second call does not re-fetch", async () => {
    getChatDataMock.mockResolvedValue({ ok: true, kind: "widget-data", data: minimalPayload });
    await fetchOnce(VALID_DATA_ID, VALID_REQUEST_ID, VIEW);
    await fetchOnce(VALID_DATA_ID, VALID_REQUEST_ID, VIEW);
    expect(getChatDataMock).toHaveBeenCalledOnce();
  });

  it("does not cache unavailable — second call re-fetches", async () => {
    getChatDataMock.mockResolvedValue({ ok: false, reason: "unavailable" });
    await fetchOnce(VALID_DATA_ID, VALID_REQUEST_ID, VIEW);
    await fetchOnce(VALID_DATA_ID, VALID_REQUEST_ID, VIEW);
    expect(getChatDataMock).toHaveBeenCalledTimes(2);
  });

  it("caches not_found — second call does not re-fetch", async () => {
    getChatDataMock.mockResolvedValue({ ok: false, reason: "not_found" });
    await fetchOnce(VALID_DATA_ID, VALID_REQUEST_ID, VIEW);
    await fetchOnce(VALID_DATA_ID, VALID_REQUEST_ID, VIEW);
    expect(getChatDataMock).toHaveBeenCalledOnce();
  });

  it("distinguishes cache keys by (requestId, dataId, view)", async () => {
    getChatDataMock.mockResolvedValue({ ok: true, kind: "widget-data", data: minimalPayload });
    await fetchOnce("datatakes-aaa", VALID_REQUEST_ID, "tabular");
    await fetchOnce("datatakes-bbb", VALID_REQUEST_ID, "tabular");
    await fetchOnce("datatakes-aaa", VALID_REQUEST_ID, "temporal-plot");
    expect(getChatDataMock).toHaveBeenCalledTimes(3);
  });
});

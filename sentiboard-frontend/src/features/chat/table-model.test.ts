import { describe, expect, it } from "vitest";
import type { WidgetField } from "./widget-data";
import {
  COLUMN_LABELS,
  KNOWN_COLUMNS,
  buildRowLinkArgs,
  computeInitialSort,
  formatCell,
  formatValue,
  labelFor,
  orderedColumns,
  safeCsvCell,
  safeFilename,
  selectColumns,
  sortRows,
  toCsv,
} from "./table-model";

// ---- COLUMN_LABELS -------------------------------------------------------

describe("COLUMN_LABELS", () => {
  it("maps every known column to a readable label (no raw snake_case)", () => {
    for (const col of KNOWN_COLUMNS) {
      const label = COLUMN_LABELS[col];
      expect(label, `missing label for ${col}`).toBeDefined();
      expect(label, `label for ${col} looks like snake_case`).not.toMatch(/_/);
    }
  });
});

// ---- orderedColumns -------------------------------------------------------

describe("orderedColumns", () => {
  it("places known columns in KNOWN_COLUMNS order before unknowns", () => {
    // datatake_ref < datatake_id < status in KNOWN_COLUMNS
    const cols = ["status", "datatake_id", "datatake_ref", "foo_bar"];
    const result = orderedColumns(cols);
    expect(result.indexOf("datatake_ref")).toBeLessThan(result.indexOf("datatake_id"));
    expect(result.indexOf("datatake_id")).toBeLessThan(result.indexOf("status"));
    expect(result.at(-1)).toBe("foo_bar");
  });

  it("hides `expected` when `expected_sensing` is present", () => {
    const cols = ["expected", "expected_sensing", "status"];
    const result = orderedColumns(cols);
    expect(result).not.toContain("expected");
    expect(result).toContain("expected_sensing");
  });

  it("hides `available` when `available_sensing` is present", () => {
    const cols = ["available", "available_sensing", "status"];
    const result = orderedColumns(cols);
    expect(result).not.toContain("available");
    expect(result).toContain("available_sensing");
  });

  it("keeps `expected` when `expected_sensing` is absent", () => {
    expect(orderedColumns(["expected", "status"])).toContain("expected");
  });

  it("keeps `available` when `available_sensing` is absent", () => {
    expect(orderedColumns(["available", "status"])).toContain("available");
  });

  it("hides pairwise independently (expected without available pair)", () => {
    const result = orderedColumns(["expected", "expected_sensing", "available"]);
    expect(result).not.toContain("expected");
    expect(result).toContain("available");
  });

  it("appends unknown columns in received order after known ones", () => {
    const result = orderedColumns(["zzz_col", "datatake_id", "aaa_col"]);
    expect(result.indexOf("datatake_id")).toBeLessThan(result.indexOf("zzz_col"));
    expect(result.indexOf("zzz_col")).toBeLessThan(result.indexOf("aaa_col"));
  });
});

// ---- selectColumns -------------------------------------------------------

function makeField(
  name: string,
  unit: string | null = null,
  shown_by_default?: boolean,
): WidgetField {
  return { name, type: "category", role: "dimension", unit, shown_by_default };
}

describe("selectColumns", () => {
  it("splits by shown_by_default when any field has the flag", () => {
    const fields: WidgetField[] = [
      makeField("satellite_unit", null, true),
      makeField("datatake_ref", null, true),
      makeField("status", null, true),
      makeField("product_level", null, false),
      makeField("anomaly_category", null, false),
    ];
    const cols = ["satellite_unit", "datatake_ref", "status", "product_level", "anomaly_category"];
    const { visible, hidden } = selectColumns(fields, "availability", cols);
    expect(visible).toContain("satellite_unit");
    expect(visible).toContain("datatake_ref");
    expect(visible).toContain("status");
    expect(hidden).toContain("product_level");
    expect(hidden).toContain("anomaly_category");
    expect(visible).not.toContain("product_level");
  });

  it("falls back to kind defaults when no shown_by_default flags", () => {
    const fields: WidgetField[] = [
      makeField("satellite_unit"),
      makeField("datatake_ref"),
      makeField("status"),
      makeField("observation_time_start"),
      makeField("completeness_percentage", "percentage"),
      makeField("product_level"),
    ];
    const cols = ["satellite_unit", "datatake_ref", "status", "observation_time_start",
      "completeness_percentage", "product_level"];
    const { visible, hidden } = selectColumns(fields, "availability", cols);
    expect(visible).toContain("satellite_unit");
    expect(visible).toContain("datatake_ref");
    expect(visible).toContain("completeness_percentage");
    // product_level is in the "added on demand" list for availability
    expect(hidden).toContain("product_level");
  });

  it("shows all columns when kind is unknown and no shown_by_default flags", () => {
    const fields: WidgetField[] = [
      makeField("foo"),
      makeField("bar"),
    ];
    const { visible, hidden } = selectColumns(fields, "unknown_kind", ["foo", "bar"]);
    expect(visible).toContain("foo");
    expect(visible).toContain("bar");
    expect(hidden).toHaveLength(0);
  });

  it("preserves config.columns order for visible columns when shown_by_default is set", () => {
    // bucket_start is NOT in KNOWN_COLUMNS (would be last without the fix);
    // completeness_percentage IS (would be first with orderedSet).
    // The fix must keep config.columns order: bucket_start first.
    const fields: WidgetField[] = [
      makeField("bucket_start", null, true),
      makeField("completeness_percentage", "percentage", true),
    ];
    const cols = ["bucket_start", "completeness_percentage"];
    const { visible, hidden } = selectColumns(fields, undefined, cols);
    expect(visible[0]).toBe("bucket_start");
    expect(visible[1]).toBe("completeness_percentage");
    expect(hidden).toHaveLength(0);
  });

  it("preserves config.columns order for hidden columns when shown_by_default is set", () => {
    const fields: WidgetField[] = [
      makeField("mission", null, true),
      makeField("satellite_unit", null, true),
      makeField("completeness_percentage", "percentage", false),
      makeField("bucket_start", null, false),
    ];
    const cols = ["mission", "satellite_unit", "completeness_percentage", "bucket_start"];
    const { visible, hidden } = selectColumns(fields, undefined, cols);
    expect(visible[0]).toBe("mission");
    expect(visible[1]).toBe("satellite_unit");
    expect(hidden[0]).toBe("completeness_percentage");
    expect(hidden[1]).toBe("bucket_start");
  });

  it("real tabular fixture column order: mission before satellite_unit when shown_by_default is set", () => {
    // The real tabular fixture sends config.columns as ['mission', 'satellite_unit', 'datatake_ref', ...].
    // In KNOWN_COLUMNS, the order is datatake_ref < satellite_unit < mission.
    // When shown_by_default flags are present, config.columns order must be preserved.
    const fields: WidgetField[] = [
      makeField("mission", null, true),
      makeField("satellite_unit", null, true),
      makeField("datatake_ref", null, true),
    ];
    const cols = ["mission", "satellite_unit", "datatake_ref"];
    const { visible } = selectColumns(fields, "availability", cols);
    expect(visible.indexOf("mission")).toBeLessThan(visible.indexOf("satellite_unit"));
    expect(visible.indexOf("satellite_unit")).toBeLessThan(visible.indexOf("datatake_ref"));
  });

  it("applies HIDDEN_WHEN_READABLE suppression within visible set", () => {
    // Both expected and expected_sensing in visible → suppress expected
    const fields: WidgetField[] = [
      makeField("expected", "microseconds", true),
      makeField("expected_sensing", "microseconds", true),
      makeField("status", null, true),
    ];
    const cols = ["expected", "expected_sensing", "status"];
    const { visible } = selectColumns(fields, "availability", cols);
    expect(visible).not.toContain("expected");
    expect(visible).toContain("expected_sensing");
  });
});

// ---- selectColumns with fixture -------------------------------------------------------

describe("selectColumns — availability fixture (no shown_by_default)", () => {
  it("uses kind defaults: visibility and expected/available not suppressed (no sensing counterparts)", async () => {
    const fixture = (await import("./__fixtures__/chat-data-tabular-v4.json", {
      with: { type: "json" },
    })).default as {
      fields: WidgetField[];
      config: { columns: string[] };
      kind: string;
    };

    // The fixture has expected and available but NOT expected_sensing / available_sensing,
    // so HIDDEN_WHEN_READABLE suppression does NOT apply to them.
    // They are in the hidden set because the kind default for "availability" does not include them.
    const { visible, hidden } = selectColumns(fixture.fields, fixture.kind, fixture.config.columns);

    // All 8 availability defaults should be visible (those that exist in fixture columns)
    for (const col of ["satellite_unit", "datatake_ref", "status", "observation_time_start",
      "observation_time_stop", "completeness_percentage", "acquisition_status",
      "acquisition_percentage"]) {
      if (fixture.config.columns.includes(col)) {
        expect(visible, `${col} should be visible`).toContain(col);
      }
    }

    // expected and available are NOT suppressed (no sensing counterparts); they are hidden
    // only because they are not in the kind default shown list.
    if (fixture.config.columns.includes("expected")) {
      expect(hidden, "expected should be in hidden (not in kind defaults)").toContain("expected");
    }
    if (fixture.config.columns.includes("available")) {
      expect(hidden, "available should be in hidden (not in kind defaults)").toContain("available");
    }
  });
});

// ---- labelFor -------------------------------------------------------

describe("labelFor", () => {
  it("returns the mapped label for known columns", () => {
    expect(labelFor("datatake_ref")).toBe("Data take ID");
    expect(labelFor("satellite_unit")).toBe("Platform");
    expect(labelFor("completeness_percentage")).toBe("Publication completeness");
    expect(labelFor("observation_time_start")).toBe("Start date");
  });

  it("humanises unknown snake_case columns", () => {
    expect(labelFor("foo_bar")).toBe("Foo bar");
    expect(labelFor("my_custom_field")).toBe("My custom field");
  });
});

// ---- formatValue -------------------------------------------------------

describe("formatValue", () => {
  it("returns '—' for null", () => {
    expect(formatValue(null, null)).toBe("—");
  });

  it("returns '—' for undefined", () => {
    expect(formatValue(null, undefined)).toBe("—");
  });

  it("returns '—' for empty string", () => {
    expect(formatValue(null, "")).toBe("—");
  });

  it("formats percentage with one decimal + ' %'", () => {
    expect(formatValue("percentage", 71.4)).toBe("71.4 %");
    expect(formatValue("percentage", 100)).toBe("100.0 %");
    expect(formatValue("percentage", 0)).toBe("0.0 %");
  });

  it("formats microseconds as 'N min N.N s'", () => {
    // 342760000 µs = 342.76 s = 5 min 42.76 s
    expect(formatValue("microseconds", 342760000)).toBe("5 min 42.8 s");
    expect(formatValue("microseconds", 60000000)).toBe("1 min 0.0 s");
    expect(formatValue("microseconds", 500000)).toBe("0 min 0.5 s");
    expect(formatValue("microseconds", 0)).toBe("0 min 0.0 s");
  });

  it("formats ISO 8601 datetime as 'YYYY-MM-DD HH:MM' (no UTC suffix)", () => {
    expect(formatValue(null, "2026-07-04T10:12:31Z")).toBe("2026-07-04 10:12");
    expect(formatValue(null, "2026-01-01T00:00:00.000Z")).toBe("2026-01-01 00:00");
  });

  it("does not format partial date strings", () => {
    expect(formatValue(null, "2026-07-05")).toBe("2026-07-05");
  });

  it("returns numbers as strings for no-unit fields", () => {
    expect(formatValue(null, 42)).toBe("42");
  });

  it("returns strings as-is for no-unit fields", () => {
    expect(formatValue(null, "Missing")).toBe("Missing");
  });
});

// ---- formatCell (backward compat) -------------------------------------------------------

describe("formatCell", () => {
  it("returns '—' for null values", () => {
    expect(formatCell("status", null)).toBe("—");
  });

  it("formats completeness_percentage with one decimal + ' %'", () => {
    expect(formatCell("completeness_percentage", 99.5)).toBe("99.5 %");
  });

  it("formats ISO 8601 date-times as 'YYYY-MM-DD HH:MM UTC' (backward compat suffix)", () => {
    expect(formatCell("observation_time_start", "2026-07-05T14:32:34.000Z")).toBe(
      "2026-07-05 14:32 UTC",
    );
  });
});

// ---- sortRows -------------------------------------------------------

describe("sortRows", () => {
  const rows = [
    { name: "b", score: 2, dt: "2026-07-02T00:00:00Z" },
    { name: "a", score: 1, dt: "2026-07-01T00:00:00Z" },
    { name: "c", score: null, dt: "2026-07-03T00:00:00Z" },
  ];

  it("sorts strings ascending (case-insensitive locale)", () => {
    const r = sortRows(rows, "name", "asc");
    expect(r[0].name).toBe("a");
    expect(r[2].name).toBe("c");
  });

  it("sorts strings descending", () => {
    const r = sortRows(rows, "name", "desc");
    expect(r[0].name).toBe("c");
    expect(r[2].name).toBe("a");
  });

  it("sorts numbers numerically ascending", () => {
    const r = sortRows(rows, "score", "asc");
    expect(r.map((x) => x.score)).toEqual([1, 2, null]);
  });

  it("sorts numbers numerically descending", () => {
    expect(sortRows(rows, "score", "desc")[0].score).toBe(2);
  });

  it("sorts ISO date strings correctly by lexicographic comparison", () => {
    const r = sortRows(rows, "dt", "asc");
    expect(r[0].dt).toBe("2026-07-01T00:00:00Z");
    expect(r[2].dt).toBe("2026-07-03T00:00:00Z");
  });

  it("puts nulls last regardless of direction", () => {
    const withNull = [{ v: null }, { v: 5 }, { v: 1 }];
    expect(sortRows(withNull, "v", "asc").at(-1)?.v).toBeNull();
    expect(sortRows(withNull, "v", "desc").at(-1)?.v).toBeNull();
  });

  it("compares mixed types (number and string) as strings without throwing", () => {
    expect(() => sortRows([{ v: "10" }, { v: 2 }, { v: "banana" }], "v", "asc")).not.toThrow();
  });

  it("sorts raw values, not formatted strings (microseconds compared as numbers)", () => {
    // 60000000 µs < 342760000 µs numerically, so asc puts 60M first
    const r = sortRows(
      [{ val: 342760000 }, { val: 60000000 }],
      "val",
      "asc",
    );
    expect(r[0].val).toBe(60000000);
  });

  it("does not mutate the original array", () => {
    const original = [...rows];
    sortRows(rows, "name", "desc");
    expect(rows).toEqual(original);
  });
});

// ---- buildRowLinkArgs -------------------------------------------------------

describe("buildRowLinkArgs — datatake_ref", () => {
  const row = {
    datatake_ref: "S2B-48211",
    satellite_unit: "S2B",
    observation_time_start: "2026-07-04T10:12:31Z",
  };

  it("builds availability args with missions from satellite_unit", () => {
    const args = buildRowLinkArgs("datatake_ref", row);
    expect(args).not.toBeNull();
    expect(args!.page).toBe("availability");
    expect(args!.datatake).toBe("S2B-48211");
    expect(args!.missions).toBe("S2");
    expect(args!.from).toBe("2026-07-01");
    expect(args!.to).toBe("2026-07-07");
  });

  it("prefers row.mission over satellite_unit derivation when present", () => {
    const args = buildRowLinkArgs("datatake_ref", { ...row, mission: "S2" });
    expect(args!.missions).toBe("S2");
  });

  it("handles S5P satellite", () => {
    const args = buildRowLinkArgs("datatake_ref", {
      datatake_ref: "S5P-1234",
      satellite_unit: "S5P",
      observation_time_start: "2026-07-04T00:00:00Z",
    });
    expect(args!.missions).toBe("S5P");
  });

  it("handles S3 satellite", () => {
    const args = buildRowLinkArgs("datatake_ref", {
      datatake_ref: "S3A-127",
      satellite_unit: "S3A",
      observation_time_start: "2026-07-04T00:00:00Z",
    });
    expect(args!.missions).toBe("S3");
  });

  it("omits from/to when observation_time_start is absent", () => {
    const args = buildRowLinkArgs("datatake_ref", { datatake_ref: "S2B-1" });
    expect(args).not.toBeNull();
    expect(args!.from).toBeUndefined();
    expect(args!.to).toBeUndefined();
  });

  it("returns null when datatake_ref is absent", () => {
    expect(buildRowLinkArgs("datatake_ref", { satellite_unit: "S2B" })).toBeNull();
  });
});

describe("buildRowLinkArgs — event_id", () => {
  it("builds events args with event only", () => {
    const args = buildRowLinkArgs("event_id", {
      event_id: "50f59998_c164_11f1_bc43_0242ac110002",
    });
    expect(args).not.toBeNull();
    expect(args!.page).toBe("events");
    expect(args!.event).toBe("50f59998_c164_11f1_bc43_0242ac110002");
    expect(args!.year).toBeUndefined();
    expect(args!.month).toBeUndefined();
  });

  it("returns null when event_id is absent", () => {
    expect(buildRowLinkArgs("event_id", {})).toBeNull();
  });
});

describe("buildRowLinkArgs — release_ref", () => {
  it("builds processors args with release and mission", () => {
    const args = buildRowLinkArgs("release_ref", {
      release_ref: "819e54ee_203a_11f0_8316_0242ac110002:S1_L1L2",
      mission: "S1",
    });
    expect(args).not.toBeNull();
    expect(args!.page).toBe("processors");
    expect(args!.release).toBe("819e54ee_203a_11f0_8316_0242ac110002:S1_L1L2");
    expect(args!.mission).toBe("S1");
  });

  it("omits mission when absent from row", () => {
    const args = buildRowLinkArgs("release_ref", {
      release_ref: "819e54ee_203a_11f0_8316_0242ac110002:S1_L1L2",
    });
    expect(args!.mission).toBeUndefined();
  });

  it("returns null when release_ref is absent", () => {
    expect(buildRowLinkArgs("release_ref", { mission: "S1" })).toBeNull();
  });
});

// ---- safeCsvCell -------------------------------------------------------

describe("safeCsvCell", () => {
  it("prefixes ' to strings starting with =", () => {
    expect(safeCsvCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
  });

  it("prefixes ' to strings starting with +", () => {
    expect(safeCsvCell("+cmd|/C calc")).toBe("'+cmd|/C calc");
  });

  it("does not modify safe strings", () => {
    expect(safeCsvCell("Hello")).toBe("Hello");
    expect(safeCsvCell("S3A-141-195")).toBe("S3A-141-195");
  });
});

// ---- toCsv -------------------------------------------------------

describe("toCsv", () => {
  const rows = [
    { datatake_ref: "S2B-48211", completeness_percentage: 71.4, expected: 342760000 },
    { datatake_ref: "S2A-001", completeness_percentage: 100, expected: null },
  ];
  const fieldMap = new Map<string, WidgetField>([
    ["datatake_ref", { name: "datatake_ref", type: "category", role: "identifier", unit: null }],
    ["completeness_percentage", { name: "completeness_percentage", type: "number", role: "measure", unit: "percentage" }],
    ["expected", { name: "expected", type: "number", role: "measure", unit: "microseconds" }],
  ]);
  const cols = ["datatake_ref", "completeness_percentage", "expected"];

  it("starts with a UTF-8 BOM", () => {
    const csv = toCsv(rows, cols, fieldMap);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it("includes unit suffix in header for percentage and microseconds columns", () => {
    const csv = toCsv(rows, cols, fieldMap);
    const header = csv.slice(1).split("\r\n")[0];
    expect(header).toContain("(%)");
    expect(header).toContain("(s)");
    expect(header).not.toContain("(%)".repeat(2));
  });

  it("outputs raw numeric percentage values (not display strings)", () => {
    const csv = toCsv(rows, cols, fieldMap);
    expect(csv).toContain("71.4");
    expect(csv).not.toContain("71.4 %");
  });

  it("converts microseconds to seconds (as a number)", () => {
    const csv = toCsv(rows, cols, fieldMap);
    // 342760000 µs = 342.76 s
    expect(csv).toContain("342.76");
    expect(csv).not.toContain("min");
  });

  it("renders null cells as empty", () => {
    const csv = toCsv(rows, cols, fieldMap);
    const lines = csv.slice(1).split("\r\n");
    // Second data row: expected is null → empty field
    expect(lines[2].endsWith(",")).toBe(true);
  });

  it("works with no fieldMap (default empty map)", () => {
    const csv = toCsv(rows, ["datatake_ref"]);
    expect(csv).toContain("Data take ID");
  });

  it("includes all supplied columns including hidden ones", () => {
    const hiddenCols = [...cols, "anomaly_category"];
    const extRows = rows.map((r) => ({ ...r, anomaly_category: "Instrument" }));
    const csv = toCsv(extRows, hiddenCols, fieldMap);
    expect(csv).toContain("Anomaly category");
  });

  it("RFC 4180: wraps a cell containing a comma in quotes", () => {
    const r = [{ col: "hello, world" }];
    expect(toCsv(r, ["col"])).toContain('"hello, world"');
  });

  it("applies injection guard to string cells", () => {
    const r = [{ col: "=EVIL()" }];
    expect(toCsv(r, ["col"])).toContain("'=EVIL()");
  });
});

// ---- safeFilename -------------------------------------------------------

describe("safeFilename", () => {
  it("strips characters that are not alphanumeric, _, -, or space", () => {
    expect(safeFilename("My Table! (2026)")).toBe("My_Table_2026");
  });

  it("collapses whitespace to underscores", () => {
    expect(safeFilename("hello  world")).toBe("hello_world");
  });
});

// ---- computeInitialSort -------------------------------------------------------

describe("computeInitialSort", () => {
  const cols = ["datatake_ref", "status", "completeness_percentage"];

  it("returns null when sort_column is not in columns", () => {
    expect(computeInitialSort(cols, "nonexistent", "asc")).toBeNull();
  });

  it("returns null when sort_column is undefined", () => {
    expect(computeInitialSort(cols, undefined, "asc")).toBeNull();
  });

  it("returns sort state when column exists", () => {
    expect(computeInitialSort(cols, "datatake_ref", "asc")).toEqual({
      col: "datatake_ref",
      order: "asc",
    });
  });

  it("defaults order to 'asc' when sort_order is undefined", () => {
    expect(computeInitialSort(cols, "status", undefined)).toEqual({
      col: "status",
      order: "asc",
    });
  });
});

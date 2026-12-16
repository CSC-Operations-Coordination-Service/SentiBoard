import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseResponse, escapeMarkdown } from "./parse-response";
import { validateActions } from "./response-validation";
import { buildPageLink } from "./page-link";
import MarkdownContent from "./MarkdownContent";
import type { LinkAction } from "./types";
import fixture from "./__fixtures__/contract-v3-sample.json";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function linkActionsMap(actions: LinkAction[]): Map<string, LinkAction> {
  return new Map(actions.map((a) => [a.ref, a]));
}

// ---------------------------------------------------------------------------
// 1. Contract fixture parses correctly
// ---------------------------------------------------------------------------

describe("parseResponse — contract-v3-sample fixture", () => {
  const linkActions = validateActions(fixture.actions).filter(
    (a) => a.action.type === "link",
  );
  const actionsMap = linkActionsMap(linkActions);

  it("produces markdown segment, tabular widget, temporal-plot widget in order", () => {
    const segs = parseResponse(fixture.response, actionsMap);
    const kinds = segs.map((s) => s.kind);
    expect(kinds).toEqual(["markdown", "widget", "widget"]);
    expect(segs[1].kind === "widget" && segs[1].marker.kind).toBe("tabular");
    expect(segs[2].kind === "widget" && segs[2].marker.kind).toBe("temporal-plot");
  });

  it("markdown segment contains senti-link tokens for refs 1, 2 and 3", () => {
    const segs = parseResponse(fixture.response, actionsMap);
    expect(segs[0].kind).toBe("markdown");
    if (segs[0].kind !== "markdown") return;
    expect(segs[0].text).toContain("senti-link:1");
    expect(segs[0].text).toContain("senti-link:2");
    expect(segs[0].text).toContain("senti-link:3");
  });

  it("tabular widget has the correct data_id", () => {
    const segs = parseResponse(fixture.response, actionsMap);
    const w = segs[1];
    expect(w.kind).toBe("widget");
    if (w.kind !== "widget" || w.marker.kind !== "tabular") return;
    expect(w.marker.data_id).toBe("artifact_A1b2C3");
    expect(w.marker.sort_column).toBe("completeness_percentage");
    expect(w.marker.sort_order).toBe("asc");
  });

  it("temporal-plot widget has the correct columns", () => {
    const segs = parseResponse(fixture.response, actionsMap);
    const w = segs[2];
    expect(w.kind).toBe("widget");
    if (w.kind !== "widget" || w.marker.kind !== "temporal-plot") return;
    expect(w.marker.data_id).toBe("artifact_D4e5F6");
    expect(w.marker.date_column).toBe("bucket_start");
    expect(w.marker.numeric_column).toBe("completeness_percentage");
  });

  it("non-link actions (refs 4 and 5) produce no senti-link tokens", () => {
    const segs = parseResponse(fixture.response, actionsMap);
    if (segs[0].kind !== "markdown") return;
    expect(segs[0].text).not.toContain("senti-link:4");
    expect(segs[0].text).not.toContain("senti-link:5");
  });
});

// ---------------------------------------------------------------------------
// 2. Ref used twice
// ---------------------------------------------------------------------------

describe("parseResponse — link marker used twice", () => {
  it("both occurrences are replaced with the same link token", () => {
    const actions: LinkAction[] = [
      { ref: "1", text: "Data Availability", action: { type: "link", args: { page: "availability" } } },
    ];
    const raw = `See <link ref="1" /> and also <link ref="1" />.`;
    const segs = parseResponse(raw, linkActionsMap(actions));
    expect(segs).toHaveLength(1);
    expect(segs[0].kind).toBe("markdown");
    if (segs[0].kind !== "markdown") return;
    const count = (segs[0].text.match(/senti-link:1/g) ?? []).length;
    expect(count).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// 3. Missing action → marker dropped, surrounding text kept
// ---------------------------------------------------------------------------

describe("parseResponse — link marker with missing action", () => {
  it("drops the marker and keeps the surrounding text", () => {
    const raw = `Before <link ref="99" /> after.`;
    const segs = parseResponse(raw, new Map());
    expect(segs).toHaveLength(1);
    expect(segs[0].kind).toBe("markdown");
    if (segs[0].kind !== "markdown") return;
    expect(segs[0].text).toContain("Before");
    expect(segs[0].text).toContain("after");
    expect(segs[0].text).not.toContain("senti-link:");
    // No invalid-marker segment emitted
    expect(segs.some((s) => s.kind === "invalid-marker")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 4. Wrong action type or extra attributes → marker dropped
// ---------------------------------------------------------------------------

describe("parseResponse — link marker with wrong type", () => {
  it("drops a <link> whose action.type is not 'link'", () => {
    // validateActions filters out non-link types, so actionsMap is empty
    const raw = `Before <link ref="1" /> after.`;
    const segs = parseResponse(raw, new Map());
    expect(segs[0].kind).toBe("markdown");
    if (segs[0].kind !== "markdown") return;
    expect(segs[0].text).not.toContain("senti-link:");
  });

  it("drops a <link> with extra attributes beyond ref", () => {
    const actions: LinkAction[] = [
      { ref: "1", text: "Link", action: { type: "link", args: { page: "home" } } },
    ];
    // Extra attr: parseAttributes will return a Map with two keys; onlyRef check fails → dropped
    const raw = `See <link ref="1" extra="bad" />.`;
    const segs = parseResponse(raw, linkActionsMap(actions));
    expect(segs[0].kind).toBe("markdown");
    if (segs[0].kind !== "markdown") return;
    expect(segs[0].text).not.toContain("senti-link:");
    expect(segs.some((s) => s.kind === "invalid-marker")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 5. "< 90 %" stays text
// ---------------------------------------------------------------------------

describe("parseResponse — angle bracket in prose", () => {
  it('leaves "< 90 %" as literal text', () => {
    const raw = `Only datatakes with completeness < 90 % are shown.`;
    const segs = parseResponse(raw);
    expect(segs).toHaveLength(1);
    expect(segs[0].kind).toBe("markdown");
    if (segs[0].kind !== "markdown") return;
    expect(segs[0].text).toContain("< 90 %");
  });
});

// ---------------------------------------------------------------------------
// 6. escapeMarkdown — link text with special chars is literal, line break collapsed
// ---------------------------------------------------------------------------

describe("escapeMarkdown", () => {
  it("escapes * ] ` so they are shown literally", () => {
    const escaped = escapeMarkdown("S2*B [data] `code`");
    // These characters must be backslash-prefixed
    expect(escaped).toContain("\\*");
    expect(escaped).toContain("\\[");
    expect(escaped).toContain("\\]");
    expect(escaped).toContain("\\`");
    // No unescaped special char remains
    expect(escaped).not.toMatch(/(?<!\\)\*/);
    expect(escaped).not.toMatch(/(?<!\\)\[/);
    expect(escaped).not.toMatch(/(?<!\\)`/);
  });

  it("produces the expected inline link string when embedded in Markdown", () => {
    const text = "Data *[S2B]* `code`";
    const ref = "7";
    const token = `[${escapeMarkdown(text)}](senti-link:${ref})`;
    // The token must not contain unescaped ] that would close the link text early
    const linkTextPart = token.slice(1, token.indexOf("]("));
    expect(linkTextPart).not.toMatch(/(?<!\\)\]/);
  });
});

describe("validateActions + parseResponse — line break in action text", () => {
  it("line breaks in text are collapsed to a space", () => {
    const raw = [
      { ref: "1", text: "first line\nsecond line", action: { type: "link", args: { page: "home" } } },
    ];
    const result = validateActions(raw);
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("first line second line");
    // The resulting Markdown token must be on a single line
    const segs = parseResponse(`<link ref="1" />`, linkActionsMap(result));
    expect(segs[0].kind).toBe("markdown");
    if (segs[0].kind !== "markdown") return;
    expect(segs[0].text).not.toContain("\n");
  });
});

// ---------------------------------------------------------------------------
// 7. validateActions — per-entry dropping
// ---------------------------------------------------------------------------

describe("validateActions", () => {
  it("keeps a valid link action", () => {
    const raw = [
      { ref: "1", text: "Open page", action: { type: "link", args: { page: "home" } } },
    ];
    expect(validateActions(raw)).toHaveLength(1);
    expect(validateActions(raw)[0].ref).toBe("1");
  });

  it("drops an entry with missing ref", () => {
    const raw = [
      { text: "No ref", action: { type: "link", args: { page: "home" } } },
    ];
    expect(validateActions(raw)).toHaveLength(0);
  });

  it("drops an entry with text exceeding 200 characters", () => {
    const raw = [
      { ref: "1", text: "a".repeat(201), action: { type: "link", args: { page: "home" } } },
    ];
    expect(validateActions(raw)).toHaveLength(0);
  });

  it("drops an entry where action.type is not 'link'", () => {
    const raw = [
      { ref: "1", text: "Chart", action: { type: "tabular", args: { page: "availability", data_id: "artifact_X" } } },
    ];
    expect(validateActions(raw)).toHaveLength(0);
  });

  it("drops an entry with a non-string arg value", () => {
    const raw = [
      { ref: "1", text: "Bad arg", action: { type: "link", args: { page: "home", count: 42 } } },
    ];
    expect(validateActions(raw)).toHaveLength(0);
  });

  it("drops an entry with missing page in args", () => {
    const raw = [
      { ref: "1", text: "No page", action: { type: "link", args: { from: "2026-01-01" } } },
    ];
    expect(validateActions(raw)).toHaveLength(0);
  });

  it("keeps the first entry for a duplicate ref and drops the second", () => {
    const raw = [
      { ref: "1", text: "First", action: { type: "link", args: { page: "home" } } },
      { ref: "1", text: "Duplicate", action: { type: "link", args: { page: "events" } } },
    ];
    const result = validateActions(raw);
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("First");
  });

  it("returns [] for non-array input", () => {
    expect(validateActions(null)).toHaveLength(0);
    expect(validateActions(undefined)).toHaveLength(0);
    expect(validateActions("string")).toHaveLength(0);
    expect(validateActions({ ref: "1" })).toHaveLength(0);
  });

  it("joins a single-element list-of-strings arg", () => {
    const raw = [
      { ref: "1", text: "S2 Data", action: { type: "link", args: { page: "availability", missions: ["S2"] } } },
    ];
    const result = validateActions(raw);
    expect(result).toHaveLength(1);
    expect(result[0].action.args.missions).toBe("S2");
  });

  it("joins a multi-element list-of-strings arg with ','", () => {
    const raw = [
      { ref: "1", text: "S1+S2", action: { type: "link", args: { page: "availability", missions: ["S1", "S2"] } } },
    ];
    const result = validateActions(raw);
    expect(result).toHaveLength(1);
    expect(result[0].action.args.missions).toBe("S1,S2");
  });

  it("drops an action whose list arg contains a non-string element", () => {
    const raw = [
      { ref: "1", text: "Bad", action: { type: "link", args: { page: "availability", missions: ["S1", 2] } } },
    ];
    expect(validateActions(raw)).toHaveLength(0);
  });

  it("drops an action whose arg is an object", () => {
    const raw = [
      { ref: "1", text: "Bad", action: { type: "link", args: { page: "availability", missions: {} } } },
    ];
    expect(validateActions(raw)).toHaveLength(0);
  });

  it("omits an empty-array arg and keeps the action when page is present", () => {
    const raw = [
      { ref: "1", text: "No missions", action: { type: "link", args: { page: "availability", missions: [] } } },
    ];
    const result = validateActions(raw);
    expect(result).toHaveLength(1);
    expect(result[0].action.args).not.toHaveProperty("missions");
    expect(result[0].action.args.page).toBe("availability");
  });

  it("keeps good entries and drops bad ones in a mixed array", () => {
    const raw = [
      { ref: "1", text: "Good", action: { type: "link", args: { page: "home" } } },
      { text: "No ref", action: { type: "link", args: { page: "home" } } },
      { ref: "3", text: "a".repeat(201), action: { type: "link", args: { page: "home" } } },
      { ref: "4", text: "Bad type", action: { type: "tabular", args: { page: "home" } } },
      { ref: "5", text: "Also good", action: { type: "link", args: { page: "events" } } },
    ];
    const result = validateActions(raw);
    expect(result).toHaveLength(2);
    expect(result[0].ref).toBe("1");
    expect(result[1].ref).toBe("5");
  });
});

// ---------------------------------------------------------------------------
// 8. Render test: MarkdownContent with links map
// ---------------------------------------------------------------------------

describe("MarkdownContent — link rendering", () => {
  it("renders a senti-link as an anchor with the page path, no base path doubled", () => {
    const href = buildPageLink({ page: "availability", range_days: "7" });
    expect(href).not.toBeNull();
    const links = { "1": href };
    const text = `See [Open Availability](senti-link:1).`;
    const html = renderToStaticMarkup(createElement(MarkdownContent, { text, links }));
    // href must be the bare path (next/link adds base path at runtime)
    expect(html).toContain(`href="${href}"`);
    // Must not have been doubled (e.g. /sentiboard/frontend/sentiboard/frontend/...)
    if (href) {
      const doubled = href + href;
      expect(html).not.toContain(doubled);
    }
  });

  it("renders plain text (no link) when the links entry is null", () => {
    const links = { "1": null };
    const text = `See [Unknown page](senti-link:1).`;
    const html = renderToStaticMarkup(createElement(MarkdownContent, { text, links }));
    // No anchor element for the senti-link
    expect(html).not.toContain(`href="senti-link:`);
    expect(html).toContain("Unknown page");
  });
});

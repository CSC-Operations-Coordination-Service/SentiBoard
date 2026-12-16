import type { Segment, WidgetMarker, LinkAction } from "./types";
import { findMarkerCandidates, parseAttributes } from "./marker-syntax";
import { isDataId } from "./data-id";
import { logger } from "@/lib/log";

const log = logger("chat");

// Tag names the partner chatbot is expected to emit. Unknown tag names stay as literal text so
// they remain visible (the guide's "fails visibly" design for developer debugging). Known tag
// names that fail validation emit an invalid-marker segment and never leak raw XML to the user.
// "link" is intentionally absent: it is handled inline (never becomes a segment) and a marker
// with a missing/wrong-type action is silently dropped rather than showing a placeholder block.
const KNOWN_TAG_NAMES = new Set([
  "kpi", "tabular", "temporal-plot", "count-histogram", "gauge",
]);

/**
 * Escapes Markdown special characters in `text` so the string is rendered literally.
 * Covers all characters that remark/CommonMark treat as delimiters.
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\*_[\]()~`|#>!<]/g, "\\$&");
}

// Maximum length for text attributes (label, value, title, delta).
// The guide says "length-bounded" but gives no limit — 200 chars is a named assumption.
// See DECISIONS.md 2026-11-13.
export const TEXT_ATTR_MAX_LEN = 200;

function isKpiColor(
  v: string,
): v is "green" | "orange" | "red" | "blue" | "gray" {
  return (
    v === "green" || v === "orange" || v === "red" || v === "blue" || v === "gray"
  );
}

function isTextAttr(v: string): boolean {
  return v.length > 0 && v.length <= TEXT_ATTR_MAX_LEN;
}

// Returns the attribute value if present and non-empty, else null.
function req(attrs: Map<string, string>, name: string): string | null {
  const v = attrs.get(name);
  return v !== undefined && v.length > 0 ? v : null;
}

// Returns the attribute value if present, else undefined.
function opt(attrs: Map<string, string>, name: string): string | undefined {
  return attrs.get(name);
}

// Allowed attribute sets per tag form (contract v4: drawing config comes from /chat/data).
const ALLOWED_TABULAR = new Set(["data_id", "title"]);
const ALLOWED_TEMPORAL_PLOT = new Set([
  "data_id", "title", "event_data_id", "context_event_data_id",
]);
const ALLOWED_COUNT_HISTOGRAM = new Set(["data_id", "title"]);
const ALLOWED_GAUGE_DATA = new Set(["data_id", "title"]);
const ALLOWED_KPI_BROAD = new Set(["data_id", "title", "label", "value", "color", "delta"]);
const ALLOWED_KPI_DIRECT = new Set(["label", "value", "color", "delta"]);
const ALLOWED_GAUGE_DIRECT = new Set(["label", "value", "color", "delta"]);

// Returns the names of required attributes that are absent or empty.
// Used only after validateMarker already returned null, so this is diagnostic only.
function requiredMissing(tagName: string, attrs: Map<string, string>): string[] {
  const absent: string[] = [];
  const check = (name: string) => { if (!attrs.get(name)) absent.push(name); };
  switch (tagName) {
    case "tabular":
    case "temporal-plot":
    case "count-histogram":
    case "gauge":
      check("data_id");
      break;
    case "kpi": {
      if (!attrs.get("data_id")) {
        if (!attrs.get("label")) absent.push("label");
        if (!attrs.get("value")) absent.push("value");
      }
      break;
    }
  }
  return absent;
}

function hasUnknownAttrs(attrs: Map<string, string>, allowed: Set<string>): boolean {
  for (const name of attrs.keys()) {
    if (!allowed.has(name)) return true;
  }
  return false;
}

function validateMarker(tagName: string, attrs: Map<string, string>): WidgetMarker | null {
  switch (tagName) {
    case "tabular": {
      if (hasUnknownAttrs(attrs, ALLOWED_TABULAR)) return null;
      const data_id = req(attrs, "data_id");
      if (!data_id || !isDataId(data_id)) return null;
      const title = opt(attrs, "title");
      if (title !== undefined && !isTextAttr(title)) return null;
      return { kind: "tabular", data_id, ...(title !== undefined && { title }) };
    }

    case "temporal-plot": {
      if (hasUnknownAttrs(attrs, ALLOWED_TEMPORAL_PLOT)) return null;
      const data_id = req(attrs, "data_id");
      if (!data_id || !isDataId(data_id)) return null;
      const title = opt(attrs, "title");
      if (title !== undefined && !isTextAttr(title)) return null;
      const event_data_id = opt(attrs, "event_data_id");
      if (event_data_id !== undefined && !isDataId(event_data_id)) return null;
      const context_event_data_id = opt(attrs, "context_event_data_id");
      if (context_event_data_id !== undefined && !isDataId(context_event_data_id)) return null;
      return {
        kind: "temporal-plot",
        data_id,
        ...(title !== undefined && { title }),
        ...(event_data_id !== undefined && { event_data_id }),
        ...(context_event_data_id !== undefined && { context_event_data_id }),
      };
    }

    case "count-histogram": {
      if (hasUnknownAttrs(attrs, ALLOWED_COUNT_HISTOGRAM)) return null;
      const data_id = req(attrs, "data_id");
      if (!data_id || !isDataId(data_id)) return null;
      const title = opt(attrs, "title");
      if (title !== undefined && !isTextAttr(title)) return null;
      return { kind: "count-histogram", data_id, ...(title !== undefined && { title }) };
    }

    case "kpi": {
      if (hasUnknownAttrs(attrs, ALLOWED_KPI_BROAD)) return null;
      const hasDataId = attrs.has("data_id");
      const hasLabel = attrs.has("label");
      const hasValue = attrs.has("value");
      if (hasDataId && (hasLabel || hasValue)) return null;

      // kpi-artifact (<kpi data_id="…">) is deprecated in contract v4 (replaced by
      // <gauge data_id="…">). Emit invalid-marker so a placeholder is shown.
      if (hasDataId) return null;

      // Direct KPI: same form as <gauge label="…" value="…"> — keep for history compat.
      if (hasUnknownAttrs(attrs, ALLOWED_KPI_DIRECT)) return null;
      const label = req(attrs, "label");
      if (!label || !isTextAttr(label)) return null;
      const value = req(attrs, "value");
      if (!value || !isTextAttr(value)) return null;
      const color = opt(attrs, "color");
      if (color !== undefined && !isKpiColor(color)) return null;
      const delta = opt(attrs, "delta");
      if (delta !== undefined && !isTextAttr(delta)) return null;
      return {
        kind: "kpi-direct",
        label,
        value,
        ...(color !== undefined && { color }),
        ...(delta !== undefined && { delta }),
      };
    }

    case "gauge": {
      const hasDataId = attrs.has("data_id");

      if (hasDataId) {
        // gauge-from-data: fetches its value(s) from /chat/data?view=gauge.
        if (hasUnknownAttrs(attrs, ALLOWED_GAUGE_DATA)) return null;
        const data_id = req(attrs, "data_id");
        if (!data_id || !isDataId(data_id)) return null;
        const title = opt(attrs, "title");
        if (title !== undefined && !isTextAttr(title)) return null;
        return { kind: "gauge-data", data_id, ...(title !== undefined && { title }) };
      }

      // Direct gauge: label + numeric value rendered immediately, no fetch.
      if (hasUnknownAttrs(attrs, ALLOWED_GAUGE_DIRECT)) return null;
      const label = req(attrs, "label");
      if (!label || !isTextAttr(label)) return null;
      const rawValue = req(attrs, "value");
      if (!rawValue) return null;
      const numValue = Number(rawValue);
      if (!Number.isFinite(numValue) || numValue < 0 || numValue > 100) return null;
      const color = opt(attrs, "color");
      if (color !== undefined && !isKpiColor(color)) return null;
      const delta = opt(attrs, "delta");
      if (delta !== undefined && !isTextAttr(delta)) return null;
      return {
        kind: "kpi-direct",
        label,
        value: numValue.toFixed(1) + "%",
        ...(color !== undefined && { color }),
        ...(delta !== undefined && { delta }),
      };
    }

    default:
      return null;
  }
}

/**
 * Parses the assistant's raw `response` string into an ordered list of segments.
 * Each segment is either { kind: "markdown", text } or { kind: "widget", marker }.
 *
 * Segments appear in source order so widgets render in place (this differs from the
 * Streamlit reference client, which groups widgets by type — see DECISIONS.md 2026-11-13).
 *
 * Fail-closed: a malformed or unknown marker is never promoted to a widget; it stays as
 * plain markdown text so model errors remain visible. This function never throws.
 *
 * Adjacent markdown pieces merge into one segment; whitespace-only segments are dropped.
 * Math ($$…$$ or $…$) is left inside markdown segments for later KaTeX rendering.
 *
 * Link markers (<link ref="n" />) are replaced inline in the pending Markdown text using
 * `actions`. A valid ref with a link action becomes [escaped text](senti-link:<ref>).
 * A marker with no matching action or wrong attributes is silently dropped.
 */
export function parseResponse(raw: string, actions?: ReadonlyMap<string, LinkAction>): Segment[] {
  const candidates = findMarkerCandidates(raw);
  const segments: Segment[] = [];
  let pos = 0;
  let pending = "";

  function flushPending(): void {
    if (pending.trim() !== "") segments.push({ kind: "markdown", text: pending });
    pending = "";
  }

  for (const candidate of candidates) {
    pending += raw.slice(pos, candidate.start);

    const attrs = parseAttributes(candidate.rawAttrBody);

    if (candidate.tagName === "link") {
      // Inline: never becomes a segment. Valid ref with a link action → Markdown link token.
      // Any other case → silently dropped (nothing shown, surrounding text kept).
      const ref = attrs?.get("ref") ?? null;
      const onlyRef = attrs !== null && attrs.size === 1 && ref !== null;
      const linkAction = onlyRef && actions ? actions.get(ref!) ?? null : null;
      if (linkAction) {
        pending += `[${escapeMarkdown(linkAction.text)}](senti-link:${ref})`;
      }
      // else: drop the marker; pending text continues unchanged
      pos = candidate.end;
      continue;
    }

    const marker = attrs !== null ? validateMarker(candidate.tagName, attrs) : null;

    if (marker !== null) {
      flushPending();
      segments.push({ kind: "widget", marker });
    } else if (KNOWN_TAG_NAMES.has(candidate.tagName)) {
      // Known tag that failed validation: emit a placeholder segment so users never see raw XML.
      flushPending();
      const missing = attrs !== null ? requiredMissing(candidate.tagName, attrs) : [];
      segments.push({ kind: "invalid-marker", tag: candidate.tagName, missing });
      log.warn("invalid marker rejected", {
        tag: candidate.tagName,
        ...(missing.length && { missing }),
      });
    } else {
      // Unknown tag name: keep literal text in the markdown stream (guide "fails visibly").
      pending += raw.slice(candidate.start, candidate.end);
    }

    pos = candidate.end;
  }

  pending += raw.slice(pos);
  flushPending();

  return segments;
}

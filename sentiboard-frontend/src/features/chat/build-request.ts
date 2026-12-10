/* Pure request builders for the chat widget (contract v3, docs/design/chat-request-contract.md §1).
   No server-only imports, no browser APIs: safe in both environments. */

import { buildContextFilters } from "./context-filters";
import type { PageId } from "./page-context";

// ---------------------------------------------------------------------------
// Wire types
// ---------------------------------------------------------------------------

/** One message on the wire (contract v3 §1). */
export interface WireMessage {
  role: "user" | "assistant";
  content: string;
  /** The request_id from the chatbot's response to that assistant turn. Assistant only. */
  request_id?: string;
}

/** Page context on the wire (contract v3 §1).
 *  url and description are accepted from the client (the contract allows them) but are
 *  never produced by buildChatContext: the staging chatbot returns 422 for them. */
export interface WireContext {
  page_id: string;
  url?: string;
  description?: string;
  /** Present only when the page has filters to report. */
  filters?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Input type for buildRequestMessages
// ---------------------------------------------------------------------------

/** Minimum shape required from a widget Message to build a wire message. */
export interface MessageInput {
  role: "user" | "assistant";
  content: string;
  /** The request_id stored with an assistant turn. */
  requestId?: string;
}

// ---------------------------------------------------------------------------
// Contract page ids
// ---------------------------------------------------------------------------

/** Page ids the chatbot understands (contract v3 §1). */
const CONTRACT_PAGE_IDS = new Set<string>([
  "home",
  "availability",
  "events",
  "processors",
  "acquisitionsGlobe",
]);

/**
 * Returns the contract page_id for a route key:
 * - acquisitionsEarth → acquisitionsGlobe (both use the same params and chatbot page)
 * - pages outside the contract set → null (chatbot would ignore them anyway)
 * - null input → null
 */
function contractPageId(pageId: PageId | null): string | null {
  if (pageId === null) return null;
  const mapped = pageId === "acquisitionsEarth" ? "acquisitionsGlobe" : (pageId as string);
  return CONTRACT_PAGE_IDS.has(mapped) ? mapped : null;
}

// ---------------------------------------------------------------------------
// Pure builders
// ---------------------------------------------------------------------------

/**
 * Build the array of messages to send to the chatbot.
 * Assistant messages carry request_id when their requestId is set; user messages never do.
 * Content is passed through unchanged (markers included).
 */
export function buildRequestMessages(history: MessageInput[]): WireMessage[] {
  return history.map((m) => {
    if (m.role === "assistant" && m.requestId) {
      return { role: m.role, content: m.content, request_id: m.requestId };
    }
    return { role: m.role, content: m.content };
  });
}

/**
 * Build the page context to send with a chat request (contract v3 §1).
 * Returns null when the page is not in the contract's list; the caller must omit context in that case.
 *
 * @param pageId   route key from ROUTES (src/lib/routes.ts), or null for an unknown path
 * @param params   the page's current URL search params
 * @param now      the user's current time
 */
export function buildChatContext(
  pageId: PageId | null,
  params: URLSearchParams,
  now: Date,
): WireContext | null {
  const pid = contractPageId(pageId);
  if (pid === null) return null;

  // buildContextFilters handles both acquisitions cases in one branch; pass the original id.
  const effectiveId = (pageId === "acquisitionsEarth" ? "acquisitionsGlobe" : pageId) as PageId;
  const filters = buildContextFilters(effectiveId, params, now);

  const ctx: WireContext = { page_id: pid };
  if (Object.keys(filters).length > 0) ctx.filters = filters;
  return ctx;
}

/**
 * Remove request_id from every message.
 * Used in actions.ts when CHATBOT_SEND_REQUEST_ID is false.
 */
export function stripRequestIds<T extends { request_id?: string }>(
  messages: T[],
): Omit<T, "request_id">[] {
  return messages.map((m) => {
    const copy = { ...m } as Record<string, unknown>;
    delete copy.request_id;
    return copy as Omit<T, "request_id">;
  });
}

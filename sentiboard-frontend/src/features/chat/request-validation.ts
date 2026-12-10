/* Input validation for sendChatMessage, extracted into a plain module so Vitest can import it
   without the "use server" restriction that actions.ts carries.

   Validates the shapes that actions.ts accepts from the client; keeps the server action thin. */

import {
  MAX_CONTENT_CHARS,
  MAX_CONTEXT_BYTES,
  MAX_MESSAGES,
  MAX_PAGE_ID_CHARS,
} from "./limits";
import type { WireMessage, WireContext } from "./build-request";

export const REQUEST_ID_MAX = 200;

export const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function validMessages(v: unknown): v is WireMessage[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_MESSAGES) return false;
  const shapeOk = v.every((m) => {
    if (!isPlainObject(m)) return false;
    if (!(m.role === "user" || m.role === "assistant")) return false;
    if (
      typeof m.content !== "string" ||
      m.content.trim().length === 0 ||
      m.content.length > MAX_CONTENT_CHARS
    ) {
      return false;
    }
    if ("request_id" in m) {
      // request_id is allowed only on assistant messages, as a non-empty string ≤ 200 chars.
      if (m.role !== "assistant") return false;
      if (
        typeof m.request_id !== "string" ||
        m.request_id.length === 0 ||
        m.request_id.length > REQUEST_ID_MAX
      ) {
        return false;
      }
    }
    return Object.keys(m).every(
      (k) => k === "role" || k === "content" || k === "request_id",
    );
  });
  return shapeOk && v[v.length - 1].role === "user";
}

export function validContext(v: unknown): v is WireContext | null | undefined {
  if (v === null || v === undefined) return true;
  if (!isPlainObject(v)) return false;
  if (
    !Object.keys(v).every(
      (k) => k === "page_id" || k === "filters" || k === "url" || k === "description",
    )
  ) {
    return false;
  }
  const { page_id, filters, url, description } = v;
  if (page_id != null && (typeof page_id !== "string" || page_id.length > MAX_PAGE_ID_CHARS)) {
    return false;
  }
  if (filters !== undefined) {
    if (!isPlainObject(filters)) return false;
    if (!Object.values(filters).every((val) => typeof val === "string")) return false;
  }
  if (url != null && typeof url !== "string") return false;
  if (description != null && typeof description !== "string") return false;
  try {
    return new TextEncoder().encode(JSON.stringify(v)).length <= MAX_CONTEXT_BYTES;
  } catch {
    return false;
  }
}

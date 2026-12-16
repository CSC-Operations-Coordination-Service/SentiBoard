/* Validates the `actions` array from the chatbot response (contract v3 §2.1).
   Plain module — no "use server" — so Vitest can import it directly. */

import type { LinkAction } from "./types";

const REF_MAX = 200;
const TEXT_MAX = 200;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function validateEntry(raw: unknown): LinkAction | null {
  if (!isPlainObject(raw)) return null;

  const { ref, text, action } = raw;

  if (typeof ref !== "string" || ref.length === 0 || ref.length > REF_MAX) return null;
  if (typeof text !== "string" || text.length === 0) return null;
  // Replace line breaks with a single space; check length after.
  const cleanText = text.replace(/[\r\n]+/g, " ").trim();
  if (cleanText.length === 0 || cleanText.length > TEXT_MAX) return null;

  if (!isPlainObject(action)) return null;
  if (action.type !== "link") return null;

  if (!isPlainObject(action.args)) return null;
  if (typeof action.args.page !== "string" || action.args.page.length === 0) return null;

  const normalizedArgs: Record<string, string> = {};
  for (const [k, v] of Object.entries(action.args)) {
    if (typeof v === "string") {
      normalizedArgs[k] = v;
    } else if (Array.isArray(v)) {
      if (v.length === 0) continue; // empty array → omit the key
      if (!v.every((e) => typeof e === "string")) return null;
      normalizedArgs[k] = (v as string[]).join(",");
    } else {
      return null;
    }
  }

  return {
    ref,
    text: cleanText,
    action: { type: "link", args: normalizedArgs },
  };
}

/**
 * Validates the raw `actions` value from a chatbot response.
 * Invalid entries are dropped one by one; a bad entry never fails the whole answer.
 * Non-array input returns []. Duplicate refs: the first entry wins.
 */
export function validateActions(raw: unknown): LinkAction[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: LinkAction[] = [];
  for (const item of raw) {
    const action = validateEntry(item);
    if (action && !seen.has(action.ref)) {
      seen.add(action.ref);
      result.push(action);
    }
  }
  return result;
}

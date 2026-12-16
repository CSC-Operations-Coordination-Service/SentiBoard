"use server";

/* The only way the browser reaches the chatbot: a Server Action that checks the flag, validates
   the input (an action is a public endpoint, callable without the widget), forwards the
   conversation and page context to the chatbot, and returns a result that never throws.

   Logs carry the request id, model, duration and token totals, never the message text. */

import { ApiError } from "@/lib/api/client";
import { chatbotEnabled, chatbotUrl, chatbotSendRequestId } from "@/lib/chatbot/config";
import { postChat, type ChatMessage } from "@/lib/chatbot/client";
import { logger } from "@/lib/log";
import type { LinkAction } from "./types";
import type { WireMessage, WireContext } from "./build-request";
import { stripRequestIds } from "./build-request";
import { isPlainObject, validMessages, validContext } from "./request-validation";
import { validateActions } from "./response-validation";
import { isDataId } from "./data-id";
import { parseWidgetData, type WidgetData } from "./widget-data";

const log = logger("chat");

const DATA_TIMEOUT_MS = 15_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ChatInput {
  messages: WireMessage[];
  context?: WireContext | null;
}

export type ChatResult =
  | { ok: true; answer: string; requestId: string; actions: LinkAction[] }
  | { ok: false; kind: "disabled" | "invalid" | "unreachable" | "error" };

export type ChatDataResult =
  | { ok: true; kind: "widget-data"; data: WidgetData }
  | { ok: false; reason: "not_found" | "unavailable" | "invalid" | "disabled" };

/** Fetch the data payload behind a marker.  Returns, never throws.
 *  Logs data_id, status and duration; never row contents. */
export async function getChatData(
  dataId: string,
  requestId: string,
  view: string,
): Promise<ChatDataResult> {
  if (!chatbotEnabled()) return { ok: false, reason: "disabled" };
  if (!isDataId(dataId) || !UUID_RE.test(requestId)) {
    return { ok: false, reason: "invalid" };
  }

  const base = chatbotUrl();
  if (!base) return { ok: false, reason: "disabled" };

  const url = `${base}/chat/data/${dataId}?view=${encodeURIComponent(view)}&request_id=${encodeURIComponent(requestId)}`;
  const started = Date.now();

  let res: Response;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(DATA_TIMEOUT_MS),
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    log.warn("chat data fetch failed", {
      data_id: dataId,
      status: isTimeout ? "timeout" : "error",
      duration_ms: Date.now() - started,
    });
    return { ok: false, reason: "unavailable" };
  }

  log.info("chat data fetched", {
    data_id: dataId,
    status: res.status,
    duration_ms: Date.now() - started,
  });

  if (res.status === 404 || res.status === 422) return { ok: false, reason: "not_found" };
  if (!res.ok) return { ok: false, reason: "unavailable" };

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return { ok: false, reason: "invalid" };
  }

  const data = parseWidgetData(json, view);
  if (!data) return { ok: false, reason: "invalid" };
  return { ok: true, kind: "widget-data", data };
}

/** Send the conversation (last message = the new question) and the page context. */
export async function sendChatMessage(input: ChatInput): Promise<ChatResult> {
  if (!chatbotEnabled()) return { ok: false, kind: "disabled" };
  if (!isPlainObject(input) || !validMessages(input.messages) || !validContext(input.context)) {
    return { ok: false, kind: "invalid" };
  }

  const messages: ChatMessage[] = input.messages.map((m) => {
    if (m.role === "assistant" && m.request_id) {
      return { role: m.role, content: m.content, request_id: m.request_id };
    }
    return { role: m.role, content: m.content };
  });
  const toSend = chatbotSendRequestId() ? messages : stripRequestIds(messages);
  const started = Date.now();
  try {
    const res = await postChat({ messages: toSend, context: input.context ?? null });
    log.info("chat answered", {
      request_id: res.request_id,
      model: res.model_name,
      page_id: input.context?.page_id ?? null,
      messages: messages.length,
      tool_calls: res.tool_calls?.length ?? 0,
      input_tokens: res.token_usage?.input_tokens ?? null,
      output_tokens: res.token_usage?.output_tokens ?? null,
      duration_ms: Date.now() - started,
    });
    const rawActions = (res as unknown as Record<string, unknown>).actions;
    return {
      ok: true,
      answer: res.response,
      requestId: res.request_id,
      actions: validateActions(rawActions),
    };
  } catch (err) {
    log.warn("chat failed", { err, duration_ms: Date.now() - started });
    if (err instanceof ApiError && err.kind === "unreachable") {
      return { ok: false, kind: "unreachable" };
    }
    return { ok: false, kind: "error" };
  }
}

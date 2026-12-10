import { describe, it, expect } from "vitest";
import { buildRequestMessages, buildChatContext, stripRequestIds, type WireMessage } from "./build-request";

const NOW = new Date("2026-11-13T09:30:00Z");

// ---------------------------------------------------------------------------
// buildRequestMessages
// ---------------------------------------------------------------------------

describe("buildRequestMessages", () => {
  it("user message has no request_id", () => {
    const result = buildRequestMessages([{ role: "user", content: "hello" }]);
    expect(result[0]).toEqual({ role: "user", content: "hello" });
    expect(result[0]).not.toHaveProperty("request_id");
  });

  it("assistant message with requestId carries request_id", () => {
    const history = [
      { role: "user" as const, content: "q" },
      { role: "assistant" as const, content: "answer", requestId: "some-uuid" },
    ];
    expect(buildRequestMessages(history)[1]).toEqual({
      role: "assistant",
      content: "answer",
      request_id: "some-uuid",
    });
  });

  it("assistant message without requestId has no request_id", () => {
    const history = [
      { role: "user" as const, content: "q" },
      { role: "assistant" as const, content: "a" },
    ];
    const result = buildRequestMessages(history);
    expect(result[1]).toEqual({ role: "assistant", content: "a" });
    expect(result[1]).not.toHaveProperty("request_id");
  });

  it("content is passed through unchanged including markers", () => {
    const content = 'Answer with <tabular data_id="artifact_x" /> and <link ref="1" />';
    const result = buildRequestMessages([
      { role: "user" as const, content: "q" },
      { role: "assistant" as const, content, requestId: "id" },
    ]);
    expect(result[1].content).toBe(content);
  });

  it("mixed conversation preserves order, roles, and request_id only on assistant", () => {
    const history = [
      { role: "user" as const, content: "q1" },
      { role: "assistant" as const, content: "a1", requestId: "r1" },
      { role: "user" as const, content: "q2" },
      { role: "assistant" as const, content: "a2" }, // no requestId
      { role: "user" as const, content: "q3" },
    ];
    const result = buildRequestMessages(history);
    expect(result).toHaveLength(5);
    expect(result[0]).toEqual({ role: "user", content: "q1" });
    expect(result[1]).toEqual({ role: "assistant", content: "a1", request_id: "r1" });
    expect(result[2]).toEqual({ role: "user", content: "q2" });
    expect(result[3]).toEqual({ role: "assistant", content: "a2" });
    expect(result[4]).toEqual({ role: "user", content: "q3" });
  });

  it("empty history produces empty array", () => {
    expect(buildRequestMessages([])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// buildChatContext
// ---------------------------------------------------------------------------

describe("buildChatContext", () => {
  it("events page returns correct page_id and filters, without url or description", () => {
    const params = new URLSearchParams("year=2026&month=11");
    const ctx = buildChatContext("events", params, NOW);
    expect(ctx).not.toBeNull();
    expect(ctx!.page_id).toBe("events");
    expect(ctx!.filters).toMatchObject({ year: "2026", month: "11" });
    expect(ctx).not.toHaveProperty("url");
    expect(ctx).not.toHaveProperty("description");
  });

  it("acquisitionsEarth maps page_id to acquisitionsGlobe", () => {
    const ctx = buildChatContext("acquisitionsEarth", new URLSearchParams(), NOW);
    expect(ctx).not.toBeNull();
    expect(ctx!.page_id).toBe("acquisitionsGlobe");
  });

  it("acquisitionsGlobe keeps its page_id", () => {
    const ctx = buildChatContext("acquisitionsGlobe", new URLSearchParams(), NOW);
    expect(ctx!.page_id).toBe("acquisitionsGlobe");
  });

  it("both acquisitions variants produce the same filters for the same params", () => {
    const params = new URLSearchParams("satellite=S1A&day=2026-11-13");
    const earth = buildChatContext("acquisitionsEarth", params, NOW);
    const globe = buildChatContext("acquisitionsGlobe", params, NOW);
    expect(earth!.filters).toEqual(globe!.filters);
  });

  it("home page returns context without filters (omitted when empty)", () => {
    const ctx = buildChatContext("home", new URLSearchParams(), NOW);
    expect(ctx).not.toBeNull();
    expect(ctx!.page_id).toBe("home");
    expect(ctx).not.toHaveProperty("filters");
  });

  it("url and description are never present on any contract page", () => {
    for (const pid of ["home", "processors", "events", "availability", "acquisitionsGlobe"] as const) {
      const ctx = buildChatContext(pid, new URLSearchParams(), NOW);
      expect(ctx, `${pid} url`).not.toHaveProperty("url");
      expect(ctx, `${pid} description`).not.toHaveProperty("description");
    }
  });

  it("null pageId returns null", () => {
    expect(buildChatContext(null, new URLSearchParams(), NOW)).toBeNull();
  });

  it("news page (not in contract) returns null", () => {
    // news is a valid PageId but not in the contract's list
    expect(buildChatContext("news" as Parameters<typeof buildChatContext>[0], new URLSearchParams(), NOW)).toBeNull();
  });

  it("terms page returns null", () => {
    expect(buildChatContext("terms" as Parameters<typeof buildChatContext>[0], new URLSearchParams(), NOW)).toBeNull();
  });

  it("availability with preset range includes range_days in filters", () => {
    const params = new URLSearchParams("range=30");
    const ctx = buildChatContext("availability", params, NOW);
    expect(ctx!.filters).toMatchObject({ range_days: "30" });
  });

  it("processors with release includes it in filters", () => {
    const params = new URLSearchParams("release=abc%3AIPF-1");
    const ctx = buildChatContext("processors", params, NOW);
    expect(ctx!.filters!.release).toBe("abc:IPF-1");
  });

  it("events with selected event includes event in filters", () => {
    const params = new URLSearchParams("year=2026&month=7&event=50f59998_c164_11f1_bc43_0242ac110002");
    const ctx = buildChatContext("events", params, NOW);
    expect(ctx!.filters!.event).toBe("50f59998_c164_11f1_bc43_0242ac110002");
  });

  it("events with day includes day in filters", () => {
    const params = new URLSearchParams("year=2026&month=11&day=2026-11-03");
    const ctx = buildChatContext("events", params, NOW);
    expect(ctx!.filters!.day).toBe("2026-11-03");
  });
});

// ---------------------------------------------------------------------------
// stripRequestIds
// ---------------------------------------------------------------------------

describe("stripRequestIds", () => {
  it("removes request_id from assistant messages", () => {
    const messages = [
      { role: "user" as const, content: "q" },
      { role: "assistant" as const, content: "a", request_id: "some-uuid" },
    ];
    const result = stripRequestIds(messages);
    expect(result[1]).not.toHaveProperty("request_id");
    expect(result[1]).toEqual({ role: "assistant", content: "a" });
  });

  it("leaves messages without request_id unchanged", () => {
    const messages: WireMessage[] = [
      { role: "user", content: "q" },
      { role: "assistant", content: "a" },
    ];
    const result = stripRequestIds(messages);
    expect(result).toEqual(messages);
  });

  it("keeps role and content, nothing else carries over", () => {
    const messages = [
      { role: "assistant" as const, content: "answer", request_id: "id-1" },
    ];
    const result = stripRequestIds(messages);
    expect(result[0]).toEqual({ role: "assistant", content: "answer" });
  });

  it("empty array returns empty array", () => {
    expect(stripRequestIds([])).toEqual([]);
  });
});

import { describe, it, expect } from "vitest";
import { validMessages, validContext, REQUEST_ID_MAX } from "./request-validation";
import { MAX_CONTENT_CHARS, MAX_MESSAGES } from "./limits";

// ---------------------------------------------------------------------------
// validMessages
// ---------------------------------------------------------------------------

const user = { role: "user" as const, content: "hello" };
const assistant = { role: "assistant" as const, content: "answer" };

describe("validMessages — basic rules", () => {
  it("accepts a single user message", () => {
    expect(validMessages([user])).toBe(true);
  });

  it("requires the last message to be from the user", () => {
    expect(validMessages([user, assistant])).toBe(false);
    expect(validMessages([user, assistant, user])).toBe(true);
  });

  it("rejects an empty array", () => {
    expect(validMessages([])).toBe(false);
  });

  it("rejects more than MAX_MESSAGES messages", () => {
    const many = Array.from({ length: MAX_MESSAGES + 1 }, () => user);
    expect(validMessages(many)).toBe(false);
  });

  it("rejects an empty message", () => {
    expect(validMessages([{ role: "user", content: "   " }])).toBe(false);
  });

  it("rejects a message exceeding MAX_CONTENT_CHARS", () => {
    expect(validMessages([{ role: "user", content: "x".repeat(MAX_CONTENT_CHARS + 1) }])).toBe(false);
  });

  it("rejects unknown role", () => {
    expect(validMessages([{ role: "system", content: "x" }])).toBe(false);
  });

  it("rejects extra unknown field", () => {
    expect(validMessages([{ ...user, name: "y" }])).toBe(false);
  });
});

describe("validMessages — request_id on assistant messages", () => {
  it("accepts assistant message with valid request_id", () => {
    const msg = { ...assistant, request_id: "some-valid-id" };
    expect(validMessages([msg, user])).toBe(true);
  });

  it("accepts assistant message without request_id", () => {
    expect(validMessages([assistant, user])).toBe(true);
  });

  it("rejects request_id on a user message", () => {
    expect(validMessages([{ ...user, request_id: "x" }])).toBe(false);
  });

  it("rejects empty request_id on assistant", () => {
    expect(validMessages([{ ...assistant, request_id: "" }, user])).toBe(false);
  });

  it("rejects request_id longer than REQUEST_ID_MAX", () => {
    expect(validMessages([{ ...assistant, request_id: "x".repeat(REQUEST_ID_MAX + 1) }, user])).toBe(false);
  });

  it("accepts request_id of exactly REQUEST_ID_MAX characters", () => {
    expect(validMessages([{ ...assistant, request_id: "x".repeat(REQUEST_ID_MAX) }, user])).toBe(true);
  });

  it("accepts a conversation with multiple assistant turns carrying request_id", () => {
    const history = [
      user,
      { ...assistant, request_id: "id-1" },
      user,
      { ...assistant, request_id: "id-2" },
      user,
    ];
    expect(validMessages(history)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// validContext
// ---------------------------------------------------------------------------

describe("validContext — allowed values", () => {
  it("accepts null", () => {
    expect(validContext(null)).toBe(true);
  });

  it("accepts undefined", () => {
    expect(validContext(undefined)).toBe(true);
  });

  it("accepts context with page_id only", () => {
    expect(validContext({ page_id: "events" })).toBe(true);
  });

  it("accepts context with url and description", () => {
    expect(validContext({ page_id: "events", url: "https://x.test/events", description: "" })).toBe(true);
  });

  it("accepts context with string filters", () => {
    expect(validContext({ page_id: "availability", filters: { range_days: "7", missions: "S1,S2" } })).toBe(true);
  });

  it("accepts context without filters (omitted)", () => {
    expect(validContext({ page_id: "home" })).toBe(true);
  });
});

describe("validContext — rejected values", () => {
  it("rejects context with selection (not an allowed key)", () => {
    expect(validContext({ page_id: "events", selection: null })).toBe(false);
  });

  it("rejects context with an unknown extra field", () => {
    expect(validContext({ page_id: "events", session_id: "x" })).toBe(false);
  });

  it("rejects non-string filter value (number)", () => {
    expect(validContext({ filters: { count: 42 } })).toBe(false);
  });

  it("rejects non-string filter value (array)", () => {
    expect(validContext({ filters: { items: ["a", "b"] } })).toBe(false);
  });

  it("rejects non-string filter value (null)", () => {
    expect(validContext({ filters: { key: null } })).toBe(false);
  });

  it("rejects array filters", () => {
    expect(validContext({ filters: [] })).toBe(false);
  });

  it("rejects non-string page_id", () => {
    expect(validContext({ page_id: 5 })).toBe(false);
  });

  it("rejects non-string url", () => {
    expect(validContext({ url: 42 })).toBe(false);
  });

  it("rejects non-string description", () => {
    expect(validContext({ description: true })).toBe(false);
  });
});

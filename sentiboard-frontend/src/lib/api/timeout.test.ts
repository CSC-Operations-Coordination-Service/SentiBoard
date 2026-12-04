import { describe, expect, it } from "vitest";
import { parseTimeoutMs } from "./timeout";

describe("parseTimeoutMs", () => {
  it("returns 10_000 when undefined", () => {
    expect(parseTimeoutMs(undefined)).toBe(10_000);
  });

  it("returns 10_000 when empty string", () => {
    expect(parseTimeoutMs("")).toBe(10_000);
  });

  it("returns 10_000 when whitespace only", () => {
    expect(parseTimeoutMs("   ")).toBe(10_000);
  });

  it("returns the value for a valid positive integer", () => {
    expect(parseTimeoutMs("30000")).toBe(30_000);
  });

  it("returns 10_000 for zero", () => {
    expect(parseTimeoutMs("0")).toBe(10_000);
  });

  it("returns 10_000 for a negative integer", () => {
    expect(parseTimeoutMs("-1")).toBe(10_000);
  });

  it("returns 10_000 for a float string", () => {
    expect(parseTimeoutMs("1.5")).toBe(10_000);
  });

  it("returns 10_000 for a non-numeric string", () => {
    expect(parseTimeoutMs("abc")).toBe(10_000);
  });
});

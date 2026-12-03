import { describe, it, expect } from "vitest";
import { buildPageLink } from "./page-link";

describe("buildPageLink", () => {
  it("drops unknown pages", () => {
    expect(buildPageLink({ page: "nope" })).toBeNull();
  });

  it("builds a custom availability range with positive missions", () => {
    const url = buildPageLink({ page: "availability", missions: "S2", from: "2026-07-01", to: "2026-07-07" });
    const q = new URL(url!, "http://x").searchParams;
    expect(q.get("range")).toBe("custom");
    expect(q.get("from")).toBe("2026-07-01");
    expect(q.get("missionsOff")).toBe("S1,S3,S5P");
  });

  it("uses lowercase missions on processors and adds the base path", () => {
    expect(buildPageLink({ page: "processors", mission: "S2", range: "1y" }, "/sentiboard"))
      .toBe("/sentiboard/processors?mission=s2&range=1y");
  });

  it("links home with no params", () => {
    expect(buildPageLink({ page: "home" })).toBe("/");
  });

  it("builds /news with no query string", () => {
    expect(buildPageLink({ page: "news" })).toBe("/news");
  });

  it("builds /news with a base path and no query string", () => {
    expect(buildPageLink({ page: "news" }, "/sentiboard")).toBe("/sentiboard/news");
  });
});

describe("buildPageLink — events day", () => {
  it("valid day sets day, year, and month derived from it", () => {
    const url = buildPageLink({ page: "events", day: "2023-04-10" })!;
    const q = new URL(url, "http://x").searchParams;
    expect(q.get("day")).toBe("2023-04-10");
    expect(q.get("year")).toBe("2023");
    expect(q.get("month")).toBe("4");
  });

  it("impossible day is silently dropped; year/month attrs still used", () => {
    const url = buildPageLink({ page: "events", day: "2026-02-30", year: "2026", month: "2" })!;
    const q = new URL(url, "http://x").searchParams;
    expect(q.has("day")).toBe(false);
    expect(q.get("year")).toBe("2026");
    expect(q.get("month")).toBe("2");
  });

  it("valid day overrides year/month attrs", () => {
    const url = buildPageLink({ page: "events", day: "2023-04-10", year: "2026", month: "11" })!;
    const q = new URL(url, "http://x").searchParams;
    expect(q.get("day")).toBe("2023-04-10");
    expect(q.get("year")).toBe("2023");
    expect(q.get("month")).toBe("4");
  });

  it("day with event: both appear in the URL", () => {
    const url = buildPageLink({ page: "events", day: "2023-04-10", event: "ANO-42" })!;
    const q = new URL(url, "http://x").searchParams;
    expect(q.get("day")).toBe("2023-04-10");
    expect(q.get("event")).toBe("ANO-42");
  });
});
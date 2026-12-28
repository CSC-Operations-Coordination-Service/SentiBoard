import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRESENTATION_VIEW,
  parsePresentationView,
  presentationViewHref,
  presentationViewParams,
} from "./url-state";

function params(init: Record<string, string>) {
  return new URLSearchParams(init);
}

describe("parsePresentationView", () => {
  it("returns defaults when no params", () => {
    expect(parsePresentationView(params({}))).toEqual(DEFAULT_PRESENTATION_VIEW);
  });

  it("parses a single known satellite", () => {
    const v = parsePresentationView(params({ satellite: "S1A" }));
    expect(v.satellites).toEqual(["S1A"]);
  });

  it("parses multiple known satellites", () => {
    const v = parsePresentationView(params({ satellite: "S1A,S2A,S3A" }));
    expect(v.satellites).toEqual(["S1A", "S2A", "S3A"]);
  });

  it("drops unknown satellite ids silently", () => {
    const v = parsePresentationView(params({ satellite: "S1A,BOGUS,S2A" }));
    expect(v.satellites).toEqual(["S1A", "S2A"]);
  });

  it("returns null satellites if all ids are unknown", () => {
    const v = parsePresentationView(params({ satellite: "BOGUS,FAKE" }));
    expect(v.satellites).toBeNull();
  });

  it("sets autoRotate=false when param is '0'", () => {
    const v = parsePresentationView(params({ autoRotate: "0" }));
    expect(v.autoRotate).toBe(false);
  });

  it("keeps autoRotate=true for any value other than '0'", () => {
    expect(parsePresentationView(params({ autoRotate: "1" })).autoRotate).toBe(true);
    expect(parsePresentationView(params({ autoRotate: "true" })).autoRotate).toBe(true);
  });

  it("sets stats=false when param is '0'", () => {
    const v = parsePresentationView(params({ stats: "0" }));
    expect(v.stats).toBe(false);
  });

  it("round-trips through params and back", () => {
    const original = { satellites: ["S1A", "S2B"], autoRotate: false, stats: false };
    const p = presentationViewParams(original);
    const parsed = parsePresentationView(p);
    expect(parsed).toEqual(original);
  });
});

describe("presentationViewHref", () => {
  it("omits query string for defaults", () => {
    expect(presentationViewHref(DEFAULT_PRESENTATION_VIEW)).toBe("/presentation");
  });

  it("includes satellite param when set", () => {
    const href = presentationViewHref({ satellites: ["S2A"], autoRotate: true, stats: true });
    expect(href).toBe("/presentation?satellite=S2A");
  });

  it("includes autoRotate=0 when false", () => {
    const href = presentationViewHref({ satellites: null, autoRotate: false, stats: true });
    expect(href).toBe("/presentation?autoRotate=0");
  });

  it("respects custom basePath for BASE_PATH prefix", () => {
    const href = presentationViewHref(DEFAULT_PRESENTATION_VIEW, "/sentiboard/frontend/presentation");
    expect(href).toBe("/sentiboard/frontend/presentation");
  });
});

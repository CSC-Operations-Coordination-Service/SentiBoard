import { describe, it, expect } from "vitest";
import { matomoScript } from "./matomo";

describe("matomoScript", () => {
  it("requireConsent appears before trackPageView", () => {
    const script = matomoScript("https://analytics.example.eu/", "42");
    const reqIdx = script.indexOf("requireConsent");
    const tpvIdx = script.indexOf("trackPageView");
    expect(reqIdx).toBeGreaterThan(-1);
    expect(tpvIdx).toBeGreaterThan(-1);
    expect(reqIdx).toBeLessThan(tpvIdx);
  });

  it("url and siteId appear JSON-escaped in the output", () => {
    const url = 'https://analytics.example.eu/"test"/';
    const siteId = 'site"42"';
    const script = matomoScript(url, siteId);
    expect(script).toContain(JSON.stringify(url));
    expect(script).toContain(JSON.stringify(siteId));
  });

  it("storage key read is inside try/catch", () => {
    const script = matomoScript("https://analytics.example.eu/", "1");
    const tryIdx = script.indexOf("try{");
    const catchIdx = script.indexOf("}catch(e){}");
    const keyIdx = script.indexOf('"cookie-consent"');
    expect(tryIdx).toBeGreaterThan(-1);
    expect(catchIdx).toBeGreaterThan(-1);
    expect(keyIdx).toBeGreaterThan(tryIdx);
    expect(keyIdx).toBeLessThan(catchIdx);
  });
});

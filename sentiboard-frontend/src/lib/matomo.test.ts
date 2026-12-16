import { describe, it, expect } from "vitest";
import { matomoCommands, normalizeUrl } from "./matomo";

describe("normalizeUrl", () => {
  it("adds a trailing slash when missing", () => {
    expect(normalizeUrl("https://analytics.example.eu")).toBe("https://analytics.example.eu/");
  });

  it("does not double the slash when already present", () => {
    expect(normalizeUrl("https://analytics.example.eu/")).toBe("https://analytics.example.eu/");
  });
});

describe("matomoCommands", () => {
  it("requireConsent appears before trackPageView", () => {
    const { commands } = matomoCommands("https://analytics.example.eu/", "42", null);
    const reqIdx = commands.findIndex((c) => c[0] === "requireConsent");
    const tpvIdx = commands.findIndex((c) => c[0] === "trackPageView");
    expect(reqIdx).toBeGreaterThan(-1);
    expect(tpvIdx).toBeGreaterThan(-1);
    expect(reqIdx).toBeLessThan(tpvIdx);
  });

  it("includes rememberConsentGiven when storedChoice is 'accepted'", () => {
    const { commands } = matomoCommands("https://analytics.example.eu/", "42", "accepted");
    expect(commands.some((c) => c[0] === "rememberConsentGiven")).toBe(true);
  });

  it("omits rememberConsentGiven when storedChoice is 'refused'", () => {
    const { commands } = matomoCommands("https://analytics.example.eu/", "42", "refused");
    expect(commands.some((c) => c[0] === "rememberConsentGiven")).toBe(false);
  });

  it("omits rememberConsentGiven when storedChoice is null", () => {
    const { commands } = matomoCommands("https://analytics.example.eu/", "42", null);
    expect(commands.some((c) => c[0] === "rememberConsentGiven")).toBe(false);
  });

  it("setTrackerUrl uses the normalised base URL with matomo.php appended", () => {
    const { commands } = matomoCommands("https://analytics.example.eu", "42", null);
    const cmd = commands.find((c) => c[0] === "setTrackerUrl");
    expect(cmd).toBeDefined();
    expect(cmd![1]).toBe("https://analytics.example.eu/matomo.php");
  });

  it("setSiteId carries the siteId value", () => {
    const { commands } = matomoCommands("https://analytics.example.eu/", "site-42", null);
    const cmd = commands.find((c) => c[0] === "setSiteId");
    expect(cmd).toBeDefined();
    expect(cmd![1]).toBe("site-42");
  });

  it("scriptUrl is the normalised base URL with matomo.js appended", () => {
    const { scriptUrl } = matomoCommands("https://analytics.example.eu", "1", null);
    expect(scriptUrl).toBe("https://analytics.example.eu/matomo.js");
  });

  it("URL without trailing slash is normalised before building tracker/script URLs", () => {
    const { commands, scriptUrl } = matomoCommands("https://analytics.example.eu", "1", null);
    const tracker = commands.find((c) => c[0] === "setTrackerUrl")![1];
    expect(tracker).not.toContain("//matomo");
    expect(scriptUrl).not.toContain("//matomo");
  });
});

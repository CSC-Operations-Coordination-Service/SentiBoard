import { describe, it, expect, vi, afterEach } from "vitest";
import {
  parseConsent,
  readConsent,
  writeConsent,
  paqCommandsFor,
  optoutState,
} from "./consent";

const TEXTS = {
  statusOptedIn: "Opted in",
  statusOptedOut: "Opted out",
  accept: "I accept cookies",
  refuse: "I refuse cookies",
};

// ---------------------------------------------------------------------------
// parseConsent
// ---------------------------------------------------------------------------
describe("parseConsent", () => {
  it('returns "accepted" for "accepted"', () => {
    expect(parseConsent("accepted")).toBe("accepted");
  });

  it('returns "refused" for "refused"', () => {
    expect(parseConsent("refused")).toBe("refused");
  });

  it("returns null for null", () => {
    expect(parseConsent(null)).toBeNull();
  });

  it("returns null for an unrecognised string", () => {
    expect(parseConsent("yes")).toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(parseConsent("")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// readConsent / writeConsent — using a fake localStorage
// ---------------------------------------------------------------------------
function makeFakeStorage(initial: Record<string, string> = {}) {
  const store = { ...initial };
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] ?? null,
  };
}

describe("readConsent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns "accepted" when stored', () => {
    vi.stubGlobal("localStorage", makeFakeStorage({ "cookie-consent": "accepted" }));
    expect(readConsent()).toBe("accepted");
  });

  it('returns "refused" when stored', () => {
    vi.stubGlobal("localStorage", makeFakeStorage({ "cookie-consent": "refused" }));
    expect(readConsent()).toBe("refused");
  });

  it("returns null when key is absent", () => {
    vi.stubGlobal("localStorage", makeFakeStorage());
    expect(readConsent()).toBeNull();
  });

  it("returns null when stored value is unrecognised", () => {
    vi.stubGlobal("localStorage", makeFakeStorage({ "cookie-consent": "maybe" }));
    expect(readConsent()).toBeNull();
  });

  it("returns null when localStorage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    expect(readConsent()).toBeNull();
  });

  it("returns null when localStorage is undefined", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readConsent()).toBeNull();
  });
});

describe("writeConsent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes "accepted" to the storage key', () => {
    const storage = makeFakeStorage();
    vi.stubGlobal("localStorage", storage);
    writeConsent("accepted");
    expect(storage.getItem("cookie-consent")).toBe("accepted");
  });

  it('writes "refused" to the storage key', () => {
    const storage = makeFakeStorage();
    vi.stubGlobal("localStorage", storage);
    writeConsent("refused");
    expect(storage.getItem("cookie-consent")).toBe("refused");
  });

  it("does not throw when localStorage throws", () => {
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(() => writeConsent("accepted")).not.toThrow();
  });

  it("does not throw when localStorage is undefined", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(() => writeConsent("refused")).not.toThrow();
  });

  it('dispatches "cookie-consent-change" on window after writing', () => {
    const storage = makeFakeStorage();
    vi.stubGlobal("localStorage", storage);
    const dispatched: Event[] = [];
    vi.stubGlobal("window", { dispatchEvent: (e: Event) => dispatched.push(e) });
    writeConsent("accepted");
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].type).toBe("cookie-consent-change");
  });

  it("does not throw when window.dispatchEvent throws", () => {
    const storage = makeFakeStorage();
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", { dispatchEvent: () => { throw new Error("blocked"); } });
    expect(() => writeConsent("accepted")).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// paqCommandsFor
// ---------------------------------------------------------------------------
describe("paqCommandsFor", () => {
  it('returns [["rememberConsentGiven"]] for "accepted"', () => {
    expect(paqCommandsFor("accepted")).toEqual([["rememberConsentGiven"]]);
  });

  it('returns [["forgetConsentGiven"], ["deleteCookies"]] for "refused"', () => {
    expect(paqCommandsFor("refused")).toEqual([
      ["forgetConsentGiven"],
      ["deleteCookies"],
    ]);
  });
});

// ---------------------------------------------------------------------------
// optoutState
// ---------------------------------------------------------------------------
describe("optoutState", () => {
  it('returns opted-in state for "accepted"', () => {
    const result = optoutState("accepted", TEXTS);
    expect(result.optedIn).toBe(true);
    expect(result.statusText).toBe("Opted in");
    expect(result.actionLabel).toBe("I refuse cookies");
    expect(result.actionChoice).toBe("refused");
  });

  it('returns opted-out state for "refused"', () => {
    const result = optoutState("refused", TEXTS);
    expect(result.optedIn).toBe(false);
    expect(result.statusText).toBe("Opted out");
    expect(result.actionLabel).toBe("I accept cookies");
    expect(result.actionChoice).toBe("accepted");
  });

  it("treats null as refused", () => {
    const result = optoutState(null, TEXTS);
    expect(result.optedIn).toBe(false);
    expect(result.statusText).toBe("Opted out");
    expect(result.actionLabel).toBe("I accept cookies");
    expect(result.actionChoice).toBe("accepted");
  });

  it("statusText is exactly the given string, no extra words", () => {
    const customTexts = {
      statusOptedIn: "YES",
      statusOptedOut: "NO",
      accept: "Accept",
      refuse: "Refuse",
    };
    expect(optoutState("accepted", customTexts).statusText).toBe("YES");
    expect(optoutState("refused", customTexts).statusText).toBe("NO");
    expect(optoutState(null, customTexts).statusText).toBe("NO");
  });
});

export type Consent = "accepted" | "refused" | null;

export const STORAGE_KEY = "cookie-consent";

export function parseConsent(raw: string | null): Consent {
  if (raw === "accepted" || raw === "refused") return raw;
  return null;
}

export function readConsent(): Consent {
  try {
    if (typeof localStorage === "undefined") return null;
    return parseConsent(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeConsent(choice: "accepted" | "refused"): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, choice);
    try {
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new Event("cookie-consent-change"));
      }
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

export function paqCommandsFor(choice: "accepted" | "refused"): [string][] {
  if (choice === "accepted") return [["rememberConsentGiven"]];
  return [["forgetConsentGiven"], ["deleteCookies"]];
}

export interface OptoutState {
  optedIn: boolean;
  statusText: string;
  actionLabel: string;
  actionChoice: "accepted" | "refused";
}

export function optoutState(
  choice: Consent,
  texts: {
    statusOptedIn: string;
    statusOptedOut: string;
    accept: string;
    refuse: string;
  },
): OptoutState {
  if (choice === "accepted") {
    return {
      optedIn: true,
      statusText: texts.statusOptedIn,
      actionLabel: texts.refuse,
      actionChoice: "refused",
    };
  }
  return {
    optedIn: false,
    statusText: texts.statusOptedOut,
    actionLabel: texts.accept,
    actionChoice: "accepted",
  };
}

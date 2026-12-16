export interface MatomoSetup {
  commands: string[][];
  scriptUrl: string;
}

export function normalizeUrl(url: string): string {
  return url.endsWith("/") ? url : url + "/";
}

export function matomoCommands(
  url: string,
  siteId: string,
  storedChoice: string | null,
): MatomoSetup {
  const base = normalizeUrl(url);
  const commands: string[][] = [["requireConsent"]];
  if (storedChoice === "accepted") commands.push(["rememberConsentGiven"]);
  commands.push(
    ["trackPageView"],
    ["enableLinkTracking"],
    ["setTrackerUrl", base + "matomo.php"],
    ["setSiteId", siteId],
  );
  return { commands, scriptUrl: base + "matomo.js" };
}

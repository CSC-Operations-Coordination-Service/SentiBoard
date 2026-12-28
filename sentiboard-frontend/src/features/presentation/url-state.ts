/* Filter and navigation state of the Presentation page, as URL search params.

     satellite   comma-separated unit ids to show, e.g. "S1A,S2A"
                 absent = all satellites shown
                 follows acquisitions/url-state.ts naming; extends to multi-select
     autoRotate  "0" to stop the Earth's slow spin; absent or any other value = enabled
     stats       "0" to hide the Key Figures slot; absent or any other value = shown

   Defaults are left out of the URL; unknown satellite ids are silently dropped. */

import { ALL_SATELLITES } from "@/lib/missions";
import { type ParamSource, reader } from "@/lib/url-params";

export const PRESENTATION_PATH = "/presentation";

export interface PresentationView {
  /** Unit ids to show, or null meaning "all". */
  satellites: string[] | null;
  autoRotate: boolean;
  stats: boolean;
}

export const DEFAULT_PRESENTATION_VIEW: PresentationView = {
  satellites: null,
  autoRotate: true,
  stats: true,
};

const ALL_SATELLITE_SET = new Set(ALL_SATELLITES);

export function parsePresentationView(src: ParamSource): PresentationView {
  const get = reader(src);

  const satRaw = get("satellite");
  let satellites: string[] | null = null;
  if (satRaw) {
    const ids = satRaw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => ALL_SATELLITE_SET.has(s));
    satellites = ids.length > 0 ? ids : null;
  }

  const autoRotate = get("autoRotate") !== "0";
  const stats = get("stats") !== "0";

  return { satellites, autoRotate, stats };
}

export function presentationViewParams(view: PresentationView): URLSearchParams {
  const p = new URLSearchParams();
  if (view.satellites !== null) p.set("satellite", view.satellites.join(","));
  if (!view.autoRotate) p.set("autoRotate", "0");
  if (!view.stats) p.set("stats", "0");
  return p;
}

export function presentationViewHref(
  view: PresentationView,
  basePath = PRESENTATION_PATH,
): string {
  const qs = presentationViewParams(view).toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

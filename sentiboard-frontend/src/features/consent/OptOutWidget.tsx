"use client";

import { useState, useEffect } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { readConsent, writeConsent, paqCommandsFor, optoutState } from "@/lib/consent";
import type { OptoutState } from "@/lib/consent";
import content from "@/features/legal/content/cookie-banner.content.json";
import uiJson from "@/features/legal/content/legal-ui.strings.json";
import s from "@/features/legal/legal.module.css";

const texts = { statusOptedIn: content.optout.statusOptedIn, statusOptedOut: content.optout.statusOptedOut };
const ui = uiJson.strings;

export default function OptOutWidget({ middleText }: { middleText: string }) {
  const hydrated = useHydrated();
  // Always initialise with null so server and first client render are identical.
  // The mount effect below reads the real choice from localStorage.
  const [state, setState] = useState<OptoutState>(() => optoutState(null, texts));

  useEffect(() => {
    function sync() {
      setState(optoutState(readConsent(), texts));
    }
    sync();
    window.addEventListener("cookie-consent-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("cookie-consent-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const newChoice = e.target.checked ? "refused" : "accepted";
    writeConsent(newChoice);
    if (
      typeof window !== "undefined" &&
      window._paq &&
      typeof window._paq.push === "function"
    ) {
      for (const cmd of paqCommandsFor(newChoice)) {
        window._paq.push(cmd);
      }
    }
    setState(optoutState(newChoice, texts));
  }

  const hiddenStyle = !hydrated ? { visibility: "hidden" as const } : undefined;

  return (
    <div className={s.optout}>
      <div className={s.optRow}>
        {/* Left column: status label + coloured-dot status line */}
        <div
          className={s.optStatusCol}
          aria-hidden={!hydrated || undefined}
          style={hiddenStyle}
        >
          <small>{ui.optStatusLabel}</small>
          <div
            className={`${s.optStatus}${!state.optedIn ? " " + s.optOut : ""}`}
            role="status"
            aria-live="polite"
          >
            <i />
            <span>{state.statusText}</span>
          </div>
        </div>

        {/* Right column: middleText label (server-rendered) + toggle switch */}
        <div className={s.optSwitchCol}>
          <small>{middleText}</small>
          <label className={s.switch} style={hiddenStyle}>
            <input
              type="checkbox"
              checked={!state.optedIn}
              onChange={handleChange}
              disabled={!hydrated}
            />
            <span className={s.trk} />
            <span>{ui.optSwitchLabel}</span>
          </label>
        </div>
      </div>

      {/* Note — always in DOM so height is reserved; invisible before hydration */}
      <p className={s.optNote} style={hiddenStyle}>
        {state.optedIn ? ui.optNoteOptedIn : ui.optNoteOptedOut}
      </p>
    </div>
  );
}

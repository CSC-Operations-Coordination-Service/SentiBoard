"use client";

import { useState, useEffect } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { readConsent, writeConsent, paqCommandsFor, optoutState } from "@/lib/consent";
import type { OptoutState } from "@/lib/consent";
import content from "@/features/legal/content/cookie-banner.content.json";

const texts = content.optout;

export default function OptOutWidget({ middleText }: { middleText: string }) {
  const hydrated = useHydrated();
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

  function handleClick() {
    const { actionChoice } = state;
    writeConsent(actionChoice);
    if (
      typeof window !== "undefined" &&
      window._paq &&
      typeof window._paq.push === "function"
    ) {
      for (const cmd of paqCommandsFor(actionChoice)) {
        window._paq.push(cmd);
      }
    }
    setState(optoutState(actionChoice, texts));
  }

  return (
    <>
      <p>{middleText}</p>
      {hydrated && (
        <div className="cookie-toggle">
          <span className={`status${state.optedIn ? "" : " off"}`}>
            <b>{state.statusText}</b>
          </span>
          <div className="actions">
            <button className="btn" onClick={handleClick}>
              {state.actionLabel}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

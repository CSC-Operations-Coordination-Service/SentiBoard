"use client";

import { useEffect } from "react";
import { STORAGE_KEY } from "@/lib/consent";
import { matomoCommands } from "@/lib/matomo";

export default function MatomoClient({ url, siteId }: { url: string; siteId: string }) {
  useEffect(() => {
    // Guard against React Strict Mode double-invocation in dev: skip if _paq already exists.
    if (window._paq) return;

    let storedChoice: string | null = null;
    try {
      storedChoice = localStorage.getItem(STORAGE_KEY);
    } catch {}

    const { commands, scriptUrl } = matomoCommands(url, siteId, storedChoice);

    // _paq must be a real array so matomo.js can read queued commands by index during its init.
    // The Window["_paq"] type uses the shared push interface; cast is safe here.
    const paq = [] as unknown as NonNullable<Window["_paq"]>;
    window._paq = paq;
    for (const cmd of commands) paq.push(cmd as unknown[]);

    const g = document.createElement("script");
    g.async = true;
    g.src = scriptUrl;
    document.head.appendChild(g);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

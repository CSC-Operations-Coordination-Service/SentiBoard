"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { readConsent, writeConsent, paqCommandsFor } from "@/lib/consent";
import { ROUTES } from "@/lib/routes";
import content from "@/features/legal/content/cookie-banner.content.json";

const { messageBefore, linkText, messageAfter, allow, deny } = content.banner;

export default function CookieBanner() {
  const hydrated = useHydrated();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    function onConsentChange() {
      if (readConsent() !== null) setVisible(false);
    }
    window.addEventListener("cookie-consent-change", onConsentChange);
    return () => {
      window.removeEventListener("cookie-consent-change", onConsentChange);
    };
  }, []);

  if (!hydrated || !visible || readConsent() !== null) return null;

  function handleChoice(choice: "accepted" | "refused") {
    writeConsent(choice);
    if (typeof window !== "undefined" && window._paq && typeof window._paq.push === "function") {
      for (const cmd of paqCommandsFor(choice)) {
        window._paq.push(cmd);
      }
    }
    setVisible(false);
  }

  return (
    <div className="cookie-banner" role="region" aria-labelledby="cookie-banner-desc">
      <p className="cookie-banner-msg" id="cookie-banner-desc">
        {messageBefore}{" "}
        <Link href={ROUTES.cookies.path}>{linkText}</Link>{" "}
        {messageAfter}
      </p>
      <div className="cookie-banner-actions">
        <button
          className="btn primary"
          onClick={() => handleChoice("accepted")}
          aria-describedby="cookie-banner-desc"
        >
          {allow}
        </button>
        <button
          className="btn"
          onClick={() => handleChoice("refused")}
          aria-describedby="cookie-banner-desc"
        >
          {deny}
        </button>
      </div>
    </div>
  );
}

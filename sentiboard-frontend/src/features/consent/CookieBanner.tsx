"use client";

import Link from "next/link";
import { useState, useEffect, useRef, useCallback } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { readConsent, writeConsent, paqCommandsFor, STORAGE_KEY } from "@/lib/consent";
import { ROUTES } from "@/lib/routes";
import content from "@/features/legal/content/cookie-banner.content.json";
import s from "./consent.module.css";

const { messageBefore, linkText, messageAfter, allow, deny } = content.banner;

export default function CookieBanner() {
  const hydrated = useHydrated();
  const [visible, setVisible] = useState(true);
  const [show, setShow] = useState(false);
  const roRef = useRef<ResizeObserver | null>(null);

  // Callback ref: fires with the element when it mounts and with null when it unmounts.
  // Using a callback ref instead of useRef + useEffect([]) because the ResizeObserver
  // useEffect with [] ran after the first render, when the guard returned null and
  // bannerRef.current was still null, so the observer was never attached.
  const setRef = useCallback((el: HTMLDivElement | null) => {
    if (roRef.current) {
      roRef.current.disconnect();
      roRef.current = null;
    }
    if (!el) {
      document.body.style.removeProperty("--cc-h");
      return;
    }
    document.body.style.setProperty("--cc-h", el.offsetHeight + "px");
    const ro = new ResizeObserver(() => {
      document.body.style.setProperty("--cc-h", el.offsetHeight + "px");
    });
    ro.observe(el);
    roRef.current = ro;
  }, []);

  useEffect(() => {
    function onConsentChange() {
      if (readConsent() !== null) setVisible(false);
    }
    function onStorage(e: StorageEvent) {
      if (e.key !== null && e.key !== STORAGE_KEY) return;
      if (readConsent() !== null) setVisible(false);
    }
    window.addEventListener("cookie-consent-change", onConsentChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("cookie-consent-change", onConsentChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Double-rAF slide-in: both ids stored so both are cancelled if the component
  // unmounts before the animation fires (a return inside a rAF callback does nothing).
  useEffect(() => {
    let r2: number;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setShow(true));
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, []);


  // Add cc-open only once the banner is visually shown (slide-in has started).
  useEffect(() => {
    if (!show) return;
    document.body.classList.add("cc-open");
    return () => document.body.classList.remove("cc-open");
  }, [show]);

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
    <div
      ref={setRef}
      className={`${s.cc}${show ? ` ${s.ccShow}` : ""}`}
      role="region"
      aria-labelledby="cc-desc"
    >
      <div className={s.ccIn}>
        <div className={s.ccIco} aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5" />
            <path d="M8.5 8.5v.01M16 15.5v.01M12 12v.01M11 17v.01M7 14v.01" />
          </svg>
        </div>
        <p className={s.ccMsg} id="cc-desc">
          {messageBefore}{" "}
          <Link href={ROUTES.cookies.path} className={s.ccLink}>
            {linkText}
          </Link>{" "}
          {messageAfter}
        </p>
        <div className={s.ccBtns}>
          <button
            className={`${s.ccBtn} ${s.primary}`}
            onClick={() => handleChoice("accepted")}
            aria-describedby="cc-desc"
          >
            {allow}
          </button>
          <button
            className={`${s.ccBtn} ${s.ghost}`}
            onClick={() => handleChoice("refused")}
            aria-describedby="cc-desc"
          >
            {deny}
          </button>
        </div>
      </div>
    </div>
  );
}

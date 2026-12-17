"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function MatomoPageTracker() {
  const pathname = usePathname();
  const prevRef = useRef(pathname);

  useEffect(() => {
    if (pathname === prevRef.current) return;
    prevRef.current = pathname;
    if (typeof window === "undefined" || !window._paq || typeof window._paq.push !== "function") return;

    const paq = window._paq;
    const start = Date.now();
    const id = setInterval(() => {
      if (document.title !== "" || Date.now() - start >= 1000) {
        clearInterval(id);
        paq.push(["setCustomUrl", window.location.href]);
        paq.push(["setDocumentTitle", document.title]);
        paq.push(["trackPageView"]);
      }
    }, 50);

    return () => clearInterval(id);
  }, [pathname]);

  return null;
}

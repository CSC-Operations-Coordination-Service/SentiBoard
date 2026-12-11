"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function MatomoPageTracker() {
  const pathname = usePathname();
  const prevRef = useRef(pathname);

  useEffect(() => {
    if (pathname === prevRef.current) return;
    prevRef.current = pathname;
    if (typeof window === "undefined" || !window._paq) return;
    window._paq.push(["setCustomUrl", window.location.href]);
    window._paq.push(["setDocumentTitle", document.title]);
    window._paq.push(["trackPageView"]);
  }, [pathname]);

  return null;
}

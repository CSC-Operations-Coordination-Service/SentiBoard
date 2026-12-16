"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { ROUTES } from "@/lib/routes";

function useSamePageClick(path: string) {
  const p = usePathname();
  if (p !== path) return undefined;
  return (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    window.scrollTo({ top: 0, behavior });
    // Remove any #hash without adding a history entry; keep the base path.
    history.replaceState(window.history.state, "", window.location.pathname);
  };
}

export default function FooterLegalLinks() {
  const p = usePathname();
  const onTermsClick = useSamePageClick(ROUTES.terms.path);
  const onCookiesClick = useSamePageClick(ROUTES.cookies.path);
  return (
    <>
      <Link
        href={ROUTES.terms.path}
        aria-current={p === ROUTES.terms.path ? "page" : undefined}
        onClick={onTermsClick}
      >
        Terms &amp; Conditions
      </Link>
      <span className="divider" aria-hidden="true" />
      <Link
        href={ROUTES.cookies.path}
        aria-current={p === ROUTES.cookies.path ? "page" : undefined}
        onClick={onCookiesClick}
      >
        Cookie Notice
      </Link>
    </>
  );
}

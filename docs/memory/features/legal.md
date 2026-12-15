State: IMPLEMENTED — PR into develop pending review (2026-12-15)

# Legal pages (Terms & Conditions, Cookie Notice)

Public pages at `/terms-conditions` and `/cookie-notice`, styled after the DEVOCS-311 mock-ups.
Content rendered from approved JSON files in `src/features/legal/content/` by `LegalSections.tsx`
(section cards with anchors) and `LegalToc.tsx` (sticky table of contents). Text was not rewritten.

Code:
- `sentiboard-frontend/src/app/terms-conditions/page.tsx`
- `sentiboard-frontend/src/app/cookie-notice/page.tsx`
- `sentiboard-frontend/src/features/legal/` — `LegalSections.tsx`, `LegalToc.tsx`,
  `legal.module.css`, `splitText.ts` + `splitText.test.ts`, `content/*.json`
- `sentiboard-frontend/src/features/consent/` — `CookieBanner.tsx`, `OptOutWidget.tsx`,
  `consent.module.css`
- `sentiboard-frontend/src/lib/consent.ts`, `src/lib/matomo.ts`

Cookie consent: stored in localStorage key `"cookie-consent"` (`"accepted"`/`"refused"`, same as
the legacy app) via `src/lib/consent.ts`. `CookieBanner` and `OptOutWidget` stay in sync through
the window event `"cookie-consent-change"`. The chat button sits above the banner at all widths.

Matomo: `src/lib/matomo.ts` loads with `requireConsent`; active only when `NEXT_PUBLIC_MATOMO_URL`
and `NEXT_PUBLIC_MATOMO_SITE_ID` are set at build time. `MatomoPageTracker` tracks client-side
navigation. The `requireConsent` approach is PENDING team confirmation (see DECISIONS.md).

308 redirects: `/terms-conditions.html` → `/terms-conditions`, `/cookie-notice.html` →
`/cookie-notice` (in `next.config.ts`).

Footer: legal links rendered by `src/components/FooterLegalLinks.tsx`, included in every page via
`src/components/Footer.tsx`.

Verified (2026-12-15, branch `feature/DEVOCS-311-missing-legal-pages`): ESLint 0 errors, `tsc
--noEmit` clean, 819/819 tests, `pnpm build` clean. Browser-checked on a
`BASE_PATH=/sentiboard/frontend` standalone build: both pages render, TOC links scroll correctly,
banner accepts/refuses and persists, opt-out widget toggles consent, chat button stays above the
banner at 375 px, redirects from `.html` URLs work, no 404s.

Open: see HANDOFF.md, "Legal pages and cookie consent — open points".

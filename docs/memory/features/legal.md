State: IN_PROGRESS

# Legal pages (Terms & Conditions, Cookie Notice)

Public pages at `/terms-conditions` and `/cookie-notice`. Content comes from JSON files in
`sentiboard-frontend/src/features/legal/content/` (approved text, rendered by `LegalContent.tsx`).
Legacy `/terms-conditions.html` and `/cookie-notice.html` redirect there (308).

Code: `sentiboard-frontend/src/app/terms-conditions/`,
`sentiboard-frontend/src/app/cookie-notice/`,
`sentiboard-frontend/src/features/legal/`.

Cookie consent is managed by `src/lib/consent.ts` (localStorage key `"cookie-consent"`,
`"accepted"`/`"refused"`, same as the legacy app). Matomo (`src/lib/matomo.ts`) loads with
`requireConsent`, only when `NEXT_PUBLIC_MATOMO_URL` and `NEXT_PUBLIC_MATOMO_SITE_ID` are set at
build time. `MatomoPageTracker` tracks client-side navigation. `CookieBanner` and `OptOutWidget`
stay in sync through the window event `"cookie-consent-change"`.

Open: see HANDOFF.md, "Legal pages and cookie consent — open points".

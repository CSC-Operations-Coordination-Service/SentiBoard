# State

Last updated: 2026-11-17 (branch `feature/DEVOCS-219-acquisitions-backend`, not committed yet).

## Frontend (`sentiboard-frontend/`)

- Scaffolded with `create-next-app` 16.4.2: Next.js 16.4.2, now 16.4.5 (App Router, Turbopack, Cache Components
  and Partial Prefetching on), React 19.3.0, TypeScript 5.9, ESLint 9, pnpm 12.14.0 (via corepack).
- **First vertical slice ported** from the Vite prototype (`~/work/SentiBoard/design/react-mockups`):
  - App shell: nav, footer, dark/light theme without a flash, Noto Sans via `next/font/local`, the
    prototype's global styles (verbatim).
  - Processors page at `/processors` with real backend data — see [features/processors.md](features/processors.md).
  - Legacy `/processors-viewer.html` and `/processors-viewer` redirect there with 308.
  - `sitemap.xml` (ported pages only), `robots.txt` (disallow-all unless `ALLOW_INDEXING=true`).
- **Second vertical slice ported** (2026-10-22, branch `feature/DEVOCS-219-events`):
  - Events & Anomalies page at `/events` with real backend data — see [features/events.md](features/events.md).
  - Legacy `/events.html` redirects there with 308.
- **Third vertical slice ported** (2026-10-27, branch `feature/DEVOCS-219-home`):
  - Home page at `/` — hero video, module panels, FAQ, live news bar — see [features/home.md](features/home.md).
  - Legacy `/index.html` and `/index` redirect there with 308.
- Remaining pages (acquisitions ×2) are
  "coming soon" placeholders (noindex, not in the sitemap).
- **Legal pages and cookie consent (DEVOCS-311, 2026-12-15, branch `feature/DEVOCS-311-missing-legal-pages`):** `/terms-conditions` and `/cookie-notice` ported and styled after the DEVOCS-311 mock-ups. Text from approved JSON files in `src/features/legal/content/`, rendered by `LegalSections.tsx` (section cards with anchors) and `LegalToc.tsx` (sticky TOC). `CookieBanner` and `OptOutWidget` in `src/features/consent/`; consent stored in localStorage key `"cookie-consent"` (`"accepted"`/`"refused"`) via `src/lib/consent.ts`; `CookieBanner` and `OptOutWidget` stay in sync through `"cookie-consent-change"`. Chat button sits above the banner at all widths. Matomo (`src/lib/matomo.ts`) loads with `requireConsent`, only when `NEXT_PUBLIC_MATOMO_URL` and `NEXT_PUBLIC_MATOMO_SITE_ID` are set at build time; `MatomoPageTracker` tracks client-side navigation. 308 redirects from `.html` URLs. Footer legal links via `FooterLegalLinks.tsx`. Verified: ESLint, tsc, 819/819 tests, build, and browser check on a `BASE_PATH=/sentiboard/frontend` standalone build.
- **Acquisitions — Slice 2 done (Session 2, 2026-11-09, branch `feature/DEVOCS-219-acquisitions`):**
  Globe engine: `ThreeEarth.tsx` (paused prop + forceContextLoss), `dayNightEarth.ts`,
  `stylizedEarth.ts`, `land.ts`, `AcquisitionsGlobe.tsx` (both looks, zoom controls, drag/wheel/key
  interaction, IntersectionObserver off-screen pause, useSyncExternalStore ⌘/Ctrl label).
  Earth textures in `public/assets/globe/`. Both routes now render the globe client-side via
  `next/dynamic({ ssr: false })`. 418 tests pass. Build clean.
- **Acquisitions — Slice 3 done + Session 4 bug fixes (2026-11-10, branch `feature/DEVOCS-219-acquisitions`):**
  Datatake overlays + simulation clock (Session 3), then four visual bug fixes (Session 4).
  New files: `acqGeometry.ts` (orbital mechanics + `buildFootprintFill` + `FILL_R`/`OUTLINE_R`),
  `acqGeometry.test.ts` (460 tests total: 24 geometry + 18 fill-mesh across 3 swath sizes).
  `AcquisitionsGlobe.tsx`: simbar, overlay badges (DOM-ref driven), footprint fills via
  `buildFootprintFill` (quad-strip, slerp for > 500 km, indexed BufferGeometry, renderOrder
  14+idx/18+idx), `THREE.Line` outline at OUTLINE_R, `SpaceBackdrop page={-1}`.
  `mock-data.ts`: `getMockData` returns raw `RawAcqSpec[]`; `resolveMockTimes(specs, nowMs, dayMs)`
  resolves offsets against NOW and filters `minutesFromMidnight >= 0`. Both page components
  (`acquisitions-globe-earth`, `acquisitions-globe`) call `resolveMockTimes` after `connection()`
  then `adaptAcquisitions`. `data.ts` returns `{ rawSpecs, stations }` (not adapted).
  acq-globe.module.css: simbar, .overlayBadges, badge classes.
  460/460 tests pass. Lint + build clean (both routes PPR ◐).
- **Acquisitions — Slice 4 done (2026-11-10, branch `feature/DEVOCS-219-acquisitions`):**
  Filter toolbar + KPI row wired to URL state.
  `AcquisitionsGlobe.tsx`: `useSearchParams` + `parseAcqView` → `view`; three-tier filter cascade
  (`satFilteredDatatakes` → `satDayDatatakes` → `filteredDatatakes`; `dropdownDatatakes` = sat+day+search);
  KPI row (`kpiStats`); toolbar with Satellite / Day / Datatake dropdowns and Search; all 49 px tall;
  in-flow class-driven animation (`.fdropOpen` → `grid-template-rows: 1fr` + `visibility: visible`);
  navigate via `history.pushState`; Monday-first calendar (`leadBlanks=(dow+6)%7`), only days with
  datatakes are `<button>`; stale params treated as absent, never URL-replaced from effect;
  visibility effect `[scene, prepared, filteredDatatakes, ...]` toggles `.visible` on
  `footprintMeshesRef` without rebuilding geometry; `filteredUnitsRef` hides satellite dots/trails
  in the rAF loop; single document Escape handler (no canvas Escape); outside-click handler.
  acq-globe.module.css: KPIs, toolbar, dropdowns, calendar, search + responsive breakpoints.
  460/460 tests pass. Lint + build clean (both routes PPR ◐).
- **Acquisitions — Slice 5 done (2026-11-10, branch `feature/DEVOCS-219-acquisitions`):**
  Datatake detail panel + selection flow.
  New: `DatatakePanel.tsx` (eyebrow, ID, pill, completeness KPI, sensing/missing, 15 record rows).
  `AcquisitionsGlobe.tsx`: selection = `?datatake=` URL param via `navigateRef`; `displayedDtk` with
  460 ms fade-out; stable refs (`navigateRef`, `urlViewRef`, `filteredDatatakesRef`) synced via
  `useLayoutEffect` (placed before keyboard effect in source order, React Compiler compliant); extended
  document keydown (`[`/`]` cycle, `Enter` play/pause, `Escape` chain); fly-to with
  out-first zoom when switching while zoom > 1.6; `fitZoom`+`geoDistRad` helpers; globe picking via
  `THREE.Raycaster` in `onPointerUp`; `⌖` deselects when selected; footprint pulse in rAF (0.34–0.52
  selected, 0.14 others when any selected, 0.24 default); selected satellite: white dot + 70% trail +
  dashed `aheadTrail`; outline opacity corrected to 1.0; trail corrected to white.
  acq-globe.module.css: `.sideCol` (820 ms cubic-bezier expand), `.dtkRail`, `.dtkBlock` + `@keyframes
  acqIn`, panel typography + record rows; < 980 px panel drops below globe; reduced-motion.
  460/460 tests pass. Lint + build clean (both routes PPR ◐).
- **Acquisitions — Slice 7 done (2026-11-10, branch `feature/DEVOCS-219-acquisitions`): ready for PR.**
  `mock-data.ts` deleted. `stations.ts` added with the 5 real Copernicus ground stations. `data.ts` returns empty stub `{ datatakes: [], stations: COPERNICUS_STATIONS }`. Both page components simplified (no `resolveMockTimes`, no early-return). `AcquisitionsGlobe.tsx`: `simDayMs2` duplicate removed; `navigate` function removed (all 6 inline call sites now use `navigateRef.current`); empty-state message shown when datatakes empty. 468/468 tests. ESLint + tsc + build clean (both routes PPR ◐).
- **Acquisitions — Session 6b: Slice 6 audit fixes (2026-11-10, branch `feature/DEVOCS-219-acquisitions`):**
  F1 `kpiStats`: `acquiredPct` now counts `status !== "Failed"` (not `comp !== 0`); `failedCount`
  stays `comp === 0`. 468/468 tests (8 new kpiStats tests added).
  F2 `handleReady`: `console.warn` → `log.warn` via `logger("acquisitions-globe")` from `@/lib/log`.
  F3 reduced-motion: `.fdropBody` and `.fdropInner` added to the block.
  F4 panel KPI layout: `.dtkKpi` horizontal (flex baseline, gap 22px); `.dtkAside` inside `.dtkKpi`;
  note below as `<p>`. F5 record rows: 15 rows matching the mock-up, "NA" for missing fields.
  F6 close button: SVG X icon, `border: 0; background: none`.
  F7 simbar: span shows `YYYY-MM-DD HH:MM:SSZ`; `<small>SIMULATION TIME</small>` (static).
  F8 station Three.js: cap/ring/link all `0x00e5ff`; cap opacity 0.06, ring 0.28, link 0.75
  dashSize 0.006 gapSize 0.006. F9 `.acqRecord > div:last-child` bottom border. F10 `.dtkId`
  font-size `clamp(25px, 2.6vw, 36px)`. F11 scrub track 5px white thumb.
  ESLint disables at AcquisitionsGlobe.tsx:427 and :1172-1178 confirmed real — kept in place.
  Slice 7 items noted below in HANDOFF.md. 468/468 tests. Lint + build clean (both routes PPR ◐).
- **Data Availability — real data wired (2026-11-17):** `getDatatakes(dayKey)` reads `GET /datatake/`
  in ≤ 31-day slices; real ACQ/PUB on the card; degraded notice. 574/574 tests, lint, type-check,
  build clean; checked in headless Chromium against the OER dev backend. Since 2026-12-03 it loads
  only the 7-day blocks the selected range touches (`getDatatakes(from, to)`, `url-state.ts viewDataRange`, cached per block); a wider range
  goes through `router.push` (DECISIONS.md 2026-12-03).
- **Acquisitions — real data wired (2026-11-17, branch `feature/DEVOCS-219-acquisitions-backend`):**
  `data.ts` reads `GET /datatake/`, `/acquisition-pass/`, `/orbit/`; `adapter.ts` places each
  datatake from its satellite's TLE (SGP4, `satellite.js` 7.1.0, server-side only), names its
  downlink station, maps statuses; degraded notice on backend failure. 559/559 tests, lint,
  type-check, build clean (both routes PPR ◐, no satellite.js in `.next/static`). Verified end to end
  (headless Chromium) against the new backend on a throwaway OpenSearch 2.19.1 seeded with the
  MAAS-CDS templates and sample `cds-*` documents, live Celestrak. **Not verified against real
  `cds-*` data** — see HANDOFF.md.
- **Next.js 16.4.2 → 16.4.5** (PR #58 on `develop`, 2026-11-17), with `eslint-config-next`: fixes
  GHSA-mfr8-8qww-v76h (moderate; `'use cache'` called through `unstable_cache()`, which the app never
  uses). Lint, type-check, 559/559 tests, build clean; build no longer warns.
- Verified on 2026-10-21: `pnpm install`, `pnpm lint`, `pnpm type-check`, `pnpm build` pass;
  `pnpm dev` and `pnpm start` serve the pages; behaviour checks listed in the feature file.
- Automated tests: `pnpm test` (Vitest, 418 tests as of 2026-11-09), runnable with no backend and no network.
- **Observability (2026-11-04):** structured JSON server logs (`src/lib/log.ts`), `onRequestError`
  logging, opt-in OpenTelemetry traces + Node runtime metrics over OTLP
  (`src/instrumentation*.ts`). Fixed a jsdom memory leak in the release-notes sanitizer that
  crashed the deployed container (DECISIONS.md 2026-11-04).
- **Assistant (chatbot widget) added (2026-11-13, branch `feature/chatbot-widget`):** floating
  chat on every page behind `CHATBOT_ENABLED`, proxied server-side to the SERCO OpenSearch Chatbot,
  with page context (URL, time, effective filters, selection) on every message — see
  [features/chatbot.md](features/chatbot.md). 537/537 tests, lint, type-check, build clean; verified
  in headless Chromium against the live chatbot (2026-11-13, re-verified 2026-11-16). Merged to `develop`.

## Backend (`sentiboard-backend/`)

- FastAPI + OpenSearch, flat layout (see ARCHITECTURE.md § Backend). Generated CRUD routers for
  Sentiboard's own indices (`/anomaly/`, `/news/`, `/instantmessage/`, `/processor/`) and probes.
  Since 2026-11-26 the indices are `senti-anomaly`, `senti-news`, `senti-instantmessage` and
  `ocs-processor` (DECISIONS.md); the routes kept their names.
- **Read-only MAAS-CDS routes (2026-11-17):** `GET /datatake/`, `/acquisition-pass/`, `/orbit/`
  (layered: `domain/`, `application/`, `infrastructure/`, `interface/`). Completeness and status are a
  faithful port of the legacy rules: 0 mismatches against the legacy functions run on 8000 random
  inputs (one-off check, not in the test suite); 120/120 backend tests (`python -m pytest`).
  **Fix 2026-11-17:** S2 per-level aggregates (`L1B_local_percentage`, `L1C_…`, `L2A_…`) were
  counted as products (prefix tested without the suffix), dragging S2 publication down (93 of 100
  real S2 datatakes wrong). Since the fix, the legacy functions and the port agree on **all 330
  datatakes of the production sample** (one-off check on real documents).
- Contract copy `sentiboard-frontend/api/openapi.json` regenerated from the app on 2026-11-17.
- **ESA acquisition plans (2026-11-24):** `collector/acquisition-plans.json` (maas-collector
  SimpleHttp `links` mode, PR `feature/simplehttp-links`) collects the S1/S2 plan KML files into
  `senti-footprint` (one document per datatake, footprint `geo_shape`), journal in
  `senti-collector-journal`. Run by hand on dev 2026-11-24 (5609 plans, files from 2026-11-16 on).
  `GET /acquisition-plan/` serves them (GeoJSON footprint); checked on the local copy of the plans.
  129/129 backend tests.
  **Deployed on OER (checked 2026-12-02):** Swarm service `senti-collector_collector`
  (`maas-collector:sha-da8ece7`) ran 2026-12-01 (journal `last_collect_date`), 8241 plans in
  `senti-footprint`; `sentiboard_backend` `sha-0002b11` answers
  `/sentiboard/backend/acquisition-plan/` with plans and footprints (Traefik `ingress_traefik`, port
  80, PathPrefix `/sentiboard/backend`; from a Swarm node call `127.0.0.1`, `localhost` resolves to
  `::1` and hangs).
- **Places (2026-12-03, DEVOCS-287 branch):** `senti-geo-place` (countries and cities from Natural
  Earth, `geometry` geo_shape) loaded by `load_geo_places.py`; lets a search intersect the plan
  footprints with a country or city by id (`indexed_shape`). Local only so far. 132/132 tests.

## Memory tooling

- `pnpm memory:check` does **not** exist: there is no root `package.json` (see HANDOFF.md).

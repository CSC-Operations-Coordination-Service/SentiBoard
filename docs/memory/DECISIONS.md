# Decisions

Newest last. Each entry: context, decision, consequences. Add an entry before breaking a rule in
AGENTS.md §3.

## 2026-10-21 — Clean URLs; every legacy URL gets a permanent 308 redirect

**Context.** Legacy pages were served as `/<name>.html` (often also `/<name>`), e.g.
`/processors-viewer.html`. AGENTS.md §3.6 requires parity of public URLs unless recorded here.
**Decision.** New pages use clean URLs without `.html` (`/processors`). **General rule for all
future pages:** each legacy URL of a ported page (both the `.html` and the bare form, when legacy
served both) gets a permanent **308** redirect to the new URL in `next.config.ts` `redirects()`.
Query strings pass through. Canonicals, sitemap and Open Graph URLs use the new URL.
**Consequences.** Old links and search results keep working; search engines transfer the URL.
Applied so far: `/processors-viewer.html`, `/processors-viewer` → `/processors`.

## 2026-10-21 — Backend types: openapi-typescript from a committed contract copy

**Decision.** `sentiboard-frontend/api/openapi.json` is a committed copy of the backend contract;
`openapi-typescript` (7.13) generates `src/lib/api/schema.d.ts` from it (`pnpm gen:api`, also run by
`postinstall`). `pnpm gen:api:refresh` downloads `/openapi.json` from `BACKEND_URL` (default
`http://localhost:8000`) first. The generated file is not committed (AGENTS.md §9: no generated
artefacts); contract changes show up as diffs of `openapi.json`.
**Consequences.** A contract change is a deliberate commit; type errors surface in `pnpm type-check`.

## 2026-10-21 — Current-baseline rule lives in the Processors adapter

**Context.** The feed has no status field. It rarely closes superseded releases with a
`validity_end_date`: per the prototype adapter's own note (2026-10-21), 155 of 228 records had no
end date and S3_OL1 alone had 21 open releases, so "no end date" would mark most of a lane current.
**Decision.** On each processor lane (one IPF key), the current baseline is the release valid at
`now` (`validity_start_date ≤ now` and `validity_end_date` null or after `now`) that came into force
most recently; none if no release is valid. Implemented once, in
`features/processors/adapter.ts` → `currentBaselineIndex`; nothing else decides it. `now` is the
time the data was fetched (cached up to 300 s).
**Consequences.** Should the backend ever expose a status, replace the rule there, not in UI code.

## 2026-10-21 — Release notes are sanitized on the server only

**Context.** `release_notes` is raw HTML pasted from Word, Confluence and Jira (inline styles,
`<o:p>`, Jira UI fragments).
**Decision.** `src/lib/sanitize-html.ts` (the prototype's sanitizer, unchanged in logic) runs on the
server on one jsdom window: structure recovered from `white-space: pre` and plain text, then
DOMPurify with an allowlist of content tags and only `href`, `title`, `start`, `colspan`, `rowspan`
(links get `target="_blank" rel="noopener noreferrer"`), then empty shells removed. The module and
everything importing it import `"server-only"`. The adapter sends the browser sanitized HTML, once
per feed record, and a precomputed tooltip line.
**Consequences.** jsdom/DOMPurify never reach a client bundle (build fails if imported client-side;
bundle scanned). Sanitizing is server CPU: ~7 s on a cold cache for 228 records (see HANDOFF.md).

## 2026-10-21 — Server/client split and URL state

**Decision.** Pages are Server Components that fetch through server-only modules and pass plain
data to small client components. Interactive state lives in the URL (one parse/serialise module
per page); client components change it with `history.pushState`/`replaceState` (no server round
trip). Every control is also a plain link or GET form, so pages work without JavaScript; the server
renders a no-JS fallback for browser-only widgets (Processors: the release list), hidden via
`html.js`. Browser-only libraries load with `next/dynamic({ ssr: false })` inside client components.

## 2026-10-21 — Processors data cached 300 s

**Decision.** `GET /processor/` (fetched, adapted and sanitized) is cached with `"use cache"` +
`cacheLife({ stale: 300, revalidate: 300, expire: 3600 })` and tag `processors`.
**Consequences.** **A new release may take up to 5 minutes to appear** (stale-while-revalidate: the
first request after 300 s still gets the old data and triggers the refresh). Failures are never
cached. The legacy app cached the upstream feed for 1 hour.

## 2026-10-21 — Pages whose primary content must work without JavaScript render as one document

**Context.** With Cache Components, request-time data normally streams in behind a `<Suspense>`
fallback. Streamed content arrives in a hidden element that an inline script swaps in, so without
JavaScript the visitor stays on the fallback (only HTML-limited bots get a complete document).
**Decision.** `/processors` awaits its (cached) data at the top of the page, with no Suspense
boundary, and sets `export const instant = false` to opt out of the static-shell check. The HTML
response is complete. No `loading.tsx` for that route (it would reintroduce a streaming boundary).
**Consequences.** Time to first byte equals data time: ~45 ms warm, ~7 s on a cold cache (measured
locally, 2026-10-21). Revisit if a page's data cannot be cached.

## 2026-10-21 — Theme without a flash

**Decision.** `localStorage["sb-theme"]` + `<html data-theme>` (dark default), applied by an inline
script in `<head>` before first paint (same key as the prototype). Server HTML is identical for both
themes: theme-dependent markup is rendered twice and selected by CSS. No theme cookie, so pages stay
cacheable.

## 2026-10-21 — Timeline lane reveal: scroll-linked in JavaScript (the prototype's view() mapping)

**Context.** The prototype revealed lanes with a scroll-linked animation (commits 37782d3 /
b342a73): keyframes opacity 0 → 1 and translateY(15px) → 0, `animation: rowReveal auto linear
both; animation-timeline: view(); animation-range: entry 0% cover 25%` — opacity and rise follow
the scroll position continuously and reverse when scrolling back. A later permanent fade with a
height cap (974756b) hid real lanes and was removed.
**Why not view() itself.** The lane elements sit inside scroll containers that never scroll
vertically (`.tlTrack` overflow hidden, `.tlScroll` overflow-x auto, `.procpane` and `.container`
overflow-x hidden), so a view timeline measures against one of those, not the page. Measured in
Chrome: a `view()` animation on a lane stayed at the same progress (0.868) at page scroll 0, 400,
800 and 1200px — with `fill: both` it would leave lanes part-faded or hidden.
**Decision.** The same mapping is computed in JavaScript (`ReleaseTimeline.tsx`): a passive
scroll/resize listener (plus a ResizeObserver on the page), batched per animation frame, reads the
chart's untransformed box and sets, per lane, progress
`p = clamp((vh − laneTop) / (0.25 · (vh + laneHeight)), 0, 1)` — 0 when the lane's top reaches the
bottom of the window ("entry 0%"), 1 at "cover 25%" — as inline `translate: 0 15px·(1−p)` and
`filter: opacity(p)` on the lane's elements (name, hairline, stems, markers, version labels). These
compose with the elements' own `transform` and `opacity` states and do not affect layout. At p = 1
both properties are removed. No React state, no re-render on scroll.

- **Accepted consequence (chosen by the repo owner over "complete when fully inside"):** as in the
  prototype, a lane reaches full visibility about a quarter of the window above its bottom edge,
  so lanes in the bottom ~25% of the window are part-faded while they sit there.
- **Safety net:** if the page cannot scroll far enough for a lane to reach `cover 25%`, its range
  ends at the maximum scroll instead, so no lane can stay part-faded.
- **Mission change with the timeline on screen:** a staggered entrance (450 ms per lane, ≤ 40 ms
  apart, within 240 ms) via the Web Animations API with only a "from" keyframe, so each lane
  animates from hidden to its current scroll-linked state and scroll-linking carries on when it
  ends. Not on first render, never on zoom or range changes.
- **Reduced motion:** nothing is applied and nothing animates. No mask, fade or height cap may be
  reintroduced to produce the effect.

## 2026-10-22 — Events page: compact EventCard[] to client, EventDetail[] per day on demand

**Context.** The anomaly feed has 3720 records; passing every full EventDetail (with text and
datatakes) to the client would be ~2–4 MB raw. The calendar needs all events for instant
client-side filtering; the drawer shows all events of the selected day, each fully expanded
(DayManifest layout), so every EventDetail for that day is needed.
**Decision.** Server converts every record to a compact `EventCard` (no text, no datatakes) and
passes the full array to the client as `cards`. The server also returns `dayEvents: EventDetail[]`
— all events that share a `startDate` with the URL-selected event — sorted by `startTime`, plus
`selectedEventId: string | null` to identify which one to highlight and scroll into view. Selecting
a day calls `router.push` with the day's first event id (RSC re-render); the server returns that
day's full event list. Filter / month changes use `history.pushState` (instant client-side, no
round-trip).
**Consequences.** Opening a day incurs an RSC round-trip (~45 ms warm). Days with many events
(rare) are all returned; the payload is bounded by the number of events per day, which in practice
is 2–6 records.

## 2026-10-22 — Events text: parse to TextSegment[], never dangerouslySetInnerHTML

**Context.** The `text` field contains raw Confluence markup (`{code:java}`, `{noformat}`), XML
snippets, Java stack traces, and Windows line endings — not sanitised HTML.
**Decision.** `parseTextSegments(text)` in `adapter.ts` extracts code blocks via regex and splits
the rest on `\r?\n`, producing `TextSegment[]` (`text | br | code`). The client renders these as
React elements (`<span>`, `<br/>`, `<pre><code>`) — no dangerouslySetInnerHTML at any point.
**Consequences.** Markup artefacts like `{code:xml}` are displayed verbatim if the closing tag
is absent. The parsed shape is stable for the test suite.

## 2026-10-23 — /events drops the no-JS requirement

**Context.** The 2026-10-21 "Server/client split" decision states pages should work without
JavaScript. For `/processors` this is satisfied by awaiting data at the top level (no Suspense).
For `/events`, the Explorer streams after `await connection()` inside a `<Suspense>` boundary to
achieve Partial Prerender (PPR). The streamed content is delivered via `self.__next_f.push(…)`
scripts; browsers without JS receive only the static shell (PageHeader + EventsDescription) and
see nothing in the `<template id="B:0">` Suspense placeholder.
**Decision.** The no-JS requirement is dropped for `/events`. Awaiting data at the top level would
give up PPR and significantly slow TTFB (~45 ms warm → blocked by network for all visitors, not
just those with JS disabled). A `<noscript>` message is added to the static shell so users without
JS see an explanation rather than a blank page.
**Consequences.** `/events` requires JavaScript. The no-JS fallback claim in the 2026-10-22
EventCard decision is removed.

## 2026-10-23 — Events: only five event types shown

**Context.** The legacy app showed Data access and Archive anomalies under the "All" filter but
hid them from the category legend. Unknown categories (e.g., DD, MP) appeared in "All" with no
label or icon.
**Decision.** The events page shows exactly five types: Acquisition, Calibration, Manoeuvre,
Production, Satellite. The backend feed's "Platform" category maps to Satellite (already done).
A feed value of "Satellite" is also valid. Every other category — Data access, Archive, DD, MP,
any unknown value, empty or null — is excluded before records become EventCards. The whitelist
lives once, in `adapter.ts:mapCategory`. On the live backend (2026-10-23): 2797 Acquisition,
603 Production, 147 Platform (→ Satellite), 102 Manoeuvre, 37 Calibration, 15 Satellite shown;
10 Data access, 4 DD, 3 Archive, 2 MP (total 19) excluded. Excluded records are logged once per
load, grouped by category, via `console.info`. Old URLs with `?category=Other` (or any excluded
type) silently fall back to all categories.
**Consequences.** Category chips, icons, colours and description text have no "Other" entry.
Metrics (Events / Datatakes / Lost / Satellites) count only the shown events.

## 2026-10-23 — Events: datatake completeness is the mean of non-null levels

**Context.** Two completeness representations were in flight: the drawer rows computed a "best"
(minimum) completeness level, while `isFullyRecovered` checked each level individually. This gave
inconsistent status classifications and a "Lost datatakes" metric that counted any level < 100 %
(matching no legacy metric).
**Decision.** One rule, applied everywhere from a single location (`event-types.tsx`):

- `meanCompleteness(dt)` returns the arithmetic mean of the non-null levels (L0, L1, L2), or
  `null` when all are null.
- `classifyDatatake(dt)` classifies one datatake: ACQUIRED (mean ≥ 90), PARTIAL (10 ≤ mean < 90),
  LOST (mean < 10), NO DATA (null mean). Status and colour come from `STATUS_COLOR`/`STATUS_LABEL`.
- `classifyImpact(datatakes)` classifies an event: lost if any LOST, partial if any PARTIAL,
  acquired if all acquired, noData if all noData or empty. Used for the occurrence dot.
- `isFullyRecovered(datatakes)` in `adapter.ts` uses `classifyDatatake`: at least one datatake
  with data, and every datatake with data is ACQUIRED.
- "Lost datatakes" metric counts datatakes with LOST status (mean < 10 %).
  All four call sites (drawer row, impact dot, fully-recovered filter, metrics) import from
  `event-types.tsx`; nothing computes completeness or status locally.
  **Consequences.** A datatake with e.g. L0 = 100, L1 = 80, L2 = null has mean 90 → ACQUIRED and
  counts as fully recovered. This differs from a per-level threshold. The mean better reflects
  overall throughput rather than the worst single processing level.

## 2026-10-23 — Events: fully-recovered events hidden before EventCards

**Context.** The legacy app excluded events where every datatake had a `fullRecover` flag set by
the server. The new frontend receives raw completeness levels (L0, L1, L2) with no server-side
flag. Some events shown to users (e.g. "[S1C PRIP] several out of timeliness…") had 98 datatakes
all ACQUIRED at 100 %, with 0 unavailable — visually indistinguishable from resolved, and
inconsistent with the legacy hide behaviour.
**Decision.** `isFullyRecovered(datatakes)` in `adapter.ts` returns `true` when at least one real
(non-`noData`) datatake exists and every real datatake has all non-null levels ≥ 90 %. Events that
pass this check are excluded from `adaptEvents()` before `EventCard[]` or `dayEvents` are built —
the calendar, drawer and all metrics never see them. Events with zero datatakes or with only noData
datatakes are _not_ considered fully recovered and are kept. The excluded count is logged once per
load via `console.info("[events] excluded N fully-recovered events (all datatakes ≥ 90 %)")`.
**Threshold rationale.** 90 % matches the threshold used by `classifyImpact` / `classifyDatatake`
to classify a datatake as "spared" (ACQUIRED). An event is fully recovered when all its datatakes
are in the spared band.
**Consequences.** Fully-recovered events disappear from every surface (calendar dots, drawer list,
metrics). The filter runs server-side in the adapter; the client is unaware of excluded records.

## 2026-10-22 — Frontend tests: Vitest in plain Node, real fixtures, no network

**Decision.** `sentiboard-frontend` tests run with Vitest (`pnpm test`, config `vitest.config.mts`),
test files next to the modules (`*.test.ts`), in the plain Node environment: the sanitizer builds
its own jsdom window, and tests that inspect HTML parse it with jsdom. `server-only` is aliased to
its own `empty.js` (what Next resolves on the server), so modules keep their guard. `next/cache` is
mocked and `fetch` stubbed per test; tests never reach a backend or the network. Real release notes
come from a committed fixture of six records captured from the backend (provenance in the file),
not from live calls.
**Consequences.** Tests cover pure modules and data loading; rendering and browser behaviour are
not under automated test (see HANDOFF.md).

## 2026-10-23 — Backend stores Sentiboard's own data in OpenSearch, not a relational store

**Context.** AGENTS.md §3.4 says Sentiboard's own data (users, roles, anomaly mirror, news,
messages) lives in the backend's relational store. The backend in `sentiboard-backend/` was instead
generated with `maas-model` (pygen documents + fastapigen schemas/routers) from the index templates
in `sentiboard-backend/index_templates/`, and keeps its data in OpenSearch (2.19.1 in
`docker-compose.yml`). `maas-model` has no relational backend; adding one would mean a second set
of models kept in sync by hand. Approved by the project manager (2026-10-23).
**Decision.** OpenSearch is the backend's only data store. Sentiboard's own resources live in its
own indices behind aliases: `anomaly`, `news`, `instantmessage`, `processor` (none partitioned:
one index each is far below the ~50 GB per-index limit; processor's monthly split was removed
2026-11-10). Legacy data is loaded by `migrate_legacy.py` (SQLite backup) and
`migrate_processors.py` (Config Tool Mongo dump). No relational store for now.
**Consequences.**

- Supersedes AGENTS.md §3.4 ("relational store"). §3.3 still holds: the `cds-*` indices stay
  read-only and are separate from Sentiboard's own indices.
- No transactions, joins or unique constraints; a new write is searchable after the index refresh
  (~1 s). Duplicates are prevented by document ids (`create` → 409), not by constraints.
- Users and roles were not migrated. Revisit this decision if auth needs a local user store rather
  than roles from the OIDC token (AGENTS.md §4).
- Still to align (not done in this entry): AGENTS.md §3.4 wording, and the backend sections of
  STATE.md and ARCHITECTURE.md, which still say the backend is not in this repo.

## 2026-10-26 — Processors Session 2: CSS, KPIs, toolbar, satellite, page join

Applied MOCK's `processors.module.css` with the following deviations from the prototype reference:

**Kept for now (Session 3a will update when ReleaseTimeline is ported):**

- `.tip` / `.tipBelow` / `@keyframes tipIn` — REAL's `ReleaseTimeline` positions the tooltip with
  `transform:translate(-50%,-100%)` and uses `animation:tipIn` for its entrance, not the MOCK's
  `opacity:0 + .tipOn` toggle. Replacing the rule would hide every tooltip until `tipOn` is added
  to the timeline component.
- `.ttWide` — used by `ReleaseTimeline` for the "Changes" row in the tooltip; not present in MOCK.

**Tokens added to `tokens.css`** (dark + light):
`--pr-current`, `--pr-past`, `--pr-current-text`, `--pr-mis-1/2/3/5P` (dark only).
Values match the MOCK exactly.

**`page-header.css`:** added `.dot-bl-current` and `.dot-bl-superseded` using the new tokens.

**Satellite images:** copied `s1/s2/s3/s5p.webp` from the mock branch into
`public/assets/img/satellites/`; REAL's `.png` variants (`s1_/s2_/s3_/s5_`) are left in place
(nothing references them now).

**`FilterDropdown`:** kept `<details>/<summary>` for the no-JS fallback. Applied MOCK's `fdrop*`
CSS classes. Open/close animation uses `details[open] .fdropBody { grid-template-rows: 1fr }`
instead of a JS-toggled class, so it works with and without JS. Closing animation is instant
(native `<details>`) rather than 420 ms — acceptable for now.

**Escape handler:** single handler in `Explorer` (the own handler in `FilterDropdown` is removed).
On Escape: closes the first open `<details>` and refocuses its `<summary>`; else closes the
detail pane.

**`Reveal`:** implemented as a local function in `Explorer.tsx` using `IntersectionObserver` and
the existing global `.reveal` / `.reveal.in` CSS classes, since no shared `Reveal` component
exists in REAL.

**KPI counters:** changed to MOCK's counters block (`b.counterV` over `span.counterK`) wrapped in
`Reveal`. Formulas: last year = `r.ms > (now − 365 d)`, latest = year of `max(r.ms ≤ now)`.

**`SpaceBackdrop`:** changed to `page={2}` (Processors window); removed `paused` prop and sky
strip; `turn` (orbit rotation) is out of scope for this session.

## 2026-10-26 — Real-data Session 3a: Decisions 13–17 applied to REAL; scroll-linked lane reveal removed

### Decisions 13, 14, 15 (chart, names, axis)

Applied as specified in the prototype ref §16:

- **Decision 13 (§6.1):** `buildAxis()` returns `minWidth: Math.max(600, Math.round(100 + 6 * months))`
  instead of the hardcoded 600. Width follows the animated window each frame.
- **Decision 14 (§6.3):** `laneName()` in `model.ts` now also strips a leading `MSI ` or `TROPOMI `
  prefix after the mission prefix: `"S2 MSI L1" → "L1"`, `"S5P TROPOMI L2" → "L2"`.
- **Decision 15 (§6.4, revised DEVOCS-219):** the first (partial) year is labelled only if its slice is at least `YL_MIN_SLICE_PX` (34 px, `timeline-axis.ts`); otherwise it is dropped. The original "always label, overlap only in All at the far-left edge" assumed 1Y/2Y never overlap, which is false in Nov/Dec (window starts on the 1st of the current month → 1-2 month slice).

### Decision 6 (§3.4) — searchText precomputed in the adapter

**Context.** The prototype computes the search haystack client-side in a `useMemo` per render.
**Decision.** `searchText` is precomputed in `adapter.ts` once per release and added to
`ReleaseRecord`. Content: `[label, sub, baseline, processingBaseline, year, notesText].join(" ").toLowerCase()`.
`ReleaseTimeline` uses it for all-words AND search (`every word is a substring of searchText`).
**Consequence.** Moves CPU from client (per render) to server (once per cache invalidation).
Payload grows by roughly the sum of searchText strings (~4–6 KB raw uncompressed across all releases;
much less after GZip, since the words are repeated across records).

### Decision 17 (§8) — tooltip: always-mounted portal with §8 placement and fade

Applied as specified in the prototype ref §16 Decision 17:

- Always-mounted portal (`createPortal` is always rendered; `tipOn` state controls `opacity`).
- `.tip { opacity:0; transform:translateY(4px); transition:opacity 0.18s ease,transform 0.18s ease }` + `.tipOn { opacity:1; transform:none }`.
- `useLayoutEffect([tip])` places the card using real `offsetWidth`/`offsetHeight` after content renders, then fires rAF to add `tipOn=true`.
- `skyTop = .nav getBoundingClientRect().bottom + 8`; `skyBot = innerHeight − 12`.
- Full §8 above → below → beside algorithm; position set via `el.style.left/top`.
- `hideTip` cancels any pending rAF and sets `tipOn=false`.
- Page-scroll hide via `window.addEventListener("scroll", hide, true)` (capture phase).
- Chart-scroll, mouseleave, blur and click all call `hideTip`.
- `.ttWide` removed from Changes row — Changes is now inline in the 2-column grid.
- `@media(prefers-reduced-motion:reduce){ .tip{transition:none} }`.
- **Deviation from Decision 17:** `verOf(r)` used for the Version row in the tooltip when `baseline === "—"`, showing `Mon YYYY` instead of "—".

### Scroll-linked lane reveal — removed (overrides 2026-10-21 decision)

**Context.** The 2026-10-21 DECISIONS.md entry implemented a JavaScript scroll-linked reveal in
`ReleaseTimeline.tsx` as a substitute for `animation-timeline: view()` (which cannot work inside
the chart's scroll containers).
**Decision.** The scroll-linked reveal is removed as of Real-data Session 3a. The MOCK (Session 4) does not
include it: the prototype ref specifies a horizon mask (§21 / Decision 21, applied in Session 6b)
instead. The horizon mask already masks content below the planet line; adding a per-lane reveal on
top would produce a double-masking effect.
**What was removed from ReleaseTimeline.tsx:**

- Constants: `LANE_RISE_PX`, `LANE_RANGE_COVER`, `LANE_IN_MS`, `LANE_IN_SPREAD_MS`,
  `LANE_IN_STEP_MS`, `LANE_IN_EASING`
- `reducedMotion()` helper function
- `paintLane()` function
- Refs: `chartRef`, `lanesRef`, `paintedRef`, `geomRef`, `paintRef`
- `shownMission` ref and the mission-change staggered entrance `useLayoutEffect`
- Two `useLayoutEffect` hooks (paintRef setup and element re-collection per render)
- One `useEffect` (scroll/resize listeners driving paintRef)
- `data-lane-row` attributes on all lane elements
  **Consequence.** Lanes no longer fade in as they scroll into view. The horizon mask (already in
  place) provides the only scroll-linked visual boundary.

## 2026-10-26 — Detail pane, FLIP, horizon mask, vswap (Real-data Session 3b)

**Context.** Porting §§9–10, §15 decisions 2, 10, 12, 18–22 from MOCK (feature-DEVOCS-219-Frontend-Restyling) into REAL (feature/DEVOCS-219-events). REAL keeps URL state, ViewLinks, and server-sanitized notes; MOCK uses local state and callbacks.

**Decisions that differ from the prototype ref:**

- **vswap with ViewLinks (Decision 18 / §9).** MOCK fires vswap via an `onStep` callback. REAL drives steps through URL navigation (ViewLinks → `pushState`). The `swapKey` state is still keyed on `release.id`; a `paneOpen` prop (= `isDetail`) gates the animation: when the pane first opens, the effect sets `firstOpen.current = false` but skips `setSwapKey`, so no vswap plays on open. When the pane closes, the effect resets `firstOpen.current = true` so the next open is also suppressed.

- **`--pr-mis` on detailpane section (Decision 19).** Applied as an inline `style` prop via `CSSProperties`. REAL's `detailGroup` is derived from `selected ?? lastSelected` (string id), which stays populated during the closing fade. The variable is therefore always set while the pane is visible.

- **FLIP via `focusClass` / `detailOn` split (Decision 12).** `focusClass` drives the grid class switch; `detailOn` drives the `s.on` fade, delayed 180 ms on open and 280 ms before the grid reverts on close. This matches the MOCK exactly. `useHorizonMask` is pumped for 820 ms during the FLIP (the animated-window duration from MOCK), covering the transition.

- **`useHorizonMask` deps array is empty** (refs are stable — same as MOCK). An `// eslint-disable-line` comment is added, as in MOCK.

- **`verOf` for dtVer (Decision §2b/3a).** When `release.baseline === "—"` (adapter produces this when neither version nor processing_baseline is present), the detail heading shows `MONTHS[m] + " " + year` derived from `release.ms`. REAL's model has no separate `from` field (MOCK did); the fallback is computed inline.

## 2026-10-26 — Mission-change orbit rotation (Real-data Session 7, §11 / Decision 11)

**Context.** Porting the orbit rotation tween from MOCK into REAL (feature/DEVOCS-219-events). REAL drives mission through URL state (`useSearchParams`) rather than local `activeMission` state.

**Decisions that differ from the prototype ref / MOCK:**

- **`verOf` moved to `model.ts`.** Was duplicated in `Explorer.tsx` and `ReleaseTimeline.tsx`. Moved to `model.ts` as a named export; both files now import it. No behaviour change.

- **Mission change detected from URL, not from a click handler.** REAL has no `changeView({ mission })` callback; navigation is handled by `ViewLink`/`navigate`. A `useEffect([activeMission])` detects when `view.mission` changes (from any source, including back/forward navigation) and calls `startMissionTween` or instant-swaps. `prevMissionRef` tracks the outgoing mission.

- **`displayedMission` state decouples the main sheet from the URL mission during the tween.** The main sheet's heading and `missionGroups` are driven by `displayedMission` (the outgoing mission), which is updated to `activeMission` only when the tween completes. KPIs use `kpiGroups` based on `activeMission` (new mission) so they switch immediately at tween start — matching §11 point 4.

- **SpaceBackdrop `turn` prop eases independently.** `turn` is set to `toIdx * STEP` once at tween start via `setTurn(toIdx * STEP)`. SpaceBackdrop applies its own 900 ms ease-out cubic to reach that value. The orbit rAF runs a separate 1300 + 600·(n−1) ms ease-in-out cubic. The two curves diverge slightly. This is the stated §11 deviation: SpaceBackdrop exposes no per-frame API, so we cannot drive the planet at the same rate as the orbit.

- **`turn` initialized from `orbitGeometry()` at component construction.** Reads `window.innerWidth/Height` in a `useState` lazy initializer (safe: Explorer is `"use client"` and runs only on the client; on SSR the `typeof window === "undefined"` guard returns 0). Avoids a 900 ms planet drift on pages where the URL mission is not S1.

- **Overlay `ReleaseTimeline` uses REAL's internal axis/window.** MOCK passed an external `axis` prop; REAL's ReleaseTimeline manages its own window. The overlay mounts with `selected={null}` and the current `range`, so its `useAnimatedWindow` initialises to the correct target immediately (no animation from 0). The scroll-to-end fires on mount because `moving` starts `false`. No `scrollToEnd` prop needed.

- **`cancelAnimationFrame(0)` in the instant-swap branch is a no-op.** The actual rAF cancellation is handled by the `useLayoutEffect([tweenTarget])` cleanup when `setTweenTarget(null)` fires. The explicit call was removed in the final code (relying solely on the cleanup).

- **Interrupted tween (mission change mid-flight) is handled by the `useLayoutEffect` cleanup.** When `setTweenTarget(toMission2)` fires during an in-flight tween, the previous effect's cleanup cancels the rAF and clears inline styles, then the new effect starts fresh from `posRef.current` (wherever the orbit was). Edge case: if the user interrupts S1→S3 with S3→S1 before `setDisplayedMission("3")` fires, `displayedMission` stays "1" and both main and overlay sheets momentarily show S1 data. Accepted as a minor edge case.

## 2026-10-26 — Dark-only mode (toggle removed, light CSS kept unused)

**Decision.** The app is dark-only, matching the mock-up branch
`feature-DEVOCS-219-Frontend-Restyling` commit `6e6477b`. The theme toggle (`ThemeToggle` component)
is hidden in Nav.tsx; the root layout renders `<html data-theme="dark">` from the server and adds
`<meta name="color-scheme" content="dark">`. The pre-paint inline script no longer reads
`localStorage "sb-theme"` — it only removes the key (one-liner, side-effect-free). All
`:root[data-theme="light"]` CSS blocks are kept untouched for a future re-enable. No
`prefers-color-scheme` rules exist in the codebase, so none needed scoping.
**Consequences.** The toggle cannot be reached; any stored light preference is cleared on load.
To restore: re-add `<ThemeToggle />` in `Nav.tsx`, reinstate the localStorage read in the
`PRE_PAINT` string in `layout.tsx`, and revert the `<meta name="color-scheme">` entry.

## 2026-10-26 — Real-data Events Session 5: calendar dots, drawer, filters, tooltip, CSS

**One star per type.** The calendar shows one dot per event category (type), not one per event.
All events of a given type on a day are grouped under one dot. This was chosen over the prototype's
one-dot-per-event to keep the cell readable when many events share the same date.

**"+N more" after 5 datatakes.** The drawer shows the first `DTK_SHOWN = 5` datatakes per
occurrence; a "+N more" / "Show less" toggle reveals the rest. The 5-item threshold matches the
prototype's `maxShown` value.

**Description, impacted item, and news link in drawer.** Each occurrence in the drawer renders
the impacted item, news link (where present), and a collapsible `<details>` block with the full
description text (parsed to `TextSegment[]`). These fields come from the server's `EventDetail`
shape; only events for the selected day are fetched (on demand, one RSC round-trip per day).

**Day, time and month come from the occurrence date.** `startDate`, `startDay`, `startTime` and
`months` are derived from `publication_date` (= `occurence_date` in the Elasticsearch source, the
date when the anomaly actually happened). `start` = record-created and `end` = record-last-edited;
neither is shown in the UI. If `publication_date` is null the adapter falls back to `start` and
logs a console.info warning with the count. `months` is always a single-element array — one
occurrence month — not a span from start to end. The drawer time column shows `HH:MM` only.
The summary line ends with "· times in UTC".

**"N unavailable" counts LOST datatakes (mean < 10 %).** Both the per-occurrence "unavailable"
count and the day summary header count datatakes classified as LOST (`classifyDatatake === "lost"`,
mean completeness < 10 %). This matches the "Lost datatakes" KPI, which uses `isDatatakeLost`
from `adapter.ts` (same classification). The prior code used `dt.noData` (all levels null),
which was inconsistent.

## 2026-10-26 — Filter dropdowns open in page flow, pushing the calendar down

**Context.** The Event type / Mission / Satellite dropdowns were `position: absolute`, opening as
an overlay above the calendar. The prototype (events-prototype-ref.md §Filters, acquisitions
prototype §3) opens them in flow so the calendar shifts down beneath the open list.
**Decision.**

- `.fdrop` gains `display: flex; flex-direction: column`; the 1px hairline colour does not
  change when open (removed `.fdropOpen { border-bottom-color }` override).
- `.fdropBody` becomes `display: grid; grid-template-rows: 0fr → 1fr` (480ms cubic-bezier
  (.2,.7,.2,1)); removed `position: absolute`, background, border and shadow.
- `.fdropInner` gets `min-height: 0; overflow: hidden`; padding (`6px 0 14px`) only on
  `.fdropOpen .fdropInner`, with a matching `padding` transition so it moves with the height.
  Closed bodies carry `inert` so their contents are not focusable.
- Reduced motion: both `fdropBody` and `fdropInner` transitions suppressed.
- `.fdropOverlay` (fixed z-98 element) removed; replaced with a `document.pointerdown` listener
  that checks `el.contains(target)` — outside clicks close the active filter without swallowing
  the subsequent click on the calendar.
  **Consequences.** Opening a filter pushes the calendar down; closing it restores the layout.
  Calendar interactions work normally immediately after a filter closes.

## 2026-10-26 — Filter dropdowns: replaced inert with CSS visibility to fix React 19 hydration mismatch

**Context.** After the previous session added `inert={openFilter !== "<key>"}` to the three
`.fdropBody` divs, a hydration warning appeared: the server HTML had `inert=""` on all three
(all closed at startup) but the client render did not. `openFilter` starts as `useState(null)` —
no URL, window or effect involved, so both sides agree on its value.The exact cause was not confirmed (React 19.3, Next.js 16.4); removing the attribute avoids it.
**Decision.** Removed `inert` from all three `.fdropBody` divs (Explorer.tsx lines 895/938/980).
Focusability of closed lists is enforced in CSS instead: `.fdropInner` gets `visibility: hidden`
and a `transition: … visibility 0s linear 480ms` (delay equals the height animation so the
element stays visible during close). `.fdropOpen .fdropInner` sets `visibility: visible` with
`transition-delay: 0s` so it reveals immediately on open. Reduced motion: transition suppressed.
Processors Explorer (tweenTarget inert, Session 3c) is unaffected: that element only mounts when
`tweenTarget !== null`, which never happens at SSR time, so no mismatch.
**Consequences.** No hydration warning. Closed filter contents are hidden (not focusable via
screen reader virtual cursor either, since `visibility: hidden` removes descendants from the
accessibility tree). The open/close animation is unchanged.

## 2026-10-27 — Home page ported: legacy redirects, Events panel image, news bar limit

**Legacy redirects.** The legacy Flask app served the home page at `/index` (with `/index.html`
permanently redirecting to `/index` at the Flask layer). Both paths now redirect 308 to `/` in
`next.config.ts`, per the general rule in the 2026-10-21 redirect decision. Query strings pass
through.

**Events panel image.** The mock-up branch (`feature-DEVOCS-219-Frontend-Restyling`) committed
`events.jpg` at `public/assets/img/modules/`. The prototype reference had a different image. The
owner chose to keep the mock-up's `events.jpg` (SHA256 `8a446d6c…`) rather than the prototype's.
This was the image already in the codebase when the home page was ported; no replacement was made.

**News bar: 5 most recent messages (`MAX_NEWS = 5`).** The news bar shows the 5 most recent
instant messages, sorted by `publication_date` descending. The `/instantmessage/` backend endpoint
exposes only `offset`/`limit` pagination with no sort parameter, so the frontend fetches all
records via `fetchAll` and sorts in the adapter (`adaptInstantMessages`). `MAX_NEWS` is defined in
`src/features/home/adapter.ts` and slices after sorting. Consequence: on a cold cache the adapter
reads the full feed to surface 5 items; this is acceptable since the feed is small (O(10²) records)
and is already cached for 300 s/1 h.

## 2026-10-27 — Pages must not call the API at build time; CI builds without a backend

**Context.** CI has no backend, so `BACKEND_URL` is unset. The home page `/` called
`getInstantMessages()` directly in the top-level `async function HomePage()`, which caused Next.js
to attempt that fetch during `pnpm build` static prerendering, throwing
`"BACKEND_URL is not set"` and failing the build.
**Decision.** Any page that fetches from the backend must isolate the fetch in a dedicated async
server component that calls `await connection()` (from `next/server`) before the first API call.
`connection()` is the explicit opt-in to request-time rendering; it prevents the component from
being evaluated at build time. The component is wrapped in `<Suspense>` so the rest of the page
can be prerendered as a static shell (PPR). Applied to `/`: `NewsBarContent` is the
request-time component; the hero, module panels and FAQ remain in the static shell.
**Consequences.** `pnpm build` succeeds with no backend present. The home page shows as `◐`
(Partial Prerender) in the route table. Pages added in future must follow the same pattern.

## 2026-10-27 — The backend starts without OpenSearch, and refuses to start when it is wrong

**Context.** The backend installs its index templates and first indices at startup, so it writes to
OpenSearch. It used to exit on any failure, including an OpenSearch that was merely down, and it
printed (and ignored) a conflicting plain index. In the swarm a rolling update starts the new task
before stopping the old one, so what the new task does at start decides whether an update is safe.
**Decision.** Startup splits failures in two. OpenSearch unreachable (connection refused, timeout,
DNS): the API starts, retries the setup every 30 s in the background, and answers 503 on the routes
that need OpenSearch. Anything else (rejected credentials, a TLS error, a template OpenSearch
refuses, a plain index where the alias should be): the process exits before it is ever healthy, so
the update stops on the new task and the old one keeps serving. A TLS error is a connection error
in the client library, but waiting does not fix it, so it counts as the second kind. `/healthz` is
liveness (always 200), `/readyz` is readiness (OpenSearch answers and the indices are set up),
`/health` is unchanged. OpenSearch is configured with `OPENSEARCH_URL`, `OPENSEARCH_USER` and
`OPENSEARCH_PASSWORD`, `OPENSEARCH_VERIFY_CERTS` (only `false` turns it off) and
`OPENSEARCH_CA_CERTS` (`opensearch_config.py`).
**Consequences.** An OpenSearch outage no longer restarts the API; the orchestrator should probe
`/healthz`. The user the API runs as needs the right to put templates and create `anomaly-*`,
`instantmessage-*`, `news-*` and `processor-*` indices. `setup()` raises `SetupError` for the
conflicting index instead of printing it.

## 2026-10-27 — The frontend is built for a sub-path with BASE_PATH

**Context.** The swarm ingress routes `/sentiboard/frontend` to the frontend and does not strip the
prefix, so the app must serve under it. Next.js reads `basePath` at build time.
**Decision.** `next.config.ts` reads `BASE_PATH` (empty = served at `/`, otherwise `/a/b` with no
trailing slash, checked at build). The Dockerfile takes it as a build argument and `frontend-ci.yml`
passes `/sentiboard/frontend`. Next prefixes `<Link>`, `router.push` and `next/image` itself; raw
`<a href>`, `<form action>`, `history.pushState/replaceState`, `<img src>` and `<source src>` are
not, so those go through `withBasePath()` / `asset()` (`src/lib/asset.ts`, fed by
`NEXT_PUBLIC_BASE_PATH`). Never wrap a value that goes to `<Link>` or the router: it would get the
prefix twice.
**Consequences.** One image serves one path. Serving the public site at `/` (the legacy host) needs
a second build with an empty `BASE_PATH`. A new raw anchor, history call or asset URL must use the
helpers, or it leaves the sub-path and answers 404 behind the ingress.

## 2026-11-04 — Sanitizer memoized and Range-free; structured logs; opt-in OpenTelemetry

**Context.** The deployed frontend died with "Ineffective mark-compacts near heap limit" (~250 MB
heap) after 82 min; GC could free almost nothing. Measured locally: jsdom 30 tracks every `Range`
and `NodeIterator` (DOMPurify makes one per call) through a `WeakRef`, and V8 keeps a WeakRef's
target alive until the synchronous job ends. The processors adapter sanitized ~230 notes, several
times each, in one job on every revalidation: ~600 MB pinned for one pass over the fixtures, plus
a few MB kept after each pass. Logs reached Loki as free text with level "unk", and nothing showed
the heap growing before the crash.
**Decision.** `sanitize-html.ts` memoizes `sanitizeHtml`/`htmlToText`/`notesSection` by input (LRU,
2000 entries) and replaces `Range.cloneContents()` with an equivalent DOM walk (`cloneBetween`;
old and new outputs compared on the fixtures and edge cases, 0 differences). The processors loader
calls `prepareNotes()` first, yielding a macrotask (`setImmediate`) between records; a microtask
does not release the pinned objects. Server logging goes through `src/lib/log.ts` (JSON lines in
production), and in production every other server-side `console.*` call is routed through it
too (console bridge, 2026-11-05), so stray calls and Next's own messages are JSON as well.
OpenTelemetry (Node SDK, OTLP, runtime metrics) starts only when an OTLP endpoint is configured;
no vendor package (`@vercel/otel` not used). Logs stay on stdout (collected by alloy-logs), not
OTLP, so no line is shipped twice.
**Consequences.** After the first pass a revalidation does no jsdom work (0 s, heap flat); the first
pass peaks at ~+18 MB instead of ~+600 MB. A future sanitizer caller should keep both rules: no
`Range`, and no long synchronous loop over un-memoized notes. Telemetry costs nothing until
`OTEL_EXPORTER_OTLP_ENDPOINT` is set; the deployment decides where it goes.

## 2026-11-09 — Data Availability Session 2: three decisions resolved

**#1 Coverage gaps KPI formula.** The KPI counts _satellite-days with no matching datatake_ (the
prototype's formula): for every (satellite, calendar day) pair in the active window, if zero
datatakes pass the mission+status+search filters for that pair, it counts as one gap. This matches
the operational meaning (a hole in the daily schedule). Implemented in `kpiStats()` in
`src/features/availability/model.ts`.

**#7 URL search params.** Confirmed as proposed: `range=1|7|30|custom`, `offset=N`, `from=YYYY-MM-DD`,
`to=YYYY-MM-DD`, `missionsOff=S1,S2,...`, `statusesOff=Planned,...`, `q=<id>`, `pick=<id>`.
Multi-select toggles store what is OFF so the default URL stays clean. Implemented in
`src/features/availability/url-state.ts`.

**#14 DELAYED status.** DELAYED is shown as Processing for now; `statusesOff=Processing` hides both.
The `Status` type in `model.ts` has five values (Planned, Processing, Acquired, Partial, Unavailable).
The adapter (Session 5) will map DELAYED → Processing.

## 2026-11-09 — Data Availability Session 4: three card decisions resolved

**#2 Sensor mode row in the card.** Kept. The description copy mentions sensor mode and the real data
(`instrument_mode`) carries it. The `Sensor mode` row appears between Platform and Start date in the
metadata `<dl>`.

**#3 Card contrast.** Using the brighter ink ramp: `--card-ink-2 rgba(234,240,246,.78)` for time,
ring titles and legend text; `--card-ink-3 rgba(234,240,246,.62)` for keys and "COMPLETENESS". The
prototype's `#6B7686`/`#4E5866` read as near-black on the starfield. The three variables are defined
on `.dtkCard` so they can be tuned in one place.

**#4 Processing card.** Acquisition ring: `"—"` and grey (`#7A8696`), no arc drawn. Badge reads
`ACQUIRED`. Publication ring shows a partial simulated value with `PROCESSING` label and blue
(`#5B9BE8`). This keeps one rule for Planned and Processing acquisition display and matches the
prototype ref Decision 6.

## 2026-11-09 — Client-only portal guard

Client-only portals use a `useSyncExternalStore` guard (subscribe: no-op, `getSnapshot: () => true`, `getServerSnapshot: () => false`), never `typeof document/window` checks in render.

## 2026-11-09 — Data Availability: push to develop without mock data (Anthony)

**Context.** Sessions 1–4 are complete. The real `GET /datatake/` endpoint does not exist yet.
Pushing `feature/DEVOCS-219-data-availability` to develop with mock data was reconsidered because
mock data is dead weight on the main branch and the page is `noindex` / `ported: false` anyway.
**Decision.** Remove `mock-data.ts` and all runtime uses before merging. `getDatatakes()` in
`src/features/availability/data.ts` returns `[]` for now. The page renders an empty-state message
("Datatake data is not available yet.") in place of the strips; KPIs show 0 / "—". The toolbar
renders normally. The window (`windowStart`/`windowLast`) is now computed by `computeDataWindow(now)`
in `model.ts` instead of `getMockWindow()` in mock data. Session 5 replaces the stub with the real
API call once the backend endpoint exists.
**Consequences.** No mock data on `develop`. Empty state visible at `/availability` until Session 5.
Tests that used `mkDtk` already defined their own fixture helper; no `__fixtures__/` migration needed.

## 2026-11-10 — Acquisitions Slice 5: useLayoutEffect ref-sync pattern

**Context.** `handleReady` is called once at mount and creates long-lived event handlers that need
to call `navigate` and read `view.datatake` and `filteredDatatakes` after every URL change. A
`useCallback` with `[]` deps captures stale closures; `useEffect` runs after paint so there is a
brief window where a click could read a stale ref. Assigning in the render body is not idiomatic
React (React 19 Strict Mode double-invokes render; side-effects in render are forbidden).
**Decision.** `navigateRef.current`, `urlViewRef.current`, and `filteredDatatakesRef.current` are
updated in `useLayoutEffect([view, filteredDatatakes])`. `useLayoutEffect` runs synchronously after
DOM mutations, before paint, closing the stale-ref window without render-body side-effects.
React 19.3 does export `useEffectEvent` (verified: it is a named export in `node_modules/react`), but
using it would require rewriting every consuming handler as a `useEffectEvent` callback. The
`useLayoutEffect` ref-sync pattern is already established in this component for `lookRef`, `viewRef`,
`rotateToRef`, etc., so extending it here keeps the codebase consistent with no additional complexity.
**Consequences.** No stale-closure bugs in globe-picking and ⌖/Escape handlers. The layout effect
fires only when `view` or `filteredDatatakes` change (both are memoized), keeping the cost minimal.

## 2026-11-10 — Acquisitions Slice 5: trail corrected to white; outline opacity to 1.0

**Context.** Session 3 set trail `color: hex` (status color) and outline `opacity: 0.55`. Prototype
ref §7 specifies white for all trails (`rgba(255,255,255,0.28)` unselected, `0.70` selected) and
`alpha 1` for outlines.
**Decision.** Corrected in Slice 5: trail `color: 0xffffff`, outline `opacity: 1.0`. Selected satellite
trail raised to `opacity: 0.70`. Both match the prototype spec.
**Consequences.** Visual change from Session 3/4; footprints and satellites look as designed.

## 2026-11-13 — Assistant (chatbot) proxied by the Next.js server, behind a runtime flag

**Context.** The SERCO OpenSearch Chatbot (v0.1.5) is a separate service that queries OpenSearch
itself and calls an LLM (`gpt-oss-120b` on 2026-11-13). AGENTS.md §2/§3.2 make `sentiboard-backend`
the only component that talks to data stores. The chatbot has no authentication and also exposes
raw `POST /opensearch/search` and `/opensearch/query`.
**Decision.** The chatbot is accepted as a second data-reading service outside `sentiboard-backend`
(exception to §2/§3.2; it is owned and deployed separately). The frontend never queries a store:
the browser calls one Server Action (`src/features/chat/actions.ts`), and only the Next.js server
calls the chatbot (`CHATBOT_URL`, server-only). The widget and the action are switched by
`CHATBOT_ENABLED` (exactly `"true"`), read at request time: `ChatMount` calls `connection()` inside a
`<Suspense fallback={null}>` in the root layout, and the action re-checks it. Page context goes in
`SentiBoardContext.filters` (`url`, `path`, `page_title`, `now`, `time_zone` + the page's effective
filters), because the chatbot's `SentiBoardContext` rejects extra fields (422).
**Consequences.**

- The chatbot must stay network-private: anyone who reaches it can query OpenSearch.
- `/terms-conditions`, `/cookie-notice` and the 404 went from static (○) to partial prerender (◐):
  their content is still prerendered, only the empty widget slot is decided per request.
  `/processors` was already dynamic (ƒ).
- Answers are shown as plain text; the chatbot writes Markdown, so `**bold**` shows literally until
  Markdown rendering is added (HANDOFF.md).

## 2026-11-13 — Chatbot: marker and event-calendar types are hand-written

**Context.** AGENTS.md §5 says frontend types should be built from the partner's OpenAPI schema
with `openapi-typescript`. The partner published `api/chatbot-openapi.json` v0.1.5 (2026-11-13).
Two type groups cannot be generated from it: (1) marker types — markers are embedded in the
`ChatResponse.response` string as `<tag ... />` syntax; they are not a typed field in the schema
and so are invisible to `openapi-typescript`; (2) event-calendar payload types — in
`EventCalendarDataResponse`, `events` is typed as `array of { additionalProperties: true }` (i.e.
untyped objects); there is no typed item schema to generate from.
**Decision.** `src/features/chat/types.ts` holds hand-written types for the six marker forms, the
Segment union, EventCalendarPayload and its item type. Do not attempt to generate these from
OpenAPI v0.1.5. Re-evaluate if the partner adds typed event fields to a future schema version.
**Consequences.** Type drift is possible if the partner changes marker or event-calendar shapes
without notifying us. Watch the partner's contract updates.

## 2026-11-13 — Chatbot: parseResponse renders widgets in source order

**Context.** The Streamlit reference client (`dashboard/tabular_protocol.py`, `render_chat_content`)
extracts markers by type in a fixed order (tabular → temporal-plot → event-calendar →
count-histogram → KPI), grouping all widgets of one type regardless of their position in the prose.
**Decision.** `parseResponse` in `src/features/chat/parse-response.ts` returns segments in
source order: a widget appears where its marker appeared in the response string, interleaved with
the surrounding prose. This allows a UI to render each widget in context (e.g. a table immediately
after the paragraph that introduces it) rather than collecting all tables at the top.
**Consequences.** The rendered output differs from the Streamlit reference client. If the partner
later specifies a fixed grouping order, update `parseResponse` and its tests.

## 2026-11-13 — Chatbot: TEXT_ATTR_MAX_LEN = 200 characters (assumed)

**Context.** The integration guide (§3) says text attributes (`label`, `value`, `title`, `delta`)
are "length-bounded" but gives no numeric limit.
**Decision.** `TEXT_ATTR_MAX_LEN = 200` in `src/features/chat/parse-response.ts`. A marker
whose text attribute exceeds this length is treated as malformed and kept as plain markdown text.
**Consequences.** If the partner later specifies a different limit, update the constant and its
test. The assumption is noted in the fixture README.

## 2026-11-17 — Chatbot: invalid known markers render as a placeholder, not as raw XML

**Context.** The Streamlit reference client intentionally leaves malformed markers visible in the
Markdown ("fails visibly", guide §4). That design is for developer-facing debugging. In the
Next.js client, `parseResponse` placed the raw `<tag … />` text back into the markdown stream,
so end users saw raw XML when the partner chatbot emitted a marker with missing required
attributes (confirmed from a live staging answer on 2026-11-17: `<temporal-plot>` without
`date_column` or `numeric_column`).
**Decision.** When `parseResponse` encounters a candidate with a _known_ tag name (`kpi`,
`tabular`, `temporal-plot`, `count-histogram`, `event-calendar`) that fails validation, it emits
a `{ kind: "invalid-marker", tag, missing }` segment instead of leaking the raw tag into the
markdown stream. `AssistantAnswer` renders it via `MarkerPlaceholder`, which shows "This
chart/table/calendar/KPI couldn't be displayed. Try asking again." A `console.warn` line naming
the tag and any absent required attributes is emitted for developer visibility (captured by the
`log.ts` console bridge on the server). Unknown tag names continue to pass through as literal
text. The parser itself is not relaxed: the guide (§3) makes the missing attributes required.
**Consequences.** Users never see raw XML for known malformed markers. The partner observation
that triggered this is filed in HANDOFF.md under partner issues to report.

## 2026-11-17 — Backend serves generic resources; page shaping lives in the frontend server

**Context.** The Acquisitions page needed real data. The repo owner's direction: the backend
exposes generic formats, with a dedicated route only where an aggregation is needed; whatever is
specific to one page belongs in `sentiboard-frontend` (server side).
**Decision.** Three read-only routes over MAAS-CDS data, none shaped for one page:
`GET /datatake/` (a dedicated route because it aggregates: S3/S5 product documents are grouped per
datatake; it also computes per-level completeness and the legacy ACQ/PUB status, a business rule
shared with Data Availability, AGENTS.md §3.6), `GET /acquisition-pass/` (CADIP passes, near raw),
`GET /orbit/` (TLEs). The Acquisitions adapter (`features/acquisitions/adapter.ts`) does all page
shaping: globe position, swath, station name, status labels, tone. Hand-written backend code uses
the AGENTS.md §4 layering in its own packages (`domain/`, `application/`, `infrastructure/`,
`interface/`); the generated `routers/` stay untouched so regeneration does not overwrite them.
**Consequences.** Data Availability can reuse `GET /datatake/` (S1/S2 **and** S3/S5) without a
backend change. A new page-specific need is an adapter change, not an endpoint.

## 2026-11-17 — Acquisitions geometry from TLEs: SGP4 on the frontend server

**Context.** The globe draws each datatake from a footprint centre (`lat`/`lon`) and an orbital
period. No `cds-*` index stores positions. The legacy app propagated Celestrak TLEs.
**Decision.** The backend serves the Sentinel TLEs (`GET /orbit/`, Celestrak `NAME=SENTINEL`,
cached 6 h, last good copy served up to 3 days when a refetch fails, else 503). The frontend
adapter propagates them with `satellite.js` 7.1.0 (SGP4, MIT; 7.2.0 was under two weeks old) in the
cached server loader: centre = sub-satellite point at mid-sensing; period = 1440 / TLE revolutions
per day (`satrec.nokozai`, not `no`). satellite.js never reaches the client bundle (checked).
**Consequences.** The backend needs outbound HTTPS to celestrak.org in every environment. TLEs are
accurate for days around their epoch, enough for the page's 48 h window; older days would drift.
The centre is nadir: S1's right-looking SAR swath (offset ~250–500 km) is not modelled.

## 2026-11-17 — Acquisitions: status, completeness, tone and KPI rules on real data

**Context.** The prototype rules assumed mock data where completeness 0 meant failed. Real
datatakes just sensed have 0 % published while still processing. HANDOFF.md left open how to show
datatakes whose sensing has not started.
**Decision.**

- `comp` = legacy PUB % (mean of the level completeness values), as Data Availability; the mean of
  products (`meanCompleteness`) is only a fallback when the status is unknown.
- Labels from PUB status: PUBLISHED → Published, PARTIAL → Partial (new, amber pill),
  UNAVAILABLE → Failed, PLANNED/PROCESSING/DELAYED (and unknown) → Processing.
- Tone: Failed → crit; else comp ≥ 95 → ok; else warn. KPI `failedCount` counts status Failed
  (was comp === 0).
- Datatakes not started at request time are hidden (planned, not acquired). One being sensed shows
  as Processing.
- Downlink station: the first pass of the same satellite still running at sensing start or starting
  after it, within 12 h of sensing stop. A heuristic: the indices hold no datatake → pass link.
  **Consequences.** Reversible in `adapter.ts` / `model.ts` only. The station is a best guess until
  MAAS-CDS links datatakes and passes.

## 2026-11-17 — Data Availability on real data (Session 5)

**Context.** The page had a stub loader; `GET /datatake/` now serves datatakes with the legacy
ACQ/PUB status. The card derived both rings from one completeness value (`× 0.7`, `× 0.85`, a
mock-up simulation), and the backend allows 31 days per request while the page shows three months.
**Decision.**

- Status from the PUB side: PUBLISHED → Acquired, PARTIAL → Partial, UNAVAILABLE → Unavailable,
  PLANNED → Planned, PROCESSING / DELAYED → Processing (#14). Completeness = PUB %, as Acquisitions.
- `Datatake.acq` / `.pub` carry the real values; `cardSides()` shows them as they are (badge = the
  status). The derived rings stay only for records without them.
- The loader reads the window in ≤ 31-day slices, cached 300 s (the plan said 3600; statuses move
  within hours, and the other data pages use 300).
- Backend: `GET /datatake/` keeps a built window 60 s (`application/cache.py`), so the pages of one
  window cost one OpenSearch scan, not one per page.
- `SATELLITES_OF.S1` gains `S1D` (operational, in the production data; coverage gaps counted it not).
  **Consequences.** At production volume a three-month window is tens of thousands of datatakes
  sent whole to the client Explorer: payload size is open (HANDOFF.md).

## 2026-11-17 — Prototype refs live in develop

**Context.** Data Availability and Acquisitions linked to their prototype refs in the mock-up worktree by
absolute path, which exists only on one machine.
**Decision.** Every page's \*-prototype-ref.md is copied to docs/design/ when the page is ported.
**Consequences.** Plans, HANDOFF and DECISIONS cite docs/design/... only.

## 2026-11-18 — DEVOCS-219: .hero-in made click-through (pointer-events)

**Context.** `.hero-in`'s transparent lower area covered page content on wide screens (hero height
follows aspect-ratio); same pattern as `.hero-after`. Affects all pages using PageHeader.
**Decision.** Added `pointer-events: none` to `.hero-in` and `pointer-events: auto` to
`.hero-in > *`, matching the established `.hero-after` pattern.
**Consequences.** Title, lede, and DESCRIPTION button (direct children) remain fully interactive.
Content below the hero is no longer blocked by the transparent lower area of `.hero-in`.

## 2026-11-18 — Processors Mission filter: selected mission listed first

**Context.** The mock-up renders Mission options in fixed `MISSION_ORDER`. Testers requested
(DEVOCS-219) that the currently active mission appear first in the dropdown list.
**Decision.** Deviates from the mock-up. `pinnedFirstBy()` (`options.ts`) moves the active mission
to index 0 at render time. Order of the remaining missions is unchanged. `pinnedFirstBy` now applies
to both Mission and Baseline option objects (predicate-based; replaces the earlier primitive `pinnedFirst`).
**Consequences.** Users see their current selection at the top without scrolling. The URL-state
and navigation logic are unaffected.

## 2026-11-18 — DEVOCS-219: Mission and Baseline dropdown headers show selected label

**Context.** Testers requested that the closed (and open) dropdown header show the selected option's
label ("SENTINEL-3", "ALL RELEASES") instead of the static filter name ("MISSION", "BASELINE").
**Decision.** Deviates from the mock-up. `filterHeaderLabel()` (`options.ts`) derives the display
text from the options array and the current URL value. The filter name stays available to screen
readers via a `.sr-only` span ("Mission: SENTINEL-3").

## 2026-11-26 — DEVOCS-219: News ticker titles are not links; no hover/focus pause

**Context.** The mock-up `NewsBar.tsx` ticker items are plain spans, not anchors. Making them links
would require a destination (the `/news` page or the item itself, which has no stable URL), and
pausing the ticker on hover/focus adds complexity for no clear gain.
**Decision.** Ticker items stay as plain text. The ticker does not pause on hover or focus. The "See
all news →" link at the end of the open news panel is the navigation affordance.
**Consequences.** Revisit if product asks for per-item links; the ticker `<span>` elements become
`<a>` elements and the CSS `animation-play-state` pause pattern applies.

## 2026-11-26 — DEVOCS-219: /news uses Pager component; DA keeps its own pager; CSS composes rejected

**Context.** `/news` needed server-rendered `<Link>` prev/next controls (`?page=N`); Data
Availability has its own pager markup in `Explorer.tsx` with icons, a calendar date button, client
`history.pushState` navigation, disabled-arrow states and keyboard arrows — behaviour a shared
component could not absorb without becoming DA-specific. `pager.module.css` was mirrored from DA's
CSS and adapted for text labels (noted in its header comment); the small duplication was accepted on
purpose. The `composes` keyword across CSS module files was considered and rejected.
**Decision.** `src/components/Pager.tsx` (server-rendered `<Link>` prev/next, `?page=N`, endpoints
hide the respective arrow) is used exclusively by `/news`. DA's pager is not replaced and does not
use `Pager`. `composes` across CSS module files is not used: Next.js does not guarantee cross-file
CSS insertion order, so composed rules may arrive after the composing rule and override unexpectedly.
**Consequences.** `Pager` is a narrow component for `<Link>`-based pagination. Pages with client
navigation or extra controls build their own pager markup, as DA does.

## 2026-11-26 — DEVOCS-219: Events .headArt + .page dead-rule pair left in place

**Context.** `events.module.css` lines ~2670–2693 define `.headArt + .page` rules intended to
offset the page content below a header image. In `app/events/page.tsx` a `<noscript>` element sits
between `.headArt` and `.page`, so the adjacent-sibling selector never matches and the rules have
no effect. The Events layout was verified without them.
**Decision.** The rules are left in place. Removing them risks unintended side-effects if the
markup ever changes. They are not dead globally (the selector is valid CSS); the noscript placement
is the reason they are inert today.
**Consequences.** No visual change. Document here so future agents do not spend time re-investigating.
**Superseded 2026-12-16 (DEVOCS-311, hero height):** the four rules now use `.headArt ~ .page`, so
they apply despite the `<noscript>`. They are part of the new hero layout (gap below the Description
button). Do not remove them.

## 2026-11-30 — Acquisitions bugs (DEVOCS-219): ten decisions on bugfix/DEVOCS-219-frontend-bugs

Commits f432e7b → fca9920 (branch `bugfix/DEVOCS-219-frontend-bugs`).

**1. Arrival defaults.** On load, the globe picks the first satellite in `ALL_SATELLITES`
order that has at least one datatake (`defaults.ts:17-19`), that satellite's today (or its
latest day with data, `defaults.ts:22-27`), and the first datatake by `compareDatatakes`
for that sat+day pair (`defaults.ts:31-34`). The resolved view is written with
`history.replaceState` (no Back entry). A URL satellite that is not in `ALL_SATELLITES`
is filtered to `null` by `parseAcqView` (`url-state.ts:37`) and then replaced. A valid unit
that has no data for the loaded day is switched to the default satellite by `pickArrivalView`
(`defaults.ts:79-82`). **Reverses** the Session 5 HANDOFF note "the URL is never replaced"
(see `AcquisitionsGlobe.tsx:423-443` and `defaults.ts`).

**2. Production-like filters.** No "All Satellites" option in the satellite dropdown. Closing
the datatake panel keeps the satellite + day + datatake selection on the globe (no reset on
close). Footprints rendered only for the selected datatake, not for all visible datatakes.

**3. Day range.** `ACQ_DAY_COUNT = 15` (`acq-day-range.ts:5`): the calendar offers today and
the 15 preceding days (16 total). Every day in the range is enabled; no data dots shown. Data
is fetched as a 2-day window: the day before and the chosen day itself, with `to` set to
midnight of `dayKey + 1` (`data.ts:30-39`, `acqWindow`). Future/planned days are deferred
to the KML work.

**4. Day change resets filters.** Picking a different day resets the satellite to the arrival
default for that day and clears the datatake search text. The legacy app keeps the satellite
on day change; the reset was a deliberate product decision. **Reverses** the Session 5 HANDOFF
note "Search query is never auto-cleared" (commits `7ee957f` and `4dbdb9f`).

**5. Simulation clock follows the selected datatake.** When a datatake is selected the clock
jumps to mid-sensing (`simSecondsForDatatake`: `prep.tc × 60`, the sub-satellite crossing at
the mid-sensing instant, clamped to `[0, 86399]`, `acqGeometry.ts:255-256`), and `simDayMs`
is pinned to that datatake's calendar day. Commit `f7859ae`.

**6. Footprint fill rows computed by distance.** Row count = `ceil(trackKm / 100)`, clamped
to `[MIN_ROWS=12, MAX_ROWS=500]` (`acqGeometry.ts:41-47`). The 100 km per-row limit was needed
to close visible gaps on S3/S5P full-orbit tracks (~38 000 km at max sensing duration). Commit
`9b2b2b5`.

**7. Fly-to zoom: perspective fit, falls back to HOME_ZOOM for full-orbit tracks.**
`fitZoom` (`acqGeometry.ts:317-336`) uses the same perspective camera-distance formula as
`applyView` (`GLOBE_FOV_DEG = 45°`, `GLOBE_RADIUS_FRAC = 0.39`, `HOME_ZOOM = 1`). Logic:
if the footprint does not fit at `HOME_ZOOM` (full-orbit tracks that reach the horizon),
return `HOME_ZOOM`; if it fits at zoom 5, return 5; otherwise bisect in `[HOME_ZOOM, 5]` for
the largest zoom at which `footprintFits` returns true, and return `lo`. Commit `fca9920`.

**8. Loading skeleton + Earth band.** `AcquisitionsSkeleton` (`8b179c3`) reuses the real
layout's `.stageRow` / `.globeStage` classes so the skeleton height matches the loaded page;
it also renders `<SpaceBackdrop page={-1} />` so the transition is seamless. `SpaceBackdrop`
is now at page level (in both `page.tsx` files and in the skeleton); the in-stage backdrop
that existed in `AcquisitionsGlobe` was removed. Commit `9166faa` adds the Earth band at the
bottom of both acquisitions routes, matching the other pages.

**9. Responsive toolbar from measured widths.**

- `≥ 1280 px`: heading + 4 controls on one row (1130 px content in 1169 px available).
- `≤ 1279 px`: date heading on its own row above the 4 controls.
- `≤ 979 px`: 2 × 2 control grid.
- `≤ 599 px`: single-column controls.
- KPIs: 4 columns; `≤ 680 px`: 2 × 2.
  Filter-box widths are fixed (not `min-content`) so the toolbar does not reflow when the
  selected datatake label changes length. Breakpoints and pixel arithmetic documented in
  `acq-globe.module.css:851-885`. Commit `0f9dc15`.

**10. Effects must come after useMemos in AcquisitionsGlobe.tsx (React Compiler rule).**
The React Compiler lint plugin requires that a value be declared before it is used by an
effect. If any effect appears before the `useMemo` that produces a value the effect reads,
the compiler bails on the whole component and its lint rules go silent — causing the existing
`eslint-disable` comments to appear "unused" and triggering a spurious warning. Rule: **all
`useEffect` / `useLayoutEffect` calls stay after all `useMemo` calls** in
`AcquisitionsGlobe.tsx`. The boundary is marked at line 464:
`// ── Slice 5 effects (all after useMemos so React Compiler sees no "used before declared") ──`.

**11. Datatake panel: relative orbit and downlink stations.** Commit `48b1db3`.
Relative orbit = `relative_orbit` field from the backend. Downlink stations = all passes in
`cds-cadip-acquisition-pass-status-static` for the same `satellite_id` where
`downlink_orbit == absolute_orbit` (numeric compare) and the pass ends after sensing starts;
fallback to the time-overlap rule when no pass matches by orbit. All matched stations are
listed in downlink order; the displayed time range is first-pass start → last-pass stop (UTC).
`station` (single value used by the globe for the contact-link) = the first matched pass's
ground station. Swath and Downlink volume are shown as NA: `instrument_swath` carries `'0'`
and no volume field exists in the index. These two rows are pending backend answers (see
HANDOFF.md). Note: production's datatake panel currently has no downlink rows at all.

**12. Datatake list order: product decision, not legacy parity.** Commit `9597d7f`.
Production lists datatakes in KML time order; the legacy `datatake_sort_key` was never wired
in. Order = status colour group (green → orange → red → grey), then observation start, then
id. Colour group derives from the backend publication status, mirroring the legacy decoder:
`PUBLISHED` → green; `PARTIAL` / `DELAYED` → orange; `UNAVAILABLE` / `LOST` → red;
`PROCESSING` / `PLANNED` / unknown → grey (a new `"none"` cls value). Visible change:
processing datatakes are grey (were orange); 90–95 % published is green (text and dot agree).

## 2026-11-30 — Chat widget proportional sizing (DEVOCS-219)

Commit 865eca7 (branch `bugfix/DEVOCS-219-frontend-bugs`), file
`sentiboard-frontend/src/features/chat/chat-widget.module.css` only.

**1. Floating card on all sizes; no full-width bottom sheet.** A full-width bottom sheet
capped at 60% of the viewport height was tried first (never committed) and rejected after
checking in the browser — it still looked like it covered the page. The panel stays in the
`.root` fixed flex column at all widths; border-radius is uniform (all corners) on phones too.

**2. Desktop (>640px) size.** Width `min(360px, calc(100vw - 40px))` (was 400 px).
Height `min(480px, 60dvh, calc(100dvh - var(--nav-h) - 110px))` (was 560 px fixed).
Expected: 1920×1080 and 1280×800 → 360×480; 1024×768 → 360×461; 844×390 landscape →
360×212 (nav guard keeps the panel clear of the navbar).

**3. Phones (≤640px) size.** Width `min(360px, calc(100vw - 24px))`.
Height `min(clamp(280px, 50dvh, 420px), calc(100dvh - var(--nav-h) - 24px))`.
Expected: 540×700 → 360×350; 375×667 → 351×333; 320×568 → 296×284.
Checked in the browser at 540×700 and 320×667.

**4. dvh written after vh (progressive enhancement).** Every height rule is two
declarations: `vh` first (fallback), then `dvh` (overrides in modern browsers, avoids
iOS URL-bar shrink).

**5. Nav guard kept on desktop.** `calc(100dvh - var(--nav-h) - 110px)` protects short
wide screens such as 844×390 landscape phones (the formula wins over the 60dvh cap there,
giving 212 px, keeping the panel clear of the navbar).

**6. 640px breakpoint kept.** Matches `page-header.css`, `home.module.css` and
`processors.module.css`; no measured reason to change it.

**7. Launcher hidden while panel is open on phones.** `.panel:not([hidden]) + .launcher
{ display: none }` is intentional: the panel has its own close button. Not a bug.

**8. Textarea font-size 16px on phones.** Prevents iOS Safari from zooming the viewport
on focus (`@media (max-width: 640px) .input { font-size: 16px }`).

**9. Launcher icon unchanged.** The existing thin-outline speech-bubble (teal on dark)
already matches the app style. An "AI spark" variant is optional and was not done.

## 2026-11-26 — Own indices renamed to the OCS prefix strategy

**Context.** The OCS OpenSearch clusters name indices by who owns the data: `raw-*` and `cds-*`
(Technical Dashboard / MAAS), `senti-*` (Sentiboard), `portal-*` (ocs-portal), `ocs-*` (generic
information shared by every project, the source of truth that other projects do not change).
Sentiboard's own indices had bare names (`anomaly`, `instantmessage`, `news`, `processor`), so the
cluster accounts and snapshot policies could not group them. Asked by the project lead on 2026-11-26.
**Decision.** The aliases (and their `-*` index patterns) are now `senti-anomaly`,
`senti-instantmessage`, `senti-news` and `ocs-processor` (processors are shared OCS reference
data). The template files are renamed to match (`setup_indices.py` names each template after its
file), and each pins `mappings._meta.class_name` so a maas-model regeneration keeps the class names
(`Anomaly`, `Instantmessage`, `News`, `Processor`). The generated `documents/*.py` were edited by
hand on the index-name lines only, which is what the generator writes for the renamed templates.
API routes are unchanged (`/anomaly/`, `/news/`, `/instantmessage/`, `/processor/`).
**Consequences.**

- Supersedes the alias names in the 2026-10-23 entry and the index patterns in the 2026-10-27 one
  (backend start).
- The OpenSearch account needs the new names before a backend with this change starts, or
  `setup_indices` gets a 403 and the task exits (csc-ocs-ansible `accounts.yml`: `senti-*` and
  `ocs-processor*`).
- Existing data must be copied into the new indices on each cluster (csc-ocs-ansible
  `scripts/sentiboard-index-rename`): done on the dev cluster 2026-11-26, same counts before and
  after (anomaly 3720, news 119, instantmessage 81, processor 231; csc-ocs-ansible
  `docs/swarm/deploy-runbook.md`). The old indices are kept write-blocked as a rollback copy until
  deleted on the team's word.
- Found on the way: every document write, even one, needs the cluster-level permission
  `indices:data/write/bulk`. The backend's account lacked it on dev until 2026-11-26, so its CRUD
  writes (POST/PUT/DELETE) could not have worked there before (inferred, not tested).
- `ocs-processor` falls under the cluster's `ocs-*` snapshot policy (daily, never deleted).

## 2026-12-01 — Events day panel — non-selected occurrence opacity raised (DEVOCS-219)

**Context.** `DayManifest` applied `.ziOccDim` (`opacity: 0.42`, `0.8` on hover) to every
occurrence that is not the selected one — a direct copy from the prototype. At 1366 px in the
drawer this made the title, time, category and datatake rows read as grey on near-black (computed
WCAG contrast ~3.7:1 for the title). That looks disabled, which conflicts with the existing
convention on this page where "dimmed" means excluded by a filter (filter chips use opacity
0.28–0.30).
**Decision.** Raised `.ziOccDim` from `opacity: 0.42` to `0.75` and the `:hover` from `0.8` to
`0.9`. The selected occurrence stays at full opacity via `.ziOccSelected` (unchanged). CSS-only
change; no TSX edits. Deliberate deviation from the prototype (team instruction: adapt, not copy).
**Consequences.** Computed contrast of the title at 0.75 is ~10:1 on dark — above WCAG AA. The
0.25 gap from the selected occurrence (1.0) is enough to signal which one is active.

## 2026-12-03 — Acquisitions datatake panel: Swath and Downlink volume rows removed (DEVOCS-219)

**Context.** The mock-up has both rows; DatatakePanel showed them as hard-coded "NA":
`/datatake/` `instrument_swath` returns `'0'`, and no downlink volume field exists in
`/datatake/` or `/acquisition-pass/`. Asked the backend team on 2026-12-01; no answer by
2026-12-03.

**Decision.** Both rows removed from the panel. Deliberate deviation from the mock-up.
`swathKm` on `AcqDatatake` is kept: it drives the footprint geometry on the globe, unrelated
to the panel rows.

**Consequences.** The panel has 13 rows. To restore, add the rows back to the `rows` array in
`DatatakePanel.tsx` once a real data source exists. Supersedes the "pending backend answers"
note in the earlier DECISIONS entry (l.883–886); leave that entry unchanged.

## 2026-12-03 — Data Availability: slices fetched in parallel, `/datatake/` pages dumped in one pass

**Context.** On OER with real data (a copy of the production `cds-*`, about 39,000 datatakes over
the page's three-month window), a cold load of `/availability` took about 16 s of backend time,
measured from the frontend's node: 41 `/datatake/` requests one after another, i.e. 3 window builds
of ~3.2 s (OpenSearch scan + status rules), ~0.1 s per cached page of 1000, and about one 0.75 s
pause per slice (garbage collection; the backend process sits at ~457 of its 512 MiB). The page's
`"use cache"` hides this for an hour after a load, so the first visitor after an idle hour or a
frontend restart (every deploy) waits.

**Decision.**

- Frontend `features/availability/data.ts`: the slices are fetched with `Promise.all`, each still
  page by page. The backend's window cache is per window, so three windows build side by side.
- Backend `interface/routes.py`, `/datatake/` only: the page is validated from the domain
  dataclasses by attribute and dumped to JSON in one pass by a `TypeAdapter(List[Datatake])`, and
  returned as a `Response`. Before, each datatake went through `model_validate(asdict(d))` and
  FastAPI then validated and encoded the list again for `response_model`. `response_model` stays,
  so the OpenAPI contract is unchanged. The JSON is identical: checked against a real page from
  OER, and pinned by `test_datatake_page_is_the_schema_encoding`. The other routes return small
  lists and keep the old path.

**Consequences.** Three windows are now built at the same time, so the backend's peak memory is
higher during a cold load; its limit is set by the deployment (csc-ocs-ansible). Not addressed:
the page still sends the whole window to the browser (13.3 MB of HTML, 877 KB gzipped, for the
default 7-day view), and the 3.2 s window build is not profiled. See HANDOFF.md.

## 2026-12-03 — Events: `day` URL param (Slice 1 of 2 — URL state + drawer fix)

**Context.** The Events page tracked the open day as `openDay: number | null` (1–31) in React
state, derived from the last-loaded `data.dayEvents`. This made the day invisible to the URL,
so Back/Forward could not reopen a day drawer and the chatbot (Slice 2) could not link to a day.

**Decision.**
- `EventsView` gains `day: string | null` (UTC `YYYY-MM-DD`). `parseDayParam` validates via a
  `utcDateStr` round-trip (rejects impossible dates such as 2026-02-30). `yearMonthFromDay`
  extracts year/month. `parseView` reads `?day=`; a valid `day` overrides `?year/month`. Legacy
  `?showDayEvents=YYYY-MM-DD` now sets `day` (unchanged guard: only when year/month are absent;
  `?day=` wins when both present). `viewParams` emits `day` + derived `year/month`; never writes
  `showDayEvents`. `resolveView`: event found → `day = event.startDate`; event not found → keep
  day, clear event. `resetView` clears day. `needsCanonicalisation` detects when
  `history.replaceState` is needed (legacy param, event without day, year/month mismatch).
- `Explorer`: `openDay` is a derived constant `view.day ? parseInt(view.day.slice(8,10), 10) : null`
  (no state). `selectEventId` sets `day` from card's `startDate`. `close()` uses `navigate(push)` so
  Back re-opens the drawer. `stepMonth` clears day and event without calling `close()` (avoids the
  double-navigate bug from `close()` seeing stale `view`). Mount and searchParams effects
  canonicalize via `history.replaceState`; guarded by `data.ok` to avoid a loop.
- **Drawer content bug fix (also in this slice).** Two bugs introduced by the `day` param:
  (a) the drawer showed unfiltered server data after a client-side filter toggle;
  (b) a day URL with no events matching the filters caused `drawerSnap` to stay `null` → "Loading…"
  forever. Fix: `page.tsx` loads the **whole day unfiltered** and adds `dayEventsFor: targetDay`
  (the YYYY-MM-DD the server loaded for). `DaySnap` gains a `forDay` field. A new pure function
  `drawerContent(snap, viewDay, viewEvent, visibleDayIds)` in `drawer-state.ts` returns a
  discriminated union (`loading | events | empty`). Highlight comes from `view.event` (URL), not
  the snapshot — `selectedId = view.event` if visible, otherwise `null`. The `[data]` effect sets
  the snapshot unconditionally when `data.dayEventsFor !== null` (even when `dayEvents = []`), so
  an empty day shows "No events on this day" rather than hanging on "Loading…". Client-side
  `visibleDayIds` is a `useMemo` over `monthEvents` (= `filterEvents(cards, view)`) so a filter
  toggle immediately updates the drawer without a server round-trip.

**Consequences.**
- Slice 2 (chatbot integration: `page-context.ts`, `context-filters.ts`, `page-link.ts`) can now
  read and write `day` from `EventsView`. See HANDOFF.md.
- Back/Forward correctly restores the open day drawer.
- `showDayEvents` legacy URLs are rewritten to `?day=` on first load via `history.replaceState`.
- Filter toggles now also update the drawer content immediately (client-side, no round-trip).
- `close()` push creates a Back entry; the old `history.replaceState` in `close()` is removed.


## 2026-12-03 — Events: `day` URL param (Slice 2 of 2 — chatbot wiring)

**Context.** Slice 1 landed `day: string | null` in `EventsView` and `parseDayParam` /
`yearMonthFromDay` in `url-state.ts`. Slice 2 wires `day` through the two chatbot context
pipelines and the page-link builder.
**Decision.**
- `page-context.ts` (current contract): adds `...(v.day && { day: v.day })` to the events
  `filters` object alongside `year`/`month`. Safe: `SentiBoardContext.filters` is
  `additionalProperties: true` (`api/chatbot-openapi.json`).
- `context-filters.ts` (next contract, positive-list vocabulary): adds `if (v.day) out.day = v.day;`
  after the existing `event` field.
- `page-link.ts` events case: accepts `attrs.day`; validates with `parseDayParam`; when valid,
  sets `day`, `year`, and `month` derived from day via `yearMonthFromDay` (overriding any
  `attrs.year`/`attrs.month`); when invalid, drops silently and falls back to `attrs.year`/`attrs.month`.
  `year`/`month` are included alongside `day` so the URL is self-describing and consistent with
  what `viewParams` writes for a date in a past year/month.
- Field name `day` mirrors the acquisitions page. **Pending SERCO confirmation** before they
  generate Events links with this field (noted in `features/chatbot.md`).
**Consequences.** When the user has a day open on the Events page and sends a chat message, the
context includes the open day. Chatbot-generated links can open a specific day on the Events page.

## 2026-12-03 — Data Availability loads only the selected range

**Context.** The page loaded the whole three-month window whatever range was selected and filtered
it in the browser: ~39,000 datatakes, 13.3 MB of HTML (877 KB gzipped) for the default 7-day view,
and a cold load of 13 s on OER after the parallel slices above. The plan (features/data-availability-plan.md,
"Server-side date filtering is mandatory") already called for the server to filter by date.

**Decision.**

- `url-state.ts` `viewDataRange(view, windowStart, windowLast)` gives the datatakes a view needs:
  its strip's whole UTC days, clamped to the three-month data window, as [from, to) ISO strings.
  `viewWindow` (was `computeWindow` in Explorer.tsx) moved there so the server and the Explorer
  agree on the days.
- `page.tsx` reads the view from `searchParams` and calls `getDatatakes(from, to)`. `data.ts` caches
  per range (`"use cache"` keyed by the two strings; the default view is one entry per day for every
  visitor) and still reads ranges over 31 days in parallel slices.
- The Explorer gets `dataFrom` / `dataTo`. A view change whose range is inside them (a filter, a
  shorter range, the search, a pick, a pager step into loaded days) stays client-side with
  `history.pushState`, as before. One that needs other days goes through `router.push` in a
  transition: the KPIs and strips keep the old view dimmed (`.dataPending`) and the toolbar shows the
  requested range until the server answers. `page.tsx` keys the Explorer by the range, so it remounts
  with the new URL and data.

**Consequences.** Default view on OER: 3,314 datatakes, 93 KB gzipped. Widening the range (7D → 30D)
costs one server round trip; narrowing it does not. The 3M view still loads three slices, as before.
Without JavaScript every toolbar link is a full navigation, and the server renders the requested
range. Checked in headless Chromium against the OER backend through a local build (no console error;
server requests only when the range widens; Back/Forward without a request).

## 2026-12-03 — Data Availability: the range is loaded in 7-day blocks

**Context.** Loading the strip's exact days (entry above) made every pager step out of the loaded
days a new backend window: on OER, five steps back on 30D took ~5 s each and left the backend at
598 of 768 MiB a minute later (its window cache keeps up to 16 entries, expired ones included, until
it evicts by count). The frontend cache got one entry per range and offset too.

**Decision.** `viewDataRange` snaps the range to 7-day blocks of the data window, counted from
`windowStart` (the last block cut at `windowLast`). `data.ts` reads and caches each block
separately (`loadBlock`, `"use cache"` per block), at most three at a time (`BLOCK_CONCURRENCY`: the
backend has one worker, and each request must answer within the client's 10 s). The Explorer's rule
is unchanged: a view inside the loaded blocks stays in the browser.

**Consequences.** At most 14 windows per day, for the backend and the frontend cache alike; the
ranges that share a block share its entry. The default 7-day view loads two blocks (8 to 14 days).
Most pager steps stay in the browser; one crossing into an older block costs one block. Checked in
headless Chromium on a local build against the OER backend: four steps back, one server request.

## 2026-12-03 — Chat widget z-index: named scale in tokens.css (66d7e9f)

**Context.** The chat launcher was hidden behind the Events day-view (stage/scrim/drawer) and the Data Availability phone sheet. The chat must stay reachable on every page because its context includes what the user is currently looking at (e.g. the open day).

**Decision.** Page-level layers use `var(--z-*)` from `src/styles/tokens.css`; raw values appear only there. Small local values inside components (e.g. `z-index: 1` in `.stageGrid`, up to 50 in acq-globe) stay as plain numbers. The scale as committed:

- `--z-nav: 100` — sticky navigation bar
- `--z-nav-sub: 110` — nav dropdown sub-menu
- `--z-avail-sheet-bd: 9550` — availability bottom-sheet backdrop (≤480 px)
- `--z-avail-sheet: 9600` — availability bottom-sheet panel (≤480 px)
- `--z-events-stage: 9990` — events full-screen zoom stage
- `--z-events-scrim: 9998` — events day-view scrim
- `--z-events-drawer: 9999` — events day-detail drawer
- `--z-events-tip: 10000` — events hover tooltip (portalled to body)
- `--z-chat: 10001` — chat widget, above all full-screen overlays

**Exception:** the events hover tooltip in `Explorer.tsx` keeps a literal `10000` on the portalled inline style, with a comment pointing to `--z-events-tip`. This is the only raw page-level value outside `tokens.css`.

**Rule:** a new full-screen layer gets its own variable in the scale and must stay below `--z-chat`.

**Escape key:** closes only the chat while its panel is open; with the panel closed, Escape reaches the page shortcuts normally.

## 2026-12-04 — Configurable backend request timeout (BACKEND_TIMEOUT_MS)

**Context.** `src/lib/api/client.ts` used a hardcoded `TIMEOUT_MS = 10_000`. Locally over the VPN,
parallel 3-month DA blocks take ~6.3 s inside the cluster but consistently exceed 10 s from a
workstation, surfacing as `ApiError "parse"` (see HANDOFF.md "DA /datatake/ 10 s timeout").
**Decision.** `BACKEND_TIMEOUT_MS` is an optional server-only env variable read per request by
`parseTimeoutMs` (`src/lib/api/timeout.ts`). Parsing rules: a positive integer (ms) → use it;
missing, empty, whitespace, zero, negative, float, or non-numeric → 10 000 (the previous hardcoded
value). Read at request time, not at build time, so it can be changed with a restart.
**Consequences.** Default behaviour is identical to before. Local dev over VPN: set
`BACKEND_TIMEOUT_MS=30000` in `.env.local`.

## 2026-12-11 — Cookie consent and Matomo (PENDING team confirmation)

Status: proposed, not yet confirmed by the team. This changes legacy behaviour (AGENTS.md section
3, rule 6).

- Matomo is loaded with `requireConsent`: no tracking and no Matomo cookies until the visitor
  accepts. The legacy app tracked every visitor from the first page view, also after "No, thanks!".
- Refusing calls `forgetConsentGiven` and `deleteCookies`; accepting calls
  `rememberConsentGiven`.
- When no choice is stored yet, the opt-out widget on `/cookie-notice` shows "Opted out" (nothing
  is tracked) and the banner stays visible until a choice is made.
- Matomo is not loaded at all when `MATOMO_URL` or `MATOMO_SITE_ID` is
  not set at build time.
- The legacy localStorage key `"cookie-consent"` (`"accepted"`/`"refused"`) is kept, so existing
  choices still apply.

2026-12-16: Anthony will deploy Matomo and is checking with Salvatore whether Matomo stays or a
cookieless monitoring option is used. He suggested keeping the legacy behaviour for now; asked him to
confirm, given that the legacy app tracked visitors even after "No, thanks!". Still PENDING.

Record the confirmation, or any change, here when it arrives.

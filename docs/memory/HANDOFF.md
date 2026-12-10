# Handoff

Open work and known issues, newest first. Remove an item when it is resolved.

## Chatbot — inline link actions rendered (2026-12-10, branch `feature/DEVOCS-263-chatbot-UI-integration`)

`<link ref="n" />` markers are replaced inline with the action text and a URL built by
`buildPageLink`. Links open the named page in the same tab via `next/link` (soft navigation);
the chat panel stays open with the conversation intact because the root layout is never
unmounted.

**Staging does not send `actions` yet.** The contract fixture in
`__fixtures__/contract-v3-sample.json` was used for tests. Real end-to-end test pending
SERCO's next version, together with setting `CHATBOT_SEND_REQUEST_ID=true`.

**Datatake links need `from`/`to`** around the observation date ± 3 days (contract §4).
Told Hector 2026-12-10. If the Availability page can open a datatake by id alone, those
dates can be dropped — pending confirmation (contract §4).

**Dev backend has datatakes only from 10 Sep 2026**, so links to older datatakes open an
empty period with no datatake selected. Product decision pending (Giulia, Salvatore).

## Chatbot — event-calendar widget removed (2026-12-10, branch `feature/DEVOCS-263-chatbot-UI-integration`)

Per contract v3 §2.2: `<event-calendar>` is no longer a marker; answers link to the Events page
instead. An `<event-calendar …/>` tag in an answer now surfaces as plain text in the markdown
stream — if it ever appears, it is a chatbot-side bug (the partner should stop sending it).

**Deleted:** `event-calendar.ts`, `event-calendar.test.ts`, `EventCalendar.tsx`,
`event-calendar-view.test.ts`, `calendar-model.ts`, `calendar-model.test.ts`,
`event-calendar.module.css`, `__fixtures__/event-calendar-sample.json`,
`__fixtures__/event-calendar-schema.json`.

**Changed:** `marker-syntax.ts` (removed from TAG_NAMES), `parse-response.ts` (removed from
KNOWN_TAG_NAMES and validateMarker), `types.ts` (removed EventCalendarMarker and payload types),
`AssistantAnswer.tsx`, `actions.ts`, `MarkerPlaceholder.tsx`.

**Kept on purpose:** `__fixtures__/chatbot-sample-calendar.json` — a real chatbot answer (June
2026) kept for an open data question with the backend team. No test uses it; do not delete.

**Note:** the future table format (contract §2.4) has `kind: "event_calendar"` for events tables.
That is a tabular payload rendered through the existing `tabular` marker, not this widget.

**Next:** links via `<link ref="n" />` + `actions` (live on the chatbot today). The other markers
as `<TYPE ref="n" />` and the new table format wait for SERCO's next version.

## Data Availability slow on a cold load (2026-12-03)

Measured on OER with real data (DECISIONS.md 2026-12-03): ~16 s of backend time on a cold load,
from 41 sequential `/datatake/` requests. Fixed in part: slices in parallel (frontend), one-pass
page serialization (backend), both in 4f1f57f.

**Re-measured on OER 2026-12-03** (frontend and backend `sha-4f1f57f`, backend limit 768M, curl
from the application node with both caches empty): **13.0 s cold**, 2.0–2.3 s warm, 877 KB gzip.
The gain is smaller than expected: the three slice builds, timed on `/datatake/` with an expired
window cache, take 6.3 s in parallel against 9.0 s one after another (~3 s each). The backend runs
one uvicorn worker and the build is mostly Python, so parallel builds share one core (GIL). The
~37 remaining pages and the render take the other ~7 s. More workers would not help as is: the
window cache is per process, so pages of one window would rebuild it in each worker. Open:

- **Done 2026-12-03 (branch `feat/DEVOCS-219-availability-range`): only the selected range is
  loaded** (DECISIONS.md 2026-12-03). Default 7-day view: 3,314 datatakes, 93 KB gzipped, against
  39,171 and 877 KB. **Deployed on OER 2026-12-03 (frontend `sha-98a290c`), cold loads from the
  application node:** 7D 1.5 s (13.0 s before), 1D 0.2 s, 30D 5.5 s, 3M 12.6 s (as before: same
  three slices). Still open: the 3M and 30D cold loads; a slimmer timeline payload (no products)
  would shrink every range. The range switch was checked in headless Chromium on a local build,
  not yet in a browser on OER.
- **Pager cost found after that deploy, fixed by 7-day blocks** (DECISIONS.md 2026-12-03, branch
  `feat/DEVOCS-219-availability-blocks`): exact ranges made each pager step a ~5 s backend build and
  grew the backend to 598 MiB. **Deployed on OER 2026-12-03 (frontend `sha-401cd04`):** 7D 1.2 s
  cold; 7D pager steps 0.2–0.3 s, 1.7 s when one crosses into an older block; 30D pager steps
  0.6 s (5 s each before); 3M 8.7 s cold (12.6 s); backend memory flat (598 → 585 MiB, still what
  the exact-range test left: Python keeps it until a restart). The frontend held all 14 blocks
  after the run, 217 MiB of 512 (heap limit 259 MB): watch it for `Exited (139)`.
- **`/readyz` 503 under load:** seen three times on OER, each during a slow load or a deploy, then
  200 again. It only pings OpenSearch, so a ping timing out while the cluster serves the slice scans
  fits, but the cause is not verified.
- **The API client's 10 s timeout covers the body.** On OER three parallel slice builds take ~6.3 s
  (3M view, cold); from a workstation over the VPN they pass 10 s and the page shows its degraded
  notice. Not seen inside the cluster, but the margin is small.
- **The window build (~3.2 s for 31 days) is not profiled:** how it splits between the OpenSearch
  scrolls (default page of 1000: ~13 pages of datatake documents and ~43 of S3/S5 product
  documents per slice) and the Python status rules is unknown.
- **Backend memory:** ~457 of 512 MiB on OER before this change; the OER limit is 768M since
  2026-12-03 (277 MiB used right after a cold load).

## Chatbot — contract v3 request side implemented (2026-12-10, branch `feature/DEVOCS-263-chatbot-UI-integration`)

Details and to-do list: [features/chatbot.md](features/chatbot.md), "Next contract". Branch merged
with develop on 2026-12-03 (1148 tests, type-check, lint clean).

Contract file: `docs/design/chatbot-contract-v3.md` (partner's version 3, 9 Dec 2026).
**Done (2026-12-10):**

- **`request_id` sent back on each assistant turn.** `ChatWidget.tsx` stores the raw response and
  `request_id` in component state (unchanged); `buildRequestMessages` in `build-request.ts` now
  includes it on assistant messages in the outgoing `messages` array.
- **`buildContextFilters` wired into the outgoing context.** `buildChatContext` (also in
  `build-request.ts`) replaces `buildPageContext` in `ChatWidget.tsx`. Sends the positive-list
  contract vocabulary; maps `acquisitionsEarth` → `acquisitionsGlobe`; omits context entirely for
  pages outside the five the contract understands (home, availability, events, processors,
  acquisitionsGlobe).
- **`context.url` and `context.description` no longer sent** (staging returns 422
  "extra_forbidden" for both, tested 2026-12-10; both are optional in the contract). `validContext`
  still accepts `url` and `description` from the client. `context.selection` was already removed.
- **`request_id` on assistant messages is behind `CHATBOT_SEND_REQUEST_ID`** (default `false`,
  stripped before the chatbot call). Set to `"true"` once SERCO deploys the contract-v3 version
  that accepts it, then remove the setting. Staging returns 422 "extra_forbidden" for it.
- **`validMessages` and `validContext` moved to `request-validation.ts`** so they can be tested
  without the `"use server"` restriction of `actions.ts`.
- **Local types in `src/lib/chatbot/client.ts`** replace the generated schema aliases for
  `ChatMessage`, `SentiBoardContext`, `ChatRequest` until `schema.d.ts` is regenerated from
  SERCO's new OpenAPI version. `ChatResponse` stays from the schema (already has `response` and
  `request_id`).
- **`buildPageContext` is now unused in production code** (only called by its own tests in
  `page-context.test.ts`). It is kept — not deleted.

**Still waiting on:**

- **Giulia:** keep `<tabular>` / `<temporal-plot>` widgets (SERCO, MVP use cases) or Markdown
  tables only (her system prompt)?
- **Friday meeting with SERCO:** who provides `displayed` (KPIs, selected item): UI or backend.
- **SERCO:** new OpenAPI with `actions` and `<TYPE ref="n" />` markers; whether the chatbot can
  get the SentiBoard event id.
- **Next slices:** `<event-calendar>` is dropped from the contract (links to Events page instead);
  link actions in `actions[]` (the ref-based format for tabular/temporal-plot/gauge is being
  tested by SERCO); `displayed` sent by the UI page by page; row links from `datatake_ref`,
  `event_id`, `release_ref` ID columns.

## Own indices renamed to `senti-*` / `ocs-processor` (2026-11-26)

Code on `develop` since 0002b11 (DECISIONS.md 2026-11-26). Dev cluster done the same day: backend
`sha-0002b11` deployed, data copied, the list routes serve the same counts as before. Open:

- **Check the pages on dev in a browser:** Events, News, Processors (not done).
- **A write through the API on dev** (create then delete a test news item): the account only got
  `indices:data/write/bulk` on 2026-11-26; writes are untested.
- **SERCO chatbot:** does its own configuration name `anomaly` or `news`? Unknown. If it does, it
  now reads write-blocked copies that will be deleted.
- **Old indices and templates** on dev are kept as a rollback copy, to delete on the team's word
  (csc-ocs-ansible `docs/ROADMAP.md`, "sentiboard: old index names deleted").
- **Prod:** the same steps (account, deploy, copy) when the new Sentiboard goes there.

## ESA acquisition plans — collector and `GET /acquisition-plan/` (2026-11-24)

Backend and collector done and deployed on OER (STATE.md). Open:

- **Frontend (not started, frontend owner):** read `GET /acquisition-plan/?date_from&date_to&satellite`
  for the real planned swaths. Match a plan to its `/datatake/` entry by
  `id == "<satellite_unit>-<datatake_id>"`. Footprint longitudes may go past ±180 where a swath
  crosses the dateline (on purpose: the ring never wraps the globe). Regenerate
  `sentiboard-frontend/api/openapi.json` to get the types. Replaces the legacy
  `/api/acquisitions/acquisition-plans/<mission>/<satellite>/<day>` KML route.
- **maas-collector release:** OER runs `maas-collector:sha-da8ece7` (develop, after the
  `feature/simplehttp-links` merge); no release tag holds it yet (latest 3.14.4).
- **History:** a first run collects plan files from 7 days before; the older files still on the ESA
  pages (~85 locally) need one wider run if wanted.

## Chatbot — invalid marker placeholder (2026-11-17, branch `feature/DEVOCS-263-chatbot-UI-integration`)

Slice 5 complete. Known markers with missing required attributes now render as "This
chart/table/calendar/KPI couldn't be displayed. Try asking again." instead of raw XML.
New files: none. Updated: `types.ts` (`InvalidMarkerSegment`, `Segment`), `parse-response.ts`
(known-tag invalid path), `MarkerPlaceholder.tsx` (invalid prop), `AssistantAnswer.tsx` (wire
invalid-marker), `__fixtures__/responses.ts` (`RES_LIVE_TEMPORAL_PLOT_MISSING_COLS`).
Tests: 908 total (4 new). Lint, type-check, build clean.

**Partner issue to report:**

- **temporal-plot emitted without required `date_column`/`numeric_column` (2026-11-17 live
  sample).** The partner's chatbot sent
  `<temporal-plot data_id="artifact_5c7f03953f514cabb0d316327ef2d3c3" title="Sentinel-1A daily completeness – June 2026" />`
  with no `date_column` or `numeric_column`. The guide (§3) makes both required. The raw marker
  is in `__fixtures__/responses.ts` as `RES_LIVE_TEMPORAL_PLOT_MISSING_COLS`. Until the partner
  fixes this, every such `temporal-plot` renders the "This chart couldn't be displayed" placeholder.

## Chatbot — event-calendar widget (2026-11-16, branch `feature/DEVOCS-263-chatbot-UI-integration`)

Slice 4 complete. New files: `calendar-model.ts`, `calendar-model.test.ts`, `EventCalendar.tsx`,
`event-calendar.module.css`, `event-calendar-view.test.ts`,
`__fixtures__/chatbot-sample-calendar.json`. Updated: `AssistantAnswer.tsx` (wire `EventCalendar`),
`chart.module.css` (reduce title–chart gap: `margin: 0` on `.title` and `.readout`, `min-height`
14 px). Tests: 904 total (367 new). Lint, type-check, build clean.

**Partner API observations (Slice 4 — event calendar):**

- **"Dashboard" origin excluded at data migration.** 2 tickets in the sample carry
  `origin: "Dashboard"`. SentiBoard excludes these anomalies at data migration; they are not shown
  anywhere in SentiBoard. The chatbot returns them because it queries OpenSearch directly. The
  calendar widget displays them (they have valid categories), so users may see tickets the main Events
  page never shows.
- **31 tickets with null origin, 37 with category "other".** The Events page shows only five
  origin types (Acquisition, Production, RFI, Satellite, Other). Null-origin tickets arrive from the
  chatbot as category "other". The calendar renders them under the "Other" label, which is correct but
  may confuse users who expect origin-based filtering.
- **Placeholder descriptions ("TBC") and trailing-space titles.** The model trims titles and
  descriptions but does not filter placeholder text. "TBC" descriptions will show a collapsed
  `<details>` with "TBC" inside; the partner should substitute real text or leave the field empty.
- **Calendar marker sent without a title.** The title-fallback rule handles this correctly:
  the payload title (`"Anomaly calendar"` in the sample) is used. No change required.
- **event_data_id overlays deferred.** `TemporalPlotMarker.event_data_id` and
  `context_event_data_id` reference calendar data that could be overlaid on temporal plots as vertical
  markers. Not implemented in this slice.

## Assistant (chatbot widget) — follow-ups (2026-11-13, branch `feature/chatbot-widget`)

Done and verified, see [features/chatbot.md](features/chatbot.md). Open:

- **Tables and calendars.** `GET /chat/data/{data_id}?request_id=…` returns `TabularDataResponse` /
  `EventCalendarDataResponse`; the `data_id` is **not** a field on `ChatResponse` — it is embedded in
  the marker text inside `ChatResponse.response` and already extracted by `parseResponse` (into
  `WidgetSegment.marker.data_id`). Slice 2 needs a Server Action that calls
  `GET /chat/data/{data_id}?request_id={requestId}` (the `requestId` is now stored on each
  assistant `Message` in `ChatWidget`), and renderers for `TabularDataResponse` and
  `EventCalendarDataResponse`.
- **Context fields.** `url`/`now` travel inside `filters` because `SentiBoardContext` rejects extra
  fields. If the chatbot adds proper fields, move them (`page-context.ts`) and refresh the contract
  (`CHATBOT_URL=… pnpm gen:chatbot:refresh`).
- **State not in the URL** is not sent: the processors search text before it reaches `q`, the
  acquisitions search box, the events open day.
- **Deployment.** The chatbot has no auth and exposes raw OpenSearch queries: keep it reachable only
  from the frontend's network. No rate limiting on the Server Action yet.
- **Auth.** When OIDC lands (AGENTS.md §4), decide whether the assistant is public or signed-in only.

## Chatbot — temporal-plot and count-histogram charts (2026-11-16, branch `feature/DEVOCS-263-chatbot-UI-integration`)

Slice 3 complete. New files: `chart-model.ts`, `chart-model.test.ts`, `TemporalChart.tsx`,
`CountChart.tsx`, `chart.module.css`, `temporal-chart-view.test.ts`, `count-chart-view.test.ts`,
`__fixtures__/chatbot-sample-temporal.json`, `__fixtures__/chatbot-sample-histogram.json`.
Updated: `types.ts` (`TabularPayload` gains `temporal_rows?` and `aggregation?`), `actions.ts`
(`parseTabularPayload` passes them through), `AssistantAnswer.tsx` (wire new charts),
`data-table.module.css` (`margin-top: 12px` on `.wrap`).

**Partner API observations (Slice 3):**

- **temporal_rows vs aggregation.time_series duplicate.** The temporal payload carries both
  `temporal_rows` (raw floats, e.g. `completeness_percentage: 98.92636013918873`) and
  `aggregation.time_series` (same rows with values rounded to 3 d.p. plus `expected_sensing` /
  `available_sensing` human-readable strings). Slice 3 uses `temporal_rows` exclusively; the
  `aggregation.time_series` field is ignored. The partner should drop the duplicate.
- **temporal_rows also carries all raw rows (3 771).** The `rows` array in the temporal payload
  holds every individual datatake (3 771 rows in the sample). The chart ignores `rows` and plots
  only `temporal_rows` (29 aggregated daily buckets). The DataTable widget, if placed on the same
  `data_id`, would show all 3 771 raw rows.
- **Sentinel-1 datatake IDs are bare numbers.** `datatake_id: "534799"` for S1; Sentinel-3 uses
  full codes such as `"S3A-141-195"`.
- **event_data_id / context_event_data_id on TemporalPlotMarker** — overlay logic deferred. These
  attributes are parsed and typed but not rendered. When the calendar slice is implemented, the
  temporal chart should overlay the referenced event data as vertical markers on the x-axis.

## Chatbot — tabular data fetch + DataTable (2026-11-16, branch `feature/DEVOCS-263-chatbot-UI-integration`)

Slice 2 complete. New files: `table-model.ts`, `DataTable.tsx`, `data-table.module.css`,
`__fixtures__/chatbot-sample-tabular.json`. Updated: `actions.ts` (+`getChatData`), `types.ts`
(+`TabularPayload`), `AssistantAnswer.tsx` (wire `DataTable`), `ChatWidget.tsx` (pass `requestId`).

**Partner API observations (Slice 2):**

- **Duplicated rows.** The `/chat/data/{id}` endpoint returns 143 rows for the sample query, of
  which only 31 are distinct — the chatbot is sending duplicate rows. The UI shows rows as received
  and does **not** deduplicate. This is a known bug on the partner side.
- **Raw microsecond columns alongside readable ones.** The endpoint sends both `expected`
  (integer microseconds) and `expected_sensing` (human-readable string such as "44 min 0 sec"),
  and likewise `available` / `available_sensing`. The UI hides the raw columns pairwise when
  the readable counterparts are present.
- **Marker title vs payload title mismatch.** The `title` attribute on the `<tabular …/>` marker
  and the `title` field in the payload body can differ. The marker title takes precedence; the
  payload title is used as fallback. The partner should align these.

## Chatbot — answer parsing; UI components not done (2026-11-13, branch `feature/DEVOCS-263-chatbot-UI-integration`)

Modules now in `sentiboard-frontend/src/features/chat/`: `types.ts`, `marker-syntax.ts`,
`parse-response.ts`, `event-calendar.ts`, plus tests and `__fixtures__/`. No React components, no
network calls. All lint/type-check/test/build checks pass.

**Not done / open:**

- **Streaming endpoint (SSE)** — progress events over a streaming endpoint are planned but the
  endpoint is not available yet (not in OpenAPI v0.1.5).
- **Marker form decided (2026-12-03):** `<TYPE ref="n" />` with arguments in `actions` (next contract,
  see features/chatbot.md). Only `marker-syntax.ts` and its tests know the delimiter.
- **UI components** — table, temporal-plot, count-histogram and event-calendar done (Slices 2–4).
  Remaining: artifact-backed KPI (no schema yet).

## Acquisitions — backend routes and real-data wiring (2026-11-17, branch `feature/DEVOCS-219-acquisitions-backend`)

Done and verified (tests, build, end to end on seeded data), see [features/acquisitions.md](features/acquisitions.md)
and DECISIONS.md 2026-11-17. **On `develop` since af41c8b (2026-11-17).** OER release prepared in
csc-ocs-ansible `playbooks/deploy_stack/sentiboard.dev.yml` (uncommitted there): both image tags
`sha-af41c8b` (not yet seen in docker-dev-group: no route from the workstation), backend egress via
the squid `192.168.80.2:3128` for Celestrak (squid allowlist unverified: after the deploy,
`/sentiboard/backend/orbit/` must answer 200). Open:

- **Checked on a production sample (2026-11-17**, 4788 docs read from the cluster behind
  Technical-Dashboard `.prod.env`, which names itself `ocs-e2e-cluster`): index names end in
  `-dd-das` ✓; passes live in `cds-cadip-acquisition-pass-status-static` ✓ (pattern matches); S1/S2
  `_id` = `key` = e.g. `S1C-84679` ✓ (`datatake_id` is the bare number); `satellite_id` is the unit
  ✓; `ground_station` ∈ SGS/INS/MTI/MPS/NSG ✓ (Maspalomas without underscore here); the indices
  hold **planned** datatakes up to ~11 days ahead (hiding not-started ones is needed). Volume over
  7 days: ~4.8k S1, 2.2k S2 docs; 7.4k S3, 3.8k S5 product docs; 1.4k passes.
- **Legacy rule vs real data — decide (parity, AGENTS.md §3.6):** S5 L1B products have
  `product_level: "L1_"`, but the legacy S5 tag is `"L1B"`, so S5 L1 is never counted (legacy and
  port alike; S5 completeness = L2 only). S1 carries a pseudo-product `OUT_OF_MONITORING` and AIS
  `AI_RAW__0_`, both levelless (ignored by completeness, shown as UNKNOWN on the page).
- **Prod sample loaded into the OER dev cluster (2026-11-17).** `ocs-dev-opensearch` (OpenSearch
  3.0.0, `http://172.28.89.2:80/opensearch/client/`; mind the explicit `:80`, opensearch-py
  otherwise dials 9200, the prototype cluster) had no `cds-*` index: 9 indices created from the
  MAAS-CDS template mappings, 4788 documents (150 S1, 100 S2, 40 S3 + 40 S5 datatakes with their
  products, 1464 passes, window 2026-11-10 → 11-18). Written by the new account `cds-import`
  (csc-ocs-ansible `scripts/opensearch-accounts/accounts.yml`, dev only; password in
  `playbooks/deploy_stack/secrets/cds-import.dev.vault.yml`). `admin` could not: `admin_role` lacks
  the cluster-level `indices:data/write/bulk`. Data checked through the backend code (330
  datatakes, filters and pass sort OK). Static: no engine refreshes it.
- **`sentiboard-backend` OpenSearch account needs scroll** (the `/datatake/` scroll scan; the
  actions are cluster-level). Added to `accounts.yml` (csc-ocs-ansible, uncommitted) and **applied on
  dev 2026-11-17** by the operator (role update only); verified: the scroll scan as
  `sentiboard-backend` returns the 330 sample datatakes. **Still to do on ope** when it gets the account.
- **Legacy rule vs real data — decide (parity, AGENTS.md §3.6):** S5 L1B products have
  `product_level: "L1_"`, but the legacy S5 tag is `"L1B"`, so S5 L1 is never counted (legacy and
  port alike; S5 completeness = L2 only). S1 carries a pseudo-product `OUT_OF_MONITORING` and AIS
  `AI_RAW__0_`, both levelless (ignored by completeness, shown as UNKNOWN on the page).
- **Prod sample loaded into the OER dev cluster (2026-11-17).** `ocs-dev-opensearch` (OpenSearch
  3.0.0, `http://172.28.89.2:80/opensearch/client/`; mind the explicit `:80`, opensearch-py
  otherwise dials 9200, the prototype cluster) had no `cds-*` index: 9 indices created from the
  MAAS-CDS template mappings, 4788 documents (150 S1, 100 S2, 40 S3 + 40 S5 datatakes with their
  products, 1464 passes, window 2026-11-10 → 11-18). Written by the new account `cds-import`
  (csc-ocs-ansible `scripts/opensearch-accounts/accounts.yml`, dev only; password in
  `playbooks/deploy_stack/secrets/cds-import.dev.vault.yml`). `admin` could not: `admin_role` lacks
  the cluster-level `indices:data/write/bulk`. Data checked through the backend code (330
  datatakes, filters and pass sort OK). Static: no engine refreshes it.
- **BLOCKER for deploying `/datatake/`: `sentiboard-backend` OpenSearch account needs scroll.**
  The route reads with a scroll scan; `indices:data/read/scroll` and `…/scroll/clear` are
  cluster-level and missing (403 checked on dev). Added to `accounts.yml` (csc-ocs-ansible,
  uncommitted); an operator runs `opensearch-accounts.py apply --only sentiboard-backend` (plan:
  role update only). Same for ope when it gets the account.
- **Data Availability payload at production volume.** The Explorer gets every datatake of three
  months as props (~250 B each): about 90k datatakes in production, i.e. tens of MB per page.
  Fine on the dev sample (330). Needs a compact or server-filtered shape before production.
- **Celestrak has no SENTINEL-3C** (2026-11-17), though passes for S3C exist: S3C datatakes would
  be skipped as "no-orbit".
- **Downlink station** is a heuristic (DECISIONS.md). EDRS passes (`cds-edrs-acquisition-pass-status`)
  are not read, so relayed S1/S2 datatakes may get a ground station that did not receive them.
- **Globe model limits** (unchanged engine, `acqGeometry.ts`): fixed 98.6° inclination and always the
  descending branch, so ascending S1/S3 datatakes are drawn with the track in the wrong direction;
  footprints centred on nadir (S1 SAR is right-looking).
- **Deployment:** the backend needs outbound HTTPS to celestrak.org (`CELESTRAK_TLE_URL`).
- **`ported` still false** for both acquisitions routes (noindex, not in sitemap): flip after the
  real-data check.
- `pnpm memory:check` still does not exist.

---

## Acquisitions — Slice 7: mock data removed, ready for PR (2026-11-10, branch `feature/DEVOCS-219-acquisitions`)

Deleted: `src/features/acquisitions/mock-data.ts`.

Updated files:

- `src/features/acquisitions/stations.ts` — new; `COPERNICUS_STATIONS: Station[]` with the 5 real fixed positions (values from prototype mock-up `AcquisitionsGlobeEarth.tsx` STATIONS constant)
- `src/features/acquisitions/data.ts` — `getAcquisitions(dayKey)` now returns `{ datatakes: [], stations: COPERNICUS_STATIONS }` with a TODO for the real endpoint
- `src/app/acquisitions-globe-earth/page.tsx` — removed `resolveMockTimes`, `dayMs`, early-return; always adapts and renders `AcquisitionsGlobe`
- `src/app/acquisitions-globe/page.tsx` — same
- `src/features/acquisitions/AcquisitionsGlobe.tsx` — removed `simDayMs2` duplicate (uses `simDayMs`); replaced 6 inline `navigate(...)` calls with `navigateRef.current(...)`; deleted the `navigate` function; added `<p className={s.empty}>Acquisition data is not available yet.</p>` between toolbar and globe when `data.datatakes.length === 0`

ESLint: 0 errors, 0 warnings. `tsc --noEmit`, 468/468 tests, `pnpm build` clean (both routes PPR ◐).

**What to check in the browser:**

- `/acquisitions-globe-earth` loads; globe shows with 5 station markers and sim clock running; KPIs show 0 / "—"; toolbar renders (all dropdowns empty); empty-state message "Acquisition data is not available yet." appears between toolbar and globe.
- `/acquisitions-globe` same with stylised planet.
- No console errors.

---

### Backend endpoint contract (for the backend team)

`getAcquisitions(dayKey)` in `src/features/acquisitions/data.ts` is the stub to replace. `dayKey` is a date string `YYYY-MM-DD` (UTC). The page needs:

**Per datatake** (fields of `RawAcqDatatake`, which is `AcqDatatake` without `comp`/`cls` — those are derived by the adapter):

| Field       | Type                                             | Notes                                                             |
| ----------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| `id`        | `string`                                         | Unique datatake identifier                                        |
| `sat`       | `string`                                         | Full satellite name, e.g. `"Sentinel-2A"`                         |
| `unit`      | `string`                                         | Short unit code, e.g. `"S2A"`                                     |
| `station`   | `string`                                         | Downlink station name                                             |
| `lat`       | `number`                                         | Footprint centre latitude (degrees)                               |
| `lon`       | `number`                                         | Footprint centre longitude (degrees)                              |
| `swathKm`   | `number`                                         | Swath width in km (used for footprint geometry)                   |
| `periodMin` | `number`                                         | Orbital period in minutes (used for trail and ahead-track)        |
| `startIso`  | `string`                                         | Sensing start time, ISO 8601 UTC                                  |
| `sensingS`  | `number`                                         | Sensing duration in seconds                                       |
| `status`    | `string`                                         | `"Published"` \| `"Processing"` \| `"Failed"`                     |
| `mode`      | `string`                                         | Instrument mode label, e.g. `"IW · DV"`                           |
| `absOrbit`  | `string`                                         | Absolute orbit number (zero-padded string)                        |
| `levels`    | `AcqLevel[]`                                     | Product types with pct per level (drives `comp`/`cls` in adapter) |
| `kmlLink`   | `{ url: string; filename: string }` _(optional)_ | Acquisition plan KML download                                     |

**Ground stations** are real fixed positions committed in `src/features/acquisitions/stations.ts` — the backend does not need to serve them.

**Decided 2026-11-17 — datatakes with a future `startIso`:** hidden (DECISIONS.md 2026-11-17). The stub above was replaced by the real backend routes; this contract table is historical.

---

## Acquisitions — Session 6b: Slice 6 audit fixes (2026-11-10, branch `feature/DEVOCS-219-acquisitions`)

Updated files:

- `src/features/acquisitions/model.ts` — `kpiStats`: `acquiredPct` now counts `status !== "Failed"`; `failedCount` stays `comp === 0`
- `src/features/acquisitions/model.test.ts` — 8 new kpiStats tests (468 total); covers Failed-with-comp-gt-0
- `src/features/acquisitions/AcquisitionsGlobe.tsx` — F2: `log.warn` via `logger("acquisitions-globe")`; F7: simbar span = `YYYY-MM-DD HH:MM:SSZ`, `<small>SIMULATION TIME</small>`; F8: station cap/ring/link all `0x00e5ff` (cap 0.06, ring 0.28, link 0.75 dashSize 0.006 gapSize 0.006); removed `fillColour` helper and its CSS-root setup (now unused)
- `src/features/acquisitions/DatatakePanel.tsx` — F4: KPI horizontal (big % beside sensing/missing); F5: 15 record rows matching mock-up (`noZone`, `isoPlus`, mode/pol parse, station-code lookup, "NA" for missing); F6: SVG close button
- `src/features/acquisitions/acq-globe.module.css` — F3: `.fdropBody`/`.fdropInner` in reduced-motion block; F4: `.dtkKpi` horizontal, `.dtkAside` flex-column, `.dtkNote` added; F6: `.acqClose` border 0 background none; F9: `.acqRecord > div:last-child` bottom border; F10: `.dtkId` `clamp(25px, 2.6vw, 36px)`, line-height 0.95, uppercase; F11: scrub track 5px `#00e5ff`, thumb 11px white box-shadow

ESLint: 0 errors, 0 warnings. `tsc --noEmit`, 468/468 tests, `pnpm build` clean (both routes PPR ◐).

**ESLint disable comments confirmed real (kept in place):**

- `AcquisitionsGlobe.tsx:427` — `set-state-in-effect`: `setDisplayedDtk` inside a `useEffect` (the timer-delayed unmount path). Lint flags it without the comment.
- `AcquisitionsGlobe.tsx:1172-1178` — `react-hooks/immutability`: `.visible` mutations on Three.js mesh refs inside a `useEffect`. Lint flags it without the comment.

**Prototype ref (acquisitions):** `docs/design/acquisitions-prototype-ref.md`

---

## Acquisitions — Session 6: datatake detail panel (2026-11-10, branch `feature/DEVOCS-219-acquisitions`)

New files:

- `src/features/acquisitions/DatatakePanel.tsx` — panel component (eyebrow, ID, satellite, status pill with glow, close button, completeness KPI, sensing/missing, 15 record rows after 6b fixes)

Updated files:

- `src/features/acquisitions/AcquisitionsGlobe.tsx` — selection via `?datatake=` URL param; `displayedDtk` state with 500 ms fade-out delay; `navigateRef`, `urlViewRef`, `filteredDatatakesRef` stable refs (render-body assignment); `selectedDtkIdRef`, `selectedSatUnitRef`, `prevDtkIdRef`; extended document keydown handler (`[`/`]` cycle, `Enter` play/pause, `Escape` → close dropdown then deselect); fly-to `useEffect` with out-first (1.2) when switching while zoom > 1.6; `fitZoom` + `geoDistRad` helpers; globe picking via `THREE.Raycaster` in `onPointerUp`; `⌖` deselects when something is selected; footprint pulse + selected visuals in rAF; `aheadTrail` (`LineDashedMaterial`) shown for selected satellite; side column JSX (`hasSel`, `sideCol`, `dtkRail`)
- `src/features/acquisitions/acq-globe.module.css` — `.sideCol`, `.hasSel`, `.dtkRail`, `.dtkBlock`, `@keyframes acqIn`, `.eyebrow`, `.dtkHead`, `.acqHeadR`, `.pill`, `.acqClose`, `.dtkId`, `.mission`, `.dtkKpi`, `.big`, `.dtkAside`, `.gap`, `.acqRecord`; responsive (< 980 px panel drops below globe); reduced-motion

ESLint: 0 errors, 0 warnings. `tsc --noEmit`, 460/460 tests, `pnpm build` clean (both routes PPR ◐).

**Key implementation decisions (Session 6):**

- **Selection = URL `?datatake=`**: selecting calls `navigateRef.current({ ...view, datatake: id })` via globe pick or `]`/`[` keys; deselect sets `datatake: null`; this is the same filter the toolbar Datatake dropdown uses (Decision 5).
- **`navigateRef.current` / `urlViewRef.current` / `filteredDatatakesRef.current`** updated in `useLayoutEffect([view, filteredDatatakes])`, which runs synchronously after DOM mutations and before paint — no event handler can read a stale ref between render and the first frame.
- **`displayedDtk` delayed unmount**: a 500 ms `window.setTimeout` keeps the panel mounted during the CSS opacity fade-out. Re-select cancels the timer.
- **`fitZoom` without d3**: haversine `geoDistRad` replaces `d3.geoDistance`; formula `z = want / (baseR × sin(far))` where `want = 0.3 × min(W,H)`, `baseR = 0.39 × min(W,H)`, clamped `[1.4, 5]`.
- **Globe picking NDC correction**: `ndcY = -(py/H)×2 + 0.92` corrects for `setViewOffset(W, H, 0, 0.04×H, W, H)` so the ray origin is accurate.
- **Trail color changed to white**: changed from status hex to `0xffffff` at 0.28 opacity (matches prototype spec §7); selected satellite uses 0.70 opacity. This is a visual correction from Session 3's deviation from the prototype.
- **Outline opacity changed to 1.0**: matches prototype spec §7 (was 0.55).
- **`aheadTrail`** uses `THREE.LineDashedMaterial` (dashSize 0.025, gapSize 0.05). Needs `computeLineDistances()` after each position update.
- **`[`/`]` cycle**: sorts visible datatakes by `satGroupOf(sat)` then `id`; `-1` current index → `]` goes to index 0, `[` goes to last.
- **`Escape` chain**: close open dropdown first; if none open, deselect; this extends the existing single document handler (not a second one).

**Browser checks (Session 6):**

1. Load `/acquisitions-globe-earth`. Nothing selected on load, stageRow has no `.hasSel` class, side column invisible.
2. Click a footprint footprint — `?datatake=<id>` appears in URL; side column slides in (820 ms); panel fades in with 380 ms delay; panel shows datatake ID, satellite, status pill, completeness, sensing time, 6 record rows.
3. Deep link: `?datatake=<id>` — panel opens immediately with the correct datatake.
4. Click the selected footprint again → deselect; panel fades out; side column collapses; view flies back to HOME_VIEW.
5. Click empty globe → deselect.
6. `⌖` button: when something selected → deselect + fly to HOME_VIEW. When nothing selected → reset to HOME_VIEW (original behaviour).
7. Press `]` to cycle to next visible datatake. Globe flies to it (out-first if switching while zoomed in). Press `[` for previous.
8. Press `Enter` → toggles play/pause. Press `Escape` → closes dropdown if open, else deselects.
9. Navigate to `?datatake=DT001` then Back → URL and panel revert correctly.
10. Navigate to `?datatake=DT001`, then click another footprint → out-first zoom if currently zoomed in (zoom > 1.6).
11. Under `prefers-reduced-motion`: panel appears instantly; side column jumps; fly-to is instant.
12. At ≤ 980 px: side column drops below globe at full width.

---

## Acquisitions — Session 5: filter toolbar + KPIs (2026-11-10, branch `feature/DEVOCS-219-acquisitions`)

Updated files:

- `src/features/acquisitions/AcquisitionsGlobe.tsx` — `useSearchParams` + `parseAcqView` → `view`; three-tier filter cascade (`satFilteredDatatakes` → `satDayDatatakes` → `filteredDatatakes`; `dropdownDatatakes` = sat + day + search); KPI row; toolbar with Satellite / Day / Datatake dropdowns and Search; visibility effect `[scene, prepared, filteredDatatakes, ...]` toggles `.visible` on `footprintMeshesRef` without rebuilding geometry; `filteredUnitsRef` hides satellite dots/trails in rAF; Escape closes open dropdown (single document handler, no canvas Escape — `0` already resets view); outside-click handler; `openDropdownRef` synced via `useEffect`
- `src/features/acquisitions/acq-globe.module.css` — KPI row, toolbar, in-flow dropdowns (`.fdropOpen` class-driven: `grid-template-rows: 1fr` + `visibility: visible; transition-delay: 0s`), calendar, search, responsive breakpoints

ESLint: 0 errors, 0 warnings. `tsc --noEmit`, 460/460 tests, `pnpm build` clean (both routes PPR ◐).

**Key implementation decisions:**

- **`navigate` uses `history.pushState`** (not `replaceState`), same as availability's Explorer. All filter changes push a new history entry so Back/Forward works.
- **Search query is never auto-cleared** (not on pick, not on dropdown close) — this matches the mock-up exactly (mock-up lines 1907–1919: `setSearchQuery` is only called in `onChange`; there is no clear-on-pick or clear-on-close).
- **In-flow dropdowns** (Decision 1): `.fdropOpen` class on the `.fdrop` element drives `grid-template-rows` animation on `.fdropBody` and reveals `.fdropInner` immediately (`transition-delay: 0s`). Closing delays `visibility: hidden` by 420 ms so the collapse animates before items disappear. No `inert`, no inline `style` for the grid rows.
- **Stale params treated as absent** (approval item 5): if the URL has e.g. `?satellite=S2A&day=2023-01-01`, `satDayDatatakes` returns `[]`, KPIs show 0/—, globe shows no footprints, and the URL is never replaced. Mock-up lines 674–692 have the same behaviour (no URL side-effects in the cascade).
- **`openDropdownRef`** updated in `useEffect([openDropdown])`, not during render (approval item 2).
- **Visibility effect** declared after geometry effect and uses `[scene, prepared, filteredDatatakes, view.satellite, view.datatake]`; when `scene` or `prepared` changes both effects run in declaration order (geometry first, visibility second), so `footprintMeshesRef.current` is populated before the visibility effect reads it (approval item 3).
- **`calMonth` initial value** from `nowMs` prop, not `new Date()` (approval item 4).
- **`react-hooks/immutability`** suppressed with `/* eslint-disable/enable react-hooks/immutability */` around the Three.js `.visible` mutations in the visibility effect — same pattern as the geometry effect's `exhaustive-deps` disable.

> **Reversed by DEVOCS-219 (2026-11-30, bugfix/DEVOCS-219-frontend-bugs):** "Search query is
> never auto-cleared" and "the URL is never replaced" (the two bullet points above) were
> superseded. Arrival defaults now replace stale URL params via `replaceState`
> (`pickArrivalView`, `defaults.ts`), and changing the day clears the search text. See
> DECISIONS.md 2026-11-30 decisions 1 and 4.

**What is NOT in Slice 5:**

- Datatake detail panel (open on pick, close on deselect, fly-to on open)
- Deselect with Escape (Slice 5; `0` already resets the view)
- Footprint pulse / selected-trail highlight

**Browser checks (compare vs mock-up):**

1. Load `/acquisitions-globe-earth`. KPI row with four figures appears above the globe. Date heading shows "9 – 10 November 2026".
2. Open Satellite dropdown → list expands in-flow, globe stays below; caption turns cyan. Pick "S2A" → URL gets `?satellite=S2A`, only S2 footprints visible, S1/S3 satellite dots hidden.
3. Open Day → calendar shows November 2026; only today (10) is a `<button>` with cyan dot; all other days are plain `<span>` (no click). Picking 10 adds `&day=2026-11-10`; heading changes to "10 November 2026".
4. Type in Search → Datatake dropdown opens. Enter picks the first visible item. URL gets `?…&datatake=<id>`. Globe shows only that footprint; KPIs count one datatake.
5. Press Escape → open dropdown closes. No globe reset. `0` key still resets the view.
6. Browser Back → URL reverts, filters and globe update without geometry rebuild.
7. Navigate to `?satellite=S2A&day=2023-01-01` → no redirect; KPIs show 0/—; URL unchanged.

---

## Acquisitions — Session 4: visual bug fixes (2026-11-10, branch `feature/DEVOCS-219-acquisitions`)

Fixed after first browser comparison against mock-up. All checks pass; ready to commit.

**Fixes applied:**

1. **Badge labels invisible** — the parent useEffect was reassigning `stationBadgeRefs.current` and `satBadgeRefs.current` to new null-filled arrays after React had already populated them via mount ref callbacks. Removed those two lines.

2. **Night-side terminator missing** — the globe was just showing daytime over Europe at 18:35 UTC; the day/night shader was working correctly. `findEarthMesh` found the sphere (confirmed with temporary diagnostic logging, now removed).

3. **No starfield** — added `<SpaceBackdrop page={-1} paused={!stageVisible} />` before the canvas wrapper. `stageVisible` is React state (safe during render). `prefers-reduced-motion` handled inside `SpaceBackdrop`'s own `turn` effect.

4. **Footprints hidden / notched** — fan triangulation from centroid produced flat triangles whose chord edges sag below the globe sphere. Replaced with quad-strip using `buildFootprintFill(fp, swathKm)` (new pure function in `acqGeometry.ts`): 24 row pairs from `left[]`/`right[]`, 6 slerp steps across-track for swathKm > 500. Fill at `FILL_R = 1.004`, outline at `OUTLINE_R = 1.005` via `THREE.Line` (ring already closes). `renderOrder 14+idx` (fill) / `18+idx` (outline). 18 new tests: vertex radius, chord-midpoint sag, vertex count by swath class, NaN/range.

5. **Mock data on wrong day** — `getMockData` was computing `startIso = dayStart − offsetS` (yesterday). Restructured: `getMockData` now returns raw `RawAcqSpec[]` (pure, cacheable); `resolveMockTimes(specs, nowMs, dayMs)` in `mock-data.ts` computes `startIso = nowMs − offsetS` and filters `minutesFromMidnight >= 0`. Both page components call it after `connection()`. Trail "long lines" bug was a symptom of this — resolved.

Updated files:

- `src/features/acquisitions/acqGeometry.ts` — added `FILL_R`, `OUTLINE_R`, `geoToXyz`, `buildFootprintFill`
- `src/features/acquisitions/acqGeometry.test.ts` — 18 new `buildFootprintFill` tests (460 total)
- `src/features/acquisitions/AcquisitionsGlobe.tsx` — badge ref reset removed; SpaceBackdrop added; footprint section rewritten; `THREE.Line`+`OUTLINE_R`+renderOrder
- `src/features/acquisitions/mock-data.ts` — `RawAcqSpec` exported; `getMockData` returns raw; `resolveMockTimes` added
- `src/features/acquisitions/data.ts` — `getAcquisitions` returns `{ rawSpecs, stations }`
- `src/app/acquisitions-globe-earth/page.tsx` — calls `resolveMockTimes` + `adaptAcquisitions`
- `src/app/acquisitions-globe/page.tsx` — same
- `docs/memory/features/acquisitions-plan.md` — Data section updated

ESLint: 0 errors, 0 warnings. `tsc --noEmit`, 460/460 tests, `pnpm build` clean.

**Browser checks for Session 4 (compare vs mock-up at port 5180):**

1. Station and satellite labels appear next to their markers in both looks.
2. At any time outside ~06:00–18:00 UTC over Europe, the terminator and city lights are visible.
3. Starfield (SpaceBackdrop) shows behind the globe in both looks.
4. Footprint fills are fully visible — no notches or hidden regions. Wide swaths if tested stay on-sphere.
5. Trails are short arcs behind each satellite, not long lines crossing the globe.

## Acquisitions — Session 3: datatake overlays + simulation clock (2026-11-10, branch `feature/DEVOCS-219-acquisitions`)

New files:

- `src/features/acquisitions/acqGeometry.ts` — orbital mechanics (prepDatatake, subPoint, buildFootprint, dest, bearing); no browser deps; pure module
- `src/features/acquisitions/acqGeometry.test.ts` — 24 tests (minutesFromMidnight, prepDatatake, subPoint, dest, bearing, buildFootprint)

Updated files:

- `src/features/acquisitions/AcquisitionsGlobe.tsx` — renamed `_scene`/`_data` stubs; added prepared+satUnits useMemos; parent useEffect building all 3D overlays; rAF loop extended for clock + satellite/station/overlay updates; simbar JSX; overlay badge JSX (DOM-ref driven)
- `src/features/acquisitions/acq-globe.module.css` — simbar, overlayBadges container, .stn/.sat badge classes

ESLint: 0 errors, 0 warnings. `tsc --noEmit`, 442/442 tests, `pnpm build` all clean.

**What is in Slice 3:**

- Footprint fills (fan-triangulated from centroid, opacity 0.24) and outlines (LineLoop), colour by `cls` (ok/warn/crit → `0x34d399`/`0xf5b544`/`0xff5c5c`)
- Satellite dot (SphereGeometry r=0.012) + trail (31 pts, 0.8 min spacing, opacity 0.28)
- Station cap (fan triangles at 22° threshold), ring (LineLoop), dashed contact links (LineDashedMaterial) per satellite
- Clock advances in rAF (dt capped 0.25 s × speed); opens at time-of-day of `nowMs`
- Satellite/station badge positions written via DOM refs in rAF — no React state per frame
- Scrub is uncontrolled (`defaultValue`); `--fill` CSS custom property set via DOM ref
- Off-screen pause (IntersectionObserver from Slice 2) skips clock + all overlay updates too

**Slice 5 hook-in points (not in code):**

- Selected datatake pulsing footprint: change fill opacity from 0.24 → 0.34–0.52 animated
- Selected satellite trail: opacity 0.28 → 0.70, plus dashed ahead-track line
- Fly-to on click: call `rotateTo(lon, lat, zoom)` from the datatake click handler
- Click-to-select on footprint mesh: `Raycaster` in `onPointerUp` (no drag moved) → `setSelectedId`
- For all of the above: add `selectedId` state; pass it into the rAF loop; rebuild meshes on selection change

**Known geometry edge case:**
Wide-swath footprints (swathKm > 500) are fan-triangulated the same as narrow ones. The mock-up used slerp subdivision across-track for those; this implementation uses simple `dest()` calls for each step edge, which is correct for Slice 3. If noticeable distortion appears at high zoom on S1 Extra-Wide (400 km), add slerp subdivision in Slice 5.

**Browser checks (compare vs mock-up dev server on port 5180):**

1. Open `/acquisitions-globe-earth` or `/acquisitions-globe`. Globe renders with footprint fills and outlines over the datatake area.
2. Each satellite shows a dot and a 31-point trail behind it.
3. Station markers appear. When a satellite is within 22° of a station, the dashed link is visible and the station badge gets the cyan ring + colour.
4. Simbar at bottom: play/pause button, HH:MM:SSZ updating, scrub moves, speed pill cycles ×1/×10/×60/×600.
5. Clock starts at today's time-of-day (matches `nowMs` time component, not midnight).
6. Scroll page until globe is off-screen: the simbar clock keeps advancing and the scrub moves, but the 3D positions, trails, links and overlay badges are not updated. When you scroll back, the globe jumps to the current sim time.
7. Drag/zoom/keyboard still work; wheel-hint appears without Ctrl/⌘.

## Acquisitions — Session 2: globe engine (2026-11-09, branch `feature/DEVOCS-219-acquisitions`)

New files:

- `src/features/acquisitions/ThreeEarth.tsx` — WebGLRenderer, stars/atmosphere, `paused` prop via `useLayoutEffect`-synced ref, `forceContextLoss()` after `renderer.dispose()` in cleanup
- `src/features/acquisitions/dayNightEarth.ts` — day/night shader material; textures via `asset()`
- `src/features/acquisitions/stylizedEarth.ts` — vector coastline/land/graticule shader material
- `src/features/acquisitions/land.ts` — Natural Earth 110m land outlines (verbatim copy)
- `src/features/acquisitions/AcquisitionsGlobe.tsx` — both looks, IntersectionObserver off-screen pause, `useSyncExternalStore` ⌘/Ctrl label, zoom buttons with `type="button"` + aria-labels, drag/arrow/+−/0/Ctrl+wheel, wheel-hint, `_scene` state for Slice 3
- `public/assets/globe/earth-day.jpg`, `public/assets/globe/earth-night.jpg` — equirectangular textures

Updated files:

- `src/features/acquisitions/acq-globe.module.css` — added Slice 2 classes (`.stageRow`, `.globeStage`, `.canvasWrap`, `.globeZoomed`, `.zoomCtl`, `.acqWheelHint`, responsive)
- `src/app/acquisitions-globe-earth/page.tsx` — wired `<AcquisitionsGlobe look="imagery" ...>`
- `src/app/acquisitions-globe/page.tsx` — wired `<AcquisitionsGlobe look="stylized" ...>`

ESLint: 0 errors, 2 expected warnings (`_data` and `_scene` are Slice 3 stubs). `tsc --noEmit`, 418/418 tests, `pnpm build` all clean. Both routes build as `◐` (PPR).

**Two render loops explained:** ThreeEarth runs the only `renderer.render(scene, camera)` call (once per rAF tick). The parent's separate rAF loop updates the camera position and atmosphere size; it does not call render directly. When the stage is off-screen, the IntersectionObserver sets `stageVisibleRef.current = false`, which: (a) makes ThreeEarth's animate loop skip `renderer.render()` via `pausedRef.current`, and (b) makes the parent's rAF loop skip applyView and atmosphere updates. Exactly one render per frame, skipped when off-screen.

**WebGL leak check:** navigate between `/acquisitions-globe` and `/acquisitions-globe-earth` about 20 times in `pnpm build && pnpm start`. Open the browser console. No "Too many active WebGL contexts" warning must appear. If it does, `forceContextLoss()` is not being called — check that cleanup order in ThreeEarth is `renderer.dispose()` then `renderer.forceContextLoss()`.

**Slice 3 hook-in points:**

- `const [_scene, setScene]` → rename to `scene`; add `useEffect(() => { if (!scene) return; buildOverlays(scene, ...); }, [scene])`
- `const _data` parameter → rename to `data`; pass to `buildOverlays`
- `simTimeRef.current` is currently frozen at mount time; Slice 3 (simulation bar) advances it

## Acquisitions — Session 1b: route shells (2026-11-09, branch `feature/DEVOCS-219-acquisitions`)

New files:

- `src/features/acquisitions/copy.ts` — SEO, ACQ_HERO_IMG, ACQ_TITLE, ACQ_SUBTITLE
- `src/features/acquisitions/acq-globe.module.css` — `.page` and `.empty` (Slice 2 extends)

Updated files:

- `src/app/acquisitions-globe-earth/page.tsx` — full route with metadata, Suspense, AcquisitionsContent
- `src/app/acquisitions-globe/page.tsx` — same; canonical → `/acquisitions-globe-earth`
- `sentiboard-frontend/next.config.ts` — 308 redirects for `/acquisitions-status.html` and `/acquisitions-status`
- `sentiboard-frontend/src/app/sitemap.ts` — LEGACY_HINTS for both acquisitions routes (daily, 0.9)

ESLint, `tsc --noEmit`, 418/418 tests, `pnpm build` all clean. Both routes show as `◐` (PPR).

- **`Date.now()` blocked by `react-hooks/purity` ESLint rule** in render context. Used `new Date()` instead (same semantics; matches `availability/page.tsx` pattern). Slice 2 uses `now.getTime()` to get `nowMs` for `AcquisitionsGlobe`.
- **Slice 7 — future-start datatakes:** Decide how datatakes with a `startIso` in the future (ahead of the current wall-clock time during dayKey) are shown when real data arrives: hidden, labelled "PLANNED", or shown as-is. All mock datatakes start in the past so this only matters for the real endpoint.
- **Next:** Session 1b is complete. Session 2 — globe engine (ThreeEarth, day/night and stylised Earth materials, zoom controls, cleanup).

## Acquisitions — Session 1a: data layer (2026-11-09, branch `feature/DEVOCS-219-acquisitions`)

New files:

- `src/lib/missions.ts` — shared MissionId, MISSION_ORDER, MISSION_DISPLAY, MISSION_ID_OF, SATELLITES_OF, ALL_SATELLITES, DAY_MS, fmtDate, fmtDateTime, kpiFmt
- `src/lib/url-params.ts` — shared ParamSource, reader(), parseOffSet()
- `src/features/acquisitions/types.ts` — AcqDatatake, AcqLevel, AcqProductType, Station, AcquisitionsData
- `src/features/acquisitions/mock-data.ts` — 11 raw specs (startOffsetS), getMockData(dayKey)
- `src/features/acquisitions/model.ts` — computeAcqWindow, meanCompleteness, missingSeconds, kpiStats
- `src/features/acquisitions/model.test.ts`
- `src/features/acquisitions/adapter.ts` — adaptAcquisitions(raw, dayKey): derives comp/cls
- `src/features/acquisitions/adapter.test.ts`
- `src/features/acquisitions/data.ts` — `"use cache"` getAcquisitions(dayKey)
- `src/features/acquisitions/url-state.ts` — parseAcqView, acqViewParams, acqViewHref, DEFAULT_ACQ_VIEW
- `src/features/acquisitions/url-state.test.ts`

Updated files:

- `src/features/availability/model.ts` — now imports+re-exports from @/lib/missions; keeps all availability-specific symbols
- `src/features/availability/url-state.ts` — now imports ParamSource/reader/parseOffSet from @/lib/url-params

ESLint, `tsc --noEmit`, 418/418 tests, `pnpm build` all clean.

- **mock-data.ts** holds the 11 mock-up datatakes as `startOffsetS` offsets (seconds before midnight of `dayKey`). Max offset = 74 520 s < 24 h → all startIso values are on the previous calendar day — always in the past.
- **Future datatakes:** any datatake whose startIso is ahead of the current wall-clock time during dayKey (none in mock data) would appear as a normal datatake in the globe; the UI does not hide future-start datatakes. If the real endpoint ever returns them, Slice 7 is the right time to decide on filtering.
- **Slice 7** must delete `mock-data.ts` and wire the real endpoint (name TBD with backend team, see data.ts TODO). Blocked on backend.
- **Next:** Session 1b — route pages `/acquisitions-globe-earth` and `/acquisitions-globe`, page.tsx pattern, `connection()` + `<Suspense>`, metadata and sitemap update.

## Data Availability — push without mock data, empty state (2026-11-09, branch `feature/DEVOCS-219-data-availability`)

Updated files: `src/features/availability/data.ts` (new), `src/features/availability/model.ts`,
`src/features/availability/model.test.ts`, `src/features/availability/copy.tsx`,
`src/features/availability/Explorer.tsx`, `src/app/availability/page.tsx`,
`src/features/availability/availability.module.css`.
Deleted: `src/features/availability/mock-data.ts`.
ESLint, `tsc --noEmit`, 369/369 tests, `pnpm build` all clean.

- **Decision (Anthony 2026-11-09):** push to develop without mock data; real endpoint comes in Session 5.
- **mock-data.ts removed.** `getDatatakes()` in `data.ts` returns `[]`. Page computes the window via
  `computeDataWindow(now)` exported from `model.ts` (3 new tests).
- **Empty state:** when `datatakes` is empty the strips area shows one message ("Datatake data is not
  available yet.") instead of four empty strips. KPIs show 0 / "—". Toolbar works normally.
- **`ported: false`** and `noindex` metadata unchanged.
- **Next:** Session 5 — implement `getDatatakes()` with the real `GET /datatake/` endpoint, remove the
  empty state. Requires backend endpoint and `api/openapi.json` update.

## Data Availability — Session 4 follow-ups: no-anim reload + extract DatatakeCard (2026-11-09, branch `feature/DEVOCS-219-data-availability`)

Updated files: `src/features/availability/Explorer.tsx`, new `src/features/availability/DatatakeCard.tsx`.
ESLint, `tsc --noEmit`, 366/366 tests, `pnpm build` all clean.

- **Reload with `?pick=`:** card now appears already open with no open animation. `cardItem`,
  `cardMission`, `cardPhase` are initialized via lazy `useState` initializers from `view.pick` and
  `lanes`. `cardPhase` initializes to `"swap"` (instant display) when a pick is in the URL.
  `prevPickRef` is seeded to `view.pick` so the pick-sync effect returns early on first render
  and does not re-trigger the already-open card.
- **Extraction:** `Ring` and `DatatakeCard` moved to `src/features/availability/DatatakeCard.tsx`
  (default export `DatatakeCard`, named export `type CardPhase`). Explorer imports from there.

## Data Availability — Session 4 datatake card (2026-11-09, branch `feature/DEVOCS-219-data-availability`)

Updated file: `src/features/availability/Explorer.tsx`.
ESLint, `tsc --noEmit`, 366/366 tests, `pnpm build` all clean.

- **What is in:** `DatatakeCard` component with height-grow open (560 ms), height-shrink close (560 ms),
  instant swap. `Ring` SVG component (viewBox 0 0 70 70, r 27, track rgba .14, arc in side colour, no
  draw-in animation). Metadata rows: Data take ID, Platform, Sensor mode, Start date, Stop date,
  Acquisition badge, Publication badge (Decision #2: sensor mode kept; Decision #3: brighter ink;
  Decision #4: Processing → grey ring / "—" / ACQUIRED badge). × button `aria-label="Close details"`;
  focus returns to the picked bar on close (from `barBtnRefs` map, restored in `onClosed` via rAF).
  Card opens driven by `?pick=` in the URL (reload or shared link shows it open). Closes on Escape,
  × button, clicking the same bar again, Reset, range/pager changes (all navigate to `pick: null`).
  Filter removal that hides the picked datatake: deferred `navigate({ pick: null })` via `setTimeout(0)`.
  Instant open/close under `prefers-reduced-motion`. `ported: false` and `noindex` unchanged.
- **Decisions recorded:** DECISIONS.md 2026-11-09 session 4 entry (#2, #3, #4); plan updated.
- **What is not in yet:** real data (Session 5).
- **Next:** Session 5 — real data wiring (requires backend datatake endpoint and `openapi.json` update).

## Data Availability — Session 3 strips, zoom, axis, tooltip (2026-11-09, branch `feature/DEVOCS-219-data-availability`)

Updated file: `src/features/availability/Explorer.tsx`.
ESLint, `tsc --noEmit`, 366/366 tests, `pnpm build` all clean.

- **What is in:** four mission bands (S1/S2/S3/S5P) with folded bars from `framesOf` and `barColor`.
  Entrance animation (900 ms stagger) on load, range change, Custom apply and Reset; `animation: none`
  on all other renders; suppressed by `prefers-reduced-motion` via CSS. Date axis per band with
  `axisTicks` ticks (5 intervals, 4 for ≤3-day windows; `DD/MM` or `DD/MM HH:00` for short windows;
  first/last ticks flush-aligned). "No datatakes in range" empty state.
- **Zoom:** clicking a bar stores its ID in `?pick=`, scales the row's `.track` to 1.9× from the
  bar's `offsetLeft`, fades all other bars (`.tileFaded`), hides the row's axis (`.axisHidden`).
  Click the same bar → zoom out. Escape also zooms out (dropdown closes first if open). Range change,
  Custom apply, Reset all pass `pick: null` and clear zoom. Origin persists per row in local state;
  falls back to `leftPct%` for reloads with pick in URL.
- **Tooltip:** single fixed `<div>` portal on `document.body` (created after mount). Populated on
  bar `mouseenter` and keyboard `focus`; hidden on `mouseleave`, `blur` and scroll. Content: ID,
  Acquisition %, Publication % (via `cardSides`), Start/Stop UTC HH:MM. Position: `clientX+18,
clientY−h−14`; right-overflow flips to `clientX−w−18`; top-overflow drops to `clientY+20`.
- **Bar buttons:** `aria-label="<id> <status>"`. `tileSelected` ring on the picked bar.
- **Animation state management:** `animating` starts `true` from `useState`; mount effect schedules
  `setAnimating(false)` via `setTimeout` (not synchronously in the effect body — avoids the
  `react-hooks/set-state-in-effect` rule). `navigateWithAnim` sets `animating=true` in event
  handler context and restarts the 900 ms timer. No `animKey` state.
- **`ported: false`** and `noindex` metadata unchanged.
- **What is not in yet:** datatake card (Session 4).
- **Next:** Session 4 — datatake card (inline panel, two SVG rings, metadata table, height animation).

## Data Availability — Session 2 URL state, toolbar, KPIs, mock data (2026-11-09, branch `feature/DEVOCS-219-data-availability`)

New files: `src/features/availability/mock-data.ts`, `src/features/availability/model.ts`,
`src/features/availability/model.test.ts`, `src/features/availability/url-state.ts`,
`src/features/availability/url-state.test.ts`, `src/features/availability/Explorer.tsx`.
Updated: `src/app/availability/page.tsx` (uses Explorer inside `<Suspense>`),
`src/features/availability/availability.module.css` (added `fdropOpen` CSS visibility pattern).
ESLint, `tsc --noEmit`, 366/366 tests, `pnpm build` all clean.

Decisions recorded (see DECISIONS.md 2026-11-09): #1 coverage gaps = satellite-days with no datatake;
#7 URL params confirmed; #14 DELAYED → Processing for now.

- **What is in:** full toolbar (range heading, 1D/7D/30D/Custom buttons, pager ‹›, arrow keys, From/To,
  Mission + Status multi-toggle dropdowns, search, Reset) driven by URL with `history.pushState`; four
  KPIs computed live from mock data; `framesOf`, `axisTicks`, `barColor`, `cardSides`, `kpiStats` as
  pure functions with 70 tests.
- **Dropdown CSS visibility:** `fdropHead[aria-expanded="true"] ~ .fdropBody` selector drives
  `grid-template-rows` animation; `fdropInner` has `visibility: hidden` by default, revealed on open —
  no `inert` on server-rendered elements (avoids React 19 hydration mismatch).
- **Mock data:** `src/features/availability/mock-data.ts` generates 900 datatakes with the same seeded
  RNG and outage windows as the mockup's `mock.ts`. Temporary — replaced in Session 5.
- **URL state:** `src/features/availability/url-state.ts` follows the events/processors pattern;
  `pick` param reserved for the datatake card (Session 4).
- **`ported: false`** and `noindex` metadata unchanged.
- **What is not in yet:** strip bands (Session 3), datatake card and tooltip (Session 4).
- **Next:** Session 3 — strip bands with folded bars, zoom, axis, entrance animation.

## Frontend OOM fix, structured logs, OpenTelemetry (2026-11-04, branch `fix/frontend-oom-observability`)

Cause, fix and measurements: DECISIONS.md, same date. Tests 287, lint and `type-check` clean,
`next build` passes. Checked on the standalone build with a 256 MB heap, a mock backend (228
processor records built from the fixtures) and a local OTLP receiver: JSON log lines, traces and
runtime metrics exported, `traceparent` received by the backend, RSS flat over 600 requests.

- **Not verified:** the deployed container over hours (watch the heap metric or RSS after the
  rollout), and a background revalidation end to end (only measured on the sanitizer directly).
- **Platform side, not in this repo:**
  - set `OTEL_EXPORTER_OTLP_ENDPOINT` (and `OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=…`)
    on the frontend service, pointing at an OTLP receiver (Alloy `otelcol.receiver.otlp` → Tempo for
    traces, Prometheus/Mimir for metrics). Whether such a receiver exists: `UNKNOWN`.
  - Alloy log pipeline: the Loki entries showed raw Docker JSON (`{"log":"\n",...}`) and one entry
    per line of a V8 crash dump. A `stage.docker {}` (or `loki.source.docker`), a `stage.json` +
    `stage.labels` on `level`/`logger`, and a `stage.multiline` would fix that. The app now emits
    one JSON line per record; Next's own banner lines stay plain text.
- **Console bridge (2026-11-05):** server-side `console.*` is JSON too (ARCHITECTURE.md,
  Observability). Browser `console.*` is not collected; a beacon route for browser errors would go
  with the Web Vitals work below.
- **Found while checking the bridge, not fixed:** in a production build the error a `get*()`
  wrapper catches from its `"use cache"` function is Next's sanitized "Server Components render"
  error (digest only), not the `ApiError`. So `err instanceof ApiError` is false and the degraded
  state is always `kind: "unknown"` ("Could not load"), never "Backend unreachable". Next logs the
  real `ApiError` itself (logger `console`, same `digest`). Unit tests do not see it: they call the
  function without Next's cache layer.
- **Not done:** browser Web Vitals (LCP/INP/CLS per page). Needs a beacon route on the frontend
  that turns them into OTel metrics; worth it once traces are flowing.
- **Backend:** instrumenting FastAPI with OpenTelemetry would join its spans to the frontend's
  traces (the header is already sent).

## Deployment settings: base path, OpenSearch TLS and startup (2026-10-27, branch `feat/deploy-config`)

Backend: `opensearch_config.py` (URL, basic auth, TLS verification, CA bundle), the startup rule and
`/healthz` / `/readyz` (see DECISIONS.md, same date). Frontend: `BASE_PATH` build argument,
`src/lib/asset.ts`. Backend tests 23, frontend tests 277, lint and `type-check` clean. Checked on
local images: the backend stays up with OpenSearch unreachable (`/healthz` 200, `/readyz` and data
routes 503), exits with code 3 on a TLS error, and every route of the frontend answers 200 under
`/sentiboard/frontend` with no URL outside it.

- **Not verified:** a run against a real OpenSearch (templates created, a read-only user refused),
  and a swarm rolling update with a failing new task. The TLS case used a self-signed fake server.
- **`.about-bg` in `src/styles/global.css`** uses `url("/assets/...")` in CSS, which Next cannot
  prefix. No component uses it yet. When the About page is ported, set the image from the component
  with `asset()` (an inline custom property) instead.
- **Frontend `HEALTHCHECK` in the Dockerfile** fetches `/`, which is a 404 under a base path. The
  check accepts anything below 500, so it still passes, but it no longer proves the app is serving
  its pages. A health route inside the base path would fix that.
- **CI** builds one frontend image for dev and prod with `BASE_PATH=/sentiboard/frontend`.

## Home — News bar wired to real data (2026-10-27)

`src/features/home/NewsBar.tsx` created; `src/app/page.tsx` now `async` and renders `<NewsBar>`.

- **`src/features/home/data.ts`:** `getInstantMessages()` — `fetchAll("/instantmessage/")`, `"use cache"`, `cacheLife({stale:300,revalidate:300,expire:3600})`, `cacheTag("instantmessages")`, `ApiError` degraded-state handling. Failed load → `ok:false`, empty `newsItems` passed to `NewsBar` (bar hidden).
- **`src/features/home/adapter.ts`:** `adaptInstantMessages()` — sorts by `publication_date` descending, excludes null-dated records (logged via `console.info`), formats date as `"D Mon YYYY"` and time as `"HH:MM"` in UTC. Exported type `InstantMessage { title, date, time }`.
- **`src/lib/utc-date.ts`:** shared UTC helpers extracted from `events/adapter.ts` (`utcDateStr`, `utcTimeStr`, `pad`) plus new `utcDayMonthYearStr("D Mon YYYY")`. Events adapter updated to import from here.
- **`src/features/home/adapter.test.ts`:** 7 tests — sorting, UTC formatting, month-boundary midnight, null date exclusion, empty input, shape of output.
- **`src/features/home/NewsBar.tsx`:** `"use client"`, bar + ticker + expandable list. CSS visibility (`.listOpen` class) instead of `inert` for the closed list. Double-rAF height animation (same pattern as events). Escape closes + returns focus. `aria-expanded`, `aria-controls="news-list"`. Ticker stops under `prefers-reduced-motion`. Empty `items` → `null` (bar not rendered).
- **`src/features/home/home.module.css`:** bar section added at the top. Bar styles (`.bar/.row/.news/.dot/.count/.chevron`), ticker (`.mask/.track/.item/.sep/.time`, `@keyframes tickerSlide`), list (`.list/.listOpen/.listRow/.listTime/.listText`, `@keyframes sbNewsIn`). Reduced-motion guards for ticker and list.
- **`src/app/page.tsx`:** `async`, awaits `getInstantMessages()`, passes `newsItems` to `<NewsBar>`.
- **`message_type` / `cls`:** `cls` in the mock-up `RtEvent` is **not used in any rendering logic** of the NewsBar (no cls-based className or style in mock-up `Home.tsx`). It does not drive styling. The UI model omits it. The backend `message_type` field has no enum in the OpenAPI schema or index template — actual values in the live index are UNKNOWN from static analysis. Verify with a live backend query when available.
- ESLint, `tsc --noEmit`, 273/273 tests (was 266), `pnpm build` all clean. `/` builds with `Revalidate 5m, Expire 1h`.

## Home — static page built (2026-10-27)

`src/features/home/` created; `src/app/page.tsx` replaced with the static home page.

- **Implemented ref sections:** §4 Hero, §5 Module panels, §6 Narrow screens (Decisions 9/15/22 — clamp padding, title wrap at ≤399 px), §7 FAQ.
- **Not implemented this session:** §2 News bar + §3 News list (next session).
- **`src/features/home/copy.tsx`:** `MODULES` (4 entries, `ReactNode` `long` fields with `<b>` JSX, `ROUTES` paths for `href`) and `FAQ_GROUPS` (6 groups, icon JSX, Q&A with `ReactNode` answers).
- **`src/features/home/home.module.css`:** hero, module panels (`.panelInner` replaces `.px-panel-inner`; global `.px-panel`, `.px-panel-bg`, `.px-panel-veil` reused), FAQ. No news bar styles.
- **`src/features/home/HeroVideo.tsx`:** `"use client"`, no `autoPlay` attribute, `useEffect` drives play/pause and respects `prefers-reduced-motion`; `change` listener syncs on OS setting change.
- **FAQ uses `<details>/<summary>`:** works without JS; no `inert` attribute on server-rendered elements; closed content hidden by native `<details>` behavior; open animation via CSS `.faqItem[open] .faqBody { animation: faqReveal 0.25s ease }`; chevron rotated via `.faqItem[open] .faqChev`.
- **`home.mp4` present:** committed in a008501 at `public/assets/mv/home.mp4`; `HeroVideo.tsx` src matches that path.
- ESLint, `tsc --noEmit`, 266/266 tests, `pnpm build` all clean. `/` builds as a static page (○).

## Home — groundwork laid (2026-10-27)

- `docs/design/home-prototype-ref.md` copied from the mock-up branch.
- `src/components/Reveal.tsx` extracted from `Explorer.tsx` (`"use client"`); Explorer now imports it from there. Behaviour unchanged.
- Six `--home-*` tokens added to `src/styles/tokens.css` (dark block, after `--pr-mis-5P`).
- `public/assets/img/modules/availability.jpg` and `events.jpg` copied from the mock-up branch. `events.jpg` SHA256 verified (`8a446d6c…`).
- `public/assets/mv/home.mp4` committed in a008501 (compressed by the repo owner).
- ESLint, tsc --noEmit, pnpm test (266/266), pnpm build all clean.

## CI — backend on maas-model 3.3.0 (2026-10-26)

- Both CI workflows (`.github/workflows/frontend-ci.yml`, `backend-ci.yml`) install every package
  through the Nexus proxies and push to Nexus. The backend image installs the wheel that
  `python-ci.yml` built, with its dependencies from the Nexus PyPI group.
- The backend needs maas-model 3.3.0 or later (`setup.cfg`: `>=3.3.0.dev0,<4`; `requirements.txt`
  the same). 3.3.0 is the first release with `schema_adapter.ApiList` and `list_documents(size=)`.
  The bound ends in `.dev0` on purpose: the dev index only holds develop builds
  (`3.3.0.post1.devN`), which pip skips as pre-releases unless the bound names one.
- Both workflows read their secrets from OpenBao (`secrets-source: openbao`, role `ci-sentiboard`,
  `ci-sentiboard-release` on a tag), not from GitHub secrets: the repository cannot rely on the
  organisation secrets (the Docker login got `Forbidden`). They run on `containerized` and grant
  `id-token: write`. Each job's `openbao-tools` lists every tool it reads (`nexus`, plus
  `sonarqube`, `dependency-track`, `dockerhub` where used); a tool left out is read from
  `ocs/ci/shared`, which the role cannot read.
- The roles were applied in prod on 2026-10-23 (see the platform repository's deploy runbook).
  Reported by the operator on 2026-10-26: the frontend and the backend pipelines are green on
  `develop`, so the login with `ci-sentiboard`, the Nexus installs and the SonarQube scans work, and
  SonarQube shows 30.1% coverage for the frontend. Not exercised yet: a tag build (the
  `ci-sentiboard-release` role, the prod values, the Docker Hub push), and what the dev image run
  looks like once deployed.
- The frontend CI runs `pnpm test:coverage` and a SonarQube scan (`run-sonarqube`, project key
  `sentiboard-frontend`, `sentiboard-frontend/sonar-project.properties`), through the catalog's
  `node-workflow.yml` (merged into the catalog's `develop` on 2026-10-26, PR #5). 151 tests; the
  low figure is because only four modules have tests.

## Frontend — still to port (2026-10-21)

- Shell, `/processors`, `/events` and `/` (home) are ported. Placeholders ("coming soon", noindex,
  not in the sitemap) remain for `/acquisitions-globe`, `/acquisitions-globe-earth`,
  `/availability`, `/terms-conditions`, `/cookie-notice`. Port each as its own vertical slice
  (AGENTS.md §7), from the prototype at `~/work/SentiBoard/design/react-mockups`. Their final URLs
  and legacy redirects are not decided yet: the placeholders use the prototype's paths; apply the
  308 rule in DECISIONS.md when each is ported (legacy URLs on `origin/main`, e.g.
  `/data-availability`, `/acquisitions-status.html`, `/newsList.html`).
- The Acquisitions pages need Three.js (`ThreeEarth`, `AcquisitionGlobe*`): load with
  `next/dynamic({ ssr: false })` from a client component, as the Processors timeline does.
- **`src/styles/global.css` was copied verbatim** from the prototype and contains the styles of
  **all** prototype pages (home, acquisitions, events, availability, about, examples…). Split it per
  page as the pages are ported, and delete what no page uses.
- Processors: mobile layouts not yet compared with the prototype. No component/browser tests:
  the timeline's scroll-linked reveal and the explorer UI were verified manually in Chrome (see
  features/processors.md); `pnpm test` covers the pure modules and data loading only.
- Test fixtures (`src/features/processors/__fixtures__/processor-records.ts`) are six real
  records captured on 2026-10-22; refresh them by id if the feed's note formats change.
- Adapter edge not handled: a record listing the **same IPF with two different versions**
  (`["S1_L0:1.0", "S1_L0:1.1"]`) would still give two releases with the same id. Not present in
  the feed on 2026-10-22; decide the intended meaning before handling it.

## DEVOCS-219 — Data Availability + Events + News + Acquisitions + Chat widget bugs (updated 2026-12-03)

Done on bugfix/DEVOCS-219-frontend-bugs-2 (follow-up branch after bugfix/DEVOCS-219-frontend-bugs was merged):

- **ec6946f** `src/features/availability/url-state.ts` header comment was wrong (said range 1|7|30|null, default 30); corrected to range 1|7|30|90|null, default 7. Docs only, no logic change.
- **df8b923** Home news panel no longer covers the screen on phones (≤640px).
  - Panel capped at `60dvh` (60vh fallback) with `overflow-y: auto` on phones; was uncapped and pushed visible page content to 28 px (375px) / 4 px (320px). After fix: 198 / 175 px visible below.
  - Only the first 3 news items are visible by default (rows 4-5 hidden via CSS, still in DOM).
  - Open animation uses `Math.min(window.innerHeight - 140, cssMaxHeight)` so the panel never jumps on release (`NewsBar.tsx`); after open the inline `overflow` is cleared so CSS governs (`.listOpen`: `overflow: visible` on desktop/tablet, `overflow-y: auto` on phones).
  - Desktop/tablet layout unchanged.
- **6ac040d** Acquisitions: changing the day on staging led to "Page not found" — the address got the base path twice (`/sentiboard/frontend/sentiboard/frontend/…`). `pushDayRef` used `router.push(acqViewHref(..., window.location.pathname))`; `router.push` adds `basePath` itself. Now `usePathname()` (app-relative). Only visible with a base path: reproduce locally with
  `cd sentiboard-frontend && BASE_PATH=/sentiboard/frontend pnpm build && BASE_PATH=/sentiboard/frontend pnpm start`
  then open `http://localhost:3000/sentiboard/frontend/acquisitions-globe`.
- **010dcce** Swath and Downlink volume rows removed from the Acquisitions datatake panel (see DECISIONS.md 2026-12-03).

Before a delivery, also check navigation with a BASE_PATH build (plain `pnpm dev` has no base path).

Done on bugfix/DEVOCS-219-frontend-bugs:

- Mission/Status filters: "All" option, "All" in trigger, summary row
  with colored dots (status legend colors; MISSION_COLOR now in src/lib/mission-colors.ts, copied
  from mock-ups AcquisitionsLadder.tsx:121), n/m counts removed
- Dropdown chevron rotates via aria-expanded
- Timeline bars placed by time: 96 time slots, timeToPct shared with axisTicks
- Filter uses [stripFrom, stripTo) — shared useMemo from days[], matching the
  strip axis domain; winFrom/winTo only drive daysOf/pager/custom-date inputs
- "3M" range tab added (RangeId 90, setUTCMonth(-3) in computeWindow, "Last 3
  months" label); tabs now render [1D, 7D, 30D, 3M, Custom]
- Default range changed to 7D (legacy default was 'week'); range=7 omitted
  from URL as default, range=30/90 explicit
  Events done on bugfix/DEVOCS-219-frontend-bugs:
- Reset always visible: always-rendered `<a className={s.reset}>`, href from
  `resetView(view)` (clears type/mission/satellite/search/event, keeps year/month);
  cyan restyled to match DA's look
- Filter dropdowns: "All" option, "All" in trigger (no n/m), summary row with colored
  dots (types: CATEGORY_COLOR, missions: shared MISSION_COLOR), full names wrap instead
  of truncating
- Error state: amber alert box + Retry button (`router.refresh()`), like DA
- Loading skeleton (`EventsSkeleton`) as `<Suspense fallback>` in `app/events/page.tsx`
- Shared helpers moved to `src/lib/filter-logic.ts` and `src/lib/mission-colors.ts`
  (DA and Events both use them)
- Counters: column gap; labels on one line from 761px; balanced wrapping on phones
- Reset moved next to Search (`.searchReset` wrapper), 49px tall, like DA
- Filters 170px (dead 170px rule removed; base widths changed): the filter row fits on one line from ~900px; 768px keeps two rows
- Day drawer: opens at the selected event's header (`scrollTo` / `scrollIntoView` block start, `scroll-margin-top` 26px); opaque background
  and safe-area padding on phones; re-open and Back/Forward no longer hang on "LOADING…" (`restoreLoadedDay`, `router.refresh` on popstate);
  `DayManifest` keyed by day; focus moves into the drawer on user open and back on close
  Home + News done on bugfix/DEVOCS-219-frontend-bugs (commits 0e70128, 6a7ae47, 971f8e9, 81a0305):
- **Home news panel — expandable cards** (`src/features/news/NewsCard.tsx`): native `<details>`
  per card; one open at a time (all others close when a new one opens); cards close when the panel
  closes. "See all news →" link styled as the nav grey/white link (not a button).
- **`/news` page** (`src/app/news/`): all news items, 10 per page (`?page=N`); pager rendered
  above and below the list via `src/components/Pager.tsx`; cards reuse NewsCard (page layout),
  styled like the Home FAQ items; white border when open; status icons 22.5 px (derived from title size);
  hero image `news_bck.jpg`; `SpaceBackdrop` and footer match the other pages.
- **Legacy redirects for /news:** `/newsList.html` and `/newsList` → `/news` (308, `next.config.ts`).
- **Footer gap removed:** `footer.css` `margin-top` 40 px → 0 so the Earth band sits flush against
  the footer line on DA, News, Processors and Events.
- Ticker titles are not links and the ticker does not pause on hover/focus — deliberate; see
  DECISIONS.md 2026-11-26.
- `/news` uses `src/components/Pager.tsx` (server `<Link>` prev/next); DA keeps its own pager in
  `Explorer.tsx` with different behaviour; `pager.module.css` mirrored from DA's CSS and adapted
  (small duplication accepted); CSS `composes` across modules rejected — see DECISIONS.md 2026-11-26.
- Events `events.module.css` `.headArt + .page` rules (~2670–2693) are inert (noscript between
  them in page.tsx) and left in place on purpose — see DECISIONS.md 2026-11-26.
  Acquisitions bugs done on bugfix/DEVOCS-219-frontend-bugs (commits f432e7b → fca9920):
- Default selection on arrival: first satellite (ALL_SATELLITES order), today or latest
  day with data, first datatake auto-selected; replaceState (no Back trap) (f432e7b).
- Filters like production: no "All" option, closing panel keeps the selection (c30087d).
- Dropdown options readable, selected option in cyan (80a7014).
- Datatake list scrolls within 8 rows, focus returns to the trigger (f134f53).
- Changing satellite or day clears the datatake search (4dbdb9f).
- Immediate feedback when picking a day (d512865).
- Solid footprint fill for long, wide datatakes — row count by distance (9b2b2b5).
- Loading skeleton while the data loads (8b179c3).
- Day of acquisition offers the last 15 days (bbe13a6).
- Simulation clock follows the selected day and datatake (f7859ae).
- Picking another day resets the filters (7ee957f).
- Earth band at the bottom and space above the footer (9166faa).
- Responsive KPI row and filter toolbar (0f9dc15).
- Fly-to zoom fits the footprint for short and full-orbit datatakes (fca9920).
- Relative orbit and downlink stations/time in the datatake panel (48b1db3).
- Datatake list ordered by status colour group, then observation start, then id (9597d7f).
  Chat widget done on bugfix/DEVOCS-219-frontend-bugs (commit 865eca7):
- Tester bug: chat window covered most of the page on small screens.
- Desktop (>640px): width min(360px, calc(100vw - 40px)); height min(480px, 60dvh,
  calc(100dvh - var(--nav-h) - 110px)), with a vh fallback line before it. Was 400×560 fixed.
- Phones (≤640px): full-width bottom sheet removed; floating card in the .root flex
  column, all-corner radius: width min(360px, calc(100vw - 24px));
  height min(clamp(280px, 50dvh, 420px), calc(100dvh - var(--nav-h) - 24px)), with a vh fallback line before it.
- Textarea font-size 16px on phones (prevents iOS Safari zoom on focus).
- File: sentiboard-frontend/src/features/chat/chat-widget.module.css only.
  Acquisitions known limits (not fixed in this branch):
- Footprint always drawn on the descending branch (`uc = π − asin(…)`, `acqGeometry.ts:35,95`);
  ascending datatakes are placed on the wrong track.
- S3 swath fixed at 1270 km for all modes (SRA is a narrow altimeter, not 1270 km wide).
- "Missing time" in the datatake panel is summed across all product types and can exceed the
  sensing time.
  DA known issues:
- **DA skeleton missing prefers-reduced-motion.** `AvailabilitySkeleton` has no
  `prefers-reduced-motion` rule; Events' skeleton has one. DA should follow suit.
- **DA /datatake/ 10 s timeout.** `client.ts` aborts after 10 s; the 3-month load
  (~3.5 MB / ~14.5 s per month from outside the server) consistently exceeds this.
  The abort surfaces as `ApiError "parse"`. Staging OK today (frontend next to
  backend); local dev over the VPN hits this. Needs a separate ticket + backend note.
  Local runs: set `BACKEND_TIMEOUT_MS=30000` in `.env.local` (2026-12-04, see DECISIONS.md); staging and production keep 10 s.
  Open follow-ups (not yet done):
- **Swath row in datatake panel.** `instrument_swath` returns `'0'` from the backend. Confirm
  whether a real value will be added; drop the Swath row if no data exists. — resolved
  2026-12-03: row removed (no data, no backend answer); see DECISIONS.md.
- **Downlink volume row in datatake panel.** No volume field in the pass index. Confirm whether
  a volume field will be added; drop the row if no data exists. — resolved 2026-12-03: row
  removed (no data, no backend answer); see DECISIONS.md.
- **Dropdown dot colours duplicated.** Status dot colours in the datatake dropdown are
  hard-coded hex strings that duplicate `STATUS_HEX`; replace with a reference.
- **S3 swath per mode.** SRA (altimeter) uses the same 1270 km swath as the wide-swath modes.
  Needs a lookup table (mode → swathKm) in the adapter.
- **"Missing time" display.** Currently summed across product types; can exceed sensing time.
  Needs either a per-level breakdown or a cap at sensing duration.
- **Large-screen font scaling.** Toolbar/label text is fixed px (11/13/14 px), matching the
  prototype. If it should scale: shared `clamp()` tokens in `tokens.css` for all pages
  together. Needs design OK; separate ticket.
- **Terms & Conditions and Cookie Notice:** pages still to build, both need the Earth band.
- **Earth band on Home:** check the mock-up first; may be optional.
  Staging data (checked 2026-11-30): datatakes 1 Aug → 25 Nov 2026, no planned acquisitions;
  events and news stop ~10 Oct 2026. S1C datatakes appear to be test data (all 0.0 % Failed,
  ids like S1C-10486000). A full refresh can be requested from Anthony/Conor.
  Decisions: DA only (Processors/Events have their own periods). Datatake
  ID search stays within the selected period (no widening to 3M).
  3M = calendar months (setUTCMonth −3), id 90. The backend fetch
  (computeDataWindow, model.ts:267) starts at today−3 months, so it covers it.
  Processors chevron is static (processors.module.css:129 comment now outdated).
  Backend fetches 3 months, client discards most (perf).
  Legacy reference: old datatakes.js: window includes planned datatakes
  up to tomorrow 23:59:59.
  Large screens (≥1280px): toolbar/label text is fixed px (11/13/14px, ticks 10px), matching the prototype exactly and identical on DA, Processors, Acquisitions (Events labels 10px). If it should scale: a separate ticket with shared font-size tokens in tokens.css using clamp() (e.g. labels clamp(11px, 0.7vw, 13px)), applied to all pages together. Not DA-only. Needs design OK.
  No chat bugs left. Next on this branch: push.

## Processors — timeline label drop + counters layout (2026-12-01, branch `bugfix/DEVOCS-219-frontend-bugs`)

Done (2 commits):

- **73fd516** Timeline: first (partial) year label dropped when its slice is < 34 px
  (`filterYearMarks` in `src/features/processors/timeline-axis.ts`, +9 Vitest tests, 770 total).
  Overlap happened in All (Oct 2013 start) and in 1Y/2Y every Nov/Dec (window starts on the 1st
  of the current month). Decision 15 revised.
- **a121b7f** Counters: 2×2 at ≤640 px. Width was `44vw`, which ignores a classic scrollbar
  (375 + 15 px scrollbar → 324 px container, 2×165 px didn't fit → 4 rows). Now
  `min(50%, 200px)` in the `max-width:640px` block of `processors.module.css`.

Checked, not a bug: at 375 px in DevTools Mobile mode the timeline scrollbar cannot be dragged —
touch emulation (overlay scrollbar); swipe works; drag works with a Desktop-type device preset.

Open follow-ups (later, not this branch):

- **Processors timeline scrollbar thumb is faint** (white 16%); users may not notice the timeline
  scrolls.
- **Processors counters:** consider 4 in one row from ~600 px (needs a measured breakpoint).

## Last round of page checks (2026-12-01, branch `bugfix/DEVOCS-219-frontend-bugs`)

Done:

- de89ae2 Data Availability: no open-state flash before the detail card/sheet animates in. The start state (sheet off-screen + backdrop transparent; inline card collapsed) was set in a useEffect, which runs after paint → first frame showed the card fully open (seen at 375 and 920). Now useLayoutEffect (DatatakeCard.tsx).
- 4db5ffd Events filters: included Mission/Satellite options white, excluded dimmed immediately. Base colour was a 60-66% grey; hover (opacity 1 !important) no longer overrides the off state; hover rules only under @media (hover: hover) (no sticky hover after a tap).
- e137661 Events: S1B removed from the Satellite filter (MISSIONS.s1 = S1A, S1C, S1D, matching lib/missions.ts). Old URLs with S1B are ignored; S1B events still shown under All (hiding data is for DB permissions). +2 tests (772).
- 5e325eb Events day panel: non-selected events opacity 0.42 → 0.75 (hover 0.9). Deliberate deviation from the mock-up; DECISIONS.md entry 2026-12-01.
- b5bb1e2 Events: "Back to the month" link more visible (85% of --mf-text).
- d67fdf0 Home: "See all news" link more visible (85% of --text).
- 3c54575 Detail panels: close buttons more visible — Acquisitions × 42% → 85%, Processors "Overview" 55% → 85%, Data Availability × 78% → 85%.

Open follow-ups (later, not this branch):

- S1A: kept everywhere (appears in 2025 data); ask Anthony whether it is retired.
- S1A/S1B events and Events category whitelist: may move to DB permissions (Anthony); then simplify adapter.ts.
- /acquisition-plan/ (Conor, on develop): possible source for planned acquisitions on the Acquisitions page.
- Dependabot: 6 alerts on the default branch (repo owner).

## Processors — known issues (2026-11-18)

- **Without JS the release detail pane never shows.** The `.focus` class is set only by
  `setFocusClass(true)` in a client-side `useEffect` (`Explorer.tsx:590-628`); the detail pane
  stays `display:none` without it. This conflicts with the no-JS rule (AGENTS.md §5). Pre-existing;
  not fixed in DEVOCS-219.

## Frontend — known issues (2026-10-21)

- **Payload doubled by Partial Prefetching.** With `partialPrefetching: true` (create-next-app
  default; the Next docs say to disable it only while migrating, and it becomes mandatory in the
  next major), the `/processors` HTML carries the page data twice: 759 KB raw / 130 KB gzip,
  versus 393 KB / 67 KB with it off (measured locally). Options if it matters: keep it off for now,
  or stop sending every release's notes up front (load the selected release's notes on demand).
- **Cold-cache latency.** The first `/processors` request of a fresh process takes ~7 s: fetch
  plus sanitizing 228 release notes with jsdom. Since 2026-11-04 the sanitizer memoizes by input, so
  later revalidations and cache expiries re-sanitize only new or changed notes. Warm requests
  ~45 ms. The default cache handler is in-memory per process.
- Backend failures render the degraded state with **HTTP 200** (the response cannot change status
  once rendering has started); search engines could index the degraded page during an outage.
- `pnpm memory:check` (AGENTS.md §0) **does not exist: there is no root `package.json`.** The repo
  owner needs to decide the root layout first (AGENTS.md §2: separate repos, submodules or one
  repo). Do not create a root `package.json` until then.

## Events — known issues (2026-10-23)

- **Filter redesign (2026-10-23 rev 2)**: Filters are now multi-select toggles (prototype style).
  URL model changed from `?category=&mission=&satellite=` to `?typesOff=&missionsOff=&satellitesOff=`;
  legacy URLs are converted on parse. Visual check still needed: month-on-own-line when dirty, dropdown z-index (no calendar click-through).

- **Visual check pending.** `pnpm lint`, `type-check`, `build` and 221/221 tests all pass. Still needs a
  visual comparison with the prototype in a browser (dark + light themes, mobile at 760 px
  breakpoint). Check: star dots render at correct scale and spacing; tooltip appears on hover;
  zoom shows type icons (.zicon fade-in); DayManifest shows all events expanded with impact dot
  colours; Description collapsible closed by default; datatake rows show right-column status.
- **Cross-month calendar placement fixed (2026-10-23).** `filterEvents` now uses `startDate`
  year/month instead of `months[]`. Events appear on their start month only. `resolveView`
  switches to `startDate` year/month (not `months[0]`). `viewParams` always includes `month`
  when `year` differs from `now` for stable deep links.
- **No-JS.** /events requires JavaScript (DECISIONS.md 2026-10-23). A `<noscript>` message is in
  the static shell. The calendar and drawer stream after `await connection()` via React flight
  scripts; they are not visible without JS.
- **Portal removed; drawer always in DOM.** The `createPortal(…, document.body)` block is gone.
  Open/close is toggled by the `drawerOn` CSS class; `aria-hidden` + `inert` prevent focus/read
  when closed.
- **SSR drawer.** `openDay` is initialised from `data.dayEvents[0].startDate` when events are
  pre-selected via `?event=<id>`. The server renders the drawer open.
- **Deep-link zoom.** A mount `useEffect` in Explorer calls `measureZoom` when
  `openDay !== null && zoom === null`, covering any month. Server renders without the stage (no
  hydration mismatch).
- **Drawer overflow fixed.** `overflow: hidden` on `.drawer`; `drawerBody` scrolls via
  `overflow-y: auto`.
- **`now` in both ExplorerData variants.** `nowYM()` is called once in `EventsContent` and passed
  as `now` on both ok and error variants; Explorer never calls `nowYM()` itself.
- **`instant = false` comment outdated.** `app/events/page.tsx:42` says "Block streaming";
  Events does stream (DECISIONS.md: no-JS dropped for /events). Fix the comment.
- **No-JS + skeleton.** No-JS visitors on Events see the `<noscript>` message plus a
  skeleton that keeps pulsing (the static shell includes `EventsSkeleton`; JS never
  replaces it).
- Opening a day via a later event's icon jumps to that event (by design); the day heading is above it.
- Locally over the VPN a cold load of the Events feed takes ~17 s (each recompile clears the dev server cache); staging is fast.
- In dev each navigation request appears twice in the log (Next.js), harmless.
- **`events.module.css` dead CSS.** `.inlineSelect` / `.inlineLabel` rules (~675–734) look unused (no TSX uses `.inline` except the Search field). Possible dead CSS.

## Events — legacy parity, to do at the end

- Datatake list per event: in-place expand ("+N more" / "Show less", max 5 shown) is **done**
  (2026-10-23). Still missing: "View all N datatakes →" link to Data Availability filtered by
  the event (legacy: /data-availability?event_id=<key>). Needs the Availability page's final URL.
- Datatake IDs link to Data Availability (legacy: ?search=<id>&period=prev-quarter); events older
  than 3 months show plain IDs, no links, no "+N more" (Availability only holds the last quarter).
- S1 datatake IDs show the hex suffix: `S1D-38248 (9568)` = parseInt(id.substring(4)).toString(16).
- Legacy deep link /events.html?showDayEvents=DD/MM/YYYY (used by the home page) must open that day.
- Calendar date field: legacy uses occurrence date, then publication date. Confirm what the
  backend exposes; the drawer's day must use the same field.

## Events — backend observations (2026-10-23, live feed, read-only)

**Excluded category counts** (records excluded from the events page — not shown to users):

| Raw category       | Count  |
| ------------------ | ------ |
| Data access        | 10     |
| DD                 | 4      |
| Archive            | 3      |
| MP                 | 2      |
| **Total excluded** | **19** |

Shown types: Acquisition 2797, Production 603, Platform (→ Satellite) 147, Manoeuvre 102,
Calibration 37, Satellite 15. Total shown: 3701 of 3720.

**Records whose satellite resolves to a unit that did not exist on the event's start date:**

| id                                     | start      | impacted_satellite     | first datatake IDs |
| -------------------------------------- | ---------- | ---------------------- | ------------------ |
| `42a36f6a_3a6d_11f1_b2c4_0242ac110002` | 2025-01-01 | Copernicus Sentinel-1D | S1D-4964, S1D-3274 |

S1D launched Nov 2025; this record's start date (2025-01-01) predates the launch. A second
record (`6b1a7282_f5de_11f0_8414_0242ac110002`, start 2025-01-01, impacted_satellite S1A) also
carries an S1D datatake ID (S1D-10489), suggesting a data-entry error. No records with S1C
before Dec 2024 or S2C before Sep 2024 were found in the live feed. The S1D event on 5 Oct 2022
that was expected (noted in the task) does not appear in the current backend; the oldest S1D
record in the feed starts 2025-01-01.

## Backend — pending fixes (reported, not fixed in the backend)

From `~/work/SentiBoard/design/react-mockups/BACKEND-FINDINGS.md` and earlier findings on
`GET /processor/`:

- **500 on null arrays.** Fixed in code on `feat/hinted-templates-generated-schemas`: `target_ipfs`
  and `satellite_units` are `ApiList` (a null reads as `[]`), set by the `array` hint in the
  processor template. maas-model 3.3.0 has `ApiList` and is pinned in `requirements.txt`, so this
  is live once the backend is deployed. Then check that `GET /processor/` returns 200 for the records
  with null lists (`target_ipfs`: 5 records, `satellite_units`: 3 records).
  Checked 2026-11-05: the image `cscocs/sentiboard-backend:2.6.1` (Docker Hub) has maas-model
  3.3.0 (`pip show`), with `ApiList` and `list_documents(size=)`; the generated schemas, routers
  and documents in the repo match maas-model 3.3.0's generators exactly (fastapigen byte for
  byte, pygen apart from the date line). The live `GET /processor/` 200 is still not checked.
- **Literal `"undefined"` versions.** 3 `target_ipfs` values carry the literal `undefined` as the
  version (e.g. `S1_L1L2:undefined`). The adapter treats it as "no version" and falls back to
  `processing_baseline`. The backend developer is fixing it in the migration (`map_release`) on the backend branch (2026-10-22).
- **Version lists in `target_ipfs`.** Record `9b73c7d6_84f9_11f0_8061_0242ac110002` carries a whole
  comma-separated list as the version of each of its 8 targets
  (`S3_OL1:SL1_06.23, OL1_06.19, OL1_RAC_06.17, …`), so those lanes show that list as the baseline
  label (seen 2026-10-22). Each target should carry only its own version (e.g. `S3_OL1:06.19`).
- **Records with no lane.** 2 records have an empty `target_ipfs` and cannot be placed on any
  processor lane; the frontend leaves them out and logs them (seen on 2026-10-21:
  `20700768_e60b_11ee_8ac6_0242ac180002`, `90f0ecc4_6a51_11f1_8bd2_0242ac110002`).
- **Template placeholders in release notes.** 3 Sentinel-3 records still contain `TBD` (2 also
  `Sentinel-n`) and are shown as-is on the public page; one is the current S3 OL1 06.20 / SL1 06.25
  baseline. Ids: `15cc6ca8_b04c_11f1_953a_0242ac110002`, `580963b4_2e97_11f1_a77e_0242ac110002`,
  `65d6a656_2e96_11f1_a9f7_0242ac110002`. Suggested: fill them in; reject or flag `TBD` /
  `Sentinel-n` when notes are written.
- **List endpoints** have no filters, no sorting and no total count; the frontend reads whole lists
  in pages of 1000.
- **Anomaly migration** (resolved 2026-10-22): 3895 rows → 3720 documents = 171 merged duplicate
  pairs (old PDGSANOM-/GSANOM- key rename; completeness and news links kept, nothing lost) + 4
  hidden Dashboard anomalies excluded. The Postgres dump from the Config Tool is not needed for now.
- **Fake datatake IDs in anomaly feed.** ~630 records have ~2085 IDs that are tokenised free text
  ("No", "impact", "on", "acquired", …). Filtered client-side with `isRealDatatakeId = /^S\d/.test`.
  The backend should prevent non-ID tokens from entering `datatakes_completeness`.
- **Null `impacted_satellite` (296 records).** When null, the frontend derives the satellite from
  the datatake IDs (regex `^(S\d[A-Z0-9])`); if they disagree or are all fake, it falls back to
  "Unknown". Ideally the backend populates `impacted_satellite` from the anomaly key.
- **`impacted_satellite` name casing.** Map uses "Copernicus Sentinel-5p" (lowercase 'p') matching
  the live feed. Verify if the backend normalises to title case in future.
- **`publication_date` field absent.** The anomaly schema does not expose a publication date; the
  calendar uses `start` as the primary date. Confirm whether events should be ordered by
  `publication_date` or `start`.

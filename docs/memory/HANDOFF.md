# Handoff

Open work and known issues, newest first. Completed history → [HANDOFF-archive.md](HANDOFF-archive.md). Feature details → [docs/memory/features/*.md](features/).

## Chatbot — DEVOCS-263 (branch `feature/DEVOCS-263-chatbot-UI-integration`)

**Contract:** `docs/design/chatbot-contract-v4.md` is the current one (partner's document of 15 Dec 2026; "v4" is our name, the document has no number). Previous: `chatbot-contract-v3.md` (9 Dec 2026). Both are local only (git-excluded).

State: Slice 2 of v4 in progress (2026-12-17): column visibility (`shown_by_default`, kind fallbacks for `availability`/`event_calendar`/`processor_releases`), value formatting by unit (`percentage`, `microseconds` → duration), row-count truncation notice ("N of M rows"), row links for `datatake_ref`/`event_id`/`release_ref` (first column, built even when ID column is hidden), "Columns (+N)" toggle, CSV all columns with raw values and unit suffix in header. See [features/chatbot.md](features/chatbot.md).

**`kpi-artifact` removed (v4):** parser now returns `invalid-marker` for `<kpi data_id="…"/>`. Partner should use `<gauge data_id="…"/>` instead. `KpiDirectMarker` (no data_id) still works.

**Settings:** `CHATBOT_SEND_REQUEST_ID=false` (default); set `true` once SERCO deploys contract-v3 that accepts `request_id` on assistant messages. Staging returns 422 for it today.

**Kept fixture:** `__fixtures__/chatbot-sample-calendar.json` — real June 2026 chatbot answer; kept for open data question with backend team. No test uses it; do not delete.

**`buildPageContext`** kept (not deleted) — only called by its own tests in `page-context.test.ts`.

**Open:**

- **Staging does not send `actions` yet.** Real end-to-end test pending SERCO's next version.
- **Datatake links need `from`/`to`** around the observation date ± 3 days (contract §4). Told Hector 2026-12-10. Pending confirmation whether Availability can open a datatake by id alone (contract §4).
- **Dev backend has datatakes only from 10 Sep 2026** — links to older datatakes open an empty period. Product decision pending (Giulia, Salvatore).
- **Waiting on Giulia:** keep `<tabular>`/`<temporal-plot>` widgets or Markdown tables only?
- **Waiting on Friday meeting with SERCO:** who provides `displayed` (KPIs, selected item): UI or backend.
- **Waiting on SERCO:** new OpenAPI with `actions` and `<TYPE ref="n"/>` markers; whether chatbot can get the SentiBoard event id.
- **Next slices:** `displayed` sent by the UI page by page; row links from `datatake_ref`, `event_id`, `release_ref` ID columns.
- **Context fields:** `url`/`now` currently omitted; if chatbot adds proper fields, move them (`page-context.ts`) and refresh the contract (`CHATBOT_URL=… pnpm gen:chatbot:refresh`).
- **State not in URL not sent:** processors search text, acquisitions search box, events open day.
- **Deployment:** chatbot has no auth; keep reachable only from the frontend's network. No rate limiting on the Server Action yet.
- **Auth:** when OIDC lands (AGENTS.md §4), decide whether the assistant is public or signed-in only.
- **Partner issue (v3, resolved in v4):** `temporal-plot` without required `date_column`/`numeric_column` now valid — columns come from `/chat/data` config. `RES_LIVE_TEMPORAL_PLOT_MISSING_COLS` kept as a valid v4 fixture.
- **Open questions for Hector (v4 contract):**
  - `shown_by_default`: not seen in staging data — is it present in production responses?
  - `last_attached_ticket`: seen in fixture but not in contract doc — confirm field name and semantics.
  - `expected`/`available` vs `expected_sensing`/`available_sensing`: which names does the backend use?
  - Empty Datatake column in example Markdown table: intentional placeholder or a contract gap?
  - `request_id` for data_id from an earlier answer: current decision is to use the `request_id` of the message that contains the marker — confirm this is correct.

**Open questions:**

- Seen once on 2026-12-10, not reproducible: `/events` with no parameters showed the day view ('Back to the month', blurred calendar, empty panel), after clicking chat links between Availability and Events on the BASE_PATH build. Possibly day state not reset when the URL parameters disappear. Watch for it.

## Data Availability — cold load performance (open)

Detailed history in HANDOFF-archive.md. Open:

- **`/readyz` 503 under load:** seen three times on OER during slow loads/deploys; unverified cause.
- **API client's 10 s timeout:** 3M view cold build takes ~6.3 s inside cluster; from workstation over VPN exceeds 10 s and page shows degraded notice. Local dev: set `BACKEND_TIMEOUT_MS=30000` in `.env.local`. Staging/prod keep 10 s.
- **Window build (~3.2 s for 31 days) not profiled:** OpenSearch scroll vs Python status rules split unknown.
- **Backend memory:** ~457/512 MiB on OER before 2026-12-03; limit raised to 768M; 277 MiB after cold load.
- **Slim timeline payload (no products)** would shrink 30D/3M loads — not done.

## Legal pages and cookie consent — open items (DEVOCS-311, 2026-12-16)

- **Terms & Conditions text to revise:** it was based on Sentinel Online's Terms page (requested
  by Salvatore in 2025) and refers to that site. Agreed with Giulia (2026-12-16): integrate now
  with the current text, revise later. Only
  `src/features/legal/content/terms-conditions.content.json` will need updating.
- **Matomo:** Anthony will deploy Matomo (set MATOMO_URL and MATOMO_SITE_ID
  at build time). He is checking with Salvatore whether Matomo stays or a cookieless monitoring option
  is used. Consent behaviour still PENDING (see DECISIONS.md 2026-12-11): the new code only tracks
  after Accept, while the legacy app tracked every visitor. Until deployed, the code is inactive.
- **Page hero height reduced on all pages** (≈410–460px at 1920, was 750). The title block is now
  in normal flow (PageHeader place() removed); gap between the Description button and the content
  ≈60px (48–76 measured). Reviewers should check every page, not only the legal ones.

## Own indices renamed to `senti-*` / `ocs-processor` (2026-11-26)

Code on `develop` since 0002b11 (DECISIONS.md 2026-11-26). Dev cluster done the same day. Open:

- **Check the pages on dev in a browser:** Events, News, Processors (not done).
- **A write through the API on dev** (create then delete a test news item): the account only got `indices:data/write/bulk` on 2026-11-26; writes are untested.
- **SERCO chatbot:** does its own configuration name `anomaly` or `news`? Unknown. If it does, it now reads write-blocked copies that will be deleted.
- **Old indices and templates** on dev are kept as a rollback copy, to delete on the team's word (csc-ocs-ansible `docs/ROADMAP.md`, "sentiboard: old index names deleted").
- **Prod:** the same steps (account, deploy, copy) when the new Sentiboard goes there.

## ESA acquisition plans — collector and `GET /acquisition-plan/` (2026-11-24)

Backend and collector done and deployed on OER (STATE.md). Open:

- **Frontend (not started, frontend owner):** read `GET /acquisition-plan/?date_from&date_to&satellite` for the real planned swaths. Match a plan to its `/datatake/` entry by `id == "<satellite_unit>-<datatake_id>"`. Footprint longitudes may go past ±180. Regenerate `sentiboard-frontend/api/openapi.json` to get the types. Replaces the legacy `/api/acquisitions/acquisition-plans/<mission>/<satellite>/<day>` KML route.
- **Plan file fields for DEVOCS-221 (on `develop`, not yet deployed on OER):**
  each plan carries `file_name`, `file_url`, `valid_from`, `valid_to` (from `reportName`) and
  `ingestion_time`. The file fields are null where `reportName` is still the page URL, i.e. plans
  collected before the maas-collector `feature/simplehttp-links-report-name` fix reaches OER.
- **`GET /acquisition-plan-days/` (DEVOCS-301 "covered days", on `develop`, not yet deployed):**
  `{mission: {satellite: [UTC days with plans]}}` (legacy shape), one aggregation, for the Acquisitions day selector.
- **maas-collector release:** OER runs `maas-collector:sha-da8ece7` (develop, after `feature/simplehttp-links` merge); no release tag holds it yet (latest 3.14.4).
- **History:** a first run collects plan files from 7 days before; older files (~85 locally) need one wider run if wanted.
- Planned datatakes: KML link not shown yet, waiting for Giulia's answer on future-day KML links.

## Acquisitions — backend integration open items (2026-11-17)

Detailed history in HANDOFF-archive.md "Acquisitions — backend routes and real-data wiring". Open:

- **`ported: false`** for both acquisitions routes (noindex, not in sitemap) — flip after the real-data check.
- **S5 L1B parity:** products have `product_level: "L1_"`, legacy tag is `"L1B"` — S5 L1 is never counted (legacy and port alike). Confirm intended behaviour before changing.
- **Data Availability payload at production volume:** ~90k datatakes in production (tens of MB). Fine on dev sample (330). Needs compact or server-filtered shape before production.
- **Celestrak has no SENTINEL-3C** — S3C datatakes would be skipped as "no-orbit".
- **Globe model limits:** fixed 98.6° inclination, descending branch only; ascending datatakes drawn on wrong track. S1 SAR footprints centred on nadir (right-looking).
- **Backend outbound HTTPS to celestrak.org** (`CELESTRAK_TLE_URL`) — verify after deploy.
- **Backend OpenSearch account scroll on ope** — still to do when it gets the account.
- **`pnpm memory:check` does not exist** (no root `package.json`; repo owner decides layout first).

## Deployment / BASE_PATH

Before a delivery, check navigation with a BASE_PATH build: `cd sentiboard-frontend && BASE_PATH=/sentiboard/frontend pnpm build && BASE_PATH=/sentiboard/frontend pnpm start`.

- **Frontend `HEALTHCHECK` in the Dockerfile** fetches `/` (404 under a base path); accepts < 500 so still passes, but does not prove the app serves its pages.
- **`.about-bg` in `src/styles/global.css`** uses a bare `/assets/…` URL that Next cannot prefix — set it via `asset()` from the About page component when that page is ported.
- **Deployment settings not fully verified:** a run against a real OpenSearch (templates created, read-only user refused) and a swarm rolling update with a failing new task were not tested (branch `feat/deploy-config`, 2026-10-27).
- **CI** builds one frontend image for dev and prod with `BASE_PATH=/sentiboard/frontend`. Tag build (`ci-sentiboard-release` role, Docker Hub push) not yet exercised.

## Still to port

- `src/styles/global.css` still contains styles for all prototype pages — split per page as each is ported and delete what no page uses.
- Processor test fixtures (`src/features/processors/__fixtures__/processor-records.ts`) — 6 real records from 2026-10-22; refresh if feed note formats change.
- Processors: mobile layouts not yet compared with the prototype.

## Open follow-ups

- **Dropdown dot colours** in datatake dropdown are hard-coded hex strings duplicating `STATUS_HEX` — replace with a reference.
- **S3 swath per mode:** SRA (altimeter) uses the same 1270 km swath as wide-swath modes. Needs a lookup table (mode → swathKm) in the adapter.
- **"Missing time" display** summed across product types; can exceed sensing time. Needs per-level breakdown or cap at sensing duration.
- **Large-screen font scaling** (11/13/14 px fixed). If should scale: shared `clamp()` tokens in `tokens.css` for all pages together. Needs design OK; separate ticket.
- **Earth band on Home** — check mock-up first; may be optional.
- **Staging data** (checked 2026-11-30): datatakes 1 Aug → 25 Nov 2026; S1C appears to be test data. Refresh requestable from Anthony/Conor.
- **S1A** kept everywhere (appears in 2025 data); ask Anthony if retired. S1A/S1B events: may move to DB permissions (Anthony), then simplify adapter.ts.
- **Dependabot:** 6 alerts on the default branch (repo owner).
- **OTel (2026-11-04):** heap metric/RSS unverified on deployed container; `OTEL_EXPORTER_OTLP_ENDPOINT` unknown on platform; Alloy log pipeline fix needed (`stage.docker`, `stage.json`, `stage.multiline`); `err instanceof ApiError` always false in production build (Next sanitizes through `"use cache"` layer); Web Vitals (LCP/INP/CLS) not done.
- **Processors counters:** consider 4 in one row from ~600 px (needs a measured breakpoint).

## Processors — known issues (2026-11-18)

- **Without JS the release detail pane never shows.** `.focus` class set only by `setFocusClass(true)` in a client-side `useEffect` (`Explorer.tsx:590-628`); the pane stays `display:none`. Conflicts with AGENTS.md §5 no-JS rule. Pre-existing; not fixed in DEVOCS-219.
- **Timeline scrollbar thumb is faint** (white 16%); users may not notice the timeline scrolls.
- **Chevron is static:** `processors.module.css:129` comment is now outdated.

## Frontend — known issues (2026-10-21)

- **Payload doubled by Partial Prefetching.** With `partialPrefetching: true`, `/processors` HTML carries data twice (759 KB vs 393 KB raw). Options: keep it off, or load release notes on demand.
- **Cold-cache latency.** First `/processors` request ~7 s; warm ~45 ms.
- Backend failures render degraded state with **HTTP 200** — search engines could index degraded pages.
- `pnpm memory:check` **does not exist** (see above).

## Events — open items (2026-10-23)

- Filter redesign visual check still needed: month-on-own-line when dirty, dropdown z-index (no calendar click-through).
- **`instant = false` comment outdated** in `app/events/page.tsx:42`.
- **`events.module.css` dead CSS:** `.inlineSelect`/`.inlineLabel` rules (~675–734) look unused.

## Events — legacy parity, to do at the end

- Datatake list per event: in-place expand ("+N more" / "Show less", max 5 shown) is **done** (2026-10-23). Still missing: "View all N datatakes →" link to Data Availability filtered by the event (legacy: /data-availability?event_id=<key>). Needs the Availability page's final URL.
- Datatake IDs link to Data Availability (legacy: ?search=<id>&period=prev-quarter); events older than 3 months show plain IDs, no links, no "+N more" (Availability only holds the last quarter).
- S1 datatake IDs show the hex suffix: `S1D-38248 (9568)` = parseInt(id.substring(4)).toString(16).
- Legacy deep link /events.html?showDayEvents=DD/MM/YYYY (used by the home page) must open that day.
- Calendar date field: legacy uses occurrence date, then publication date. Confirm what the backend exposes; the drawer's day must use the same field.

## Backend — pending partner fixes

- **500 on null arrays** in `GET /processor/` with `target_ipfs`/`satellite_units` null — fix in deployed image `cscocs/sentiboard-backend:2.6.1`; live 200 not yet verified against the real endpoint.
- **Literal `"undefined"` versions** in 3 `target_ipfs` values (e.g. `S1_L1L2:undefined`). Backend fixing in migration (`map_release`).
- **Version list in `target_ipfs`** — record `9b73c7d6…` carries a comma-separated list as the version of each of its 8 targets. Each target should carry only its own version.
- **Records with no lane** — 2 records have empty `target_ipfs`; frontend omits and logs them.
- **Template placeholders `TBD`** in 3 S3 records shown publicly.
- **List endpoints** have no filters, sorting or total count; frontend reads whole lists in pages of 1000.
- **Fake datatake IDs** (~630 records, ~2085 IDs tokenised as free text). Filtered client-side with `isRealDatatakeId = /^S\d/.test`. Backend should prevent non-ID tokens.
- **Null `impacted_satellite`** (296 records) — frontend derives from datatake IDs or falls back to "Unknown". Backend should populate from anomaly key.
- **`impacted_satellite` name casing** — "Copernicus Sentinel-5p" (lowercase p) matches live feed. Verify if backend normalises.
- **`publication_date` absent from anomaly schema** — calendar uses `start`. Confirm whether events should be ordered by `publication_date` or `start`.

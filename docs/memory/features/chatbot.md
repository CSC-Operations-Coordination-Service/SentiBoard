State: IMPLEMENTED (contract v0.1.5). Next contract agreed with SERCO, NOT IMPLEMENTED (see "Next contract" at the end).

# Assistant (chatbot widget)

Branch `feature/chatbot-widget` off `develop` (2026-11-13). Decision: DECISIONS.md 2026-11-13.
Floating assistant on every page, answered by the SERCO OpenSearch Chatbot (v0.1.5, contract in
`sentiboard-frontend/api/chatbot-openapi.json`).

## Switching it on

| Variable             | Meaning                                                                           |
| -------------------- | --------------------------------------------------------------------------------- |
| `CHATBOT_ENABLED`    | `true` (exactly) shows the widget and lets the action answer; anything else = off |
| `CHATBOT_URL`        | chatbot base URL, server-only; flag without URL = off (one warning logged)        |
| `CHATBOT_TIMEOUT_MS` | wait per answer, default 60000                                                    |

Read per request: change the environment and restart, no rebuild.

## Code path

```
ChatMount (src/features/chat/ChatMount.tsx)        [server, connection(), Suspense in app/layout.tsx]
  → ChatWidget (src/features/chat/ChatWidget.tsx)  [client; renders after hydration]
      buildPageContext (page-context.ts)           [pure: URL → SentiBoardContext]
  → sendChatMessage (actions.ts)                   ["use server"; flag + validation, never throws]
  → postChat (src/lib/chatbot/client.ts)           [server-only; POST /chat, ApiError kinds]
```

Limits (`src/features/chat/limits.ts`): last 20 messages sent, at most 40 accepted, 4000 chars per
message, context ≤ 8 KB.

## Context sent with every message

`page_id` = `ROUTES` key (`null` off-route). `filters` always: `url`, `path` (base path stripped),
`page_title`, `now` (ISO UTC), `time_zone`; then the page's **effective** view from its own
URL-state parser, missions normalised to `S1|S2|S3|S5P`:

| Page                | filters                                                                         | selection  |
| ------------------- | ------------------------------------------------------------------------------- | ---------- |
| processors          | mission, range, baseline, search                                                | `release`  |
| events              | year, month, categories_off, missions_off, satellites_off, search, day (UTC YYYY-MM-DD, only when a day is open) | `event`    |
| acquisitions (both) | satellite (`all`), mission, day (today UTC by default)                          | `datatake` |
| availability        | range_days (`custom`), offset_days, from/to, missions_off, statuses_off, search | `datatake` |
| others              | —                                                                               | —          |

Read from `window.location` at send time, so filter changes via `pushState` are included.

## Acceptance (verified 2026-11-13)

- [x] Flag off → no widget; action returns `disabled` (unit test; Chromium: no launcher).
- [x] Flag on → launcher bottom-right; panel opens with focus in the input; Enter sends,
      Shift+Enter new line; Escape closes and returns focus to the launcher.
- [x] Real answer from the live chatbot on `/events?missionsOff=s1&year=2026&month=10&event=…`
      (named page, month, excluded S1, event) and `/acquisitions-globe-earth?satellite=S2A`.
- [x] Keys typed in the widget do not trigger page shortcuts (URL unchanged after `[`, `]`, Escape
      with an event selected).
- [x] Mobile (390 px): full-width bottom sheet, opaque.
- [x] Client bundle contains neither `CHATBOT_URL` nor the chatbot host.
- [x] Server log: request id, model, tokens, duration; no message text.
- [x] 69 unit tests (page-context, client, config, action). Lint, type-check, build clean.
- [ ] No component tests (no DOM test setup in the repo; see DECISIONS.md test strategy).

Re-verified 2026-11-16 (`pnpm start` build, headless Chromium, live chatbot `gpt-oss-120b`):
lint, type-check, build, 537/537 tests; real answers in 3–6 s on `/events` (Oct 2026, S1 off),
`/availability` (30-day window) and `/acquisitions-globe?satellite=S2A` (S2A, today); `[`, `]`,
Escape typed in the input left the URL unchanged; 390 px panel full width, opaque once its open
animation ends; flag off → no launcher, and a replayed Server Action call returns `disabled`
without reaching the chatbot; no chatbot host in `.next/static`; no message text in server logs.

Open items: HANDOFF.md.

## Answer parsing

Modules in `sentiboard-frontend/src/features/chat/` (moved from `src/features/chatbot/`):

| File                     | Purpose                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `types.ts`               | Marker types (6 forms), Segment, EventCalendarPayload and related types                                      |
| `marker-syntax.ts`       | Finds marker candidates, parses attribute bodies — the only file that knows the `<tag ... />` delimiter form |
| `parse-response.ts`      | `parseResponse(raw): Segment[]` — validates markers, builds ordered segment list                             |
| `event-calendar.ts`      | `parseEventCalendar(json): ParseEventCalendarResult` — schema validator, no external deps                    |
| `marker-syntax.test.ts`  | Syntax layer tests (findMarkerCandidates, parseAttributes)                                                   |
| `parse-response.test.ts` | Full parse pipeline tests                                                                                    |
| `event-calendar.test.ts` | Payload validator tests                                                                                      |
| `__fixtures__/`          | Schema JSON (with $ref fix), sample payload, response string fixtures                                        |

**Fixture note (2026-11-16):** `chatbot-sample-temporal.json` `rows` trimmed from 3771 to 5
entries in both `docs/design/` and `src/features/chat/__fixtures__/`. The `rows` array holds
raw individual datatakes that no chart code reads; only `temporal_rows` (29 daily buckets) is
used. Trimming reduced each file from 2.1 MB to 20 KB.

Wired into ChatWidget on branch `feature/DEVOCS-263-chatbot-UI-integration`: Markdown + KaTeX
rendering (react-markdown, remark-gfm, remark-math, rehype-katex) and widgets for table, temporal
plot, count histogram, event calendar and KPI (slices 2–5, see HANDOFF.md). The marker form changes
with the next contract (see below); only `marker-syntax.ts` knows the delimiter.

Decisions: DECISIONS.md 2026-11-13 entries on hand-written types, source-order segment rendering,
and TEXT_ATTR_MAX_LEN.

## Next contract (agreed with SERCO, 2026-12; not implemented)

Source: SERCO's "SentiBoard Assistant - UI reference" + our spec
"SentiBoard chatbot - response formatting and page links" v2 (Slack, 2026-12-02/03).

### Agreed

- Response = `response` (Markdown) + `actions` (list) + `request_id`.
- Markers in the text: `<link ref="n" />`, `<tabular ref="n" />`, `<temporal-plot ref="n" />`;
  each refers to the item with the same `ref` in `actions`. `<event-calendar>` dropped.
- Action: `{"ref", "text", "action": {"type", "args"}}`. Link `args` = `page` + filters (spec v2).
- The UI builds every URL (`page-link.ts`, `buildPageLink`); the chatbot never sends URLs. Max 3 links.
- `event` filter = SentiBoard event id (not the ticket key).
- Request: full conversation in `messages`; each assistant message carries its `request_id`.
- Context `filters` in the link vocabulary (positive lists: `missions: "S2"`, not `missions_off`).

### Open

- Widgets: SERCO keeps `<tabular>` and `<temporal-plot>` (MVP use cases); Giulia's system prompt
  asks for Markdown tables and no charts. To confirm with Giulia.
- `displayed` (KPIs, selected item): UI sends it (preferred) or backend recomputes. Friday meeting.
- Links inside tables; periods longer than one month on Events (interim: summary + link to latest
  month); Acquisitions main view (links use `acquisitionsGlobe` for now).

### To do

- [x] Events: `day` URL filter wired to page context and page-link (Slice 2, 2026-12-03,
      `feature/DEVOCS-263-chatbot-UI-integration`). **Pending SERCO confirmation** before they
      generate Events links with the `day` field — not yet in their OpenAPI spec.
- [ ] News page (new on develop): add `news` to the page-link table (no filters; its only URL param
      is pagination) and to `LINKABLE` in `page-link.ts`; tell SERCO.
- [ ] `page-context.ts`: filters in the link vocabulary.
- [ ] Keep `request_id` per assistant message and send it back.
- [ ] Cut out markers BEFORE Markdown rendering; render from `actions`.
- [ ] Remove the event-calendar widget (and any widget not confirmed).
- [ ] `displayed.kpis`, page by page, if agreed.
- [ ] `pnpm gen:api` once SERCO publishes the new OpenAPI.

Note: Giulia's system prompt §5.6 is outdated (Data Availability: 1D/7D/30D/3M/Custom, default 7 days).

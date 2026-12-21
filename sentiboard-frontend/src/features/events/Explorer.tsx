"use client";

/* Interactive Events & Anomalies page: calendar, month navigation, filters, drawer.
   Ported from the prototype's EventsManifest (src/pages/events/events.tsx).

   Data split: the server passes compact EventCard[] (all events, for instant client-side
   filtering) plus the full EventDetail for the URL-selected event. Filter and month changes
   update the URL via history.pushState (instant, no server round-trip). Event selection uses
   router.push so the server can render the selected event's full details. */

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import {
  CATEGORIES,
  MISSIONS,
  MISSION_DISPLAY,
  MISSION_ORDER,
  type EventCard,
  type EventCategory,
  type EventDetail,
  type EventDatatake,
  type TextSegment,
} from "./model";
import {
  EVENTS_PATH,
  calendarCells,
  filterEvents,
  needsCanonicalisation,
  parseView,
  resetView,
  resolveView,
  selectedSatIds,
  viewHref,
  viewParams,
  type EventsView,
} from "./url-state";
import { drawerContent, type DaySnap } from "./drawer-state";
import {
  CATEGORY_COLOR,
  CATEGORY_SVG_INNER,
  EVENTS_MISSION_COLOR,
  STATUS_COLOR,
  STATUS_LABEL,
  CategoryIcon,
  classifyDatatake,
  classifyImpact,
  meanCompleteness,
} from "./event-types";
import s from "./events.module.css";
import { withBasePath } from "@/lib/asset";
import { isAllSelected, keepSomeOn, nextOffList, selectAll, selectedIds } from "@/lib/filter-logic";

const SpaceBackdrop = dynamic(() => import("@/components/SpaceBackdrop"), { ssr: false });

/* ---- constellation of the month (index 0 = January; points as fractions of a 380×300 box) ---- */

const CONSTELLATIONS: Array<{ n: string; p: [number, number][]; e: [number, number][] }> = [
  {
    n: "Capricornus",
    p: [[0.1,0.22],[0.31,0.09],[0.56,0.16],[0.78,0.34],[0.88,0.62],[0.6,0.82],[0.34,0.74],[0.17,0.5]],
    e: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,0]],
  },
  {
    n: "Aquarius",
    p: [[0.12,0.26],[0.33,0.14],[0.54,0.29],[0.76,0.17],[0.88,0.44],[0.66,0.56],[0.49,0.74],[0.28,0.88]],
    e: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7]],
  },
  {
    n: "Pisces",
    p: [[0.08,0.16],[0.26,0.34],[0.44,0.52],[0.63,0.63],[0.82,0.7],[0.9,0.48],[0.8,0.28],[0.3,0.78]],
    e: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[2,7]],
  },
  {
    n: "Aries",
    p: [[0.16,0.62],[0.4,0.46],[0.64,0.37],[0.86,0.42],[0.52,0.22]],
    e: [[0,1],[1,2],[2,3],[2,4]],
  },
  {
    n: "Taurus",
    p: [[0.12,0.3],[0.34,0.46],[0.52,0.56],[0.72,0.42],[0.9,0.26],[0.5,0.78],[0.3,0.7]],
    e: [[0,1],[1,2],[2,3],[3,4],[2,5],[5,6]],
  },
  {
    n: "Gemini",
    p: [[0.24,0.12],[0.29,0.36],[0.34,0.6],[0.3,0.84],[0.62,0.14],[0.67,0.38],[0.72,0.62],[0.68,0.86]],
    e: [[0,1],[1,2],[2,3],[4,5],[5,6],[6,7],[1,5]],
  },
  {
    n: "Cancer",
    p: [[0.18,0.2],[0.46,0.42],[0.46,0.66],[0.74,0.22],[0.56,0.88]],
    e: [[0,1],[1,3],[1,2],[2,4]],
  },
  {
    n: "Leo",
    p: [[0.16,0.32],[0.29,0.15],[0.47,0.19],[0.54,0.38],[0.41,0.51],[0.64,0.63],[0.88,0.55],[0.8,0.82]],
    e: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,5]],
  },
  {
    n: "Virgo",
    p: [[0.12,0.24],[0.34,0.36],[0.56,0.29],[0.74,0.46],[0.59,0.62],[0.4,0.74],[0.86,0.74]],
    e: [[0,1],[1,2],[2,3],[3,4],[4,5],[3,6]],
  },
  {
    n: "Libra",
    p: [[0.24,0.3],[0.51,0.16],[0.76,0.32],[0.64,0.58],[0.34,0.62]],
    e: [[0,1],[1,2],[2,3],[0,4]],
  },
  {
    n: "Scorpius",
    p: [[0.1,0.22],[0.28,0.3],[0.45,0.3],[0.56,0.46],[0.64,0.64],[0.75,0.78],[0.88,0.8],[0.92,0.62]],
    e: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7]],
  },
  {
    n: "Sagittarius",
    p: [[0.18,0.46],[0.34,0.3],[0.53,0.35],[0.64,0.53],[0.48,0.64],[0.28,0.61],[0.8,0.42],[0.74,0.72]],
    e: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[2,6],[3,7]],
  },
];

const MONTH_NAMES = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];
const CELL_W = 200;
const CELL_H = 168;
const START_X = 90;
const START_Y = 80;
/* How many event dots a day cell shows before collapsing the rest to "+N". */
const MARKS_SHOWN = 4;
const WEEKDAYS = ["MON","TUE","WED","THU","FRI","SAT","SUN"];
/* Show at most this many datatakes per event before the "+N more" button */
const DTK_SHOWN = 5;

/* ---- geometry ---- */

type ZoomGeom = { left: number; top: number; width: number; scale: number; tx: number; ty: number };

function measureZoom(grid: HTMLElement, day: number): ZoomGeom | null {
  const cell = grid.querySelector<HTMLElement>(`[data-day="${day}"]`);
  if (!cell) return null;
  const g = grid.getBoundingClientRect();
  const c = cell.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const wide = vw > 900;
  const scale = Math.min(vw / (1.8 * c.width), vh / (1.8 * c.height));
  const targetX = wide ? vw * 0.3 : vw / 2;
  const targetY = wide ? vh / 2 : vh * 0.24;
  const cx = c.left - g.left + c.width / 2;
  const cy = c.top - g.top + c.height / 2;
  return { left: g.left, top: g.top, width: g.width, scale, tx: targetX - g.left - scale * cx, ty: targetY - g.top - scale * cy };
}

function skyCell(index: number) {
  const col = index % 7;
  const row = Math.floor(index / 7);
  return { col, row, x: START_X + col * CELL_W, y: START_Y + row * CELL_H };
}

/* ---- text segments ---- */

function renderSegments(segments: TextSegment[]): React.ReactNode[] {
  return segments.map((seg, i) => {
    if (seg.type === "br") return <br key={i} />;
    if (seg.type === "code") return (
      <pre key={i} style={{ margin: "8px 0", padding: "10px 14px", background: "var(--mf-panel)", border: "1px solid var(--mf-line)", overflow: "auto", fontSize: 12, lineHeight: 1.5, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
        <code>{seg.text}</code>
      </pre>
    );
    return <span key={i}>{seg.text}</span>;
  });
}

/* ---- drawer content ---- */

function pad(n: number) { return String(n).padStart(2, "0"); }

/** "09 SEPTEMBER 2023" */
function dayHeading(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  return `${pad(d.getUTCDate())} ${MONTH_NAMES[d.getUTCMonth()].toUpperCase()} ${d.getUTCFullYear()}`;
}

function DatatakeRow({ dt }: { dt: EventDatatake }) {
  const status = classifyDatatake(dt);
  const statusColor = STATUS_COLOR[status];
  const label = STATUS_LABEL[status];
  const pct = meanCompleteness(dt);
  const levels = [
    dt.L0 !== null ? `L0: ${dt.L0.toFixed(1)}%` : null,
    dt.L1 !== null ? `L1: ${dt.L1.toFixed(1)}%` : null,
    dt.L2 !== null ? `L2: ${dt.L2.toFixed(1)}%` : null,
  ].filter(Boolean);
  return (
    <div className={s.dtkRow}>
      <span className={s.dtkLeft}>
        <span className={s.dtkId}>
          <i style={{ background: statusColor, display: "inline-block", width: 9, height: 9, borderRadius: "50%" }} aria-hidden />
          <span className={s.dtkLink}>{dt.datatakeId}</span>
        </span>
        {status !== "noData" ? (
          <span className={s.dtkProd}>{levels.join("  ")}</span>
        ) : (
          <span className={s.dtkProd} style={{ color: "var(--mf-faint)" }}>no data</span>
        )}
      </span>
      <span className={s.dtkRight}>
        <b style={{ color: statusColor }}>{label}</b>
        {pct !== null && <span>{pct.toFixed(0)}%</span>}
      </span>
    </div>
  );
}

/** All events of the selected day, all expanded.
 *  Selected event at full opacity; others dimmed (0.42, 0.8 on hover).
 *  Clicking a dimmed occurrence selects it.
 *  Datatakes: show at most DTK_SHOWN per event, then "+N more" / "Show less". */
function DayManifest({
  dayEvents,
  selectedId,
  onSelect,
  shouldFocusRef,
  drawerTriggerRef,
}: {
  dayEvents: EventDetail[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  shouldFocusRef: React.MutableRefObject<boolean>;
  drawerTriggerRef: React.MutableRefObject<HTMLElement | null>;
}) {
  const selectedRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const hasOpenedRef = useRef(false);
  const [expandedDtk, setExpandedDtk] = useState<Set<string>>(new Set());

  const selectedIsFirst = dayEvents[0]?.id === selectedId;

  useEffect(() => {
    const behavior: ScrollBehavior = hasOpenedRef.current ? "smooth" : "instant";
    hasOpenedRef.current = true;
    if (selectedIsFirst) {
      bodyRef.current?.scrollTo({ top: 0, behavior });
    } else {
      selectedRef.current?.scrollIntoView({ block: "start", behavior });
    }
    if (shouldFocusRef.current) {
      shouldFocusRef.current = false;
      const active = document.activeElement;
      const trigger = drawerTriggerRef.current;
      if (active === trigger || active === document.body) {
        selectedRef.current?.focus({ preventScroll: true });
      }
    }
  }, [selectedId, selectedIsFirst, shouldFocusRef, drawerTriggerRef]);

  if (dayEvents.length === 0) return null;

  const totalDatatakes = dayEvents.reduce((n, e) => n + e.datatakes.length, 0);
  const unavailable = dayEvents.reduce(
    (n, e) => n + e.datatakes.filter((dt) => classifyDatatake(dt) === "lost").length,
    0,
  );

  return (
    <div className={s.drawerBody} ref={bodyRef}>
      <header className={s.ziHead}>
        <span className={s.detailEyebrow}>Selected day</span>
        <h2 className={s.ziDate}>{dayHeading(dayEvents[0].startDate)}</h2>
        <span className={s.ziSum}>
          {dayEvents.length} occurrence{dayEvents.length === 1 ? "" : "s"}{" "}
          · {totalDatatakes} datatake{totalDatatakes === 1 ? "" : "s"}{" "}
          · {unavailable} unavailable{" "}
          · times in UTC
        </span>
      </header>

      {dayEvents.map((event, i) => {
        const isSelected = event.id === selectedId;
        const color = CATEGORY_COLOR[event.category];
        const impactStatus = classifyImpact(event.datatakes);
        const impactColor = STATUS_COLOR[impactStatus];
        const unavailableCount = event.datatakes.filter((dt) => classifyDatatake(dt) === "lost").length;

        const isExpanded = expandedDtk.has(event.id);
        const shownDtk = isExpanded ? event.datatakes : event.datatakes.slice(0, DTK_SHOWN);
        const hiddenDtkCount = event.datatakes.length - DTK_SHOWN;

        return (
          <div
            key={event.id}
            className={`${s.ziOcc} ${isSelected ? s.ziOccSelected : s.ziOccDim}`}
            style={{ animationDelay: `${280 + i * 130}ms` }}
            onClick={!isSelected ? () => onSelect(event.id) : undefined}
          >
            <button
              type="button"
              className={s.ziTop}
              ref={isSelected ? selectedRef : undefined}
              onClick={(e) => { e.stopPropagation(); onSelect(event.id); }}
            >
              <span className={s.ziTime}>{event.startTime}</span>
              <span>
                <span className={s.ziTitle}>{event.title}</span>
                <span className={s.ziSub}>
                  <CategoryIcon category={event.category} color={color} size={13} />
                  {event.category} · {event.satellite}
                </span>
              </span>
              <span className={s.ziDot} style={{ background: impactColor }} />
            </button>

            {event.impactedItem && (
              <div style={{ marginTop: 14, paddingBottom: 12, borderBottom: "1px solid var(--mf-line)" }}>
                <span style={{ fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--mf-faint)" }}>Impacted item</span>
                <div style={{ marginTop: 4, fontSize: 13, fontWeight: 500 }}>{event.impactedItem}</div>
              </div>
            )}

            {event.newsLink && (
              <div style={{ marginTop: 12, paddingBottom: 12, borderBottom: "1px solid var(--mf-line)" }}>
                <a href={event.newsLink} target="_blank" rel="noopener noreferrer" className={s.dtkLink}>
                  {event.newsTitle ?? "News article"} ↗
                </a>
              </div>
            )}

            {event.textSegments.length > 0 && (
              <details className={s.ziDesc}>
                <summary className={s.ziDescToggle}>
                  Description
                  <ChevronDown size={11} className={s.ziDescChev} aria-hidden />
                </summary>
                <p style={{ fontSize: 13, lineHeight: 1.65, color: "var(--mf-muted)", marginTop: 10 }}>
                  {renderSegments(event.textSegments)}
                </p>
              </details>
            )}

            <section style={{ marginTop: 4 }}>
              <div className={s.ziDtkHead}>
                Impacted datatakes · {event.datatakes.length}
                {unavailableCount > 0 ? ` · ${unavailableCount} unavailable` : ""}
              </div>
              {event.datatakes.length === 0 ? (
                <p className={s.emptyDetail}>No impacted datatakes recorded</p>
              ) : (
                <>
                  {shownDtk.map((dt) => <DatatakeRow key={dt.datatakeId} dt={dt} />)}
                  {!isExpanded && hiddenDtkCount > 0 && (
                    <button
                      type="button"
                      className={s.dtkMoreBtn}
                      onClick={() => setExpandedDtk((prev) => new Set([...prev, event.id]))}
                    >
                      +{hiddenDtkCount} more
                    </button>
                  )}
                  {isExpanded && hiddenDtkCount > 0 && (
                    <button
                      type="button"
                      className={s.dtkMoreBtn}
                      onClick={() =>
                        setExpandedDtk((prev) => {
                          const next = new Set(prev);
                          next.delete(event.id);
                          return next;
                        })
                      }
                    >
                      Show less
                    </button>
                  )}
                </>
              )}
            </section>
          </div>
        );
      })}
    </div>
  );
}

/* ---- star dot (three concentric circles + optional type icon) ---- */

function StarDot({
  color,
  category,
  withIcon,
}: {
  color: string;
  category: EventCategory;
  withIcon: boolean;
}) {
  const r = 4;
  const cx = 17, cy = 17;
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden>
      <circle cx={cx} cy={cy} r={r * 3.8} fill={color} opacity={0.1} />
      <circle cx={cx} cy={cy} r={r * 2} fill={color} opacity={0.2} />
      <circle className={s.starCore} cx={cx} cy={cy} r={r} fill={color} />
      {withIcon && (
        <g
          className={s.zicon}
          transform={`translate(${(cx + r * 2.4).toFixed(1)} ${(cy - 7.5).toFixed(1)})`}
          stroke={color}
          strokeWidth="1.3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          dangerouslySetInnerHTML={{ __html: CATEGORY_SVG_INNER[category] }}
        />
      )}
    </svg>
  );
}

/* ---- metrics ---- */

function Metric({ value, label, lost = false }: { value: number; label: string; lost?: boolean }) {
  return (
    <div className={`${s.metric} ${lost ? s.metricLost : ""}`}>
      <span className={s.metricValue}>{String(value).padStart(2, "0")}</span>
      <span className={s.metricLabel}>{label}</span>
    </div>
  );
}

/* ---- tip state ---- */

type TipState = { category: EventCategory; events: EventCard[]; x: number; y: number } | null;

/* ---- Explorer data type ---- */

export type ExplorerData =
  | {
      ok: true;
      /** ALL events (compact) for client-side filtering and month navigation. */
      cards: EventCard[];
      /** Full details for every event on the selected day (unfiltered; empty when no day in URL). */
      dayEvents: EventDetail[];
      /** The day these events were loaded for (YYYY-MM-DD), or null when no day is in the URL. */
      dayEventsFor: string | null;
      /** The URL-selected event id, highlighted and scrolled into view in the drawer. */
      selectedEventId: string | null;
      /** Current UTC year/month computed dynamically on the server (not from cache). */
      now: { year: number; month: number };
    }
  | { ok: false; unreachable: boolean; message: string; now: { year: number; month: number } };

/* ---- main component ---- */

export default function Explorer({ data }: { data: ExplorerData }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  // Hoist so both useState initialisers share the same resolved starting view.
  const initView = resolveView(parseView(searchParams, data.now), data.ok ? data.cards : []);
  const [view, setView] = useState<EventsView>(() => initView);

  // openDay derived from view.day — no separate state needed
  const openDay: number | null = view.day ? parseInt(view.day.slice(8, 10), 10) : null;
  // Frozen snapshot rendered during the drawer's fade-out so it never goes blank
  const [drawerSnap, setDrawerSnap] = useState<DaySnap | null>(() => {
    if (!data.ok || data.dayEventsFor === null) return null;
    return { dayEvents: data.dayEvents, forDay: data.dayEventsFor };
  });
  const [zoom, setZoom] = useState<ZoomGeom | null>(null);
  const [zoomOn, setZoomOn] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const drawerTriggerRef = useRef<HTMLElement | null>(null);
  const shouldFocusDrawerRef = useRef(false);

  // Tooltip state (null = hidden)
  const [tip, setTip] = useState<TipState>(null);

  // Filter accordion open state
  const [openFilter, setOpenFilter] = useState<"type" | "mission" | "satellite" | null>(null);
  const filterBtnRefs = useRef<Partial<Record<"type" | "mission" | "satellite", HTMLButtonElement | null>>>({});
  const fdropRefs = useRef<Partial<Record<"type" | "mission" | "satellite", HTMLDivElement | null>>>({});

  // Navigate: update local state AND URL
  const navigate = useCallback(
    (next: EventsView, mode: "push" | "replace" = "push") => {
      setView(next);
      const qs = viewParams(next, data.now).toString();
      const href = withBasePath(qs ? `${EVENTS_PATH}?${qs}` : EVENTS_PATH);
      if (mode === "push") history.pushState(null, "", href);
      else history.replaceState(null, "", href);
    },
    [data],
  );

  // Event selection → router.push so the server renders the EventDetail.
  // Exception: if the event's day is already in data.dayEvents, restore the drawer
  // directly with history.pushState instead — a router.push to the same URL after close()
  // used history.replaceState would be a no-op (Next.js deduplicates same-URL pushes),
  // leaving the drawer on "LOADING…" forever. history.pushState creates a Back entry.
  const selectEventId = useCallback(
    (id: string) => {
      const allCards = data.ok ? data.cards : [];
      const card = allCards.find((c) => c.id === id);
      const eventDay = card?.startDate ?? null;
      const next = { ...view, event: id, day: eventDay };
      setView(next);
      const dayLoaded =
        data.ok &&
        data.dayEventsFor !== null &&
        data.dayEventsFor === eventDay;
      if (dayLoaded && data.dayEventsFor !== null) {
        setDrawerSnap({ dayEvents: data.dayEvents, forDay: data.dayEventsFor });
        const qs = viewParams(next, data.now).toString();
        history.pushState(null, "", withBasePath(qs ? `${EVENTS_PATH}?${qs}` : EVENTS_PATH));
        return;
      }
      startTransition(() => {
        router.push(viewHref(next, data.now), { scroll: false });
      });
    },
    [view, router, data],
  );

  const cards = useMemo(() => (data.ok ? data.cards : []), [data]);

  const monthEvents = useMemo(
    () => filterEvents(cards, view),
    [cards, view],
  );

  // IDs of events that pass the current filters for the open day — used by drawerContent().
  const visibleDayIds = useMemo(
    () => new Set(view.day ? monthEvents.filter((c) => c.startDate === view.day).map((c) => c.id) : []),
    [monthEvents, view.day],
  );

  const byDay = useMemo(() => {
    const map = new Map<number, EventCard[]>();
    [...monthEvents]
      .sort((a, b) => a.startDay - b.startDay || a.startTime.localeCompare(b.startTime))
      .forEach((e) => {
        const list = map.get(e.startDay) ?? [];
        list.push(e);
        map.set(e.startDay, list);
      });
    return map;
  }, [monthEvents]);

  // One group per event TYPE per day, ordered by the canonical CATEGORIES list.
  const byDayByType = useMemo(() => {
    const map = new Map<number, { category: EventCategory; events: EventCard[] }[]>();
    byDay.forEach((events, day) => {
      const grouped = new Map<EventCategory, EventCard[]>();
      for (const event of events) {
        const list = grouped.get(event.category) ?? [];
        list.push(event);
        grouped.set(event.category, list);
      }
      map.set(
        day,
        CATEGORIES.filter((c) => grouped.has(c)).map((c) => ({ category: c, events: grouped.get(c)! })),
      );
    });
    return map;
  }, [byDay]);

  const cells = useMemo(() => calendarCells(view.year, view.month), [view.year, view.month]);

  // Open a specific event by day + eventId
  const selectDayEvent = useCallback(
    (day: number, eventId: string) => {
      const events = byDay.get(day) ?? [];
      if (events.length === 0) return;
      const geom = gridRef.current ? measureZoom(gridRef.current, day) : null;
      if (!geom) return;
      if (openDay === null) {
        drawerTriggerRef.current = document.activeElement as HTMLElement;
        shouldFocusDrawerRef.current = true;
        setZoomOn(false);
      }
      setZoom(geom);
      selectEventId(eventId);
    },
    [byDay, openDay, selectEventId],
  );

  // Close drawer: clears day and event via navigate (push) so Back returns to the open state.
  const close = useCallback(() => {
    const trigger = drawerTriggerRef.current;
    drawerTriggerRef.current = null;
    shouldFocusDrawerRef.current = false;
    setZoomOn(false);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setZoom(null);
    if (view.day !== null || view.event !== null) {
      navigate({ ...view, day: null, event: null }, "push");
    }
    if (trigger && document.contains(trigger)) trigger.focus();
  }, [view, navigate]);

  const stepMonth = useCallback(
    (delta: number) => {
      let nm = view.month + delta;
      let ny = view.year;
      if (nm > 12) { nm -= 12; ny++; }
      if (nm < 1) { nm += 12; ny--; }
      navigate({ ...view, month: nm, year: ny, day: null, event: null });
      setZoomOn(false);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setZoom(null);
    },
    [view, navigate],
  );

  const selectDay = useCallback(
    (day: number) => {
      const events = byDay.get(day) ?? [];
      if (events.length === 0) return;
      const geom = gridRef.current ? measureZoom(gridRef.current, day) : null;
      if (!geom) return;
      if (openDay === null) {
        drawerTriggerRef.current = document.activeElement as HTMLElement;
        shouldFocusDrawerRef.current = true;
        setZoomOn(false);
      }
      setZoom(geom);
      if (events[0]) selectEventId(events[0].id);
    },
    [byDay, openDay, selectEventId],
  );

  // Sync view and drawer when the URL changes through external navigation
  const hasMounted = useRef(false);
  useEffect(() => {
    if (!hasMounted.current) { hasMounted.current = true; return; }
    const parsed = parseView(searchParams, data.now);
    const newView = resolveView(parsed, data.ok ? data.cards : []);
    /* eslint-disable react-hooks/set-state-in-effect */
    setView(newView);
    if (!newView.day) {
      setZoomOn(false);
    } else {
      // openDay is derived from newView.day — set geometry for the drawer
      const day = parseInt(newView.day.slice(8, 10), 10);
      const dayLoaded =
        data.ok &&
        data.dayEventsFor !== null &&
        data.dayEventsFor === newView.day;
      if (dayLoaded && data.dayEventsFor !== null) {
        setDrawerSnap({ dayEvents: data.dayEvents, forDay: data.dayEventsFor });
        const geom = gridRef.current ? measureZoom(gridRef.current, day) : null;
        setZoom(null);
        if (geom) setZoom(geom);
      } else {
        // Day not yet loaded — set geometry optimistically from the compact card, then refresh
        const geom = gridRef.current ? measureZoom(gridRef.current, day) : null;
        setZoom(null);
        if (geom) setZoom(geom);
        // router.refresh() re-fetches data for the current URL without navigating — it is
        // immune to the same-URL deduplication that makes router.replace(sameUrl) a no-op here.
        // Does not change searchParams, so this effect cannot loop.
        startTransition(() => router.refresh());
      }
    }
    // Canonicalize the URL if needed (guarded by data.ok so resolveView had full event data)
    if (data.ok) {
      const rawGet = (n: string) => searchParams.get(n);
      if (needsCanonicalisation(parsed, newView, rawGet)) {
        const qs = viewParams(newView, data.now).toString();
        history.replaceState(null, "", withBasePath(qs ? `${EVENTS_PATH}?${qs}` : EVENTS_PATH));
      }
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // On mount: initialise zoom for deep-linked events/days; canonicalize URL if needed.
  useEffect(() => {
    if (openDay !== null && zoom === null) {
      const geom = gridRef.current ? measureZoom(gridRef.current, openDay) : null;
      if (geom) setZoom(geom);
    }
    if (data.ok) {
      const parsed = parseView(searchParams, data.now);
      const rawGet = (n: string) => searchParams.get(n);
      if (needsCanonicalisation(parsed, view, rawGet)) {
        const qs = viewParams(view, data.now).toString();
        history.replaceState(null, "", withBasePath(qs ? `${EVENTS_PATH}?${qs}` : EVENTS_PATH));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fly in after mount
  useEffect(() => {
    if (openDay === null || !zoom || zoomOn) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setZoomOn(true)); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [openDay, zoom, zoomOn]);

  // Keep day centred on resize
  useEffect(() => {
    if (openDay === null) return;
    const onResize = () => { const g = gridRef.current && measureZoom(gridRef.current, openDay); if (g) setZoom(g); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [openDay]);

  // Close open filter on outside pointerdown (lets subsequent calendar clicks through normally)
  useEffect(() => {
    if (openFilter === null) return;
    const onPointerDown = (e: PointerEvent) => {
      const el = fdropRefs.current[openFilter];
      if (el && !el.contains(e.target as Node)) setOpenFilter(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [openFilter]);

  // Escape closes open filter first, then drawer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openFilter !== null) {
        const btn = filterBtnRefs.current[openFilter];
        setOpenFilter(null);
        btn?.focus();
      } else if (openDay !== null) {
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openDay, openFilter, close]);

  // Freeze scroll while drawer is open
  useEffect(() => {
    if (openDay === null) return;
    const { documentElement: html, body } = document;
    const prev = { html: html.style.overflow, body: body.style.overflow, pad: body.style.paddingRight };
    const gutter = window.innerWidth - html.clientWidth;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (gutter > 0) body.style.paddingRight = `${gutter}px`;
    const freeze = (e: Event) => {
      const inList = e.target instanceof Element && e.target.closest(`.${s.drawerBody}`);
      if (!inList) e.preventDefault();
    };
    window.addEventListener("wheel", freeze, { passive: false });
    window.addEventListener("touchmove", freeze, { passive: false });
    return () => {
      window.removeEventListener("wheel", freeze);
      window.removeEventListener("touchmove", freeze);
      html.style.overflow = prev.html;
      body.style.overflow = prev.body;
      body.style.paddingRight = prev.pad;
    };
  }, [openDay]);

  // Hide tooltip when zoom opens
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    if (openDay !== null) setTip(null);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [openDay]);

  // Keep drawer snapshot in sync: update when fresh server data arrives for the open day.
  // data.dayEventsFor names the day the server loaded for — no need to guess from dayEvents[0].
  useEffect(() => {
    if (!data.ok || data.dayEventsFor === null) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setDrawerSnap({ dayEvents: data.dayEvents, forDay: data.dayEventsFor });
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [data]);

  // Metrics computed from the filtered events in the current month
  const datatakesInScope = useMemo(
    () => monthEvents.reduce((n, e) => n + e.datatakeCount, 0),
    [monthEvents],
  );
  const lostDatatakes = useMemo(
    () => monthEvents.reduce((n, e) => n + e.lostDatatakeCount, 0),
    [monthEvents],
  );

  // All hooks above this line. Early-return for the degraded state.
  if (!data.ok) {
    return (
      <div className={s.page}>
        <div className={s.evErrorWrap}>
          <div className={s.evError} role="alert">
            <span aria-hidden="true" className={s.evErrorIcon}>⚠</span>
            <span>
              {data.unreachable ? "Backend unreachable — " : "Could not load events — "}
              {data.message}
            </span>
            <button type="button" className={s.evRetryBtn} onClick={() => router.refresh()}>
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const con = CONSTELLATIONS[view.month - 1];
  const monthName = MONTH_NAMES[view.month - 1];
  const monthLabel = `${monthName} ${view.year}`;

  /* ---- filter derived state ---- */

  // Satellites visible = those belonging to missions that are ON
  const visibleSats = MISSION_ORDER
    .filter((m) => !view.missionsOff.has(m))
    .flatMap((m) => MISSIONS[m]);
  const typeIds = selectedIds(CATEGORIES, view.typesOff);
  const missionIds = selectedIds(MISSION_ORDER, view.missionsOff);
  const satIds = selectedSatIds(visibleSats, view.satellitesOff);

  const satelliteDisabled = visibleSats.length < 2;

  const satellitesMonitored = new Set(monthEvents.map((e) => e.satellite)).size;

  /* ---- calendar cell rendering ---- */

  const renderCells = (zoomed: boolean) =>
    cells.map((c, i) => {
      const pos = skyCell(i);
      if (c.dim)
        return (
          <div key={`dim-${i}`} className={`${s.cell} ${s.cellDim}`} data-col={pos.col} data-row={pos.row} aria-hidden />
        );
      const events = byDay.get(c.day) ?? [];
      const groups = byDayByType.get(c.day) ?? [];
      const overflow = groups.length - MARKS_SHOWN;
      const shownGroups = overflow > 0 ? groups.slice(0, MARKS_SHOWN - 1) : groups;
      const hiddenCount = groups.length - shownGroups.length;
      const totalItems = shownGroups.length + (hiddenCount > 0 ? 1 : 0);

      const selected = zoomed && openDay === c.day;
      const blurred = zoomed && openDay !== c.day;
      const pickable = blurred && events.length > 0;

      return (
        <div
          key={c.day}
          data-day={c.day}
          className={`${s.cell} ${selected ? s.cellSel : ""} ${blurred ? s.cellBlur : ""} ${pickable ? s.cellPick : ""}`}
          data-col={pos.col}
          data-row={pos.row}
          onClick={
            pickable
              ? (evt) => { evt.stopPropagation(); selectDay(c.day); }
              : undefined
          }
        >
          <span className={s.cellNum}>{pad(c.day)}</span>
          {shownGroups.length > 0 && (
            <>
              {shownGroups.map((group, idx) => {
                const color = CATEGORY_COLOR[group.category];
                const leftPct = (idx - (totalItems - 1) / 2) * 27;
                const n = group.events.length;
                const ariaLabel = `${group.category}, ${n} event${n === 1 ? "" : "s"}: ${group.events.map((e) => e.title).join(", ")}`;
                return (
                  <button
                    key={group.category}
                    type="button"
                    className={s.starBtn}
                    style={{ left: `calc(50% + ${leftPct}%)`, top: "60%" }}
                    aria-label={ariaLabel}
                    onClick={(evt) => {
                      evt.stopPropagation();
                      if (zoomed && selected) {
                        close();
                      } else if (!zoomed) {
                        selectDayEvent(c.day, group.events[0]!.id);
                      }
                    }}
                    onMouseMove={(e) => setTip({ category: group.category, events: group.events, x: e.clientX, y: e.clientY })}
                    onMouseLeave={() => setTip(null)}
                    onFocus={(e) => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      setTip({ category: group.category, events: group.events, x: r.left + r.width / 2, y: r.top });
                    }}
                    onBlur={() => setTip(null)}
                  >
                    <StarDot color={color} category={group.category} withIcon={zoomed} />
                  </button>
                );
              })}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  className={`${s.starBtn} ${s.markMoreBtn}`}
                  style={{ left: `calc(50% + ${(shownGroups.length - (totalItems - 1) / 2) * 27}%)`, top: "60%" }}
                  onClick={(evt) => { evt.stopPropagation(); if (zoomed) close(); else selectDay(c.day); }}
                  aria-label={`+${hiddenCount} more type${hiddenCount > 1 ? "s" : ""}`}
                >
                  <em className={s.markMore}>+{hiddenCount}</em>
                </button>
              )}
            </>
          )}
        </div>
      );
    });

  /* ---- tooltip ---- */

  const tipFlip = tip !== null && tip.x > window.innerWidth - 230;
  const tipLeft = tip !== null ? tip.x + (tipFlip ? -18 : 18) : 0;
  const tipTop = tip !== null ? tip.y - 16 : 0;

  return (
    <div className={s.page} style={{ opacity: isPending ? 0.7 : 1, transition: "opacity 200ms" }}>
      <SpaceBackdrop page={1} paused={false} />
      <div className={s.inner}>

        {/* Metrics — 4 figures as in the prototype */}
        <div className={s.metrics} aria-label="Summary for the month">
          <Metric value={monthEvents.length} label="Events this month" />
          <Metric value={datatakesInScope} label="Datatakes in scope" />
          <Metric value={lostDatatakes} label="Lost datatakes" lost />
          <Metric value={satellitesMonitored} label="Satellites monitored" />
        </div>

        {/* Month navigation + filter accordions.
            When any filter is active (dirty), the month nav wraps to its own row above the filters. */}
        <div className={s.monthBar}>
          <div className={s.monthNav}>
            <button type="button" onClick={() => stepMonth(-1)} aria-label="Previous month">
              <ChevronLeft size={16} strokeWidth={1.4} aria-hidden />
            </button>
            <span className={s.monthLabel} aria-live="polite">{monthLabel}</span>
            <button type="button" onClick={() => stepMonth(1)} aria-label="Next month">
              <ChevronRight size={16} strokeWidth={1.4} aria-hidden />
            </button>
          </div>

          <div className={s.barFilters}>

            {/* Event type fdrop — multi-select toggle, no "All" item */}
            <div
              className={`${s.fdrop} ${openFilter === "type" ? s.fdropOpen : ""}`}
              ref={(el) => { fdropRefs.current["type"] = el; }}
            >
              <button
                type="button"
                ref={(el) => { filterBtnRefs.current["type"] = el; }}
                className={s.fdropHead}
                aria-expanded={openFilter === "type"}
                onClick={() => setOpenFilter((o) => (o === "type" ? null : "type"))}
              >
                <span className={s.fdropLabel}>Event type</span>
                {isAllSelected(view.typesOff) && <span className={s.fdropVal}>All</span>}
                <span className={s.fdropChev}><ChevronDown size={12} strokeWidth={1.4} aria-hidden /></span>
              </button>
              <div className={s.fdropBody}>
                <div className={s.fdropInner}>
                  {/* matches availability Explorer.tsx:886-901 */}
                  <button
                    type="button"
                    className={s.ftypeItem}
                    aria-pressed={isAllSelected(view.typesOff)}
                    onClick={() => {
                      if (!isAllSelected(view.typesOff)) {
                        navigate({ ...view, typesOff: selectAll(), event: null });
                      }
                    }}
                  >
                    All
                  </button>
                  {CATEGORIES.map((c) => {
                    const isOff = view.typesOff.has(c);
                    const color = isOff ? "#8A96A6" : CATEGORY_COLOR[c];
                    return (
                      <button
                        key={c}
                        type="button"
                        className={`${s.ftypeItem} ${isOff ? s.filterItemOff : ""}`}
                        style={{ color }}
                        aria-pressed={!isOff}
                        onClick={() => {
                          const next = nextOffList(CATEGORIES, view.typesOff, c);
                          if (next === view.typesOff) return;
                          navigate({ ...view, typesOff: next, event: null });
                        }}
                      >
                        <CategoryIcon category={c} color={color} size={14} />
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Mission fdrop — multi-select toggle */}
            <div
              className={`${s.fdrop} ${openFilter === "mission" ? s.fdropOpen : ""}`}
              ref={(el) => { fdropRefs.current["mission"] = el; }}
            >
              <button
                type="button"
                ref={(el) => { filterBtnRefs.current["mission"] = el; }}
                className={s.fdropHead}
                aria-expanded={openFilter === "mission"}
                onClick={() => setOpenFilter((o) => (o === "mission" ? null : "mission"))}
              >
                <span className={s.fdropLabel}>Mission</span>
                {isAllSelected(view.missionsOff) && <span className={s.fdropVal}>All</span>}
                <span className={s.fdropChev}><ChevronDown size={12} strokeWidth={1.4} aria-hidden /></span>
              </button>
              <div className={s.fdropBody}>
                <div className={s.fdropInner}>
                  {/* matches availability Explorer.tsx:886-901 */}
                  <button
                    type="button"
                    className={s.fmisItem}
                    aria-pressed={isAllSelected(view.missionsOff)}
                    onClick={() => {
                      if (!isAllSelected(view.missionsOff)) {
                        navigate({ ...view, missionsOff: selectAll(), event: null });
                      }
                    }}
                  >
                    All
                  </button>
                  {MISSION_ORDER.map((m) => {
                    const isOff = view.missionsOff.has(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        className={`${s.fmisItem} ${isOff ? s.filterItemOff : ""}`}
                        aria-pressed={!isOff}
                        onClick={() => {
                          const nextMissionsOff = nextOffList(MISSION_ORDER, view.missionsOff, m);
                          if (nextMissionsOff === view.missionsOff) return;
                          const nextVisibleSats = MISSION_ORDER
                            .filter((ms) => !nextMissionsOff.has(ms))
                            .flatMap((ms) => MISSIONS[ms]);
                          const nextSatellitesOff = keepSomeOn(nextVisibleSats, view.satellitesOff);
                          navigate({ ...view, missionsOff: nextMissionsOff, satellitesOff: nextSatellitesOff, event: null });
                        }}
                      >
                        {MISSION_DISPLAY[m]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Satellite fdrop — multi-select toggle, codes in wrapping row */}
            <div
              className={`${s.fdrop} ${openFilter === "satellite" ? s.fdropOpen : ""} ${satelliteDisabled ? s.fdropDisabled : ""}`}
              ref={(el) => { fdropRefs.current["satellite"] = el; }}
            >
              <button
                type="button"
                ref={(el) => { filterBtnRefs.current["satellite"] = el; }}
                className={s.fdropHead}
                aria-expanded={openFilter === "satellite"}
                disabled={satelliteDisabled}
                title={satelliteDisabled ? "No satellite choice available" : undefined}
                onClick={() => !satelliteDisabled && setOpenFilter((o) => (o === "satellite" ? null : "satellite"))}
              >
                <span className={s.fdropLabel}>Satellite</span>
                {satIds === null && <span className={s.fdropVal}>All</span>}
                <span className={s.fdropChev}><ChevronDown size={12} strokeWidth={1.4} aria-hidden /></span>
              </button>
              <div className={s.fdropBody}>
                <div className={s.fdropInner}>
                  {/* matches availability Explorer.tsx:886-901 */}
                  <button
                    type="button"
                    className={s.fsatItem}
                    aria-pressed={satIds === null}
                    onClick={() => {
                      if (satIds !== null) {
                        navigate({ ...view, satellitesOff: selectAll(), event: null });
                      }
                    }}
                  >
                    ALL
                  </button>
                  <div className={s.fsatRow}>
                    {visibleSats.map((sat) => {
                      const isOff = view.satellitesOff.has(sat);
                      return (
                        <button
                          key={sat}
                          type="button"
                          className={`${s.fsatItem} ${isOff ? s.filterItemOff : ""}`}
                          aria-pressed={!isOff}
                          onClick={() => {
                            const next = nextOffList(visibleSats, view.satellitesOff, sat);
                            if (next === view.satellitesOff) return;
                            navigate({ ...view, satellitesOff: next, event: null });
                          }}
                        >
                          {sat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Search + Reset — always wrap together */}
            <div className={s.searchReset}>
              <div className={`${s.inline} ${s.inlineSearch}`}>
                <Search size={13} aria-hidden />
                <input
                  id="ef-search"
                  className={s.inlineInput}
                  type="search"
                  placeholder="Search"
                  aria-label="Search events"
                  value={view.q}
                  onChange={(e) => navigate({ ...view, q: e.target.value, event: null }, "replace")}
                />
              </div>
              <a
                href={withBasePath(viewHref(resetView(view), data.now))}
                className={s.reset}
                onClick={(e) => {
                  if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate(resetView(view));
                    setOpenFilter(null);
                  }
                }}
              >
                Reset
              </a>
            </div>

          </div>
        </div>

        {/* Filter summary row: shown only when at least one dropdown is partial */}
        {/* matches availability Explorer.tsx:1035-1073 */}
        {(typeIds !== null || missionIds !== null || satIds !== null) && (
          <div className={s.fsummary} aria-live="polite">
            {typeIds !== null && (
              <span className={s.fsummaryItem}>
                <span className={s.fdropLabel}>Event type:</span>
                <span className={s.fsummaryChips}>
                  {typeIds.length === 0 ? (
                    <span className={s.fdropVal}>none</span>
                  ) : (
                    typeIds.map((c) => (
                      <span key={c} className={s.fsummaryChip}>
                        <i aria-hidden style={{ background: CATEGORY_COLOR[c] }} />
                        <span className={s.fdropVal}>{c}</span>
                      </span>
                    ))
                  )}
                </span>
              </span>
            )}
            {missionIds !== null && (
              <span className={s.fsummaryItem}>
                <span className={s.fdropLabel}>Mission:</span>
                <span className={s.fsummaryChips}>
                  {missionIds.length === 0 ? (
                    <span className={s.fdropVal}>none</span>
                  ) : (
                    missionIds.map((m) => (
                      <span key={m} className={s.fsummaryChip}>
                        <i aria-hidden style={{ background: EVENTS_MISSION_COLOR[m] }} />
                        <span className={s.fdropVal}>{MISSION_DISPLAY[m]}</span>
                      </span>
                    ))
                  )}
                </span>
              </span>
            )}
            {satIds !== null && (
              <span className={s.fsummaryItem}>
                <span className={s.fdropLabel}>Satellite:</span>
                <span className={s.fsummaryChips}>
                  {satIds.length === 0 ? (
                    <span className={s.fdropVal}>none</span>
                  ) : (
                    satIds.map((sat) => (
                      <span key={sat} className={s.fsummaryChip}>
                        <span className={s.fdropVal}>{sat}</span>
                      </span>
                    ))
                  )}
                </span>
              </span>
            )}
          </div>
        )}

        {/* Calendar */}
        <div className={s.calRow}>
          <aside className={s.zodiac} aria-hidden>
            <svg
              key={view.month}
              className={s.zodiacSvg}
              viewBox="0 -44 380 344"
              focusable="false"
            >
              {con.e.map(([a, b], i) => (
                <path
                  key={i}
                  className={s.conLine}
                  d={`M${(con.p[a][0] * 380).toFixed(1)} ${(con.p[a][1] * 300).toFixed(1)} L${(con.p[b][0] * 380).toFixed(1)} ${(con.p[b][1] * 300).toFixed(1)}`}
                  pathLength={1}
                  vectorEffect="non-scaling-stroke"
                  style={{ animationDelay: `${1400 + i * 110}ms` }}
                />
              ))}
              {con.p.map(([px, py], i) => (
                <g key={i} className={s.conStar} style={{ animationDelay: `${i * 120}ms` }}>
                  <circle cx={(px * 380).toFixed(1)} cy={(py * 300).toFixed(1)} r={9} fill="var(--con-halo)" opacity={0.16} />
                  <circle cx={(px * 380).toFixed(1)} cy={(py * 300).toFixed(1)} r={3.2} fill="var(--con-core)" />
                </g>
              ))}
              <text className={s.conLabel} x={190} y={-20} textAnchor="middle">
                {con.n.toUpperCase()}
              </text>
            </svg>
          </aside>

          <div className={s.calWrap}>
            <div className={s.dow} aria-hidden>{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
            <div className={s.grid} ref={gridRef}>{renderCells(false)}</div>
          </div>
        </div>
        <div style={{ height: "clamp(150px, 20vh, 300px)" }} aria-hidden />
      </div>

      {/* Zoom stage */}
      {zoom && (
        <div
          className={`${s.page} ${s.stage} ${zoomOn ? s.stageOn : ""}`}
          onClick={close}
        >
          <button type="button" className={s.stageBack} onClick={close}>
            <ChevronLeft size={15} aria-hidden /> Back to the month
          </button>
          <div
            className={`${s.grid} ${s.stageGrid}`}
            style={{
              left: zoom.left,
              top: zoom.top,
              width: zoom.width,
              transform: zoomOn
                ? `translate(${zoom.tx}px, ${zoom.ty}px) scale(${zoom.scale})`
                : "none",
              "--k": zoom.scale,
            } as CSSProperties}
            onClick={(e) => e.stopPropagation()}
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget && e.propertyName === "transform" && !zoomOn) setZoom(null);
            }}
          >
            {renderCells(true)}
          </div>
        </div>
      )}

      {/* Drawer */}
      <aside
        className={`${s.drawer} ${openDay !== null ? s.drawerOn : ""}`}
        aria-label="Event detail"
        aria-hidden={openDay === null}
        inert={openDay === null}
        onTransitionEnd={(e: React.TransitionEvent<HTMLElement>) => {
          if (e.target === e.currentTarget && e.propertyName === "opacity" && openDay === null) {
            setDrawerSnap(null);
          }
        }}
      >
        {(() => {
          const content = drawerContent(drawerSnap, view.day, view.event, visibleDayIds);
          if (content.kind === "events") {
            return (
              <DayManifest
                key={drawerSnap!.forDay}
                dayEvents={content.events}
                selectedId={content.selectedId}
                onSelect={selectEventId}
                shouldFocusRef={shouldFocusDrawerRef}
                drawerTriggerRef={drawerTriggerRef}
              />
            );
          }
          if (content.kind === "empty") {
            return (
              <div className={s.drawerBody}>
                <header className={s.ziHead}>
                  <span className={s.detailEyebrow}>Selected day</span>
                  <h2 className={s.ziDate}>{dayHeading(view.day!)}</h2>
                </header>
                <p className={s.emptyDetail}>
                  {content.allHidden
                    ? "No events on this day for the current filters"
                    : "No events on this day"}
                </p>
              </div>
            );
          }
          if (openDay !== null) {
            return (
              <div className={s.drawerBody}>
                <header className={s.ziHead}>
                  <span className={s.detailEyebrow}>Loading…</span>
                </header>
              </div>
            );
          }
          return null;
        })()}
      </aside>

      {/* Hover tooltip — portalled to body so it appears above the zoom stage */}
      {tip && typeof document !== "undefined" && createPortal(
        <div
          className={s.tipEl}
          style={{
            left: tipLeft,
            top: tipTop,
            transform: tipFlip ? "translateX(calc(-100% - 28px))" : undefined,
            zIndex: 10000, // --z-events-tip; kept literal (reading CSS vars from JS needs getComputedStyle)
          }}
          aria-hidden
        >
          <CategoryIcon category={tip.category} color={CATEGORY_COLOR[tip.category]} size={14} />
          <span className={s.tipTxt}>
            <span className={s.tipType} style={{ color: CATEGORY_COLOR[tip.category] }}>
              {tip.category}{" · "}{tip.events.length === 1 ? tip.events[0]!.satellite : `${tip.events.length} events`}
            </span>
            {tip.events.slice(0, 3).map((e, i) => (
              <span key={i} className={s.tipName}>{e.title} · {e.satellite}</span>
            ))}
            {tip.events.length > 3 && (
              <span className={s.tipName} style={{ color: "var(--mf-faint)" }}>+{tip.events.length - 3} more</span>
            )}
          </span>
        </div>,
        document.body,
      )}
    </div>
  );
}

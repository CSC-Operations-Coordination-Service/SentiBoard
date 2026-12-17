"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { TabularMarker, TabularPayload } from "./types";
import { getChatData, type ChatDataResult } from "./actions";
import {
  buildRowLinkArgs,
  computeInitialSort,
  formatValue,
  labelFor,
  ROW_LINK_ID_COLUMNS,
  safeFilename,
  selectColumns,
  sortRows,
  toCsv,
  type RowLinkIdColumn,
} from "./table-model";
import { widgetDataToTabularPayload, type TabularConfig, type WidgetField } from "./widget-data";
import { buildPageLink } from "./page-link";
import s from "./data-table.module.css";

// ---- State types ----------------------------------------------------------------

type SortState = { col: string; order: "asc" | "desc" };

export type TableState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "unavailable" }
  | { status: "invalid" }
  | { status: "done"; payload: TabularPayload; sort: SortState | null };

// ---- In-flight / result cache ---------------------------------------------------
// Caches ok and not_found; removes unavailable entries so retry re-fetches.

const promiseCache = new Map<string, Promise<ChatDataResult>>();

export function fetchOnce(dataId: string, requestId: string, view: string): Promise<ChatDataResult> {
  const key = `${requestId}:${dataId}:${view}`;
  const cached = promiseCache.get(key);
  if (cached) return cached;
  const p = getChatData(dataId, requestId, view).then((result) => {
    if (!result.ok && result.reason === "unavailable") promiseCache.delete(key);
    return result;
  });
  promiseCache.set(key, p);
  return p;
}

export function clearDataCache(): void {
  promiseCache.clear();
}

// ---- DataTableView (pure: no hooks, testable with renderToStaticMarkup) ---------

export interface DataTableViewProps {
  state: TableState;
  marker: TabularMarker;
  showAllCols?: boolean;
  onRetry?: () => void;
  onSort?: (col: string) => void;
  onToggleCols?: () => void;
}

export function DataTableView({
  state,
  marker,
  showAllCols = false,
  onRetry,
  onSort,
  onToggleCols,
}: DataTableViewProps) {
  if (state.status === "loading") {
    return <p className={s.msg}>Loading table…</p>;
  }
  if (state.status === "not_found") {
    return <p className={s.msg}>This data is no longer available, please ask again.</p>;
  }
  if (state.status === "unavailable") {
    return (
      <div className={s.msg}>
        <span>Could not load the data.</span>
        {onRetry && (
          <button type="button" className={s.retryBtn} onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    );
  }
  if (state.status === "invalid") {
    return <p className={s.msg}>The data could not be displayed.</p>;
  }

  const { payload, sort } = state;
  const title = (marker.title ?? payload.title) || "Table";
  const fields: readonly WidgetField[] = payload.fields ?? [];
  const fieldMap = new Map(fields.map((f) => [f.name, f]));

  // Column split
  const { visible: visibleCols, hidden: hiddenCols } = selectColumns(
    fields,
    payload.kind,
    payload.columns,
  );
  const activeCols = showAllCols ? [...visibleCols, ...hiddenCols] : visibleCols;

  // Row-link ID column detection (first found in fields wins)
  const idColumn = (ROW_LINK_ID_COLUMNS.find((col) =>
    fields.some((f) => f.name === col),
  ) ?? null) as RowLinkIdColumn | null;

  // Row count
  const receivedCount = payload.rows.length;
  const serverCount = payload.serverRowCount;
  const countLabel =
    serverCount != null && serverCount > receivedCount
      ? `${receivedCount} of ${serverCount} rows`
      : `${receivedCount} rows`;

  if (receivedCount === 0) {
    return (
      <div className={s.wrap}>
        <div className={s.head}>
          <span className={s.title}>{title}</span>
        </div>
        <p className={s.msg}>No rows.</p>
      </div>
    );
  }

  const sortedRows = sort ? sortRows(payload.rows, sort.col, sort.order) : [...payload.rows];

  function handleDownload() {
    // CSV uses all columns (visible + hidden) with raw values.
    const allCols = [...visibleCols, ...hiddenCols];
    const csv = toCsv(sortedRows, allCols, fieldMap);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeFilename(title) || "data"}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <span className={s.title}>{title}</span>
        <span className={s.count}>{countLabel}</span>
        {hiddenCols.length > 0 && (
          <button type="button" className={s.colToggle} onClick={onToggleCols}>
            {showAllCols
              ? `Columns (−${hiddenCols.length})`
              : `Columns (+${hiddenCols.length})`}
          </button>
        )}
        <button type="button" className={s.download} onClick={handleDownload}>
          ⤓ CSV
        </button>
      </div>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              {idColumn && <th className={s.th} aria-label="Link" />}
              {activeCols.map((col) => {
                const isSorted = sort?.col === col;
                const ariaSort = isSorted
                  ? sort!.order === "asc"
                    ? ("ascending" as const)
                    : ("descending" as const)
                  : undefined;
                return (
                  <th key={col} aria-sort={ariaSort} className={s.th}>
                    <button
                      type="button"
                      className={s.sortBtn}
                      onClick={() => onSort?.(col)}
                    >
                      {labelFor(col)}
                      {isSorted && (
                        <span aria-hidden="true">{sort!.order === "asc" ? " ↑" : " ↓"}</span>
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row, i) => {
              const linkAttrs = idColumn ? buildRowLinkArgs(idColumn, row) : null;
              const href = linkAttrs ? buildPageLink(linkAttrs) : null;
              const linkText =
                idColumn === "datatake_ref"
                  ? "See datatake"
                  : idColumn === "event_id"
                  ? "See event"
                  : "See release";
              return (
                <tr key={i} className={s.tr}>
                  {idColumn && (
                    <td className={s.td}>
                      {href ? (
                        <Link href={href} className={s.rowLink}>
                          {linkText}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  )}
                  {activeCols.map((col) => (
                    <td key={col} className={s.td}>
                      {formatValue(fieldMap.get(col)?.unit, row[col])}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---- DataTable (fetch + state) --------------------------------------------------

interface DataTableProps {
  marker: TabularMarker;
  requestId: string | undefined;
}

export default function DataTable({ marker, requestId }: DataTableProps) {
  const [state, setState] = useState<TableState>({ status: "loading" });
  const [showAllCols, setShowAllCols] = useState(false);

  const startFetch = useCallback(() => {
    if (!requestId) {
      setState({ status: "unavailable" });
      return;
    }
    setState({ status: "loading" });
    fetchOnce(marker.data_id, requestId, "tabular").then((result) => {
      if (result.ok) {
        if (result.kind !== "widget-data") {
          setState({ status: "invalid" });
          return;
        }
        const payload = widgetDataToTabularPayload(result.data);
        const cfg = result.data.config as TabularConfig;
        const sort = computeInitialSort(
          payload.columns,
          cfg.sort_column ?? undefined,
          cfg.sort_order ?? undefined,
        );
        setState({ status: "done", payload, sort });
      } else {
        const status =
          result.reason === "disabled" ? "unavailable" : result.reason;
        setState({ status });
      }
    });
  }, [marker.data_id, requestId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    startFetch();
  }, [startFetch]);

  const handleSort = useCallback((col: string) => {
    setState((prev) => {
      if (prev.status !== "done") return prev;
      const newOrder =
        prev.sort?.col === col
          ? prev.sort.order === "asc"
            ? ("desc" as const)
            : ("asc" as const)
          : ("asc" as const);
      return { ...prev, sort: { col, order: newOrder } };
    });
  }, []);

  const handleToggleCols = useCallback(() => {
    setShowAllCols((v) => !v);
  }, []);

  return (
    <DataTableView
      state={state}
      marker={marker}
      showAllCols={showAllCols}
      onRetry={startFetch}
      onSort={handleSort}
      onToggleCols={handleToggleCols}
    />
  );
}

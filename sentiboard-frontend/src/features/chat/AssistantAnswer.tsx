"use client";

import dynamic from "next/dynamic";
import type { Segment } from "./types";
import KpiCard from "./KpiCard";
import MarkerPlaceholder from "./MarkerPlaceholder";
import DataTable from "./DataTable";
import TemporalChart from "./TemporalChart";
import CountChart from "./CountChart";
// Lazy-loaded so that react-markdown, remark/rehype and KaTeX land in a
// separate chunk from the initial widget bundle.
const MarkdownContent = dynamic(() => import("./MarkdownContent"), {
  loading: () => null,
  ssr: false,
});

interface Props {
  segments: Segment[];
  requestId?: string;
  /** ref → href (bare path, no base path) or null for unknown pages */
  links?: Record<string, string | null>;
}

export default function AssistantAnswer({ segments, requestId, links }: Props) {
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.kind === "markdown") {
          return <MarkdownContent key={i} text={seg.text} links={links} />;
        }
        if (seg.kind === "invalid-marker") {
          return <MarkerPlaceholder key={i} invalid={seg} />;
        }
        if (seg.marker.kind === "kpi-direct") {
          return <KpiCard key={i} marker={seg.marker} />;
        }
        if (seg.marker.kind === "tabular") {
          return <DataTable key={i} marker={seg.marker} requestId={requestId} />;
        }
        if (seg.marker.kind === "temporal-plot") {
          return <TemporalChart key={i} marker={seg.marker} requestId={requestId} />;
        }
        if (seg.marker.kind === "count-histogram") {
          return <CountChart key={i} marker={seg.marker} requestId={requestId} />;
        }
        return <MarkerPlaceholder key={i} marker={seg.marker} />;
      })}
    </>
  );
}

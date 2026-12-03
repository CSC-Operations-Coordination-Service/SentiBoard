/** Width of the pinned label column in .tlChart grid-template-columns: processors.module.css:643 */
export const LABEL_COL_PX = 100;

/**
 * Minimum pixel slice (from one year label's left edge to the next) below which the first label
 * is hidden. 30 px = measured .yl border-box width for a 4-char year string at 10px/0.08em
 * (includes the 4px padding-left, processors.module.css:705); +4 px gap.
 */
export const YL_MIN_SLICE_PX = 34;

/**
 * Drops the first year label when the pixel gap to the second label (at the minimum chart width)
 * is narrower than the label's own rendered width. Called from buildAxis in ReleaseTimeline.tsx.
 * Pure; no DOM. Never modifies any label beyond index 0.
 */
export function filterYearMarks(
  years: { pct: number; label: string }[],
  minWidth: number,
): { pct: number; label: string }[] {
  if (years.length < 2) return years;
  const slicePx = ((years[1].pct - years[0].pct) / 100) * (minWidth - LABEL_COL_PX);
  return slicePx < YL_MIN_SLICE_PX ? years.slice(1) : years;
}

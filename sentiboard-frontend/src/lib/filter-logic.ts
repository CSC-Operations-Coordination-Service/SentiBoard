/** Pure filter-selection helpers for the Data Availability dropdowns. No DOM, no React. */

/** Toggle one option in an "off-set": adds it if present, removes it if absent. */
export function toggleOption<T extends string>(
  off: ReadonlySet<T>,
  item: T,
): ReadonlySet<T> {
  const next = new Set(off);
  if (next.has(item)) {
    next.delete(item);
  } else {
    next.add(item);
  }
  return next;
}

/** Select everything — returns an empty off-set. */
export function selectAll<T extends string>(): ReadonlySet<T> {
  return new Set<T>();
}

/** True when every option is on (the off-set is empty). */
export function isAllSelected<T extends string>(off: ReadonlySet<T>): boolean {
  return off.size === 0;
}

/**
 * Returns the ON option ids in `order`.
 * Returns null when every option is on (nothing to show).
 * Returns [] when every option is off.
 */
export function selectedIds<T extends string>(
  order: readonly T[],
  off: ReadonlySet<T>,
): T[] | null {
  if (off.size === 0) return null;
  return order.filter((id) => !off.has(id));
}

/**
 * Computes the next off-set when a user clicks one option in a multi-select filter.
 *
 * "All selected" means none of `allOptions` is in `currentOff` — the off-set may still
 * hold values outside `allOptions` (e.g. satellites of a hidden mission or stale URL
 * values); those are preserved and not counted when deciding whether all are on.
 *
 * - All selected + click X → off-set = out-of-scope entries (unchanged) +
 *   every option in `allOptions` except `clicked` (in `allOptions` order).
 * - `clicked` is the only ON option → return `currentOff` unchanged (at-least-one rule).
 * - Otherwise → toggleOption(currentOff, clicked).
 */
export function nextOffList<T extends string>(
  allOptions: readonly T[],
  currentOff: ReadonlySet<T>,
  clicked: T,
): ReadonlySet<T> {
  const allSelected = allOptions.every((o) => !currentOff.has(o));
  if (allSelected) {
    if (allOptions.every((o) => o === clicked)) return currentOff;
    const next = new Set<T>();
    // Preserve any off-set entries that are not in allOptions (unchanged, same order).
    for (const v of currentOff) {
      if (!allOptions.includes(v)) next.add(v);
    }
    // Add every option except the clicked one (allOptions order).
    for (const o of allOptions) {
      if (o !== clicked) next.add(o);
    }
    return next;
  }
  const onlyClickedIsOn =
    !currentOff.has(clicked) &&
    allOptions.every((o) => o === clicked || currentOff.has(o));
  if (onlyClickedIsOn) return currentOff;
  return toggleOption(currentOff, clicked);
}

/**
 * Ensures at least one option in `allOptions` remains ON in the off-set.
 *
 * If every option in `allOptions` is in `off` (all off), returns a new set with those
 * entries removed (out-of-scope entries preserved, same order). Otherwise returns `off`
 * unchanged (same object).
 */
export function keepSomeOn<T extends string>(
  allOptions: readonly T[],
  off: ReadonlySet<T>,
): ReadonlySet<T> {
  if (allOptions.length === 0) return off;
  if (!allOptions.every((o) => off.has(o))) return off;
  const next = new Set<T>();
  for (const v of off) {
    if (!allOptions.includes(v)) next.add(v);
  }
  return next;
}

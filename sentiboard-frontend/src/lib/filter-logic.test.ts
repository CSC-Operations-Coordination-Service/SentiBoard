import { describe, expect, it } from "vitest";
import {
  toggleOption,
  selectAll,
  isAllSelected,
  selectedIds,
  nextOffList,
  keepSomeOn,
} from "@/lib/filter-logic";

const ORDER = ["a", "b", "c"] as const;
type Opt = (typeof ORDER)[number];

describe("toggleOption", () => {
  it("adds an item that is on (turns it off)", () => {
    const result = toggleOption(new Set<Opt>(), "a");
    expect(result).toEqual(new Set(["a"]));
  });

  it("removes an item that is already off (turns it back on)", () => {
    const result = toggleOption(new Set<Opt>(["a", "b"]), "a");
    expect(result).toEqual(new Set(["b"]));
  });
});

describe("selectAll", () => {
  it("returns an empty set regardless of input (call with no arg)", () => {
    const result = selectAll<Opt>();
    expect(result.size).toBe(0);
  });
});

describe("isAllSelected", () => {
  it("returns true when the off-set is empty", () => {
    expect(isAllSelected(new Set<Opt>())).toBe(true);
  });

  it("returns false when at least one item is off", () => {
    expect(isAllSelected(new Set<Opt>(["a"]))).toBe(false);
  });
});

describe("selectedIds", () => {
  it("returns null when nothing is off (all on)", () => {
    expect(selectedIds(ORDER, new Set<Opt>())).toBeNull();
  });

  it("returns the ON ids in order when one option is off", () => {
    expect(selectedIds(ORDER, new Set<Opt>(["a"]))).toEqual(["b", "c"]);
  });

  it("follows `order`, not Set insertion order", () => {
    const off = new Set<Opt>(["c", "a"]);
    expect(selectedIds(ORDER, off)).toEqual(["b"]);
  });

  it("returns [] when every option is off", () => {
    expect(selectedIds(ORDER, new Set<Opt>(["a", "b", "c"]))).toEqual([]);
  });
});

describe("nextOffList", () => {
  // (a) all selected + click X → off = all options except X, in allOptions order
  it("(a) all selected + click X → off contains all options except X in order", () => {
    const result = nextOffList(ORDER, new Set<Opt>(), "b");
    expect([...result]).toEqual(["a", "c"]);
  });

  // (b) one selected + click another → two selected (off-set shrinks by one)
  it("(b) one selected + click another → two selected", () => {
    // start: only "b" on → off = {a, c}; click "a" to add it → off = {c}
    const result = nextOffList(ORDER, new Set<Opt>(["a", "c"]), "a");
    expect(result).toEqual(new Set(["c"]));
  });

  // (c) two selected + click one of them → one selected (off-set grows by one)
  it("(c) two selected + click one → one selected", () => {
    // start: "a" and "b" on → off = {c}; click "b" to remove it → off = {b, c}
    const result = nextOffList(ORDER, new Set<Opt>(["c"]), "b");
    expect(result).toEqual(new Set(["c", "b"]));
  });

  // (d) one selected + click it → at-least-one rule fires, same object returned
  it("(d) one selected + click it → result is the same object as currentOff", () => {
    // start: only "a" on → off = {b, c}; click "a" → guard fires, currentOff unchanged
    const currentOff = new Set<Opt>(["b", "c"]);
    const result = nextOffList(ORDER, currentOff, "a");
    expect(result).toBe(currentOff);
  });

  it("two selected + click one → one selected (still allowed)", () => {
    // start: "a" and "c" on → off = {b}; click "c" → off = {b, c}
    const result = nextOffList(ORDER, new Set<Opt>(["b"]), "c");
    expect(result).toEqual(new Set(["b", "c"]));
  });

  it("stale off value + one option on + click it → same object", () => {
    // "z" not in ORDER; only "a" on → off = {b, c, z}; click "a" → guard fires
    const currentOff = new Set(["b", "c", "z"] as unknown as Opt[]);
    const result = nextOffList(ORDER, currentOff, "a");
    expect(result).toBe(currentOff);
  });

  it("all options off + click X → X is on (off = all except X)", () => {
    // start: all off → off = {a, b, c}; click "b" → NOT allSelected (some are in off)
    // so falls through to toggleOption: "b" is in off → removes it → off = {a, c}
    const result = nextOffList(ORDER, new Set<Opt>(["a", "b", "c"]), "b");
    expect(result).toEqual(new Set(["a", "c"]));
  });

  // (e) one-option list, all selected, click it → off stays empty (all shown)
  it("(e) single-option list, all selected, click it → off is empty", () => {
    const result = nextOffList(["x"] as const, new Set<string>(), "x");
    expect(result.size).toBe(0);
  });

  // (f) from (a), add others one by one → off ends empty (same as selectAll())
  it("(f) adding options back one by one → off ends empty", () => {
    // Start: only "b" on → off = {a, c} (from case a)
    let off: ReadonlySet<Opt> = new Set<Opt>(["a", "c"]);
    // Click "a" to add it → off = {c}
    off = nextOffList(ORDER, off, "a");
    expect([...off]).toEqual(["c"]);
    // Click "c" to add it → off = {}
    off = nextOffList(ORDER, off, "c");
    expect(off.size).toBe(0);
    expect(off).toEqual(selectAll<Opt>());
  });

  // (g) off contains a value NOT in allOptions, all allOptions on, click X →
  //     treated as all selected: only X on, extra value preserved in result
  it("(g) stale off-set value preserved when all current options are on", () => {
    // "z" is not in ORDER; all ORDER options are on; click "b"
    const result = nextOffList(ORDER, new Set(["z"] as unknown as Opt[]), "b");
    expect([...result]).toEqual(["z", "a", "c"]);
  });

  // (h) no duplicates in any result
  it("(h) result has no duplicates", () => {
    const r1 = nextOffList(ORDER, new Set<Opt>(), "a");
    expect(r1.size).toBe(new Set([...r1]).size);

    const r2 = nextOffList(ORDER, new Set<Opt>(["b"]), "b");
    expect(r2.size).toBe(new Set([...r2]).size);
  });
});

describe("keepSomeOn", () => {
  it("all options off → removes those entries, keeps out-of-scope entries", () => {
    // allOptions = ORDER = ["a","b","c"], all in off; "z" is out-of-scope
    const off = new Set(["a", "b", "c", "z"] as unknown as Opt[]);
    const result = keepSomeOn(ORDER, off);
    expect([...result]).toEqual(["z"]);
  });

  it("some options on → returns same object unchanged", () => {
    // "b" is on (not in off)
    const off = new Set<Opt>(["a", "c"]);
    const result = keepSomeOn(ORDER, off);
    expect(result).toBe(off);
  });

  it("empty allOptions → returns same object unchanged", () => {
    const off = new Set<Opt>(["a", "b"]);
    const result = keepSomeOn([] as unknown as readonly Opt[], off);
    expect(result).toBe(off);
  });
});

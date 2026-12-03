import { describe, expect, it } from "vitest";
import { drawerContent } from "./drawer-state";
import type { DaySnap } from "./drawer-state";
import type { EventDetail } from "./model";

function makeEvent(id: string, startDate = "2023-04-10"): EventDetail {
  return {
    id,
    title: id,
    category: "Acquisition",
    satellite: "S1A",
    mission: "s1",
    startDate,
    endDate: startDate,
    startDay: 10,
    startTime: "08:00",
    months: [{ year: 2023, month: 4 }],
    datatakeCount: 0,
    lostDatatakeCount: 0,
    key: id,
    textSegments: [],
    datatakes: [],
    newsLink: null,
    newsTitle: null,
    impactedItem: null,
  };
}

const DAY = "2023-04-10";
const EVT1 = makeEvent("EVT-001");
const EVT2 = makeEvent("EVT-002");

describe("drawerContent", () => {
  it("returns loading when snap is null", () => {
    expect(drawerContent(null, DAY, null, new Set(["EVT-001"]))).toEqual({ kind: "loading" });
  });

  it("returns loading when snap.forDay differs from viewDay", () => {
    const snap: DaySnap = { dayEvents: [EVT1], forDay: "2023-04-09" };
    expect(drawerContent(snap, DAY, null, new Set(["EVT-001"]))).toEqual({ kind: "loading" });
  });

  it("returns events with selectedId from viewEvent when visible", () => {
    const snap: DaySnap = { dayEvents: [EVT1, EVT2], forDay: DAY };
    const result = drawerContent(snap, DAY, "EVT-001", new Set(["EVT-001", "EVT-002"]));
    expect(result).toEqual({ kind: "events", events: [EVT1, EVT2], selectedId: "EVT-001" });
  });

  it("returns events with selectedId null when viewEvent is filtered out", () => {
    const snap: DaySnap = { dayEvents: [EVT1, EVT2], forDay: DAY };
    // EVT-002 passes the filter but viewEvent=EVT-001 is filtered out
    const result = drawerContent(snap, DAY, "EVT-001", new Set(["EVT-002"]));
    expect(result).toEqual({ kind: "events", events: [EVT2], selectedId: null });
  });

  it("returns events with selectedId null when viewEvent is null (day-only URL)", () => {
    const snap: DaySnap = { dayEvents: [EVT1, EVT2], forDay: DAY };
    const result = drawerContent(snap, DAY, null, new Set(["EVT-001", "EVT-002"]));
    expect(result).toEqual({ kind: "events", events: [EVT1, EVT2], selectedId: null });
  });

  it("returns empty with allHidden=true when all events are filtered out", () => {
    const snap: DaySnap = { dayEvents: [EVT1, EVT2], forDay: DAY };
    const result = drawerContent(snap, DAY, "EVT-001", new Set());
    expect(result).toEqual({ kind: "empty", allHidden: true });
  });

  it("returns empty with allHidden=false when server returned no events for the day", () => {
    const snap: DaySnap = { dayEvents: [], forDay: DAY };
    const result = drawerContent(snap, DAY, null, new Set());
    expect(result).toEqual({ kind: "empty", allHidden: false });
  });

  it("returns loading when viewDay is null regardless of snap", () => {
    const snap: DaySnap = { dayEvents: [EVT1], forDay: DAY };
    expect(drawerContent(snap, null, null, new Set(["EVT-001"]))).toEqual({ kind: "loading" });
  });
});

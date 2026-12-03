import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiDatatake } from "./adapter";

// Outside Next, cacheLife/cacheTag would throw and "use cache" is an inert string: the function
// under test runs uncached, which is what these tests want.
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

const { getDatatakes, rangeBlocks } = await import("./data");

/** A hostname that cannot resolve: should a test ever reach the network, it fails. */
const BACKEND = "http://backend.invalid.test";

const record = (id: string, start: string): ApiDatatake => ({
  id,
  satellite_unit: "S2B",
  observation_time_start: start,
  observation_time_stop: new Date(Date.parse(start) + 5 * 60_000).toISOString(),
  instrument_mode: "NOBS",
  products: [],
  completeness: { L1: 100 },
  completeness_status: {
    acquisition: { status: "ACQUIRED", percentage: 100 },
    publication: { status: "PUBLISHED", percentage: 100 },
  },
  cams_tickets: [],
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("BACKEND_URL", BACKEND);
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

const FROM = "2026-08-17T00:00:00.000Z";
const TO = "2026-11-19T00:00:00.000Z";

describe("rangeBlocks", () => {
  it("cuts a range into contiguous 7-day blocks, the last one cut at the end", () => {
    const blocks = rangeBlocks(FROM, TO);
    expect(blocks).toHaveLength(14); // 94 days: 13 × 7 + 3
    expect(blocks[0]).toEqual({ from: FROM, to: "2026-08-24T00:00:00.000Z" });
    expect(blocks.at(-1)).toEqual({ from: "2026-11-16T00:00:00.000Z", to: TO });
    for (let i = 1; i < blocks.length; i++) expect(blocks[i].from).toBe(blocks[i - 1].to);
  });

  it("gives none for an empty range", () => {
    expect(rangeBlocks(TO, TO)).toEqual([]);
  });
});

describe("getDatatakes", () => {
  /** The backend: the records whose observation starts in the asked window. */
  const serve = (records: ApiDatatake[]) =>
    fetchMock.mockImplementation(async (url: string) => {
      const q = new URL(url).searchParams;
      const from = Date.parse(q.get("date_from")!);
      const to = Date.parse(q.get("date_to")!);
      return json(records.filter((r) => {
        const t = Date.parse(r.observation_time_start!);
        return t >= from && t < to;
      }));
    });

  it("reads every block of the range and returns the datatakes, oldest first", async () => {
    serve([record("c", "2026-11-17T10:00:00Z"), record("b", "2026-11-01T10:00:00Z"), record("a", "2026-08-20T10:00:00Z")]);

    const result = await getDatatakes(FROM, TO);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.datatakes.map((d) => d.id)).toEqual(["a", "b", "c"]);
    expect(result.datatakes[0]).toMatchObject({ missionId: "S2", status: "Acquired", completeness: 100 });
    const asked = fetchMock.mock.calls.map(([u]) => new URL(u as string));
    expect(asked.every((u) => u.pathname === "/datatake/")).toBe(true);
    expect(asked.map((u) => u.searchParams.get("date_from")).sort()).toEqual(rangeBlocks(FROM, TO).map((b) => b.from));
  });

  it("reads at most three blocks at a time", async () => {
    let inFlight = 0;
    let peak = 0;
    fetchMock.mockImplementation(async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return json([]);
    });
    expect((await getDatatakes(FROM, TO)).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(14);
    expect(peak).toBe(3);
  });

  it("returns no datatakes for an empty range without calling the backend", async () => {
    expect(await getDatatakes(TO, TO)).toEqual({ ok: true, datatakes: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("degrades when the backend cannot be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await getDatatakes(FROM, TO)).toMatchObject({ ok: false, kind: "unreachable" });
  });

  it("degrades on an HTTP error", async () => {
    fetchMock.mockResolvedValue(json({ detail: "the window may span at most 31 days" }, 422));
    expect(await getDatatakes(FROM, TO)).toMatchObject({ ok: false, kind: "http" });
  });
});

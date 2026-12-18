import type { AcqDatatake } from "./types";
import { missingSeconds } from "./model";
import s from "./acq-globe.module.css";

const PILL_COLOR: Record<string, string> = {
  Published: "#00e676",
  Partial: "#f5b544",
  Processing: "#9d4edd",
  Failed: "#ff3366",
};

function fmtSeconds(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = Math.round(sec % 60);
  if (h > 0) return `${h}h ${m}m ${ss}s`;
  if (m > 0) return `${m}m ${ss}s`;
  return `${ss}s`;
}

// YYYY-MM-DDTHH:MM:SS without timezone suffix (mock-up AcquisitionsGlobeEarth.tsx line 481)
function noZone(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19);
}

// Add seconds to a noZone ISO string and return another noZone string (mock-up line 181)
function isoPlus(start: string, addSec: number): string {
  return new Date(Date.parse(start + "Z") + Math.round(addSec) * 1000).toISOString().slice(0, 19);
}

/** "YYYY-MM-DDTHH:MM:SS → HH:MM:SS" when both timestamps share the same UTC date;
 *  "YYYY-MM-DDTHH:MM:SS → YYYY-MM-DDTHH:MM:SS" when they span midnight. */
export function downlinkTimeRange(startMs: number, stopMs: number): string {
  const startFull = new Date(startMs).toISOString().slice(0, 19);
  const stopFull = new Date(stopMs).toISOString().slice(0, 19);
  if (startFull.slice(0, 10) === stopFull.slice(0, 10)) {
    return `${startFull} → ${stopFull.slice(11)}`;
  }
  return `${startFull} → ${stopFull}`;
}

const STATION_CODE: Record<string, string> = {
  Svalbard: "SGS",
  Matera: "MTI",
  Maspalomas: "MPS",
  Inuvik: "INS", // CADIP ground_station code
  Neustrelitz: "NSG",
};

export default function DatatakePanel({
  dt,
  onClose,
}: {
  dt: AcqDatatake;
  onClose: () => void;
}) {
  const color = PILL_COLOR[dt.status] ?? "#737373";
  const missingSec = missingSeconds(dt.levels, dt.sensingS);
  const productCount = dt.levels.reduce(
    (n, lv) => n + lv.products.filter((p) => p.pct !== null).length,
    0,
  );

  // F5 row data (mock-up AcquisitionsGlobeEarth.tsx lines 213–265)
  const start = noZone(dt.startIso);
  const isS1 = dt.unit.startsWith("S1");
  const modeParts = (dt.mode ?? "").split("·").map((p) => p.trim()).filter(Boolean);
  const mode = (isS1 ? modeParts[0] : (modeParts[1] ?? modeParts[0])) ?? "NA";
  const pol = isS1 ? (modeParts[1] ?? "NA") : "NA";
  const orbit = dt.absOrbit ? String(Number(dt.absOrbit)) : "NA";
  const relOrbit = dt.relOrbit ? String(Number(dt.relOrbit)) : "NA";
  const failed = dt.status === "Failed";
  const acqStatus = dt.planned
    ? "Planned (0.00%)"
    : `${failed ? "Failed" : "Acquired"} (${(failed ? 0 : 100).toFixed(2)}%)`;
  const pubStatus = dt.planned
    ? "Planned (0.00%)"
    : `${failed ? "Not published" : dt.status} (${dt.comp.toFixed(2)}%)`;
  const stationLabel =
    dt.matchedPasses.length > 0
      ? dt.matchedPasses
          .map((p) => {
            const code = STATION_CODE[p.station] ?? "";
            return p.station + (code ? ` (${code})` : "");
          })
          .join(", ")
      : "NA";
  const downlinkTime =
    dt.matchedPasses.length > 0
      ? downlinkTimeRange(
          dt.matchedPasses[0].start,
          Math.max(...dt.matchedPasses.map((p) => p.stop)),
        )
      : "NA";

  const rows: [string, string][] = [
    ["Satellite ID", dt.unit || "NA"],
    ["Datatake ID", dt.id],
    ["Mode", mode],
    ["Polarisation", pol],
    ["Observation time start", start],
    ["Observation time stop", isoPlus(start, dt.sensingS)],
    ["Observation duration", `${Math.round(dt.sensingS)} s`],
    ["Orbit absolute", orbit],
    ["Orbit relative", relOrbit],
    ["Acquisition status", acqStatus],
    ["Publication status", pubStatus],
    ["Downlink station", stationLabel],
    ["Downlink time", downlinkTime],
  ];

  return (
    <div className={s.dtkBlock}>
      <div className={s.dtkHead}>
        <span className={s.eyebrow}>Datatake</span>
        <div className={s.acqHeadR}>
          <span className={s.pill} style={{ color }}>
            {dt.status}
          </span>
          {/* F6: SVG close icon, no border/background (mock-up AcquisitionsGlobeEarth.tsx lines 279–298) */}
          <button
            type="button"
            className={s.acqClose}
            aria-label="Close datatake"
            onClick={onClose}
          >
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </div>
      </div>

      <strong className={s.dtkId}>{dt.id}</strong>
      <span className={s.mission}>{dt.unit}</span>

      {/* F4: big % beside sensing/missing horizontally (mock-up acq-globe.module.css line 806–811) */}
      <div className={s.dtkKpi}>
        <b className={s.big}>
          {dt.comp.toFixed(1)}
          <sup>%</sup>
        </b>
        <dl className={s.dtkAside}>
          <div>
            <dt>Sensing</dt>
            <dd>{dt.planned ? "—" : fmtSeconds(dt.sensingS)}</dd>
          </div>
          <div>
            <dt>Missing</dt>
            <dd className={!dt.planned && missingSec > 0.5 ? s.gap : ""}>
              {dt.planned ? "—" : missingSec > 0.5 ? fmtSeconds(missingSec) : "none"}
            </dd>
          </div>
        </dl>
      </div>
      {productCount > 0 && (
        <p className={s.dtkNote}>
          Mean across {productCount} expected product type{productCount !== 1 ? "s" : ""} · missing time summed across types
        </p>
      )}

      {/* F5: 15 record rows matching mock-up (AcquisitionsGlobeEarth.tsx lines 227–265) */}
      <dl className={s.acqRecord}>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* Key Figures shown in the Presentation view.
   All values are SAMPLE data (DEVOCS-223 will wire real sources).
   Volumes are stored in bytes; format with formatBytes() for display. */

export interface KeyFigureValue {
  value: number;
  source: string;
  lastUpdated: string; // ISO 8601
}

export interface SensingFigure {
  minutesPerDay: KeyFigureValue;
  /** Human-readable label for the period (e.g. "last 24 h"). */
  period: { label: string };
}

export interface KeyFigures {
  archiveBytes: KeyFigureValue;
  downloadedBytes: KeyFigureValue;
  registeredUsers: KeyFigureValue;
  activeUsers30d: KeyFigureValue;
  sensing: SensingFigure;
}

const SAMPLE_DATE = "2026-12-01T00:00:00Z";

/** Returns sample Key Figures. Replace with a real API call in DEVOCS-223. */
export function getKeyFigures(): KeyFigures {
  const PB = 1_000_000_000_000_000; // 10^15 bytes
  return {
    archiveBytes: {
      value: 95.6 * PB,
      source: "sample",
      lastUpdated: SAMPLE_DATE,
    },
    downloadedBytes: {
      value: 1_023 * PB,
      source: "sample",
      lastUpdated: SAMPLE_DATE,
    },
    registeredUsers: {
      value: 923_000,
      source: "sample",
      lastUpdated: SAMPLE_DATE,
    },
    activeUsers30d: {
      value: 101_000,
      source: "sample",
      lastUpdated: SAMPLE_DATE,
    },
    sensing: {
      minutesPerDay: {
        value: 6_400,
        source: "sample",
        lastUpdated: SAMPLE_DATE,
      },
      period: { label: "last 24 h" },
    },
  };
}

/** Format bytes as PB or EB with one decimal place. */
export function formatBytes(bytes: number): string {
  const EB = 1_000_000_000_000_000_000;
  const PB = 1_000_000_000_000_000;
  if (bytes >= EB) return `${(bytes / EB).toFixed(1)} EB`;
  return `${(bytes / PB).toFixed(1)} PB`;
}

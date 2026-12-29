export interface AcqProductType {
  type: string;
  pct: number | null;
  instrument?: string;
}

export interface AcqLevel {
  level: "L0" | "L1" | "L2" | "UNKNOWN";
  products: AcqProductType[];
}

export interface AcqDatatake {
  id: string;
  sat: string;
  unit: string;
  station: string;
  matchedPasses: { station: string; start: number; stop: number }[];
  lat: number;
  lon: number;
  swathKm: number;
  periodMin: number;
  startIso: string;
  sensingS: number;
  comp: number;
  cls: "ok" | "warn" | "crit" | "none" | "planned";
  status: string;
  mode: string;
  absOrbit: string;
  relOrbit: string;
  levels: AcqLevel[];
  /** True when the satellite is on its ascending pass (latitude increasing) at the sensing midpoint. */
  ascending: boolean;
  /** Orbital inclination in degrees, from the satellite's TLE. Undefined for planned entries. */
  inclDeg?: number;
  kmlLink?: { url: string; filename: string };
  planned?: true;
  planPolygon?: { type: "Polygon"; coordinates: number[][][] } | null;
}

export interface Station {
  name: string;
  lat: number;
  lon: number;
}

export interface AcquisitionsData {
  datatakes: AcqDatatake[];
  stations: Station[];
}

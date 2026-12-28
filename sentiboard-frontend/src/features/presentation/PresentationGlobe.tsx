"use client";

import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import * as THREE from "three";
import { prepDatatake, subPoint } from "@/features/acquisitions/acqGeometry";
import type { PreparedDatatake } from "@/features/acquisitions/acqGeometry";
import SpaceBackdrop from "@/components/SpaceBackdrop";
import { parsePresentationView } from "./url-state";
import { formatBytes } from "./mock-data";
import type { KeyFigures } from "./mock-data";
import type { SatellitePosition } from "./satellite-positions";
import s from "./presentation.module.css";

// ThreeEarth must be loaded client-side only (WebGLRenderer requires a browser).
const ThreeEarth = dynamic(() => import("@/features/acquisitions/ThreeEarth"), { ssr: false });

const D = Math.PI / 180;
const GROUND_R = 1.031; // just above the globe surface
const DOT_COLOR = 0x38bdf8; // sky-400

/** Same longitude convention as AcquisitionsGlobe.tsx:88 */
function latLonToV3(lat: number, lon: number, r: number): THREE.Vector3 {
  const φ = lat * D;
  const λ = (lon + 90) * D;
  return new THREE.Vector3(
    Math.cos(φ) * Math.sin(λ),
    Math.sin(φ),
    Math.cos(φ) * Math.cos(λ),
  ).multiplyScalar(r);
}

interface PresentationGlobeProps {
  satellites: SatellitePosition[];
  keyFigures: KeyFigures;
  dayKey: string;
  nowMs: number;
}

export default function PresentationGlobe({
  satellites,
  keyFigures,
  dayKey,
  nowMs,
}: PresentationGlobeProps) {
  const searchParams = useSearchParams();
  const view = parsePresentationView(searchParams);

  // simDayMs: UTC midnight of today (required by prepDatatake)
  const simDayMs = Date.parse(`${dayKey}T00:00:00Z`);

  // nowIso: the moment of page load, used as the satellite reference position time
  const nowIso = useMemo(() => new Date(nowMs).toISOString(), [nowMs]);

  // Pre-compute orbital constants once per satellite position set.
  // The TLE position at nowMs is used as the starting point; sensingS=0 means tc=t.
  const preps = useMemo((): Map<string, PreparedDatatake> => {
    return new Map(
      satellites.map((sat) => [
        sat.unit,
        prepDatatake(
          { lat: sat.lat, lon: sat.lon, periodMin: sat.periodMin, startIso: nowIso, sensingS: 0, swathKm: 0 },
          simDayMs,
        ),
      ]),
    );
  }, [satellites, simDayMs, nowIso]);

  // Stable refs shared with the onReady rAF closure
  const prepsRef = useRef(preps);
  const viewRef = useRef(view);
  useLayoutEffect(() => { prepsRef.current = preps; }, [preps]);
  useLayoutEffect(() => { viewRef.current = view; }, [view]);

  // simSec starts at the current time of day so the dot is at the TLE position on first frame
  const initSimSec = useRef((nowMs % 86_400_000) / 1000);

  const handleReady = useCallback(
    (scene: THREE.Scene): void | (() => void) => {
      const earthGroup = scene.getObjectByName("EarthGroup") as THREE.Group | null;
      if (!earthGroup) return;

      const satGroup = new THREE.Group();
      satGroup.name = "PresentationSatGroup";
      earthGroup.add(satGroup);

      const dotGeom = new THREE.SphereGeometry(0.025, 8, 8);
      const dotMap = new Map<string, THREE.Mesh>();

      let simSec = initSimSec.current;
      let prevNow = performance.now();
      let animId: number;

      const tick = (now: number) => {
        animId = requestAnimationFrame(tick);
        const delta = Math.min(0.25, (now - prevNow) / 1000);
        prevNow = now;
        simSec = (simSec + delta) % 86400;
        const simTimeMin = simSec / 60;

        const currentPreps = prepsRef.current;
        const currentView = viewRef.current;
        const allowedUnits = currentView.satellites ? new Set(currentView.satellites) : null;

        // Remove dots for units no longer in preps (e.g. if data refreshes)
        for (const [unit, mesh] of dotMap) {
          if (!currentPreps.has(unit)) {
            satGroup.remove(mesh);
            (mesh.material as THREE.MeshBasicMaterial).dispose();
            dotMap.delete(unit);
          }
        }

        // Add or update dots
        for (const [unit, prep] of currentPreps) {
          const visible = allowedUnits === null || allowedUnits.has(unit);
          let mesh = dotMap.get(unit);
          if (!mesh) {
            mesh = new THREE.Mesh(
              dotGeom,
              new THREE.MeshBasicMaterial({ color: DOT_COLOR }),
            );
            mesh.name = `sat-${unit}`;
            satGroup.add(mesh);
            dotMap.set(unit, mesh);
          }
          mesh.visible = visible;
          if (visible) {
            const [lon, lat] = subPoint(prep, simTimeMin);
            mesh.position.copy(latLonToV3(lat, lon, GROUND_R));
          }
        }
      };
      animId = requestAnimationFrame(tick);

      return () => {
        cancelAnimationFrame(animId);
        satGroup.removeFromParent();
        for (const mesh of dotMap.values()) {
          (mesh.material as THREE.MeshBasicMaterial).dispose();
        }
        dotGeom.dispose();
      };
    },
    [],
  );

  return (
    <div className={s.stage}>
      <SpaceBackdrop page={-1} sky={false} />
      <div className={s.globe}>
        <ThreeEarth
          onReady={handleReady}
          autoRotate={view.autoRotate}
        />
      </div>
      {view.stats && (
        <aside className={s.stats} aria-label="Key figures">
          <div className={s.tile}>
            <div className={s.tileLabel}>Archive volume</div>
            <div className={s.tileValue}>
              {formatBytes(keyFigures.archiveBytes.value)}
              <span className={s.sampleBadge}>sample</span>
            </div>
          </div>
          <div className={s.tile}>
            <div className={s.tileLabel}>Downloaded</div>
            <div className={s.tileValue}>
              {formatBytes(keyFigures.downloadedBytes.value)}
              <span className={s.sampleBadge}>sample</span>
            </div>
          </div>
          <div className={s.tile}>
            <div className={s.tileLabel}>Registered users</div>
            <div className={s.tileValue}>
              {keyFigures.registeredUsers.value.toLocaleString("en-GB")}
              <span className={s.sampleBadge}>sample</span>
            </div>
          </div>
          <div className={s.tile}>
            <div className={s.tileLabel}>Active users (30 d)</div>
            <div className={s.tileValue}>
              {keyFigures.activeUsers30d.value.toLocaleString("en-GB")}
              <span className={s.sampleBadge}>sample</span>
            </div>
          </div>
          <div className={s.tile}>
            <div className={s.tileLabel}>
              Sensing — {keyFigures.sensing.period.label}
            </div>
            <div className={s.tileValue}>
              {keyFigures.sensing.minutesPerDay.value.toLocaleString("en-GB")}
              <span className={s.tileSub}> min</span>
              <span className={s.sampleBadge}>sample</span>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

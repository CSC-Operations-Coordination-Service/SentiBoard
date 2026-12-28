"use client";

import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import * as THREE from "three";
import { prepDatatake, subPoint } from "@/features/acquisitions/acqGeometry";
import type { PreparedDatatake } from "@/features/acquisitions/acqGeometry";
import { parsePresentationView } from "./url-state";
import { formatBytes } from "./mock-data";
import type { KeyFigures } from "./mock-data";
import type { SatellitePosition } from "./satellite-positions";
import s from "./presentation.module.css";

const ThreeEarth = dynamic(() => import("@/features/acquisitions/ThreeEarth"), { ssr: false });

// ── Constants copied from AcquisitionsGlobe.tsx:30,32-33,70 ─────────────────
const D = Math.PI / 180;
const ATMOS_INNER = 0.98;    // AcquisitionsGlobe.tsx:32
const ATMOS_OUTER = 1.15;    // AcquisitionsGlobe.tsx:33
const GROUND_R = 1.006;      // AcquisitionsGlobe.tsx:70  — trail height
const DOT_R = GROUND_R + 0.025; // AcquisitionsGlobe.tsx:988  — dot height
const DOT_SPHERE_RADIUS = 0.012; // AcquisitionsGlobe.tsx:1215
// Nominal satellite colour: COL.ok per acquisitions-prototype-ref.md line 241
const DOT_HEX = 0x34d399;
const DOT_HEX_STR = "#34d399";

// Copied from AcquisitionsGlobe.tsx:38-59
function makeAtmosphere(): THREE.Sprite {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const mid = size / 2;
  const unit = mid / ATMOS_OUTER;
  const gr = ctx.createRadialGradient(mid, mid, unit * ATMOS_INNER, mid, mid, mid);
  gr.addColorStop(0, "rgba(110,170,255,0.34)");
  gr.addColorStop(1, "rgba(110,170,255,0)");
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.arc(mid, mid, mid, 0, Math.PI * 2);
  ctx.arc(mid, mid, unit * 0.995, 0, Math.PI * 2, true);
  ctx.fill("evenodd");
  const tex = new THREE.CanvasTexture(c);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }),
  );
  sprite.name = "Atmosphere";
  sprite.renderOrder = -1;
  return sprite;
}

// Copied from AcquisitionsGlobe.tsx:62-66
function fitAtmosphere(sprite: THREE.Sprite, camera: THREE.Camera): void {
  const d = Math.max(1.05, camera.position.length());
  const rim = d / Math.sqrt(d * d - 1);
  sprite.scale.setScalar(2 * ATMOS_OUTER * rim);
}

// Same longitude convention as AcquisitionsGlobe.tsx:88
function latLonToV3(lat: number, lon: number, r: number): THREE.Vector3 {
  const φ = lat * D;
  const λ = (lon + 90) * D;
  return new THREE.Vector3(
    Math.cos(φ) * Math.sin(λ),
    Math.sin(φ),
    Math.cos(φ) * Math.cos(λ),
  ).multiplyScalar(r);
}

interface PresentationSatObject {
  unit: string;
  prep: PreparedDatatake;
  dot: THREE.Mesh;
  trailPts: THREE.Vector3[];
  trail: THREE.Line;
  worldPos: THREE.Vector3;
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

  const simDayMs = Date.parse(`${dayKey}T00:00:00Z`);
  const nowIso = useMemo(() => new Date(nowMs).toISOString(), [nowMs]);

  // Pre-compute orbital constants for each satellite once per mount
  const preps = useMemo((): Map<string, PreparedDatatake> =>
    new Map(
      satellites.map((sat) => [
        sat.unit,
        prepDatatake(
          { lat: sat.lat, lon: sat.lon, periodMin: sat.periodMin, startIso: nowIso, sensingS: 0, swathKm: 0 },
          simDayMs,
        ),
      ]),
    ),
  [satellites, simDayMs, nowIso]);

  // Stable refs for the onReady closure
  const prepsRef = useRef(preps);
  const viewRef = useRef(view);
  useLayoutEffect(() => { prepsRef.current = preps; }, [preps]);
  useLayoutEffect(() => { viewRef.current = view; }, [view]);

  const initSimSec = useRef((nowMs % 86_400_000) / 1000);

  // Badge refs: unit → DOM element
  const satBadgeRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());

  const handleReady = useCallback(
    (scene: THREE.Scene, camera: THREE.Camera, renderer: THREE.WebGLRenderer): (() => void) | void => {
      const cam = camera as THREE.PerspectiveCamera;

      // Transparent canvas — same as AcquisitionsGlobe.tsx:699-703
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.background = "transparent";
      if (renderer.domElement.parentElement)
        renderer.domElement.parentElement.style.background = "transparent";

      // Atmosphere sprite — copied from AcquisitionsGlobe.tsx:708-713
      const atmosphere = makeAtmosphere();
      fitAtmosphere(atmosphere, cam);
      scene.add(atmosphere);

      const earthGroup = scene.getObjectByName("EarthGroup") as THREE.Group | null;
      if (!earthGroup) return;

      const satGroup = new THREE.Group();
      satGroup.name = "PresentationSatGroup";
      earthGroup.add(satGroup);

      // Build sat objects — mirrored from AcquisitionsGlobe.tsx:1209-1242
      const satObjects: PresentationSatObject[] = [];
      for (const [unit, prep] of prepsRef.current) {
        const dotGeo = new THREE.SphereGeometry(DOT_SPHERE_RADIUS, 8, 8);
        const dotMat = new THREE.MeshBasicMaterial({ color: DOT_HEX });
        const dot = new THREE.Mesh(dotGeo, dotMat);
        dot.renderOrder = 1;
        satGroup.add(dot);

        // Trail: 31 points, white at 0.28 — AcquisitionsGlobe.tsx:1221-1226
        const trailPts: THREE.Vector3[] = Array.from({ length: 31 }, () => new THREE.Vector3());
        const trailGeo = new THREE.BufferGeometry().setFromPoints(trailPts);
        const trailMat = new THREE.LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        });
        const trail = new THREE.Line(trailGeo, trailMat);
        satGroup.add(trail);

        satObjects.push({ unit, prep, dot, trailPts, trail, worldPos: new THREE.Vector3() });
      }

      const scratchNDC = new THREE.Vector3();
      let simSec = initSimSec.current;
      let prevNow = performance.now();
      let animId: number;

      const tick = (now: number) => {
        animId = requestAnimationFrame(tick);
        const delta = Math.min(0.25, (now - prevNow) / 1000);
        prevNow = now;
        simSec = (simSec + delta) % 86400;
        const simTimeMin = simSec / 60;

        const currentView = viewRef.current;
        const allowedUnits = currentView.satellites ? new Set(currentView.satellites) : null;
        const W = renderer.domElement.clientWidth || window.innerWidth;
        const H = renderer.domElement.clientHeight || window.innerHeight;

        fitAtmosphere(atmosphere, cam);

        for (let si = 0; si < satObjects.length; si++) {
          const so = satObjects[si];
          const visible = allowedUnits === null || allowedUnits.has(so.unit);
          so.dot.visible = visible;
          so.trail.visible = visible;

          const badgeEl = satBadgeRefs.current.get(so.unit);

          if (!visible) {
            if (badgeEl) badgeEl.style.display = "none";
            continue;
          }

          // Dot position — AcquisitionsGlobe.tsx:986,988
          const [lon, lat] = subPoint(so.prep, simTimeMin);
          so.dot.position.copy(latLonToV3(lat, lon, DOT_R));

          // Trail — AcquisitionsGlobe.tsx:994-999
          for (let k = 0; k < 31; k++) {
            const [tlo, tla] = subPoint(so.prep, simTimeMin - (30 - k) * 0.8);
            so.trailPts[k].copy(latLonToV3(tla, tlo, GROUND_R));
          }
          so.trail.geometry.setFromPoints(so.trailPts);
          so.trail.geometry.attributes.position.needsUpdate = true;

          // Badge — AcquisitionsGlobe.tsx:1001-1016
          if (badgeEl) {
            so.dot.getWorldPosition(so.worldPos);
            scratchNDC.copy(so.worldPos).project(cam);
            if (scratchNDC.z < 1) {
              badgeEl.style.left = `${((scratchNDC.x + 1) / 2) * W}px`;
              badgeEl.style.top = `${((1 - scratchNDC.y) / 2) * H}px`;
              badgeEl.style.display = "block";
            } else {
              badgeEl.style.display = "none";
            }
          }
        }
      };
      animId = requestAnimationFrame(tick);

      return () => {
        cancelAnimationFrame(animId);
        atmosphere.removeFromParent();
        (atmosphere.material as THREE.SpriteMaterial).map?.dispose();
        atmosphere.material.dispose();
        satGroup.removeFromParent();
        for (const so of satObjects) {
          so.dot.geometry.dispose();
          (so.dot.material as THREE.MeshBasicMaterial).dispose();
          so.trail.geometry.dispose();
          (so.trail.material as THREE.LineBasicMaterial).dispose();
        }
      };
    },
    [],
  );

  return (
    <div className={s.stage}>
      <div className={s.globe}>
        <ThreeEarth
          transparent
          autoRotate={view.autoRotate}
          onReady={handleReady}
        />
        {/* Overlay badges — same structure as AcquisitionsGlobe.tsx:1608-1641 */}
        <div className={s.overlayBadges}>
          {satellites.map((sat) => (
            <div
              key={sat.unit}
              className={s.sat}
              style={{ display: "none" }}
              ref={(el) => { satBadgeRefs.current.set(sat.unit, el); }}
            >
              <div className={s.satDot} style={{ ["--c" as string]: DOT_HEX_STR }} />
              <div className={s.satLbl}>{sat.unit}</div>
            </div>
          ))}
        </div>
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

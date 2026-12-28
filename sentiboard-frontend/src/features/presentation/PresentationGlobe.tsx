"use client";

import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import * as THREE from "three";
import { parsePresentationView } from "./url-state";
import { formatBytes } from "./mock-data";
import type { KeyFigures } from "./mock-data";
import type { SatellitePosition } from "./satellite-positions";
import { makeOrbitRef, subPointOrb } from "./orbit-interp";
import type { OrbitRef } from "./orbit-interp";
import s from "./presentation.module.css";

const ThreeEarth = dynamic(() => import("@/features/acquisitions/ThreeEarth"), { ssr: false });

// ── Globe constants (copied from AcquisitionsGlobe.tsx:30,32-33,70) ──────────
const D = Math.PI / 180;
const ATMOS_INNER = 0.98;    // AcquisitionsGlobe.tsx:32
const ATMOS_OUTER = 1.15;    // AcquisitionsGlobe.tsx:33
const DOT_R = 1.031; // AcquisitionsGlobe.tsx:70+988: GROUND_R(1.006)+0.025 — dot height
// Nominal satellite colour: COL.ok per acquisitions-prototype-ref.md:241
const DOT_HEX_STR = "#34d399";

// ── Atmosphere helpers (copied from AcquisitionsGlobe.tsx:38-66) ─────────────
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
  orb: OrbitRef;
  /** THREE.Object3D position tracker — no geometry, so no perspective size change. */
  dot: THREE.Object3D;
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
  const tc = (nowMs - simDayMs) / 60_000; // minutes from day start

  const orbs = useMemo(
    (): Map<string, OrbitRef> =>
      new Map(satellites.map((sat) => [sat.unit, makeOrbitRef(sat, tc)])),
    [satellites, tc],
  );

  const orbsRef = useRef(orbs);
  const viewRef = useRef(view);
  useLayoutEffect(() => { orbsRef.current = orbs; }, [orbs]);
  useLayoutEffect(() => { viewRef.current = view; }, [view]);

  const initSimSec = useRef((nowMs % 86_400_000) / 1000);

  const satBadgeRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());

  const handleReady = useCallback(
    (scene: THREE.Scene, camera: THREE.Camera, renderer: THREE.WebGLRenderer): (() => void) | void => {
      const cam = camera as THREE.PerspectiveCamera;

      // Transparent canvas — AcquisitionsGlobe.tsx:699-703
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.background = "transparent";
      if (renderer.domElement.parentElement)
        renderer.domElement.parentElement.style.background = "transparent";

      // Atmosphere sprite — AcquisitionsGlobe.tsx:708-713
      const atmosphere = makeAtmosphere();
      fitAtmosphere(atmosphere, cam);
      scene.add(atmosphere);

      const earthGroup = scene.getObjectByName("EarthGroup") as THREE.Group | null;
      if (!earthGroup) return;

      const satGroup = new THREE.Group();
      satGroup.name = "PresentationSatGroup";
      earthGroup.add(satGroup);

      // Build sat objects — AcquisitionsGlobe.tsx:1209-1242
      const satObjects: PresentationSatObject[] = [];
      for (const [unit, orb] of orbsRef.current) {
        // THREE.Object3D has no geometry: avoids perspective size variation.
        // The HTML badge (.satDot, 6.4 px) renders the visible dot at a constant size.
        const dot = new THREE.Object3D();
        satGroup.add(dot);

        satObjects.push({ unit, orb, dot, worldPos: new THREE.Vector3() });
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

          const badgeEl = satBadgeRefs.current.get(so.unit);

          if (!visible) {
            if (badgeEl) badgeEl.style.display = "none";
            continue;
          }

          // Dot position
          const [lon, lat] = subPointOrb(so.orb, simTimeMin);
          so.dot.position.copy(latLonToV3(lat, lon, DOT_R));

          // Badge — AcquisitionsGlobe.tsx:1001-1016
          if (badgeEl) {
            so.dot.getWorldPosition(so.worldPos);
            scratchNDC.copy(so.worldPos).project(cam);
            // scratchNDC.z >= 1: satellite is behind the camera frustum
            // worldPos.dot(cam.position) < 1: satellite is behind the Earth sphere
            //   (for cam at (0,0,3) and Earth R=1: P·C = 3·Pz < 1 → Pz < 0.333)
            const occluded = scratchNDC.z >= 1 || so.worldPos.dot(cam.position) < 1.0;
            if (occluded) {
              badgeEl.style.display = "none";
            } else {
              badgeEl.style.left = `${((scratchNDC.x + 1) / 2) * W}px`;
              badgeEl.style.top = `${((1 - scratchNDC.y) / 2) * H}px`;
              badgeEl.style.display = "block";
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
        {/* Overlay badges — AcquisitionsGlobe.tsx:1608-1641 */}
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

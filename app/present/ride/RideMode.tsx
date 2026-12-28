"use client";

import { useEffect, useRef } from "react";
import type { PresentationEvent } from "@/lib/event-schema";
import type { Track } from "@/lib/track";
import type { RideTelemetry, RideView } from "@/lib/ride-path";
import { createRideScene, type RideScene } from "./rideScene";

type RideModeProps = {
  track: Track;
  events: PresentationEvent[];
  currentIndex: number;
  seekVersion: number;
  reducedMotion: boolean;
  comfort: boolean;
  playing: boolean;
  speed: number;
  view: RideView;
  onTelemetry: (value: RideTelemetry) => void;
  onArrive: () => void;
  /** Called when the scene cannot be created or cannot hold a usable frame rate. */
  onFallback: (reason: string) => void;
  /** Per-frame speed and grade at the camera, for the audio rig. */
  onMotion?: (speed: number, grade: number) => void;
};

/** Above this sustained frame time (ms) full quality gives up its finishing pass, which costs the most and is missed the least. */
const UNEVEN_FRAME_MS = 24;
/** Above this sustained frame time (ms) the ride drops quality again, then gives up. */
const SLOW_FRAME_MS = 42;
const HOPELESS_FRAME_MS = 250;

export default function RideMode({
  track, events, currentIndex, seekVersion, reducedMotion, comfort, playing, speed, view, onTelemetry, onArrive, onFallback, onMotion,
}: RideModeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<RideScene | null>(null);
  const stateRef = useRef({ currentIndex, seekVersion, comfort, playing, speed, view, onTelemetry, onArrive, onFallback, onMotion });
  useEffect(() => {
    stateRef.current = { currentIndex, seekVersion, comfort, playing, speed, view, onTelemetry, onArrive, onFallback, onMotion };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let frame = 0;
    let disposed = false;
    let scene: RideScene | null = null;
    let lastIndex = -1;
    let lastSeekVersion = seekVersion;
    let slowSince = 0;
    let lastTelemetry = 0;
    // `?fps` in the address shows the real frame rate, to judge the ride on a visitor's own machine.
    const readout = new URLSearchParams(window.location.search).has("fps") ? document.createElement("output") : null;
    const recent: number[] = [];
    let shownAt = 0;
    if (readout) { readout.className = "ride-fps"; canvas.after(readout); }

    try {
      scene = createRideScene(
        canvas,
        track,
        events,
        {
          onArrive: () => stateRef.current.onArrive(),
          comfort,
          reducedMotion,
          // Start conservative on machines that report few cores.
          quality: (navigator.hardwareConcurrency ?? 8) <= 4 ? 0.55 : 1,
        },
      );
    } catch (error) {
      stateRef.current.onFallback(error instanceof Error ? error.message : "WebGL unavailable");
      return;
    }
    sceneRef.current = scene;

    const loop = (time: number) => {
      if (disposed || !scene || document.hidden) return;
      const state = stateRef.current;
      if (state.currentIndex !== lastIndex || state.seekVersion !== lastSeekVersion) {
        lastIndex = state.currentIndex;
        scene.setStation(lastIndex, state.seekVersion !== lastSeekVersion);
        lastSeekVersion = state.seekVersion;
      }
      scene.setComfort(state.comfort);
      scene.setPlayback(state.playing, state.speed);
      scene.setView(state.view);
      try { scene.draw(time); }
      catch (error) {
        state.onFallback(error instanceof Error ? error.message : "3D rendering could not continue.");
        return;
      }
      const reportTelemetry = time - lastTelemetry > 100;
      const motion = state.onMotion || reportTelemetry ? scene.telemetry() : undefined;
      if (motion) state.onMotion?.(motion.velocity / 95, motion.grade);
      if (reportTelemetry && motion) {
        state.onTelemetry(motion);
        lastTelemetry = time;
      }

      if (readout) {
        recent.push(time);
        if (time - shownAt > 1000 && recent.length > 1) {
          const gaps = recent.slice(1).map((t, i) => t - recent[i]);
          readout.textContent = `${Math.round(1000 * gaps.length / (time - recent[0]))} fps · longest ${Math.round(Math.max(...gaps))} ms · ${scene.detail()}`;
          recent.splice(0, recent.length - 1); shownAt = time;
        }
      }

      // Watchdog: a ride that cannot hold a usable frame rate is worse than the rail.
      const mean = scene.frameTime();
      const limit = scene.finished() ? UNEVEN_FRAME_MS : SLOW_FRAME_MS;
      if (mean > limit) {
        if (!slowSince) slowSince = time;
        else if (time - slowSince > 4000) {
          if (scene.lowerQuality()) slowSince = time;
          else if (mean > HOPELESS_FRAME_MS && time - slowSince > 12000) {
            state.onFallback(`This device could not sustain the 3D ride (${Math.round(mean)}ms per frame).`);
            return;
          }
        }
      } else {
        slowSince = 0;
      }

      frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);
    const onVisibilityChange = () => {
      window.cancelAnimationFrame(frame);
      slowSince = 0; recent.length = 0; scene?.resetClock();
      if (!document.hidden && !disposed) frame = window.requestAnimationFrame(loop);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const observer = new ResizeObserver(() => scene?.resize());
    observer.observe(canvas);
    const onContextLost = (event: Event) => {
      event.preventDefault();
      stateRef.current.onFallback("The browser lost its WebGL graphics context.");
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    // Dev-only hook, mirroring RailMode: paint one frame on demand so a headless check
    // can read pixels back without requestAnimationFrame. Stripped from production.
    if (process.env.NODE_ENV !== "production") {
      // One full loop iteration, not just a paint, so a forced frame reflects the
      // current station exactly as the running loop would.
      (window as unknown as { __rideDrawFrame?: (t?: number) => void }).__rideDrawFrame =
        (t = performance.now()) => {
          if (!scene) return;
          const state = stateRef.current;
          if (state.currentIndex !== lastIndex || state.seekVersion !== lastSeekVersion) {
            lastIndex = state.currentIndex;
            scene.setStation(lastIndex, state.seekVersion !== lastSeekVersion);
            lastSeekVersion = state.seekVersion;
          }
          scene.setComfort(state.comfort);
          scene.setPlayback(state.playing, state.speed);
          scene.setView(state.view);
          scene.draw(t);
        };
      (window as unknown as { __rideDebug?: () => unknown }).__rideDebug = () => ({ ...scene?.telemetry(), ...scene?.debug(), frameTime: scene?.frameTime() });
    }

    return () => {
      disposed = true;
      readout?.remove();
      window.cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      scene?.dispose();
      sceneRef.current = null;
      if (process.env.NODE_ENV !== "production") {
        delete (window as unknown as { __rideDrawFrame?: unknown }).__rideDrawFrame;
        delete (window as unknown as { __rideDebug?: unknown }).__rideDebug;
      }
    };
    // The scene is rebuilt only when the setlist itself changes; everything else is
    // pushed through refs so the render loop is never torn down mid-ride.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, events, reducedMotion]);

  // One pointer orbits; two pointers pinch to zoom, as on any touch map.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  return <canvas ref={canvasRef} className="ride-canvas" tabIndex={0}
    aria-label="3D historical exhibit. Drag to orbit and scroll or pinch to zoom at a stop. Use arrow keys on this canvas to orbit, plus and minus to zoom."
    onPointerDown={event => {
      if (view !== "exhibit") return;
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      event.currentTarget.setPointerCapture(event.pointerId);
      pinch.current = pointers.current.size === 2 ? spread() : null;
    }}
    onPointerMove={event => {
      const last = pointers.current.get(event.pointerId);
      if (!last) return;
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.current.size === 2 && pinch.current !== null) {
        const next = spread();
        sceneRef.current?.zoom((pinch.current - next) * 2.5);
        pinch.current = next;
      } else if (pointers.current.size === 1) {
        sceneRef.current?.orbit(event.clientX - last.x, event.clientY - last.y);
      }
    }}
    onPointerUp={event => { pointers.current.delete(event.pointerId); pinch.current = null; }}
    onPointerCancel={event => { pointers.current.delete(event.pointerId); pinch.current = null; }}
    onWheel={event => { if (view === "exhibit") sceneRef.current?.zoom(event.deltaY); }}
    onKeyDown={event => {
      if (view !== "exhibit") return;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
      if (moves[event.key]) { event.preventDefault(); event.stopPropagation(); sceneRef.current?.orbit(...moves[event.key]); }
      if (["+", "=", "-"].includes(event.key)) { event.preventDefault(); sceneRef.current?.zoom(event.key === "-" ? 100 : -100); }
    }} />;
}

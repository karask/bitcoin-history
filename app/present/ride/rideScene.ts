import * as THREE from "three";
import type { PresentationEvent } from "@/lib/event-schema";
import { sampleTrack, type Track } from "@/lib/track";
import { advanceRide, createRidePath, type RideTelemetry, type RideView, type V3 } from "@/lib/ride-path";
import { createRideCameraMotion, exhibitTransitionSeconds, comfortableSeatDirection } from "@/lib/ride-camera";
import { categoryColors } from "@/lib/palette";
import { buildExhibit, type Exhibit } from "./exhibits";
import { createAtmosphere, createAtmosphereUniforms, DRAW_ORDER } from "./atmosphere";
import { createCart } from "./cart";
import { createFinish } from "./finish";
import { createLandscape } from "./landscape";
import { createRailway } from "./railway";
import { createInstanceCuller } from "./instance-culling";
import { createRenderDemand } from "./render-demand";
import { skipUnlitLamps } from "./lamp-reach";

export type RideScene = {
  draw: (time: number) => void;
  setStation: (index: number, teleport?: boolean) => void;
  setComfort: (value: boolean) => void;
  setPlayback: (playing: boolean, speed: number) => void;
  setView: (view: RideView) => void;
  orbit: (dx: number, dy: number) => void;
  zoom: (delta: number) => void;
  resize: () => void;
  dispose: () => void;
  frameTime: () => number;
  resetClock: () => void;
  /** Whether the finishing pass (soft contact shade, bloom and grade) is running. */
  finished: () => boolean;
  lowerQuality: () => boolean;
  /** Current detail settings, for the `?fps` readout. */
  detail: () => string;
  telemetry: () => RideTelemetry;
  hasArrived: () => boolean;
  debug: () => { distance: number; targetDistance: number; camera: number[]; rotation: number[]; seat: number[]; transitioning: boolean };
};

/** Frames between shadow refreshes. A shadow stays where it fell on the ground, so only the slow sway of leaves can lag. */
const SHADOW_EVERY = { riding: 3, stopped: 2 };
/** Still time at a stop, after the camera has come to rest too, before the next exhibits are built. */
const SETTLE_SECONDS = 0.3;

export function createRideScene(canvas: HTMLCanvasElement, track: Track, events: PresentationEvent[], options: {
  onArrive: () => void; comfort: boolean; reducedMotion: boolean; quality: number;
}): RideScene {
  skipUnlitLamps();
  // With the finishing pass the scene is smoothed in its own target, and a second multisampled
  // canvas would only cost memory traffic, which integrated graphics have least of.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: options.quality <= 0.9, powerPreference: "high-performance" });
  // Asking each material program for its error log makes the browser wait for it to finish compiling.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = options.quality > 0.7;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, 1, 0.15, 24000);
  const path = createRidePath(track, sampleTrack);
  const air = createAtmosphereUniforms(), atmosphere = createAtmosphere(renderer, scene, air), { mood, sun } = atmosphere;
  const shadowReach = 112;
  sun.castShadow = true; sun.shadow.mapSize.setScalar(options.quality > 0.7 ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -shadowReach, right: shadowReach, top: shadowReach, bottom: -shadowReach, near: 10, far: 420 }); sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  // A fixed light count for all exhibits: two museum lamps move from stop to stop, so
  // metal, wood and paper keep their character without recompiling shaders at stations.
  const exhibitKey = new THREE.SpotLight(0xffdcae, 0, 120, 0.62, 0.9, 0), exhibitRim = new THREE.SpotLight(0xa9cbe8, 0, 120, 0.7, 0.9, 0);
  scene.add(exhibitKey, exhibitKey.target, exhibitRim, exhibitRim.target);
  const headlight = new THREE.PointLight(0xffd89e, 0, 110, 1.3); scene.add(headlight);
  const landscape = createLandscape(path, track, air);
  const railway = createRailway(path, landscape.layout, air);
  scene.add(landscape.group, railway.group);
  const instances = createInstanceCuller([...landscape.cullable, ...railway.cullable]);
  const cameraFrustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
  const renderDemand = createRenderDemand();
  const v = (p: V3) => new THREE.Vector3(p.x, p.y, p.z);
  const cart = createCart(); camera.add(cart.group); scene.add(camera);
  cart.group.traverse(o => { if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) o.renderOrder = DRAW_ORDER.cart; });

  const resident = new Map<number, Exhibit>();
  const exhibitTimes = new WeakMap<Exhibit, number>();
  const exhibitTransforms = track.stations.map(station => {
    const f = path.frame(station.u);
    const forward = new THREE.Vector3(f.tangent.x, 0, f.tangent.z).normalize(), side = v(f.side);
    const origin = v(f.point).addScaledVector(side, 31).addScaledVector(forward, 18).add(new THREE.Vector3(0, -3.5, 0));
    const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, new THREE.Vector3(0, 1, 0), forward.clone().negate()));
    return { origin, rotation, side, forward };
  });
  const exhibitTransform = (index: number) => exhibitTransforms[index];
  const stationDistances = track.stations.map(station => path.distanceAt(station.u));
  /** Returns true once every exhibit asked for is in place. */
  const ensureExhibits = (index: number, neighbours: boolean) => {
    const wanted = new Set((neighbours ? [index - 1, index, index + 1] : [index]).filter(i => i >= 0 && i < events.length));
    // The stop being left stays until the train has arrived and settled at the next one.
    if (!neighbours) for (const i of resident.keys()) if (Math.abs(i - index) <= 2) wanted.add(i);
    for (const [i, exhibit] of resident) if (!wanted.has(i)) { scene.remove(exhibit.group); exhibit.dispose(); resident.delete(i); }
    for (const i of wanted) {
      if (resident.has(i)) continue;
      const exhibit = buildExhibit(events[i], new THREE.Color(categoryColors[events[i].category]).getHex());
      const transform = exhibitTransform(i); exhibit.group.position.copy(transform.origin); exhibit.group.quaternion.copy(transform.rotation);
      scene.add(exhibit.group); resident.set(i, exhibit); renderDemand.invalidate();
      // Send its lettering and pictures to the graphics card now, not when it first comes into view.
      exhibit.group.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        for (const material of [o.material].flat() as THREE.MeshStandardMaterial[]) for (const map of [material.map, material.normalMap, material.roughnessMap, material.emissiveMap, material.bumpMap]) if (map) renderer.initTexture(map);
      });
      if (warmed) warm(exhibit.group);
      if (neighbours && ready) return false; // One each frame.
    }
    return true;
  };

  let currentIndex = 0, cameraU = track.stations[0]?.u ?? 0;
  let distance = path.distanceAt(cameraU), targetDistance = distance, velocity = 0;
  let arrived = true, playing = false, paused = false, speed = 1, comfort = options.comfort;
  let departureHold = 0, lastAcceleration = 0;
  let view: RideView = "exhibit", previousTime = 0, elapsed = 0, frameMean = 16, quality = options.quality;
  let orbitYaw = -0.35, orbitPitch = 0.19, orbitRadius = 55, roll = 0, ready = false, residentIndex = -1, preparedIndex = -1, neighboursIndex = -1, settled = 0;
  // Only the full-quality tier pays for the finishing pass.
  const finish = quality > 0.9 ? createFinish(renderer) : null;
  /** Highest pixel ratio in use; the first thing a struggling computer gives up a little of. */
  let sharpness = 1.5, effects = true, warmed = false;
  /**
   * Compiles every material now, including those not yet in view.
   * Otherwise each one compiles when it first appears and the ride stops dead until it is done.
   */
  const warm = (subject: THREE.Object3D) => {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(finish?.frame ?? null); renderer.compile(subject, camera, scene); renderer.setRenderTarget(previous);
  };
  const desiredPosition = new THREE.Vector3(), desiredLook = new THREE.Vector3();
  const shadowCentre = new THREE.Vector3(), shadowRight = new THREE.Vector3(), shadowUp = new THREE.Vector3();
  const shadowDrawnAt = new THREE.Vector3(Infinity, 0, 0); let shadowAge = 0;
  const aim = new THREE.Object3D(), cameraMotion = createRideCameraMotion(camera);
  const telemetry = (): RideTelemetry => {
    const p = sampleTrack(track, cameraU);
    return { u: cameraU, date: arrived ? events[currentIndex].date : p.date, priceUsd: p.priceUsd, grade: path.frame(cameraU).tangent.y, velocity: paused ? 0 : velocity, arrived,
      phase: paused ? "paused" : departureHold > 0 || lastAcceleration > 1 ? "departing" : lastAcceleration < -1 ? "braking" : "riding" };
  };
  const resize = () => {
    const bounds = canvas.getBoundingClientRect(); const width = Math.max(1, bounds.width), height = Math.max(1, bounds.height);
    // Very large windows stop at six million pixels: beyond that the memory and time cost more than the sharpness shows.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality > 0.7 ? sharpness : quality > 0.4 ? 0.8 : 0.6, Math.sqrt(6e6 / (width * height))));
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
    finish?.setSize(canvas.width, canvas.height);
    renderDemand.invalidate();
  };
  resize();
  let resized = false;
  const draw = (time: number) => {
    // Resizing clears the picture, so a drop in quality waits for the frame that repaints it.
    if (resized) { resized = false; resize(); }
    // Building a detailed miniature takes long enough to drop frames, so it never happens
    // while the train moves. The neighbours are built during the quiet moment at a stop, which
    // leaves the usual next destination ready before departure; only a jump builds at once.
    if (preparedIndex !== currentIndex) { ensureExhibits(currentIndex, !ready); preparedIndex = currentIndex; if (!ready) neighboursIndex = currentIndex; }
    if (neighboursIndex !== currentIndex && arrived && settled > SETTLE_SECONDS) { if (ensureExhibits(currentIndex, true)) neighboursIndex = currentIndex; }
    const rawDelta = previousTime ? time - previousTime : 16; previousTime = time;
    // Cap a tab-resume gap, but never exclude sustained sub-5-FPS frames.
    frameMean = frameMean * 0.97 + Math.min(rawDelta, 500) * 0.03;
    const dt = Math.min(rawDelta / 1000, 0.06); if (!paused && !options.reducedMotion) elapsed += dt;
    settled = arrived && !cameraMotion.isTransitioning() ? settled + dt : 0;
    if (!paused) departureHold = Math.max(0, departureHold - dt);
    if (!arrived && departureHold === 0) {
      const previousVelocity = velocity;
      const result = advanceRide(distance, targetDistance, velocity, dt, path.frame(cameraU).tangent.y, speed, paused, path.speedLimitAt(distance));
      distance = result.distance; velocity = result.velocity; cameraU = path.uAtDistance(distance);
      lastAcceleration = dt > 0 ? (velocity - previousVelocity) / dt : 0;
      if (Math.abs(distance - targetDistance) < 0.08) {
        distance = targetDistance; cameraU = track.stations[currentIndex].u; velocity = 0; arrived = true; options.onArrive();
      }
    }
    const nearest = track.stations.reduce((best, station, i) => Math.abs(station.u - cameraU) < Math.abs(track.stations[best].u - cameraU) ? i : best, 0);
    if (nearest !== residentIndex) {
      residentIndex = nearest;
      const { origin, rotation } = exhibitTransform(nearest);
      exhibitKey.target.position.copy(origin).add(new THREE.Vector3(0, 6, 0)); exhibitRim.target.position.copy(exhibitKey.target.position);
      exhibitKey.position.copy(new THREE.Vector3(-12, 40, 44).applyQuaternion(rotation)).add(origin);
      exhibitRim.position.copy(new THREE.Vector3(24, 34, -22).applyQuaternion(rotation)).add(origin);
    }
    // The lamps fade out before they hand over to the next stop, so nothing blinks.
    let closest = Infinity, second = Infinity;
    for (const at of stationDistances) { const gap = Math.abs(at - distance); if (gap < closest) { second = closest; closest = gap; } else if (gap < second) second = gap; }
    const presence = second === Infinity ? 1 : THREE.MathUtils.smoothstep((second - closest) / (second + closest || 1), 0, 0.4);
    for (const [i, exhibit] of resident) {
      exhibit.group.visible = Math.abs(path.distanceAt(track.stations[i].u) - distance) < 900;
      if (exhibit.group.visible && exhibitTimes.get(exhibit) !== elapsed) { exhibit.update(elapsed); exhibitTimes.set(exhibit, elapsed); }
    }
    const f = path.frame(cameraU), position = v(f.point), tangent = v(f.tangent), up = v(f.up);
    const activeView = view === "exhibit" && !arrived ? "seat" : view;
    if (landscape.update(elapsed, cameraU, activeView === "overview", quality)) renderDemand.invalidate();
    railway.update(cameraU, activeView === "overview");
    if (activeView === "overview") {
      const extent = Math.min(path.length, 1800);
      desiredPosition.set(position.x - extent * .3, position.y + extent * .85, position.z + extent * .55);
      desiredLook.set(Math.min(path.length, position.x + extent * .1), position.y - 20, position.z - 100);
    } else if (activeView === "exhibit") {
      const transform = exhibitTransform(currentIndex), focus = transform.origin.clone().add(new THREE.Vector3(0, 10, 0));
      const r = orbitRadius * (camera.aspect < 1 ? 1.45 : 1);
      desiredPosition.copy(focus).addScaledVector(transform.side, Math.sin(orbitYaw) * r * Math.cos(orbitPitch))
        .addScaledVector(transform.forward, -Math.cos(orbitYaw) * r * Math.cos(orbitPitch)).add(new THREE.Vector3(0, Math.sin(orbitPitch) * r, 0));
      desiredLook.copy(focus);
      if (camera.aspect > 1.3) desiredLook.addScaledVector(transform.side, -5);
    } else {
      // Stable vertical seat clearance: the old surface-normal offset jumped
      // sideways/vertically when a compressed price curve changed pitch sharply.
      desiredPosition.copy(position).add(new THREE.Vector3(0, 2.9, 0));
      const aheadU = path.uAtDistance(Math.min(path.totalDistance, distance + (comfort ? Math.max(100, velocity * 1.1) : 24)));
      desiredLook.copy(v(path.point(aheadU))).addScaledVector(up, 2.1);
      if (distance >= path.totalDistance - 24) desiredLook.copy(position).addScaledVector(tangent, 35).addScaledVector(up, 2.1);
      if (comfort) desiredLook.copy(desiredPosition).addScaledVector(comfortableSeatDirection(desiredLook.clone().sub(desiredPosition)), 100);
    }
    aim.position.copy(desiredPosition); aim.up.set(0, 1, 0);
    // Cameras look down local -Z (Object3D.lookAt uses +Z).
    aim.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(desiredPosition, desiredLook, aim.up));
    const nextTangent = path.frame(Math.min(1, cameraU + 0.002)).tangent;
    const bank = comfort || activeView !== "seat" || arrived ? 0 : THREE.MathUtils.clamp((nextTangent.z - f.tangent.z) * velocity * 0.09, -0.13, 0.13);
    roll += (bank - roll) * (1 - Math.exp(-dt * 4)); aim.rotateZ(roll);
    const fov = activeView === "exhibit" ? 49 : activeView === "overview" ? 58 : 65 + (comfort ? 0 : Math.min(10, velocity * 0.05));
    cameraMotion.update(desiredPosition, aim.quaternion, fov, activeView, dt, comfort);
    camera.updateProjectionMatrix();
    const showCart = activeView === "seat" && !cameraMotion.isTransitioning();
    if (cart.group.visible !== showCart) renderDemand.invalidate();
    cart.group.visible = showCart;
    camera.updateMatrixWorld();
    atmosphere.update(cameraU, elapsed, camera, Math.max(0, camera.position.y - position.y - 70));
    exhibitKey.intensity = (0.55 + mood.lamps * 2.1) * presence; exhibitRim.intensity = (0.35 + mood.lamps * 0.9) * presence;
    headlight.position.copy(position).addScaledVector(tangent, 12).addScaledVector(up, 6); headlight.intensity = 46 * mood.lamps; cart.update(mood.lamps);
    // Sunlight follows the train so shadows stay local. Whole-texel steps across the light
    // keep their edges from crawling while the train moves.
    shadowCentre.copy(arrived ? exhibitTransform(currentIndex).origin : position); if (!arrived) shadowCentre.addScaledVector(tangent, 48);
    shadowRight.set(0, 1, 0).cross(mood.direction).normalize(); shadowUp.copy(mood.direction).cross(shadowRight);
    const texel = shadowReach * 2 / sun.shadow.mapSize.x, alongRight = shadowCentre.dot(shadowRight), alongUp = shadowCentre.dot(shadowUp);
    shadowCentre.addScaledVector(shadowRight, Math.round(alongRight / texel) * texel - alongRight).addScaledVector(shadowUp, Math.round(alongUp / texel) * texel - alongUp);
    sun.target.position.copy(shadowCentre); sun.position.copy(shadowCentre).addScaledVector(mood.direction, 215);
    if (!ready && arrived) options.onArrive();
    ready = true;
    if (!renderDemand.needsFrame(camera, elapsed)) return;
    cameraFrustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const shadows = renderer.shadowMap.enabled && quality > 0.7 && (++shadowAge >= (arrived ? SHADOW_EVERY.stopped : SHADOW_EVERY.riding)
      || shadowCentre.distanceToSquared(shadowDrawnAt) > 144);
    if (shadows) {
      shadowAge = 0; shadowDrawnAt.copy(shadowCentre); renderer.shadowMap.needsUpdate = true;
      sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
    }
    // Preserve off-camera trees/supports that still cast a visible shadow.
    instances.update(cameraFrustum, shadows ? sun.shadow.getFrustum() : undefined);
    if (!warmed) { warmed = true; warm(scene); }
    if (finish) finish.render(scene, camera, mood.direction, mood.night, effects); else renderer.render(scene, camera);
  };
  return {
    draw, resize, telemetry, hasArrived: () => arrived, frameTime: () => frameMean,
    resetClock: () => { previousTime = 0; frameMean = 16; renderDemand.invalidate(); },
    debug: () => ({ distance, targetDistance, camera: camera.position.toArray(), rotation: camera.quaternion.toArray(),
      seat: v(path.point(cameraU)).add(new THREE.Vector3(0, 2.9, 0)).toArray(), transitioning: cameraMotion.isTransitioning() }),
    setStation: (index, teleport = false) => {
      const next = THREE.MathUtils.clamp(index, 0, events.length - 1);
      if (next === currentIndex && !teleport) return;
      renderDemand.invalidate(); shadowAge = Infinity;
      departureHold = arrived && view === "exhibit" ? exhibitTransitionSeconds(comfort) + 0.1 : 0;
      if (arrived) velocity = 0;
      currentIndex = next; targetDistance = path.distanceAt(track.stations[next].u); arrived = false; paused = false;
      orbitYaw = -0.35; orbitPitch = 0.19; orbitRadius = 55;
      // Initial deep links position the train directly, subsequent navigation rides there.
      if (!ready || teleport) {
        distance = targetDistance; cameraU = track.stations[next].u;
        velocity = 0; departureHold = 0; lastAcceleration = 0; roll = 0;
        cameraMotion.reset();
      }
      if (Math.abs(targetDistance - distance) < 0.08) { arrived = true; options.onArrive(); }
    },
    setPlayback: (value, multiplier) => { if (playing !== value) paused = !value; playing = value; speed = multiplier; },
    setComfort: value => { comfort = value; },
    setView: value => { if (view !== value) { renderDemand.invalidate(); shadowAge = Infinity; } view = value; },
    orbit: (dx, dy) => { orbitYaw = THREE.MathUtils.clamp(orbitYaw - dx * 0.007, -1.3, 1.3); orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.005, 0.03, 0.95); },
    zoom: delta => { orbitRadius = THREE.MathUtils.clamp(orbitRadius + delta * 0.04, 28, 95); },
    detail: () => `${canvas.width}×${canvas.height} · quality ${quality}${effects && finish ? " · effects" : ""}${renderer.shadowMap.enabled && quality > 0.7 ? " · shadows" : ""}`,
    finished: () => finish !== null && effects,
    lowerQuality: () => {
      if (quality <= 0.35) return false;
      // First give up a little sharpness, then the finishing effects, then shadows and detail, then resolution.
      // Materials must not recompile in one go here: a freeze would read as another slow spell and lower quality again.
      if (finish && effects) {
        if (sharpness > 1.2 && renderer.getPixelRatio() > 1.2) { sharpness = 1.2; resized = true; }
        else { effects = false; quality = 0.8; renderDemand.invalidate(); }
        return true;
      }
      quality = quality > 0.55 ? 0.55 : 0.35;
      resized = true; return true;
    },
    dispose: () => {
      for (const exhibit of resident.values()) exhibit.dispose(); resident.clear();
      landscape.dispose(); railway.dispose();
      scene.traverse(object => { if (object instanceof THREE.InstancedMesh) object.dispose(); });
      cart.dispose(); exhibitKey.dispose(); exhibitRim.dispose();
      scene.clear(); renderer.dispose();
      finish?.dispose(); atmosphere.dispose();
    },
  };
}

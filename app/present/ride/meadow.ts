import * as T from "three";
import { landscapeRandom, type Landscape, type LandscapeLayout } from "./landscape-layout.ts";
import type { GroundShade } from "./landscape-surfaces.ts";

const CELL = 40, CELLS = 9, BEHIND = 2, REACH = 92, TUFTS = 2600, FLOWERS = 210;
/** Tufts placed per frame while riding: a new strip finishes long before it is near enough to see. */
const PER_FRAME = 190;
const FADE = 232;
/** Each strip is planted in lanes across the track, so lanes outside the view are not drawn. */
const LANES = 4;

const petals: Record<Landscape, readonly number[]> = {
  pasture: [0xe2513a, 0xfff6e4, 0xf3c33f], forest: [0x8f86dd, 0xf6f1ff, 0xb7a4ee], gorge: [0xf8f3e2, 0xa37fd4, 0xf0cf55], alpine: [0xb884dd, 0xf28fb4, 0xfffaf0],
  autumn: [0xe8a52f, 0xd8673a, 0xf4d584], coast: [0xf19bb7, 0xfff2e8, 0xf4cf62], wetland: [0xf5d04b, 0x9a87e0, 0xfdf6e6],
};

function bladeGeometry(blades: number, detailed: boolean) {
  const random = landscapeRandom(4411), position: number[] = [], color: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = random() * Math.PI * 2, r = Math.sqrt(random()) * .95, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = .62 + random() * .75, lean = .18 + random() * .5, face = random() * Math.PI, w = detailed ? .075 : .13, dx = Math.cos(face) * w, dz = Math.sin(face) * w;
    const lx = Math.cos(a) * lean, lz = Math.sin(a) * lean, mx = x + lx * .3, mz = z + lz * .3, my = h * .58;
    const tone = .88 + random() * .24;
    const push = (px: number, py: number, pz: number) => { position.push(px, py, pz); const v = (.62 + .72 * Math.min(1, py / 1.1)) * tone; color.push(v * (1 + py * .06), v, v * (1 - py * .1)); };
    if (detailed) {
      push(x - dx, 0, z - dz); push(x + dx, 0, z + dz); push(mx + dx * .8, my, mz + dz * .8);
      push(x - dx, 0, z - dz); push(mx + dx * .8, my, mz + dz * .8); push(mx - dx * .8, my, mz - dz * .8);
      push(mx - dx * .8, my, mz - dz * .8); push(mx + dx * .8, my, mz + dz * .8); push(x + lx, h, z + lz);
    } else { push(x - dx, 0, z - dz); push(x + dx, 0, z + dz); push(x + lx, h, z + lz); }
  }
  const g = new T.BufferGeometry(), normal = new Float32Array(position.length);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1; // Shade like the ground it grows from.
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3)); g.setAttribute("normal", new T.BufferAttribute(normal, 3)); g.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  return g;
}

function flowerGeometry() {
  const random = landscapeRandom(808), position: number[] = [], color: number[] = [], petal: number[] = [];
  const push = (x: number, y: number, z: number, r: number, g: number, b: number, tinted: number) => { position.push(x, y, z); color.push(r, g, b); petal.push(tinted); };
  for (let i = 0; i < 6; i++) {
    const a = random() * 6.28, r = Math.sqrt(random()) * 1.15, x = Math.cos(a) * r, z = Math.sin(a) * r, h = .95 + random() * .75, tx = x + (random() - .5) * .3, tz = z + (random() - .5) * .3;
    push(x - .035, 0, z, .2, .32, .12, 0); push(x + .035, 0, z, .2, .32, .12, 0); push(tx, h, tz, .3, .45, .18, 0);
    const size = .19 + random() * .12, spin = random() * 6.28, tilt = (random() - .5) * .16;
    for (let p = 0; p < 5; p++) {
      const at = (o: number, d: number): [number, number, number] => { const q = spin + (p + o) / 5 * 6.2832; return [tx + Math.cos(q) * size * d, h + .05 + d * .05 + Math.cos(q) * tilt * d, tz + Math.sin(q) * size * d]; };
      push(tx, h + .02, tz, .75, .75, .75, 1); push(...at(.5, 1), 1, 1, 1, 1); push(...at(-.42, .86), .92, .92, .92, 1);
    }
    for (let p = 0; p < 3; p++) { const q = p / 3 * 6.28; push(tx + Math.cos(q) * .07, h + .1, tz + Math.sin(q) * .07, .85, .55, .12, 0); }
  }
  const g = new T.BufferGeometry(), normal = new Float32Array(position.length);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3)); g.setAttribute("normal", new T.BufferAttribute(normal, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(color, 3)); g.setAttribute("petal", new T.Float32BufferAttribute(petal, 1));
  return g;
}

/** Sway, distance fade and light through the blades, shared by grass and flowers. */
function applyMeadowShading(material: T.MeshStandardMaterial, time: { value: number }, flower: boolean) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.meadowTime = time;
    shader.vertexShader = `uniform float meadowTime;${flower ? " attribute float petal;" : ""}\n${shader.vertexShader
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 meadowRoot = instanceMatrix[3].xyz;
        float meadowGust = sin(meadowTime * 1.1 + meadowRoot.x * .07 + meadowRoot.z * .05) + .5 * sin(meadowTime * 2.3 + meadowRoot.x * .31);
        transformed.xz += vec2(.11, .06) * meadowGust * position.y * position.y;
        transformed *= smoothstep(${FADE.toFixed(1)}, ${(FADE * .62).toFixed(1)}, distance(cameraPosition.xz, meadowRoot.xz));`)
      .replace("#include <color_vertex>", flower ? "vColor = vec4(color * mix(vec3(1.0), instanceColor, petal), 1.0);" : "#include <color_vertex>")}`;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        float meadowBack = max(dot(normalize(-vViewPosition), airSunView), 0.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * airSunColor * meadowBack * meadowBack * .07;`);
  };
  material.customProgramCacheKey = () => `${previousKey.call(material)}|meadow-v1${flower ? "-flower" : ""}`;
}

type Lane = { grass: T.InstancedMesh; flowers: T.InstancedMesh; tufts: number; blooms: number; low: number; high: number };
type Strip = { index: number; lanes: Lane[]; cursor: number; blooms: number };

/**
 * Grass and flowers beside the rail. A fixed pool of strips leapfrogs along with the
 * train, so a tour of any length costs the same memory, and each strip is planted a few
 * tufts per frame while it is still too far away to see.
 */
export function createMeadow(layout: LandscapeLayout, shade: GroundShade, materials: { grass: T.MeshStandardMaterial; flowers: T.MeshStandardMaterial }, length: number) {
  const group = new T.Group(); group.name = "meadow";
  const time = { value: 0 }, near = bladeGeometry(9, true), far = bladeGeometry(9, false), bloom = flowerGeometry();
  applyMeadowShading(materials.grass, time, false); applyMeadowShading(materials.flowers, time, true);
  // Low-discrepancy planting fills the lanes almost evenly; the margin covers the difference.
  const laneTufts = Math.ceil(TUFTS / LANES) + 40;
  const strips: Strip[] = Array.from({ length: CELLS }, () => ({ index: Number.NaN, cursor: TUFTS, blooms: 0, lanes: Array.from({ length: LANES }, () => {
    const grass = new T.InstancedMesh(far, materials.grass, laneTufts), flowers = new T.InstancedMesh(bloom, materials.flowers, FLOWERS);
    grass.setColorAt(0, new T.Color()); flowers.setColorAt(0, new T.Color());
    for (const mesh of [grass, flowers]) { mesh.count = 0; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.boundingSphere = new T.Sphere(new T.Vector3(), 1); group.add(mesh); }
    return { grass, flowers, tufts: 0, blooms: 0, low: 0, high: 0 };
  }) }));
  const laneBox = new T.Box3();
  const dummy = new T.Object3D(), color = new T.Color(), normal = new T.Vector3();
  const plant = (strip: Strip, budget: number) => {
    const { index, lanes } = strip, from = lanes.map(lane => [lane.tufts, lane.blooms]);
    const end = Math.min(TUFTS, strip.cursor + budget);
    for (; strip.cursor < end; strip.cursor++) {
      // A low-discrepancy sequence: any prefix is evenly spread, so lower detail simply draws fewer.
      const n = strip.cursor + 1 + (index & 63) * 37, fx = n * .7548776662 % 1, fz = n * .5698402909 % 1, r = n * .4142135624 % 1;
      const x = (index + fx) * CELL, side = fz * 2 - 1, offset = Math.sign(side) * (4 + Math.pow(Math.abs(side), 1.25) * REACH);
      if (x < -120 || x > length + 150) continue; // The ground runs on past both ends of the track.
      const z = layout.route(x).z + offset;
      if (layout.nearStation(x, z, -3.5) || !layout.dry(x, z)) continue;
      const y = layout.height(x, z);
      normal.set(layout.height(x - 1.5, z) - y, 1.5, layout.height(x, z - 1.5) - y).normalize();
      if (normal.y < .8 || shade(x, y, z, normal.x, normal.y, normal.z, color) > .34) continue;
      const patch = Math.sin(x * .061 + z * .043) + Math.sin(x * .023 - z * .071 + 1.7) + Math.sin(z * .13 + x * .017) * .5;
      const kind = layout.regionAt(x).kind, blooming = patch > .75 && strip.cursor % 4 === 0 && strip.blooms < FLOWERS;
      dummy.position.set(x, y - .06, z); dummy.rotation.set(0, r * 6.2832, 0);
      dummy.scale.setScalar(blooming ? .8 + r * .55 : (.78 + r * .62) * (1 + patch * .13) * (1.12 - Math.pow(Math.abs(side), 6) * .72)); dummy.updateMatrix();
      const lane = lanes[Math.min(LANES - 1, Math.floor(fz * LANES))], { grass, flowers } = lane;
      lane.low = Math.min(lane.low, y); lane.high = Math.max(lane.high, y);
      if (blooming) {
        const list = petals[kind]; strip.blooms++; flowers.setMatrixAt(lane.blooms, dummy.matrix);
        flowers.setColorAt(lane.blooms++, color.setHex(list[Math.floor((Math.sin(x * .05 - z * .08) * .5 + .5) * 2.4 + r * .6) % list.length]));
      } else { grass.setMatrixAt(lane.tufts, dummy.matrix); grass.setColorAt(lane.tufts++, color.multiplyScalar(.76 + r * .16)); }
    }
    lanes.forEach((lane, i) => {
      for (const [mesh, start, to] of [[lane.grass, from[i][0], lane.tufts], [lane.flowers, from[i][1], lane.blooms]] as const) if (to > start) {
        mesh.instanceMatrix.addUpdateRange(start * 16, (to - start) * 16); mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.addUpdateRange(start * 3, (to - start) * 3); mesh.instanceColor!.needsUpdate = true;
      }
      fitLane(index, i, lane);
    });
  };
  /** The box a lane can occupy, given how the track bends across the strip and the ground planted so far. */
  const fitLane = (index: number, i: number, lane: Lane) => {
    if (lane.low > lane.high) return;
    const edge = (t: number) => { const side = t * 2 - 1; return Math.sign(side) * (4 + Math.pow(Math.abs(side), 1.25) * REACH); };
    laneBox.makeEmpty();
    for (let k = 0; k <= 8; k++) {
      const x = (index + k / 8) * CELL, z = layout.route(x).z;
      for (const t of [i / LANES, (i + 1) / LANES]) laneBox.expandByPoint(dummy.position.set(x, lane.low, z + edge(t)));
    }
    laneBox.max.y = lane.high; laneBox.expandByScalar(4); // Blade length, sway and the bend between samples.
    laneBox.getBoundingSphere(lane.grass.boundingSphere!); lane.flowers.boundingSphere!.copy(lane.grass.boundingSphere!);
  };
  let last = Number.NaN;
  return {
    group,
    /** True while strips are still being planted, so a paused picture is completed too. */
    update(x: number, elapsed: number, visible: boolean, quality: number) {
      time.value = elapsed; group.visible = visible && quality > .4;
      if (!group.visible) return false;
      const first = Math.floor(x / CELL) - BEHIND, jumped = !(Math.abs(first - last) <= 2); last = first;
      const missing = new Set(Array.from({ length: CELLS }, (_, i) => first + i));
      for (const strip of strips) missing.delete(strip.index);
      for (const strip of strips) if (!(strip.index >= first && strip.index < first + CELLS)) {
        const next = missing.values().next().value!; missing.delete(next);
        strip.index = next; strip.cursor = strip.blooms = 0;
        for (const lane of strip.lanes) {
          lane.tufts = lane.blooms = 0; lane.low = Infinity; lane.high = -Infinity;
          for (const mesh of [lane.grass, lane.flowers]) { mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceColor!.clearUpdateRanges(); }
        }
      }
      let budget = jumped ? Infinity : PER_FRAME, pending = false;
      for (const strip of strips) {
        if (strip.cursor < TUFTS && budget > 0) { const before = strip.cursor; plant(strip, budget); budget -= strip.cursor - before; }
        pending ||= strip.cursor < TUFTS;
        const distance = Math.abs((strip.index + .5) * CELL - x), density = quality > .9 ? 1 : quality > .7 ? .72 : .4;
        for (const lane of strip.lanes) {
          lane.grass.geometry = distance < 70 && quality > .7 ? near : far;
          lane.grass.count = Math.floor(lane.tufts * density); lane.flowers.count = lane.blooms;
          lane.grass.visible = lane.grass.count > 0; lane.flowers.visible = lane.blooms > 0;
        }
      }
      return pending;
    },
    dispose() { for (const { lanes } of strips) for (const { grass, flowers } of lanes) { grass.dispose(); flowers.dispose(); } near.dispose(); far.dispose(); bloom.dispose(); group.clear(); },
  };
}

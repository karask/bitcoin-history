import * as T from "three";
import { landscapeRandom } from "./landscape-layout.ts";

type P = [number, number, number];
const tau = Math.PI * 2, ATLAS = 512, TILE = ATLAS / 2;

/** Atlas quarters as [u, v] origins. The last quarter is opaque: bark on its left half, plain shade on its right. */
export const LEAF_TILES = { broad: [0, 0], strand: [.5, 0], needle: [0, .5], solid: [.5, .5] } as const;
export type LeafTile = keyof typeof LEAF_TILES;
/** A texel in the plain, opaque part of the atlas, for parts that need no pattern. */
export const PLAIN_UV: readonly [number, number] = [.9, .75];

/**
 * Leaf sprays, needle boughs and bark drawn once into one small texture, so every tree in
 * the landscape shares a single material. RGB is a brightness multiplier for the vertex
 * colour; alpha is the leaf outline.
 */
export function createLeafAtlas() {
  const shade = new Float32Array(ATLAS * ATLAS).fill(.7), alpha = new Float32Array(ATLAS * ATLAS);
  const random = landscapeRandom(90210);
  /** One leaf from (x, y), in tile units, pointing along `angle`. Later leaves lie on top. */
  const leaf = (tile: LeafTile, x: number, y: number, angle: number, length: number, width: number, brightness: number) => {
    const ox = LEAF_TILES[tile][0] * ATLAS, oy = LEAF_TILES[tile][1] * ATLAS, c = Math.cos(angle), s = Math.sin(angle);
    const cx = (x + c * length / 2) * TILE, cy = (y + s * length / 2) * TILE, reach = (length / 2 + .01) * TILE;
    for (let py = Math.max(5, Math.floor(cy - reach)); py <= Math.min(TILE - 6, cy + reach); py++) for (let px = Math.max(5, Math.floor(cx - reach)); px <= Math.min(TILE - 6, cx + reach); px++) {
      const dx = (px - x * TILE) / TILE, dy = (py - y * TILE) / TILE, along = (dx * c + dy * s) / length, across = (dy * c - dx * s) / width;
      if (along < 0 || along > 1) continue;
      const edge = Math.sin(Math.PI * Math.pow(along, .72)) * .5, inside = (edge - Math.abs(across)) * width * TILE;
      if (inside <= 0) continue;
      const i = (py + oy) * ATLAS + px + ox, cover = Math.min(1, inside), rib = 1 - .16 * Math.exp(-Math.abs(across) * 22);
      const lit = brightness * rib * (.86 + along * .2) * (across > 0 ? 1.05 : .93);
      shade[i] = shade[i] * (1 - cover) + lit * cover; alpha[i] = Math.max(alpha[i], cover);
    }
  };
  // Broad leaves radiate from a shaded heart; the ones painted last are nearest and brightest.
  for (let ring = 0; ring < 5; ring++) for (let i = 0; i < 34 - ring * 4; i++) {
    const a = random() * tau, r = (.35 - ring * .068) * Math.sqrt(.25 + random() * .75);
    leaf("broad", .5 + Math.cos(a) * r, .5 + Math.sin(a) * r, a + (random() - .5) * 1.7, .1 + random() * .05, .05 + random() * .018, .5 + ring * .1 + random() * .16);
  }
  // Hanging strands for willow and birch.
  for (let strand = 0; strand < 17; strand++) {
    const x = .12 + strand / 16 * .76 + (random() - .5) * .04, top = .9 - Math.abs(strand - 8) * .018 - random() * .05, length = .5 + random() * .3, bend = (random() - .5) * .12;
    for (let i = 0; i < 24; i++) {
      const t = i / 23, side = i % 2 ? 1 : -1;
      leaf("strand", x + bend * t * t, top - t * length, -Math.PI / 2 + side * (.75 + random() * .3), .07 + random() * .035, .026, .55 + random() * .42 + (strand % 3) * .05);
    }
  }
  // A needle bough: root at u = 0, tip at u = 1, side twigs swept toward the tip.
  for (let twig = 0; twig < 30; twig++) {
    const t = twig / 29, side = twig % 2 ? 1 : -1, x = .04 + t * .8, reach = (.42 - .3 * t) * (.8 + random() * .24) * Math.min(1, .5 + t * 3), sweep = side * (1.02 - t * .35);
    for (let i = 0; i < 20; i++) {
      const s = i / 19, bx = x + Math.cos(sweep) * reach * s, by = .5 + Math.sin(sweep) * reach * s;
      for (const lean of [-.75, .75]) leaf("needle", bx, by, sweep + lean + (random() - .5) * .3, .062 + random() * .02, .0165, .48 + s * .34 + random() * .24);
    }
  }
  for (let i = 0; i < 46; i++) for (const lean of [-.5, .5]) leaf("needle", .03 + i / 46 * .88, .5, lean + (random() - .5) * .25, .075, .02, .72 + random() * .2);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const i = (y + TILE) * ATLAS + x + TILE, u = x / TILE;
    alpha[i] = 1;
    shade[i] = u < .5 ? .72 + .2 * Math.sin(u * 150 + Math.sin(y * .05) * 2.4) * Math.sin(y * .032 + u * 40) + .1 * Math.sin(u * 410 + y * .11) : .84;
  }

  // Leaves must not dissolve with distance: each smaller level keeps the same covered area.
  const covered = (a: Float32Array, scale: number) => { let n = 0; for (const v of a) if (v * scale > .5) n++; return n / a.length; };
  const target = covered(alpha, 1), mipmaps: { data: Uint8Array; width: number; height: number }[] = [];
  let level = { size: ATLAS, shade, alpha };
  for (;;) {
    let low = 1, high = 1;
    if (level.size < ATLAS && level.size >= 8) { high = 6; for (let i = 0; i < 12; i++) { const mid = (low + high) / 2; if (covered(level.alpha, mid) < target) low = mid; else high = mid; } }
    const data = new Uint8Array(level.size * level.size * 4);
    for (let i = 0; i < level.alpha.length; i++) { const v = Math.max(0, Math.min(1, level.shade[i])) * 255; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = Math.min(1, level.alpha[i] * high) * 255; }
    mipmaps.push({ data, width: level.size, height: level.size });
    if (level.size === 1) break;
    const size = level.size / 2, next = { size, shade: new Float32Array(size * size), alpha: new Float32Array(size * size) };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let a = 0, weighted = 0, plain = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (y * 2 + dy) * level.size + x * 2 + dx; a += level.alpha[i]; weighted += level.shade[i] * level.alpha[i]; plain += level.shade[i]; }
      next.alpha[y * size + x] = a / 4; next.shade[y * size + x] = a > .01 ? weighted / a : plain / 4;
    }
    level = next;
  }
  const texture = new T.DataTexture(mipmaps[0].data, ATLAS, ATLAS);
  texture.mipmaps = mipmaps as unknown as typeof texture.mipmaps; texture.generateMipmaps = false;
  texture.magFilter = T.LinearFilter; texture.minFilter = T.LinearMipmapLinearFilter; texture.anisotropy = 4;
  texture.colorSpace = T.NoColorSpace; texture.needsUpdate = true;
  return texture;
}

/**
 * Leaf cards for one mass of foliage. Their normals follow the rounded mass and the whole
 * crown rather than each flat card, so light rolls softly over the tree.
 */
export function leafCards(options: { tile: LeafTile; center: P; size: P; crown: P; crownRadius: P; count: number; card: number; seed: number; color: number; droop?: number }) {
  const { tile, center, size, crown, crownRadius, count, card, seed, color, droop = 0 } = options, random = landscapeRandom(seed);
  const position: number[] = [], normal: number[] = [], uv: number[] = [], colors: number[] = [];
  const pigment = new T.Color(color), out = new T.Vector3(), face = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3(), corner = new T.Vector3(), n = new T.Vector3();
  const [u0, v0] = LEAF_TILES[tile];
  for (let i = 0; i < count; i++) {
    // An even spiral over the mass, never two cards in the same place.
    const y = 1 - (i + .5) / count * 1.7, ring = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + seed;
    out.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
    face.copy(out).add(n.set(random() - .5, random() - .3, random() - .5).multiplyScalar(.9)).normalize();
    if (droop) face.y *= 1 - droop;
    face.normalize(); right.set(0, 1, 0).cross(face); if (right.lengthSq() < .01) right.set(1, 0, 0); right.normalize(); up.copy(face).cross(right);
    if (!droop) { const roll = random() * tau, c = Math.cos(roll), s = Math.sin(roll); corner.copy(right); right.multiplyScalar(c).addScaledVector(up, s); up.multiplyScalar(c).addScaledVector(corner, -s); }
    const half = card * (.78 + random() * .44), tall = half * (droop ? 1.5 : 1), depth = .6 + random() * .28;
    const cx = center[0] + out.x * size[0] * depth, cy = center[1] + out.y * size[1] * depth - (droop ? tall * .35 : 0), cz = center[2] + out.z * size[2] * depth;
    const tone = .92 + random() * .16;
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      corner.set(cx, cy, cz).addScaledVector(right, s * half).addScaledVector(up, t * tall);
      position.push(corner.x, corner.y, corner.z);
      const px = (corner.x - crown[0]) / crownRadius[0], py = (corner.y - crown[1]) / crownRadius[1], pz = (corner.z - crown[2]) / crownRadius[2];
      n.set((corner.x - center[0]) / size[0] * .5 + px * .8, (corner.y - center[1]) / size[1] * .5 + py * .8 + .22, (corner.z - center[2]) / size[2] * .5 + pz * .8).normalize();
      normal.push(n.x, n.y, n.z); uv.push(u0 + (s * .5 + .5) * .5, v0 + (t * .5 + .5) * .5);
      // Deep in the crown and underneath it is cool and dark; exposed tips are warm.
      const exposed = T.MathUtils.clamp(Math.hypot(px, py, pz) * .62 + py * .3 + .12, 0, 1) * tone;
      colors.push(pigment.r * (.34 + .9 * exposed), pigment.g * (.42 + .76 * exposed), pigment.b * (.62 + .4 * exposed));
    }
  }
  return cardGeometry(position, normal, uv, colors);
}

/** A drooping conifer bough: a shallow roof of two needle cards with its ridge along the branch. */
export function boughCards(origin: P, bearing: number, reach: number, width: number, droop: number, color: number, seed: number, segments: number) {
  const random = landscapeRandom(seed), position: number[] = [], normal: number[] = [], uv: number[] = [], colors: number[] = [];
  const pigment = new T.Color(color), c = Math.cos(bearing), s = Math.sin(bearing), [u0, v0] = LEAF_TILES.needle, tone = .9 + random() * .2, tilt = (random() - .5) * .16;
  const ridge = (t: number): P => [origin[0] + c * reach * t, origin[1] + reach * (.1 * t - droop * t * t), origin[2] + s * reach * t];
  const wing = (t: number, side: number): P => { const r = ridge(t); return [r[0] - s * width * side, r[1] - width * (.44 + tilt * side), r[2] + c * width * side]; };
  const push = (p: P, t: number, side: number) => {
    position.push(...p);
    const nx = c * (.45 + t * .4) - s * side * .5, nz = s * (.45 + t * .4) + c * side * .5, length = Math.hypot(nx, .72, nz);
    normal.push(nx / length, .72 / length, nz / length); uv.push(u0 + t * .5, v0 + (.5 + side * .5) * .5);
    const light = (.4 + .62 * t) * (side ? .86 : 1.06) * tone;
    colors.push(pigment.r * (.3 + .86 * light), pigment.g * (.4 + .74 * light), pigment.b * (.56 + .46 * light));
  };
  for (let i = 0; i < segments; i++) for (const side of [-1, 1]) {
    const t = i / segments, next = (i + 1) / segments, a = ridge(t), b = ridge(next), d = wing(t, side), e = wing(next, side);
    push(a, t, 0); push(b, next, 0); push(e, next, side); push(a, t, 0); push(e, next, side); push(d, t, side);
  }
  return cardGeometry(position, normal, uv, colors);
}

function cardGeometry(position: number[], normal: number[], uv: number[], colors: number[]) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setAttribute("color", new T.Float32BufferAttribute(colors.map(v => Math.min(1, v)), 3));
  return g;
}

/** Leaves let light through: they keep their rounded shading on both sides and glow against the sun. */
export function applyLeafShading(material: T.MeshStandardMaterial, atlas: T.Texture) {
  material.map = atlas; material.alphaTest = .5; material.alphaToCoverage = true; material.side = T.DoubleSide; material.shadowSide = T.DoubleSide;
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        float leafBack = max(dot(normalize(-vViewPosition), airSunView), 0.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * airSunColor * leafBack * leafBack * leafBack * .16 * step(.02, vMapUv.y);`);
  };
  material.customProgramCacheKey = () => `${previousKey.call(material)}|leaf-v1`;
}

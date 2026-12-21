import * as T from "three";
import type { LandscapeLayout } from "./landscape-layout.ts";

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x: number, z: number) => {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967295;
};
const noise = (x: number, z: number, periodX = 0, periodZ = periodX) => {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const wrap = (a: number, period: number) => period ? (a % period + period) % period : a;
  const a = hash(wrap(ix, periodX), wrap(iz, periodZ)), b = hash(wrap(ix + 1, periodX), wrap(iz, periodZ));
  const c = hash(wrap(ix, periodX), wrap(iz + 1, periodZ)), d = hash(wrap(ix + 1, periodX), wrap(iz + 1, periodZ));
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
};
const texture = (pixels: Uint8Array, size: number) => {
  const t = new T.DataTexture(pixels, size, size);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = T.NoColorSpace;
  t.needsUpdate = true;
  return t;
};

function terrainTiles() {
  const size = 256, field = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // Sheared coordinates keep the fine marks diagonal and the tile seamless.
    const tuft = noise((x + y) / 8, y / 16, 32, 16);
    const stem = noise((x + y) / 2, y / 8, 128, 32);
    const grit = noise(x / 2, (y - x) / 4, 128, 64);
    field[y * size + x] = .14 + tuft * .38 + stem * .22 + smooth(.52, .83, grit) * .26;
  }
  const normals = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (field[y * size + (x + 1) % size] - field[y * size + (x + size - 1) % size]) * 2.4;
    const dy = (field[((y + 1) % size) * size + x] - field[((y + size - 1) % size) * size + x]) * 2.4;
    const inv = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    normals[i] = (-dx * inv * .5 + .5) * 255;
    normals[i + 1] = (-dy * inv * .5 + .5) * 255;
    normals[i + 2] = (inv * .5 + .5) * 255;
    normals[i + 3] = Math.round(255 * (.44 + .48 * field[i / 4]));
  }
  return texture(normals, size);
}

function waterTile() {
  const size = 64, pixels = new Uint8Array(size * size * 4), tau = Math.PI * 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * tau, v = y / size * tau;
    // Long broken wind lines, kept soft enough to avoid glitter in the distance.
    const wind = Math.cos(v * 4 + 1.2 * Math.sin(u) + .7 * Math.sin(u * 2 - v));
    const swell = Math.cos(u + v * 2 + .65 * Math.sin(u + v));
    const capillary = Math.cos(v * 9 - u * 2 + .7 * Math.sin(2 * u + v));
    const dx = wind * .12 + swell * .16 - capillary * .035;
    const dy = wind * .43 + swell * .14 + capillary * (.07 + .04 * swell);
    const inv = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    pixels[i] = (-dx * inv * .5 + .5) * 255;
    pixels[i + 1] = (-dy * inv * .5 + .5) * 255;
    pixels[i + 2] = (inv * .5 + .5) * 255; pixels[i + 3] = 255;
  }
  return texture(pixels, size);
}

/** Writes the painted ground colour at a point and returns how bare (rock, sand, snow) it is, 0–1. */
export type GroundShade = (x: number, y: number, z: number, nx: number, ny: number, nz: number, target: T.Color) => number;

/** Shared material detail, with all terrain/depth coloring baked at construction.
 * Owns only its two textures; the landscape owns the supplied materials and
 * geometries. No additional meshes, lights, reflection passes or triangles.
 */
export function createLandscapeSurfaces(layout: LandscapeLayout, groundMat: T.MeshStandardMaterial, waterMat: T.MeshStandardMaterial) {
  const palette = {
    pasture: new T.Color(0x86a63f), forest: new T.Color(0x5d8442), gorge: new T.Color(0x71944f), alpine: new T.Color(0x76a062),
    autumn: new T.Color(0xb98a45), coast: new T.Color(0x9bb066), wetland: new T.Color(0x669a4f),
  };
  const granite = new T.Color(0xbdb09b), darkStone = new T.Color(0x5a5f70);
  const straw = new T.Color(0xbdb361), wetGrass = new T.Color(0x48793f), lichen = new T.Color(0x7f8f58);
  const snow = new T.Color(0xf0f1e6), beach = new T.Color(0xdec494), shingle = new T.Color(0x9f987a);
  const shallow = new T.Color(0x63c4b2), deep = new T.Color(0x125069), waterline = new T.Color(0x36a09b);
  const color = new T.Color(), other = new T.Color(), point = new T.Vector3();
  const shade: GroundShade = (x, y, z, nx, ny, nz, target) => {
    const r = layout.regionAt(x), next = layout.regions[Math.min(layout.regions.length - 1, r.index + 1)];
    const route = layout.route(x), elevation = y - route.y;
    const transition = smooth(r.x + layout.span * .18, r.x + layout.span * .5, x);
    target.copy(palette[r.kind]).lerp(other.copy(palette[next.kind]), transition);
    // Global-coordinate variation keeps adjoining chunk edges seamless.
    const broad = noise(x * .005, z * .006);
    const fold = noise(x * .014 + z * .006, z * .009 - x * .004);
    const detail = noise(x * .034 + 12, z * .026);
    const slope = 1 - Math.abs(ny);
    // Moisture follows shallow swales. The dry patches stretch along the contours.
    const lowland = 1 - smooth(40, 135, elevation);
    const moisture = .65 * broad + .35 * fold;
    target.lerp(wetGrass, (1 - smooth(.28, .58, moisture)) * .73 * lowland);
    target.lerp(straw, smooth(.48, .76, moisture + (detail - .5) * .13) * .61 * lowland);
    // Downslope grain, shaded clefts, and warm granite faces read at mountain scale.
    const upward = elevation + (broad - .5) * 100;
    let bare = Math.max(smooth(.17, .48, slope), smooth(120, 330, upward));
    const seam = Math.abs(Math.sin(y * .031 + x * .012 - z * .009 + fold * 2.7));
    const aspect = clamp(.48 - nx * .42 + nz * .36);
    other.copy(darkStone).lerp(granite, clamp(aspect * .72 + smooth(.20, .82, seam) * .31 + (fold - .5) * .32));
    other.lerp(lichen, (1 - smooth(.14, .36, slope)) * (1 - smooth(250, 390, elevation)) * .37);
    target.lerp(other, bare);
    if (r.kind === "coast") {
      const beachHeight = y - layout.water(r).y;
      const sand = (1 - smooth(3, 19, Math.abs(beachHeight))) * (1 - smooth(.12, .38, slope));
      other.copy(shingle).lerp(beach, smooth(-2, 7, beachHeight) * .74 + fold * .25);
      target.lerp(other, sand); bare = Math.max(bare, sand);
    }
    if (r.kind === "alpine") {
      const snowLine = 320 + (broad - .5) * 105 + nx * 42;
      target.lerp(snow, smooth(snowLine, snowLine + 80, elevation) * (1 - smooth(.16, .53, slope)));
    }
    target.multiplyScalar(.92 + detail * .16);
    return bare;
  };
  const terrain = terrainTiles(), waterNormal = waterTile();
  terrain.anisotropy = 8; waterNormal.anisotropy = 4;
  groundMat.map = terrain;
  groundMat.bumpMap = null;
  groundMat.normalMap = terrain; groundMat.normalScale.set(.48, .48);
  groundMat.roughness = 1;
  groundMat.onBeforeCompile = shader => {
    // Both maps share one UV transform. The alpha channel modulates ground
    // brightness while RGB supplies the tangent-space normal.
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      vec4 landscapeSurface = texture2D(map, vMapUv);
      // The same tile again, far larger, breaks up repetition; on cliffs it runs down the face.
      vec4 landscapeBroad = texture2D(map, vMapUv * .117 + .31);
      vec3 landscapePoint = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
      float landscapeSteep = smoothstep(.88, .66, dot(normalize(vNormal), viewMatrix[1].xyz));
      vec4 landscapeCliff = texture2D(map, vec2(landscapePoint.y * .0085 + landscapeBroad.a * .06, dot(landscapePoint.xz, vec2(.0058, .0047))));
      landscapeSurface = mix(landscapeSurface, landscapeCliff, landscapeSteep * .6);
      // Fine blades and grit fade to their average before they could turn into stripes.
      float landscapeFine = 1.0 / (1.0 + dot(vViewPosition, vViewPosition) * 3.4e-5);
      landscapeSurface.a = mix(.665, landscapeSurface.a, .3 + landscapeFine * .7);
      // Uneven beds of rock: broad, tilted, and faded before they could shimmer in the distance.
      float landscapeBed = landscapePoint.y * .047 + dot(landscapePoint.xz, vec2(.006, -.004)) + landscapeCliff.a * 3.2;
      float landscapeStrata = smoothstep(-.35, .75, sin(landscapeBed) + .45 * sin(landscapeBed * 2.7 + 1.3));
      float landscapeNear = 1.0 / (1.0 + dot(vViewPosition, vViewPosition) * 2.4e-6);
      diffuseColor.rgb *= mix(1.0, mix(.96, .78 + landscapeStrata * .36, .35 + landscapeNear * .65), landscapeSteep) * (.66 + landscapeBroad.a * .52);
      // Close up, a face breaks into jointed blocks that each catch the light a little differently.
      vec2 landscapeFacet = vec2(0.0);
      float landscapeBlocks = landscapeSteep / (1.0 + dot(vViewPosition, vViewPosition) * 2.2e-5);
      if (landscapeBlocks > .02) {
        float bed = landscapePoint.y * .15 + dot(landscapePoint.xz, vec2(.014, -.011)) + (landscapeBroad.a + landscapeCliff.a) * 2.3;
        float row = floor(bed), along = dot(landscapePoint.xz, vec2(.062, .049)) + fract(sin(row * 12.99) * 437.5) * 9.0 + landscapeCliff.a * 2.6;
        float edge = min(min(fract(bed), 1.0 - fract(bed)) * 1.5, min(fract(along), 1.0 - fract(along)));
        vec2 block = fract(sin(vec2(dot(vec2(row, floor(along)), vec2(127.1, 311.7)), dot(vec2(row, floor(along)), vec2(269.5, 183.3)))) * 43758.5);
        float joint = smoothstep(.0, .10 + length(vViewPosition) * .0007, edge + (landscapeSurface.a - .665) * .12);
        landscapeFacet = (block - .5) * landscapeBlocks * 1.1;
        diffuseColor.rgb *= mix(1.0, (.84 + block.x * .30) * mix(.52, 1.0, joint), landscapeBlocks);
      }
      diffuseColor.rgb *= landscapeSurface.a * vec3(0.98749, 1.01371, 0.90302);
    `).replace("#include <normal_fragment_maps>", `
      vec3 mapN = landscapeSurface.rgb * 2.0 - 1.0;
      mapN.xy *= normalScale;
      mapN.xy = mapN.xy * max(landscapeFine, landscapeSteep * .55) + (landscapeBroad.xy * 2.0 - 1.0) * (.22 + landscapeSteep * .75 - landscapeBlocks * .5) + landscapeFacet;
      normal = normalize(tbn * mapN);
    `);
  };
  groundMat.customProgramCacheKey = () => "landscape-packed-terrain-v5";
  waterMat.color.set(0xffffff); waterMat.vertexColors = true;
  waterMat.normalMap = waterNormal; waterMat.normalScale.set(.59, .57);
  waterMat.roughness = .13; waterMat.metalness = .1; waterMat.opacity = .95; waterMat.envMapIntensity = .8;
  waterMat.onBeforeCompile = shader => {
    // A second, finer set of ripples crosses the first, so the surface never looks tiled.
    // The sky's own light and colour come from the shared reflection environment.
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
      vec3 landscapeRipple = texture2D(normalMap, vec2(vNormalMapUv.y, -vNormalMapUv.x) * 2.37 + .21).xyz * 2.0 - 1.0;
      float landscapeCalm = 1.0 / (1.0 + dot(vViewPosition, vViewPosition) * 5e-6);
      mapN.xy = (mapN.xy + landscapeRipple.xy * .7) * normalScale * (.16 + .84 * landscapeCalm);
      normal = normalize(tbn * mapN);
    `).replace("#include <opaque_fragment>", `
      float landscapeFacing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      diffuseColor.a = mix(diffuseColor.a, 1.0, landscapeFacing * landscapeFacing);
      #include <opaque_fragment>
    `);
  };
  waterMat.customProgramCacheKey = () => "landscape-water-v2";
  groundMat.needsUpdate = true; waterMat.needsUpdate = true;
  const bakedGround = new WeakSet<T.BufferGeometry>(), bakedWater = new WeakSet<T.BufferGeometry>();
  let lastTime = Number.NaN, disposed = false;
  return {
    shade,
    apply(group: T.Group) {
      if (disposed) return;
      group.updateWorldMatrix(true, true);
      group.traverse(object => {
        if (!(object instanceof T.Mesh)) return;
        const ground = object.material === groundMat, water = object.material === waterMat;
        if (!ground && !water) return;
        const geo = object.geometry, positions = geo.getAttribute("position"), normals = geo.getAttribute("normal");
        if (ground && !bakedGround.has(geo)) {
          bakedGround.add(geo);
          const colors = new Float32Array(positions.count * 3);
          for (let i = 0; i < positions.count; i++) {
            const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
            shade(x, y, z, normals.getX(i), normals.getY(i), normals.getZ(i), color);
            colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
          }
          geo.setAttribute("color", new T.BufferAttribute(colors, 3));
        } else if (water && !bakedWater.has(geo)) {
          bakedWater.add(geo);
          const colors = new Float32Array(positions.count * 3), uvs = new Float32Array(positions.count * 2);
          const faceNormal = new T.Vector3().fromBufferAttribute(normals, 0)
            .applyNormalMatrix(new T.Matrix3().getNormalMatrix(object.matrixWorld));
          const horizontal = Math.abs(faceNormal.y) > .5;
          const waterRegion = layout.regionAt(object.position.x), coastal = waterRegion.kind === "coast";
          for (let i = 0; i < positions.count; i++) {
            point.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
            const depth = Math.max(0, point.y - layout.height(point.x, point.z));
            // Existing coastal cross-shore rows carry a shallow-to-deep tint.
            const depthTint = coastal ? smooth(5, 520, waterRegion.z - 105 - point.z) : smooth(.5, 13, depth);
            color.copy(shallow).lerp(waterline, smooth(0, .24, depthTint)).lerp(deep, horizontal ? smooth(.06, .94, depthTint) : .18);
            colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
            const rippleScale = coastal ? 90 : 40;
            uvs[i * 2] = point.x / rippleScale; uvs[i * 2 + 1] = (horizontal ? point.z : point.y) / rippleScale;
          }
          geo.setAttribute("color", new T.BufferAttribute(colors, 3));
          geo.setAttribute("uv", new T.BufferAttribute(uvs, 2));
        }
      });
    },
    update(time: number) {
      if (lastTime === time || disposed) return;
      lastTime = time;
      waterNormal.offset.set(time * .008, time * .004);
    },
    dispose() {
      if (disposed) return; disposed = true;
      terrain.dispose(); waterNormal.dispose();
    },
  };
}

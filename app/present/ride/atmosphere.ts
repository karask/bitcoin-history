import * as T from "three";

/**
 * Light, sky and air for the whole ride, as one continuous arc: the tour leaves at dawn,
 * crosses a full day and a starlit night, and arrives at a new sunrise. The arc follows
 * position along the track, so a stop always has the same light however it is reached.
 * It is scenery, not data: nothing about an event or a price sets the time of day.
 */
export type Mood = {
  /** Degrees. Azimuth 0 is straight ahead down the track, 90 is the rider's right. */
  azimuth: number; elevation: number;
  sun: number; sunIntensity: number;
  zenith: number; horizon: number; glow: number; glowStrength: number;
  cloudLit: number; cloudShade: number; cover: number;
  ground: number; ambient: number; haze: number; exposure: number;
  /** 0 in daylight, 1 when stars are out. */
  night: number;
  /** How far the lanterns and exhibit lamps are turned up. */
  lamps: number;
};

export const DAY_ARC: readonly (readonly [number, Mood])[] = [
  [0, { azimuth: -52, elevation: 13, sun: 0xffc58c, sunIntensity: 4, zenith: 0x5a94d2, horizon: 0xf7d9c2, glow: 0xffbe85, glowStrength: .9, cloudLit: 0xffe9d2, cloudShade: 0xaaa3bd, cover: .45, ground: 0x6d7558, ambient: 1, haze: .00024, exposure: 1.24, night: 0, lamps: .55 }],
  [.13, { azimuth: -96, elevation: 34, sun: 0xffe6bd, sunIntensity: 4.8, zenith: 0x2f7cc6, horizon: 0xcfe2e6, glow: 0xffe2b4, glowStrength: .5, cloudLit: 0xfffaf0, cloudShade: 0x9fb3c6, cover: .48, ground: 0x66704a, ambient: 1, haze: .00016, exposure: 1.2, night: 0, lamps: .12 }],
  [.34, { azimuth: -138, elevation: 50, sun: 0xfff0d2, sunIntensity: 5, zenith: 0x1f6dbd, horizon: 0xc3deea, glow: 0xfff0d0, glowStrength: .35, cloudLit: 0xffffff, cloudShade: 0x9db4ca, cover: .44, ground: 0x6b7548, ambient: 1, haze: .00014, exposure: 1.18, night: 0, lamps: .08 }],
  [.52, { azimuth: -205, elevation: 36, sun: 0xffe2ae, sunIntensity: 5, zenith: 0x2a70b6, horizon: 0xdbe1d6, glow: 0xffdda0, glowStrength: .5, cloudLit: 0xfff4de, cloudShade: 0xa0aabb, cover: .50, ground: 0x726c42, ambient: 1, haze: .00016, exposure: 1.2, night: 0, lamps: .12 }],
  [.65, { azimuth: -262, elevation: 16, sun: 0xffbb6c, sunIntensity: 5, zenith: 0x3f74ae, horizon: 0xf7cf95, glow: 0xffa850, glowStrength: 1, cloudLit: 0xffdca6, cloudShade: 0x94849a, cover: .48, ground: 0x6d5b3a, ambient: 1, haze: .00024, exposure: 1.24, night: 0, lamps: .45 }],
  [.75, { azimuth: -326, elevation: 7, sun: 0xff9455, sunIntensity: 3.2, zenith: 0x3c4f8d, horizon: 0xf29a68, glow: 0xff7a3c, glowStrength: 1.25, cloudLit: 0xffa777, cloudShade: 0x6b5480, cover: .48, ground: 0x4c4040, ambient: 1, haze: .00026, exposure: 1.35, night: .12, lamps: .85 }],
  // The sun goes down behind the far ranges, and what comes up again is the moon.
  [.79, { azimuth: -326, elevation: 1, sun: 0xd98a86, sunIntensity: 1, zenith: 0x24386f, horizon: 0xa98090, glow: 0xff8a5c, glowStrength: 1.1, cloudLit: 0xd08f8c, cloudShade: 0x4a4467, cover: .50, ground: 0x3b3f44, ambient: 1.15, haze: .00024, exposure: 1.45, night: .5, lamps: 1 }],
  [.83, { azimuth: -300, elevation: 24, sun: 0x9db9ef, sunIntensity: 1.9, zenith: 0x0f2150, horizon: 0x44598c, glow: 0x7f90c6, glowStrength: .5, cloudLit: 0x7f92bf, cloudShade: 0x222c4d, cover: .52, ground: 0x1c2738, ambient: 1.25, haze: .0002, exposure: 1.5, night: 1, lamps: 1 }],
  [.9, { azimuth: -318, elevation: 32, sun: 0xa9c2f0, sunIntensity: 1.9, zenith: 0x122755, horizon: 0x596b98, glow: 0x9198c4, glowStrength: .5, cloudLit: 0x8b9bc4, cloudShade: 0x283355, cover: .48, ground: 0x202c3a, ambient: 1.25, haze: .0002, exposure: 1.5, night: .9, lamps: 1 }],
  [.94, { azimuth: -388, elevation: 1, sun: 0xd78f9c, sunIntensity: 1.1, zenith: 0x2f4f92, horizon: 0xc79aa0, glow: 0xf58a68, glowStrength: 1, cloudLit: 0xc994a4, cloudShade: 0x4b4470, cover: .48, ground: 0x343a46, ambient: 1.15, haze: .00024, exposure: 1.45, night: .4, lamps: 1 }],
  [1, { azimuth: -392, elevation: 12, sun: 0xffb977, sunIntensity: 4.2, zenith: 0x4b82c6, horizon: 0xffc79b, glow: 0xff9d58, glowStrength: 1.15, cloudLit: 0xffd3ab, cloudShade: 0x8d7f9f, cover: .46, ground: 0x5c5a45, ambient: 1, haze: .00024, exposure: 1.26, night: 0, lamps: .7 }],
];

const colorKeys = ["sun", "zenith", "horizon", "glow", "cloudLit", "cloudShade", "ground"] as const;
const numberKeys = ["azimuth", "elevation", "sunIntensity", "glowStrength", "cover", "ambient", "haze", "exposure", "night", "lamps"] as const;
type ColorKey = typeof colorKeys[number];
type NumberKey = typeof numberKeys[number];
export type SampledMood = Record<ColorKey, T.Color> & Record<NumberKey, number> & { direction: T.Vector3 };

export function createMood(): SampledMood {
  const mood = { direction: new T.Vector3(0, 1, 0) } as SampledMood;
  for (const key of colorKeys) mood[key] = new T.Color();
  for (const key of numberKeys) mood[key] = 0;
  return mood;
}

const mixed = new T.Color();
/** The light at `u` (0–1 along the track), written into `target` without allocating. */
export function sampleMood(u: number, target: SampledMood): SampledMood {
  const at = Math.max(0, Math.min(1, u));
  let i = 0; while (i < DAY_ARC.length - 2 && DAY_ARC[i + 1][0] <= at) i++;
  const [from, a] = DAY_ARC[i], [to, b] = DAY_ARC[i + 1];
  const raw = Math.max(0, Math.min(1, (at - from) / (to - from))), t = raw * raw * (3 - 2 * raw);
  for (const key of colorKeys) target[key].setHex(a[key]).lerp(mixed.setHex(b[key]), t);
  for (const key of numberKeys) target[key] = a[key] + (b[key] - a[key]) * t;
  const azimuth = target.azimuth * Math.PI / 180, elevation = target.elevation * Math.PI / 180;
  target.direction.set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
  return target;
}

const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1440662683);
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967295;
};
/** Value noise that repeats after `period` cells, so its texture tiles without a seam. */
const tileNoise = (x: number, y: number, period: number, seed: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = (n: number) => (n % period + period) % period;
  const a = hash(w(ix), w(iy), seed), b = hash(w(ix + 1), w(iy), seed), c = hash(w(ix), w(iy + 1), seed), d = hash(w(ix + 1), w(iy + 1), seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
};
/** R: soft cloud masses. G: finer billows, also the outline of the far ranges. */
function noiseTexture() {
  const size = 128, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0;
    for (let octave = 0, amplitude = .5, period = 4; octave < 5; octave++, amplitude *= .5, period *= 2) {
      const n = tileNoise(x / size * period, y / size * period, period, octave);
      r += n * amplitude; g += (1 - Math.abs(tileNoise(x / size * period * 2, y / size * period * 2, period * 2, octave + 9) * 2 - 1)) * amplitude;
    }
    const i = (y * size + x) * 4;
    pixels[i] = r / .96875 * 255; pixels[i + 1] = g / .96875 * 255; pixels[i + 2] = hash(x, y, 77) * 255; pixels[i + 3] = 255;
  }
  const t = new T.DataTexture(pixels, size, size);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.colorSpace = T.NoColorSpace; t.needsUpdate = true;
  return t;
}

/**
 * Solid things are drawn nearest-first by kind, so the two costliest surfaces, the painted
 * ground and the clouded sky, are only worked out where nothing stands in front of them.
 */
export const DRAW_ORDER = { cart: -1, ground: 1, sky: 2 } as const;

export type AtmosphereUniforms = ReturnType<typeof createAtmosphereUniforms>;
/** Shared by the sky and by every outdoor material, so land and air always agree. */
export function createAtmosphereUniforms() {
  return {
    airSunView: { value: new T.Vector3(0, 0, -1) }, airHorizon: { value: new T.Color(0xc3deea) }, airGlow: { value: new T.Color(0xfff0d0) },
    airGlowStrength: { value: .4 }, airHaze: { value: .0002 }, airSunColor: { value: new T.Color(0xffffff) }, airClear: { value: 0 }, airLamps: { value: 0 },
  };
}

/**
 * Distance haze takes the colour of the sky behind it and warms toward the sun. It is
 * applied before tone mapping, so the far hills meet the sky exactly, both when the ride
 * draws straight to the screen and when it goes through the finishing pass.
 * `glow` geometry attributes (lantern glass, house windows) light up with the lamps.
 */
export function applyAtmosphere(material: T.MeshStandardMaterial, uniforms: AtmosphereUniforms, glow = false) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
  material.fog = false;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    if (glow) {
      shader.vertexShader = `attribute float glow; varying float vGlow;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vGlow = glow;")}`;
      shader.fragmentShader = `varying float vGlow;\n${shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, .56, .2) * vGlow * airLamps * 2.6;")}`;
    }
    shader.fragmentShader = `uniform vec3 airSunView, airHorizon, airGlow, airSunColor; uniform float airGlowStrength, airHaze, airLamps, airClear;\n${shader.fragmentShader
      .replace("#include <opaque_fragment>", `
        #include <opaque_fragment>
        float airDistance = max(0.0, length(vViewPosition) - airClear) * airHaze;
        float airAmount = 1.0 - exp(-airDistance * airDistance - airDistance * .22);
        float airSun = max(dot(normalize(-vViewPosition), airSunView), 0.0);
        vec3 airColor = mix(airHorizon, airGlow, min(1.0, airSun * airSun * airSun * airGlowStrength * .62));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, airColor, airAmount * .94);
      `)}`;
  };
  material.customProgramCacheKey = () => `${previousKey.call(material)}|air-v2${glow ? "-glow" : ""}`;
  return material;
}

const skyVertex = /* glsl */`
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
    gl_Position = p.xyww; // Always the far plane: the sky never clips and never parallaxes.
  }`;
const skyFragment = /* glsl */`
  varying vec3 vDirection;
  uniform sampler2D noise;
  uniform vec3 sunDirection, sunColor, zenith, horizon, glow, cloudLit, cloudShade, ground;
  uniform float glowStrength, cover, night, time, probe;
  float cloud(vec2 p) {
    vec4 a = texture2D(noise, p), b = texture2D(noise, p * 3.1 + .37), c = texture2D(noise, p * 8.3 - .19);
    return a.r * .66 + b.r * .16 + b.g * .1 + c.g * .08;
  }
  void main() {
    vec3 d = normalize(vDirection);
    float up = max(d.y, 0.0), s = max(dot(d, sunDirection), 0.0);
    vec3 color = mix(horizon, zenith, 1.0 - exp(-up * 3.4));
    color = mix(color, glow, min(.94, pow(s, 3.0) * exp(-up * 3.2) * glowStrength * .72));
    color += glow * (pow(s, 28.0) * .22 + pow(s, 260.0) * .8) * glowStrength;

    if (night > .01 && probe < .5) {
      // Stars sit on a cube-face grid; the finest ones fade out near the horizon.
      vec3 a = abs(d); vec2 g = a.y > max(a.x, a.z) ? d.xz / a.y : a.x > a.z ? d.yz / a.x + 3.0 : d.xy / a.z + 7.0;
      vec2 cell = floor(g * 74.0), f = fract(g * 74.0) - .5;
      vec4 r = texture2D(noise, (cell + .5) / 128.0);
      float pick = step(.89, r.b), size = mix(.05, .13, fract(r.b * 91.7));
      color += pick * smoothstep(size, 0.0, length(f + (vec2(fract(r.b * 37.0), fract(r.b * 71.0)) - .5) * .55)) * night * smoothstep(.03, .3, d.y) * mix(vec3(.75, .85, 1.0), vec3(1.0, .88, .72), fract(r.b * 53.0)) * 1.5;
      float band = exp(-pow(dot(d, normalize(vec3(.35, .42, .84))) * 3.4, 2.0));
      color += night * band * texture2D(noise, g * .9).r * vec3(.05, .055, .1) * smoothstep(0.0, .4, d.y);
    }

    float veil = 0.0;
    if (d.y > .015) {
      vec2 p = d.xz / (d.y + .16) * .19 + time * vec2(.0009, .00035);
      float density = cloud(p), toward = cloud(p + sunDirection.xz * .03 + d.xz * .008);
      veil = smoothstep(cover, cover + .13, density) * smoothstep(.015, .16, d.y);
      float light = clamp(.56 + (density - toward) * 5.2 - (density - cover) * .85, 0.0, 1.0);
      vec3 mass = mix(cloudShade, cloudLit, light) + glow * pow(s, 7.0) * (1.0 - veil * .55) * glowStrength * .5;
      color = mix(color, mix(mass, color, exp(-up * 9.0) * .55), veil * .93);
    }

    // The sun, and at night the moon, dim behind cloud.
    float radius = mix(.99962, .99978, night);
    color += sunColor * smoothstep(radius - .00016, radius + .00008, s) * mix(26.0, 3.2, night) * (1.0 - veil * .9) * (1.0 - probe);

    if (d.y < .2) {
      // Far ranges, one behind another, so no open view ends in a blank edge.
      float turn = atan(d.z, d.x) / 6.2831853;
      vec3 air = mix(horizon, glow, min(1.0, pow(s, 3.0) * glowStrength * .62));
      for (int i = 0; i < 3; i++) {
        float n = float(i);
        float ridge = .058 - n * .019 + (texture2D(noise, vec2(turn * (3.0 + n * 2.0) + n * .31, .17 + n * .29)).g - .5) * (.085 - n * .012);
        color = mix(color, mix(air, mix(zenith, ground, .35 + n * .1) * .62, .2 + n * .14), smoothstep(ridge + .0022, ridge - .0022, d.y));
      }
      color = mix(color, mix(air, ground * .55, probe), smoothstep(.004, -.03, d.y));
    }
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Sky dome, sun and ambient light, updated together from one position on the track. */
export function createAtmosphere(renderer: T.WebGLRenderer, scene: T.Scene, air: AtmosphereUniforms) {
  const mood = sampleMood(0, createMood()), noise = noiseTexture();
  const uniforms = {
    noise: { value: noise }, sunDirection: { value: mood.direction }, sunColor: { value: mood.sun }, zenith: { value: mood.zenith }, horizon: { value: mood.horizon },
    glow: { value: mood.glow }, cloudLit: { value: mood.cloudLit }, cloudShade: { value: mood.cloudShade }, ground: { value: mood.ground },
    glowStrength: { value: 0 }, cover: { value: 0 }, night: { value: 0 }, time: { value: 0 }, probe: { value: 0 },
  };
  const material = new T.ShaderMaterial({ uniforms, vertexShader: skyVertex, fragmentShader: skyFragment, side: T.BackSide, depthWrite: false, depthFunc: T.LessEqualDepth });
  const geometry = new T.SphereGeometry(10, 32, 24);
  const sky = new T.Mesh(geometry, material); sky.frustumCulled = false; sky.renderOrder = DRAW_ORDER.sky; sky.name = "sky";
  // The same sky lights and is reflected by rails, water, brass and glass.
  const probeScene = new T.Scene(); probeScene.add(new T.Mesh(geometry, material));
  const pmrem = new T.PMREMGenerator(renderer);
  let environment: T.WebGLRenderTarget | undefined, environmentU = Number.NaN;
  const sun = new T.DirectionalLight(0xffffff, 1), fill = new T.HemisphereLight(0xffffff, 0x888888, .5);
  scene.add(sky, fill, sun, sun.target);
  const haze = new T.FogExp2(0xffffff, .0002); scene.fog = haze;
  const white = new T.Color(1, 1, 1);
  return {
    mood, sun,
    update(u: number, time: number, camera: T.Camera, altitude = 0) {
      sampleMood(u, mood);
      // Seen from high above, the land below stays clear and its far edges sink into mist.
      air.airClear.value = altitude * 1.55; mood.haze *= 1 + altitude / 420;
      uniforms.glowStrength.value = mood.glowStrength; uniforms.cover.value = mood.cover; uniforms.night.value = mood.night; uniforms.time.value = time;
      sun.color.copy(mood.sun); sun.intensity = mood.sunIntensity;
      fill.color.copy(mood.zenith).lerp(mood.horizon, .55).lerp(white, .25); fill.groundColor.copy(mood.ground); fill.intensity = .55 + mood.night * .7;
      haze.color.copy(mood.horizon); haze.density = mood.haze * .7;
      air.airHorizon.value.copy(mood.horizon); air.airGlow.value.copy(mood.glow); air.airGlowStrength.value = mood.glowStrength;
      air.airHaze.value = mood.haze; air.airSunColor.value.copy(mood.sun).multiplyScalar(mood.sunIntensity); air.airLamps.value = mood.lamps;
      air.airSunView.value.copy(mood.direction).transformDirection(camera.matrixWorldInverse);
      scene.environmentIntensity = mood.ambient; renderer.toneMappingExposure = mood.exposure;
      // Reflections refresh in steps too small to see, never on every frame.
      if (!environment || Math.abs(u - environmentU) > .018) {
        environmentU = u; uniforms.probe.value = 1;
        const next = pmrem.fromScene(probeScene, 0, .1, 100, { size: 128 });
        uniforms.probe.value = 0;
        scene.environment = next.texture; environment?.dispose(); environment = next;
      }
    },
    dispose() { environment?.dispose(); pmrem.dispose(); geometry.dispose(); material.dispose(); noise.dispose(); sun.dispose(); scene.environment = null; },
  };
}
export type Atmosphere = ReturnType<typeof createAtmosphere>;

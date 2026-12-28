import * as T from "three";

const vertex = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const depthTools = /* glsl */`
  uniform sampler2D depth; uniform float near, far; uniform vec2 lens, full;
  // Half-size pixels fall exactly between four depth texels; always read a texel's centre.
  float viewDistance(vec2 uv) { float z = texture2D(depth, (floor(uv * full) + .5) / full).x; return near * far / (far - z * (far - near)); }
  vec3 viewPoint(vec2 uv) { float d = viewDistance(uv); return vec3((uv * 2.0 - 1.0) * lens * d, -d); }`;

/** Contact shading from the frame's own depth: no second geometry pass. */
const contactFragment = /* glsl */`
  uniform float radius; ${depthTools}
  void main() {
    vec2 uv = (floor(gl_FragCoord.xy) * 2.0 + .5) / full;
    vec3 p = viewPoint(uv);
    if (-p.z > 240.0) { gl_FragColor = vec4(1.0); return; }
    vec2 texel = 1.0 / full;
    vec3 r = viewPoint(uv + vec2(texel.x, 0.0)) - p, l = p - viewPoint(uv - vec2(texel.x, 0.0));
    vec3 u = viewPoint(uv + vec2(0.0, texel.y)) - p, b = p - viewPoint(uv - vec2(0.0, texel.y));
    vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
    // A repeating 4 × 4 set of rotations, which the 4 × 4 blur below averages out exactly.
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
    float spin = (mod(cell.x * 5.0 + cell.y * 9.0 + floor(cell.y * .5) * 2.0, 16.0) + .5) / 16.0 * 6.2831853;
    vec2 reach = min(vec2(.09), radius / (lens * -p.z) * .5);
    float sum = 0.0;
    for (int i = 0; i < 11; i++) {
      float t = (float(i) + .5) / 11.0, a = spin + t * 24.5;
      vec3 v = viewPoint(uv + vec2(cos(a), sin(a)) * t * reach) - p;
      float vv = dot(v, v), f = max(radius * radius - vv, 0.0) / (radius * radius);
      sum += f * f * max(dot(v, n) - .06 + p.z * .0016, 0.0) / (vv + .04);
    }
    float ao = max(0.0, 1.0 - sum * radius * .42);
    // Not on the rider's own car, and not where a far pixel would span the whole radius.
    gl_FragColor = vec4(mix(ao, 1.0, max(smoothstep(120.0, 240.0, -p.z), smoothstep(9.0, 4.0, -p.z))), 0.0, 0.0, 1.0);
  }`;
const contactBlurFragment = /* glsl */`
  varying vec2 vUv; uniform vec2 texel; uniform sampler2D source; ${depthTools}
  void main() {
    vec2 inset = .5 / full; float d = viewDistance(vUv - inset), sum = 0.0, total = 0.0;
    for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) {
      vec2 at = vUv + vec2(float(x), float(y)) * texel;
      float w = 1.0 / (.02 + abs(viewDistance(at - inset) - d) / d * 18.0);
      sum += texture2D(source, at).r * w; total += w;
    }
    gl_FragColor = vec4(sum / total, 0.0, 0.0, 1.0);
  }`;
const brightFragment = /* glsl */`
  varying vec2 vUv; uniform sampler2D source; uniform vec2 texel;
  vec3 pick(vec2 o) { vec3 c = min(texture2D(source, vUv + o * texel).rgb, vec3(30.0)); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(1.15, 2.6, l) / (1.0 + l * .16); }
  void main() { gl_FragColor = vec4((pick(vec2(-1.0)) + pick(vec2(1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, -1.0))) * .25, 1.0); }`;
const downFragment = /* glsl */`
  varying vec2 vUv; uniform sampler2D source; uniform vec2 texel;
  void main() {
    vec3 c = texture2D(source, vUv).rgb * 4.0;
    c += texture2D(source, vUv - texel).rgb + texture2D(source, vUv + texel).rgb;
    c += texture2D(source, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(source, vUv + vec2(-texel.x, texel.y)).rgb;
    gl_FragColor = vec4(c / 8.0, 1.0);
  }`;
const upFragment = /* glsl */`
  varying vec2 vUv; uniform sampler2D source, wide; uniform vec2 texel; uniform float spread;
  void main() {
    vec3 c = texture2D(wide, vUv + vec2(-2.0 * texel.x, 0.0)).rgb + texture2D(wide, vUv + vec2(2.0 * texel.x, 0.0)).rgb;
    c += texture2D(wide, vUv + vec2(0.0, -2.0 * texel.y)).rgb + texture2D(wide, vUv + vec2(0.0, 2.0 * texel.y)).rgb;
    c += 2.0 * (texture2D(wide, vUv + texel).rgb + texture2D(wide, vUv - texel).rgb);
    c += 2.0 * (texture2D(wide, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(wide, vUv + vec2(-texel.x, texel.y)).rgb);
    gl_FragColor = vec4(texture2D(source, vUv).rgb + c / 12.0 * spread, 1.0);
  }`;
/** Soft shafts of light: open sky smeared away from the sun, blocked by whatever is in front. */
const shaftFragment = /* glsl */`
  varying vec2 vUv; uniform sampler2D source, depth; uniform vec2 sunAt; uniform float aspect;
  void main() {
    vec2 stride = (sunAt - vUv) / 18.0 * .8, at = vUv + stride * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    vec3 sum = vec3(0.0); float weight = 1.0;
    for (int i = 0; i < 18; i++) {
      vec2 q = clamp(at, 0.0, 1.0);
      vec2 away = (q - sunAt) * vec2(aspect, 1.0);
      sum += min(texture2D(source, q).rgb, vec3(3.0)) * step(.99999, texture2D(depth, q).x) * weight * smoothstep(.62, 0.0, length(away));
      at += stride; weight *= .94;
    }
    gl_FragColor = vec4(sum / 18.0, 1.0);
  }`;
const finishFragment = /* glsl */`
  varying vec2 vUv; uniform sampler2D source, contact, bloom, shafts; uniform float shaftStrength, night; uniform vec2 size;
  void main() {
    vec3 c = texture2D(source, vUv).rgb;
    float ao = texture2D(contact, vUv).r;
    // Shade falls cool and never to black; bright light is left alone.
    c *= mix(vec3(ao * .8 + .2, ao * .78 + .22, ao * .74 + .26), vec3(1.0), smoothstep(.9, 3.0, max(c.r, max(c.g, c.b))));
    c += texture2D(bloom, vUv).rgb * .11 + texture2D(shafts, vUv).rgb * shaftStrength;
    vec2 q = (vUv - .5) * vec2(min(size.x / size.y, 1.6) / 1.6, 1.0);
    c *= 1.0 - smoothstep(.18, .95, dot(q, q) * 2.0) * .42;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    float l = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722));
    // A light print grade: cooler shade, warmer highlights, a little more colour.
    gl_FragColor.rgb = mix(vec3(l), gl_FragColor.rgb, 1.1 - night * .06);
    gl_FragColor.rgb *= mix(vec3(.965, .995, 1.045), vec3(1.025, 1.0, .965), smoothstep(.04, .6, l));
    #include <colorspace_fragment>
    gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.0;
  }`;

/**
 * The finishing pass: multisampled HDR frame, contact shading, bloom, light shafts and a
 * gentle print grade. Everything after the scene itself runs at half resolution or less.
 * Returns null where the browser cannot render to half-float targets; the ride then draws
 * straight to the screen with the same sky, light and materials.
 */
export function createFinish(renderer: T.WebGLRenderer) {
  if (!renderer.extensions.has("EXT_color_buffer_float") && !renderer.extensions.has("EXT_color_buffer_half_float")) return null;
  const color = (samples = 0) => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
  const frame = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4, depthBuffer: true });
  frame.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const small = () => new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const contactRaw = small(), contact = small(), shafts = color();
  const down = Array.from({ length: 6 }, () => color()), up = Array.from({ length: 5 }, () => color());
  // Stand-ins for the effects when they are switched off: full light, no glow.
  const plain = (value: number) => { const t = new T.DataTexture(new Uint8Array([value, value, value, 255]), 1, 1); t.needsUpdate = true; return t; };
  const white = plain(255), black = plain(0);
  const targets = [frame, contactRaw, contact, shafts, ...down, ...up];
  const lens = { value: new T.Vector2() }, full = { value: new T.Vector2(1, 1) }, near = { value: .1 }, far = { value: 1000 }, depth = { value: frame.depthTexture };
  const pass = (fragmentShader: string, uniforms: Record<string, T.IUniform>) => new T.ShaderMaterial({ vertexShader: vertex, fragmentShader, depthTest: false, depthWrite: false, uniforms: { texel: { value: new T.Vector2() }, source: { value: null }, ...uniforms } });
  const contactPass = pass(contactFragment, { depth, near, far, lens, full, radius: { value: 2.6 } });
  const contactBlur = pass(contactBlurFragment, { depth, near, far, lens, full });
  const bright = pass(brightFragment, {}), shrink = pass(downFragment, {}), grow = pass(upFragment, { wide: { value: null }, spread: { value: 1 } });
  const shaftPass = pass(shaftFragment, { depth, sunAt: { value: new T.Vector2() }, aspect: { value: 1 } });
  const finish = pass(finishFragment, { contact: { value: contact.texture }, bloom: { value: up[0].texture }, shafts: { value: shafts.texture }, shaftStrength: { value: 0 }, night: { value: 0 }, size: { value: new T.Vector2(1, 1) } });
  const passes = [contactPass, contactBlur, bright, shrink, grow, shaftPass, finish];
  for (const p of passes) if (p !== finish) p.toneMapped = false;
  const triangle = new T.BufferGeometry();
  triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  triangle.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new T.Mesh(triangle, finish); quad.frustumCulled = false;
  const stage = new T.Scene(); stage.add(quad);
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), sunAt = new T.Vector3(), facing = new T.Vector3();
  const run = (material: T.ShaderMaterial, source: T.Texture | null, target: T.WebGLRenderTarget | null) => {
    if (source) {
      material.uniforms.source.value = source;
      const image = source.image as { width: number; height: number }; material.uniforms.texel.value.set(1 / image.width, 1 / image.height);
    }
    quad.material = material; renderer.setRenderTarget(target); renderer.render(stage, flat);
  };
  return {
    /** Where the scene itself is drawn. */
    frame,
    setSize(width: number, height: number) {
      frame.setSize(width, height); full.value.set(width, height); finish.uniforms.size.value.set(width, height); shaftPass.uniforms.aspect.value = width / height;
      let w = Math.max(1, width >> 1), h = Math.max(1, height >> 1);
      contactRaw.setSize(w, h); contact.setSize(w, h);
      down.forEach((target, i) => { target.setSize(w, h); up[i]?.setSize(w, h); if (i === 1) shafts.setSize(w, h); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); });
    },
    /** `effects` off keeps the same materials, edges and print grade, and only leaves out contact shade, bloom and shafts. */
    render(scene: T.Scene, camera: T.PerspectiveCamera, sun: T.Vector3, night: number, effects = true) {
      renderer.setRenderTarget(frame); renderer.render(scene, camera);
      // The finishing quads must neither redraw the shadow map nor clear each other.
      const shadows = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      finish.uniforms.contact.value = effects ? contact.texture : white; finish.uniforms.bloom.value = effects ? up[0].texture : black;
      if (!effects) {
        finish.uniforms.shaftStrength.value = 0; finish.uniforms.night.value = night;
        run(finish, frame.texture, null); renderer.shadowMap.autoUpdate = shadows; return;
      }
      const tan = Math.tan(camera.fov * Math.PI / 360); lens.value.set(tan * camera.aspect, tan); near.value = camera.near; far.value = camera.far;
      run(contactPass, null, contactRaw);
      run(contactBlur, contactRaw.texture, contact);
      run(bright, frame.texture, down[0]);
      for (let i = 1; i < down.length; i++) run(shrink, down[i - 1].texture, down[i]);
      for (let i = up.length - 1; i >= 0; i--) {
        const wide = i === up.length - 1 ? down[i + 1] : up[i + 1];
        grow.uniforms.wide.value = wide.texture; grow.uniforms.source.value = down[i].texture;
        grow.uniforms.texel.value.set(.5 / wide.width, .5 / wide.height); run(grow, null, up[i]);
      }
      // Shafts only while the sun is ahead of the camera, fading before it leaves the frame.
      const ahead = camera.getWorldDirection(facing).dot(sun);
      sunAt.copy(camera.position).addScaledVector(sun, 1000).project(camera);
      const edge = Math.max(Math.abs(sunAt.x), Math.abs(sunAt.y)), low = 1 - T.MathUtils.smoothstep(sun.y, .3, .62);
      const strength = ahead > 0 ? (1 - T.MathUtils.smoothstep(edge, .9, 1.6)) * low * (1 - night) * .34 : 0;
      finish.uniforms.shaftStrength.value = strength; finish.uniforms.night.value = night;
      if (strength > .001) { shaftPass.uniforms.sunAt.value.set(sunAt.x * .5 + .5, sunAt.y * .5 + .5); run(shaftPass, frame.texture, shafts); }
      run(finish, frame.texture, null);
      renderer.shadowMap.autoUpdate = shadows;
    },
    dispose() { targets.forEach(t => t.dispose()); white.dispose(); black.dispose(); frame.depthTexture?.dispose(); passes.forEach(p => p.dispose()); triangle.dispose(); },
  };
}
export type Finish = NonNullable<ReturnType<typeof createFinish>>;

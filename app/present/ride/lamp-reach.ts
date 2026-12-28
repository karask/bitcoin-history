import * as T from "three";

const shade = "RE_Direct( directLight, geometryPosition,";
let applied = false;

/**
 * Three works out the full material response for every lamp at every pixel, even where the
 * lamp cannot reach. Two exhibit lamps and the headlight light a small part of the picture,
 * so skip them wherever they add exactly nothing. The result is the same picture.
 * Must run before the first material is compiled.
 */
export function skipUnlitLamps() {
  if (applied) return;
  applied = true;
  const chunk = T.ShaderChunk.lights_fragment_begin, sun = chunk.indexOf("NUM_DIR_LIGHTS > 0");
  // Point and spot lights come before the sun, which reaches everywhere and stays as it is.
  if (sun < 0) return;
  T.ShaderChunk.lights_fragment_begin = chunk.slice(0, sun).replaceAll(shade, `if ( directLight.visible ) ${shade}`) + chunk.slice(sun);
}

import assert from "node:assert/strict";
import test from "node:test";
import { createMood, DAY_ARC, sampleMood } from "../app/present/ride/atmosphere.ts";

const colors = ["sun", "zenith", "horizon", "glow", "cloudLit", "cloudShade", "ground"];
const numbers = ["azimuth", "elevation", "sunIntensity", "glowStrength", "cover", "ambient", "haze", "exposure", "night", "lamps"];
const at = u => sampleMood(u, createMood());

test("the day runs the whole length of the tour in order", () => {
  assert.equal(DAY_ARC[0][0], 0); assert.equal(DAY_ARC.at(-1)[0], 1);
  for (let i = 1; i < DAY_ARC.length; i++) assert.ok(DAY_ARC[i][0] > DAY_ARC[i - 1][0]);
  assert.equal(at(0).night, 0, "leaves in daylight");
  assert.ok(Math.max(...DAY_ARC.map(([, mood]) => mood.night)) === 1, "passes through a full night");
  assert.equal(at(1).night, 0, "arrives in daylight");
});

test("the light changes smoothly and stays finite everywhere on the track", () => {
  let before = at(0);
  for (let i = 1; i <= 4000; i++) {
    const now = at(i / 4000);
    for (const key of numbers) assert.ok(Number.isFinite(now[key]), key);
    for (const key of colors) for (const channel of ["r", "g", "b"]) {
      assert.ok(now[key][channel] >= 0 && now[key][channel] <= 1, key);
      assert.ok(Math.abs(now[key][channel] - before[key][channel]) < .012, `${key} jumps at ${i / 4000}`);
    }
    assert.ok(now.direction.angleTo(before.direction) < .06, `shadows jump at ${i / 4000}`);
    assert.ok(now.elevation > 0, "the key light never shines from under the ground");
    assert.ok(Math.abs(now.direction.length() - 1) < 1e-9);
    before = now;
  }
});

test("a stop has the same light however it is reached, and positions off the track are safe", () => {
  const reused = createMood();
  sampleMood(.9, reused); sampleMood(.3, reused);
  const fresh = at(.3);
  for (const key of numbers) assert.equal(reused[key], fresh[key]);
  for (const key of colors) assert.equal(reused[key].getHex(), fresh[key].getHex());
  assert.equal(at(-1).elevation, at(0).elevation); assert.equal(at(2).elevation, at(1).elevation);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createLeafAtlas } from "../app/present/ride/foliage.ts";
import { makeTree, makeUnderstory } from "../app/present/ride/landscape-models.ts";

// The approved tree prototypes set the triangle ceilings for each shared model.
// Added instances multiply this cost, so both distance levels must stay bounded.
const treeBudgets = {
  oak: [1976, 162], pine: [1594, 122], birch: [2072, 162],
  autumn: [1976, 162], willow: [1976, 162], orchard: [2136, 162],
};
const understoryBudgets = { grass: 520, flowers: 624, reeds: 504, rock: 180, hay: 384, fern: 2548 };

function verifyGeometry(geometry, budget, label, attributes = ["color", "normal", "position"]) {
  assert.equal(geometry.index, null, `${label}: compatible with the merged instance geometry`);
  assert.deepEqual(Object.keys(geometry.attributes).sort(), attributes);
  const vertices = geometry.getAttribute("position").count;
  assert.equal(vertices % 3, 0);
  assert.ok(vertices / 3 <= budget, `${label}: ${vertices / 3} triangles exceeds ${budget}`);
  for (const [attribute, values] of Object.entries(geometry.attributes)) {
    assert.equal(values.count, vertices, `${label}: ${attribute} aligns with positions`);
    for (const n of values.array) assert.ok(Number.isFinite(n), `${label}: finite ${attribute}`);
  }
  assert.ok(Number.isFinite(geometry.boundingSphere.radius));
  assert.ok(geometry.boundingSphere.radius > 0);
}

function sameGeometry(a, b, label) {
  for (const key of Object.keys(a.attributes)) {
    assert.deepEqual(a.getAttribute(key).array, b.getAttribute(key).array, `${label}: deterministic ${key}`);
  }
}

test("all vegetation prototypes are deterministic, finite and within their previous rendering budgets", () => {
  for (const [kind, budgets] of Object.entries(treeBudgets)) for (const seed of [11, 99, 553]) {
    // Far-first construction must work even without a previously cached crown.
    for (const distant of [true, false]) {
      const label = `${kind}/${seed}/${distant ? "far" : "near"}`;
      const a = makeTree(kind, seed, distant), b = makeTree(kind, seed, distant);
      try {
        // Trees also carry coordinates into the shared leaf atlas.
        verifyGeometry(a, budgets[distant ? 1 : 0], label, ["color", "normal", "position", "uv"]);
        for (const n of a.getAttribute("uv").array) assert.ok(n >= 0 && n <= 1, `${label}: stays inside the leaf atlas`);
        sameGeometry(a, b, label);
      } finally { a.dispose(); b.dispose(); }
    }
  }
});

test("tree distance swaps preserve every side of the crown's horizontal envelope", () => {
  for (const kind of Object.keys(treeBudgets)) for (const seed of [123, 1001, 7623]) {
    const far = makeTree(kind, seed, true), near = makeTree(kind, seed, false);
    try {
      far.computeBoundingBox(); near.computeBoundingBox();
      for (const axis of ["x", "z"]) for (const side of ["min", "max"]) {
        assert.ok(Math.abs(near.boundingBox[side][axis] - far.boundingBox[side][axis]) < 1e-5,
          `${kind}/${seed}: ${side} ${axis} must not shrink or grow at the distance switch`);
      }
    } finally { near.dispose(); far.dispose(); }
  }
});

test("ground plants retain deterministic geometry with substantial grass and fern savings", () => {
  for (const [kind, budget] of Object.entries(understoryBudgets)) {
    const a = makeUnderstory(kind), b = makeUnderstory(kind);
    try {
      verifyGeometry(a, budget, kind); sameGeometry(a, b, kind);
      if (kind === "grass") assert.ok(a.getAttribute("position").count / 3 < budget * .3);
      if (kind === "fern") assert.ok(a.getAttribute("position").count / 3 < budget * .25);
    } finally { a.dispose(); b.dispose(); }
  }
});

test("leaves stay as full in the distance as they are up close", () => {
  // Averaging a cut-out texture thins it, so distant crowns would dissolve into twigs.
  const atlas = createLeafAtlas();
  try {
    const coverage = ({ data }) => {
      let solid = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 127) solid++;
      return solid / (data.length / 4);
    };
    const [full, ...smaller] = atlas.mipmaps.filter(level => level.width >= 32).map(coverage);
    assert.ok(full > .2 && full < .95);
    for (const level of smaller) assert.ok(Math.abs(level - full) < .08, `a smaller level covers ${level.toFixed(2)}, not ${full.toFixed(2)}`);
  } finally { atlas.dispose(); }
});

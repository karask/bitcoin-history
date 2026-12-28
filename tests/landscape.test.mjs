import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { buildTrack, sampleTrack } from "../lib/track.ts";
import { createRidePath } from "../lib/ride-path.ts";
import { createLandscapeLayout, landscapes, stationGroves } from "../app/present/ride/landscape-layout.ts";
import { createLandscape } from "../app/present/ride/landscape.ts";
import { createRailway } from "../app/present/ride/railway.ts";

const read = async n => JSON.parse(await readFile(new URL(`../content/${n}.json`, import.meta.url), "utf8"));
const events = [...await read("events-prehistory"), ...await read("events-early"), ...await read("events-late")].sort((a, b) => a.date.localeCompare(b.date));
const prices = (await read("price-context")).values;
const make = list => { const track = buildTrack(list, prices, { resolution: 3200, pacingBlend: .82, smoothRide: true }); return { track, path: createRidePath(track, sampleTrack) }; };

test("station terraces support the exhibit footprints without burying the railway", () => {
  for (const selection of [events, events.filter(e => e.significance === "landmark"), [events[0], events.at(-1)]]) {
    const { track, path } = make(selection), land = createLandscapeLayout(path, track);
    for (const plot of land.plots) for (const x of [-17.5, 0, 17.5]) for (const z of [-13.5, 0, 13.5]) {
      const ground = land.height(plot.x + plot.sideX * x - plot.forwardX * z, plot.z + plot.sideZ * x - plot.forwardZ * z);
      assert.ok(ground <= plot.y + .15, "no earth inside an exhibit");
      assert.ok(plot.y - ground <= .35, "the foundation must reach its hillside");
    }
    for (let i = 0; i <= 1500; i++) {
      const p = path.point(i / 1500); assert.ok(land.height(p.x, p.z) <= p.y - 5.79, "terrain must leave room for the rail's structural spine");
    }
    assert.deepEqual(new Set(land.regions.map(r => r.kind)), new Set(landscapes));
    for (let i = 1; i < land.regions.length; i++) assert.notEqual(land.regions[i].kind, land.regions[i - 1].kind);
  }
});

test("rivers and lakes occupy carved beds and the coast opens towards the horizon", () => {
  const { track, path } = make(events.filter(e => e.significance === "landmark")), land = createLandscapeLayout(path, track);
  for (const r of land.regions) {
    if (["wetland", "alpine", "autumn"].includes(r.kind)) { const w = land.water(r); assert.ok(land.height(w.x, w.z) < w.y - 4); }
    if (r.kind === "coast") {
      const w = land.water(r);
      for (const z of [r.z - 300, r.z - 1500, r.z - 2500]) assert.ok(land.height(r.x, z) < w.y, "no mountain wall enclosing the sea");
    }
    if (r.kind === "gorge") {
      const y = land.water(r).y;
      for (const dz of [-500, -300, 300, 500]) assert.ok(land.height(land.riverX(r, r.z + dz), r.z + dz) < y - 3);
    }
  }
});

test("landscape and railway use finite, bounded geometry and release shared resources once", () => {
  const { track, path } = make(events.filter(e => e.significance === "landmark"));
  const world = createLandscape(path, track), railway = createRailway(path, world.layout);
  const resources = new Map(), watch = resource => {
    if (!resource || resources.has(resource)) return;
    resources.set(resource, 0); resource.addEventListener("dispose", () => resources.set(resource, resources.get(resource) + 1));
  };
  let instances = 0, uniqueVertices = 0;
  for (const root of [world.group, railway.group]) root.traverse(object => {
    if (!object.isMesh) return;
    if (object.isInstancedMesh) { watch(object); instances += object.count; for (const n of object.instanceMatrix.array) assert.ok(Number.isFinite(n)); }
    const g = object.geometry;
    if (!resources.has(g)) uniqueVertices += g.getAttribute("position").count;
    watch(g);
    for (const n of g.getAttribute("position").array) assert.ok(Number.isFinite(n));
    for (const m of Array.isArray(object.material) ? object.material : [object.material]) { watch(m); for (const key of ["map", "bumpMap", "normalMap"]) watch(m[key]); }
  });
  assert.ok(instances > 3000, "the complete landscape, not just the first vegetation batch, is present");
  assert.ok(uniqueVertices < 1300000, `shared geometry exceeds budget: ${uniqueVertices}`);
  for (const u of [0, .25, .5, .8, 1]) { world.update(3, u, false, .55); railway.update(u, false); }
  world.update(4, .5, true, 1); railway.update(.5, true);
  // Grass and flowers follow the train and have their own test below.
  const staticBatches = new Set(world.cullable.map(b => b.mesh)), boats = [];
  world.group.getObjectByName("meadow").traverse(o => staticBatches.add(o));
  world.group.traverse(o => { if (o.isInstancedMesh && !staticBatches.has(o)) boats.push(o); });
  assert.ok(boats.length > 0, "animated boats remain outside the static visibility cache");
  const versions = boats.map(b => b.instanceMatrix.version);
  world.update(4, .5, true, 1);
  assert.deepEqual(boats.map(b => b.instanceMatrix.version), versions, "a paused scene must not re-upload identical boat transforms");
  world.update(5, .5, true, 1);
  boats.forEach((b, i) => assert.ok(b.instanceMatrix.version > versions[i], "boats resume their original animation"));
  const animatedPoses = new Map();
  world.group.traverse(o => { if (o.matrixAutoUpdate) { o.updateMatrix(); animatedPoses.set(o, o.matrix.clone()); } });
  world.update(6, .5, true, 1);
  let moving = 0;
  for (const [object, before] of animatedPoses) { object.updateMatrix(); if (!object.matrix.equals(before)) moving++; }
  assert.ok(moving > 10, "birds, wings, water and the mill remain animated");
  world.group.updateMatrixWorld(true); assert.ok(!new T.Box3().setFromObject(world.group).isEmpty());
  world.dispose(); railway.dispose(); world.dispose(); railway.dispose();
  for (const [resource, count] of resources) assert.equal(count, 1, `${resource.type ?? resource.constructor.name} leaked or disposed twice`);
  assert.equal(world.group.children.length, 0); assert.equal(railway.group.children.length, 0);
});

test("every stop has trees in the view its exhibit camera frames", () => {
  // Scattered planting thinned out on coasts and stopped at the end of the track; the
  // last stop of the Grand Tour once had no tree in view at all.
  for (const selection of [events.filter(e => e.significance === "landmark"), events.filter(e => e.categories.includes("finance"))]) {
    const { track, path } = make(selection), land = createLandscapeLayout(path, track), grove = stationGroves(land);
    for (const plot of land.plots) {
      const inView = grove.filter(t => {
        const dx = t.x - plot.x, dz = t.z - plot.z, s = dx * plot.sideX + dz * plot.sideZ, f = dx * plot.forwardX + dz * plot.forwardZ;
        return f > 30 && f < 400 && Math.abs(s + 18) < (f + 50) * .72;
      });
      assert.ok(inView.length >= 8, `a stop has only ${inView.length} grove trees in view`);
    }
    for (const t of grove) {
      assert.ok(Math.abs(t.z - land.route(t.x).z) >= 26, "grove trees keep clear of the rail");
      assert.ok(!land.nearStation(t.x, t.z, 12), "grove trees keep clear of the exhibits");
      assert.ok(land.dry(t.x, t.z), "grove trees do not stand in water");
    }
  }
});

test("no tree stands between a visitor and the exhibit", () => {
  // The visitor's place is rideScene's exhibit camera: yaw -0.35, pitch 0.19, 55 away, or 80 on a phone.
  for (const selection of [events.filter(e => e.significance === "landmark"), events.filter(e => e.categories.includes("finance"))]) {
    const { track, path } = make(selection), world = createLandscape(path, track), place = new T.Matrix4(), trees = [];
    world.group.traverse(mesh => {
      if (!mesh.isInstancedMesh || !mesh.geometry.getAttribute("uv")) return; // Only trees use the leaf atlas.
      mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox, crown = Math.max(max.x, max.z, -min.x, -min.z);
      for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, place); trees.push({ x: place.elements[12], z: place.elements[14], r: crown * place.getMaxScaleOnAxis() }); }
    });
    assert.ok(trees.length > 500);
    for (const plot of world.layout.plots) for (const radius of [55, 80]) for (const target of [-15, 0, 15]) {
      const reach = radius * Math.cos(.19), s = Math.sin(-.35) * reach, f = -Math.cos(.35) * reach;
      const from = [plot.x + plot.sideX * s + plot.forwardX * f, plot.z + plot.sideZ * s + plot.forwardZ * f];
      const to = [plot.x + plot.sideX * target, plot.z + plot.sideZ * target], dx = to[0] - from[0], dz = to[1] - from[1];
      for (const tree of trees) {
        const t = Math.max(0, Math.min(1, ((tree.x - from[0]) * dx + (tree.z - from[1]) * dz) / (dx * dx + dz * dz)));
        assert.ok(Math.hypot(tree.x - from[0] - dx * t, tree.z - from[1] - dz * t) > tree.r * .8, "a crown hides the exhibit");
      }
    }
    world.dispose();
  }
});

test("the sea never sits above the rail beside it", () => {
  // A coast on a rising stretch of price used its centre's height, so its lower end and
  // the previous region looked up at a sheet of water overhead.
  for (const selection of [events, events.filter(e => e.significance === "landmark")]) {
    const { track, path } = make(selection), land = createLandscapeLayout(path, track);
    for (const r of land.regions.filter(region => region.kind === "coast")) {
      const sea = land.water(r).y;
      for (let x = r.x - land.span * .7; x <= r.x + land.span * .7; x += 20) assert.ok(sea < land.route(x).y, `sea at ${Math.round(sea)} above the rail at ${Math.round(land.route(x).y)}`);
    }
  }
});

test("ground bands draw every triangle of a chunk once and are bounded by it", () => {
  const { track, path } = make(events.filter(e => e.significance === "landmark")), world = createLandscape(path, track);
  const chunks = new Map();
  world.group.traverse(o => { if (o.isMesh && o.receiveShadow && o.geometry.index && o.geometry.getAttribute("uv") && !o.isInstancedMesh) {
    const key = o.geometry.getAttribute("position"); chunks.set(key, [...chunks.get(key) ?? [], o]);
  } });
  assert.ok(chunks.size > 3);
  const at = new T.Vector3();
  for (const [position, bands] of chunks) {
    assert.equal(bands.length, 6);
    const drawn = new Set(); let triangles = 0;
    for (const { geometry } of bands) for (let i = 0; i < geometry.index.count; i++) {
      drawn.add(geometry.index.getX(i)); if (i % 3 === 0) triangles++;
      assert.ok(at.fromBufferAttribute(position, geometry.index.getX(i)).distanceTo(geometry.boundingSphere.center) <= geometry.boundingSphere.radius + .01);
    }
    assert.equal(drawn.size, position.count, "every vertex of the chunk is used");
    const rows = 137; assert.equal(triangles, (position.count / rows - 1) * (rows - 1) * 2);
  }
  world.dispose();
});

test("a fixed pool of grass follows the train and keeps clear of rail, exhibits and water", () => {
  const { track, path } = make(events.filter(e => e.significance === "landmark"));
  const world = createLandscape(path, track), land = world.layout, meadow = world.group.getObjectByName("meadow");
  const settle = u => { let frames = 0; while (world.update(frames / 60, u, false, 1)) assert.ok(++frames < 400, "planting must finish"); };
  const strips = [...meadow.children], place = new T.Matrix4(), at = new T.Vector3();
  settle(0);
  // Rolling forward plants a little at a time; no frame may refill the whole pool.
  let moved = 0;
  for (let i = 1; i <= 240; i++) {
    for (const strip of strips) strip.instanceMatrix.clearUpdateRanges();
    world.update(i / 60, i / 240 * .05, false, 1);
    const plants = strips.reduce((n, strip) => n + strip.instanceMatrix.updateRanges.reduce((sum, range) => sum + range.count / 16, 0), 0);
    assert.ok(plants <= 200, `one frame planted ${plants}`); moved += plants;
  }
  assert.ok(moved > 0, "new strips are planted ahead of the train");
  for (const u of [0, .2, .45, .7, 1]) {
    settle(u);
    assert.deepEqual([...meadow.children], strips, "the pool never grows");
    let planted = 0; const vertex = new T.Vector3();
    for (const strip of strips) for (let i = 0; i < strip.count; i++) {
      strip.getMatrixAt(i, place); at.setFromMatrixPosition(place); planted++;
      const bounds = strip.boundingSphere, reach = vertex.set(0, 2, 0).applyMatrix4(place).distanceTo(bounds.center);
      assert.ok(reach < bounds.radius, "a lane is never hidden while one of its plants could be in view");
      assert.ok(Math.abs(at.z - land.route(at.x).z) >= 3.9, "nothing grows between the rails");
      assert.ok(!land.nearStation(at.x, at.z, -3.6), "nothing grows through an exhibit");
      assert.ok(land.dry(at.x, at.z), "nothing grows in open water");
    }
    assert.ok(planted > 1500, `only ${planted} plants beside the rail at ${u}`);
  }
  assert.equal(world.update(9, .5, true, 1), false, "the overhead view plants nothing");
  assert.equal(meadow.visible, false);
  world.dispose();
});

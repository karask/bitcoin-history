import * as T from "three";

/** A struck ₿ medallion. The glyph is drawn, so it does not depend on an installed font. */
function medallionTexture() {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d")!, metal = c.createRadialGradient(100, 86, 10, 128, 128, 140);
  metal.addColorStop(0, "#ffe2a2"); metal.addColorStop(.55, "#e9a13b"); metal.addColorStop(1, "#a9641c");
  c.fillStyle = metal; c.fillRect(0, 0, 256, 256);
  c.strokeStyle = "#8a4d14"; c.lineWidth = 5; c.beginPath(); c.arc(128, 128, 104, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = "#ffe9b8"; c.lineWidth = 3; c.beginPath(); c.arc(128, 128, 109, 0, Math.PI * 2); c.stroke();
  c.translate(128, 130); c.rotate(.22); c.textAlign = "center"; c.textBaseline = "middle";
  for (const [offset, color] of [[4, "#7d430f"], [0, "#fff3d3"]] as const) {
    c.fillStyle = color; c.font = "800 150px Arial, sans-serif"; c.fillText("B", offset, offset + 4);
    for (const x of [-22, 6]) for (const y of [-74, 54]) c.fillRect(x + offset, y + offset, 14, 22);
  }
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

/** The front of the rider's own car: a fixed, calm reference at the bottom of the view. */
export function createCart() {
  const group = new T.Group(); group.name = "cart";
  const geometries: T.BufferGeometry[] = [], materials: T.Material[] = [];
  const own = <M extends T.Material>(m: M) => { materials.push(m); return m; };
  const add = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => { geometries.push(g); const o = new T.Mesh(g, m); o.position.set(x, y, z); group.add(o); return o; };
  const lacquer = own(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, metalness: .15, clearcoat: .8, clearcoatRoughness: .12, envMapIntensity: .55 }));
  const brass = own(new T.MeshStandardMaterial({ color: 0xd2a052, roughness: .24, metalness: .9 }));
  const leather = own(new T.MeshStandardMaterial({ color: 0x4a2a1b, roughness: .62 }));
  const lens = own(new T.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: 1, roughness: .3 }));

  const hood = (s: number, t: number) => {
    const width = 1.5 * (1 - .46 * Math.pow(s, 1.7)), crown = -1.2 - .47 * Math.pow(s, 1.9), side = Math.abs(t);
    return new T.Vector3(t * width, crown - .62 * Math.pow(side, 3.2) - .05 * side, -1.15 - 2.65 * s + .34 * s * side * side);
  };
  const rows = 26, position: number[] = [], color: number[] = [], index: number[] = [];
  const body = new T.Color(0x0c4452), stripe = new T.Color(0xe87a16), cream = new T.Color(0xead7ac);
  // Two racing stripes edged in cream taper with the hood. Bands meet at doubled columns,
  // so their edges stay crisp; normals come from the smooth surface underneath.
  const bands: [number, number, T.Color][] = [[-1, -.5, body], [-.5, -.46, cream], [-.46, -.3, stripe], [-.3, .3, body], [.3, .46, stripe], [.46, .5, cream], [.5, 1, body]];
  const columns = bands.flatMap(([from, to, paint]) => { const n = to - from > .1 ? 9 : 2; return Array.from({ length: n }, (_, i) => ({ t: from + (to - from) * i / (n - 1), paint, last: i === n - 1 })); });
  const normals: number[] = [], du = new T.Vector3(), dv = new T.Vector3();
  for (let i = 0; i <= rows; i++) columns.forEach(({ t, paint, last }, j) => {
    const s = i / rows, p = hood(s, t);
    position.push(p.x, p.y, p.z); color.push(paint.r, paint.g, paint.b);
    du.copy(hood(s, Math.min(1, t + .01))).sub(hood(s, Math.max(-1, t - .01))); dv.copy(hood(Math.min(1, s + .01), t)).sub(hood(Math.max(0, s - .01), t));
    du.cross(dv).normalize(); normals.push(du.x, du.y, du.z);
    if (i < rows && !last) { const a = i * columns.length + j, b = a + columns.length; index.push(a, a + 1, b, a + 1, b + 1, b); }
  });
  const shell = new T.BufferGeometry(); shell.setAttribute("position", new T.Float32BufferAttribute(position, 3)); shell.setAttribute("color", new T.Float32BufferAttribute(color, 3)); shell.setAttribute("normal", new T.Float32BufferAttribute(normals, 3)); shell.setIndex(index);
  add(shell, lacquer);
  // Rounded nose cap and a brass bead around the rim.
  const rim: T.Vector3[] = [];
  for (let i = 0; i <= 10; i++) rim.push(hood(i / 10, -1));
  for (let j = 1; j < 14; j++) { const t = j / 14 * 2 - 1, p = hood(1, t); p.z -= .1 * (1 - t * t); rim.push(p); }
  for (let i = 10; i >= 0; i--) rim.push(hood(i / 10, 1));
  add(new T.TubeGeometry(new T.CatmullRomCurve3(rim), 90, .042, 8, false), brass);

  const texture = medallionTexture(), face = own(new T.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffc27a, emissiveIntensity: 0, color: 0x9c948c, roughness: .4, metalness: .3, envMapIntensity: .6 }));
  const seat = hood(.7, 0), ahead = hood(.76, 0), slope = Math.atan2(seat.y - ahead.y, seat.z - ahead.z);
  const badge = new T.Group(); badge.position.copy(seat).add(new T.Vector3(0, .13, 0)); badge.rotation.x = slope + .62; group.add(badge);
  const disc = new T.CylinderGeometry(.27, .29, .07, 40), top = new T.CircleGeometry(.255, 40); geometries.push(disc, top);
  badge.add(new T.Mesh(disc, brass)); const coin = new T.Mesh(top, face); coin.rotation.x = -Math.PI / 2; coin.position.y = .037; badge.add(coin);

  // The restraint bar: brass ends with a stitched leather grip.
  const bar = new T.CatmullRomCurve3([[-1.32, -1.75, -1.62], [-1.24, -1.28, -1.8], [-.95, -1.195, -1.86], [0, -1.18, -1.88], [.95, -1.195, -1.86], [1.24, -1.28, -1.8], [1.32, -1.75, -1.62]].map(p => new T.Vector3(...p as [number, number, number])));
  add(new T.TubeGeometry(bar, 60, .038, 10, false), brass);
  const grip = new T.CatmullRomCurve3([-.62, -.3, 0, .3, .62].map(x => new T.Vector3(x, -1.181 - x * x * .012, -1.879 + x * x * .012)));
  add(new T.TubeGeometry(grip, 24, .064, 14, false), leather);
  for (const x of [-.64, .64]) { const collar = add(new T.CylinderGeometry(.072, .072, .05, 18), brass, x, -1.186, -1.874); collar.rotation.z = Math.PI / 2; }
  // Small marker lamps on the shoulders of the hood.
  for (const t of [-.66, .66]) {
    const p = hood(.8, t);
    add(new T.CylinderGeometry(.075, .1, .12, 18), brass, p.x, p.y + .05, p.z); add(new T.SphereGeometry(.07, 16, 10), lens, p.x, p.y + .13, p.z);
  }
  return {
    group,
    update(lamps: number) { lens.emissiveIntensity = .25 + lamps * 4.2; face.emissiveIntensity = lamps * lamps * .16; },
    dispose() { geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); texture.dispose(); },
  };
}

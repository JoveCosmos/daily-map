/* the hands on what they hold (2026-11-24). Where each hand goes is measured off each gun's own mesh (the old code used one
   spot for every gun: on the Maverick M4, whose grip sits 5-10 cm ahead of its origin, the hand floated at the stock), each
   hand is turned the way a hand holds that part, and each finger closes joint by joint until it meets the gun (the old
   fingers all bent one amount and stopped in the air or went through). Pure: three, three-mesh-bvh, models.js and sim.js
   only, so tools can pose the hands without the game (the hand lab). Gun frame: metres, origin near the grip, forward -Z */
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WEAPONS } from "../sim.js";
import { FINGERS, WRIST } from "../models.js";

/* where the support hand holds a long gun, as z in the gun frame (on the handguard, in front of the magazine); anything not
   listed holds at -HOLD of the old table. Pistols are held two-handed, knives, grenades and the bomb in the right hand.
   The AUG's .17 was a bullpup's foregrip; the generated AUG (2026-11-30) has its magazine ahead of the grip, so .32 is the
   middle of its slotted handguard (.17 put the hand on the magazine) */
const HOLDZ = { ak: -.4, m4: -.53, awp: -.36, mp9: -.15 };
const HOLD = { ak: .37, m4: .37, aug: .32, awp: .3, mp9: .13, mac10: .1, nova: .4, tec9: .1, mp7: .13, ump: .14, p90: .12, galil: .37, famas: .17, m4a1s: .37, sg553: .17, ssg08: .28, xm1014: .4, negev: .45 };
const PISTOL = new Set(["glock", "usp", "deagle", "p250", "cz75", "fiveseven", "zeus"]), AKBOLT = new Set(["ak", "galil"]);
export const kindOf = w => { const W0 = WEAPONS[w] || {}; return W0.melee ? "knife" : W0.nade ? "nade" : w === "c4" ? "c4" : PISTOL.has(w) ? "pistol" : "long"; };

/* ── the gun's shape: one geometry in the gun frame and its BVH (rays measure it, closest points close the fingers on it) ── */
export function shapeOf(vm) {
  if (vm.userData.shape) return vm.userData.shape;
  vm.updateMatrixWorld(true); const inv = vm.matrixWorld.clone().invert(), parts = [];
  vm.traverse(o => { if (!o.isMesh || !o.geometry || o.userData.nohand) return;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry).attributes.position.clone());
    g.applyMatrix4(inv.clone().multiply(o.matrixWorld)); parts.push(g); });
  if (!parts.length) return null;
  const geom = parts.length > 1 ? mergeGeometries(parts) : parts[0]; geom.computeBoundingBox();
  return (vm.userData.shape = { geom, bvh: new MeshBVH(geom), box: geom.boundingBox.clone() });
}
const _ray = new THREE.Ray();
// solid stretches along a ray through the gun (entry/exit pairs of a double-sided cast), as distances along it
function spans(S, o, d) {
  _ray.origin.copy(o); _ray.direction.copy(d);
  const t = S.bvh.raycast(_ray, THREE.DoubleSide).map(h => h.distance).sort((a, b) => a - b), out = [];
  for (let i = 0; i + 1 < t.length; i += 2) out.push([t[i], t[i + 1]]);
  return out;
}
/* the grip: rays front to back at heights down the gun; at each, the rearmost solid stretch that is short enough to be a
   grip (not the receiver) and near the trigger (its front less than zfMax behind the gun's origin: not the stock). The grip
   is the longest run of heights where that stretch carries on from the one above; its centre line is fitted through the
   stretches' middles. Returns the grip { top, bot, down, depth, width } and the line's z at a height (zAt) */
function gripLine(S, k, zfMax) {
  const b = S.box, cx = (b.min.x + b.max.x) / 2, rows = [];
  for (let y = -.012; y > b.min.y + .004; y -= .004) {
    const sp = spans(S, new THREE.Vector3(cx, y, b.max.z + .05), new THREE.Vector3(0, 0, -1)).map(([a, c]) => [b.max.z + .05 - a, b.max.z + .05 - c]);   // [back z, front z]
    const g = sp.filter(([zb, zf]) => zb - zf < (k === "pistol" ? .1 : .12) && zf < zfMax && zb - zf > .012)[0];
    rows.push(g ? { y, zb: g[0], zf: g[1] } : null);
  }
  let run = [], cur = [];
  for (const r of rows) {
    if (r && (!cur.length || (r.zf < cur[cur.length - 1].zb && r.zb > cur[cur.length - 1].zf))) cur.push(r);
    else { if (cur.length > run.length) run = cur; cur = r ? [r] : []; }
  }
  if (cur.length > run.length) run = cur;
  if (run.length < 4) return null;
  // the top few rows meet the receiver and the trigger guard: the line is fitted on the rows below them
  const body = run.slice(Math.min(3, run.length - 3)), n = body.length, my = body.reduce((a, r) => a + r.y, 0) / n, mz = body.reduce((a, r) => a + (r.zb + r.zf) / 2, 0) / n;
  const slope = body.reduce((a, r) => a + (r.y - my) * ((r.zb + r.zf) / 2 - mz), 0) / (body.reduce((a, r) => a + (r.y - my) ** 2, 0) || 1);   // dz/dy
  const top = run[0].y, bot = run[run.length - 1].y, zAt = y => mz + slope * (y - my);
  const depth = body.map(r => (r.zb - r.zf) / 2).sort((a, c) => a - c)[n >> 1];
  const ymid = (top + bot) / 2, xs = spans(S, new THREE.Vector3(b.max.x + .05, ymid, zAt(ymid)), new THREE.Vector3(-1, 0, 0));
  const gx = xs.length ? b.max.x + .05 - (xs[0][0] + xs[xs.length - 1][1]) / 2 : cx, width = xs.length ? (xs[xs.length - 1][1] - xs[0][0]) / 2 : .015;
  return { grip: { top: new THREE.Vector3(gx, top, zAt(top)), bot: new THREE.Vector3(gx, bot, zAt(bot)), down: new THREE.Vector3(0, -1, -slope).normalize(), depth, width }, zAt };
}
export function measure(vm, w) {
  const S = shapeOf(vm); if (!S) return null;
  const b = S.box, k = kindOf(w);
  let L = gripLine(S, k, .16); if (!L) return null;
  // the trigger: the first stretch ahead of the grip a little under its top (the blade), else just ahead of the grip. It
  // sets the hand's height; the guard's opening and the blade's edge, where the gun's side shows them (guardOf), check that
  // height (gripFor) and aim the trigger finger
  let gd = guardOf(S, L.grip, L.zAt, L.grip.depth), trig = null;
  /* no guard's opening by that grip (2026-11-30): first a grip further back (the generated MP7's is behind its trigger guard,
     18 cm behind the gun's origin: the magazine ahead of the guard measured as the grip), then the grip followed on the gun's
     side (sideGrip). Either counts only where a guard's opening shows by it; else the measure stays as it was */
  if (!gd) {
    const L2 = gripLine(S, k, .3), g2 = L2 && Math.abs(L2.grip.top.z - L.grip.top.z) > .01 ? guardOf(S, L2.grip, L2.zAt, L2.grip.depth) : null;
    if (g2) { L = L2; gd = g2; }
    else { const sg = sideGrip(S, L.grip, L.zAt); if (sg && sg.guard) { L = sg; gd = sg.guard; trig = sg.trigger; } }
  }
  const { grip, zAt } = L, top = grip.top.y, depth = grip.depth, gx = grip.top.x;
  for (let y = top - .006; y > top - .03 && !trig; y -= .003) {
    const sp = spans(S, new THREE.Vector3(gx, y, zAt(y) - depth - .004), new THREE.Vector3(0, 0, -1));
    if (sp.length && sp[0][0] < .05 && sp[0][1] - sp[0][0] < .025) trig = new THREE.Vector3(gx, y, zAt(y) - depth - .004 - sp[0][0]);
  }
  const out = { w, kind: k, grip, trigger: trig || new THREE.Vector3(gx, top - .012, zAt(top) - depth - .02), blade: gd ? gd.blade : null, hole: gd ? gd.box : null };
  // the handguard, where the support hand goes on a long gun: its underside from a ray up, its sides at that height
  if (k === "long") {
    const z = HOLDZ[w] ?? -(HOLD[w] ?? .3), up = spans(S, new THREE.Vector3(gx, b.min.y - .05, z), new THREE.Vector3(0, 1, 0));
    if (up.length) {
      const yb = b.min.y - .05 + up[0][0], side = spans(S, new THREE.Vector3(b.max.x + .05, yb + .012, z), new THREE.Vector3(-1, 0, 0));
      const x0 = side.length ? b.max.x + .05 - side[0][0] : gx + .02, x1 = side.length ? b.max.x + .05 - side[side.length - 1][1] : gx - .02, r = Math.max(.012, (x0 - x1) / 2);
      out.guard = { at: new THREE.Vector3((x0 + x1) / 2, yb + r, z), r };
    }
  }
  // the magazine: the lowest point under the gun between the grip and the handguard (a pistol's is in its grip); a reload's
  // hand takes it there. The charging handle (long guns, right side over the magazine) or the slide's back (pistols)
  if (k === "long") {
    let lo = null; const z1 = (HOLDZ[w] ?? -(HOLD[w] ?? .3)) + .06;
    for (let z = zAt(top) - depth - .02; z > z1; z -= .01) {
      const up = spans(S, new THREE.Vector3(gx, b.min.y - .05, z), new THREE.Vector3(0, 1, 0));
      if (up.length) { const y = b.min.y - .05 + up[0][0]; if (!lo || y < lo.y) lo = { y, z }; }
    }
    out.magAhead = !!(lo && lo.y < top - .04);   // a magazine hanging ahead of the grip (ejectPort)
    out.mag = out.magAhead ? new THREE.Vector3(gx, (lo.y + top) / 2, lo.z + .02) : new THREE.Vector3(gx, top - .04, zAt(top) - depth - .09);   // none hanging under it: just ahead of the trigger
    // the AK family's charging handle rides the receiver's right side at half its height; the others' bolt release is
    // on the left side over the magazine well
    const half = top + (b.max.y - top) * .55;
    out.rack = AKBOLT.has(w) ? new THREE.Vector3(gx + .045, half, out.mag.z + .07) : new THREE.Vector3(gx - .035, half, out.mag.z + .04);
  } else if (k === "pistol") out.mag = grip.bot.clone();
  out.port = ejectPort(S, out, gx);
  out.sil = silOf(vm);
  MEASW[w] = out; delete THIRD[w];   // other players' hands use it too
  return out;
}
/* the silencer (2026-11-30): the part named "silencer" on the gun (the USP-S's, the M4A1-S's, the Maverick's; on or off, it
   is measured the same) as a tube in the gun frame: its centre, back and front, its radius, its own shape for the fingers
   (the Maverick's is left out of the gun's) and where it hangs (its parent's frame in the gun's: A), to move it in the hand */
export function silOf(vm) {
  if (vm.userData.silInfo !== undefined) return vm.userData.silInfo;
  const o = vm.getObjectByName("silencer"); if (!o || !o.parent) return (vm.userData.silInfo = null);
  vm.updateMatrixWorld(true); const inv = vm.matrixWorld.clone().invert(), parts = [];
  o.traverse(n => { if (!n.isMesh || !n.geometry) return; const g = new THREE.BufferGeometry(); g.setAttribute("position", (n.geometry.index ? n.geometry.toNonIndexed() : n.geometry).attributes.position.clone()); g.applyMatrix4(inv.clone().multiply(n.matrixWorld)); parts.push(g); });
  if (!parts.length) return (vm.userData.silInfo = null);
  const geom = parts.length > 1 ? mergeGeometries(parts) : parts[0]; geom.computeBoundingBox(); const b = geom.boundingBox, A = inv.clone().multiply(o.parent.matrixWorld);
  return (vm.userData.silInfo = { obj: o, c: b.getCenter(new THREE.Vector3()), back: b.max.z, front: b.min.z, r: Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 2,
    S: { geom, bvh: new MeshBVH(geom), box: b.clone() }, A, Ainv: A.clone().invert(), L0: o.matrix.clone() });
}
/* the trigger guard's opening and the trigger in it, as the gun's side shows them (2026-11-30). One ray sideways through
   the gun every 3 mm round the grip's top, hit or miss (a mesh that is not closed cannot fool it, as it fooled the rays
   along the gun: the M4's grip and guard read as one solid block, so its grip measured 5 cm short and the trigger fell to
   a point in the air under the guard; on the AK the first stretch ahead of the grip was only the blade's root). The
   opening is a hole in that picture, air the receiver, grip and guard close round, not joined to the air outside; the
   blade is the solid hanging into it from above, its front edge row by row. Returns the blade's front edge (gun frame
   points, top down) and the opening's box, or null where no such hole shows (an open guard, none at all). About 3000
   rays, 10-25 ms a gun, once */
function guardOf(S, grip, zAt, depth) {
  const b = S.box, t = grip.top, V = sideView(S, Math.max(b.min.y, t.y - .06), Math.min(b.max.y, t.y + .08), Math.max(b.min.z, t.z - .25), Math.min(b.max.z, t.z + .03)), { Y, Z } = V;
  let best = null;
  for (const h of holesOf(V)) {
    const ym = (Y(h.imin) + Y(h.imax)) / 2, front = zAt(ym) - depth;   // the grip's front at the hole's middle height
    if (Z(h.jmax) < front - .06 || Z(h.jmin) > front + .01 || Y(h.imax) > t.y + .03) continue;   // not ahead of the grip (whose front merges with the receiver over it on the M4, 5 cm ahead of the measure), or high in the receiver
    if (!best || h.cells.length > best.cells.length) best = h;
  }
  return best ? bladeOf(V, best, t.x) : null;
}
/* the gun's side as an x-ray picture: one ray sideways through the gun every G (3 mm) over a window, hit or miss. Rows top
   down from y1, columns front to back from z0 */
function sideView(S, y0, y1, z0, z1, G = .003) {
  const b = S.box, ny = Math.floor((y1 - y0) / G) + 1, nz = Math.floor((z1 - z0) / G) + 1, solid = new Uint8Array(ny * nz), ray = new THREE.Ray(), Y = i => y1 - i * G, Z = j => z0 + j * G;
  for (let i = 0; i < ny; i++) for (let j = 0; j < nz; j++) { ray.origin.set(b.max.x + .05, Y(i), Z(j)); ray.direction.set(-1, 0, 0); if (S.bvh.raycastFirst(ray, THREE.DoubleSide)) solid[i * nz + j] = 1; }
  return { ny, nz, solid, Y, Z, G };
}
/* the picture's holes: air the gun closes round, not joined to the open air round it (15 cells or more), in scan order */
function holesOf(V) {
  const { ny, nz, solid } = V, seen = new Uint8Array(ny * nz), out = [];
  const fill = (starts, cells) => {   // every air cell joined to the starts
    const q = starts.filter(n => !seen[n] && !solid[n]); q.forEach(n => { seen[n] = 1; });
    while (q.length) { const n = q.pop(), i = (n / nz) | 0, j = n % nz; if (cells) cells.push(n);
      for (const [a, c] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || c < 0 || a >= ny || c >= nz) continue; const m = a * nz + c; if (!seen[m] && !solid[m]) { seen[m] = 1; q.push(m); } } }
  };
  const edge = []; for (let i = 0; i < ny; i++) edge.push(i * nz, i * nz + nz - 1); for (let j = 0; j < nz; j++) edge.push(j, (ny - 1) * nz + j);
  fill(edge, null);   // the open air round the gun
  for (let n0 = 0; n0 < ny * nz; n0++) {
    if (seen[n0] || solid[n0]) continue;
    const cells = []; fill([n0], cells); if (cells.length < 15) continue;
    let imin = ny, imax = -1, jmin = nz, jmax = -1; for (const n of cells) { const i = (n / nz) | 0, j = n % nz; imin = Math.min(imin, i); imax = Math.max(imax, i); jmin = Math.min(jmin, j); jmax = Math.max(jmax, j); }
    out.push({ cells, imin, imax, jmin, jmax });
  }
  return out;
}
/* a guard's opening: row by row its air runs, two runs with solid between are the opening in front of the blade and behind
   it; the blade's front edge (gun frame points at x, top down) and the opening's box */
function bladeOf(V, h, x) {
  const { nz, Y, Z, G } = V, rows = new Map(); for (const n of h.cells) { const i = (n / nz) | 0; if (!rows.has(i)) rows.set(i, []); rows.get(i).push(n % nz); }
  const blade = [], rearOf = [];
  for (let i = h.imin; i <= h.imax; i++) {
    const js = (rows.get(i) || []).sort((a, c) => a - c); if (!js.length) continue;
    rearOf.push([i, js[js.length - 1]]);
    const cut = js.findIndex((j, k) => k && j > js[k - 1] + 1);   // the first gap in the row
    if (cut > 0) blade.push(new THREE.Vector3(x, Y(i), Z(js[cut - 1]) + G / 2));
  }
  // no blade apart from the hole's back (a blade drawn into the grip's front): the hole's back wall is the trigger's face
  const edgePts = blade.length >= 2 ? blade : rearOf.slice(0, Math.max(2, Math.ceil(rearOf.length * .6))).map(([i, j]) => new THREE.Vector3(x, Y(i), Z(j) + G / 2));
  return { blade: edgePts, box: { top: Y(h.imin), bottom: Y(h.imax), front: Z(h.jmin), back: Z(h.jmax) } };
}
/* a grip the rays along the gun read wrong, so that no guard's opening shows by it (2026-11-30). The generated Galil, Nova
   and AWP have their grip in the stock, raked, its back merged with the butt down to a short hump, the only part those rays
   told from the stock: the hand held that hump, under the stock, a fist in the air. The Five-SeveN's model sits lower in
   its frame than a pistol's scan starts, so only its grip's bottom 2 cm were measured, the hand under it. Here the grip is
   followed on the gun's side picture: from the measured grip's middle, up and down, the solid holding it, its front edge
   row by row (moving 1.2 cm or less a row: a bigger jump up is the guard or the receiver; none below is the grip's end).
   The centre line runs the grip's half depth behind that edge (the median of the rows where its back shows apart from the
   stock). The trigger: the guard's opening nearest ahead of the grip's top (two holes a blade splits it into are joined),
   its blade 1 cm under the opening's top. Null where the measured middle is not on the gun; guard null where no opening
   shows (measure then keeps its first reading) */
function sideGrip(S, g0, zAt0) {
  const b = S.box, t = g0.top, G = .003, V = sideView(S, Math.max(b.min.y, g0.bot.y - .03), Math.min(b.max.y, t.y + .12), Math.max(b.min.z, t.z - .32), Math.min(b.max.z, t.z + .1), G);
  const { ny, nz, solid, Y, Z } = V, at = (i, j) => i >= 0 && i < ny && j >= 0 && j < nz && solid[i * nz + j] === 1, MAXJ = Math.ceil(.012 / G), LONG = Math.round(.12 / G);
  const ym = (t.y + g0.bot.y) / 2, i0 = Math.round((Y(0) - ym) / G); let j0 = Math.round((zAt0(ym) - Z(0)) / G);
  if (!at(i0, j0)) { let d = 1; while (d <= 6 && !at(i0, j0 - d) && !at(i0, j0 + d)) d++; if (d > 6) return null; j0 += at(i0, j0 - d) ? -d : d; }
  const frontOf = (i, p) => { if (at(i, p)) { while (at(i, p - 1)) p--; return p; } for (let d = 1; d <= MAXJ; d++) if (at(i, p + d)) return p + d; return -1; };
  let f0 = j0; while (at(i0, f0 - 1)) f0--;
  const rows = [{ i: i0, f: f0 }];
  for (let i = i0 - 1, p = f0; i >= 0; i--) { const f = frontOf(i, p); if (f < 0 || p - f > MAXJ) break; rows.unshift({ i, f }); p = f; }
  for (let i = i0 + 1, p = f0; i < ny; i++) { const f = frontOf(i, p); if (f < 0 || p - f > MAXJ) break; rows.push({ i, f }); p = f; }
  if (rows.length < 8) return null;
  // the front edge's line (dz/dy), and the half depth where the back shows apart from the stock
  const fz = r => Z(r.f) - G / 2, n = rows.length, my = rows.reduce((a, r) => a + Y(r.i), 0) / n, mz = rows.reduce((a, r) => a + fz(r), 0) / n;
  const s = rows.reduce((a, r) => a + (Y(r.i) - my) * (fz(r) - mz), 0) / (rows.reduce((a, r) => a + (Y(r.i) - my) ** 2, 0) || 1);
  const halves = rows.map(r => { let e = r.f; while (at(r.i, e + 1) && e - r.f < LONG) e++; return e - r.f < LONG && e < nz - 1 ? (e - r.f + 1) * G / 2 : 0; }).filter(Boolean).sort((a, c) => a - c);
  const depth = THREE.MathUtils.clamp(halves.length ? halves[halves.length >> 1] : g0.depth, .012, .06), zAt = y => mz + s * (y - my) + depth;
  const top = Y(rows[0].i), bot = Y(rows[n - 1].i), mid = (top + bot) / 2, xs = spans(S, new THREE.Vector3(b.max.x + .05, mid, zAt(mid)), new THREE.Vector3(-1, 0, 0));
  const gx = xs.length ? b.max.x + .05 - (xs[0][0] + xs[xs.length - 1][1]) / 2 : t.x, width = xs.length ? (xs[xs.length - 1][1] - xs[0][0]) / 2 : g0.width;
  const grip = { top: new THREE.Vector3(gx, top, zAt(top)), bot: new THREE.Vector3(gx, bot, zAt(bot)), down: new THREE.Vector3(0, -1, -s).normalize(), depth, width };
  // the guard's opening: ahead of the grip's top front, at its height, the nearest
  const zf = fz(rows[0]), holes = holesOf(V).filter(h => Z(h.jmax) < zf + .005 && Z(h.jmax) > zf - .16 && Y(h.imin) > top - .05 && Y(h.imax) < top + .03);
  if (!holes.length) return { grip, zAt, guard: null, trigger: null };
  const h = holes.reduce((a, c) => c.jmax > a.jmax ? c : a), parts = [h, ...holes.filter(o => o !== h && o.jmax < h.jmin && o.jmax >= h.jmin - 5 && o.imin <= h.imax && o.imax >= h.imin)];
  const guard = bladeOf(V, { cells: parts.flatMap(o => o.cells), imin: Math.min(...parts.map(o => o.imin)), imax: Math.max(...parts.map(o => o.imax)), jmin: Math.min(...parts.map(o => o.jmin)), jmax: h.jmax }, gx);
  const want = guard.box.top - .01, trigger = guard.blade.reduce((a, p) => Math.abs(p.y - want) < Math.abs(a.y - want) ? p : a).clone();   // the blade 1 cm under the opening's top
  return { grip, zAt, guard, trigger };
}
/* the ejection port, where the empty case leaves (2026-11-24; one spot for every pistol and one for every long gun before):
   on the right of the gun at the bore's height, over the front of the magazine well on a long gun (the chamber), over the
   trigger on a gun fed through its grip (pistols, the MP9), just under the top of a pistol's slide. The bore's height is
   the middle of the gun's front 2 cm (the muzzle); the right side is where a ray from the right meets the gun there */
const GRIPFED = new Set(["mp9", "mac10", "tec9", "mp7", "ump"]), PORTS = {};
export const portOf = w => PORTS[w] || null;
function ejectPort(S, m, gx) {
  const b = S.box, P = S.geom.attributes.position, g = m.grip;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < P.count; i++) if (P.getZ(i) < b.min.z + .02) { const y = P.getY(i); if (y < lo) lo = y; if (y > hi) hi = y; }
  let y = lo < hi ? (lo + hi) / 2 : g.top.y + .03, z;
  if (m.kind === "pistol" || (GRIPFED.has(m.w) && !m.magAhead)) z = m.trigger.z - .01;   /* the generated MP7 and UMP carry theirs ahead of the grip (2026-11-30): over it, as a rifle */
  else z = m.mag ? Math.max(m.mag.z, g.top.z - .2) + .03 : m.trigger.z - .06;
  if (m.kind === "pistol") {   // just under the top of the slide over the trigger
    const d = spans(S, new THREE.Vector3(gx, b.max.y + .05, z), new THREE.Vector3(0, -1, 0));
    if (d.length) y = b.max.y + .05 - d[0][0] - .008;
  }
  for (let k = 0; k < 6; k++, y -= .004) {   // the right side there (a little lower where the ray misses)
    const sp = spans(S, new THREE.Vector3(b.max.x + .05, y, z), new THREE.Vector3(-1, 0, 0));
    if (sp.length) return (PORTS[m.w] = new THREE.Vector3(b.max.x + .05 - sp[0][0] + .004, y, z));
  }
  return (PORTS[m.w] = new THREE.Vector3(gx + .02, y, z));
}
// one-handed things: a knife's handle (the back part, along its length), a grenade's or the bomb's body
export function measureHeld(vm, w) {
  const S = shapeOf(vm); if (!S) return null;
  const b = S.box, k = kindOf(w), c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
  if (k === "knife") {
    // the handle: the back 40%; its centre line from the middle of its rays across, its half thickness
    const z = b.max.z - size.z * .2, ys = spans(S, new THREE.Vector3(c.x, b.max.y + .05, z), new THREE.Vector3(0, -1, 0)), xs = spans(S, new THREE.Vector3(b.max.x + .05, c.y, z), new THREE.Vector3(-1, 0, 0));
    const yc = ys.length ? b.max.y + .05 - (ys[0][0] + ys[ys.length - 1][1]) / 2 : c.y, xc = xs.length ? b.max.x + .05 - (xs[0][0] + xs[xs.length - 1][1]) / 2 : c.x;
    const ry = ys.length ? (ys[ys.length - 1][1] - ys[0][0]) / 2 : .012, rx = xs.length ? (xs[xs.length - 1][1] - xs[0][0]) / 2 : .01;
    return { w, kind: k, at: new THREE.Vector3(xc, yc, b.max.z - size.z * .22), along: new THREE.Vector3(0, 0, -1), ry, rx };
  }
  return { w, kind: k, at: c, r: Math.min(size.x, size.z) / 2, h: size.y };
}

/* ── how each hand holds it (gun frame): the wrist's place W, the fingers' direction F, the palm's facing P ──────────────
   A hand closes round a line across its knuckles: the right hand's runs up the grip, the support hand's along the
   handguard. HAND gives that line's place in the hand's own frame (metres at the hand's size): along the fingers from the
   wrist, and out from the palm by the palm's half thickness plus the part's own radius */
export const HAND = { thumb: [.6, 0], along: .08, alongL: .095, palm: .016, idx: .03, roll: 6 * Math.PI / 180, rollL: -6 * Math.PI / 180, yawL: 30 * Math.PI / 180,
  /* a pistol's support hand (hand metres, radians; hand lab 2026-11-24): half a finger lower than the shooting hand and
     out over its fingers (fwd, out), the palm turned back 30 degrees onto the grip's front left (flat on the left panel the
     wrist bent 35-52 back and 48-68 sideways: the forearm comes in from the left), the knuckle line 25 degrees nearer
     upright than the grip's (canted forward the wrist went past 50 toward the little finger), the thumb forward along
     the frame over the trigger guard */
  sup: { lower: .01, fwd: .012, out: .03, roll: 30 * Math.PI / 180, cant: -25 * Math.PI / 180, along: .95, thumb: [.15, -.6] } };
const frameOn = (line, dir, P, radial, along, out, k) => {
  const A = dir.clone().normalize(), Pn = P.clone().addScaledVector(A, -P.dot(A)).normalize(), F = new THREE.Vector3().crossVectors(Pn, A).multiplyScalar(radial).normalize();
  return { W: line.clone().addScaledVector(F, -along * k).addScaledVector(Pn, -out), F, P: Pn };
};
/* k: the hand's size in the gun frame (hand metres -> gun metres); radial: each rig hand's handedness (models.js) */
export function grips(m, k, radial, lowerL = 0, liftR = 0, fwdR = 0) {
  if (!m) return null;
  const g = m.grip, up = g.down.clone().negate(), res = {};
  // right hand: the knuckle line up the grip, index finger at its top; the palm on the grip's back and right, facing
  // forward and left into it; the line sits a hand's span below the grip's top
  const fwd = new THREE.Vector3(0, 0, -1).addScaledVector(up, up.z).normalize(), left = new THREE.Vector3(-1, 0, 0);   // forward and left, square to the grip
  const P = left.clone().multiplyScalar(Math.cos(HAND.roll)).addScaledVector(fwd, Math.sin(HAND.roll));
  const ell = (a, rx, rz) => 1 / Math.sqrt((Math.cos(a) / rx) ** 2 + (Math.sin(a) / rz) ** 2);   // the grip's radius that way (an ellipse)
  // the grip line's point under the middle of the hand: the index knuckle just under the trigger's height
  const ty = m.trigger.y - HAND.idx * k + liftR, c = g.top.clone().addScaledVector(g.down, Math.max(-.06, (g.top.y - ty) / -g.down.y)), radP = ell(HAND.roll, g.width, g.depth); c.z -= fwdR;   /* up to 6 cm over the grip's measured top: where its top merges with the guard it measures short (the M4) */
  res.R = frameOn(c, up, P, radial.R, HAND.along, (HAND.palm * k + radP), k);
  if (m.kind === "long" && m.guard) {
    // support hand: under the handguard, palm up (a touch to the left, so the fingers rise round its right side), the knuckle line along it but turned
    // 30 degrees (index forward-left): a hand coming from the left cups a handguard on the slant, straight along it the
    // wrist would bend 60 degrees toward the little finger
    const G = m.guard, Pl = new THREE.Vector3(Math.sin(HAND.rollL), Math.cos(HAND.rollL), 0);
    res.L = frameOn(G.at, new THREE.Vector3(-Math.sin(HAND.yawL), 0, -Math.cos(HAND.yawL)), Pl, radial.L, HAND.alongL, HAND.palm * k + G.r, k);
  } else if (m.kind === "pistol") {
    // support hand, thumbs forward as a pistol is held two-handed: the palm over the grip's left side, the fingers round the
    // front of the shooting hand's (its index under the trigger guard), the thumb forward along the frame. It closes round
    // the grip and the shooting fingers together, so its knuckle line runs down the front strap below the shooting hand's
    // and out over its fingers (lowerL: further down, where a gun's trigger guard is in the way: gripFor)
    const s = HAND.sup, Ac = up.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), -s.cant);
    const Pl = new THREE.Vector3(1, 0, 0).multiplyScalar(Math.cos(s.roll)).addScaledVector(fwd, -Math.sin(s.roll));
    res.L = frameOn(c.clone().addScaledVector(g.down, (s.lower + lowerL) * k).addScaledVector(fwd, s.fwd * k), Ac, Pl, radial.L, HAND.along * s.along, HAND.palm * k + ell(s.roll, g.width, g.depth) + s.out * k, k);
  }
  return res;
}

/* one-handed things, in the right hand: a knife by its handle (the knuckle line along it), a grenade or the bomb by its
   body like a grip (knuckle line up it, palm on its right and back); their forearms come from a straight wrist */
export function heldGrip(h, k, radial) {
  if (!h) return null;
  if (h.kind === "knife") {
    // the palm under the handle and to its left, facing up and right into it, so the fingers come over it from the left
    // and the forearm rises from the bottom right with the wrist straight (palm-left, the forearm had to come down from above)
    const P = new THREE.Vector3(Math.cos(.87), Math.sin(.87), 0);
    return { R: frameOn(h.at, h.along, P, radial.R, HAND.along, HAND.palm * k + h.rx, k) };
  }
  const P = new THREE.Vector3(-Math.cos(.35), 0, -Math.sin(.35));
  return { R: frameOn(h.at.clone().add(new THREE.Vector3(0, -.01, 0)), new THREE.Vector3(0, 1, 0), P, radial.R, HAND.along, HAND.palm * k + h.r, k) };
}
/* the support hand's reload, by the gun's own parts (measured): [share of the reload time, where]. A long gun's hand goes to
   the magazine, takes it down out of sight, brings one up, seats it, works the bolt (an AK's charging handle reached
   under the gun on its right, the others' bolt release slapped on the left), goes back; a pistol's drops, brings a
   magazine up into the grip and pushes it home; a shotgun's thumbs a shell into the port.
   Each place: a hand frame on that part and how far the fingers close (a share of a full curl) */
// timed to the reload's sounds (client/audio.js RELOADS, shares of the reload): a rifle's magazine clicks out at .08 and in at
// .52 and its bolt at .82, so the hand is on the magazine just before each click and on the bolt at it; a pistol's out at
// .06 and in at .55
export const RELOAD = {
  long: [[0, "home"], [.06, "mag"], [.1, "mag"], [.24, "low"], [.38, "low"], [.5, "mag"], [.6, "mag"], [.78, "rack"], [.85, "rack"], [.95, "home"], [1, "home"]],
  pistol: [[0, "home"], [.05, "seat"], [.18, "drop"], [.4, "bring"], [.53, "seat"], [.68, "seat"], [1, "home"]],
  shell: [[0, "home"], [.35, "port"], [.6, "portIn"], [1, "home"]]
};
function places(m, k, radial) {
  const L = radial.L, out = {}, V = (...a) => new THREE.Vector3(...a);
  const on = (pt, A, P, curl, along = HAND.along, r = .02) => Object.assign(frameOn(pt, A, P, L, along, HAND.palm * k + r, k), { curl });
  const moved = (f, d, curl) => ({ W: f.W.clone().add(d), F: f.F, P: f.P, curl });
  if (m.mag) {
    out.mag = on(m.mag, V(0, 1, 0), V(1, 0, 0), .55, HAND.along * .9);   // the palm on the magazine's left side, fingers round its front
    out.low = moved(out.mag, V(-.08, -.34, .1), .55);
    out.drop = moved(out.mag, V(-.06, -.4, .1), .4); out.bring = moved(out.mag, V(-.04, -.2, .06), .5);
    out.seat = on(m.mag.clone().add(V(0, -.035, 0)), V(0, 0, -1), V(0, 1, 0), .3, HAND.along * .8);   // palm up under the grip, pushing it home
  }
  if (m.rack) out.rack = AKBOLT.has(m.w) ? on(m.rack, V(0, 0, -1), V(-1, 0, 0), .5, HAND.along * .9, .015)   // under the gun to the handle on its right
                                          : on(m.rack, V(0, 1, 0), V(1, 0, 0), .15, HAND.along * .75, .02);  // flat palm on the left of the receiver
  const port = m.mag ? m.mag.clone().add(V(0, .03, .02)) : m.grip.top.clone().add(V(0, -.03, -.12));
  out.port = on(port, V(0, 0, -1), V(0, 1, 0), .45, HAND.along * .9); out.portIn = moved(out.port, V(0, .015, -.02), .5);
  if (m.sil) {   // the silencer's turn (SILTURN): round its tube as round a handguard; at the threads' start; off the muzzle; down by the belt with it
    const s = m.sil, held = (f, far = true) => Object.assign(f, { curl: null, sil: true, far });   // sil: the fingers closed round the tube (gripFor: fingers.Lsil); far: the forearm reaches in from the left (SILFORE)
    out.sil = held(frameOn(s.c, V(-Math.sin(HAND.yawL), 0, -Math.cos(HAND.yawL)), V(Math.sin(HAND.rollL), Math.cos(HAND.rollL), 0), L, HAND.alongL, HAND.palm * k + s.r, k));
    out.silThread = held(moved(out.sil, V(0, 0, -SILTHREAD)));
    out.silFront = held(moved(out.sil, V(-.015, -.02, -(SILTHREAD + .04))));
    if (out.low) out.silPocket = held(moved(out.low, V(0, 0, 0)), false);
  }
  return out;
}
/* the silencer's turn (2026-11-30; before, the gun turned and the hands stayed where they were): screwed on or off by the
   support hand, in shares of the turn's time (weapons.js silencer attach and detach). On: the hand goes down to the belt,
   comes up with the silencer, sets it to the muzzle a little ahead of where it seats (SILTHREAD), screws it home in four
   strokes (the tube a quarter turn each, the hand rolling 50 degrees with it and back for the next grip, its fingers easing
   off on the way back), it seats with a click, the hand goes back on the gun. Off: the hand to the silencer, four strokes the
   other way, draws it off the muzzle and takes it down to the belt, then back on the gun. env: how far the gun is turned in
   for it (game.js), up and back down; show and hide: the silencer in the hand comes into sight and goes out of it there;
   click: the seat's click, or the silencer coming free (client/audio.js silencerSound) */
const SILTHREAD = .012;
/* the support forearm's line on the silencer (elbow to wrist, the camera's frame: right, up, back), from the bottom left of the
   view across to the muzzle; along the handguard's line it stood straight up from the bottom of the view */
const SILFORE = [.55, .45, -.7];
export const SILTURN = { n: 4, tube: Math.PI / 2, hand: 50 * Math.PI / 180,
  on: { keys: [[0, "home"], [.12, "silPocket"], [.28, "silFront"], [.36, "silThread"], [.84, "sil"], [.9, "sil"], [1, "home"]], twist: [.36, .84], show: .12, click: .86, env: [0, .15, .86, 1] },
  off: { keys: [[0, "home"], [.14, "sil"], [.62, "silThread"], [.72, "silFront"], [.88, "silPocket"], [1, "home"]], twist: [.14, .62], hide: .88, click: .64, env: [0, .12, .74, .94] } };
const sstep = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
/* where a turn is at share k: env, the stroke's roll of the hand about the bore (hand, radians), the tube's turn so far (tube),
   how far it has screwed (0 at the threads' start, 1 seated; the other way off), and the stroke's way back (back, 0..1) */
export function silPhase(goingOn, k) {
  const T = goingOn ? SILTURN.on : SILTURN.off, [a, b] = T.twist, n = SILTURN.n, sg = goingOn ? 1 : -1, during = k > a && k < b;
  const u = THREE.MathUtils.clamp((k - a) / (b - a), 0, 1), x = u * n, i = Math.min(n - 1, Math.floor(x)), s = u >= 1 ? 1 : x - i, turn = sstep(s / .6), back = sstep((s - .6) / .4);
  const [e0, e1, e2, e3] = T.env, env = sstep((k - e0) / (e1 - e0)) * (1 - sstep((k - e2) / (e3 - e2)));
  return { env, hand: during ? sg * SILTURN.hand * (turn - back) : 0, tube: sg * SILTURN.tube * (u >= 1 ? n : i + turn), screwed: u >= 1 ? 1 : (i + turn) / n, back: during ? back : 0 };
}
/* the threads' clicks, two in each stroke's turn, and the click at the end (shares of the turn's time) */
export function silTicks(goingOn) {
  const T = goingOn ? SILTURN.on : SILTURN.off, [a, b] = T.twist, d = (b - a) / SILTURN.n, ticks = [];
  for (let i = 0; i < SILTURN.n; i++) ticks.push(a + d * (i + .12), a + d * (i + .4));
  return { ticks, click: T.click };
}
/* the silencer moved by M (gun frame, from where it seats; null: back where it seats) and shown or not (null: as it is) */
const _sm = new THREE.Matrix4();
function placeSil(S, M, vis) {
  const o = S.obj;
  if (M) { _sm.copy(S.Ainv).multiply(M).multiply(S.A).multiply(S.L0); _sm.decompose(o.position, o.quaternion, o.scale); o.userData.silMoved = true; }
  else if (o.userData.silMoved) { S.L0.decompose(o.position, o.quaternion, o.scale); o.userData.silMoved = false; }
  if (vis != null) o.visible = vis;
}

/* ── fingers that close on the gun ──────────────────────────────────────────────────────────────────────────────────────
   A hand wraps a bar with all three joints of a finger closing together, the middle one most (closing one joint fully
   before the next left claws: a straight middle joint and a hooked tip). So each finger curls whole, in proportion,
   until it meets the gun (its skin a finger's radius round the bone); then its two outer joints keep closing until they
   meet it too; then the tip. The thumb's base is set across the palm, then its two joints close the same way. Done once
   per gun and hand, at the hand's rest place on the gun; the trigger finger is aimed into the guard and closed on the blade
   (onTrigger, below) */
const SYN = [1.25, 1.6, 1.05], TSYN = [.9, 1.15], RAD = [.0088, .0094, .009, .0078], TRAD = .0105;
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _hit = {}, _gi = new THREE.Matrix4(), _ab = new THREE.Vector3(), _ps = new THREE.Vector3();
const segDist = (p, a, b) => { _ab.subVectors(b, a); const t = THREE.MathUtils.clamp(_ps.subVectors(p, a).dot(_ab) / (_ab.lengthSq() || 1), 0, 1); return _ps.copy(a).addScaledVector(_ab, t).distanceTo(p); };
function touches(S, chain, from, r, avoid, to = chain.length) {
  // any point along the bones from..to within r of the gun's surface
  for (let j = from; j < to; j++) {
    const b = chain[j], nx = chain[j + 1]; b.getWorldPosition(_p);
    if (nx) nx.getWorldPosition(_q); else _q.set(0, b.position.length() * .92, 0).applyMatrix4(b.matrixWorld);   // the tip: as long as the bone before it
    for (let s = j === from ? .3 : 0; s <= 1.0001; s += .233) {
      const pt = _p.clone().lerp(_q, s).applyMatrix4(_gi), c = S.bvh.closestPointToPoint(pt, _hit, r, r);   /* any face within r ends the search */
      if (c && c.distance < r) return true;
      if (avoid) for (const k of avoid) if (segDist(pt, k.a, k.b) < r + k.r) return true;   // the other hand's fingers
    }
  }
  return false;
}
/* where on the gun (its frame) bones from..end touch it, as touches() finds it: the nearest surface of each touching point */
function contactAt(S, chain, from, r) {
  const out = [];
  for (let j = from; j < chain.length; j++) {
    const b = chain[j], nx = chain[j + 1]; b.getWorldPosition(_p);
    if (nx) nx.getWorldPosition(_q); else _q.set(0, b.position.length() * .92, 0).applyMatrix4(b.matrixWorld);
    for (let s = j === from ? .3 : 0; s <= 1.0001; s += .233) {
      const c = S.bvh.closestPointToPoint(_p.clone().lerp(_q, s).applyMatrix4(_gi), {});
      if (c && c.distance < r) out.push(c.point.clone());
    }
  }
  return out.length ? out : null;
}
/* whether points along the bones from..end are inside the gun (an odd number of its faces along a ray out): a finger that
   started against the gun and curled on can come out clear of its surface but buried in a thick part (2026-11-30) */
const _iray = new THREE.Ray(), INDIR = new THREE.Vector3(.31, -.17, .935).normalize();   // slanted, so it runs along no seam or face
function buried(S, chain, from) {
  for (let j = from; j < chain.length; j++) {
    const b = chain[j], nx = chain[j + 1]; b.getWorldPosition(_p);
    if (nx) nx.getWorldPosition(_q); else _q.set(0, b.position.length() * .92, 0).applyMatrix4(b.matrixWorld);
    for (let s = .5; s <= 1.0001; s += .5) { _iray.origin.copy(_p).lerp(_q, s).applyMatrix4(_gi); _iray.direction.copy(INDIR); if (S.bvh.raycast(_iray, THREE.DoubleSide).length % 2) return true; }
  }
  return false;
}
/* a hand's fingers and thumb as capsules in the gun's frame, as they are posed now: the other hand closes round them */
export function fingerCaps(arms, k, vm) {
  const S = arms.side[k], sc = arms.root.getWorldScale(new THREE.Vector3()).x, gs = vm.getWorldScale(new THREE.Vector3()).x, inv = vm.matrixWorld.clone().invert(), out = [];
  const chains = S.fingers.map((ch, i) => [ch, RAD[i]]); if (S.thumb[0]) chains.push([S.thumb, TRAD]);
  for (const [ch, r] of chains) ch.forEach((b, j) => {
    const a = b.getWorldPosition(new THREE.Vector3()), e = ch[j + 1] ? ch[j + 1].getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, b.position.length() * .92, 0).applyMatrix4(b.matrixWorld);
    out.push({ a: a.applyMatrix4(inv), b: e.applyMatrix4(inv), r: r * sc / gs });
  });
  return out;
}
export function closeFingers(arms, k, vm, opts = {}) {
  const S = opts.shape || shapeOf(vm); if (!S) return null;   // opts.shape: another shape in the gun frame (the silencer's tube)
  const side = arms.side[k], rest = arms.rest, sc = arms.root.getWorldScale(new THREE.Vector3()).x, gs = vm.getWorldScale(new THREE.Vector3()).x;
  vm.updateMatrixWorld(true); _gi.copy(vm.matrixWorld).invert();
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion();
  const set = (b, a, a2 = 0) => { b.quaternion.copy(rest.get(b)[1]).multiply(q.setFromAxisAngle(X, a)); if (a2) b.quaternion.multiply(q.setFromAxisAngle(Z, a2)); b.updateMatrixWorld(true); };
  // the largest t in [0, 1] for which apply(t) leaves bones from.. clear of the gun (a coarse sweep, then halving). A finger
  // that touches before it bends stays straight, unless `restart`: then it curls on until it is clear of the gun again (and
  // not buried in it), at most .9 of the way, and closes from there; the same when it stops within .15 of its start. A real
  // finger does that: the middle finger under a trigger guard's bar, a fingertip on the magazine, wraps the grip rather than
  // poking straight out (2026-11-30: the UMP's, AUG's, SG 553's, SSG 08's, MAC-10's middle fingers stood straight). A clear
  // pose is a real one whatever the path to it: the samples along each bone lie closer together than a finger is thick
  const sweep = (apply, chain, from, r, restart = false) => {
    let a = 0, hi = 1; apply(0);
    const clear = t0 => { for (let t = t0; t <= .9001; t += .05) { apply(t); if (!touches(S, chain, from, r, opts.avoid) && !buried(S, chain, from)) return t; } return 0; };
    const close = () => { hi = 1; for (let t = a + .05; t <= 1.0001; t += .05) { apply(t); if (touches(S, chain, from, r, opts.avoid)) { hi = t; break; } a = t; if (t > .99) { hi = 1; a = 1; } } };
    if (touches(S, chain, from, r, opts.avoid)) {
      if (!restart) return 0;
      if (!(a = clear(.05))) { apply(0); return 0; }
    }
    close();
    // stopped almost at once (a middle finger under a guard's bar, against the magazine): the same, it curls on past
    if (restart && hi <= .15 && a < .15) { const c = clear(hi + .05); if (c) { a = c; close(); } }
    for (let it = 0; it < 5 && hi - a > .004; it++) { const m = (a + hi) / 2; apply(m); if (touches(S, chain, from, r, opts.avoid)) hi = m; else a = m; }
    apply(a); return a;
  };
  const wrap = (chain, r, syn, base = null, spread = 0) => {
    const ang = [0, 0, 0].slice(0, chain.length), lim = syn.map(x => x * 1.15);
    const put = () => chain.forEach((b, j) => set(b, ang[j], j ? 0 : spread));
    const from = base == null ? 0 : 1;
    if (base != null) ang[0] = base;
    const c1 = sweep(t => { for (let j = from; j < chain.length; j++) ang[j] = t * syn[j]; put(); }, chain, from, r, !!opts.restart && base == null);
    const a1 = ang.slice();
    if (chain.length - from > 1) sweep(t => { for (let j = from + 1; j < chain.length; j++) ang[j] = Math.min(lim[j], a1[j] + t * syn[j]); put(); }, chain, from + 1, r);
    const a2 = ang.slice(), last = chain.length - 1;
    if (last > from + 1) sweep(t => { ang[last] = Math.min(lim[last], a2[last] + t * syn[last]); put(); }, chain, last, r);
    const out = ang.map(x => +x.toFixed(3)); if (spread) out[3] = spread;   // a finger turned sideways at its base (models.js bend's fourth number)
    return out;
  };
  /* the trigger finger, into the guard and onto the trigger (2026-11-30). From one start (its base turned .3, no spread) the
     finger ran straight into the guard or the trigger on 11 of 17 long guns, the AK's among them, so it never bent and
     poked out through the guard. Now 56 starts: its base turned in by b, its spread s lifting or lowering it in the hand's
     plane (the finger's own sideways turn, models.js bend's fourth number). From each start whose first bone is clear of
     the gun the two outer joints close until they meet something (a finger that meets the gun straight curls on until it
     fits the guard's opening first; one that meets the blade straight is a long reach, kept, a bent one liked better). Of
     the starts whose finger meets the blade itself, within opts.near (12 mm, 16 on a pistol's small guard) of its front
     edge as the gun's side shows it (opts.blade, guardOf; else 3 cm down from the measured trigger), not the guard, the
     receiver or the magazine, the nearest to the blade and the plain start wins: [b, pip, dip, s]. None: the old close */
  const onTrigger = (ch, r) => {
    const T = opts.trigAt, L = opts.blade && opts.blade.length >= 2 ? opts.blade : [new THREE.Vector3(T.x, T.y + .008, T.z - .004), new THREE.Vector3(T.x, T.y - .03, T.z - .004)];
    const yz = v => new THREE.Vector3(0, v.y, v.z), LY = L.map(yz), onBlade = p => { const q = yz(p); let d = Infinity; for (let i = 0; i + 1 < LY.length; i++) d = Math.min(d, segDist(q, LY[i], LY[i + 1])); return d; };   /* the blade's front edge, seen from the side (the blade is thin: its x does not matter) */
    const put = (b0, s0, t) => { set(ch[0], b0, s0); set(ch[1], t * SYN[1]); set(ch[2], t * SYN[2]); };
    let best = null;
    for (const b0 of [opts.trigger, .15, 0, .45, .6, .8, 1, 1.2]) for (const s0 of [0, .15, -.15, .3, -.3, .45, -.45]) {
      put(b0, s0, 0); if (touches(S, ch, 0, r, null, 1)) { if (opts.debug) opts.debug.push([b0, s0, "base", (contactAt(S, ch, 0, r) || [])[0]]); continue; }   // its first bone is in the gun: the curl cannot help
      let t = 0;
      if (touches(S, ch, 1, r)) {
        // straight, it already meets the gun: on the blade itself that is the pose (a long reach, as the M4's: the tip on the
        // trigger, a bent finger is liked better); else it reaches past the trigger into the guard, and curled on it may fit
        const m0 = Math.min(...contactAt(S, ch, 1, r).map(onBlade));
        if (m0 < (opts.near || .012)) { const score = m0 + .01 * (Math.abs(b0 - opts.trigger) + Math.abs(s0)) + .02; if (opts.debug) opts.debug.push([b0, s0, 0, null, +m0.toFixed(3)]); if (!best || score < best.score) best = { b0, s0, t: 0, score, straight: true }; continue; }
        t = -1; for (let k = .1; k <= .6001; k += .1) { put(b0, s0, k); if (!touches(S, ch, 1, r) && !buried(S, ch, 1)) { t = k; break; } }
        if (t < 0) { if (opts.debug) opts.debug.push([b0, s0, "t0", (contactAt(S, ch, 1, r) || [])[0]]); continue; }
      }
      for (let k = t + .1; k <= 1.0001; k += .1) { put(b0, s0, k); if (touches(S, ch, 1, r)) break; t = k; }
      if (t > .99 || b0 + t * SYN[1] < .5) { if (opts.debug) opts.debug.push([b0, s0, t]); continue; }   // closes on nothing, or hardly bends
      put(b0, s0, t + .1); const cps = contactAt(S, ch, 1, r); if (!cps) continue;
      const miss = Math.min(...cps.map(onBlade)), score = miss + .01 * (Math.abs(b0 - opts.trigger) + Math.abs(s0)); if (opts.debug) opts.debug.push([b0, s0, t, cps[0], +miss.toFixed(3)]);
      if (miss < (opts.near || .012) && (!best || score < best.score)) best = { b0, s0, t, score };
    }
    if (!best) return null;
    const { b0, s0 } = best, ang = [b0, 0, 0];
    if (best.straight) { put(b0, s0, 0); return [b0, 0, 0, s0]; }
    const t1 = sweep(t => { ang[1] = t * SYN[1]; ang[2] = t * SYN[2]; put(b0, s0, t); }, ch, 1, r, true);
    const d0 = ang[2]; sweep(t => { ang[2] = Math.min(SYN[2] * 1.15, d0 + t * SYN[2]); set(ch[2], ang[2]); }, ch, 2, r);
    return t1 > 0 ? [b0, +ang[1].toFixed(3), +ang[2].toFixed(3), s0] : null;
  };
  const out = { fingers: [], thumb: null };
  side.fingers.forEach((ch, i) => {
    if (opts.only && !opts.only.includes(i)) return out.fingers.push([0, 0, 0]);   // a quick test of some fingers alone
    const r = RAD[i] * sc / gs;
    if (opts.trigger == null || i) return out.fingers.push(wrap(ch, r, SYN));
    out.fingers.push((opts.trigAt && onTrigger(ch, r)) || wrap(ch, r, SYN, opts.trigger));
  });
  /* a finger left nearly straight (its two inner joints closed less than .4 of the others' mean) while the others wrap: it
     is wedged in a gap narrower than itself, every curl touching or inside the gun (2026-11-30: the UMP's ring finger, the
     FAMAS's and P90's middle fingers, between the grip and the magazine). Once more as a thinner finger, .6 of its radius,
     squeezed in, straight on and turned a little either way at its base; the one that closes furthest is kept where it
     closes further than before */
  if (!opts.only) {
    const inner = a => a[0] + a[1], wraps = out.fingers.map((a, i) => i || opts.trigger == null ? i : -1).filter(i => i >= 0);
    for (const i of wraps) {
      const rest = wraps.filter(j => j !== i), mean = rest.reduce((a, j) => a + inner(out.fingers[j]), 0) / (rest.length || 1);
      if (inner(out.fingers[i]) >= .4 * mean) continue;
      const ch = side.fingers[i]; let best = null;
      for (const s of [0, -.15, .15, -.3, .3]) { const f2 = wrap(ch, RAD[i] * sc / gs * .6, SYN, null, s); if (!best || inner(f2) > inner(best) + .05) best = f2; }
      if (inner(best) > inner(out.fingers[i])) out.fingers[i] = best;
      const f = out.fingers[i]; ch.forEach((b, j) => set(b, f[j], j ? 0 : f[3] || 0));
    }
  }
  if (side.thumb[0] && !opts.only) {
    const [b1, b2, b3] = side.thumb, t0 = opts.thumbBase || HAND.thumb;
    set(b1, t0[0], t0[1]);
    const ang = wrap([b2, b3], TRAD * sc / gs, TSYN);
    out.thumb = [t0[0], t0[1], ang[0], ang[1]];
  }
  return out;
}

/* ── the arms behind the hands ─────────────────────────────────────────────────────────────────────────────────────────
   Each arm's shoulder is worked back from its hand: the forearm leaves the wrist along that grip's natural line (FORE),
   which puts the elbow; from there the upper arm runs down, back and out of sight under the view (viewmodels hide it so:
   the gun is drawn small and far out, real shoulders could not reach it). Every grip, rifle, pistol or knife, so gets a
   natural wrist and forearm by construction; the solve in models.js picks the elbow round that and spreads the twist */
export const ANCHOR = { down: { R: [.35, -.85, .4], L: [-.35, -.85, .4] } };
/* the forearm's line into each grip (gun frame, elbow to wrist): the shooting hand's from behind, nearly level, a little
   outside; the support hand's up from below and outside, its wrist cocked back under the handguard (so the forearm rises
   from the bottom of the view as in CS, not across it); a pistol's support hand from below and outside */
export const FORE = { R: [-.2, .05, -.98], Llong: [.45, .6, -.6], Lpistol: [.45, .45, -.77] };
let CAM = null;
const camQ = () => CAM ? CAM.getWorldQuaternion(_cq) : _cq.identity(), _cq = new THREE.Quaternion();
const D2R = Math.PI / 180;
function anchor(arms, k, T, fore) {
  const S = arms.side[k], sc = arms.root.getWorldScale(new THREE.Vector3()).x, A = new THREE.Vector3().crossVectors(T.F, T.P).multiplyScalar(S.radial);
  const a = fore ? fore.clone().normalize() : T.F.clone().addScaledVector(T.P, Math.tan(WRIST.ext[0] * D2R)).addScaledVector(A, Math.tan(WRIST.uln[0] * D2R)).normalize();
  T.ext0 = Math.atan2(a.dot(T.P), a.dot(T.F)) / D2R; T.uln0 = Math.atan2(a.dot(A), a.dot(T.F)) / D2R;   // the solve keeps this wrist
  const E = T.at.clone().addScaledVector(a, -S.lb * sc), down = new THREE.Vector3(...ANCHOR.down[k]).normalize().applyQuaternion(camQ());
  T.shoulder = E.clone().addScaledVector(down, S.la * sc); T.pole = E.clone().sub(T.shoulder.clone().lerp(T.at, .5)).normalize();
  return T;
}
/* a grip raked further back than RAKE (the generated Galil's, 33 degrees) brings the shooting forearm down onto it from a
   higher elbow by the difference, as a shooter's elbow rises on a sporting stock's grip: along the usual line the wrist bent
   36 degrees toward the little finger (the fingers run forward and down round a raked grip) */
const RAKE = 25 * Math.PI / 180, XAX = new THREE.Vector3(1, 0, 0);
const foreOf = (vm, c, k) => { if (c.kind !== "long" && c.kind !== "pistol") return null;
  const f = new THREE.Vector3(...(k === "R" ? FORE.R : c.kind === "pistol" ? FORE.Lpistol : FORE.Llong)), g = c.m && c.m.grip;
  if (k === "R" && g) { const over = Math.atan2(g.down.z, -g.down.y) - RAKE; if (over > 0) f.applyAxisAngle(XAX, -over); }
  return f.transformDirection(vm.matrixWorld); };

/* ── every frame ────────────────────────────────────────────────────────────────────────────────────────────────────────
   The rest grip (measured, turned, fingers closed) is worked out once per gun view and arms, then carried on the gun:
   recoil, sway, the draw and the inspect move the gun and the hands go with it */
let CACHE = new WeakMap();
export const resetGrips = () => { CACHE = new WeakMap(); for (const k in THIRD) delete THIRD[k]; };   // after a change to HAND or the arms (tests, tools)
/* other players' hands (models.js setGrips): their wrists' places on the gun in their hands, from the same measured grip and
   handguard. The fighters' hands have no fingers to close and turning them tore their skin, so each wrist keeps the spot the
   old fixed places gave on the AK and the Glock, now taken from the gun's own grip (and handguard) instead of its origin
   (gun frame metres: a long gun's right wrist above and behind its grip's middle, its left on the handguard's underside; a
   pistol's two wrists by its grip) */
const MEASW = {}, THIRD = {}, TP = { R: [.017, .057, -.01], L: [.017, -.03, .019], RP: [0, .035, -.03], LP: [-.029, .026, -.021] };
export const thirdGrips = w => { if (THIRD[w] !== undefined) return THIRD[w]; const m = MEASW[w]; if (!m) return null;
  if (!m.grip) return (THIRD[w] = null);
  const g = m.grip, ty = m.trigger.y - HAND.idx, c = g.top.clone().addScaledVector(g.down, Math.max(0, (g.top.y - ty) / -g.down.y)), V = a => new THREE.Vector3(...a), P = m.kind === "pistol";
  return (THIRD[w] = { R: c.clone().add(V(P ? TP.RP : TP.R)), L: P ? c.clone().add(V(TP.LP)) : m.guard ? m.guard.at.clone().add(V(TP.L)) : null }); };
const _c = new THREE.Quaternion();
const toWorld = (vm, f) => ({ at: vm.localToWorld(f.W.clone()), F: f.F.clone().transformDirection(vm.matrixWorld), P: f.P.clone().transformDirection(vm.matrixWorld) });
const curlOf = (lvl, t = 1) => ({ fingers: [0, 1, 2, 3].map(() => SYN.map(x => x * lvl * t)), thumb: [.25, -.55, .4 * lvl, .6 * lvl] });
export function gripFor(arms, w, vm) {
  let per = CACHE.get(vm); if (!per) CACHE.set(vm, per = new WeakMap());
  let c = per.get(arms); if (c) return c;
  scaleArms(arms, kindOf(w)); vm.updateMatrixWorld(true);
  const k = arms.root.getWorldScale(new THREE.Vector3()).x / vm.getWorldScale(new THREE.Vector3()).x, radial = { R: arms.side.R.radial, L: arms.side.L.radial };
  const kind = kindOf(w), m = kind === "long" || kind === "pistol" ? measure(vm, w) : measureHeld(vm, w);
  c = { m, kind, fr: null, fingers: {}, places: m && m.grip ? places(m, k, radial) : {} };
  // close the fingers with the hands at their rest grip. A pistol's support hand closes round the shooting hand's fingers as
  // well as the grip, its thumb forward along the frame; where its index starts inside the trigger guard (it would stay
  // straight: a finger that touches before it bends does not bend) it goes down 3 mm at a time, up to 1.5 cm (the USP)
  let caps = null;
  /* the shooting hand's height, checked against the trigger guard's opening (2026-11-30): its index knuckle within the
     opening, 1 cm in from its top and its bottom (the middle of one less than 2 cm tall), else no higher or lower than
     that. Where a grip merges with the guard over it (the M4's, the Negev's) it measured short, and a pistol's grip could
     not be followed up into its frame: the old height left those trigger fingers under the guard, round the magazine or
     the front of the grip. Measured on the posed hand, so it holds for any arms file */
  c.liftR = 0; c.fwdR = 0;
  if (m && m.hole && m.grip) {
    const knuckle = () => { const f0 = grips(m, k, radial, 0, c.liftR, c.fwdR); arms.pose(anchor(arms, "R", toWorld(vm, f0.R), foreOf(vm, c, "R")), null); return vm.worldToLocal(arms.side.R.fingers[0][0].getWorldPosition(new THREE.Vector3())); };
    const H = m.hole; let y = knuckle().y, lo = H.bottom + .01, hi = H.top - .01; if (lo > hi) lo = hi = (H.top + H.bottom) / 2;
    c.liftR = y < lo ? lo - y : y > hi ? hi - y : 0;
    /* and forward where the trigger is more than 4.5 cm ahead of the knuckle: on a grip much deeper than a hand (the M4's,
       10 cm at the game's scale) the hand sat so far back that the blade lay 7.5 cm ahead, out of a bent finger's reach */
    if (m.blade && m.blade.length) c.fwdR = THREE.MathUtils.clamp(knuckle().z - m.blade[m.blade.length >> 1].z - .045, 0, m.grip.depth - .005);   /* never past the grip's front: the fingers close on the grip, not on the air ahead of it (a stock's grip far behind its trigger) */
  }
  for (let low = 0; ; low += .003) {
    const fr = c.fr = kind === "long" || kind === "pistol" ? grips(m, k, radial, low, c.liftR, c.fwdR) : heldGrip(m, k, radial);
    if (!fr) break;
    const r = fr.R ? anchor(arms, "R", toWorld(vm, fr.R), foreOf(vm, c, "R")) : null, l = fr.L ? anchor(arms, "L", toWorld(vm, fr.L), foreOf(vm, c, "L")) : null;
    if (r && c.fingers.R) Object.assign(r, c.fingers.R);   // a retry: the shooting hand as it closed the first time
    arms.pose(r, l);
    if (fr.R && !c.fingers.R) c.fingers.R = closeFingers(arms, "R", vm, kind === "long" || kind === "pistol" ? { trigger: .3, trigAt: m.trigger, blade: m.blade, near: kind === "pistol" ? .016 : .012, restart: true } : { restart: true });
    if (!fr.L) break;
    if (kind !== "pistol") { c.fingers.L = closeFingers(arms, "L", vm, { restart: true }); break; }
    caps = caps || fingerCaps(arms, "R", vm); c.lowL = low;
    // the support index alone first (cheap); the whole hand once, where that finger closes
    if (closeFingers(arms, "L", vm, { avoid: caps, only: [0] }).fingers[0][0] > .05 || low > .0149) { c.fingers.L = closeFingers(arms, "L", vm, { avoid: caps, thumbBase: HAND.sup.thumb }); break; }
  }
  // the support hand's fingers round the silencer's tube, for its turn (SILTURN)
  if (m && m.sil && c.places.sil && c.fr && c.fr.R && c.fr.L) {
    arms.pose(Object.assign(anchor(arms, "R", toWorld(vm, c.fr.R), foreOf(vm, c, "R")), c.fingers.R), anchor(arms, "L", toWorld(vm, c.places.sil), foreOf(vm, c, "L")));
    c.fingers.Lsil = closeFingers(arms, "L", vm, { shape: m.sil.S, restart: true });
  }
  per.set(arms, c); return c;
}
const HANG = { at: [-.32, -.78, -.22], F: [0, -1, -.2], P: [1, 0, 0] };   // a free left hand, out of sight below the view
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _m = new THREE.Matrix4();
const qOf = (f, q) => q.setFromRotationMatrix(_m.makeBasis(f.F, f.P, new THREE.Vector3().crossVectors(f.F, f.P)));
const basisOf = f => new THREE.Matrix4().makeBasis(f.F, f.P, new THREE.Vector3().crossVectors(f.F, f.P)).setPosition(f.W);   // a hand frame as a matrix (gun frame)
const aboutBore = (C, a) => new THREE.Matrix4().makeTranslation(C.x, C.y, 0).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 0, -1), a)).multiply(new THREE.Matrix4().makeTranslation(-C.x, -C.y, 0));
/* two finger poses mixed (a finger's fourth number, its turn sideways, can be on one side only; it was NaN then) */
const mixFingers = (ca, cb, t) => ({ fingers: ca.fingers.map((a, j) => { const b = cb.fingers[j]; return Array.from({ length: Math.max(a.length, b.length) }, (_, n) => (a[n] || 0) + ((b[n] || 0) - (a[n] || 0)) * t); }),
  thumb: ca.thumb && cb.thumb ? ca.thumb.map((x, n) => x + (cb.thumb[n] - x) * t) : ca.thumb || cb.thumb });
/* st: { drawK (1 at the draw's start), rp (a magazine reload's progress 0..1), sp (a shell's progress 0..1) } */
export function poseHands(arms, w, vm, camera, st = {}) {
  CAM = camera; vm.updateMatrixWorld(true);
  const c = gripFor(arms, w, vm), drawK = st.drawK || 0; scaleArms(arms, c.kind);
  if (!c.fr || !c.fr.R) return null;
  const relax = (f, t) => f && { fingers: f.fingers.map(a => a.map(x => x * (1 - t))), thumb: f.thumb && f.thumb.map((x, i) => i < 2 ? x : x * (1 - t)) };
  const R = Object.assign(anchor(arms, "R", toWorld(vm, c.fr.R), foreOf(vm, c, "R")), relax(c.fingers.R, drawK * .5));
  let L = null;
  const SL = c.m && c.m.sil, T = st.sil && SL && c.places.sil && c.fingers.Lsil ? (st.sil.on ? SILTURN.on : SILTURN.off) : null;   // a silencer's turn (st.sil: { on: going on, k })
  if (c.fr.L) {
    let f = c.fr.L, fingers = relax(c.fingers.L, drawK * .8), fore = foreOf(vm, c, "L");
    const keys = T ? T.keys : st.sp != null ? RELOAD.shell : st.rp != null ? RELOAD[c.kind] : null, p = T ? st.sil.k : st.sp ?? st.rp;
    if (keys) {
      let i = 0; while (i < keys.length - 1 && keys[i + 1][0] <= p) i++;
      const A = keys[i], B = keys[Math.min(i + 1, keys.length - 1)], t = B[0] > A[0] ? THREE.MathUtils.smoothstep(p, A[0], B[0]) : 1;
      const get = K => K[1] === "home" ? Object.assign({}, c.fr.L, { curl: null }) : c.places[K[1]] || Object.assign({}, c.fr.L, { curl: null });
      const fa = get(A), fb = get(B), q = qOf(fa, _qa).slerp(qOf(fb, _qb), t), basis = new THREE.Matrix4().makeRotationFromQuaternion(q);
      f = { W: fa.W.clone().lerp(fb.W, t), F: new THREE.Vector3().setFromMatrixColumn(basis, 0), P: new THREE.Vector3().setFromMatrixColumn(basis, 1) };
      const fing = K => K.sil ? c.fingers.Lsil : K.curl == null ? c.fingers.L : curlOf(K.curl);
      fingers = mixFingers(fing(fa), fing(fb), t);
      const far = (fa.far ? 1 - t : 0) + (fb.far ? t : 0);   // reaching for the silencer: the forearm swings over to its own line
      if (far > 0) { const s = new THREE.Vector3(...SILFORE).normalize().applyQuaternion(camQ()); fore = fore.clone().lerp(s, far).normalize(); }
    }
    if (T) {
      const P = silPhase(st.sil.on, p), ax = new THREE.Vector3(0, 0, -1), C = new THREE.Vector3(SL.c.x, SL.c.y, 0);
      let M = null, vis = null;
      if (st.sil.on ? p >= T.show && p < T.twist[0] : p > T.twist[1] && p < T.hide) M = basisOf(f).multiply(basisOf(c.places.sil).invert());   // in the hand
      else if (p >= T.twist[0] && p <= T.twist[1]) M = new THREE.Matrix4().makeTranslation(0, 0, -SILTHREAD * (st.sil.on ? 1 - P.screwed : P.screwed)).multiply(aboutBore(C, P.tube));   // on its threads
      if (st.sil.on) vis = p >= T.show; else vis = p < T.hide;
      placeSil(SL, M, vis);
      if (P.hand) {   // the stroke: the hand rolls round the bore with the tube, the forearm half as far; on the way back its fingers ease off
        const R = new THREE.Quaternion().setFromAxisAngle(ax, P.hand);
        f = { W: f.W.clone().sub(C).applyQuaternion(R).add(C), F: f.F.clone().applyQuaternion(R), P: f.P.clone().applyQuaternion(R) };
        fore = fore.clone().applyAxisAngle(ax.clone().transformDirection(vm.matrixWorld), P.hand * .5);
        const ease = 1 - .35 * Math.sin(Math.PI * P.back); fingers = { fingers: fingers.fingers.map(a => a.map((x, n) => n < 3 ? x * ease : x)), thumb: fingers.thumb && fingers.thumb.map((x, n) => n < 2 ? x : x * ease) };
      }
    } else if (SL) placeSil(SL, null, null);
    L = Object.assign(anchor(arms, "L", toWorld(vm, f), fore), fingers);
  } else {
    const q = camera.getWorldQuaternion(_c);
    L = Object.assign(anchor(arms, "L", { at: camera.localToWorld(new THREE.Vector3(...HANG.at)), F: new THREE.Vector3(...HANG.F).normalize().applyQuaternion(q), P: new THREE.Vector3(...HANG.P).applyQuaternion(q) }), curlOf(.3));
  }
  return arms.pose(R, L);
}
/* the arms on the camera: the rig faces -Z as the camera does (each shoulder is then placed from its hand, above). Their
   scale against the gun's (.62) by what is held: rifles are drawn about 1.3 x real (the AK's grip is 7 cm deep) and take
   the hand at 1.16 x the gun; pistols are drawn near real size, where that hand swallowed the grip, so 1.03 x. It changes
   with the draw, while the gun comes up from below the view */
export const MOUNT = { scale: { long: .72, pistol: .64, knife: .66, nade: .66, c4: .7 }, shoulders: [0, -.17, .07] };
export function mountArms(arms, camera) {
  const r = arms.root; r.position.set(0, 0, 0); r.quaternion.identity(); r.scale.setScalar(1); r.updateMatrixWorld(true);
  const inv = r.matrixWorld.clone().invert(); arms.mid = arms.side.R.up.getWorldPosition(new THREE.Vector3()).add(arms.side.L.up.getWorldPosition(new THREE.Vector3())).multiplyScalar(.5).applyMatrix4(inv);
  camera.add(r); scaleArms(arms, "long");
}
function scaleArms(arms, kind) {
  const sc = MOUNT.scale[kind] || MOUNT.scale.long, r = arms.root; if (r.scale.x === sc) return;
  r.scale.setScalar(sc); r.position.set(...MOUNT.shoulders).addScaledVector(arms.mid, -sc); r.updateMatrixWorld(true);
}

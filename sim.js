/* The shared simulation: the same file runs on the server (authoritative) and in every browser (prediction), so a
   client predicting its own movement and shots computes exactly what the server will. Movement is Source-style,
   collision is a capsule against a BVH of the map, spread comes from a seeded generator shared by both ends. */
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PROFILES, flatten, P_AK } from "./weapons.js";

export const U = 0.0254, DEG = Math.PI / 180;
export const TICK = 64, DT = 1 / TICK;
export const C = {
  maxspeed: 250 * U, rifle: 215 / 250, walk: 0.52, duck: 0.34, accel: 5.5, airaccel: 12, aircap: 30 * U,
  friction: 5.2, stopspeed: 100 * U, gravity: 800 * U, jump: 301.993 * U,
  radius: 16 * U, stand: 72 * U, crouch: 54 * U, eyeStand: 64 * U, eyeCrouch: 46 * U
};
/* the weapons (2026-11-29): every number lives in weapons.js, one profile per gun in five parts (ballistics, spread,
   recoil, feel, audio and visuals, and an optional silencer); this is its flat view with the short keys the simulation
   uses: dmg base damage x the hit zone (HG, the head x hs) x CS's falloff (range a 500 units) then armour (ap = CS's
   armour ratio, see armour()); rate seconds a shot; base [standing, crouched] / move (full run) / air / land spread in
   degrees; fire / accMax / tau the spray's own spread; spray the pattern; rec / recTap seconds a spray / a tap takes to
   settle; phases the reload's magazine out / in / bolt as shares of reload; silencer what right click screws on */
export const SPRAY = P_AK;
export const HG = { head: 4, body: 1, stomach: 1.25, arm: 1, leg: .75 };
export const WEAPONS = flatten(PROFILES);
export const NADES = ["he", "flash", "smoke", "molotov", "decoy"];
/* guns switched off for now (operator 2026-11-23: one mode, perfect each gun alone): those without a real model yet.
   Their code and numbers stay; nothing hands them out (no pickup, no buy, no bot, no ladder) while they are in here */
export const OFF = new Set([]);   // empty again (operator 2026-11-23 "unhide all"); the list was: zeus aug sg553 m4a1s famas galil negev ssg08 mac10 mp7 ump p90 p250 fiveseven tec9 cz75 nova xm1014
export const WIDS = Object.keys(WEAPONS);                     // index <-> id on the wire
export const DMG = { head: 36 * 4, body: 36, leg: 27 }, FIRE_INTERVAL = .1, RELOAD = 2.43, MAG = 30, RESERVE = 90;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/* what a hit does before armour: the gun's base damage times the hit zone, less CS's range falloff over the distance in
   metres. The knife has its own table and no falloff */
export function damageFor(W0, part, dist, sil = false) {
  if (typeof W0.dmg === "object") return W0.dmg[part] ?? W0.dmg.body;
  return W0.dmg * (part === "head" ? W0.hs ?? HG.head : HG[part] ?? 1) * Math.pow(rangeOf(W0, sil) || 1, dist / U / 500);
}
/* the falloff a shot had: a silencer changes it while on (weapons.js silencer.rangeMod) */
export const rangeOf = (W0, sil) => sil && W0.silencer ? W0.silencer.rangeMod : W0.range;
/* a silencer (2026-11-29): each gun that has one starts in its profile's state (the USP-S and M4A1-S on, the Maverick off);
   pflip / sflip name the primary / pistol whose silencer was turned the other way, so a newly given gun of another kind
   is back to its default without anyone resetting it */
export function silOn(s) {
  const W0 = WEAPONS[s.w]; if (!W0 || !W0.silencer) return false;
  const flip = s.w === s.prim ? s.pflip : s.w === s.sec ? s.sflip : "";
  return !!W0.silencer.on !== (flip === s.w);
}
/* CS's armour, exactly: armour covers the chest, stomach and arms, and the head only with a helmet; never the legs. On
   a covered hit, health takes dmg x (armour ratio / 2) and the armour loses half of what it stopped; if the armour runs
   out, the rest goes to health. Health and armour lose whole points (CS truncates). Changes s, returns the health lost */
export function armour(s, W0, part, dmg) {
  const covered = s.armor > 0 && part !== "leg" && (part !== "head" || s.helmet);
  if (!covered) return Math.floor(dmg);
  let hp = dmg * (W0.ap ?? 1) * .5, ar = (dmg - hp) * .5;
  if (ar > s.armor) { hp = dmg - s.armor / .5; ar = s.armor; }
  s.armor = Math.max(0, s.armor - Math.floor(ar)); if (!s.armor) s.helmet = false;
  return Math.floor(hp);
}

/* mulberry32: the shot's spread from (entity id, command number), identical on server and client */
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ── the map's collision: boxes for the stand-in, a transformed mesh for a generated world ─────────────────────── */
export function standinParts() {
  const parts = { stone: [], floor: [], wood: [], dark: [] };
  const box = (m, x, y, z, sx, sy, sz, ry = 0) => {
    const g = new THREE.BoxGeometry(sx, sy, sz), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4), d = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]][f]; uv.setXY(i, uv.getX(i) * d[0] / 2.5, uv.getY(i) * d[1] / 2.5); }
    g.rotateY(ry); g.translate(x, y, z); parts[m].push(g);
  };
  const W = 52, D = 38, H = 6;
  box("floor", 0, -.5, 0, W, 1, D);
  box("stone", 0, H / 2, -D / 2 - .5, W + 2, H, 1); box("stone", 0, H / 2, D / 2 + .5, W + 2, H, 1);
  box("stone", -W / 2 - .5, H / 2, 0, 1, H, D); box("stone", W / 2 + .5, H / 2, 0, 1, H, D);
  for (const [z0, z1] of [[-D / 2, -11], [-7, -1.6], [1.6, 7], [11, D / 2]]) box("stone", 0, 2, (z0 + z1) / 2, 1.2, 4, z1 - z0);
  box("stone", 0, 3.4, 0, 1.2, 1.2, 3.2);
  box("stone", -15, 2.2, -6, 12, 4.4, .8); box("stone", -15, 2.2, 6, 12, 4.4, .8);
  box("stone", -9, 2.2, -3.6, .8, 4.4, 4); box("stone", -9, 2.2, 3.6, .8, 4.4, 4); box("stone", -9, 3.7, 0, .8, 1.4, 3.2);
  box("dark", -15, 4.6, 0, 12.8, .4, 12.8);
  box("stone", 18, 1.1, -12, 12, 2.2, 10);
  box("dark", 10.2, 1.1, -12, 4.2, .25, 3.2); { const g = new THREE.BoxGeometry(6.2, .3, 3); g.rotateZ(-Math.atan2(2.2, 6)); g.translate(9.1, 1.05, -8.4); parts.stone.push(g); }
  box("stone", 18, 2.75, -7.3, 12, 1.1, .4);
  for (const [x, z, s, st] of [[8, 8, 1.3, 1], [9.4, 8.2, 1.3, 1], [8.6, 9.6, 1.3, 2], [-5, -14, 1.3, 1], [-4, 14, 1.3, 2], [14, 3, 1.3, 1], [20, 10, 1.3, 1], [21.4, 10.3, 1.3, 1], [-21, -14, 1.3, 1], [-20.5, 13, 1.3, 2], [4, -3, 1.0, 1]])
    for (let k = 0; k < st; k++) box("wood", x, s / 2 + k * s, z, s, s, s, (x * 7 + z) % 3 * .2);
  for (let x = -20; x <= 20; x += 8) box("stone", x, 2.5, 16, .9, 5, .9);
  return parts;
}
/* the shooting range (2026-11-29): a hall 32 x 96 m; the player's line at z 1.5 facing -z; the middle lane between low
   walls with posts at 5, 10, 25 and 50 m; on the right a spray wall 10 m out and a corner to peek round at 24 m; the
   left open for the moving targets; a grenade yard with cover at the far end; behind the line a long table where the
   page lays out every model. Same parts as the stand-in (stone, floor, wood, dark), so it draws the same way */
export function rangeParts() {
  const parts = { stone: [], floor: [], wood: [], dark: [] };
  const box = (m, x, y, z, sx, sy, sz) => {
    const g = new THREE.BoxGeometry(sx, sy, sz), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4), d = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]][f]; uv.setXY(i, uv.getX(i) * d[0] / 2.5, uv.getY(i) * d[1] / 2.5); }
    g.translate(x, y, z); parts[m].push(g);
  };
  box("floor", 0, -.5, -36, 32, 1, 96);                                                        // the floor, z 12 to -84
  box("stone", -16.25, 3, -36, .5, 6, 96); box("stone", 16.25, 3, -36, .5, 6, 96);             // the side walls
  box("stone", 0, 3, 12.25, 33, 6, .5); box("stone", 0, 4, -84.25, 33, 8, .5);                 // behind the line, the backstop
  box("dark", 0, .01, 0, 30, .02, .1);                                                         // the line
  box("wood", -4.5, .45, -29.5, .25, .9, 53); box("wood", 4.5, .45, -29.5, .25, .9, 53);       // the middle lane's low walls
  for (const z of [-5, -10, -25, -50]) for (const x of [-4.5, 4.5]) box("dark", x, 1.2, z, .32, .6, .32);   // distance posts
  box("stone", 10.5, 2, -10, 7, 4, .4);                                                        // the spray wall, 10 m out
  box("stone", 9, 1.5, -24, 6, 3, .4); box("wood", 12.6, .5, -30, 1.2, 1, 1.2);                // a corner to peek round, and cover
  box("wood", -6, .6, -66, 2, 1.2, 2); box("wood", 5, .6, -70, 3, 1.2, 1.5);                   // the grenade yard
  box("stone", 0, 1.5, -76, 6, 3, .4); box("wood", -10, .5, -74, 1.5, 1, 1.5);
  box("wood", 0, .45, 8, 26, .9, 1.2);                                                         // the models' table
  return parts;
}
export function mapMatrix(m) {
  return new THREE.Matrix4().compose(new THREE.Vector3(...(m.offset || [0, 0, 0])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(m.rotate || [0, 0, 0]).map(d => d * DEG), "XYZ")),
    new THREE.Vector3().setScalar(m.scale || 1));
}
/* every mesh in a parsed glTF scene, baked to world space, then the map's own transform */
export function gltfGeometries(sceneRoot, m) {
  const xf = mapMatrix(m), out = []; sceneRoot.updateMatrixWorld(true);
  sceneRoot.traverse(o => { if (o.isMesh) {
    // compressed (meshopt) files store positions as small integers: turn them into plain floats before any transform
    // is baked in, or the transform is written back into integer storage and the mesh is ruined
    const g = new THREE.BufferGeometry(), src = o.geometry.attributes.position, f = new Float32Array(src.count * 3);
    for (let i = 0; i < src.count; i++) { f[i * 3] = src.getX(i); f[i * 3 + 1] = src.getY(i); f[i * 3 + 2] = src.getZ(i); }
    g.setAttribute("position", new THREE.BufferAttribute(f, 3)); if (o.geometry.index) g.setIndex(o.geometry.index.clone());
    g.applyMatrix4(o.matrixWorld); g.applyMatrix4(xf); out.push(g); } });
  return out;
}

/* ── the world: raycasts, the capsule push-out, walkable space and routes ─────────────────────────────────────── */
export class World {
  constructor(geoms) {
    const pos = geoms.map(g => { const n = new THREE.BufferGeometry(); n.setAttribute("position", (g.index ? g.toNonIndexed() : g).attributes.position.clone()); return n; });
    this.geom = mergeGeometries(pos); this.bvh = new MeshBVH(this.geom); this.geom.boundsTree = this.bvh; this.geom.computeBoundingBox();
    this.bounds = this.geom.boundingBox; this.ray = new THREE.Ray();
    this.nodes = []; this.spawn = [[], []]; this.span = 0;
  }
  first(o, d, far) { this.ray.origin.copy(o); this.ray.direction.copy(d); const h = this.bvh.raycastFirst(this.ray, THREE.DoubleSide); return h && h.distance <= far ? h : null; }
  all(o, d) { this.ray.origin.copy(o); this.ray.direction.copy(d); return this.bvh.raycast(this.ray, THREE.DoubleSide).sort((a, b) => a.distance - b.distance); }
  clear(a, b) { const d = new THREE.Vector3().subVectors(b, a), L = d.length(); if (L < 1e-4) return true; d.divideScalar(L); return !this.first(a, d, L - .02); }
  /* the capsule pushed out of every triangle it overlaps; returns how far it moved */
  collide(pos, r, h) {
    const seg = _seg, box = _box; seg.start.set(pos.x, pos.y + r, pos.z); seg.end.set(pos.x, pos.y + h - r, pos.z); const s0 = seg.start.clone();
    for (let it = 0; it < 3; it++) {
      box.makeEmpty(); box.expandByPoint(seg.start); box.expandByPoint(seg.end); box.min.addScalar(-r); box.max.addScalar(r);
      this.bvh.shapecast({ intersectsBounds: b => b.intersectsBox(box), intersectsTriangle: tri => {
        const dist = tri.closestPointToSegment(seg, _tp, _cp);
        if (dist < r) { const dir = _cp.sub(_tp), L = dir.length(); if (L < 1e-6) return; dir.divideScalar(L); const dep = r - dist; seg.start.addScaledVector(dir, dep); seg.end.addScaledVector(dir, dep); } } });
    }
    return seg.start.clone().sub(s0);
  }
  buildNav() {
    const b = this.bounds, step = clamp(Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 70, .6, 1.2), top = b.max.y + 2, down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0);
    const cell = new Map(), nodes = [], dirs = []; for (let k = 0; k < 8; k++) dirs.push(new THREE.Vector3(Math.cos(k * Math.PI / 4), 0, Math.sin(k * Math.PI / 4)));
    for (let x = b.min.x + step / 2; x < b.max.x; x += step) for (let z = b.min.z + step / 2; z < b.max.z; z += step) {
      for (const h of this.all(new THREE.Vector3(x, top, z), down)) {
        const n = h.face ? h.face.normal : null; if (!n || Math.abs(n.y) < .72) continue;
        const p = h.point.clone(), hd = this.first(p.clone().addScaledVector(up, .05), up, 3); if (hd && hd.distance < C.stand + .1) continue;
        let blocked = false; for (const hh of [.5, 1.3]) { const o = p.clone(); o.y += hh; for (const d of dirs) if (this.first(o, d, C.radius * .95)) { blocked = true; break; } if (blocked) break; }
        if (blocked) continue;
        const node = { i: nodes.length, p, ix: Math.round((x - b.min.x) / step), iz: Math.round((z - b.min.z) / step), nb: [] };
        nodes.push(node); const key = node.ix + "," + node.iz; (cell.get(key) || cell.set(key, []).get(key)).push(node);
      }
    }
    const a = new THREE.Vector3(), c = new THREE.Vector3();
    for (const n of nodes) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue; const list = cell.get((n.ix + dx) + "," + (n.iz + dz)); if (!list) continue;
      for (const m of list) { if (m.i < n.i || Math.abs(m.p.y - n.p.y) > .55) continue;
        a.copy(n.p); a.y += .45; c.copy(m.p); c.y += .45; if (!this.clear(a, c)) continue; a.y += .8; c.y += .8; if (!this.clear(a, c)) continue;
        /* a link must fit a body (audit 2026-11-23): clear at both shoulders and over the head too, not along the centre
           line alone. The old bots glided along links and never noticed; walking them, they stuck on stall counters and
           corners. A gap a body cannot pass was never passable by a player either */
        { const dx = m.p.x - n.p.x, dz = m.p.z - n.p.z, L = Math.hypot(dx, dz) || 1, sx = -dz / L * C.radius * .8, sz = dx / L * C.radius * .8; let fits = true;
          for (const k of [1, -1]) { a.set(n.p.x + sx * k, n.p.y + .9, n.p.z + sz * k); c.set(m.p.x + sx * k, m.p.y + .9, m.p.z + sz * k); if (!this.clear(a, c)) { fits = false; break; } }
          if (fits) { a.set(n.p.x, n.p.y + 1.7, n.p.z); c.set(m.p.x, m.p.y + 1.7, m.p.z); fits = this.clear(a, c); }
          if (!fits) { this.narrow = (this.narrow || 0) + 1; continue; } }
        const w = n.p.distanceTo(m.p); n.nb.push([m.i, w]); m.nb.push([n.i, w]); }
    }
    const comp = new Int32Array(nodes.length).fill(-1); let best = -1, bestN = 0;
    for (const n of nodes) { if (comp[n.i] >= 0) continue; const q = [n.i]; comp[n.i] = n.i; let cnt = 0;
      while (q.length) { const k = q.pop(); cnt++; for (const [j] of nodes[k].nb) if (comp[j] < 0) { comp[j] = n.i; q.push(j); } }
      if (cnt > bestN) { bestN = cnt; best = n.i; } }
    nodes.forEach(n => n.c = comp[n.i]); this.raw = { nodes, main: best, cell };
    const keep = nodes.filter(n => comp[n.i] === best), remap = new Map(keep.map((n, k) => [n.i, k]));
    keep.forEach(n => { n.nb = n.nb.filter(([j]) => remap.has(j)).map(([j, w]) => [remap.get(j), w]); }); keep.forEach((n, k) => n.i = k);
    this.nodes = keep;
    if (!keep.length) return;
    const far = s => { const d = this.dijkstra(s); let k = s; d.forEach((v, i) => { if (isFinite(v) && v > d[k]) k = i; }); return k; };
    const A = far(0), dA = this.dijkstra(A); let B = A; dA.forEach((v, i) => { if (isFinite(v) && v > dA[B]) B = i; });
    const dB = this.dijkstra(B), r = Math.max(3, Math.min(6, dA[B] / 5));
    this.spawn = [keep.filter(n => dA[n.i] < r).map(n => n.i), keep.filter(n => dB[n.i] < r).map(n => n.i)]; this.span = dA[B];
  }
  dijkstra(s) {
    const N = this.nodes, d = new Float64Array(N.length).fill(Infinity), q = [[0, s]]; d[s] = 0;
    while (q.length) { let bi = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[bi][0]) bi = i; const [dist, k] = q.splice(bi, 1)[0]; if (dist > d[k]) continue;
      for (const [j, w] of N[k].nb) if (dist + w < d[j]) { d[j] = dist + w; q.push([d[j], j]); } }
    return d;
  }
  nearest(p) { let best = 0, bd = Infinity; for (const n of this.nodes) { const d = n.p.distanceToSquared(p); if (d < bd) { bd = d; best = n.i; } } return best; }
  astar(s, t) {
    const N = this.nodes, g = new Float64Array(N.length).fill(Infinity), from = new Int32Array(N.length).fill(-1), open = new Map(); g[s] = 0; open.set(s, N[s].p.distanceTo(N[t].p));
    while (open.size) { let k = -1, kf = Infinity; for (const [i, f] of open) if (f < kf) { kf = f; k = i; } open.delete(k);
      if (k === t) { const path = []; for (let c = t; c >= 0; c = from[c]) path.push(c); return path.reverse(); }
      for (const [j, w] of N[k].nb) { const ng = g[k] + w; if (ng < g[j]) { g[j] = ng; from[j] = k; open.set(j, ng + N[j].p.distanceTo(N[t].p)); } } }
    return [s];
  }
}
const _seg = new THREE.Line3(), _box = new THREE.Box3(), _tp = new THREE.Vector3(), _cp = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);

/* the two bomb sites (2026-11-14, moved here from server.js 2026-11-23 so tools/check.mjs times the same sites): on the
   defenders' half, as far apart as the half allows, each with open ground around it */
/* where each side may spawn (2026-11-24, operator: "dont spawn at edge of maps and inside locked too tight places"; on the
   factory he spawned in a 1.6 m alley at the map's edge with the bots, who filled its one way out). A side is every point
   clearly nearer its own end of the map (about a third of it); a spawn point of it is open overhead and
   - SPAWN.edge m or more from the map's edge: the ground ends there (cells with nothing under them, flooded in from
     outside the map, so a crack in the floor is not an edge)
   - in room: the narrowest line through it at chest height (16 rays, each way to the first wall) SPAWN.corridor m or more
   A side with fewer than SPAWN.min such points reaches toward the middle (points nearer its own end than .7, .85, then 1
   times their distance to the other's), and if still short keeps its SPAWN.min best (by the smaller of the two shares);
   the map checker warns. The two ends themselves (W.spawn, the far ends of the longest walk) are by their nature the most remote
   corners: they anchor the sides and are never spawned in. Worked out once per map (W.spawnInfo) */
export const SPAWN = { edge: 4, corridor: 3, min: 24 };
export function spawnPoints(W) {
  if (W.spawnInfo) return W.spawnInfo;
  const N = W.nodes, b = W.bounds, o = new THREE.Vector3(), CELL = .5;
  const gx = Math.ceil((b.max.x - b.min.x) / CELL) + 3, gz = Math.ceil((b.max.z - b.min.z) / CELL) + 3, x0 = b.min.x - CELL, z0 = b.min.z - CELL, H = b.max.y - b.min.y + 2;
  const ground = new Uint8Array(gx * gz), out = new Uint8Array(gx * gz), q = [], at = (i, k) => i * gz + k;
  for (let i = 0; i < gx; i++) for (let k = 0; k < gz; k++) { o.set(x0 + (i + .5) * CELL, b.max.y + 1, z0 + (k + .5) * CELL); ground[at(i, k)] = W.first(o, DOWN, H) ? 1 : 0; }
  for (let i = 0; i < gx; i++) for (let k = 0; k < gz; k++) if ((i === 0 || k === 0 || i === gx - 1 || k === gz - 1) && !ground[at(i, k)]) { out[at(i, k)] = 1; q.push([i, k]); }
  while (q.length) { const [i, k] = q.pop(); for (const [a, c] of [[i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1]]) if (a >= 0 && c >= 0 && a < gx && c < gz && !out[at(a, c)] && !ground[at(a, c)]) { out[at(a, c)] = 1; q.push([a, c]); } }
  const rim = [];
  for (let i = 0; i < gx; i++) for (let k = 0; k < gz; k++) if (out[at(i, k)] && [[i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1]].some(([a, c]) => a >= 0 && c >= 0 && a < gx && c < gz && !out[at(a, c)])) rim.push(x0 + (i + .5) * CELL, z0 + (k + .5) * CELL);
  if (!rim.length) {   // ground to the very bounds: the bounds are the edge
    for (let i = 0; i < gx; i++) rim.push(x0 + (i + .5) * CELL, z0, x0 + (i + .5) * CELL, z0 + gz * CELL);
    for (let k = 0; k < gz; k++) rim.push(x0, z0 + (k + .5) * CELL, x0 + gx * CELL, z0 + (k + .5) * CELL); }
  const D16 = [...Array(16)].map((_, k) => new THREE.Vector3(Math.cos(k * Math.PI / 8), 0, Math.sin(k * Math.PI / 8)));
  const edge = new Float32Array(N.length), room = new Float32Array(N.length), open = new Uint8Array(N.length);
  for (const n of N) {
    let d = Infinity; for (let r = 0; r < rim.length; r += 2) { const e = (rim[r] - n.p.x) ** 2 + (rim[r + 1] - n.p.z) ** 2; if (e < d) d = e; } edge[n.i] = Math.sqrt(d);
    o.copy(n.p); o.y += 1; const f = D16.map(v => { const h = W.first(o, v, 12); return h ? h.distance : 12; });
    let c = Infinity; for (let k = 0; k < 8; k++) c = Math.min(c, f[k] + f[k + 8]); room[n.i] = c;
    o.copy(n.p); o.y += 1.6; open[n.i] = W.first(o, UP, 2.5) ? 0 : 1;   // a ceiling within 2.5 m over the eyes: a house interior or a nook
  }
  const score = i => Math.min(1, edge[i] / SPAWN.edge, room[i] / SPAWN.corridor);
  const dA = W.dijkstra(W.spawn[0][0] ?? 0), dB = W.dijkstra(W.spawn[1][0] ?? 0), good = [0, 0];
  const side = [0, 1].map(t => { let mine = [], ok = [];
    for (const k of [.55, .7, .85, 1]) {   // a side short of good points reaches further toward the middle, still on its own half
      mine = N.filter(n => open[n.i] && (t ? dB[n.i] < dA[n.i] * k : dA[n.i] < dB[n.i] * k)).map(n => n.i); ok = mine.filter(i => score(i) >= 1);
      if (ok.length >= SPAWN.min) break; }
    good[t] = ok.length; if (ok.length >= SPAWN.min) return ok;
    return mine.sort((a, c) => score(c) - score(a) || room[c] - room[a]).slice(0, SPAWN.min); });
  return (W.spawnInfo = { side, good, edge, room, ok: N.map(n => !!open[n.i] && score(n.i) >= 1) });
}
export function bombSites(W) {
  const n = W.nodes; if (!n.length) return [];
  const dC = W.dijkstra(W.spawn[0][0] ?? 0), dT = W.dijkstra(W.spawn[1][0] ?? 0), span = W.span || 1;
  const open = x => n.filter(y => y.p.distanceTo(x.p) < 3).length >= 12;
  /* 2026-11-22 balance: bot matches showed the side follows how far the sites sit from the CT spawn (Ember won 59-64%
     where they were 18-26 m out, Atlas 60-65% where one was right at its spawn), so both now sit 25-45% of the map's
     walk from the CT spawn, and clearly nearer the CTs than the Ts */
  let cand = n.filter(x => isFinite(dC[x.i]) && isFinite(dT[x.i]) && dC[x.i] > span * .25 && dC[x.i] < span * .45 && dC[x.i] < dT[x.i] * .8 && open(x));
  if (cand.length < 2) cand = n.filter(x => isFinite(dC[x.i]) && isFinite(dT[x.i]) && dC[x.i] > span * .12 && dC[x.i] < dT[x.i] * .85 && open(x));
  if (cand.length < 2) cand = n.filter(x => isFinite(dC[x.i]) && dC[x.i] < dT[x.i]);
  if (cand.length < 2) cand = n;
  let a = cand[0], b = cand[0];
  for (let k = 0; k < 2; k++) { b = cand.reduce((m, x) => x.p.distanceTo(a.p) > m.p.distanceTo(a.p) ? x : m, cand[0]); a = cand.reduce((m, x) => x.p.distanceTo(b.p) > m.p.distanceTo(b.p) ? x : m, cand[0]); }
  return [{ name: "A", p: a.p.clone(), r: 3.5 }, { name: "B", p: b.p.clone(), r: 3.5 }];
}
/* ── a player: state, one command of movement, the weapon ─────────────────────────────────────────────────────── */
export function newPlayer() {
  return { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, duck: 0, onGround: false, jumpHeld: false,
           hp: 100, alive: true, mag: MAG, res: RESERVE, reloadAt: 0, nextShot: 0, spray: 0, lastShot: -9, punchX: 0, punchY: 0,
           acc: 0, tag: 0, stamina: 0, landed: false, pflip: "", sflip: "", silAt: 0, w: "ak", prim: "ak", last: "knife", zoom: 0, deployUntil: 0, zoomHeld: false,
           sec: "glock", pa: [0, 0], sa: [20, 120], c4: false, zeus: false, burstOn: false, burstLeft: 0, trig: false, cock: 0, nades: { he: 0, flash: 0, smoke: 0, molotov: 0, decoy: 0 },
           armor: 0, helmet: false };
}
export const wpn = s => WEAPONS[s.w] || WEAPONS.knife;
/* a fresh primary in hand (spawn, pickup): its own full ammunition unless given */
/* the gun in hand keeps its ammunition in s.mag/s.res; a holstered primary keeps it in s.pa, a holstered pistol in s.sa */
export function stow(s) { if (s.w && s.w === s.prim) s.pa = [s.mag, s.res]; else if (s.w && s.w === s.sec) s.sa = [s.mag, s.res]; }
export function held(s, id) { return id === s.w ? [s.mag, s.res] : id === s.prim ? s.pa.slice() : id === s.sec ? s.sa.slice() : [0, 0]; }
/* take another weapon out: the one in hand is holstered with its ammunition, a cocked grenade is put back */
export function draw(s, want, t) {
  stow(s); s.last = s.w; s.w = want; s.zoom = 0; s.reloadAt = 0; s.cock = 0; s.burstLeft = 0; s.silAt = 0; s.deployUntil = t + WEAPONS[want].deploy;   // a reload or a silencer half on is dropped
  if (want === s.prim) [s.mag, s.res] = s.pa; else if (want === s.sec) [s.mag, s.res] = s.sa; else if (want === "zeus") { s.mag = 1; s.res = 0; } else { s.mag = 0; s.res = 0; }
}
/* a fresh gun in hand (spawn, pickup), in its own slot: its full ammunition unless given */
export function equip(s, id, mag, res) {
  const W1 = WEAPONS[id]; stow(s);
  if (W1.slot === "s") { s.sec = id; s.sflip = ""; } else { s.prim = id; s.pflip = ""; }   // a fresh gun, its silencer as it comes
  s.last = s.w === id ? s.last : s.w; s.w = id; s.mag = mag ?? W1.mag; s.res = res ?? W1.res;
  s.zoom = 0; s.reloadAt = 0; s.spray = 0; s.acc = 0; s.cock = 0; s.silAt = 0;
}
/* the next grenade the player carries after the one in hand, in CS's order; null if none */
export function nextNade(s) {
  const i = NADES.indexOf(s.w);
  for (let k = 1; k <= NADES.length; k++) { const n = NADES[(i + k + NADES.length) % NADES.length]; if (n !== s.w && s.nades[n] > 0) return n; }
  return null;
}
export const TAG_REC = .6;
export const STAMINA = { jump: .08, land: .05, max: 80, rec: 60 };
export const height = s => C.stand + (C.crouch - C.stand) * s.duck;
export const eye = s => C.eyeStand + (C.eyeCrouch - C.eyeStand) * s.duck;
export function copyPlayer(dst, src) {
  dst.pos.copy(src.pos); dst.vel.copy(src.vel);
  for (const k of ["yaw", "pitch", "duck", "onGround", "jumpHeld", "hp", "alive", "mag", "res", "reloadAt", "nextShot", "spray", "lastShot", "punchX", "punchY", "acc", "tag", "w", "prim", "last", "zoom", "deployUntil", "zoomHeld", "sec", "trig", "cock", "armor", "helmet", "stamina", "landed", "c4", "zeus", "burstOn", "burstLeft", "pflip", "sflip", "silAt"]) dst[k] = src[k];
  dst.pa = src.pa.slice(); dst.sa = src.sa.slice(); dst.nades = { ...src.nades }; for (const n of NADES) dst.nades[n] = dst.nades[n] || 0;   // copies, never shared: prediction mutates them
  return dst;
}
/* a command: { f, s (-1..1), jump, duck, walk, fire, reload, yaw, pitch, seq, vt (the view time it was aimed in) } */
export function move(w, s, cmd, dt = DT) {
  s.yaw = cmd.yaw; s.pitch = cmd.pitch;
  if (!s.alive) return;
  const d0 = s.duck;
  if (cmd.duck && s.duck < 1) s.duck = Math.min(1, s.duck + dt / .12);
  else if (!cmd.duck && s.duck > 0) { const o = s.pos.clone(); o.y += height(s); if (!w.first(o, UP, C.stand - height(s) + .02)) s.duck = Math.max(0, s.duck - dt / .12); }
  // crouch-jump (2026-11-14): crouching in the air pulls the feet up and keeps the eyes where they were, as in CS, so a
  // crouch at the top of a jump clears a higher ledge; standing up in the air lets the feet down again
  if (!s.onGround && s.duck !== d0) s.pos.y += (C.stand - C.crouch) * (s.duck - d0);
  const fw = new THREE.Vector3(-Math.sin(s.yaw), 0, -Math.cos(s.yaw)), rt = new THREE.Vector3(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
  const wd = fw.multiplyScalar(cmd.f).add(rt.multiplyScalar(cmd.s)), has = wd.lengthSq() > 0; if (has) wd.normalize();
  const W0 = wpn(s), spd = (s.zoom && W0.zoomSpeed ? W0.zoomSpeed : W0.speed) * U;
  let ws = has ? spd : 0; if (s.duck > .5) ws *= C.duck; else if (cmd.walk) ws *= C.walk;
  if (s.onGround && s.stamina > 0) ws *= 1 - s.stamina / 100;    // landing slowdown, still wearing off
  // tagging (2026-11-14): a hit slows you, as in CS; it wears off at TAG_REC a second
  if (s.tag > 0) { ws *= 1 - s.tag; s.tag = Math.max(0, s.tag - TAG_REC * dt); }
  const jumpNow = cmd.jump && !s.jumpHeld; s.jumpHeld = !!cmd.jump;
  if (s.onGround) {
    if (jumpNow) { s.vel.y = C.jump; s.onGround = false; s.landed = false; s.stamina = Math.min(STAMINA.max, (s.stamina || 0) + STAMINA.jump * C.jump / U); }
    else {
      if (s.landed) { const k = 1 - s.stamina / 100; s.vel.x *= k; s.vel.z *= k; s.landed = false; }   // the first step on the ground after a landing pays for it
      const sp = Math.hypot(s.vel.x, s.vel.z);
      if (sp < .01) { s.vel.x = s.vel.z = 0; } else { const k = Math.max(sp - Math.max(sp, C.stopspeed) * C.friction * dt, 0) / sp; s.vel.x *= k; s.vel.z *= k; }
      const cur = s.vel.x * wd.x + s.vel.z * wd.z, add = ws - cur; if (add > 0) { const acc = Math.min(C.accel * dt * ws, add); s.vel.x += acc * wd.x; s.vel.z += acc * wd.z; }
    }
  }
  if (!s.onGround) { const cur = s.vel.x * wd.x + s.vel.z * wd.z, add = Math.min(ws, C.aircap) - cur; if (add > 0) { const acc = Math.min(C.airaccel * ws * dt, add); s.vel.x += acc * wd.x; s.vel.z += acc * wd.z; } }
  s.vel.y -= C.gravity * dt;
  const was = s.onGround, prev = s.pos.clone(), vy0 = s.vel.y;
  if (was && groundMove(w, s, dt)) { if (s.stamina > 0) s.stamina = Math.max(0, s.stamina - STAMINA.rec * dt); return; }
  s.pos.addScaledVector(s.vel, dt);
  if (overVoid(w, s.pos)) { s.pos.x = prev.x; s.pos.z = prev.z; s.vel.x = s.vel.z = 0; }
  const delta = w.collide(s.pos, C.radius, height(s));
  s.onGround = delta.y > Math.abs(dt * s.vel.y * .25) && delta.y > 0;
  const off = Math.max(0, delta.length() - 1e-5); if (off > 0) { const n = delta.clone().normalize(); s.pos.addScaledVector(n, off); const vn = s.vel.dot(n); if (vn < 0) s.vel.addScaledVector(n, -vn); }
  if (s.onGround && s.vel.y < 0) s.vel.y = 0;
  // CS's stamina (2026-11-14): a jump costs 0.08 x its speed, a landing 0.05 x the fall speed (units a second), at most
  // 80; the first step on the ground after a landing loses that share of the run, and it caps the run while it wears off
  // at 60 a second. A jump on the very tick of landing never touches the ground, so it skips the loss: CS's bunny hop
  if (s.onGround && !was) { s.stamina = Math.min(STAMINA.max, (s.stamina || 0) + STAMINA.land * Math.max(0, -vy0) / U); s.landed = true;
    /* landing inaccuracy (2026-11-29): the gun's land degrees for a fall as fast as a jump's take-off, more for a drop,
       into the same decaying spread a shot adds to (it fades with the gun's tau) */
    const W0 = WEAPONS[s.w]; if (W0 && W0.land) s.acc = (s.acc || 0) + W0.land * clamp(-vy0 / C.jump, 0, 1.5); }   // paid on the first ground step (a jump on that very tick skips it, as in CS)
  else if (s.onGround && s.stamina > 0) s.stamina = Math.max(0, s.stamina - STAMINA.rec * dt);
  if (was && !s.onGround && s.vel.y <= 0) { const o = s.pos.clone(); o.y += .3; const g = w.first(o, DOWN, .62); if (g && Math.abs(g.face.normal.y) > .7) { s.pos.y = g.point.y; s.vel.y = 0; s.onGround = true; } }
}
/* CS's walk on the ground (audit 2026-11-23). The capsule alone climbed nothing over ~25 cm, lost half its speed on a
   30 degree ramp and was in the air for a tick on every bump of a generated floor (and so shot with the jump's spread).
   Source moves a flat-bottomed box: up a step's height (18 units), across, then down onto the highest walkable floor
   under it. Here the same: the capsule is raised by STEP (less under a low roof) for the move across, so walls stop it
   and anything lower passes beneath; then it stands on the highest floor no steeper than 45 degrees found under a disc
   as wide as itself, at most a step below where it started. So steps up to 18 units and slopes cost no speed, it walks
   down stairs without leaving the ground, and it can stand over an edge as a CS player does. Off an edge deeper than a
   step, squeezed by a roof or a steep face, it is left to the plain move above (which falls, slides or stops) */
export const STEP = 18 * U;
const SUP = [[0, 0], ...[...Array(8)].map((_, k) => [Math.cos(k * Math.PI / 4) * C.radius * .95, Math.sin(k * Math.PI / 4) * C.radius * .95])];
const _gq = new THREE.Vector3(), _go = new THREE.Vector3(), _vo = new THREE.Vector3();
/* off the world: no floor within 6.5 m under any point of the body's disc. A jump or a fall over that stops where it was,
   as at a wall, so nobody leaves the map. Until 2026-11-24 the air move looked under the centre alone, and a generated
   floor's cracks swallowed that one ray, and a running jump over one stopped dead in mid-air (operator: "jump doesn't move
   forward"). The centre answers first, so a jump over solid floor costs one ray */
export function overVoid(w, p) {
  for (const [dx, dz] of SUP) { _vo.set(p.x + dx, p.y + .5, p.z + dz); if (w.first(_vo, DOWN, 6.5)) return false; }
  return true;
}
/* the highest walkable floor under a disc at q, from just above q down `down`; null if none */
export function support(w, q, down) {
  let best = null;
  for (const [dx, dz] of SUP) { _go.set(q.x + dx, q.y + .03, q.z + dz); const g = w.first(_go, DOWN, down + .03);
    if (g && Math.abs(g.face.normal.y) > .7 && (best === null || g.point.y > best)) best = g.point.y; }
  return best;
}
function groundMove(w, s, dt) {
  const h = height(s), p = s.pos;
  _go.set(p.x, p.y + h, p.z); const roof = w.first(_go, UP, STEP + .05), lift = Math.min(STEP, roof ? roof.distance - .03 : STEP);
  if (lift < .05) return false;
  const q = _gq.set(p.x + s.vel.x * dt, p.y + lift, p.z + s.vel.z * dt);
  const d1 = w.collide(q, C.radius, h); if (Math.abs(d1.y) > .02) return false;          // a roof or a steep face up there
  q.x += d1.x; q.z += d1.z;
  /* the edge guard: no floor within 6.5 m under the new centre, nor half and a whole radius further on, is a drop out of
     the world, which nobody walks into; they stay where they stand, as at a wall. A crack under the centre alone (a
     generated mesh has them) no longer stops anyone */
  { const vx = q.x - p.x, vz = q.z - p.z, L = Math.hypot(vx, vz) || 1; let deep = true;
    for (const k of [0, .5, 1]) { _go.set(q.x + vx / L * C.radius * k, p.y + .5, q.z + vz / L * C.radius * k); if (w.first(_go, DOWN, 7)) { deep = false; break; } }
    if (deep) { s.vel.x = s.vel.z = 0; s.vel.y = 0; s.onGround = true; return true; } }
  const f = support(w, q, lift + STEP); if (f === null) return false;                    // more than a step down: it falls
  q.y = f;
  // out of what it still touches there: a wall a little, or up onto an edge the disc's points missed (a ridge between them)
  const d2 = w.collide(q, C.radius, h); if (d2.y < -.02 || d2.y > .12 || Math.hypot(d2.x, d2.z) > .05) return false;
  q.add(d2);
  // a wall takes its share of the speed; a push from below (an edge stepped onto, steeper than 45 degrees from the side) none
  for (const d of [d1, d2]) { const L = Math.hypot(d.x, d.z); if (L > 1e-5 && Math.abs(d.y) < L) { const nx = d.x / L, nz = d.z / L, vn = s.vel.x * nx + s.vel.z * nz; if (vn < 0) { s.vel.x -= vn * nx; s.vel.z -= vn * nz; } } }
  p.copy(q); s.vel.y = 0; s.onGround = true; return true;
}
/* players block each other (2026-11-22), as in CS: after its move, a player standing in another's capsule is pushed out
   sideways and loses the speed it had into them. The server runs it for everyone after each move, the client for itself
   against where it draws the others, so the two agree but for the others' interpolation delay. others: [{ pos, duck }] */
export function block(s, others) {
  if (!s.alive) return;
  const hs = height(s), R2 = C.radius * 2;
  for (const o of others) {
    if (s.pos.y >= o.pos.y + C.stand + (C.crouch - C.stand) * (o.duck || 0) - .05 || o.pos.y >= s.pos.y + hs - .05) continue;   // one above the other
    let dx = s.pos.x - o.pos.x, dz = s.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d >= R2) continue;
    if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
    const nx = dx / d, nz = dz / d, push = R2 - d; s.pos.x += nx * push; s.pos.z += nz * push;
    const vn = s.vel.x * nx + s.vel.z * nz; if (vn < 0) { s.vel.x -= vn * nx; s.vel.z -= vn * nz; }
  }
}
export function inaccuracy(s) {
  const W0 = wpn(s); if (W0.melee || W0.nade || W0.c4) return 0;
  const sp = Math.hypot(s.vel.x, s.vel.z), wmax = W0.speed * U;
  let a = s.zoom && W0.scoped != null ? W0.scoped : W0.base[s.duck > .5 ? 1 : 0] * (silOn(s) ? W0.silencer.spread : 1);   // a silencer steadies the gun at rest
  a += clamp((sp - .34 * wmax) / (.66 * wmax), 0, 1) * W0.move; if (!s.onGround) a += W0.air;
  a += (s.acc || 0) * (s.zoom && W0.scoped != null ? .5 : 1);    // the spray's own spread, halved when scoped
  return a * DEG;
}
export const viewDir = (yaw, pitch) => new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
/* one command of the weapon at time t: switching, zoom, reload, firing, grenades. Returns a shot { dir, dirs?, melee }
   or a throw { nade, str, dir }, or null; the client predicts with this and the server decides with it, so ammo, zoom,
   grenades and the spread agree on both ends */
export function weapon(s, cmd, t, seed) {
  // switching: 1 primary, 2 pistol, 3 knife, 4 the next grenade, Q the last one; a fresh draw cannot fire until it is up
  const want = cmd.slot === "p" ? s.prim : cmd.slot === "s" ? s.sec : cmd.slot === "k" ? (s.w === "knife" && s.zeus ? "zeus" : "knife") : cmd.slot === "g" ? nextNade(s) : cmd.slot === "c" ? (s.c4 ? "c4" : null) : cmd.slot === "q" ? s.last : null;
  if (want && want !== s.w && WEAPONS[want] && (want === "knife" || want === s.prim || want === s.sec || (WEAPONS[want].nade && s.nades[want] > 0) || (want === "c4" && s.c4) || (want === "zeus" && s.zeus))) draw(s, want, t);
  const W0 = wpn(s), pull = !!cmd.fire && !s.trig; s.trig = !!cmd.fire;
  if (s.acc > 0) s.acc = s.acc < 1e-3 ? 0 : s.acc * Math.exp(-DT / (W0.tau || .15));
  /* reloading (phases 2026-11-29): a shotgun one shell at a time; a magazine counts when it seats (phases.in of the
     reload, with its click) and the gun is ready when the bolt or slide has run home (reloadAt). Switching before the
     magazine seats keeps the old one; switching after keeps the new one and skips the rest (CS's reload cancel) */
  if (s.reloadAt && W0.shell) { if (t >= s.reloadAt) { if (s.res > 0 && s.mag < W0.mag) { s.mag++; s.res--; } s.reloadAt = s.mag < W0.mag && s.res > 0 ? t + W0.shell : 0; } }
  else if (s.reloadAt) {
    if (t >= s.reloadAt - (W0.reload || 0) * (1 - (W0.phases ? W0.phases.in : 1)) - 1e-9) { const n = Math.min(W0.mag - s.mag, s.res); if (n > 0) { s.mag += n; s.res -= n; } }
    if (t >= s.reloadAt) s.reloadAt = 0;
  }
  if (s.silAt && t >= s.silAt) {   // the silencer is on (or off): the turn finishes
    if (s.w === s.prim) s.pflip = s.pflip === s.w ? "" : s.w; else if (s.w === s.sec) s.sflip = s.sflip === s.w ? "" : s.w;
    s.silAt = 0;
  }
  /* recovery starts one tick after the gun could have fired again (audit 2026-11-23): shots land on whole ticks, so an
     AK's 0.1 s comes round on the 7th tick (0.109 s), and "longer than the cycle" was true on the very tick of every
     next shot. A held spray lost its climb before each bullet: it never left the pattern's first entry until today, and
     after the curve below it stalled at the 7th */
  if (t - s.lastShot > (W0.rate || .1) + DT + 1e-6) { s.spray *= Math.exp(-DT * 4.06 / ((s.spray <= (W0.tapShots ?? 3) ? W0.recTap : W0.rec) || .42));   /* a tap settles on recoverTap, a spray on recoverSpray (2026-11-29) */ if (s.spray < .5) s.spray = 0;   /* curve, not a line (2026-11-23): a full spray still resets in rec, but a 3-shot burst needs ~.45 rec (AK ~.2 s), so fast taps climb */ const k = Math.exp(-DT * (W0.pr || 9)); s.punchX *= k; s.punchY *= k; }
  if (!s.alive) return null;
  if (W0.c4) { s.zoomHeld = !!cmd.zoom; return null; }   // the bomb: holding fire on a site plants it, which the server decides
  // a grenade: left click cocks a full throw, right click a lob, both together a medium one; it flies on release
  if (W0.nade) {
    const zp0 = !!cmd.zoom; s.zoomHeld = zp0;
    if (t < s.deployUntil || s.nades[s.w] <= 0) return null;
    if (!s.cock) { if (cmd.fire) s.cock = 1; else if (cmd.zoom) s.cock = 2; return null; }
    if (s.cock === 1 ? cmd.fire : cmd.zoom) return null;
    const str = s.cock === 1 ? (cmd.zoom ? .5 : 1) : (cmd.fire ? .5 : 0), kind = s.w;
    s.nades[kind]--; s.cock = 0; s.lastShot = t;
    const back = [s.last, s.prim, s.sec, "knife"].find(x => x && x !== kind && (x === "knife" || x === s.prim || x === s.sec)) || "knife";
    draw(s, back, t);
    return { nade: kind, str, dir: viewDir(s.yaw, s.pitch) };
  }
  // zoom: each right click steps to the next level, round to none
  const zp = !!cmd.zoom && !s.zoomHeld; s.zoomHeld = !!cmd.zoom;
  if (zp && W0.zoom && !s.reloadAt) s.zoom = (s.zoom + 1) % W0.zoom.length;
  if (zp && W0.burst) { s.burstOn = !s.burstOn; s.burstLeft = 0; }   // the Glock and FAMAS: right click for three-round bursts
  if (zp && W0.silencer && !s.reloadAt && !s.silAt && t >= s.deployUntil) s.silAt = t + (silOn(s) ? W0.silencer.detach : W0.silencer.attach);   // right click: screw the silencer on or off
  if (W0.melee) {
    if (!cmd.fire || t < s.nextShot - 1e-6 || t < s.deployUntil) return null;
    s.nextShot = t + W0.rate; s.lastShot = t;
    return { melee: true, dir: viewDir(s.yaw, s.pitch) };
  }
  if (cmd.reload && !s.reloadAt && !s.silAt && s.mag < W0.mag && s.res > 0) { s.reloadAt = t + (W0.shell || W0.reload); s.zoom = 0; }
  if (cmd.fire && W0.shell && s.reloadAt && s.mag > 0) s.reloadAt = 0;      // a shotgun fires between shells
  let trigger = !!cmd.fire && (W0.auto !== false || pull);
  if (W0.burst && s.burstOn) { if (pull && !s.burstLeft && t >= s.nextShot - 1e-6 && t >= s.deployUntil) s.burstLeft = Math.min(3, s.mag); trigger = s.burstLeft > 0; }
  if (!trigger || s.reloadAt || s.silAt || t < s.nextShot - 1e-6 || t < s.deployUntil) return null;
  if (s.mag <= 0) { s.burstLeft = 0; if (s.res > 0) { s.reloadAt = t + (W0.shell || W0.reload); s.zoom = 0; } return null; }
  /* the next shot is due a cycle after this one was due, not after the tick it landed on (audit 2026-11-23), as CS
     carries the remainder: rounding every gap up to a whole tick fired the AK at 549 a minute instead of 600 */
  s.mag--; s.nextShot = (t - s.nextShot < DT - 1e-6 ? s.nextShot : t) + W0.rate; s.lastShot = t;
  if (s.burstLeft > 0) { s.burstLeft--; s.nextShot = t + (s.burstLeft > 0 ? W0.burstGap || .055 : W0.burstDelay || .4); }
  const sil = silOn(s), kk = sil ? W0.silencer.kick : 1, cone = inaccuracy(s) * (W0.burst && s.burstOn ? W0.burstSpread || 1.6 : 1);
  if (W0.fire) s.acc = Math.min(W0.accMax || 3, (s.acc || 0) + W0.fire);
  if (W0.spray) { const sp = W0.spray[Math.min(Math.floor(s.spray), W0.spray.length - 1)]; s.spray = Math.min(s.spray + 1, W0.spray.length - 1); s.punchX = sp[0] * DEG * kk; s.punchY = sp[1] * DEG * kk; }
  else { s.punchX = 0; s.punchY = (W0.kick || 0) * DEG * kk; }
  const R = rng(seed), r = Math.sqrt(R()) * cone, th = R() * Math.PI * 2, aimX = W0.spray ? s.punchX : 0, aimY = W0.spray ? s.punchY : 0;
  const yaw = s.yaw - (aimX + r * Math.cos(th)), pitch = s.pitch + (aimY + r * Math.sin(th));
  const out = { dir: viewDir(yaw, pitch), z: s.zoom, w: s.w, sil };   // z: the zoom it was fired at (an AWP unzooms right after); w: the gun; sil: silenced
  if (W0.unzoom) s.zoom = 0;
  if (s.w === "zeus") { s.zeus = false; draw(s, s.prim || s.sec || "knife", t); }   // one charge: the Zeus is gone once fired
  if (W0.pellets) {   // each pellet its own way inside the cone, around where the shot went
    out.dirs = [];
    for (let k = 0; k < W0.pellets; k++) { const pr = Math.sqrt(R()) * W0.pcone * DEG, pt = R() * Math.PI * 2; out.dirs.push(viewDir(yaw - pr * Math.cos(pt), pitch + pr * Math.sin(pt))); }
  }
  return out;
}
/* ── grenades: CS's throw and bounce. The server flies them; the numbers live here with the weapons ─────────────── */
export const NADE = { grav: 320 * U, bounce: .45, fuse: { he: 1.5, flash: 1.5, molotov: 2 }, smokeTime: 18, smokeR: 3.6, fireTime: 7, fireR: 2.6, fireDps: 40, decoyTime: 15 };
/* where a throw starts and how fast: CS adds up to 10 degrees upward (most when level), speed 750 u/s x (0.3 + 0.7 x
   strength: 1 full, 0.5 medium, 0 lob), plus 1.25 x the thrower's own velocity */
export function throwFrom(w, s, str) {
  const pd = s.pitch / DEG, up = (pd + 10 * (90 - Math.abs(pd)) / 90) * DEG, d = viewDir(s.yaw, up);
  const v = d.clone().multiplyScalar(750 * U * (.3 + .7 * str)).addScaledVector(s.vel, 1.25);
  const o = eyePos(s), fwd = w.first(o, d, .35), p = fwd ? o : o.clone().addScaledVector(d, .3);
  return { p, v };
}
/* one tick of a flying grenade g { p, v, rest }: gravity, then the move swept against the map; a hit reflects it at
   CS's 0.45 restitution. Returns the hit ({ point, normal }) or null; a slow grenade on a floor comes to rest */
export function nadeStep(w, g, dt = DT) {
  if (g.rest) return null;
  g.v.y -= NADE.grav * dt;
  const d = g.v.clone().multiplyScalar(dt), L = d.length(); if (L < 1e-6) return null;
  const dir = d.clone().divideScalar(L), h = w.first(g.p, dir, L + .03);
  if (!h) { g.p.add(d); return null; }
  const n = h.face.normal.clone(); if (n.dot(dir) > 0) n.negate();
  g.p.copy(h.point).addScaledVector(n, .03);
  g.v.addScaledVector(n, -2 * g.v.dot(n)).multiplyScalar(NADE.bounce);
  if (n.y > .7 && g.v.length() < .5) { g.v.set(0, 0, 0); g.rest = true; }
  return { point: h.point.clone(), normal: n };
}
/* a wallbang (2026-11-14): the entry is wh (distance wd along dir); the exit is found by casting back from pen past the
   entry. A wall thinner than pen lets the bullet on, weaker the thicker it was ({ lo, hi, pm }: a target counts between lo
   and hi, its damage times pm); one wall at most, the next surface stops it. null: too thick, or nothing to pass */
export function penetrate(w, o, dir, wd, pen, far) {
  if (!pen) return null;
  // back-cast short of the entry: a wall thicker than pen leaves the back point inside it, and the only face found is
  // the entry itself, at pen - so that is excluded and means "too thick". A zero-thickness surface counts the same
  const x = w.first(o.clone().addScaledVector(dir, wd + pen), dir.clone().negate(), pen - 1e-3);
  if (!x) return null; const th = pen - x.distance;
  const exitD = wd + th, nx = w.first(o.clone().addScaledVector(dir, exitD + .01), dir, far - exitD);
  return { lo: exitD, hi: nx ? exitD + .01 + nx.distance : far, pm: clamp(1 - th / pen, 0, 1) * .5 + .25, th };
}
export function eyePos(s) { return new THREE.Vector3(s.pos.x, s.pos.y + eye(s), s.pos.z); }

/* ── hit boxes, from a position and a crouch amount (so rewound states can be tested too) ─────────────────────── */
function raySphere(o, d, c, r) { const oc = o.clone().sub(c), b = oc.dot(d), q = oc.lengthSq() - r * r, h = b * b - q; if (h < 0) return null; const t = -b - Math.sqrt(h); return t > 0 ? t : null; }
function rayCapsule(o, d, a, b, r) {
  const ab = b.clone().sub(a), ao = o.clone().sub(a), abab = ab.dot(ab), abd = ab.dot(d), abao = ab.dot(ao), den = abab - abd * abd;
  let t = den > 1e-8 ? (abd * abao - abab * d.dot(ao)) / den : 0; if (t < 0) t = 0;
  for (let k = 0; k < 2; k++) { const p = o.clone().addScaledVector(d, t), u = clamp(ab.dot(p.clone().sub(a)) / abab, 0, 1), c = a.clone().addScaledVector(ab, u), h = raySphere(o, d, c, r); if (h != null) return h; t += r; }
  return null;
}
/* hit boxes that follow the body (2026-11-22), as CS poses its hit boxes from the same animation the players see: the
   Hunyuan 3D fighters share one skeleton (models.js fits them all to 1.78 m), so its joints are rebuilt here from what
   both ends know, the aim pitch, the crouch, the facing, the walk's direction and its phase, with models.js's own pose
   rules: the chest leans 0.55 of the pitch about the spine, the head a further 0.45 about the neck, the hips drop 0.45 m
   in a crouch, each thigh swings 0.6 rad in the stride and the knees bend. Measured against the drawn bones (all ten
   fighters agree within 2 cm). pose: { pitch, ph (walk phase), sp (speed m/s), mv (walk direction from the facing),
   air (0..1, off the ground: the knees tuck up, 2026-11-22) } */
export const GAIT = 3.2;   // walk phase per metre walked (models.js steps one leg each half turn)
export const AIR = { thigh: .55, shin: 1.1 };   // the jump tuck, models.js poses the same
const BODY = { spine: 1.067, neck: 1.438, head: .222, hips: .89, thigh: .39, shin: .41, legX: .152 };
export function hitShapes(pos, duck, yaw, pose = {}) {
  const pitch = pose.pitch || 0, sp = pose.sp || 0, k = Math.min(1, sp / 4.5);
  let mv = pose.mv || 0, dir = 1; if (Math.abs(mv) > Math.PI / 2) { mv -= Math.sign(mv) * Math.PI; dir = -1; }
  const ph = (pose.ph || 0) * dir, legYaw = sp > .3 ? clamp(mv, -1.05, 1.05) * Math.min(1, sp / 1.5) : 0;
  const drop = duck * .45 + Math.abs(Math.sin(ph)) * .025 * k, lean = pitch * .55, cy = Math.cos(yaw ?? 0), sy = Math.sin(yaw ?? 0);
  const W = (x, y, z) => new THREE.Vector3(pos.x + x * cy + z * sy, pos.y + y, pos.z - x * sy + z * cy);   // the body's frame (forward -Z) to the world
  const lc = Math.cos(lean), ls = Math.sin(lean), pv = BODY.spine - drop;
  const upL = (x, y, z) => { const r = y - pv; return r <= 0 ? [x, y, z] : [x, pv + r * lc - z * ls, r * ls + z * lc]; };   // leant with the chest
  const up = (x, y, z) => W(...upL(x, y, z));
  const out = [];
  // the head: the neck leans with the chest, the head turns the rest of the pitch about the neck
  const [, ny, nz] = upL(0, BODY.neck - drop, 0), ha = lean + pitch * .45;
  out.push({ part: "head", a: W(0, ny + BODY.head * Math.cos(ha), nz + BODY.head * Math.sin(ha)), r: .13 });
  // the torso in two: the chest, and the stomach below it, which CS hurts a quarter more (2026-11-14)
  out.push({ part: "body", a: up(0, 1.14 - drop, 0), b: up(0, 1.42 - drop, 0), r: .24 });
  out.push({ part: "stomach", a: up(0, .95 - drop, 0), b: up(0, 1.14 - drop, 0), r: .23 });
  // the arms (2026-11-14): CS's arm hit zone, from each shoulder to the hands on the gun, which rides the chest
  if (yaw != null) { out.push({ part: "arm", a: up(.17, 1.40 - drop, 0), b: up(.1, 1.25 - drop, -.2), r: .065 }); out.push({ part: "arm", a: up(-.17, 1.40 - drop, 0), b: up(.07, 1.26 - drop, -.56), r: .065 }); }
  // the legs: each a thigh and a shin, swung by the stride, bent by the crouch, turned with the hips toward the walk
  const hy = BODY.hips - drop, cl = Math.cos(legYaw), sl = Math.sin(legYaw), sw = Math.sin(ph) * .6 * k;
  const L = (x, y, z) => W(x * cl + z * sl, y, -x * sl + z * cl);
  for (const [x, sgn, off] of [[BODY.legX, 1, 0], [-BODY.legX, -1, Math.PI]]) {
    const air = pose.air || 0, a1 = sgn * sw * (1 - air * .7) + duck * 1.15 + air * AIR.thigh, a2 = a1 - (Math.max(0, Math.sin(ph + 1.2 + off)) * .9 * k * (1 - air * .7) + duck * 2.2 + air * AIR.shin);
    const ky = hy - BODY.thigh * Math.cos(a1), kz = -BODY.thigh * Math.sin(a1), fy = Math.max(.05, ky - BODY.shin * Math.cos(a2)), fz = kz - BODY.shin * Math.sin(a2);
    out.push({ part: "leg", a: L(x, hy, 0), b: L(x, ky, kz), r: .1 }); out.push({ part: "leg", a: L(x, ky, kz), b: L(x, fy, fz), r: .08 });
  }
  return out;
}
export function hitBox(pos, duck, o, d, yaw = null, pose = {}) {
  let best = null;
  for (const h of hitShapes(pos, duck, yaw, pose)) { const t = h.b ? rayCapsule(o, d, h.a, h.b, h.r) : raySphere(o, d, h.a, h.r); if (t != null && (!best || t < best.t)) best = { t, part: h.part }; }
  return best;
}

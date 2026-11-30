/* the shooting range (2026-11-29): a room of your own (server MODES.range) on the range map (sim.js rangeParts), seven
   targets that never shoot, every gun free from the buy menu (B), endless ammunition. This page side:
   - the numbers card: shots, hits, accuracy, first-shot accuracy (a shot fired from rest), headshots, damage by zone,
     kills and the last time to kill (first hit to the kill)
   - the panel (P, frees the mouse): the targets' armour and movement, endless ammunition, the gun's spray pattern on the
     spray wall, the table of models, synthesized gunshots, clear the holes, reset the numbers, and a sound test (the gun
     in hand fired beside you, 30 m and 80 m off, and behind a wall)
   - the spray wall keeps every hole of the magazine (cleared on reload), with the gun's own pattern drawn round the
     white aim dot, sized for where you stand; the grenade in hand shows its arc and where it lands
   - the grenade yard at the far end (2026-11-30): a lineup for each grenade (the server's YARD, drawn by comp.js as the
     Competitive smokes are); a throw from a lineup's ring is checked when the grenade goes off: how far from the mark,
     and if it missed, why. The panel moves you to the yard and back
   - the table behind the line: every gun, grenade and the bomb on turntables, the armour and first aid by it, the
     light cut (as in other players' hands); the targets hold the primary you hold */
import * as THREE from "three";
import { scene, camera, $, nowS, TOUCH } from "./core.js";
import { WEAPONS, WIDS, silOn, throwFrom, nadeStep, DT, viewDir } from "../sim.js";
import { gunModel, propModel } from "../models.js";
import { decals, DECALCAP } from "./fx.js";
import { gunSound, at } from "./audio.js";
import { relock, LU, LUC, luName, throwName } from "./comp.js";
import { me, W, ws, SET, GM, myId, releaseMouse, saveSet, mouseDown, rmb } from "../game.js";

export const RNG = { free: false, pattern: true, stand: true, open: false, armor: true, strafe: true, inf: true, drill: false, lineups: true, arc: true };
export const isRange = () => !!GM && GM.m === "range";
const RS = { shots: 0, hits: 0, head: 0, first: 0, firstHit: 0, kills: 0, ttk: null, z: { h: 0, b: 0, s: 0, a: 0, l: 0 }, pend: [], hitAt: new Map(), lastHit: new Map(), popT: new Map(), react: [], lu: { n: 0, hit: 0 } };
let started = false, standAt = 0, standAgain = 0, stand = null, patt = null, pattKey = "", arc = null, ring = null, cardAt = 0;
const WALL = { x: 10.5, y: 1.5, z: -9.79 };   // the spray wall's aim dot (the wall's face is at z -9.8)

export function rangeStart() {
  if (started) return; started = true; DECALCAP.n = 400; document.body.classList.add("range");
  $("rng").hidden = false; drawCard(); drawPanel();
  const dot = new THREE.Mesh(new THREE.RingGeometry(.07, .11, 24), new THREE.MeshBasicMaterial({ color: 0xffffff })); dot.position.set(WALL.x, WALL.y, WALL.z); scene.add(dot);
  standAt = nowS() + 2.5; standAgain = nowS() + 12.5;   // the table once the generated models are in (they load beside the map), and again later
}
/* ── the numbers ── */
export function rangeShot(first) { RS.shots++; if (first) RS.first++; RS.pend.push({ t: performance.now(), first, hit: false }); }
export function rangeHit(e) {
  if (e.by !== myId || e.id === myId) return; const now = performance.now();
  RS.z[e.pt] = (RS.z[e.pt] || 0) + (e.d || 0); if (e.h) RS.head++;
  /* the hit belongs to the oldest shot still in flight; its time is when it was fired (hits arrive in batches with each
     snapshot, so the time to kill runs from the first hitting shot to the killing one) */
  const p = RS.pend.find(x => !x.hit && now - x.t < 1000) || RS.pend.find(x => now - x.t < 1000); if (p && !p.hit) { p.hit = true; RS.hits++; if (p.first) RS.firstHit++; }
  const at0 = p ? p.t : now; if (!RS.hitAt.has(e.id)) RS.hitAt.set(e.id, at0); RS.lastHit.set(e.id, at0); reacted(e.id);
}
/* the reaction drill: a target pops up (its "pop"), your first hit on it is the reaction */
export function rangePop(e) { RS.popT.set(e.id, performance.now()); }
function reacted(id) { const t = RS.popT.get(id); if (t == null) return; RS.popT.delete(id); RS.react.push((performance.now() - t) / 1000); if (RS.react.length > 50) RS.react.shift(); }
export function rangeKill(e) { if (e.by !== myId || e.id === myId) return; const t0 = RS.hitAt.get(e.id), t1 = RS.lastHit.get(e.id); if (t0 != null && t1 != null) RS.ttk = (t1 - t0) / 1000; RS.hitAt.delete(e.id); RS.lastHit.delete(e.id); RS.kills++; }
const pc = (a, b) => b ? Math.round(100 * a / b) + "%" : "-";
function drawCard() {
  const W0 = WEAPONS[me.w] || {}, z = RS.z, dmg = Object.values(z).reduce((a, b) => a + b, 0) || 0;
  $("rng").innerHTML = `<h4>${W0.name || ""}${silOn(me) ? " <em>silenced</em>" : ""}</h4>
    <dl><dt>Shots</dt><dd>${RS.shots}</dd><dt>Hits</dt><dd>${RS.hits} <small>${pc(RS.hits, RS.shots)}</small></dd>
    <dt>First shot</dt><dd>${RS.firstHit}/${RS.first} <small>${pc(RS.firstHit, RS.first)}</small></dd><dt>Headshots</dt><dd>${RS.head} <small>${pc(RS.head, RS.hits)}</small></dd>
    <dt>Kills</dt><dd>${RS.kills}</dd><dt>Time to kill</dt><dd>${RS.ttk == null ? "-" : RS.ttk.toFixed(2) + " s"}</dd>
    ${RS.lu.n ? `<dt>Lineups</dt><dd>${RS.lu.hit}/${RS.lu.n} <small>on the mark</small></dd>` : ""}
    ${RS.react.length ? `<dt>Reaction</dt><dd>${RS.react[RS.react.length - 1].toFixed(2)} s <small>best ${Math.min(...RS.react).toFixed(2)}, mean ${(RS.react.reduce((a, b) => a + b, 0) / RS.react.length).toFixed(2)}</small></dd>` : ""}</dl>
    <div class="zones">${[["h", "Head"], ["b", "Chest"], ["s", "Stomach"], ["a", "Arms"], ["l", "Legs"]].map(([k, n]) => `<span><b>${Math.round(z[k] || 0)}</b>${n}</span>`).join("")}</div>
    <p>${dmg ? Math.round(dmg) + " damage dealt" : "Targets at 5, 10, 25 and 50 m, two moving, grenade lineups at the far end"}. ${TOUCH ? "Range: the panel, Buy: any gun" : "<kbd>P</kbd> range panel, <kbd>B</kbd> any gun"}</p>`;
}
/* ── the panel ── */
const TOG = [["drill", "Reaction drill (targets pop up)"], ["armor", "Targets wear armour"], ["strafe", "Targets move"], ["inf", "Endless ammunition"], ["pattern", "Spray pattern on the wall"], ["arc", "Grenade arc"], ["lineups", "Grenade lineups"], ["stand", "Models on the table"], ["synth", "Synthesized gunshots"]];
function drawPanel() {
  const on = k => k === "synth" ? !!SET.synth : !!RNG[k];
  $("rngp").innerHTML = `<h4>Range</h4>${TOG.map(([k, n]) => `<div class="srow"><span>${n}</span><button type="button" class="stog${on(k) ? " on" : ""}" data-rk="${k}" aria-pressed="${on(k)}">${on(k) ? "On" : "Off"}</button></div>`).join("")}
    <div class="rrow"><button type="button" data-ra="clear">Clear the holes</button><button type="button" data-ra="reset">Reset the numbers</button><button type="button" data-ra="targets">Targets back up</button></div>
    <div class="rrow"><button type="button" data-ra="yard">To the grenade yard</button><button type="button" data-ra="line">Back to the line</button></div>
    <h5>Hear the gun in your hand</h5><div class="rrow">${[["0", "Here"], ["30", "30 m"], ["80", "80 m"], ["wall", "Behind a wall"]].map(([d, n]) => `<button type="button" data-rs="${d}">${n}</button>`).join("")}</div>
    <p>${TOUCH ? "Tap Range to go back." : "Click the game or press <kbd>P</kbd> to go back."}</p>`;
}
export function rangeToggle(on = !RNG.open) {
  RNG.open = on; $("rngp").hidden = !on; if (on) { drawPanel(); if (TOUCH) return; RNG.free = true; releaseMouse(); if (document.pointerLockElement) document.exitPointerLock(); }   /* a phone has no mouse to free (and no lock to take back: that showed the pause menu) */
  else if (RNG.free) { RNG.free = false; relock(); }
}
export function rangeRg(m) { for (const k of ["armor", "strafe", "inf", "drill"]) if (typeof m[k] === "boolean") RNG[k] = m[k]; if (RNG.open) drawPanel(); }
const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: "range", ...o })); };
addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("#rngp button"); if (!b) return;
  const k = b.dataset.rk, a = b.dataset.ra, sd = b.dataset.rs;
  if (k === "synth") { SET.synth = !SET.synth; saveSet(); }
  else if (k === "armor" || k === "strafe" || k === "inf" || k === "drill") { RNG[k] = !RNG[k]; send({ [k]: RNG[k] }); if (k === "drill") RS.popT.clear(); }
  else if (k) { RNG[k] = !RNG[k]; if (k === "stand") standAt = nowS(); if (k === "lineups") LU.off = !RNG.lineups; pattKey = ""; }
  if (a === "clear") clearHoles();
  if (a === "reset") { Object.assign(RS, { shots: 0, hits: 0, head: 0, first: 0, firstHit: 0, kills: 0, ttk: null, z: { h: 0, b: 0, s: 0, a: 0, l: 0 }, pend: [], react: [], lu: { n: 0, hit: 0 } }); RS.hitAt.clear(); RS.lastHit.clear(); drawCard(); }
  if (a === "targets") send({ reset: true });
  if (a === "yard" || a === "line") { send({ go: a }); rangeToggle(false); return; }   // moved: straight back to the game
  if (sd) soundTest(sd);
  drawPanel();
});
function soundTest(d) {
  const w = me.w, sil = silOn(me); if (!WEAPONS[w] || WEAPONS[w].melee || WEAPONS[w].nade) return;
  if (d === "0") return gunSound(w, 1, true, sil);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
  const p = d === "wall" ? new THREE.Vector3(camera.position.x, 1.5, -88) : camera.position.clone().addScaledVector(fwd, +d), dist = p.distanceTo(camera.position), aw = w === "awp";
  at(p, () => gunSound(w, Math.max(aw ? .25 : .08, Math.min(.8, 1 - dist / (aw ? 120 : 60))), dist < 18, sil));
}
/* ── the spray wall ── */
function clearHoles() { for (const d of decals) scene.remove(d); decals.length = 0; }
export function rangeReload() { clearHoles(); }
function drawPattern() {
  const W0 = WEAPONS[me.w] || {}, P = W0.spray, d = Math.max(1, camera.position.z - WALL.z), k = silOn(me) && W0.silencer ? W0.silencer.kick : 1;
  const key = RNG.pattern && P ? me.w + (k !== 1 ? "s" : "") + Math.round(d * 2) : "";
  if (key === pattKey) return; pattKey = key;
  if (patt) { scene.remove(patt); patt.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); if (o.isInstancedMesh) o.dispose(); }); patt = null; }
  if (!key) return;
  /* dots sized for the distance, the first rounds larger, each on a dark rim drawn first without depth (2026-11-30: on
     the pale stone the yellow first rounds could not be seen from the line, 11 m out); two instanced meshes, so a
     pattern is two draws however long (the P90's 50 rounds were 50) */
  const sz = Math.max(.05, d * .0055), n = P.length, rad = Math.PI / 180, M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), K = new THREE.Vector3();
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(sz, 12), new THREE.MeshBasicMaterial(), n), rims = new THREE.InstancedMesh(new THREE.CircleGeometry(sz * 1.5, 12), new THREE.MeshBasicMaterial({ color: 0x15171a, depthWrite: false }), n);
  P.forEach(([x, y], i) => { V.set(WALL.x + d * Math.tan(x * k * rad), WALL.y + d * Math.tan(y * k * rad), WALL.z + .002);
    dots.setMatrixAt(i, M.compose(V, Q, K.setScalar(i < 4 ? 1.5 : 1))); rims.setMatrixAt(i, M.compose(V, Q, K.setScalar(i < 4 ? 4 / 3 : 1)));
    dots.setColorAt(i, new THREE.Color().setHSL(.15 - .15 * i / n, 1, .6 - .15 * i / n)); });
  rims.renderOrder = 1; dots.renderOrder = 2; rims.frustumCulled = dots.frustumCulled = false;
  patt = new THREE.Group(); patt.add(rims, dots); scene.add(patt);
}
/* ── the grenade's arc ── */
function drawArc() {
  const W0 = WEAPONS[me.w] || {}, show = W0.nade && me.alive && RNG.arc;
  if (!arc) { arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 160 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0x7ee0bf, transparent: true, opacity: .8 }));
    arc.frustumCulled = false; scene.add(arc); ring = new THREE.Mesh(new THREE.RingGeometry(.35, .45, 28), new THREE.MeshBasicMaterial({ color: 0x7ee0bf, transparent: true, opacity: .7, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; scene.add(ring); }
  arc.visible = ring.visible = !!show; if (!show) return;
  const str = me.cock === 2 ? (mouseDown ? .5 : 0) : me.cock === 1 && rmb ? .5 : 1;   /* as sim.js weapon() will throw it on release: both buttons held is the medium throw (the arc showed a full one) */
  const g = throwFrom(W, me, str), pos = arc.geometry.attributes.position; let i = 0, last = g.p.clone();
  for (; i < 160; i++) { pos.setXYZ(i, g.p.x, g.p.y, g.p.z); last.copy(g.p); for (let k = 0; k < 2; k++) nadeStep(W, g, DT); if (g.rest) { i++; break; } }
  for (let j = i; j < 160; j++) pos.setXYZ(j, last.x, last.y, last.z); pos.needsUpdate = true; ring.position.set(last.x, last.y + .03, last.z);
}
/* ── the grenade yard: a throw from a lineup's ring, checked when it goes off ── */
const TH = { pend: null, note: "", until: 0, marks: null };
export function rangeThrow(s) {   // the moment you let go (the page's own prediction of the throw)
  const l = LU.cur && LU.cur.kind === s.nade ? LU.cur : null;
  TH.pend = l ? { l, str: s.str, yaw: me.yaw, pitch: me.pitch, pos: me.pos.clone(), spd: Math.hypot(me.vel.x, me.vel.z), t: performance.now() } : null;
}
const kindOf = e => e.k === "boom" ? ["he", "flash"][e.n] : e.k === "smoke" ? "smoke" : "molotov";
export function rangeNade(e) {   // your grenade went off (an HE or flash), settled (a smoke) or caught (a molotov; fizzle: it went out)
  const p = TH.pend; if (!p || performance.now() - p.t > 9000 || kindOf(e) !== p.l.kind) return; TH.pend = null;
  const l = p.l, at = new THREE.Vector3(...e.p); if (e.k === "smoke") at.y -= 1.2;   // the cloud's middle is 1.2 m over where it settled
  const mark = new THREE.Vector3(...l.land), off = at.distanceTo(mark), good = off < 1 && e.k !== "fizzle", why = [];
  const aim = viewDir(p.yaw, p.pitch).angleTo(viewDir(l.yaw, l.pitch)) * 180 / Math.PI, stood = Math.hypot(p.pos.x - l.p[0], p.pos.z - l.p[2]);
  if (e.k === "fizzle") why.push("it went out");
  if (p.str !== l.str) why.push(throwName(l.str) + " for this one");
  if (p.spd > .25) why.push("stand still as you let go");
  if (aim > .35) why.push(`the aim was ${aim.toFixed(1)}° off the dot`);
  else if (stood > .25) why.push("stand in the middle of the ring");
  RS.lu.n++; if (good) RS.lu.hit++;
  TH.note = `${luName(l)}: ${good ? "on the mark" + (off >= .15 ? ` (${off.toFixed(1)} m out)` : "") : off.toFixed(1) + " m off the mark" + (why.length ? ", " + why.join(", ") : "")}`; TH.until = nowS() + 6;
  showMarks(l, mark, at); drawCard();
}
export function rangeNote() { return nowS() < TH.until ? TH.note : ""; }
/* where it was meant to go (a ball in the lineup's colour) and where it went (a smaller white one), for the note's 6 s,
   seen through the smoke and the walls (a ring flat on the floor all but vanished from 15 m) */
function showMarks(l, mark, at) {
  if (TH.marks) { scene.remove(TH.marks); TH.marks.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  const floor = l.kind === "smoke" || l.kind === "molotov", g = TH.marks = new THREE.Group();
  for (const [p, c, r] of [[mark, LUC[l.kind], .3], [at, 0xffffff, .18]]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .85, depthTest: false, depthWrite: false }));
    m.position.copy(p); if (floor) m.position.y += r; m.renderOrder = 9; g.add(m); }
  scene.add(g);
}
/* ── the table of models ── */
function buildStand() {
  if (stand) { scene.remove(stand); stand = null; }
  if (!RNG.stand) return; stand = new THREE.Group();
  const guns = WIDS.filter(w => { const W0 = WEAPONS[w]; return W0 && (W0.slot === "p" || W0.slot === "s" || w === "zeus" || w === "knife"); }), step = 25 / guns.length;
  guns.forEach((w, i) => place(gunModel(w, 0, true), -12.5 + step * (i + .5), 7.7, 1, WEAPONS[w].name));
  const small = ["he", "flash", "smoke", "molotov", "decoy", "c4"];
  small.forEach((w, i) => place(gunModel(w, 1, true), -5 + i * 2, 8.45, 2.2, WEAPONS[w].name));
  place(gunModel("molotov", 0, true), 7, 8.45, 2.2, "Incendiary");
  { const kit = propModel("kit"); if (kit) { const h = new THREE.Group(); h.add(kit); place(h, 9, 8.45, 2.2, "Defuse kit"); } }
  for (const [k, x, n] of [[1, -7, "Ammo box"], [2, -9, "Armour"], [3, 10, "First aid"]]) { const m = propModel(k); if (m) { m.position.set(x, 0, 10.2); stand.add(m); label(n, x, 1.25, 10.2); } }
  scene.add(stand);
  function place(m, x, z, s, name) { const t = new THREE.Group(); m.scale.multiplyScalar(s); t.add(m); t.position.set(x, .97, z); t.userData.turn = true; stand.add(t); label(name, x, 1.42, z); }
  function label(text, x, y, z) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 48; const g = c.getContext("2d"); g.font = "600 26px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "center"; g.fillStyle = "rgba(10,12,13,.7)"; g.fillRect(0, 6, 256, 36); g.fillStyle = "#eef2ee"; g.fillText(text, 128, 33);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false })); sp.scale.set(.8, .15, 1); sp.position.set(x, y, z); stand.add(sp); }
}
/* ── every frame ── */
export function rangeTick(dt) {
  if (!started) return;
  const now = performance.now(); while (RS.pend.length && now - RS.pend[0].t > 1000) RS.pend.shift();   // a shot's hit arrives within a second (a slow link included)
  if (standAt && nowS() >= standAt) { standAt = 0; buildStand(); } if (standAgain && nowS() >= standAgain) { standAgain = 0; buildStand(); }
  if (stand) for (const t of stand.children) if (t.userData.turn) t.rotation.y += dt * .45;
  drawPattern(); drawArc(); if (TH.marks) TH.marks.visible = nowS() < TH.until;
  if (nowS() - cardAt > .2) { cardAt = nowS(); drawCard(); }
}

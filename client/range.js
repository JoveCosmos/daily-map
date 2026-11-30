/* the shooting range (2026-11-29): a room of your own (server MODES.range) on the range map (sim.js rangeParts), seven
   targets that never shoot, every gun free from the buy menu (B), endless ammunition. This page side:
   - the numbers card: shots, hits, accuracy, first-shot accuracy (a shot fired from rest), headshots, damage by zone,
     kills and the last time to kill (first hit to the kill)
   - the panel (P, frees the mouse): the targets' armour and movement, endless ammunition, the gun's spray pattern on the
     spray wall, the table of models, synthesized gunshots, clear the holes, reset the numbers, and a sound test (the gun
     in hand fired beside you, 30 m and 80 m off, and behind a wall)
   - the spray wall keeps every hole of the magazine (cleared on reload), with the gun's own pattern drawn round the
     white aim dot, sized for where you stand; the grenade in hand shows its arc and where it lands
   - the table behind the line: every gun, grenade and the bomb on turntables, the armour and first aid by it, the
     light cut (as in other players' hands); the targets hold the primary you hold */
import * as THREE from "three";
import { scene, camera, $, nowS } from "./core.js";
import { WEAPONS, WIDS, silOn, throwFrom, nadeStep, DT } from "../sim.js";
import { gunModel, propModel } from "../models.js";
import { decals, DECALCAP } from "./fx.js";
import { gunSound, at } from "./audio.js";
import { relock } from "./comp.js";
import { me, W, ws, SET, GM, myId, releaseMouse, saveSet } from "../game.js";

export const RNG = { free: false, pattern: true, stand: true, open: false, armor: true, strafe: true, inf: true, drill: false };
export const isRange = () => !!GM && GM.m === "range";
const RS = { shots: 0, hits: 0, head: 0, first: 0, firstHit: 0, kills: 0, ttk: null, z: { h: 0, b: 0, s: 0, a: 0, l: 0 }, pend: [], hitAt: new Map(), lastHit: new Map(), popT: new Map(), react: [] };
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
    ${RS.react.length ? `<dt>Reaction</dt><dd>${RS.react[RS.react.length - 1].toFixed(2)} s <small>best ${Math.min(...RS.react).toFixed(2)}, mean ${(RS.react.reduce((a, b) => a + b, 0) / RS.react.length).toFixed(2)}</small></dd>` : ""}</dl>
    <div class="zones">${[["h", "Head"], ["b", "Chest"], ["s", "Stomach"], ["a", "Arms"], ["l", "Legs"]].map(([k, n]) => `<span><b>${Math.round(z[k] || 0)}</b>${n}</span>`).join("")}</div>
    <p>${dmg ? Math.round(dmg) + " damage dealt" : "Targets at 5, 10, 25 and 50 m, two moving"}. <kbd>P</kbd> range panel, <kbd>B</kbd> any gun</p>`;
}
/* ── the panel ── */
const TOG = [["drill", "Reaction drill (targets pop up)"], ["armor", "Targets wear armour"], ["strafe", "Targets move"], ["inf", "Endless ammunition"], ["pattern", "Spray pattern on the wall"], ["stand", "Models on the table"], ["synth", "Synthesized gunshots"]];
function drawPanel() {
  const on = k => k === "synth" ? !!SET.synth : !!RNG[k];
  $("rngp").innerHTML = `<h4>Range</h4>${TOG.map(([k, n]) => `<div class="srow"><span>${n}</span><button type="button" class="stog${on(k) ? " on" : ""}" data-rk="${k}" aria-pressed="${on(k)}">${on(k) ? "On" : "Off"}</button></div>`).join("")}
    <div class="rrow"><button type="button" data-ra="clear">Clear the holes</button><button type="button" data-ra="reset">Reset the numbers</button><button type="button" data-ra="targets">Targets back up</button></div>
    <h5>Hear the gun in your hand</h5><div class="rrow">${[["0", "Here"], ["30", "30 m"], ["80", "80 m"], ["wall", "Behind a wall"]].map(([d, n]) => `<button type="button" data-rs="${d}">${n}</button>`).join("")}</div>
    <p>Click the game or press <kbd>P</kbd> to go back.</p>`;
}
export function rangeToggle(on = !RNG.open) {
  RNG.open = on; $("rngp").hidden = !on; if (on) { drawPanel(); RNG.free = true; releaseMouse(); if (document.pointerLockElement) document.exitPointerLock(); }
  else if (RNG.free) { RNG.free = false; relock(); }
}
export function rangeRg(m) { for (const k of ["armor", "strafe", "inf", "drill"]) if (typeof m[k] === "boolean") RNG[k] = m[k]; if (RNG.open) drawPanel(); }
const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: "range", ...o })); };
addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("#rngp button"); if (!b) return;
  const k = b.dataset.rk, a = b.dataset.ra, sd = b.dataset.rs;
  if (k === "synth") { SET.synth = !SET.synth; saveSet(); }
  else if (k === "armor" || k === "strafe" || k === "inf" || k === "drill") { RNG[k] = !RNG[k]; send({ [k]: RNG[k] }); if (k === "drill") RS.popT.clear(); }
  else if (k) { RNG[k] = !RNG[k]; if (k === "stand") standAt = nowS(); pattKey = ""; }
  if (a === "clear") clearHoles();
  if (a === "reset") { Object.assign(RS, { shots: 0, hits: 0, head: 0, first: 0, firstHit: 0, kills: 0, ttk: null, z: { h: 0, b: 0, s: 0, a: 0, l: 0 }, pend: [], react: [] }); RS.hitAt.clear(); RS.lastHit.clear(); drawCard(); }
  if (a === "targets") send({ reset: true });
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
  if (patt) { scene.remove(patt); patt.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); patt = null; }
  if (!key) return;
  patt = new THREE.Group(); const sz = Math.max(.035, d * .004), g = new THREE.CircleGeometry(sz, 12), g1 = new THREE.CircleGeometry(sz * 1.5, 14), n = P.length, rad = Math.PI / 180;   // dots sized for the distance, the first rounds larger
  P.forEach(([x, y], i) => { const c = new THREE.Color().setHSL(.15 - .15 * i / n, 1, .65 - .2 * i / n), m = new THREE.Mesh(i < 4 ? g1 : g, new THREE.MeshBasicMaterial({ color: c }));
    m.position.set(WALL.x + d * Math.tan(x * k * rad), WALL.y + d * Math.tan(y * k * rad), WALL.z + .002); patt.add(m); });
  scene.add(patt);
}
/* ── the grenade's arc ── */
function drawArc() {
  const W0 = WEAPONS[me.w] || {}, show = W0.nade && me.alive;
  if (!arc) { arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 160 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0x7ee0bf, transparent: true, opacity: .8 }));
    arc.frustumCulled = false; scene.add(arc); ring = new THREE.Mesh(new THREE.RingGeometry(.35, .45, 28), new THREE.MeshBasicMaterial({ color: 0x7ee0bf, transparent: true, opacity: .7, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; scene.add(ring); }
  arc.visible = ring.visible = !!show; if (!show) return;
  const g = throwFrom(W, me, me.cock === 2 ? 0 : 1), pos = arc.geometry.attributes.position; let i = 0, last = g.p.clone();
  for (; i < 160; i++) { pos.setXYZ(i, g.p.x, g.p.y, g.p.z); last.copy(g.p); for (let k = 0; k < 2; k++) nadeStep(W, g, DT); if (g.rest) { i++; break; } }
  for (let j = i; j < 160; j++) pos.setXYZ(j, last.x, last.y, last.z); pos.needsUpdate = true; ring.position.set(last.x, last.y + .03, last.z);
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
  drawPattern(); drawArc();
  if (nowS() - cardAt > .2) { cardAt = nowS(); drawCard(); }
}

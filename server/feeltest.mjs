/* Gun feel test, no server: runs sim.js directly on the stand-in map and checks spray spread, tagging, damage
   falloff, the stomach zone, wallbangs, and that a client replaying from the server's state lands where the server
   does (prediction stays exact with the new state). Prints one line per check and exits 1 on any failure. */
import * as THREE from "three";
import { World, standinParts, newPlayer, move, weapon, inaccuracy, hitBox, damageFor, penetrate, copyPlayer, armour, equip, throwFrom, nadeStep, NADES, WEAPONS, silOn, DT, DEG, U, C } from "../sim.js";

let fails = 0;
const check = (name, ok, info) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  (" + info + ")" : ""}`); if (!ok) fails++; };
const W = new World(Object.values(standinParts()).flat());
const cmd = (o = {}) => ({ f: 0, s: 0, jump: false, duck: false, walk: false, fire: false, reload: false, yaw: 0, pitch: 0, seq: 0, ...o });
const grounded = () => { const s = newPlayer(); s.pos.set(5, 0, 15); for (let i = 0; i < 64; i++) move(W, s, cmd()); return s; };

// spray spread: grows while spraying, gone again after a short pause
{ const s = grounded(); let t = 0; const base = inaccuracy(s) / DEG, seen = [];
  for (let i = 0; i < 64; i++) { t += DT; const sh = weapon(s, cmd({ fire: true }), t, i); if (sh) seen.push(inaccuracy(s) / DEG); }
  const sprayed = Math.max(...seen);   // right after a shot (the end of the loop falls a varying number of ticks after the last one)
  for (let i = 0; i < 32; i++) { t += DT; weapon(s, cmd(), t, 0); }
  const rested = inaccuracy(s) / DEG;
  check("AK spray spread grows", sprayed > base + 1.5, `standing ${base.toFixed(2)} deg, after ${seen.length} shots ${sprayed.toFixed(2)} deg`);
  check("AK spread recovers after 0.5 s", rested < base + .1, `${rested.toFixed(2)} deg`); }

// each rifle its own pattern
{ const k = id => WEAPONS[id].spray.slice(8, 16).map(p => Math.sign(Math.round(p[0] * 10))).join("");
  check("M4 and AUG patterns differ from the AK", k("m4") !== k("ak") && k("aug") !== k("ak"), `AK ${k("ak")}, M4 ${k("m4")}, AUG ${k("aug")}`); }
/* every gun its own pattern (2026-11-30: twelve guns sprayed a stretched or mirrored copy of another's until then): no
   pattern is another one scaled, flipped or shared, each starts on the crosshair, and an automatic gun's runs its whole
   magazine (the P90's 50 included; the Negev settles into a line by design, so it holds its last entry) */
{ const pats = Object.entries(WEAPONS).filter(([, w]) => w.spray), copies = [];
  for (const [a, A] of pats) for (const [b, B] of pats) { if (a >= b) continue;
    const n = Math.min(A.spray.length, B.spray.length), P = A.spray, Q = B.spray;
    const k = c => { let num = 0, den = 0; for (let j = 0; j < n; j++) { num += P[j][c] * Q[j][c]; den += P[j][c] ** 2; } return den ? num / den : 0; };
    const kx = k(0), ky = k(1); let off = 0; for (let j = 0; j < n; j++) off = Math.max(off, Math.hypot(Q[j][0] - kx * P[j][0], Q[j][1] - ky * P[j][1]));
    if (off < .01) copies.push(`${b} = ${a} x ${kx.toFixed(2)}, ${ky.toFixed(2)}`); }
  check("no gun's spray pattern is another gun's stretched or mirrored", !copies.length, copies.join("; ") || `${pats.length} guns, each its own`);
  const offStart = pats.filter(([, w]) => w.spray[0][0] !== 0 || w.spray[0][1] !== 0).map(([id]) => id);
  check("every pattern's first shot goes where the crosshair is", !offStart.length, offStart.join(", "));
  const short = pats.filter(([id, w]) => w.auto !== false && id !== "negev" && w.spray.length < Math.min(w.mag, 50)).map(([id, w]) => `${id} ${w.spray.length}/${w.mag}`);
  check("every automatic gun's pattern runs its whole magazine", !short.length, short.join(", ") || "galil 35, p90 50, the rest 20-30");
  /* and its own handling, flash and voice (2026-11-30: sixteen took their class's whole): within a class no two guns
     share view weight, FOV punch, shake, bob, the flash's shape and size and the synthesized voice's body */
  const seen = new Map(), twins = [];
  for (const [id, w] of Object.entries(WEAPONS)) { if (!w.rate || w.melee || w.nade || w.c4) continue;
    const key = [w.cls, w.weight, w.fovPunch, w.shake, w.bob, w.flash && w.flash.shape, w.flash && w.flash.size, w.synth && w.synth.body && w.synth.body[0]].join(" ");
    if (seen.has(key)) twins.push(`${seen.get(key)} = ${id}`); else seen.set(key, id); }
  check("every gun its own handling, flash and voice within its class", !twins.length, twins.join(", ") || `${seen.size} guns`); }

// tagging: a hit slows a running player, and it wears off
{ const s = grounded(); for (let i = 0; i < 128; i++) move(W, s, cmd({ f: 1 }));
  const full = Math.hypot(s.vel.x, s.vel.z); s.tag = WEAPONS.ak.tag; s.vel.x *= 1 - s.tag; s.vel.z *= 1 - s.tag;
  for (let i = 0; i < 16; i++) move(W, s, cmd({ f: 1 }));
  const tagged = Math.hypot(s.vel.x, s.vel.z);
  for (let i = 0; i < 96; i++) move(W, s, cmd({ f: 1 }));
  const after = Math.hypot(s.vel.x, s.vel.z);
  check("tagging slows a runner", tagged < full * .75, `${(full / U).toFixed(0)} -> ${(tagged / U).toFixed(0)} u/s after 0.25 s`);
  check("tagging wears off", after > full * .97 && s.tag === 0, `${(after / U).toFixed(0)} u/s after 1.75 s`); }

// damage falloff and the stomach
{ const ak = WEAPONS.ak;
  check("AK body falls off with distance", damageFor(ak, "body", 40) < damageFor(ak, "body", 5), `${damageFor(ak, "body", 5).toFixed(1)} at 5 m, ${damageFor(ak, "body", 40).toFixed(1)} at 40 m`);
  check("AK head still one-taps at 30 m", damageFor(ak, "head", 30) >= 100, damageFor(ak, "head", 30).toFixed(1));
  const p = new THREE.Vector3(0, 0, 0), o = new THREE.Vector3(0, 1.03, 5), d = new THREE.Vector3(0, 0, -1);
  const h = hitBox(p, 0, o, d), c = hitBox(p, 0, new THREE.Vector3(0, 1.3, 5), d);
  check("stomach and chest are separate zones", h && h.part === "stomach" && c && c.part === "body", `${h && h.part} at 1.03 m, ${c && c.part} at 1.30 m`);
  check("stomach hurts a quarter more", Math.abs(damageFor(ak, "stomach", 0) - damageFor(ak, "body", 0) * 1.25) < 1e-9); }

// wallbangs on the stand-in: the 0.4 m railing (x 18, z -7.3, 2.2 to 3.3 m up) and the 1.2 m centre wall
{ const shoot = (o, d, pen) => { const wh = W.first(o, d, 300); return wh ? penetrate(W, o, d, wh.distance, pen, 300) : null; };
  const rail = [new THREE.Vector3(18, 2.75, -2), new THREE.Vector3(0, 0, -1)], mid = [new THREE.Vector3(-6, 2, -4), new THREE.Vector3(1, 0, 0)];
  const awp = shoot(...rail, WEAPONS.awp.pen), ak = shoot(...rail, WEAPONS.ak.pen), thick = shoot(...mid, WEAPONS.awp.pen);
  check("AWP passes the 0.4 m railing", !!awp, awp && `wall ${awp.th.toFixed(2)} m, damage x${awp.pm.toFixed(2)}`);
  check("AK is stopped by the 0.4 m railing", !ak);
  check("nothing passes the 1.2 m wall", !thick); }

// prediction: the server tags the player mid-run; a client that reconciles from the server's state and replays its
// unacknowledged commands must end exactly where the server does
{ const srv = grounded(), cl = newPlayer(); copyPlayer(cl, srv); const cmds = [];
  for (let i = 0; i < 40; i++) cmds.push(cmd({ f: 1, s: i % 20 < 10 ? 1 : -1, fire: i % 3 === 0, seq: i + 1 }));
  let t = 0; const snap = newPlayer();
  cmds.forEach((c, i) => { t += DT; move(W, srv, c); weapon(srv, c, t, i);
    if (i === 12) { srv.tag = .55; srv.vel.x *= .45; srv.vel.z *= .45; }             // the server's hit, unknown to the client
    if (i === 20) copyPlayer(snap, srv); });                                          // the snapshot that acks command 21
  copyPlayer(cl, snap); let tc = 21 * DT;
  for (const c of cmds.slice(21)) { tc += DT; move(W, cl, c); weapon(cl, c, tc, 0); }   // the client's replay
  const err = cl.pos.distanceTo(srv.pos) * 100;
  check("prediction after a tag replays exactly", err < .01 && Math.abs(cl.tag - srv.tag) < 1e-9 && Math.abs(cl.acc - srv.acc) < 1e-9, `${err.toFixed(3)} cm`); }


// CS armour, against CS:GO's own numbers (point blank): AK chest 36 -> 27 through armour, AK head 144 -> 111 with a
// helmet, still 144 without one; legs ignore armour; AWP chest 115 -> 112; armour loses half of what it stopped
{ const ar = (w, part, helmet, armor = 100) => { const s = newPlayer(); s.armor = armor; s.helmet = helmet; return [armour(s, WEAPONS[w], part, damageFor(WEAPONS[w], part, 0)), s.armor]; };
  const [b, a] = ar("ak", "body", true), [h] = ar("ak", "head", true), [hn] = ar("ak", "head", false), [l] = ar("ak", "leg", true), [awp] = ar("awp", "body", true), [m4h] = ar("m4", "head", true), [none] = ar("ak", "body", false, 0);
  check("AK chest through armour = 27, armour 100 -> 96", b === 27 && a === 96, `${b}, armour ${a}`);
  check("AK head with helmet = 111", h === 111, String(h));
  check("AK head without helmet = 144", hn === 144, String(hn));
  check("legs ignore armour (AK 27)", l === 27, String(l));
  check("AWP chest through armour = 112", awp === 112, String(awp));
  check("M4 head with helmet = 92", m4h === 92, String(m4h));
  check("AK chest, no armour = 36", none === 36, String(none));
  const [lo] = ar("ak", "body", true, 2);
  check("thin armour runs out, the rest hits health", lo === 32, `${lo} with 2 armour left`); }

// a pistol is one shot a click; slots keep their own ammunition
{ const s = grounded(); equip(s, "glock"); equip(s, "ak"); let t = 1, shots = 0;
  const run = (c, n) => { for (let i = 0; i < n; i++) { t += DT; if (weapon(s, cmd(c), t, i)) shots++; } };
  run({ slot: "s" }, 1); run({}, 50);                                     // draw the pistol, let it come up
  check("2 draws the pistol", s.w === "glock" && s.mag === 20, `${s.w} ${s.mag}`);
  run({ fire: true }, 64); const held1 = shots; shots = 0; run({}, 2);    // let go before clicking
  for (let k = 0; k < 5; k++) { run({ fire: true }, 2); run({}, 12); }
  check("holding fire on a pistol shoots once", held1 === 1, `${held1} in 1 s held`);
  check("clicking shoots every click", shots === 5, `${shots} of 5 clicks`);
  run({ slot: "p" }, 1); check("the rifle came back with its own 30", s.w === "ak" && s.mag === 30, `${s.w} ${s.mag}`);
  run({ slot: "s" }, 1); check("the pistol kept its 14", s.w === "glock" && s.mag === 14, `${s.mag}`); }

// the shotgun: nine pellets a shot, one shell a reload step, and it can fire between shells
{ const s = grounded(); equip(s, "nova"); let t = 1, last = null;
  for (let i = 0; i < 64; i++) { t += DT; const r = weapon(s, cmd(), t, i); }
  t += DT; last = weapon(s, cmd({ fire: true }), t, 7);
  check("Nova fires 9 pellets", last && last.dirs && last.dirs.length === 9, last && last.dirs ? String(last.dirs.length) : "none");
  s.mag = 3; for (let i = 0; i < 64; i++) { t += DT; weapon(s, cmd(), t, 0); }
  t += DT; weapon(s, cmd({ reload: true }), t, 0); for (let i = 0; i < 70; i++) { t += DT; weapon(s, cmd(), t, 0); }
  check("Nova reloads one shell at a time", s.mag === 5, `${s.mag} after 1.1 s`); }

// grenades: 4 takes one out, left click cocks it, release throws; it bounces and settles; back to the last weapon
{ const s = grounded(); equip(s, "glock"); equip(s, "ak"); s.last = "glock"; for (const n of NADES) s.nades[n] = 1; let t = 1, thrown = null;
  const run = (c, n) => { for (let i = 0; i < n; i++) { t += DT; const r = weapon(s, cmd(c), t, i); if (r && r.nade) thrown = r; } };
  run({ slot: "g" }, 1); run({}, 40); const out = s.w;
  run({ fire: true }, 10); run({}, 1);
  check("4 takes the HE out, release throws it", out === "he" && thrown && thrown.nade === "he" && thrown.str === 1, `${out}, threw ${thrown && thrown.nade}`);
  check("after the throw: none left, back to the gun held before", s.nades.he === 0 && s.w === "ak", `${s.nades.he} left, holding ${s.w}`);
  const g = { ...throwFrom(W, s, 1), rest: false }; let bounces = 0;
  for (let i = 0; i < 64 * 8 && !g.rest; i++) if (nadeStep(W, g)) bounces++;
  check("a thrown grenade bounces and comes to rest", g.rest && bounces >= 1, `${bounces} bounces, rests at ${g.p.x.toFixed(1)}, ${g.p.y.toFixed(2)}, ${g.p.z.toFixed(1)}`); }

// movement: CS's landing slowdown, the price of chained jumps, and the crouch-jump's extra height
{ const run = (s, c, n) => { for (let i = 0; i < n; i++) move(W, s, cmd(c)); };
  const sp = s => Math.hypot(s.vel.x, s.vel.z) / U;
  const a = grounded(); run(a, { f: 1 }, 96); const full = sp(a);
  run(a, { f: 1, jump: true }, 1); let air = 0; while (!a.onGround && air < 200) { run(a, { f: 1 }, 1); air++; }
  run(a, { f: 1 }, 1); const landed = sp(a); run(a, { f: 1 }, 64); const back = sp(a);
  check("a landing slows you", landed < full * .75, `${full.toFixed(0)} -> ${landed.toFixed(0)} u/s on landing`);
  check("and it wears off within a second", back > full * .97, `${back.toFixed(0)} u/s 1 s later`);
  const b = grounded(); run(b, { f: 1 }, 96); const speeds = [];
  for (let j = 0; j < 4; j++) { run(b, { f: 1, jump: true }, 1); let k = 0; while (!b.onGround && k < 200) { run(b, { f: 1 }, 1); k++; } run(b, { f: 1 }, 1); speeds.push(Math.round(sp(b))); }
  check("jumps that touch the ground cost more each time", speeds[3] < speeds[0], speeds.join(" -> ") + " u/s after each landing");
  const h = grounded(); run(h, { f: 1 }, 96); const hops = [];
  for (let j = 0; j < 4; j++) { run(h, { f: 1, jump: true }, 1); let k = 0; while (!h.onGround && k < 200) { run(h, { f: 1 }, 1); k++; } hops.push(Math.round(sp(h))); }
  check("a jump on the landing tick keeps the speed (bunny hop)", hops[3] > full * .9, hops.join(" -> ") + " u/s");
  const peak = duck => { const s = grounded(); const y0 = s.pos.y; let top = y0; run(s, { jump: true }, 1);
    for (let i = 0; i < 200 && !(s.onGround && i > 5); i++) { run(s, { duck: duck && i > 10 }, 1); top = Math.max(top, s.pos.y); } return top - y0; };
  const plain = peak(false), cj = peak(true);
  check("a crouch-jump lifts the feet higher", cj > plain + .35, `${plain.toFixed(2)} m plain, ${cj.toFixed(2)} m crouch-jumping`); }

// the rest of the arsenal: every gun has CS's damage and armour ratio; the Zeus kills within reach and is spent;
// the Glock's burst fires three; the M4A1-S out-damages the M4A4 per hit as in CS
{ const missing = Object.entries(WEAPONS).filter(([id, w]) => !w.nade && !w.c4 && !w.melee && (typeof w.dmg !== "number" || !w.ap)).map(([id]) => id);
  check("every gun has damage and an armour ratio", !missing.length, missing.join(",") || `${Object.keys(WEAPONS).length} weapons`);
  const s = grounded(); s.zeus = true; equip(s, "glock"); let t = 1;
  for (let i = 0; i < 2; i++) { t += DT; weapon(s, cmd({ slot: "k" }), t, 0); for (let k = 0; k < 64; k++) { t += DT; weapon(s, cmd(), t, 0); } }
  const held = s.w; t += DT; const z = weapon(s, cmd({ fire: true }), t, 1);
  check("3 twice brings out the Zeus; it fires once and is gone", held === "zeus" && z && z.w === "zeus" && !s.zeus && s.w !== "zeus", `${held}, fired ${z && z.w}, holding ${s.w}`);
  check("the Zeus reaches 4.65 m and kills through armour", WEAPONS.zeus.reach === 4.65 && damageFor(WEAPONS.zeus, "body", 3) >= 500);
  const b = grounded(); equip(b, "glock"); let tb = 1, shots = 0; for (let k = 0; k < 64; k++) { tb += DT; weapon(b, cmd(), tb, 0); }
  tb += DT; weapon(b, cmd({ zoom: true }), tb, 0); tb += DT; weapon(b, cmd(), tb, 0);
  for (let k = 0; k < 30; k++) { tb += DT; if (weapon(b, cmd({ fire: k < 2 }), tb, k)) shots++; }
  check("right click puts the Glock in burst: one click, three shots", b.burstOn && shots === 3, `${shots} shots from one click`);
  check("M4A1-S hits harder than M4A4 (38 vs 33)", WEAPONS.m4a1s.dmg === 38 && WEAPONS.m4.dmg === 33 && WEAPONS.m4.name === "M4A4"); }

// arms: a shot across in front of a player facing it hits an arm (normal damage, armour covers it); from behind, none
{ const p = new THREE.Vector3(0, 0, 0), yaw = 0;   // facing -z
  const side = hitBox(p, 0, new THREE.Vector3(-5, 1.3, -.35), new THREE.Vector3(1, 0, 0), yaw);
  check("a shot across the front hits an arm", side && side.part === "arm", side ? side.part : "nothing");
  const behind = hitBox(p, 0, new THREE.Vector3(-5, 1.3, .6), new THREE.Vector3(1, 0, 0), yaw);
  check("the same line behind the back misses", !behind || behind.part !== "arm", behind ? behind.part : "nothing");
  const s = newPlayer(); s.armor = 100; s.helmet = true;
  check("an AK arm hit through armour = 27, as the chest", armour(s, WEAPONS.ak, "arm", damageFor(WEAPONS.ak, "arm", 0)) === 27); }

// handling per gun (2026-11-23): every drawn gun has its own recovery and kick, and the classes keep their order
{ const drawn = ["ak", "m4", "glock", "usp", "deagle", "mp9", "awp"], feel = w => ["rec", "pr", "vk", "vkr", "rise", "fl"].map(k => WEAPONS[w][k]);
  check("every drawn gun has its own handling", drawn.every(w => feel(w).every(v => typeof v === "number")) && new Set(drawn.map(w => feel(w).join())).size === drawn.length);
  const W = WEAPONS; check("AK settles slower and kicks harder than the M4", W.ak.rec > W.m4.rec && W.ak.pr < W.m4.pr && W.ak.vk > W.m4.vk && W.ak.rise > W.m4.rise);
  check("Deagle flips most of the pistols, USP-S flashes least", W.deagle.rise > W.glock.rise && W.deagle.rise > W.usp.rise && W.usp.fl < W.glock.fl);
  check("SMGs recover faster than rifles", W.mp9.rec < W.m4.rec && W.mp9.rec < W.ak.rec); }
{ const reset = (w, n) => { let x = n, t = 0; while (x > 0) { x *= Math.exp(-DT * 4.06 / WEAPONS[w].rec); if (x < .5) x = 0; t += DT; } return t; };
  const b = reset("ak", 3), f = reset("ak", 29);
  check("AK tap burst needs a pause, full spray resets in rec", b > .15 && b < .3 && Math.abs(f - WEAPONS.ak.rec) < .05, `3 shots ${b.toFixed(2)} s, 30 shots ${f.toFixed(2)} s`); }
/* the whole gun, tick by tick as the game runs it (audit 2026-11-23): the checks above tested the pattern table and the
   recovery curve apart, and passed while a held spray never left the pattern's first entries and the AK fired 549 a
   minute. Here the trigger is held through weapon() one tick at a time, as the server and the page do */
{ const hold = (w, n) => { const s = grounded(); equip(s, w); let t = 1; const at = [], kick = [];
    for (let i = 0; i < 64 * 8 && at.length < n; i++) { t += DT; if (weapon(s, cmd({ fire: true }), t, i)) { at.push(t); kick.push([s.punchX / DEG, s.punchY / DEG]); } }
    return { s, at, kick, rpm: 60 * (at.length - 1) / (at[at.length - 1] - at[0]) }; };
  for (const w of ["ak", "m4", "mp9"]) { const r = hold(w, 30), want = 60 / WEAPONS[w].rate;
    check(`${w} held fires at its listed rate`, Math.abs(r.rpm - want) / want < .01, `${r.rpm.toFixed(0)} a minute, listed ${want.toFixed(0)}`); }
  for (const w of ["ak", "m4"]) { const r = hold(w, 30), P = WEAPONS[w].spray, last = r.kick[29], end = P[P.length - 1];
    check(`a held ${w} spray walks its whole pattern`, Math.abs(last[0] - end[0]) < 1e-6 && Math.abs(last[1] - end[1]) < 1e-6 && r.kick.every((k, i) => Math.abs(k[1] - P[Math.min(i, P.length - 1)][1]) < 1e-6),
      `shot 30 kicks ${last[1].toFixed(2)} deg up, the pattern ends at ${end[1]}`); }
  { const bad = [];   // every other automatic gun with a pattern, through its whole magazine (a silenced one kicks its share)
    for (const [w, W0] of Object.entries(WEAPONS)) { if (!W0.spray || W0.auto === false || w === "ak" || w === "m4") continue;
      const n = Math.min(W0.mag, W0.spray.length), r = hold(w, n), kk = silOn(r.s) ? W0.silencer.kick : 1, P = W0.spray;
      const off = r.kick.length < n ? 1 : Math.max(...r.kick.map((k, i) => Math.hypot(k[0] - P[i][0] * kk, k[1] - P[i][1] * kk)));
      if (off > 1e-6) bad.push(`${w} ${r.kick.length}/${n} shots, ${off.toFixed(3)} deg off`); }
    check("every other automatic gun's held spray walks its own pattern", !bad.length, bad.join("; ") || "galil, famas, m4a1s, sg553, aug, mp9, mac10, mp7, ump, p90, cz75, negev"); }
  { const s = grounded(); equip(s, "ak"); let t = 1, n = 0;
    for (let i = 0; i < 64 && n < 3; i++) { t += DT; if (weapon(s, cmd({ fire: true }), t, i)) n++; }
    for (let i = 0; i < Math.round(.2 / DT); i++) { t += DT; weapon(s, cmd(), t, 0); }
    const early = s.spray; for (let i = 0; i < Math.round(.15 / DT); i++) { t += DT; weapon(s, cmd(), t, 0); }
    check("AK bursts: 0.2 s apart they climb, 0.35 s apart they start the pattern again", early > 0 && s.spray === 0, `index ${early.toFixed(2)} after 0.2 s, ${s.spray.toFixed(2)} after 0.35 s`); } }
/* CS's walk (audit 2026-11-23): steps up to 18 units and walkable slopes at full speed, rough floors keep you on the
   ground, a ledge drops you, a drop out of the world stops you, the bunny hop and the counter-strafe are unchanged */
{ const box = (x, y, z, sx, sy, sz) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); return g; }, base = () => box(0, -.5, 0, 400, 1, 400);
  const run = (w, n, f = 1, start = [0, 0, 0]) => { const s = newPlayer(); equip(s, "ak"); s.pos.set(...start); for (let i = 0; i < 10; i++) move(w, s, cmd()); const out = { s, air: 0, minV: 1e9, top: -9 };
    for (let i = 0; i < n; i++) { move(w, s, cmd({ f })); if (!s.onGround) out.air++; if (i > 40) out.minV = Math.min(out.minV, Math.hypot(s.vel.x, s.vel.z) / U); out.top = Math.max(out.top, s.pos.y); } return out; };
  const step = h => run(new World([base(), box(0, h / 2, -13, 6, h, 20)]), 110);
  const s18 = step(18 * U), s22 = step(22 * U);
  check("an 18 unit step is walked up at full speed, 22 units is not", s18.top > 18 * U - .01 && s18.minV > 210 && s22.top < .05, `18u: top ${s18.top.toFixed(2)} m, slowest ${s18.minV.toFixed(0)} u/s; 22u: top ${s22.top.toFixed(2)} m`);
  const ramp = deg => { const g = new THREE.BoxGeometry(6, .4, 30); g.translate(0, -.2, -15); g.rotateX(deg * DEG); g.translate(0, 0, -2); return run(new World([base(), g]), 150); };
  const r30 = ramp(30), r50 = ramp(50);
  check("a 30 degree ramp at full speed, a 50 degree one not walkable", r30.minV > 210 && r30.air === 0 && r50.top < 1.5, `30: slowest ${r30.minV.toFixed(0)} u/s, ${r30.air} ticks off the ground; 50: up to ${r50.top.toFixed(2)} m`);
  const parts = [base()]; for (let z = -2; z > -40; z -= .5) parts.push(box(0, .02, z, 6, .04, .1));
  const rough = run(new World(parts), 200);
  check("4 cm ridges every half metre: never off the ground, full speed", rough.air === 0 && rough.minV > 210, `${rough.air} ticks in the air, slowest ${rough.minV.toFixed(0)} u/s`);
  const ledge = run(new World([base(), box(0, .5, 10, 6, 1, 20)]), 120, 1, [0, 1, 5]);
  check("walking off a 1 m ledge falls and lands", ledge.air > 5 && ledge.s.onGround && Math.abs(ledge.s.pos.y) < .01, `${ledge.air} ticks in the air, y ${ledge.s.pos.y.toFixed(2)}`);
  const cliff = run(new World([box(0, -.5, 10, 6, 1, 20)]), 200, 1, [0, 0, 5]);
  check("a drop out of the world stops you at its edge", cliff.air === 0 && cliff.s.pos.y > -.01 && cliff.s.pos.z > -.45, `z ${cliff.s.pos.z.toFixed(2)}, y ${cliff.s.pos.y.toFixed(2)}`);
  const flat = new World([base()]);
  { const s = newPlayer(); equip(s, "ak"); for (let i = 0; i < 10; i++) move(flat, s, cmd()); for (let i = 0; i < 128; i++) move(flat, s, cmd({ s: 1 })); let n = 0; while (Math.hypot(s.vel.x, s.vel.z) / U > 215 * .34 && n < 64) { move(flat, s, cmd({ s: -1 })); n++; }
    check("counter-strafe to accurate in 5 ticks (78 ms), as Source", n === 5, `${n} ticks`); }
  { const s = newPlayer(); equip(s, "ak"); for (let i = 0; i < 10; i++) move(flat, s, cmd()); const y0 = s.pos.y; let top = y0; move(flat, s, cmd({ jump: true })); for (let i = 0; i < 64 && !s.onGround; i++) { move(flat, s, cmd()); top = Math.max(top, s.pos.y); }
    check("a jump rises 54-56 units", (top - y0) / U > 54 && (top - y0) / U < 56, `${((top - y0) / U).toFixed(1)} u`); }
  { const ramps = new World([base(), (() => { const g = new THREE.BoxGeometry(6, .4, 30); g.translate(0, -.2, -15); g.rotateX(20 * DEG); g.translate(0, 0, -2); return g; })(), box(0, .2, -40, 6, .4, 4)]);
    const a = newPlayer(); equip(a, "ak"); for (let i = 0; i < 10; i++) move(ramps, a, cmd()); const b = copyPlayer(newPlayer(), a); let worst = 0;
    for (let i = 0; i < 200; i++) { const c = cmd({ f: 1, s: i % 40 < 20 ? 1 : 0, jump: i % 50 === 0, yaw: i * .004 }); move(ramps, a, c); if (i % 7 === 0) copyPlayer(b, a); else move(ramps, b, c); worst = Math.max(worst, a.pos.distanceTo(b.pos)); }
    check("a replay from any tick lands where the original did (prediction stays exact)", worst < 1e-9, `${worst.toExponential(1)} m`); } }
// the weapon profiles (2026-11-29): reload phases and cancel, the silencer, landing spread, tap and spray recovery, headshots
{ const s = grounded(); equip(s, "ak"); s.mag = 5; let t = 10; const R0 = WEAPONS.ak.reload, P = WEAPONS.ak.phases;
  weapon(s, cmd({ reload: true }), t, 0); const end = s.reloadAt, upTo = f => { while (t < end - R0 + R0 * f) weapon(s, cmd(), t += DT, 0); };
  upTo(P.in - .05); const before = s.mag; upTo(P.in + .02); const seated = s.mag, blocked = !weapon(s, cmd({ fire: true }), t += DT, 1);
  check("a reload's magazine counts when it seats, the gun fires when the bolt is home", before === 5 && seated === 30 && blocked && s.reloadAt > 0, `${before} -> ${seated} at ${Math.round(P.in * 100)}% of ${R0} s`);
  weapon(s, cmd({ slot: "s" }), t += DT, 0);
  check("switching after the magazine seats keeps it (CS's reload cancel)", s.reloadAt === 0 && s.pa[0] === 30, `primary holds ${s.pa[0]} + ${s.pa[1]}`);
  const s2 = grounded(); equip(s2, "ak"); s2.mag = 5; let t2 = 10; weapon(s2, cmd({ reload: true }), t2, 0); for (let i = 0; i < 20; i++) weapon(s2, cmd(), t2 += DT, 0);
  weapon(s2, cmd({ slot: "s" }), t2 += DT, 0);
  check("switching before it seats keeps the old magazine", s2.pa[0] === 5 && s2.pa[1] === 90, `primary ${s2.pa[0]} + ${s2.pa[1]}`); }
{ const make = id => { const x = grounded(); equip(x, id); return x; };
  check("the Maverick comes without its silencer, the USP-S and M4A1-S with", !silOn(make("m4")) && silOn(make("usp")) && silOn(make("m4a1s")));
  const s = make("m4"); let t = 10, during = 0; weapon(s, cmd({ zoom: true }), t += DT, 0); const until = s.silAt;
  while (t < until - DT) if (weapon(s, cmd({ fire: true, zoom: true }), t += DT, 0)) during++;
  for (let i = 0; i < 4; i++) weapon(s, cmd(), t += DT, 0);
  check("right click screws the silencer on in its time, no shot meanwhile", silOn(s) && during === 0 && Math.abs(until - (10 + DT) - WEAPONS.m4.silencer.attach) < 1e-9, `${WEAPONS.m4.silencer.attach} s`);
  let sh = null; for (let i = 0; i < 40 && !sh; i++) sh = weapon(s, cmd({ fire: true }), t += DT, i);
  check("a silenced shot is marked (no tracer, muffled sound, its own falloff)", !!sh && sh.sil === true);
  const d0 = damageFor(WEAPONS.m4, "body", 40, false), d1 = damageFor(WEAPONS.m4, "body", 40, true);
  check("the Maverick's silencer costs damage at range", d1 < d0, `${d0.toFixed(1)} -> ${d1.toFixed(1)} at 40 m`);
  const on = make("m4"); on.pflip = "m4"; const r = inaccuracy(on) / inaccuracy(make("m4"));
  check("the silencer steadies the Maverick at rest", Math.abs(r - WEAPONS.m4.silencer.spread) < 1e-9, `x${r.toFixed(2)}`);
  const s3 = make("m4"); let t3 = 10; weapon(s3, cmd({ zoom: true }), t3 += DT, 0); for (let i = 0; i < 30; i++) weapon(s3, cmd(), t3 += DT, 0);
  weapon(s3, cmd({ slot: "s" }), t3 += DT, 0); weapon(s3, cmd({ slot: "p" }), t3 += DT, 0); for (let i = 0; i < 200; i++) weapon(s3, cmd(), t3 += DT, 0);
  check("switching away half way leaves the silencer as it was", !silOn(s3) && s3.silAt === 0); }
{ const s = grounded(); equip(s, "ak"); s.acc = 0; move(W, s, cmd({ jump: true })); for (let i = 0; i < 200 && !s.onGround; i++) move(W, s, cmd());
  check("a landing adds the gun's landing spread", s.acc > WEAPONS.ak.land * .7 && s.acc < WEAPONS.ak.land * 1.6, `${s.acc.toFixed(2)} deg (the AK's land ${WEAPONS.ak.land})`); }
{ const settle = n => { const s = grounded(); equip(s, "ak"); let t = 10, k = 0; for (let i = 0; i < 400 && k < n; i++) if (weapon(s, cmd({ fire: true }), t += DT, i)) k++;
    let q = 0; while (s.spray > 0 && q < 600) { weapon(s, cmd(), t += DT, 0); q++; } return q * DT; };
  const tap = settle(3), spray = settle(30);
  check("a tap settles on recoverTap, a full spray on recoverSpray", tap < .3 && spray > .5 && spray < .8, `3 shots ${tap.toFixed(2)} s, 30 shots ${spray.toFixed(2)} s`); }
{ const helm = () => ({ armor: 100, helmet: true }), akH = d => armour(helm(), WEAPONS.ak, "head", damageFor(WEAPONS.ak, "head", d));
  check("the AK kills with one headshot through a helmet, near and at 100 m", akH(0) >= 100 && akH(100) >= 100, `${akH(0)} at the muzzle, ${akH(100)} at 100 m`);
  const v = helm(), h = armour(v, WEAPONS.m4, "head", damageFor(WEAPONS.m4, "head", 5)), b = armour(v, WEAPONS.m4, "body", damageFor(WEAPONS.m4, "body", 5));
  check("the Maverick needs a head and a body shot through a helmet", h < 100 && h + b >= 100, `${h} + ${b}`); }
console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0);

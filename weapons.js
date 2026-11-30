/* Weapon profiles (2026-11-29): one data-driven record per weapon, read by the shared simulation (server and page alike),
   the viewmodel, the effects and the sound. Every gun is described in five parts:

     ballistics  what a bullet does and what the gun holds: damage, head multiplier, armour ratio, falloff, wall
                 penetration, rounds a minute, magazine, reserve, the reload split into its phases, deploy, mobility, tagging
     spread      inaccuracy in degrees: standing, crouched, added at a full run, in the air, on landing, and the spray's own
                 build-up (fire, cap, decay)
     recoil      the deterministic spray pattern (degrees of view kick per shot, [x right, y up]) and how fast it recovers
                 after a tap and after a spray
     feel        the viewmodel and camera: weight, kick and its spring, climb, twist, FOV punch, screen shake, walk bob
     audio       the recorded clip (hybrid) and the synthesized voice: crack, body, punch, ring, tail
     visuals     muzzle flash shape, size, life and light; tracer every Nth round; the case it throws; the muzzle's reach
     silencer    (optional) right click screws it on or off: its times and what it changes while on

   UNITS: damage in health points; armorPen is CS's armour ratio (health takes damage x armorPen / 2 on a covered hit);
   rangeMod multiplies damage per 500 Source units of distance (1 unit = 2.54 cm); wallPen is the thickest wall in metres
   a bullet passes; speed in Source units a second (mobility); tag 0..1 how much a hit slows its target; fire "auto" re-fires while held (snipers and shotguns too, when the bolt or pump is back), "semi" one shot a click, burst { gap, rest, spread } adds a right-click three-round burst; spread in
   degrees; recoverTap / recoverSpray in seconds for a burst / a full spray to settle; reload phases as shares of the
   reload time (out: the magazine leaves, in: the new one seats and the ammunition counts, bolt: ready to fire; switching
   weapons before "in" keeps the old magazine, after it keeps the new one and skips the rest, as in CS).

   ADDING A GUN: copy TEMPLATE below, pick its class (the class fills every value you leave out), give it a name, its
   numbers and a pattern; add it at the END of PROFILES (the order is the id on the wire). */

/* ── spray patterns: degrees of view kick per shot, [right, up]. Hand-made 2026-11-23 for the AK, M4 and AUG, before
   that for the Glock, USP-S, Deagle, MP9 and Negev; hand-made 2026-11-30 for the other twelve (they were scaled copies
   of the nearest one until then). Each gun's character: how high it climbs and how fast, how wide it sweeps, which way
   first, how long its magazine runs (a held spray stays on the last entry) ─────────────────────────────────────────── */
const sc = (P, kx, ky) => P.map(([x, y]) => [+(x * kx).toFixed(3), +(y * ky).toFixed(3)]);
/* AK: four tight shots (a tap burst stays on the head), a hard straight climb to shot 10, then the T: uneven sweeps
   left, right, left, each a different length, the climb nearly flat */
export const P_AK = [[0,0],[.05,.3],[0,.8],[-.1,1.5],[.05,2.4],[.2,3.4],[.1,4.4],[-.15,5.2],[-.35,5.8],[-.2,6.2],
  [-.9,6.4],[-1.7,6.55],[-2.3,6.6],[-2.5,6.7],[-2.1,6.8],[-1.2,6.85],[0,6.9],[1.1,7.0],[2.0,7.05],[2.7,7.1],[2.9,7.15],
  [2.4,7.2],[1.3,7.3],[.1,7.35],[-1.0,7.4],[-1.9,7.45],[-2.2,7.5],[-1.6,7.55],[-.6,7.6],[.4,7.65]];
/* M4 (Maverick): a lower climb, swings right first, slower and narrower sweeps */
export const P_M4 = [[0,0],[0,.25],[.05,.65],[0,1.2],[-.05,1.85],[0,2.6],[.1,3.3],[.15,3.9],[.25,4.35],[.5,4.7],[.9,4.95],
  [1.3,5.1],[1.5,5.2],[1.4,5.3],[1.0,5.35],[.4,5.4],[-.3,5.45],[-.9,5.5],[-1.3,5.55],[-1.4,5.6],[-1.2,5.65],[-.7,5.7],
  [-.1,5.75],[.5,5.8],[1.0,5.85],[1.2,5.9],[1.0,5.95],[.5,6.0],[-.1,6.05],[-.6,6.1]];
const P_AUG = [[0,0],[0,.35],[-.05,.85],[-.1,1.45],[-.2,2.05],[-.3,2.6],[-.35,3.05],[-.3,3.4],[-.1,3.65],[.2,3.85],[.5,4.0],
  [.75,4.1],[.85,4.2],[.7,4.25],[.35,4.3],[-.1,4.35],[-.5,4.4],[-.8,4.45],[-.85,4.5],[-.6,4.55],[-.2,4.6],[.25,4.65],[.6,4.7],
  [.8,4.75],[.7,4.8],[.35,4.85],[-.05,4.9],[-.4,4.95],[-.6,5.0],[-.5,5.05]];
const P_GLOCK = [[0,0],[0,.7],[.1,1.3],[-.1,1.8],[.15,2.2],[-.1,2.5],[.1,2.7]];
const P_USP = [[0,0],[0,.8],[-.1,1.5],[.1,2.1],[-.1,2.6],[.1,3.0]];
const P_DEAGLE = [[0,0],[0,2.2],[.3,4.0],[-.3,5.4],[.3,6.4]];
const P_MP9 = [[0,0],[0,.35],[.05,.8],[.1,1.3],[0,1.8],[-.15,2.25],[-.3,2.6],[-.2,2.9],[.1,3.1],[.4,3.25],[.6,3.35],[.5,3.45],[.2,3.5],
  [-.2,3.55],[-.5,3.6],[-.6,3.65],[-.4,3.7],[0,3.75],[.4,3.8],[.6,3.85],[.5,3.9],[.1,3.95],[-.3,4.0],[-.5,4.05],[-.4,4.1],[0,4.15],[.3,4.2],
  [.5,4.25],[.4,4.3],[.1,4.35]];
const P_NEGEV = [[0,0],[0,.9],[.3,1.9],[-.2,2.9],[.5,3.8],[-.4,4.4],[.3,4.7],[-.2,4.6],[.1,4.2],[0,3.6],[.1,3.0],[-.1,2.5],[.05,2.1],[0,1.9]];   // wild, then a tight line
/* GALIL AR (35 rounds): the AK's cheaper cousin. A softer start, the climb eases off by shot 10 (5 degrees, the AK's
   is 6.2), then swings RIGHT first, back left and right again, each sweep shorter than the AK's */
const P_GALIL = [[0,0],[-.05,.3],[.05,.75],[-.05,1.35],[-.15,2.05],[-.25,2.8],[-.2,3.5],[-.05,4.1],[.2,4.6],[.45,5.0],
  [.9,5.25],[1.4,5.45],[1.75,5.6],[1.9,5.72],[1.7,5.82],[1.2,5.9],[.5,5.97],[-.3,6.03],[-1.0,6.08],[-1.5,6.13],
  [-1.75,6.17],[-1.7,6.21],[-1.3,6.25],[-.7,6.29],[0,6.33],[.6,6.37],[1.0,6.41],[1.15,6.45],[1.0,6.49],[.6,6.53],
  [.1,6.57],[-.4,6.61],[-.8,6.65],[-.95,6.69],[-.8,6.73]];
/* FAMAS (25 rounds, three-round bursts on right click): a gentle start that keeps a burst on the head, a lean right
   while it climbs, then a hook LEFT at shot 10 and a quick zig-zag; the shortest magazine of the rifles */
const P_FAMAS = [[0,0],[.05,.25],[.1,.65],[.05,1.15],[.15,1.75],[.3,2.4],[.35,3.0],[.2,3.5],[-.1,3.9],[-.5,4.2],
  [-.9,4.42],[-1.15,4.6],[-1.1,4.75],[-.75,4.88],[-.25,5.0],[.3,5.1],[.8,5.2],[1.1,5.28],[1.05,5.36],[.7,5.44],
  [.2,5.5],[-.3,5.56],[-.65,5.62],[-.75,5.68],[-.5,5.74]];
/* M4A1-S (20 rounds), as it kicks with its silencer on: the most controllable rifle. Nearly straight up for eight
   shots, a small hook left, a slow drift right to the end of its short magazine */
const P_M4S = [[0,0],[0,.2],[-.05,.55],[0,1.0],[-.05,1.5],[-.1,2.05],[-.05,2.6],[.05,3.1],[-.1,3.5],[-.35,3.8],
  [-.6,4.0],[-.75,4.15],[-.7,4.27],[-.45,4.37],[-.1,4.45],[.25,4.52],[.5,4.58],[.6,4.63],[.5,4.68],[.3,4.72]];
/* SG 553 (30 rounds, a scope): the climb leans LEFT from the first shots and keeps leaning, a long sweep further left,
   then right and back; more than the AUG, less than the AK */
const P_SG = [[0,0],[-.05,.3],[-.1,.75],[-.15,1.35],[-.25,2.05],[-.35,2.75],[-.45,3.4],[-.55,3.95],[-.7,4.4],[-.9,4.75],
  [-1.2,5.0],[-1.5,5.2],[-1.65,5.35],[-1.55,5.48],[-1.15,5.58],[-.55,5.67],[.1,5.75],[.7,5.82],[1.15,5.88],[1.35,5.94],
  [1.2,6.0],[.8,6.05],[.25,6.1],[-.3,6.15],[-.75,6.2],[-.95,6.24],[-.85,6.28],[-.5,6.32],[-.05,6.36],[.35,6.4]];
/* MAC-10 (30 rounds, 800 a minute): a low climb that flattens early (3.1 degrees at shot 10) but the widest sweeps of
   the SMGs, right first; it sprays sideways more than up */
const P_MAC10 = [[0,0],[.05,.3],[.15,.7],[.3,1.15],[.45,1.6],[.5,2.0],[.35,2.35],[.05,2.65],[-.35,2.9],[-.75,3.1],
  [-1.05,3.25],[-1.15,3.38],[-.95,3.5],[-.5,3.6],[.1,3.7],[.7,3.78],[1.15,3.86],[1.3,3.93],[1.1,4.0],[.6,4.06],
  [0,4.12],[-.6,4.18],[-1.0,4.24],[-1.1,4.3],[-.85,4.35],[-.35,4.4],[.25,4.45],[.75,4.5],[.95,4.55],[.8,4.6]];
/* MP7 (30 rounds): steady and narrow, a slight lean right while it climbs, then small even sweeps */
const P_MP7 = [[0,0],[0,.3],[.05,.7],[.1,1.15],[.2,1.6],[.3,2.05],[.35,2.45],[.3,2.8],[.15,3.1],[-.1,3.35],
  [-.35,3.55],[-.55,3.7],[-.6,3.82],[-.45,3.92],[-.15,4.0],[.2,4.08],[.5,4.15],[.65,4.22],[.6,4.28],[.35,4.34],
  [0,4.4],[-.35,4.45],[-.55,4.5],[-.55,4.55],[-.35,4.6],[-.05,4.64],[.25,4.68],[.45,4.72],[.45,4.76],[.25,4.8]];
/* UMP-45 (25 rounds of .45): the heaviest kick of the SMGs, a quick high climb leaning left, then a wide swing right
   and back */
const P_UMP = [[0,0],[-.05,.4],[-.1,.9],[-.05,1.45],[-.2,2.0],[-.35,2.55],[-.5,3.05],[-.55,3.5],[-.4,3.9],[-.1,4.2],
  [.3,4.45],[.75,4.65],[1.05,4.8],[1.1,4.93],[.85,5.05],[.35,5.15],[-.25,5.25],[-.8,5.33],[-1.1,5.41],[-1.1,5.48],
  [-.75,5.55],[-.2,5.61],[.35,5.67],[.75,5.73],[.85,5.78]];
/* P90 (50 rounds): a small kick a shot but a long magazine. A slow climb for 15 shots, then lazy wide drifts left,
   right, left that never stop: the second half of a spray wanders more than it climbs */
const P_P90 = [[0,0],[0,.25],[.05,.55],[.05,.9],[.1,1.25],[.1,1.6],[.05,1.9],[0,2.2],[-.1,2.45],[-.2,2.7],
  [-.35,2.9],[-.5,3.08],[-.65,3.24],[-.75,3.38],[-.8,3.5],[-.75,3.6],[-.6,3.69],[-.4,3.77],[-.15,3.84],[.1,3.9],
  [.35,3.96],[.55,4.01],[.7,4.06],[.78,4.1],[.8,4.14],[.72,4.18],[.55,4.22],[.3,4.25],[.05,4.28],[-.2,4.31],
  [-.42,4.34],[-.58,4.37],[-.65,4.4],[-.62,4.42],[-.5,4.44],[-.3,4.46],[-.05,4.48],[.2,4.5],[.42,4.52],[.58,4.54],
  [.64,4.56],[.6,4.58],[.45,4.6],[.25,4.61],[0,4.62],[-.22,4.63],[-.38,4.64],[-.45,4.65],[-.4,4.66],[-.25,4.67]];
/* the pistols, for clicks faster than they settle. P250 (13): a firm kick, a zig-zag that leans right */
const P_P250 = [[0,0],[0,.85],[.15,1.6],[-.05,2.25],[.25,2.8],[0,3.25],[.3,3.6],[.05,3.9],[.35,4.15],[.1,4.35],[.4,4.5],[.15,4.62],[.4,4.72]];
/* Five-SeveN (20): a light kick, a slow climb that drifts left */
const P_57 = [[0,0],[0,.65],[-.1,1.2],[0,1.7],[-.2,2.15],[-.1,2.5],[-.3,2.8],[-.15,3.05],[-.35,3.25],[-.2,3.42],
  [-.4,3.56],[-.25,3.68],[-.42,3.78],[-.28,3.86],[-.44,3.93],[-.3,3.99],[-.45,4.04],[-.32,4.08],[-.46,4.12],[-.34,4.15]];
/* Tec-9 (18): spammed fast, so it jumps side to side, a little more each time, leaning left */
const P_TEC9 = [[0,0],[0,.8],[-.2,1.5],[.1,2.1],[-.3,2.6],[.15,3.05],[-.35,3.4],[.2,3.7],[-.4,3.95],[.15,4.15],
  [-.45,4.3],[.1,4.42],[-.5,4.52],[.05,4.6],[-.5,4.66],[0,4.7],[-.45,4.74],[.05,4.77]];
/* CZ75-Auto (12, automatic): climbs fast and high for an automatic pistol, then wanders left */
const P_CZ = [[0,0],[0,.8],[.1,1.65],[-.05,2.45],[.2,3.2],[0,3.85],[.3,4.4],[.1,4.85],[-.2,5.2],[-.5,5.45],[-.3,5.65],[.1,5.8]];
/* the suppressed USP-S and M4A1-S kick these (the silencer's kick share x the table); taken off, the table itself */
const UNSIL = 1 / .87;
export const PATTERNS = { P_AK, P_M4, P_AUG, P_GLOCK, P_USP: sc(P_USP, UNSIL, UNSIL), P_DEAGLE, P_MP9, P_NEGEV,
  P_MAC10, P_P250, P_57, P_TEC9, P_CZ, P_MP7, P_UMP, P_P90, P_GALIL, P_FAMAS, P_M4S: sc(P_M4S, UNSIL, UNSIL), P_SG };

/* ── class templates: every value a gun leaves out comes from its class ─────────────────────────────────────────────── */
const SYN = (crack, body, q, decay, punch, punchEnd, punchGain, ring, ringGain, pink, tail, gain) => ({ crack, body: [body, q], decay, punch: [punch, punchEnd, punchGain], ring: [ring, ringGain], pink, tail, gain });
const SUPPRESSED = { crack: .2, body: [560, 1.3], decay: .07, punch: [95, 50, .35], ring: [0, 0], pink: .2, tail: .08, gain: .55, chirp: [6800, 3000, .3], mech: .5 };
export const CLASSES = {
  pistol: { slot: "s", ballistics: { headMult: 4, fire: "semi", reload: { time: 2.2, out: .06, in: .55, bolt: .8 }, deploy: .55, speed: 240, tag: .45 },
    spread: { land: 2 }, recoil: { tapShots: 2 }, feel: { weight: .45, fovPunch: .25, shake: .05, bob: .8 },
    audio: { reload: "pistol", layer: 0, synth: SYN(.5, 1800, .9, .09, 150, 70, .5, 3600, .08, .3, .25, .8) },
    visuals: { flash: { shape: "round", size: .75, life: .035, light: .6 }, tracerEvery: 1 } },
  smg: { slot: "p", ballistics: { headMult: 4, fire: "auto", reload: { time: 2.4, out: .08, in: .55, bolt: .82 }, deploy: .8, speed: 240, tag: .45 },
    spread: { land: 2.5 }, recoil: { tapShots: 3 }, feel: { weight: .6, fovPunch: .15, shake: .04, bob: .9 },
    audio: { reload: "smg", layer: 0, synth: SYN(.55, 1600, .9, .08, 140, 70, .45, 3400, .08, .3, .22, .75) },
    visuals: { flash: { shape: "star4", size: .7, life: .035, light: .6 }, tracerEvery: 3 } },
  rifle: { slot: "p", ballistics: { headMult: 4, fire: "auto", reload: { time: 2.5, out: .08, in: .52, bolt: .82 }, deploy: .9, speed: 220, tag: .5 },
    spread: { land: 3 }, recoil: { tapShots: 3 }, feel: { weight: 1, fovPunch: .35, shake: .1, bob: 1 },
    audio: { reload: "rifle", layer: 0, synth: SYN(.8, 1100, .8, .14, 110, 50, .8, 2800, .12, .4, .35, 1) },
    visuals: { flash: { shape: "star5", size: 1, life: .045, light: .9 }, tracerEvery: 3 } },
  sniper: { slot: "p", ballistics: { headMult: 4, fire: "auto", reload: { time: 3.7, out: .08, in: .45, bolt: .84 }, deploy: 1.1, speed: 220, tag: .55, unzoom: true },
    spread: { land: 8 }, recoil: { tapShots: 1 }, feel: { weight: 1.4, fovPunch: 2, shake: .5, bob: 1.15 },
    audio: { reload: "sniper", layer: 0, synth: SYN(1, 800, .7, .3, 80, 32, 1.2, 2000, .1, .6, .6, 1.3) },
    visuals: { flash: { shape: "cone", size: 1.4, life: .07, light: 1.6 }, tracerEvery: 1 } },
  shotgun: { slot: "p", ballistics: { headMult: 4, fire: "auto", deploy: .9, speed: 220, tag: .5 },
    spread: { land: 3 }, recoil: { tapShots: 1 }, feel: { weight: 1.2, fovPunch: .8, shake: .3, bob: 1.1 },
    audio: { reload: "shotgun", layer: 0, synth: SYN(.3, 700, .6, .3, 70, 35, 1.3, 1800, .06, .7, .5, 1.3) },
    visuals: { flash: { shape: "burst", size: 1.4, life: .075, light: 1.3 }, tracerEvery: 1 } },
  heavy: { slot: "p", ballistics: { headMult: 4, fire: "auto", reload: { time: 5.7, out: .15, in: .6, bolt: .85 }, deploy: 1.1, speed: 150, tag: .55 },
    spread: { land: 5 }, recoil: { tapShots: 4 }, feel: { weight: 1.6, fovPunch: .3, shake: .15, bob: 1.25 },
    audio: { reload: "heavy", layer: 0, synth: SYN(.8, 1000, .8, .13, 100, 48, .9, 2600, .12, .45, .4, 1.05) },
    visuals: { flash: { shape: "star5", size: 1.1, life: .05, light: 1 }, tracerEvery: 2 } },
  melee: { slot: "k", ballistics: { fire: "semi", deploy: .4, speed: 250, tag: .3 }, feel: { weight: .3, bob: .7 }, visuals: { flash: null, tracerEvery: 0 } },
  taser: { slot: "k", ballistics: { fire: "semi", deploy: .9, speed: 245, tag: .6 }, feel: { weight: .4, bob: .8 }, audio: { synth: SYN(.2, 4000, 2, .2, 0, 0, 0, 6000, .3, 0, .1, .5) }, visuals: { flash: { shape: "puff", size: .5, life: .02, light: .3 }, tracerEvery: 0 } },
  grenade: { slot: "g", ballistics: { deploy: .5, speed: 245 }, feel: { weight: .3, bob: .7 } },
  bomb: { slot: "c", ballistics: { deploy: .4, speed: 250 }, feel: { weight: .5, bob: .8 } }
};
/* a new gun: every field it can have, with what each does. Copy, rename, fill in, add at the end of PROFILES */
export const TEMPLATE = {
  name: "New SMG", cls: "smg", side: "both",
  ballistics: { damage: 27, headMult: 4, armorPen: 1.2, rangeMod: .85, wallPen: .12, rpm: 800, mag: 30, reserve: 120,
    reload: { time: 2.3, out: .08, in: .55, bolt: .82 }, deploy: .8, speed: 235, tag: .45, fire: "auto" },   // burst: { gap: .055, rest: .4, spread: 1.6 } for a burst toggle
  spread: { stand: .55, crouch: .4, run: 1.7, jump: 6, land: 2.5, fire: .5, fireMax: 2.3, decay: .1 },
  recoil: { pattern: "P_MP9", recoverTap: .21, recoverSpray: .28, tapShots: 3, punchReturn: 13 },
  feel: { weight: .6, kick: .6, kickReturn: 19, rise: .035, roll: .02, fovPunch: .15, shake: .04, bob: .9 },
  audio: { clip: ["smg_9", 1.05], reload: "smg", layer: 0 },
  visuals: { flash: { shape: "star4", size: .7, life: .035, light: .6 }, tracerEvery: 3, case: "p9", muzzle: .34 }
};

/* ── the roster, in wire order (WIDS: never reorder, only append) ───────────────────────────────────────────────────── */
export const PROFILES = {
  knife: { name: "Knife", cls: "melee", side: "both",
    ballistics: { damage: { head: 55, body: 40, stomach: 40, leg: 30 }, armorPen: 1.7, reach: 1.7, rpm: 150 },
    visuals: { muzzle: .22 } },

  /* GLOCK-18: Ember's spawn pistol. Light, quick, many rounds; right click toggles three-round bursts (more spread) */
  glock: { name: "Glock-18", cls: "pistol", side: "ember",
    ballistics: { damage: 30, headMult: 4, armorPen: .94, rangeMod: .85, wallPen: .15, rpm: 400, mag: 20, reserve: 120,
      reload: { time: 2.27, out: .06, in: .55, bolt: .8 }, deploy: .55, speed: 240, tag: .4, fire: "semi", burst: { gap: .055, rest: .5, spread: 1.6 } },
    spread: { stand: .42, crouch: .3, run: 2, jump: 4, land: 2, fire: .9, fireMax: 3, decay: .2 },
    recoil: { pattern: "P_GLOCK", recoverTap: .2, recoverSpray: .28, tapShots: 2, punchReturn: 14 },
    feel: { weight: .4, kick: .8, kickReturn: 17, rise: .1, roll: .03, fovPunch: .2, shake: .04, bob: .8 },
    audio: { clip: ["glock", 1], reload: "pistol", layer: .1, synth: SYN(.5, 2000, .9, .08, 160, 80, .45, 3800, .08, .3, .24, .8) },
    visuals: { flash: { shape: "round", size: .7, life: .035, light: .55 }, tracerEvery: 1, case: "p9", muzzle: .19 } },

  /* USP-S: Atlas's spawn pistol. Silenced by default (quiet, no tracer, tighter); right click unscrews it: louder, a
     visible flash and tracer, more spread and kick, and a little more reach */
  usp: { name: "USP-S", cls: "pistol", side: "atlas",
    ballistics: { damage: 35, headMult: 4, armorPen: 1.01, rangeMod: .87, wallPen: .18, rpm: 352.9, mag: 12, reserve: 24,
      reload: { time: 2.17, out: .06, in: .55, bolt: .8 }, deploy: .55, speed: 240, tag: .4, fire: "semi" },
    spread: { stand: .375, crouch: .25, run: 2.2, jump: 4, land: 2, fire: 1.0, fireMax: 3, decay: .22 },
    recoil: { pattern: "P_USP", recoverTap: .22, recoverSpray: .3, tapShots: 2, punchReturn: 13 },
    feel: { weight: .45, kick: .75, kickReturn: 15, rise: .1, roll: .02, fovPunch: .2, shake: .04, bob: .8 },
    audio: { clip: ["pistol_380", .92], reload: "pistol", layer: .1, synth: SYN(.6, 1500, .85, .1, 130, 60, .6, 3200, .1, .35, .28, .85) },
    visuals: { flash: { shape: "round", size: .75, life: .035, light: .6 }, tracerEvery: 1, case: "p45", muzzle: .33 },
    silencer: { on: true, attach: 1.6, detach: 1.3, spread: .8, kick: .87, rangeMod: .91, clip: ["usp", 1],
      flash: { shape: "puff", size: .35, life: .012, light: 0 }, synth: { ...SUPPRESSED, body: [640, 1.25], gain: .45, chirp: [6000, 2800, .25], mech: .6 } } },

  /* DESERT EAGLE: the hand cannon. One headshot kills through a helmet; slow, a big flip, slow to come down */
  deagle: { name: "Desert Eagle", cls: "pistol", side: "both",
    ballistics: { damage: 63, headMult: 4, armorPen: 1.864, rangeMod: .81, wallPen: .25, rpm: 266.7, mag: 7, reserve: 35,
      reload: { time: 2.2, out: .06, in: .55, bolt: .8 }, deploy: .7, speed: 230, tag: .6, fire: "semi" },
    spread: { stand: .5, crouch: .35, run: 5, jump: 7, land: 6, fire: 2.4, fireMax: 5, decay: .4 },
    recoil: { pattern: "P_DEAGLE", recoverTap: .45, recoverSpray: .55, tapShots: 1, punchReturn: 6 },
    feel: { weight: .8, kick: 3, kickReturn: 7, rise: .32, roll: .08, fovPunch: 1.2, shake: .35, bob: .9 },
    audio: { clip: ["deagle", 1], reload: "pistol", layer: .25, synth: SYN(.7, 900, .7, .22, 85, 38, 1.3, 2200, .15, .55, .5, 1.25) },
    visuals: { flash: { shape: "burst", size: 1.15, life: .07, light: 1.2 }, tracerEvery: 1, case: "p50", muzzle: .25 } },

  mp9: { name: "MP9", cls: "smg", side: "atlas",
    ballistics: { damage: 26, armorPen: 1.2, rangeMod: .87, wallPen: .12, rpm: 857.1, mag: 30, reserve: 120, reload: { time: 2.13 }, speed: 240, tag: .4 },
    spread: { stand: .55, crouch: .4, run: 1.6, jump: 6, fire: .5, fireMax: 2.2, decay: .1 },
    recoil: { pattern: "P_MP9", recoverTap: .21, recoverSpray: .28, punchReturn: 13 },
    feel: { kick: .6, kickReturn: 19, rise: .035, roll: .02, weight: .55, fovPunch: .12, shake: .035, bob: .9 }, audio: { clip: ["smg_9", 1.07], synth: SYN(.6, 1750, .9, .075, 150, 75, .4, 3500, .08, .3, .2, .74) }, visuals: { flash: { shape: "star4", size: .65, light: .55, life: .035 }, case: "p9", muzzle: .34 } },
  mac10: { name: "MAC-10", cls: "smg", side: "ember",
    ballistics: { damage: 29, armorPen: 1.15, rangeMod: .8, wallPen: .12, rpm: 800, mag: 30, reserve: 100, reload: { time: 2.6 }, speed: 240, tag: .4 },
    spread: { stand: .65, crouch: .45, run: 1.8, jump: 6, fire: .55, fireMax: 2.4, decay: .1 },
    recoil: { pattern: "P_MAC10", recoverTap: .22, recoverSpray: .3, punchReturn: 12 },
    feel: { kick: .7, kickReturn: 18, rise: .045, roll: -.04, weight: .55, fovPunch: .18, shake: .05, bob: .95 }, audio: { clip: ["smg_ppsh", 1.05], synth: SYN(.45, 1200, .8, .1, 115, 55, .65, 2800, .06, .4, .25, .8) }, visuals: { flash: { shape: "round", size: .95, light: .75, life: .04 }, case: "p45", muzzle: .22 } },
  nova: { name: "Nova", cls: "shotgun", side: "both",
    ballistics: { damage: 26, armorPen: 1.0, rangeMod: .7, wallPen: .1, rpm: 68.2, mag: 8, reserve: 32, reload: { shell: .5 }, deploy: .9, speed: 220, tag: .5, pellets: 9, pelletCone: 3.6 },
    spread: { stand: .8, crouch: .6, run: 2, jump: 6 },
    recoil: { kick: 3, recoverTap: .4, recoverSpray: .5, punchReturn: 6 },
    feel: { kick: 2.8, kickReturn: 7, rise: .2, roll: .04, weight: 1.25, fovPunch: .9, shake: .35, bob: 1.1 }, audio: { clip: ["shotgun_nova", 1], synth: SYN(.3, 650, .6, .32, 65, 32, 1.35, 1700, .06, .72, .55, 1.32) }, visuals: { flash: { shape: "burst", size: 1.4, light: 1.3, life: .08 }, case: "g12", muzzle: .82 } },
  p250: { name: "P250", cls: "pistol", side: "both",
    ballistics: { damage: 38, armorPen: 1.28, rangeMod: .9, wallPen: .18, rpm: 400, mag: 13, reserve: 26, reload: { time: 2.2 }, tag: .45 },
    spread: { stand: .45, crouch: .32, run: 2.2, jump: 4, fire: 1.1, fireMax: 3.4, decay: .22 },
    recoil: { pattern: "P_P250", recoverTap: .24, recoverSpray: .32, punchReturn: 12 },
    feel: { kick: 1.0, kickReturn: 15, rise: .12, roll: .03, weight: .5, fovPunch: .3, shake: .06, bob: .8 }, audio: { clip: ["pistol_9", .94], synth: SYN(.55, 1600, .85, .1, 140, 65, .6, 3300, .09, .32, .27, .85) }, visuals: { flash: { shape: "round", size: .75, light: .6, life: .04 }, case: "p9", muzzle: .19 } },
  fiveseven: { name: "Five-SeveN", cls: "pistol", side: "atlas",
    ballistics: { damage: 32, armorPen: 1.823, rangeMod: .81, wallPen: .22, rpm: 400, mag: 20, reserve: 100, reload: { time: 2.2 }, tag: .45 },
    spread: { stand: .38, crouch: .26, run: 2, jump: 4, fire: 1.0, fireMax: 3.2, decay: .2 },
    recoil: { pattern: "P_57", recoverTap: .22, recoverSpray: .3, punchReturn: 13 },
    feel: { kick: .8, kickReturn: 16, rise: .1, roll: -.02, weight: .45, fovPunch: .2, shake: .04, bob: .8 }, audio: { clip: ["pistol_380", 1.08], synth: SYN(.75, 2300, 1, .07, 170, 85, .4, 4200, .1, .25, .22, .78) }, visuals: { flash: { shape: "star4", size: .6, light: .5, life: .035 }, case: "p57", muzzle: .19 } },
  tec9: { name: "Tec-9", cls: "pistol", side: "ember",
    ballistics: { damage: 33, armorPen: 1.812, rangeMod: .81, wallPen: .22, rpm: 500, mag: 18, reserve: 90, reload: { time: 2.5 }, tag: .45 },
    spread: { stand: .55, crouch: .4, run: 1.6, jump: 4, fire: 1.1, fireMax: 3.6, decay: .18 },
    recoil: { pattern: "P_TEC9", recoverTap: .22, recoverSpray: .3, punchReturn: 12 },
    feel: { kick: .9, kickReturn: 16, rise: .11, roll: -.04, weight: .55, fovPunch: .22, shake: .05, bob: .85 }, audio: { clip: ["pistol_9", 1.1], synth: SYN(.5, 1900, .9, .08, 150, 75, .45, 3500, .07, .3, .22, .8) }, visuals: { flash: { shape: "round", size: .85, light: .65, life: .04 }, case: "p9", muzzle: .3 } },
  cz75: { name: "CZ75-Auto", cls: "pistol", side: "both",
    ballistics: { damage: 31, armorPen: 1.553, rangeMod: .85, wallPen: .2, rpm: 600, mag: 12, reserve: 12, reload: { time: 2.7 }, tag: .45, fire: "auto" },
    spread: { stand: .55, crouch: .4, run: 2.4, jump: 5, fire: 1.0, fireMax: 3.8, decay: .16 },
    recoil: { pattern: "P_CZ", recoverTap: .24, recoverSpray: .32, punchReturn: 12 },
    feel: { kick: .8, kickReturn: 17, rise: .08, roll: .03, weight: .5, fovPunch: .2, shake: .05, bob: .8 }, audio: { clip: ["pistol_380", .97], synth: SYN(.5, 1750, .9, .08, 155, 75, .5, 3600, .08, .3, .23, .8) }, visuals: { flash: { shape: "round", size: .7, light: .55, life: .04 }, case: "p9", muzzle: .19 } },
  mp7: { name: "MP7", cls: "smg", side: "both",
    ballistics: { damage: 29, armorPen: 1.25, rangeMod: .85, wallPen: .13, rpm: 750, mag: 30, reserve: 120, reload: { time: 2.4 }, speed: 220 },
    spread: { stand: .5, crouch: .36, run: 1.8, jump: 6, fire: .5, fireMax: 2.3, decay: .1 },
    recoil: { pattern: "P_MP7", recoverTap: .21, recoverSpray: .28, punchReturn: 13 },
    feel: { kick: .6, kickReturn: 19, rise: .035, roll: .02, weight: .6, fovPunch: .12, shake: .035, bob: .9 }, audio: { clip: ["smg_9", 1.13], synth: SYN(.7, 2100, 1, .07, 160, 80, .35, 4000, .1, .25, .2, .72) }, visuals: { flash: { shape: "star4", size: .55, light: .5, life: .035 }, case: "p57", muzzle: .36 } },
  ump: { name: "UMP-45", cls: "smg", side: "both",
    ballistics: { damage: 35, armorPen: 1.3, rangeMod: .75, wallPen: .14, rpm: 666.7, mag: 25, reserve: 100, reload: { time: 2.6 }, speed: 230, tag: .5 },
    spread: { stand: .6, crouch: .42, run: 2, jump: 6, fire: .6, fireMax: 2.6, decay: .11 },
    recoil: { pattern: "P_UMP", recoverTap: .25, recoverSpray: .34, punchReturn: 10 },
    feel: { kick: .9, kickReturn: 15, rise: .055, roll: -.03, weight: .7, fovPunch: .2, shake: .05, bob: .92 }, audio: { clip: ["smg_ppsh", .92], synth: SYN(.45, 1150, .8, .11, 110, 52, .7, 2700, .07, .42, .27, .82) }, visuals: { flash: { shape: "round", size: .85, light: .7, life: .045 }, case: "p45", muzzle: .3 } },
  p90: { name: "P90", cls: "smg", side: "both",
    ballistics: { damage: 26, armorPen: 1.38, rangeMod: .86, wallPen: .13, rpm: 857.1, mag: 50, reserve: 100, reload: { time: 2.9 }, speed: 230 },
    spread: { stand: .62, crouch: .45, run: 1.5, jump: 6, fire: .45, fireMax: 2.4, decay: .1 },
    recoil: { pattern: "P_P90", recoverTap: .22, recoverSpray: .3, punchReturn: 12 },
    feel: { kick: .6, kickReturn: 18, rise: .035, roll: .02, weight: .7, fovPunch: .12, shake: .035, bob: .88 }, audio: { clip: ["smg_9", 1.18], synth: SYN(.75, 2200, 1, .07, 165, 82, .4, 4100, .1, .25, .21, .74) }, visuals: { flash: { shape: "star4", size: .6, light: .5, life: .035 }, case: "p57", muzzle: .32 } },
  galil: { name: "Galil AR", cls: "rifle", side: "ember",
    ballistics: { damage: 30, armorPen: 1.55, rangeMod: .98, wallPen: .28, rpm: 666.7, mag: 35, reserve: 90, reload: { time: 2.4 }, speed: 215 },
    spread: { stand: .45, crouch: .3, run: 5.5, jump: 9, fire: 1.1, fireMax: 3, decay: .15 },
    recoil: { pattern: "P_GALIL", recoverTap: .33, recoverSpray: .44, punchReturn: 8 },
    feel: { kick: 1.3, kickReturn: 12, rise: .09, roll: .04, weight: 1.1, fovPunch: .45, shake: .15, bob: 1.02 }, audio: { clip: ["rifle_ak", 1.06], synth: SYN(.85, 950, .8, .15, 100, 45, .95, 2500, .16, .45, .37, 1.02) }, visuals: { flash: { shape: "star4", size: 1.1, light: 1, life: .05 }, case: "r556", muzzle: .8 } },
  famas: { name: "FAMAS", cls: "rifle", side: "atlas",
    ballistics: { damage: 30, armorPen: 1.4, rangeMod: .96, wallPen: .26, rpm: 666.7, mag: 25, reserve: 90, reload: { time: 3.0 }, burst: { gap: .055, rest: .35, spread: 1.6 } },
    spread: { stand: .42, crouch: .28, run: 5, jump: 9, fire: 1.0, fireMax: 2.8, decay: .14 },
    recoil: { pattern: "P_FAMAS", recoverTap: .28, recoverSpray: .38, punchReturn: 10 },
    feel: { kick: 1.0, kickReturn: 15, rise: .06, roll: -.03, weight: .9, fovPunch: .3, shake: .09, bob: .95 }, audio: { clip: ["rifle_m4", 1.07], synth: SYN(.9, 1350, .9, .12, 125, 60, .7, 3200, .13, .35, .32, .95) }, visuals: { flash: { shape: "star5", size: .9, light: .85, life: .045 }, case: "r556", muzzle: .62 } },
  /* M4A1-S: silenced like the USP-S, the same right click to take it off */
  m4a1s: { name: "M4A1-S", cls: "rifle", side: "atlas",
    ballistics: { damage: 38, armorPen: 1.4, rangeMod: .97, wallPen: .25, rpm: 600, mag: 20, reserve: 80, reload: { time: 3.0 }, speed: 225 },
    spread: { stand: .35, crouch: .225, run: 5, jump: 9, fire: .85, fireMax: 2.2, decay: .13 },
    recoil: { pattern: "P_M4S", recoverTap: .27, recoverSpray: .36, punchReturn: 11 },
    feel: { kick: .9, kickReturn: 16, rise: .055, roll: -.02, weight: .95, fovPunch: .3, shake: .08, bob: .95 }, audio: { clip: ["rifle_m4", 1.03], synth: SYN(.9, 1300, .95, .12, 120, 60, .6, 3300, .14, .35, .3, .92) }, visuals: { flash: { shape: "star5", size: .9, light: .85, life: .045 }, case: "r556", muzzle: .95 },
    silencer: { on: true, attach: 2.0, detach: 1.6, spread: .8, kick: .87, rangeMod: .99, flash: { shape: "puff", size: .4, life: .02, light: 0 }, synth: SUPPRESSED } },
  sg553: { name: "SG 553", cls: "rifle", side: "ember",
    ballistics: { damage: 30, armorPen: 2.0, rangeMod: .98, wallPen: .3, rpm: 666.7, mag: 30, reserve: 90, reload: { time: 2.8 }, speed: 210, zoom: { levels: [1, .5], speed: 150, spread: .12 } },
    spread: { stand: .4, crouch: .25, run: 5, jump: 9, fire: .95, fireMax: 2.6, decay: .14 },
    recoil: { pattern: "P_SG", recoverTap: .31, recoverSpray: .42, punchReturn: 9 },
    feel: { kick: 1.1, kickReturn: 13, rise: .07, roll: .03, weight: 1.1, fovPunch: .4, shake: .12, bob: 1.02 }, audio: { clip: ["rifle_ak", .96], synth: SYN(.85, 1050, .8, .14, 105, 48, .85, 2700, .14, .42, .36, 1.02) }, visuals: { flash: { shape: "star5", size: 1.05, light: .95, life: .05 }, case: "r556", muzzle: .62 } },
  ssg08: { name: "SSG 08", cls: "sniper", side: "both",
    ballistics: { damage: 88, armorPen: 1.7, rangeMod: .98, wallPen: .45, rpm: 48, mag: 10, reserve: 90, reload: { time: 3.7 }, deploy: 1.1, speed: 230, tag: .55, zoom: { levels: [1, .4, .15], speed: 230, spread: .03 } },
    spread: { stand: 3, crouch: 3, run: 6, jump: 3, land: 4 },
    recoil: { kick: 1.6, recoverTap: .8, recoverSpray: .8, punchReturn: 7 },
    feel: { weight: 1.1, kick: 2.2, kickReturn: 10, rise: .16, roll: .03, fovPunch: 1.2, shake: .35, bob: 1.05 }, audio: { clip: ["sniper_300", 1.06], synth: SYN(1, 900, .75, .26, 85, 36, 1.05, 2300, .1, .55, .55, 1.2) }, visuals: { flash: { shape: "cone", size: 1.2, light: 1.3, life: .06 }, case: "r308", muzzle: .9 } },
  xm1014: { name: "XM1014", cls: "shotgun", side: "both",
    ballistics: { damage: 20, armorPen: 1.6, rangeMod: .7, wallPen: .1, rpm: 171.4, mag: 7, reserve: 32, reload: { shell: .35 }, speed: 215, pellets: 6, pelletCone: 4.2 },
    spread: { stand: .8, crouch: .6, run: 2, jump: 6 },
    recoil: { kick: 2.4, recoverTap: .35, recoverSpray: .45, punchReturn: 7 },
    feel: { kick: 2.2, kickReturn: 9, rise: .14, roll: .05, weight: 1.3, fovPunch: .7, shake: .28, bob: 1.12 }, audio: { clip: ["shotgun_cd", 1.04], synth: SYN(.35, 720, .65, .28, 72, 36, 1.25, 1850, .06, .68, .48, 1.28) }, visuals: { flash: { shape: "burst", size: 1.3, light: 1.2, life: .07 }, case: "g12", muzzle: .82 } },
  negev: { name: "Negev", cls: "heavy", side: "both",
    ballistics: { damage: 35, armorPen: 1.42, rangeMod: .97, wallPen: .28, rpm: 800, mag: 150, reserve: 300, reload: { time: 5.7 } },
    spread: { stand: .9, crouch: .6, run: 4, jump: 9, fire: .7, fireMax: 4, decay: .2 },
    recoil: { pattern: "P_NEGEV", recoverTap: .45, recoverSpray: .6, punchReturn: 6 },
    feel: { kick: 1.2, kickReturn: 12, rise: .07, roll: .06 }, audio: { clip: ["rifle_ak", .88] }, visuals: { flash: { life: .055 }, case: "r556", muzzle: .95 } },
  zeus: { name: "Zeus x27", cls: "taser", side: "both",
    ballistics: { damage: 500, armorPen: 2, wallPen: 0, reach: 4.65, rpm: 120, mag: 1, reserve: 0, reload: { time: 99 } },
    spread: { stand: .2, crouch: .2, run: 1, jump: 2 },
    recoil: { recoverTap: .5, recoverSpray: .5, punchReturn: 8 },
    feel: { kick: .6, kickReturn: 12, rise: .05, roll: 0 }, visuals: { flash: { life: .02 }, muzzle: .1 } },

  /* AK-47: Ember's rifle. Heavy, raw, high risk and reward: a headshot kills through a helmet at any distance a map has
     (111 at the muzzle, still 100 at 138 m with the falloff of .99 a 500 units); a strong straight climb for the first
     nine or ten rounds, then the hard left-right sweeps of the T; a slow, heavy kick; a loud low bark; 7.62 steel cases */
  ak: { name: "AK-47", cls: "rifle", side: "ember",
    ballistics: { damage: 36, headMult: 4, armorPen: 1.55, rangeMod: .99, wallPen: .3, rpm: 600, mag: 30, reserve: 90,
      reload: { time: 2.43, out: .08, in: .52, bolt: .82 }, deploy: .9, speed: 215, tag: .55, fire: "auto" },
    spread: { stand: .38, crouch: .22, run: 5.5, jump: 9, land: 3.2, fire: 1.2, fireMax: 3, decay: .15 },
    recoil: { pattern: "P_AK", recoverTap: .35, recoverSpray: .46, tapShots: 3, punchReturn: 7 },
    feel: { weight: 1.15, kick: 1.6, kickReturn: 10, rise: .11, roll: .05, fovPunch: .6, shake: .22, bob: 1.05 },
    audio: { clip: ["ak", 1], reload: "rifle", layer: .35, synth: SYN(.85, 850, .75, .17, 95, 40, 1.15, 2300, .22, .55, .4, 1.1) },
    visuals: { flash: { shape: "star4", size: 1.3, life: .055, light: 1.1 }, tracerEvery: 3, case: "r762", muzzle: .8 } },

  /* MAVERICK (M4A4): Atlas's rifle. Precise, controllable: a headshot through a helmet leaves 92, so a second hit kills
     (head and body); a lower climb and narrower sweeps, a faster cycle and recovery. Right click screws on a silencer
     (2 s on, 1.6 s off, no firing meanwhile): a muffled report with a high chirp, no tracer and no flash, a slightly
     tighter spread and kick, and more falloff with range. 5.56 brass */
  m4: { name: "M4A4", cls: "rifle", side: "atlas",
    ballistics: { damage: 33, headMult: 4, armorPen: 1.4, rangeMod: .97, wallPen: .25, rpm: 666.7, mag: 30, reserve: 90,
      reload: { time: 3.07, out: .08, in: .52, bolt: .82 }, deploy: .9, speed: 225, tag: .5, fire: "auto" },
    spread: { stand: .32, crouch: .2, run: 5, jump: 9, land: 2.8, fire: .95, fireMax: 2.4, decay: .13 },
    recoil: { pattern: "P_M4", recoverTap: .28, recoverSpray: .38, tapShots: 3, punchReturn: 10 },
    feel: { weight: .95, kick: 1.0, kickReturn: 15, rise: .06, roll: -.025, fovPunch: .35, shake: .1, bob: .95 },
    audio: { clip: ["m4", 1], reload: "rifle", layer: .2, synth: SYN(.9, 1300, .95, .12, 120, 60, .65, 3300, .14, .35, .32, .95) },
    visuals: { flash: { shape: "star5", size: .95, life: .045, light: .9 }, tracerEvery: 3, case: "r556", muzzle: .74 },
    silencer: { on: false, attach: 2.0, detach: 1.6, spread: .92, kick: .9, rangeMod: .95,
      flash: { shape: "puff", size: .4, life: .02, light: 0 }, synth: SUPPRESSED } },

  aug: { name: "AUG", cls: "rifle", side: "atlas",
    ballistics: { damage: 28, armorPen: 1.8, rangeMod: .98, wallPen: .28, rpm: 666.7, mag: 30, reserve: 90, reload: { time: 2.4 }, zoom: { levels: [1, .5], speed: 150, spread: .12 } },
    spread: { stand: .4, crouch: .25, run: 5, jump: 9, fire: .9, fireMax: 2.4, decay: .14 },
    recoil: { pattern: "P_AUG", recoverTap: .3, recoverSpray: .4, punchReturn: 10 },
    feel: { kick: .9, kickReturn: 14, rise: .05, roll: .02, weight: 1.05, fovPunch: .3, shake: .09, bob: .98 }, audio: { clip: ["rifle_m4", .95], synth: SYN(.85, 1250, .9, .13, 115, 55, .7, 3100, .13, .38, .33, .96) }, visuals: { flash: { shape: "star5", size: .9, light: .85, life: .04 }, case: "r556", muzzle: .58 } },

  /* AWP: one body shot kills; 1.46 s between shots, unscopes after each; a deep boom and a long ring; big FOV punch */
  awp: { name: "AWP", cls: "sniper", side: "both",
    ballistics: { damage: 115, headMult: 4, armorPen: 1.95, rangeMod: .99, wallPen: .6, rpm: 41.096, mag: 10, reserve: 30,
      reload: { time: 3.67, out: .08, in: .45, bolt: .84 }, deploy: 1.15, speed: 200, tag: .6, fire: "auto", unzoom: true, zoom: { levels: [1, .27, .11], speed: 100, spread: .05 } },
    spread: { stand: 8, crouch: 8, run: 12, jump: 18, land: 12 },
    recoil: { kick: 2.2, recoverTap: 1, recoverSpray: 1, tapShots: 1, punchReturn: 5 },
    feel: { weight: 1.6, kick: 4, kickReturn: 9, rise: .28, roll: .05, fovPunch: 5, shake: 1, bob: 1.2 },
    audio: { clip: ["awp", 1, .22], reload: "sniper", layer: .3, synth: SYN(1, 750, .7, .35, 70, 30, 1.4, 1900, .12, .65, .7, 1.4) },
    visuals: { flash: { shape: "cone", size: 1.6, life: .09, light: 2 }, tracerEvery: 1, case: "r338", muzzle: 1.04 } },

  he: { name: "HE grenade", cls: "grenade", ballistics: { damage: 98, armorPen: 1.15, radius: 8.9 }, visuals: { muzzle: .05 } },
  flash: { name: "Flashbang", cls: "grenade", visuals: { muzzle: .05 } },
  smoke: { name: "Smoke", cls: "grenade", visuals: { muzzle: .05 } },
  molotov: { name: "Molotov", cls: "grenade", ballistics: { armorPen: 1 }, visuals: { muzzle: .1 } },
  decoy: { name: "Decoy", cls: "grenade", visuals: { muzzle: .05 } },
  c4: { name: "C4", cls: "bomb", visuals: { muzzle: .1 } }     // Competitive's bomb: planted by the server, not fired
};

/* ── the engine's flat view: one object per weapon with the short keys the simulation, the server and the page use ── */
const isObj = v => v && typeof v === "object" && !Array.isArray(v);
export function merge(a, b) { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = isObj(v) && isObj(o[k]) ? merge(o[k], v) : v; return o; }
export function resolve(p) { return merge(CLASSES[p.cls] || {}, p); }   // a profile with its class's defaults filled in
export function flatten(profiles) {
  const out = {};
  for (const [id, p0] of Object.entries(profiles)) {
    const p = resolve(p0), B = p.ballistics || {}, S = p.spread || {}, R = p.recoil || {}, F = p.feel || {}, A = p.audio || {}, V = p.visuals || {}, cls = p.cls;
    const w = { name: p.name, slot: p.slot, cls, side: p.side || "both", speed: B.speed, deploy: B.deploy, P: p };
    if (cls === "melee") Object.assign(w, { melee: true, range: B.reach, rate: 60 / B.rpm, ap: B.armorPen, tag: B.tag, dmg: B.damage });
    else if (cls === "grenade") Object.assign(w, { nade: true }, B.damage != null ? { dmg: B.damage, radius: B.radius } : {}, B.armorPen != null ? { ap: B.armorPen } : {});
    else if (cls === "bomb") w.c4 = true;
    else {
      Object.assign(w, { rate: 60 / B.rpm, mag: B.mag, res: B.reserve, dmg: B.damage, hs: B.headMult ?? 4, ap: B.armorPen, range: B.rangeMod, pen: B.wallPen, tag: B.tag,
        base: [S.stand, S.crouch], move: S.run, air: S.jump, land: S.land || 0, rec: R.recoverSpray, recTap: R.recoverTap ?? R.recoverSpray, tapShots: R.tapShots ?? 3, pr: R.punchReturn });
      if (B.fire === "semi") w.auto = false;
      if (B.burst) Object.assign(w, { burst: true, burstDelay: B.burst.rest, burstGap: B.burst.gap, burstSpread: B.burst.spread });
      if (B.reload && B.reload.shell) w.reload = w.shell = B.reload.shell; else if (B.reload) Object.assign(w, { reload: B.reload.time, phases: { out: B.reload.out, in: B.reload.in, bolt: B.reload.bolt } });
      if (S.fire != null) Object.assign(w, { fire: S.fire, accMax: S.fireMax, tau: S.decay });
      if (R.pattern) w.spray = PATTERNS[R.pattern]; if (R.kick != null) w.kick = R.kick;
      if (B.pellets) Object.assign(w, { pellets: B.pellets, pcone: B.pelletCone });
      if (B.zoom) Object.assign(w, { zoom: B.zoom.levels, zoomSpeed: B.zoom.speed, scoped: B.zoom.spread });
      if (B.unzoom) w.unzoom = true; if (B.reach) w.reach = B.reach;
      if (p.silencer) w.silencer = p.silencer;
      if (p.silencer && p.silencer.on) w.quiet = true;   // the default state, for code that only knows "quiet"
    }
    Object.assign(w, { vk: F.kick, vkr: F.kickReturn, rise: F.rise, roll: F.roll, weight: F.weight ?? 1, fovPunch: F.fovPunch || 0, shake: F.shake || 0, bob: F.bob ?? 1,
      fl: ((p.silencer && p.silencer.on ? p.silencer.flash : V.flash) || {}).life || 0, flash: V.flash || null,   /* fl: the flash life as the gun comes (a silenced one's puff) */ tracerEvery: V.tracerEvery ?? 1, cal: V.case, muzzle: V.muzzle, clip: A.clip, reloadKind: A.reload, layer: A.layer || 0, synth: A.synth });
    out[id] = w;
  }
  return out;
}

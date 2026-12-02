/* sound: the audio graph, placed 3D sound, echo, recorded clips, every gun, reload, hit and bullet sound, damage numbers (split out of game.js 2026-11-22) */
import * as THREE from "three";
import { camera, TOUCH, nowS, $, inTurn } from "./core.js";
import { clamp, WEAPONS } from "../sim.js";
import { SET, W, noiseHit, others, me } from "../game.js";
/* ── sound ───────────────────────────────────────────────────────────────────── */
/* LIM (2026-12-01): the last stage, a limiter on the top 1 dB: a bot's AK burst 3 m away came out 0.7 dB over full scale and an
   HE 10 m away 1.9 dB over, and the output clipped (a crackle on the loudest moments). Now the burst stays under it and an HE
   goes over by half a dB for a few samples at most (the compressor is not a brick wall); under -1 dB it does nothing */
let AC = null, OUT = null, MG = null, LIM = null; function audio() { if (!AC) try { AC = new AudioContext(); OUT = AC.createBiquadFilter(); OUT.type = "lowpass"; OUT.frequency.value = 20000; MG = AC.createGain(); MG.gain.value = SET.vol / 100;
  LIM = AC.createDynamicsCompressor(); LIM.threshold.value = -1; LIM.knee.value = 0; LIM.ratio.value = 20; LIM.attack.value = 0; LIM.release.value = .1; OUT.connect(MG).connect(LIM).connect(AC.destination); VERB = AC.createGain(); for (const k of ["open", "room"]) { const c = AC.createConvolver(); c.buffer = echoTail(k); ENV[k] = AC.createGain(); ENV[k].gain.value = k === "open" ? .55 : 0; VERB.connect(ENV[k]).connect(c).connect(OUT); } loadClips(); } catch (e) {} wake(); }
/* iPhones (2026-12-02): a page's sound follows the ring/silent switch unless the page says it plays like a media app
   (navigator.audioSession, where offered), and a phone call or Siri leaves it "interrupted" (Safari's own state, beside
   "suspended") until the page resumes it from a touch. A shooter's steps and shots are part of the game, so the page says
   playback (as a media app does, other apps' music pauses while it plays), and the next touch, click or key resumes any
   stopped sound */
const wake = () => { if (AC && AC.state !== "running" && AC.state !== "closed") AC.resume().catch(() => {}); };
try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
for (const e of ["touchend", "click", "keydown"]) addEventListener(e, wake, { capture: true, passive: true });
/* where a sound comes from: other players' shots and steps are panned left/right by their bearing and dulled when
   behind you, so you can hear where a fight or a footstep is. at(pos, fn) routes every sound fn makes through a
   panner + low-pass placed for pos; your own sounds stay centred */
/* 2026-11-16: placed in 3D (HRTF on a desktop, so in front, behind and above are heard; plain panning on a phone, which
   saves its battery), muffled when a wall stands between you and it, and sent to a short echo that grows with distance */
let SND = null, VERB = null; const dest = () => SND || OUT, ENV = { open: null, room: null, roomy: 0, next: 0 };
/* sound takes time to arrive (343 m/s: a shot 100 m off is heard 0.3 s after it is seen) and the air dulls its top end
   with distance (2026-11-16) */
/* a budget for placed sounds (2026-11-17): a fight with bots made dozens a second, each with its own HRTF panner (the
   costliest kind), a wall ray and nodes kept 4.5 s. Now HRTF only for near sounds (six at most), cheap stereo for the
   rest, far sounds dropped when many are playing, walls tested within 60 m, nodes freed when the sound is over */
const AT = { live: 0, hrtf: 0 };
function at(pos, fn) { if (!AC || !pos) return fn(); const rel = pos.clone().sub(camera.position), dist = rel.length() || 1;
  if (AT.live > 28 && dist > 25) return; rel.y = 0; const d = rel.length() || 1, y = camera.rotation.y;
  const right = (rel.x * Math.cos(y) - rel.z * Math.sin(y)) / d, ahead = (-rel.x * Math.sin(y) - rel.z * Math.cos(y)) / d;
  const pan = AC.createPanner(), lp = AC.createBiquadFilter(), wet = AC.createGain(), hrtf = !TOUCH && dist < 18 && AT.hrtf < 6; pan.panningModel = hrtf ? "HRTF" : "equalpower"; AT.live++; if (hrtf) AT.hrtf++; pan.distanceModel = "linear"; pan.rolloffFactor = 0;
  if (pan.positionX) { pan.positionX.value = right; pan.positionZ.value = -ahead; } else pan.setPosition(right, 0, -ahead);
  const walled = W && dist > 1.5 && dist < 60 && W.first(camera.position, pos.clone().sub(camera.position).normalize(), dist - .6);
  lp.type = "lowpass"; lp.frequency.value = Math.min(walled ? 1300 : ahead >= 0 ? 20000 : 20000 - 9000 * Math.min(1, -ahead), 20000 / (1 + dist / 30));
  wet.gain.value = clamp(dist / 70, .05, .4) * (walled ? 1.4 : 1); pan.connect(lp).connect(OUT); lp.connect(wet); if (VERB) wet.connect(VERB);
  const late = dist > 6 ? AC.createDelay(1) : null; if (late) { late.delayTime.value = Math.min(.99, dist / 343); late.connect(pan); }
  SND = late || pan; try { fn(); } finally { SND = null; } setTimeout(() => { AT.live--; if (hrtf) AT.hrtf--; try { if (late) late.disconnect(); pan.disconnect(); lp.disconnect(); wet.disconnect(); } catch (e) {} }, 3200 + (late ? dist / .343 : 0)); }
/* the surroundings (2026-11-16): nine rays from the listener (eight around, one up) say how enclosed it is, and the echo
   follows: a street or square answers a shot with a few late slaps off far walls, a room or corridor with a dense
   reverb. Probed a few times a second; the two tails cross-fade */
function probeEnv() { if (!AC || !W || !ENV.open) return; const now = AC.currentTime; if (now < ENV.next) return; ENV.next = now + .3;
  let near = 0, sum = 0; const o = camera.position, v = new THREE.Vector3();
  for (let k = 0; k < 8; k++) { v.set(Math.cos(k * Math.PI / 4), 0, Math.sin(k * Math.PI / 4)); const h = W.first(o, v, 30), dd = h ? h.distance : 30; sum += dd; if (dd < 8) near++; }
  const roof = W.first(o, v.set(0, 1, 0), 12), roomy = clamp(near / 8 * .7 + (roof ? .45 : 0) - sum / 8 / 60, 0, 1);
  ENV.roomy = roomy; ENV.room.gain.setTargetAtTime(roomy * .9, now, .4); ENV.open.gain.setTargetAtTime((1 - roomy) * .55, now, .4); }
/* the echo: stereo noise falling away over len seconds, with a few early reflections, as a street or yard answers a shot */
function echoTail(kind) { const room = kind === "room", len = room ? 1.3 : .9, n = AC.sampleRate * len | 0, b = AC.createBuffer(2, n, AC.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c);
    if (room) { for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6) * .45;   // a room: dense, close reflections
      for (const [at0, g] of [[.011, .6], [.019, .5], [.029, .4], [.041, .3]]) { const i = (at0 + c * .003) * AC.sampleRate | 0; for (let k = 0; k < 30; k++) d[i + k] += (Math.random() * 2 - 1) * g * (1 - k / 30); } }
    else { for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6) * .06;   // the open: little diffuse sound, but slaps off far walls
      for (const [at0, g] of [[.09, .32], [.17, .22], [.26, .15], [.41, .09]]) { const i = (at0 + c * .013) * AC.sampleRate | 0; for (let k = 0; k < 220; k++) d[i + k] += (Math.random() * 2 - 1) * g * Math.pow(1 - k / 220, 2); } } }
  return b; }
/* recorded sound (2026-11-16): real gunshots from The Free Firearm Sound Library and airsoft reloads, both CC0 (SOUNDS.md).
   Each class of gun has two near takes (your own and close shots) and two far ones (the range's echo kept); a shot picks one
   and varies its pitch a little, so an automatic never repeats itself. Until a clip is in, the synthesized sound plays */
const CLIPS = {}, CLIP_BASE = ["ak", "m4", "glock", "usp", "deagle", "rifle_ak", "rifle_m4", "pistol_9", "pistol_380", "smg_9", "smg_ppsh", "shotgun_nova", "shotgun_cd", "awp", "sniper_300"];
const CLIP_NAMES = [...CLIP_BASE.flatMap(b => [b + "_near1", b + "_near2", b + "_far1", b + "_far2"]), "mag_out", "mag_in", "slide", "charge", "bolt_back", "bolt_fwd", "click",
  "step1", "step2", "step3", "step4", "step5", "step6", "boom1", "boom2", "boom3", "pop", "knife_slash1", "knife_slash2", "knife_draw"];
/* the clips download after the map, at rank 1 of client/core.js inTurn (after the arms and the spawn guns, before the
   fighters), six at a time; each is decoded once it is in */
let clipsAsked = false;
function loadClips() { if (clipsAsked || !AC) return; clipsAsked = true;
  for (const n of CLIP_NAMES) inTurn(1, () => fetch("sounds/" + n + ".mp3").then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(b => AC.decodeAudioData(b)).then(buf => { CLIPS[n] = buf; }).catch(() => {}); }
/* which recording each gun uses and at what pitch. The guns we draw have their own (2026-11-23, sounds/SOUNDS.md): the
   real AK pitched down with its chest thump and bark, the real AR-15 lean and cracking for the M4, a 9 mm for the Glock,
   the same shot muffled to a suppressed thud for the USP-S, a .45 pitched down and heavy for the Deagle; the AWP
   (2026-11-24) a real bolt-action's whole report, its boom and the range's echo rolling under it, pitched down toward a
   .338 magnum, and a deeper ring off the street round you (the third number: your own shot's share of the echo, .12 if
   not given). The rest share a recording per class, pitched apart */
/* since 2026-11-29 each gun's clip is in its profile (weapons.js audio.clip); a silencer can name its own (the USP-S's
   suppressed recording) or none, and then the synthesizer below makes the silenced shot */
const GUNCLIP = Object.fromEntries(Object.entries(WEAPONS).filter(([, W0]) => W0.clip).map(([w, W0]) => [w, W0.clip]));
/* the mechanism recordings evened out (2026-12-01): mastered from -4.8 (slide) to -22 dB (charge) over 50 ms where the gunshots
   sit at -14 to -18, so a reload measured louder than the gun's own shot (AK -17.2 against -20.7, Glock -15.5 against -23.9)
   and the empty gun's click as loud as a Glock shot. Each is brought near -16 dB here (a boost at most 3 dB), and the callers
   set how loud a reload is: under the shot */
const TRIM = { mag_out: .77, mag_in: .38, slide: .275, charge: 1.41, click: .81, bolt_back: 1.27, bolt_fwd: .84 };
function playClip(name, vol, rate = 1, to = dest()) { const b = CLIPS[name]; if (!AC || !b) return false;
  const s = AC.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const g = AC.createGain(); g.gain.value = vol * (TRIM[name] || 1); s.connect(g).connect(to); s.start(); return true; }
function gunClip(w, vol, near, c = GUNCLIP[w], sil = false) { if (!c) return false; const k = c[0] + (near ? "_near" : "_far") + (Math.random() < .5 ? 1 : 2);
  const name = CLIPS[k] ? k : c[0] + (near ? "_near" : "_far") + 1;
  if (!playClip(name, vol * (near ? .85 : 1.05), c[1] * (.97 + Math.random() * .06))) return false;
  if (!SND && VERB) playClip(name, vol * (c[2] || .12), c[1], VERB);   // your own shot rings off the street a little too
  if (c[0].startsWith("sniper")) sniperWeight(name, vol, near, c[1]);
  if (sil && near) playClip("click", vol * .25, 1.15);   // a suppressor leaves the slide audible
  return true; }
/* the SSG 08's weight (2026-11-22): its recording alone is a short crack, so it gets a chest punch, its own echo rolling back
   from the far walls (the shot itself through a darkening feedback delay, panned side to side) and a long low rumble,
   about three seconds in all; a far shot is mostly echo and rumble. The AWP had it too until 2026-11-24 (operator: "not
   correct"): its old clip was cut to 0.9 s without its low end, and the made-up layers (a sine sweeping 72 to 30 Hz, the
   shot repeating in the delay) sounded like a drum machine and an echo pedal; it now plays its own whole recording */
let RUMBLE = null;
function sniperWeight(name, vol, near, rate) { if (!AC) return; const t = AC.currentTime, out = AC.createGain(); out.gain.value = vol; out.connect(dest());
  if (near) { const o = AC.createOscillator(), g = AC.createGain(); o.type = "sine"; o.frequency.setValueAtTime(72, t); o.frequency.exponentialRampToValueAtTime(30, t + .35);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.9, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + .45); o.connect(g).connect(out); o.start(t); o.stop(t + .5); }
  { const s = AC.createBufferSource(); s.buffer = CLIPS[name]; s.playbackRate.value = rate * .97; const send = AC.createGain(); send.gain.value = near ? .5 : .75;
    const fb = AC.createGain(); fb.gain.value = .42; const lp = AC.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1500;
    const dl = AC.createDelay(1.5), dr = AC.createDelay(1.5); dl.delayTime.value = .29; dr.delayTime.value = .41;
    const pl = AC.createStereoPanner(), pr = AC.createStereoPanner(); pl.pan.value = -.7; pr.pan.value = .7;
    s.connect(send).connect(dl); dl.connect(lp); lp.connect(dr); dr.connect(fb).connect(dl); dl.connect(pl).connect(out); dr.connect(pr).connect(out);
    s.start(t); setTimeout(() => { try { fb.disconnect(); dl.disconnect(); dr.disconnect(); } catch (e) {} }, 4200); }
  if (!RUMBLE) { const n = AC.sampleRate * 3 | 0; RUMBLE = AC.createBuffer(2, n, AC.sampleRate);
    for (let c = 0; c < 2; c++) { const d = RUMBLE.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const x = i / n; y += ((Math.random() * 2 - 1) - y) * .035;
      d[i] = y * Math.pow(1 - x, 2.2) * Math.min(1, i / (AC.sampleRate * .04)) * (1 + .35 * Math.sin(x * 19 + c)); } } }
  { const s = AC.createBufferSource(); s.buffer = RUMBLE; const g = AC.createGain(); g.gain.value = near ? 2 : 3; s.connect(g).connect(out); s.start(t + .03); } }
const muffle = on => { if (OUT) OUT.frequency.setTargetAtTime(on ? 420 : 20000, AC.currentTime, on ? .06 : .3); };
/* dying: a body-fall thud, a low drop, and a thin ringing in the ears that the muffling does not touch */
function deathSound() { if (!AC) return; const t = AC.currentTime;
  { const n = AC.sampleRate * .4 | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 5);
    const s = AC.createBufferSource(); s.buffer = b; const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 160; const g = AC.createGain(); g.gain.value = 1.4; s.connect(f).connect(g).connect(MG || AC.destination); s.start(t + .32); }
  { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(45, t + .7); g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(.001, t + .8); o.connect(g).connect(MG || AC.destination); o.start(t); o.stop(t + .82); }
  { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = 3100; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.035, t + .15); g.gain.exponentialRampToValueAtTime(.0001, t + 2.6); o.connect(g).connect(MG || AC.destination); o.start(t); o.stop(t + 2.7); } }
function shot(vol = 1, tone = 1) { if (!AC) return; const t = AC.currentTime, n = AC.sampleRate * .18 | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = AC.createBufferSource(); s.buffer = b; const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 2400 * tone; const g = AC.createGain(); g.gain.setValueAtTime(.5 * vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .17); s.connect(f).connect(g).connect(dest()); s.start(t); }
const TONE = { galil: [.95, 1.05], famas: [.85, 1.2], sg553: [.95, 1.05], ak: [1, 1], m4: [.85, 1.25], aug: [.9, 1.1], awp: [1.6, .55], knife: [.5, 3], glock: [.55, 1.6], usp: [.22, 2.4], deagle: [1.25, .75], mp9: [.6, 1.5], mac10: [.6, 1.4], nova: [1.45, .65] };
/* each class of gun its own report (2026-11-14): a rifle's crack and body, a pistol's short snap, the Deagle's boom, the
   suppressed USP-S's thud, an SMG's light chatter, the Nova's long roar */
const GUNSND = { m4a1s: { len: .12, lp: 1100, gain: .38, thump: 90 }, zeus: { len: .22, lp: 6000, gain: .5, thump: 0 },
                 p250: { len: .11, lp: 3000, gain: .62, thump: 140 }, cz75: { len: .1, lp: 3200, gain: .58, thump: 150 }, fiveseven: { len: .1, lp: 3600, gain: .55, thump: 150 }, tec9: { len: .1, lp: 3100, gain: .6, thump: 140 },
                 mp7: { len: .09, lp: 3200, gain: .58, thump: 150 }, ump: { len: .11, lp: 2300, gain: .7, thump: 120 }, p90: { len: .08, lp: 3400, gain: .55, thump: 160 },
                 xm1014: { len: .3, lp: 1400, gain: 1.4, thump: 65 }, negev: { len: .12, lp: 2200, gain: .9, thump: 100 }, ssg08: { len: .2, lp: 2600, gain: 1.15, thump: 85 },
                 usp: { len: .09, lp: 900, gain: .32, thump: 0 }, glock: { len: .1, lp: 3400, gain: .55, thump: 160 }, deagle: { len: .26, lp: 1700, gain: 1.3, thump: 75 },
                 mp9: { len: .09, lp: 3000, gain: .6, thump: 150 }, mac10: { len: .09, lp: 2700, gain: .62, thump: 140 }, nova: { len: .34, lp: 1300, gain: 1.5, thump: 60 } };
/* the gunshot synthesizer (2026-11-29): a shot from numbers alone (weapons.js audio.synth), no recording needed.
   Layers: the supersonic CRACK (a few ms of white noise above 3.5 kHz), the BODY (white and pink noise through a
   band-pass at the gun's pitch, plus a low-passed copy for weight, falling away over decay), the PUNCH (a sine sweeping
   down: the chest thump), a short metallic RING (a narrow band-pass: the AK's bark), and for a silenced shot the high
   CHIRP of the gas and the action's clack; the TAIL goes to the room's echo. Everything goes through dest(), so
   distance, direction and walls (at()) apply as to a recording. Used for silenced shots without a recording, as a
   layer under a recording (audio.layer), and for every gun when Settings asks for synthesized shots */
let NOISE = null, PINK = null;
function noiseBufs() { if (NOISE) return; const n = AC.sampleRate | 0; NOISE = AC.createBuffer(1, n, AC.sampleRate); PINK = AC.createBuffer(1, n, AC.sampleRate);
  const w = NOISE.getChannelData(0), p = PINK.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) { const x = Math.random() * 2 - 1; w[i] = x;   // pink by Paul Kellett's filter
    b0 = .99886 * b0 + x * .0555179; b1 = .99332 * b1 + x * .0750759; b2 = .969 * b2 + x * .153852; b3 = .8665 * b3 + x * .3104856; b4 = .55 * b4 + x * .5329522; b5 = -.7616 * b5 - x * .016898;
    p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * .5362) * .11; b6 = x * .115926; } }
class GunSynth {
  static shot(P, vol = 1, near = true) {
    if (!AC || !P) return; noiseBufs(); const t = AC.currentTime + .002, out = AC.createGain(); out.gain.value = (P.gain || 1) * vol * .9; out.connect(dest());
    const end = t + P.decay * 2.5 + .25, src = b => { const s0 = AC.createBufferSource(); s0.buffer = b; s0.start(t, Math.random() * .6); s0.stop(end); return s0; };
    const env = (g, peak, att, dec) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + att); g.gain.exponentialRampToValueAtTime(.0004, t + att + dec); return g; };
    if (P.crack && near) { const hp = AC.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3500; src(NOISE).connect(hp).connect(env(AC.createGain(), P.crack, .0004, .012)).connect(out); }
    { const bp = AC.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = P.body[0]; bp.Q.value = P.body[1];
      const gw = AC.createGain(), gp = AC.createGain(); gw.gain.value = 1 - (P.pink || 0); gp.gain.value = (P.pink || 0) * 2.4;
      const nw = src(NOISE), np = src(PINK); nw.connect(gw).connect(bp); np.connect(gp).connect(bp); bp.connect(env(AC.createGain(), 1.5, .0012, P.decay)).connect(out);
      const lp = AC.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = P.body[0] * .55; np.connect(lp).connect(env(AC.createGain(), .9, .002, P.decay * 1.4)).connect(out); }
    if (P.punch && P.punch[2]) { const o = AC.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(P.punch[0], t); o.frequency.exponentialRampToValueAtTime(Math.max(20, P.punch[1]), t + P.decay * 1.6);
      o.connect(env(AC.createGain(), P.punch[2] * (near ? 1 : .5), .003, P.decay * 1.8)).connect(out); o.start(t); o.stop(end); }
    if (P.ring && P.ring[1]) { const bp = AC.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = P.ring[0]; bp.Q.value = 9; src(NOISE).connect(bp).connect(env(AC.createGain(), P.ring[1] * 3, .001, .07)).connect(out); }
    if (P.chirp && near) { const o = AC.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(P.chirp[0], t); o.frequency.exponentialRampToValueAtTime(P.chirp[1], t + .018);
      o.connect(env(AC.createGain(), P.chirp[2], .0008, .022)).connect(out); o.start(t); o.stop(t + .08); }
    if (P.mech && near) { const bp = AC.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2600; bp.Q.value = 4; const g = AC.createGain(); g.gain.setValueAtTime(0, t + .03); g.gain.linearRampToValueAtTime(P.mech * .8, t + .031); g.gain.exponentialRampToValueAtTime(.0004, t + .05); src(NOISE).connect(bp).connect(g).connect(out); }
    if (VERB && !SND && P.tail) { const g = AC.createGain(); g.gain.value = P.tail * .5; out.connect(g).connect(VERB); }
  }
}
/* the later parts of an action's sound (2026-12-01): a reload's clicks, a silencer's threads and the bolt after a shot wait
   on timers kept under who is doing it ("me", or another player's id), so an action cut short (another gun drawn, a
   shotgun fired between shells, a death, a new round) stops the rest with hush(key), hush() everyone's; until now each
   played on to its end */
const LATER = new Map();
function later(key, ms, fn) { let a = LATER.get(key); if (!a) LATER.set(key, a = new Set()); const id = setTimeout(() => { a.delete(id); fn(); }, ms); a.add(id); }
function hush(key) { for (const [k, a] of LATER) if (key === undefined || k === key) { for (const id of a) clearTimeout(id); a.clear(); } }
const laterN = key => { const a = LATER.get(key); return a ? a.size : 0; };   // how many are still to come (window.__g.snd.later)
/* the silencer going on or off (2026-11-29): the threads' quick metal ticks, rising as it screws on (falling as it comes
   off), and a knock as it seats (a lighter one as it comes free). plan (2026-11-30): the shares of the turn where the
   hand's strokes turn it and where it seats or comes free (client/hands.js silTicks); without one, spread over most of it */
function silencerSound(on, secs, plan = null, key = "me") { if (!AC) return; const n0 = 7, span = secs * .8 * 1000;
  const when = plan ? plan.ticks.map(k => k * secs * 1000) : Array.from({ length: n0 }, (_, i) => 120 + i * span / n0), n = when.length;
  when.forEach((ms, i) => later(key, ms + Math.random() * 25, () => { if (!AC) return; const t = AC.currentTime, f = on ? 2600 + i * 1820 / n : 4200 - i * 1820 / n;
    const o = AC.createOscillator(), g = AC.createGain(); o.type = "triangle"; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.08, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + .03);
    o.connect(g).connect(dest()); o.start(t); o.stop(t + .04); noiseHit(.12, .012, f * 1.4, 5); }));
  if (plan) later(key, plan.click * secs * 1000, () => clack(on ? .45 : .25, on ? 1500 : 2300));   // seated, or free of the threads
  else if (on) later(key, span + 160, () => clack(.45, 1500)); }
function gunSound(w, vol = 1, near = true, sil = false) { const t = TONE[w] || TONE.ak; const W1 = WEAPONS[w] || {};
  if (W1.nade || W1.c4) return;
  if (w === "knife") { swish(vol * (CLIPS.knife_slash1 ? .55 : 1)); playClip("knife_slash" + (Math.random() < .5 ? 1 : 2), vol * .7, .95 + Math.random() * .1); return; }   /* the air, then the real blade (SOUNDS.md) */
  if (sil && W1.silencer) { if (!SET.synth && W1.silencer.clip && gunClip(w, vol, near, W1.silencer.clip, true)) return; GunSynth.shot(W1.silencer.synth, vol, near); return; }
  if (SET.synth && W1.synth && !W1.melee) { GunSynth.shot(W1.synth, vol, near); return; }
  if (W1.layer && W1.synth && near) GunSynth.shot({ ...W1.synth, gain: (W1.synth.gain || 1) * W1.layer, tail: 0 }, vol, near);   /* the synthesized punch under the recording */
  if (gunClip(w, vol, near)) { if ((w === "awp" || w === "ssg08") && near && !SND) { later("me", 420, () => playClip("bolt_back", .55, 1)); later("me", 640, () => playClip("bolt_fwd", .55, 1)); } return; }   // the bolt after your own shot (a quick switch skips it, as in CS)
  if (w === "awp") return sniperSound(vol, near);
  const P = GUNSND[w]; if (!P) return shot(vol * t[0], t[1]);
  if (!AC) return; const at0 = AC.currentTime, n = AC.sampleRate * P.len | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = AC.createBufferSource(); s.buffer = b; const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = P.lp; const g2 = AC.createGain(); g2.gain.setValueAtTime(P.gain * vol, at0); g2.gain.exponentialRampToValueAtTime(.001, at0 + P.len);
  s.connect(f).connect(g2).connect(dest()); s.start(at0);
  if (P.thump) { const o = AC.createOscillator(), og = AC.createGain(); o.frequency.setValueAtTime(P.thump, at0); o.frequency.exponentialRampToValueAtTime(P.thump * .5, at0 + P.len); og.gain.setValueAtTime(.5 * P.gain * vol, at0); og.gain.exponentialRampToValueAtTime(.001, at0 + P.len); o.connect(og).connect(dest()); o.start(at0); o.stop(at0 + P.len + .02); }
}
/* small mechanical sounds: a magazine out and in, a grenade's pin, a draw, a landing (2026-11-14) */
function clack(vol = .5, f = 2600) { noiseHit(vol, .035, f, 5); }
/* reloads (2026-11-16): the real parts of a real reload, close and dry (a handgun's magazine out and in and its slide,
   a rifle bolt's clicks), sequenced for each kind of gun over its own reload time and pitched for its size: a pistol's
   slide, a rifle's charging handle, a sniper's bolt, a shotgun's shells one by one and then the pump */
const RELOADS = { pistol: [["mag_out", .06, 1.08], ["mag_in", .55, 1.08], ["slide", .8, 1.06]], rifle: [["mag_out", .08, .88], ["mag_in", .52, .86], ["charge", .82, .95]],
  smg: [["mag_out", .08, 1], ["mag_in", .55, .98], ["charge", .82, 1.12]], sniper: [["mag_out", .08, .9], ["mag_in", .45, .88], ["bolt_back", .72, 1], ["bolt_fwd", .84, 1]],
  heavy: [["click", .05, .7], ["mag_out", .15, .75], ["mag_in", .6, .72], ["charge", .85, .8]] };
const RELOADKIND = { glock: "pistol", usp: "pistol", p250: "pistol", cz75: "pistol", fiveseven: "pistol", tec9: "pistol", deagle: "pistol", mp9: "smg", mac10: "smg", mp7: "smg", ump: "smg", p90: "smg",
  awp: "sniper", ssg08: "sniper", negev: "heavy" };
/* key: whose reload (hush stops the rest); shells: how many a shotgun loads this time (it played four and the pump
   whatever went in) */
function reloadSound(vol, w, key = "me", shells = null) { const W0 = WEAPONS[w] || {}, r = W0.reload || 2, to = dest();
  if (!CLIPS.mag_in) { clack(vol, 2200); later(key, r * 550, () => clack(vol * 1.1, 1800)); return; }
  if (W0.shell) { const n = Math.max(1, Math.min(shells ?? 4, W0.mag || 4)); for (let i = 0; i < n; i++) later(key, 150 + i * W0.shell * 1000, () => playClip("mag_in", vol * .8, 1.4 + Math.random() * .1, to));
    later(key, 150 + n * W0.shell * 1000, () => playClip("slide", vol, .72, to)); return; }
  const L = RELOADS[W0.reloadKind in RELOADS ? W0.reloadKind : RELOADKIND[w] || "rifle"], ph = W0.phases;   // the clicks on the profile's phases (the sim counts the magazine at "in")
  L.forEach(([c, at0, pitch], i) => { const at1 = !ph ? at0 : c === "mag_out" ? ph.out : c === "mag_in" ? ph.in : i === L.length - 1 ? ph.bolt : at0; later(key, at1 * r * 1000, () => playClip(c, vol, pitch * (.98 + Math.random() * .04), to)); }); }
function pinSound(vol) { if (!AC) return; const t = AC.currentTime, o = AC.createOscillator(), g2 = AC.createGain(); o.type = "triangle"; o.frequency.setValueAtTime(3800, t); o.frequency.exponentialRampToValueAtTime(2100, t + .05); g2.gain.setValueAtTime(.18 * vol, t); g2.gain.exponentialRampToValueAtTime(.001, t + .08); o.connect(g2).connect(dest()); o.start(t); o.stop(t + .09); }
/* the sniper: a supersonic crack, a deep chest boom, an echo rolling off the walls, and (for the shooter) the bolt cycling */
const noiseBuf = (secs, shape) => { const n = AC.sampleRate * secs | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * shape(i / n); return b; };
function sniperSound(vol = 1, near = true) { if (!AC) return; const t = AC.currentTime, src = (b, at) => { const s = AC.createBufferSource(); s.buffer = b; s.start(at); return s; };
  const out = AC.createGain(); out.gain.value = vol; out.connect(dest());
  { const f = AC.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 1800; const g = AC.createGain(); g.gain.value = .9; src(noiseBuf(.05, x => Math.pow(1 - x, 2)), t).connect(f).connect(g).connect(out); }
  { const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900; const g = AC.createGain(); g.gain.setValueAtTime(1.3, t); g.gain.exponentialRampToValueAtTime(.001, t + .55); src(noiseBuf(.55, x => Math.pow(1 - x, 2.2)), t).connect(f).connect(g).connect(out); }
  { const o = AC.createOscillator(), g = AC.createGain(); o.type = "sine"; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + .45); g.gain.setValueAtTime(near ? 1.1 : .5, t); g.gain.exponentialRampToValueAtTime(.001, t + .5); o.connect(g).connect(out); o.start(t); o.stop(t + .52); }
  { const d = AC.createDelay(1), fb = AC.createGain(), f = AC.createBiquadFilter(), g = AC.createGain(); d.delayTime.value = .19; fb.gain.value = .42; f.type = "lowpass"; f.frequency.value = 650; g.gain.value = .5;
    src(noiseBuf(.3, x => Math.pow(1 - x, 3)), t + .02).connect(f); f.connect(d); d.connect(fb).connect(d); d.connect(g).connect(out); setTimeout(() => { try { fb.disconnect(); d.disconnect(); } catch (e) {} }, 2500); }
  if (near) for (const [at, fr] of [[.62, 2600], [.78, 1900]]) { const f = AC.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = fr; f.Q.value = 6; const g = AC.createGain(); g.gain.value = .5; src(noiseBuf(.035, x => Math.pow(1 - x, 4)), t + at).connect(f).connect(g).connect(dest()); }
}
function swish(vol = 1) { if (!AC) return; const t = AC.currentTime, n = AC.sampleRate * .12 | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n);
  const s = AC.createBufferSource(); s.buffer = b; const f = AC.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 2500; const g = AC.createGain(); g.gain.value = .35 * vol; s.connect(f).connect(g).connect(dest()); s.start(t); }
/* what bullets sound like around you (2026-11-16), made from their physics: a rifle round passing close is supersonic
   and cracks (a sharp pressure wave, then a hiss); a pistol or SMG round whizzes past (filtered air falling in pitch
   as it goes); a round striking near you chips the surface, and now and then whines off it; a hit on you is a dull
   thud, on the helmet a ring of metal */
const SUBSONIC = new Set(["glock", "usp", "p250", "cz75", "fiveseven", "tec9", "deagle", "mp9", "mac10", "mp7", "ump", "p90", "nova", "xm1014"]);
function noiseBuf2(secs, shape) { const n = AC.sampleRate * secs | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * shape(i / n); return b; }
function crack(vol) { if (!AC) return; const t = AC.currentTime, s = AC.createBufferSource(), n = AC.sampleRate * .004 | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = i < n / 2 ? 1 - i / (n / 2) * 2 : -1 + (i - n / 2) / (n / 2);   // an N-wave
  s.buffer = b; const g = AC.createGain(); g.gain.value = .9 * vol; s.connect(g).connect(dest()); s.start(t);
  const h = AC.createBufferSource(); h.buffer = noiseBuf2(.09, x => Math.pow(1 - x, 4)); const f = AC.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 2500; const g2 = AC.createGain(); g2.gain.value = .35 * vol; h.connect(f).connect(g2).connect(dest()); h.start(t + .003); }
function whiz(vol) { if (!AC) return; const t = AC.currentTime, s = AC.createBufferSource(); s.buffer = noiseBuf2(.22, x => Math.sin(Math.PI * Math.pow(x, .6)));
  const f = AC.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 3.5; f.frequency.setValueAtTime(3600, t); f.frequency.exponentialRampToValueAtTime(1300, t + .22);
  const g = AC.createGain(); g.gain.value = .55 * vol; s.connect(f).connect(g).connect(dest()); s.start(t); }
function impactSound(vol) { if (!AC) return; const t = AC.currentTime;
  { const s = AC.createBufferSource(); s.buffer = noiseBuf2(.03, x => Math.pow(1 - x, 3)); const f = AC.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 2600 + Math.random() * 1500; f.Q.value = 1.2; const g = AC.createGain(); g.gain.value = .5 * vol; s.connect(f).connect(g).connect(dest()); s.start(t); }
  { const s = AC.createBufferSource(); s.buffer = noiseBuf2(.07, x => Math.pow(1 - x, 4)); const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 500; const g = AC.createGain(); g.gain.value = .4 * vol; s.connect(f).connect(g).connect(dest()); s.start(t); }
  if (Math.random() < .18) { const o = AC.createOscillator(), g = AC.createGain(), f0 = 2200 + Math.random() * 1600; o.type = "sine"; o.frequency.setValueAtTime(f0, t + .01); o.frequency.exponentialRampToValueAtTime(f0 * .45, t + .32);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.09 * vol, t + .03); g.gain.exponentialRampToValueAtTime(.0005, t + .34); o.connect(g).connect(dest()); o.start(t); o.stop(t + .36); } }   // a ricochet
function bodyHit(head) { if (!AC) return; const t = AC.currentTime, s = AC.createBufferSource(); s.buffer = noiseBuf2(.1, x => Math.pow(1 - x, 3)); const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 380; const g = AC.createGain(); g.gain.value = .9; s.connect(f).connect(g).connect(MG || OUT); s.start(t);
  if (head) for (const [fr, a] of [[2350, .12], [3910, .07], [5480, .05]]) { const o = AC.createOscillator(), g2 = AC.createGain(); o.frequency.value = fr; g2.gain.setValueAtTime(a, t); g2.gain.exponentialRampToValueAtTime(.0005, t + .45); o.connect(g2).connect(MG || OUT); o.start(t); o.stop(t + .46); } }   // the helmet rings
/* the headshot "dink" you hear when your shot finds a head (2026-11-17): a bright metallic snap, shorter and higher than
   the helmet's ring the victim hears */
function headDink() { if (!AC) return; const t = AC.currentTime, s = AC.createBufferSource(); s.buffer = noiseBuf2(.03, x => Math.pow(1 - x, 4)); const f = AC.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 2500;
  const g = AC.createGain(); g.gain.value = .35; s.connect(f).connect(g).connect(dest()); s.start(t);
  for (const [fr, a] of [[3150, .2], [4720, .1], [6900, .05]]) { const o = AC.createOscillator(), g2 = AC.createGain(); o.frequency.value = fr; g2.gain.setValueAtTime(a, t); g2.gain.exponentialRampToValueAtTime(.0005, t + .2); o.connect(g2).connect(dest()); o.start(t); o.stop(t + .21); } }
/* damage numbers (2026-11-17): what your hit took, rising off the body; hits on the same player in quick succession add
   up in one number, as the CS damage-number mods do; a headshot's is gold */
const DMGN = [];
function dmgNum(e) { const v = others.get(e.id); if (!v || !e.d) return;
  const p = v.model.g.position.clone(); p.y += e.h ? 1.8 : 1.3; const now = nowS(), last = DMGN.find(n => n.id === e.id && now - n.t0 < .5);
  if (last) { last.d += e.d; last.h = last.h || !!e.h; last.t0 = now; last.p.copy(p); last.el.textContent = last.d; last.el.classList.toggle("h", last.h); return; }
  const el = document.createElement("span"); el.textContent = e.d; if (e.h) el.className = "h"; $("dmgn").appendChild(el); DMGN.push({ id: e.id, d: e.d, h: !!e.h, t0: now, p, el }); }
function tickDmg() { const now = nowS(), w = innerWidth, h = innerHeight, V = new THREE.Vector3();
  for (let i = DMGN.length - 1; i >= 0; i--) { const n = DMGN[i], a = (now - n.t0) / .9; if (a >= 1) { n.el.remove(); DMGN.splice(i, 1); continue; }
    V.copy(n.p).project(camera); const vis = V.z < 1; n.el.style.opacity = vis ? (1 - a * a).toFixed(2) : 0;
    n.el.style.transform = `translate(${((V.x + 1) / 2 * w).toFixed(0)}px,${((1 - V.y) / 2 * h - a * 34).toFixed(0)}px) translate(-50%,-50%) scale(${(1.15 - Math.min(a * 3, 1) * .15).toFixed(2)})`; } }
/* pulling the trigger on an empty gun: the hammer falls on nothing */
let dryAt = 0; function dryFire() { const W0 = WEAPONS[me.w] || {}; if (!AC || !me.alive || me.mag > 0 || me.reloadAt || W0.melee || W0.nade || W0.c4 || nowS() - dryAt < .25) return; dryAt = nowS(); playClip("click", .38, 1.5); }
function tink(freq = 1800) { if (!AC) return; const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = freq; g.gain.setValueAtTime(.15, t); g.gain.exponentialRampToValueAtTime(.001, t + .12); o.connect(g).connect(dest()); o.start(t); o.stop(t + .13); }

export { GunSynth, silencerSound, hush, laterN, AC, OUT, MG, LIM, audio, SND, VERB, dest, ENV, AT, at, probeEnv, echoTail, CLIPS, CLIP_BASE, CLIP_NAMES, clipsAsked, loadClips, GUNCLIP, playClip, gunClip, RUMBLE, sniperWeight, muffle, deathSound, shot, TONE, GUNSND, gunSound, clack, RELOADS, RELOADKIND, reloadSound, pinSound, noiseBuf, sniperSound, swish, SUBSONIC, noiseBuf2, crack, whiz, impactSound, bodyHit, headDink, DMGN, dmgNum, tickDmg, dryAt, dryFire, tink };

/* mixcheck's scenes (2026-12-01): each plays the game's own sound calls the way game.js makes them (keep the volumes in step
   with game.js: your shot 1, another's clamp(1 - d / 60, .08, .8) with the near recording under 18 m, your reload .44,
   another's clamp(1 - d / 22, .05, .6)); steps through client/nades.js ownStep / otherStep at a run's spacing (STRIDE) */
(() => { const RUN = 215 * .0254, L = [];
  const gap = T => T.N.STRIDE / (3.2 * RUN);
  const shots = (name, w, n, dt, sil = false, tail) => L.push({ name, tail, run: async T => T.every(n, dt, () => T.A.gunSound(w, 1, true, sil)) });
  L.push({ name: "own steps", run: async T => T.every(8, gap(T), () => T.N.ownStep()) });
  shots("own AK x10", "ak", 10, .1); shots("own AK x1", "ak", 1, .1); shots("own M4A4 x1", "m4", 1, .1); shots("own Glock x1", "glock", 1, .1); shots("own AWP", "awp", 1, .1, false, 3000);
  L.push({ name: "own landing", run: async T => T.N.ownStep(true) });
  L.push({ name: "own reload AK", tail: 600, run: async T => { T.A.reloadSound(.44, "ak", "me"); await T.sleep(2600); } });
  L.push({ name: "own reload Glock", tail: 600, run: async T => { T.A.reloadSound(.44, "glock", "me"); await T.sleep(2400); } });
  for (const d of [3, 8, 15, 25]) L.push({ name: `bot steps ${d} m`, run: async T => { const p = T.place(d); await T.every(8, gap(T), () => T.at(p, () => T.N.otherStep(p))); } });
  for (const d of [3, 15, 40]) L.push({ name: `bot AK x10 ${d} m`, run: async T => { const p = T.place(d); await T.every(10, .1, () => T.at(p, () => T.A.gunSound("ak", T.clamp(1 - d / 60, .08, .8), d < 18, false))); } });
  L.push({ name: "bot landing 5 m", run: async T => { const p = T.place(5); T.at(p, () => T.N.otherStep(p, true)); } });
  L.push({ name: "bot reload 5 m", tail: 600, run: async T => { const p = T.place(5); T.at(p, () => T.A.reloadSound(T.clamp(1 - 5 / 22, .05, .6), "ak", "x9")); await T.sleep(2600); } });
  L.push({ name: "HE 10 m", tail: 2000, run: async T => { const p = T.place(10); T.at(p, () => T.N.boomSound(T.N.fxVol([p.x, p.y, p.z]))); } });
  L.push({ name: "you + 3 bots running", run: async T => { const ps = [T.place(6, -40), T.place(12, 70), T.place(20, 160)], g = gap(T);
    await T.every(8, g, () => { T.N.ownStep(); for (const [k, p] of ps.entries()) setTimeout(() => T.at(p, () => T.N.otherStep(p)), (k + 1) * g * 250); }); } });
  return L; })()

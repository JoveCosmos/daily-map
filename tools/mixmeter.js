/* in-page mix meter (2026-12-01, used by mixcheck.mjs): plays the game's real sound functions (client/audio.js, client/nades.js,
   client/fx.js) and records the master output (after LIM, or MG on older builds) with a ScriptProcessor; reports K-weighted loudness (BS.1770 style) per test.
   window.__mix(tests) -> rows. Each test: {name, env: "open"|"room", run: async (T) => {...}} where T has helpers. */
window.__mix = async (which) => {
  const A = await import("/client/audio.js"), N = await import("/client/nades.js"), F = await import("/client/fx.js"), C = await import("/client/core.js"), G = await import("/game.js"), S = await import("/sim.js");
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  A.audio();
  for (let i = 0; i < 150 && (!A.AC || A.AC.state !== "running" || Object.keys(A.CLIPS).length < A.CLIP_NAMES.length - 2); i++) await sleep(100);
  const ac = A.AC, sr = ac.sampleRate;
  G.me.pos.set(0, 80, 0); A.ENV.next = 1e12;
  const V = C.camera.position.constructor;
  let rec = null; const sp = ac.createScriptProcessor(4096, 2, 2);
  sp.onaudioprocess = e => { if (rec) rec.push([new Float32Array(e.inputBuffer.getChannelData(0)), new Float32Array(e.inputBuffer.getChannelData(1))]); e.outputBuffer.getChannelData(0).fill(0); e.outputBuffer.getChannelData(1).fill(0); };
  const TAP = A.LIM || A.MG; TAP.connect(sp); sp.connect(ac.destination);   /* the output as heard: after the limiter where there is one */
  const coef = (kind) => { if (kind === "hs") { const Gd = 4, Q = 1 / Math.SQRT2, fc = 1500, Aa = 10 ** (Gd / 40), w0 = 2 * Math.PI * fc / sr, al = Math.sin(w0) / (2 * Q), c = Math.cos(w0), sA = Math.sqrt(Aa);
      const b0 = Aa * ((Aa + 1) + (Aa - 1) * c + 2 * sA * al), b1 = -2 * Aa * ((Aa - 1) + (Aa + 1) * c), b2 = Aa * ((Aa + 1) + (Aa - 1) * c - 2 * sA * al), a0 = (Aa + 1) - (Aa - 1) * c + 2 * sA * al, a1 = 2 * ((Aa - 1) - (Aa + 1) * c), a2 = (Aa + 1) - (Aa - 1) * c - 2 * sA * al; return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]; }
    const Q = .5, fc = 38, w0 = 2 * Math.PI * fc / sr, al = Math.sin(w0) / (2 * Q), c = Math.cos(w0), b0 = (1 + c) / 2, b1 = -(1 + c), b2 = (1 + c) / 2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al; return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]; };
  const HS = coef("hs"), HP = coef("hp");
  const filt = (x, [b0, b1, b2, a1, a2]) => { const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; } return y; };
  const flat = (ch) => { const n = rec.reduce((a, b) => a + b[ch].length, 0), out = new Float32Array(n); let o = 0; for (const b of rec) { out.set(b[ch], o); o += b[ch].length; } return out; };
  const measure = (activeSecs) => { const L = flat(0), R = flat(1); let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const kL = filt(filt(L, HS), HP), kR = filt(filt(R, HS), HP), win = Math.round(sr * .4), hop = Math.round(sr * .1); let mmax = -99, clipN = 0;
    for (let i = 0; i < L.length; i++) if (Math.abs(L[i]) >= 1 || Math.abs(R[i]) >= 1) clipN++;
    for (let s = 0; s + win <= kL.length; s += hop) { let zl = 0, zr = 0; for (let i = s; i < s + win; i++) { zl += kL[i] * kL[i]; zr += kR[i] * kR[i]; } const l = -0.691 + 10 * Math.log10((zl + zr) / win + 1e-12); mmax = Math.max(mmax, l); }
    const n = Math.min(kL.length, Math.round(sr * activeSecs)); let z = 0; for (let i = 0; i < n; i++) z += kL[i] * kL[i] + kR[i] * kR[i];
    return { M: +mmax.toFixed(1), span: +(-0.691 + 10 * Math.log10(z / Math.max(1, n) + 1e-12)).toFixed(1), peak: +(20 * Math.log10(peak + 1e-9)).toFixed(1), clip: clipN }; };
  const setEnv = (e) => { const roomy = e === "room" ? .7 : .05; A.ENV.roomy = roomy; A.ENV.room.gain.value = roomy * .9; A.ENV.open.gain.value = (1 - roomy) * .55; };
  const place = (d, deg = 30) => { const cam = C.camera, y = cam.rotation.y, a = deg * Math.PI / 180, fwd = new V(-Math.sin(y), 0, -Math.cos(y)), right = new V(Math.cos(y), 0, -Math.sin(y)); return cam.position.clone().addScaledVector(fwd, d * Math.cos(a)).addScaledVector(right, d * Math.sin(a)); };
  const every = async (n, gapS, fn) => { for (let i = 0; i < n; i++) { fn(i); await sleep(gapS * 1000); } };
  const U = S.U, cad = sp_ => Math.PI / (3.2 * sp_);   // the live code: one step per pi of walk phase, 3.2 a metre
  const T = { A, N, F, S, G, place, every, sleep, cad, U, clamp: S.clamp, at: A.at };
  const out = [];
  for (const t of which) {
    setEnv(t.env || "open"); await sleep(400); rec = []; const t0 = performance.now();
    await t.run(T); const active = (performance.now() - t0) / 1000; await sleep(t.tail || 1600); const r = measure(Math.max(.4, active)); rec = null;
    out.push({ name: t.name, env: t.env || "open", ...r }); await sleep(900);
  }
  TAP.disconnect(sp); sp.disconnect(); return out;
};

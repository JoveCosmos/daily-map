// slowload.mjs <port> <label> [KB/s=120] [latency ms=150] [seconds=150] [query] (2026-12-02): how a phone page loads on a slow
// line. One headless Chrome (software GL) opens http://127.0.0.1:<port>/<query> (default ?autoplay&touch&team=ct) as a phone
// (844 x 390, touch) with an empty cache on a throttled line (KB/s 0: no throttle), and prints when each map file was asked
// for and came in, when the page got into the match, and how the models, the sounds and the arms with the six spawn guns
// followed. Written when an iPhone on Brave at about 100 KB/s never started a game: the page asked for every model and sound
// at once and the map was never even asked for (now the map comes first, client/core.js inTurn). At 120 KB/s and 150 ms the
// game starts at about 56 s; before, the map was not in at 170 s.
// Run against a test server: node --experimental-websocket tools/slowload.mjs 8956 phone
// Env: DESK=1 a computer page instead of a phone, HOLD=<s> run at least that long (the queued files are asked for late),
// ORDER=<n> list the first n requests, BLOCK=<url patterns, comma-separated> refuse those (e.g. *rooms*), PRE=<js> run in
// the page before its own code, EVAL=<expression> printed at the end, SHOTS=<s,s> screenshots that many seconds into the
// match, into SHOTDIR (default .).
import { spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const [port = "8956", label = "phone", kbps = "120", lat = "150", cap = "150", query = "?autoplay&touch&team=ct"] = process.argv.slice(2);
const CPORT = 9750 + Math.floor(Math.random() * 90), prof = fs.mkdtempSync(path.join(os.tmpdir(), "slowload-"));
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars",
  "--autoplay-policy=no-user-gesture-required", "--remote-debugging-port=" + CPORT, "--user-data-dir=" + prof, "about:blank"], { stdio: "ignore", detached: true });
const done = c => { try { process.kill(-chrome.pid, "SIGKILL"); } catch (e) {} try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} process.exit(c); };
setTimeout(() => { console.log("timed out"); done(2); }, (+cap + 60) * 1000);
const sleep = ms => new Promise(r => setTimeout(r, ms)); let t;
for (let k = 0; k < 80 && !t; k++) { await sleep(150); try { t = (await (await fetch(`http://127.0.0.1:${CPORT}/json/list`)).json()).find(x => x.type === "page"); } catch (e) {} }
if (!t) { console.log("no chrome"); done(2); }
const ws = new WebSocket(t.webSocketDebuggerUrl); let n = 0; const pend = {}, errs = [], R = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
  const p = d.params || {};
  if (d.method === "Runtime.exceptionThrown") errs.push(JSON.stringify(p.exceptionDetails).slice(0, 300));
  if (d.method === "Network.requestWillBeSent" && !R.has(p.requestId)) R.set(p.requestId, { url: p.request.url.replace(/^https?:\/\/[^/]+\//, "").replace(/\?.*/, ""), s: p.timestamp });
  if (d.method === "Network.loadingFinished" && R.has(p.requestId)) Object.assign(R.get(p.requestId), { e: p.timestamp, b: p.encodedDataLength });
  if (d.method === "Network.loadingFailed" && R.has(p.requestId)) Object.assign(R.get(p.requestId), { f: p.timestamp, err: p.errorText }); };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(r => { const i = ++n; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const d = await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }); return d.result && d.result.result ? d.result.result.value : undefined; };
await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Network.setCacheDisabled", { cacheDisabled: true });
if (process.env.DESK) await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
else { await send("Emulation.setDeviceMetricsOverride", { width: 844, height: 390, deviceScaleFactor: 3, mobile: true }); await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }); }
if (+kbps > 0) await send("Network.emulateNetworkConditions", { offline: false, latency: +lat, downloadThroughput: +kbps * 1024, uploadThroughput: 64 * 1024 });
if (process.env.BLOCK) await send("Network.setBlockedURLs", { urls: process.env.BLOCK.split(",") });
if (process.env.PRE) await send("Page.addScriptToEvaluateOnNewDocument", { source: process.env.PRE });
await send("Page.navigate", { url: `http://127.0.0.1:${port}/${query}` });
const wall0 = Date.now(), shots = (process.env.SHOTS || "").split(",").filter(Boolean).map(Number), shot = new Set(); let inGame = null;
for (;;) { await sleep(1000); const s = (Date.now() - wall0) / 1000; if (s > +cap) break;
  if (inGame == null && await ev("(async () => { try { const g = await import('/game.js'); return !!(g.connected && g.W && window.__g); } catch (e) { return false; } })()") === true) inGame = s;
  for (const [k, at] of shots.entries()) if (inGame != null && s >= inGame + at && !shot.has(k)) { shot.add(k);
    const p = await send("Page.captureScreenshot", { format: "jpeg", quality: 80 }); fs.writeFileSync(path.join(process.env.SHOTDIR || ".", `${label}-${k}.jpg`), Buffer.from(p.result.data, "base64"));
    const inM = [...R.values()].filter(r => /^models\//.test(r.url) && r.e).map(r => r.url.replace(/^models\/|\.glb$/g, ""));
    console.log(`  shot ${label}-${k} at ${s.toFixed(0)} s (match +${at} s): ${inM.length} models in: ${inM.join(" ")}`); }
  if (inGame != null && s > inGame + 5 && s > +(process.env.HOLD || 0) && [...R.values()].every(r => r.e || r.f)) break; }
const all = [...R.values()], T0 = Math.min(...all.map(r => r.s)), rel = x => x == null ? "-" : (x - T0).toFixed(1);
const cat = u => /^maps\//.test(u) ? "map" : /^models\//.test(u) ? "model" : /^sounds\//.test(u) ? "sound" : "other", by = k => all.filter(r => cat(r.url) === k);
const sum = rs => { const fin = rs.filter(r => r.e); return `${rs.length} asked (first ${rs.length ? rel(Math.min(...rs.map(r => r.s))) : "-"} s), ${fin.length} done (last ${fin.length ? rel(Math.max(...fin.map(r => r.e))) : "-"} s), ${(fin.reduce((a, r) => a + (r.b || 0), 0) / 1e6).toFixed(2)} MB`; };
console.log(`== ${label}: ${+kbps > 0 ? kbps + " KB/s, " + lat + " ms" : "no throttle"}, ${process.env.DESK ? "computer" : "phone"} page ${query}`);
for (const r of by("map")) console.log(`  map ${r.url.padEnd(28)} asked ${rel(r.s).padStart(6)} s  done ${rel(r.e).padStart(6)} s  ${((r.b || 0) / 1024).toFixed(0)} KB`);
console.log(`  in the match at ${inGame == null ? "NEVER (cap " + cap + " s)" : inGame.toFixed(1) + " s after navigation (polled each second)"}`);
console.log(`  models: ${sum(by("model"))}`);
console.log(`  sounds: ${sum(by("sound"))}`);
const core = ["arms-cc0", "m-arms-atlas", "m-arms-ember", "m-hy-ak", "m-hy-m4", "m-hy-glock", "m-hy-usp", "m-hy-knife-atlas", "m-hy-knife-ember"];
console.log(`  arms + six spawn guns (phone cuts): ${sum(all.filter(r => core.some(c => r.url === "models/" + c + ".glb")))}`);
const fails = all.filter(r => r.f); if (fails.length) console.log(`  failed: ${fails.length} (${fails.slice(0, 3).map(r => r.url + " " + r.err).join(", ")})`);
console.log(`  page errors: ${errs.length ? errs.slice(0, 2).join(" | ") : "none"}`);
if (process.env.EVAL) console.log("  eval:", JSON.stringify(await ev(process.env.EVAL)));
if (process.env.ORDER) for (const r of all.sort((a, b) => a.s - b.s).slice(0, +process.env.ORDER)) console.log(`   ${rel(r.s).padStart(6)} -> ${rel(r.e || r.f).padStart(6)}  ${r.url}`);
done(errs.length ? 1 : 0);

// mixcheck.mjs [url] (2026-12-01): how loud each kind of sound comes out, measured, not guessed. Plays the game's own sound calls
// (mixtests.js) in one headless Chrome against a running server (default http://127.0.0.1:$PORT/, PORT 8945 as the server's), records
// the master bus (mixmeter.js) and prints per scene the K-weighted loudness (M: loudest 400 ms, span: over the scene, as
// BS.1770 counts it, dB at the master), sample peak and clipped samples, then checks the mix rules below. Run after any change
// to a sound's level, a recording or the distance curves: node --experimental-websocket tools/mixcheck.mjs
// Measured 2026-12-01 before the re-level: own steps -18.3 (AK spray -13.8), a bot's steps -15.4 at 3 m, you + 3 bots -12.8.
import { spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname), url = process.argv[2] || `http://127.0.0.1:${process.env.PORT || 8945}/`;
const CPORT = 9850 + Math.floor(Math.random() * 100), prof = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-mix-"));
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", "--remote-debugging-port=" + CPORT, "--user-data-dir=" + prof, "about:blank"], { detached: true, stdio: "ignore" });
const done = c => { try { process.kill(-chrome.pid, "SIGKILL"); } catch (e) {} try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} process.exit(c); };
setTimeout(() => { console.log("timed out"); done(2); }, 400000);
const sleep = ms => new Promise(r => setTimeout(r, ms)); let t;
for (let k = 0; k < 80 && !t; k++) { await sleep(150); try { t = (await (await fetch(`http://127.0.0.1:${CPORT}/json/list`)).json()).find(x => x.type === "page"); } catch (e) {} }
if (!t) { console.log("no chrome"); done(2); }
const ws = new WebSocket(t.webSocketDebuggerUrl); let n = 0; const pend = {}; const errs = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } if (d.method === "Runtime.exceptionThrown") errs.push(JSON.stringify(d.params.exceptionDetails).slice(0, 400)); };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(r => { const i = ++n; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const r = await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }); return r.result.exceptionDetails ? "EXC " + JSON.stringify(r.result.exceptionDetails).slice(0, 500) : r.result.result?.value; };
await send("Page.enable"); await send("Runtime.enable");
await send("Page.navigate", { url }); await sleep(2500); await ev("try { sessionStorage.clear() } catch (e) {}"); await sleep(4000);
await ev(fs.readFileSync(path.join(here, "mixmeter.js"), "utf8") + "; 1");
const rows = await ev(`window.__mix(${fs.readFileSync(path.join(here, "mixtests.js"), "utf8")})`);
if (typeof rows === "string") { console.log(rows); done(1); }
const M = Object.fromEntries(rows.map(r => [r.name, r.M]));
for (const r of rows) console.log(`${r.name.padEnd(22)} M ${String(r.M).padStart(6)}  span ${String(r.span).padStart(6)}  peak ${String(r.peak).padStart(6)}  clip ${r.clip}`);
/* the mix rules: the shooting on top, the footsteps and the mechanism under it */
const rules = [["own steps 12 dB or more under your AK spray", M["own steps"] <= M["own AK x10"] - 12],
  ["you + 3 bots running 8 dB or more under your AK spray", M["you + 3 bots running"] <= M["own AK x10"] - 8],
  ["a bot's steps at 3 m 6 dB or more under its AK at 3 m", M["bot steps 3 m"] <= M["bot AK x10 3 m"] - 6],
  ["a bot's steps at 25 m faint (-38 or less)", M["bot steps 25 m"] <= -38],
  ["your reload 3 dB or more under one shot of the gun (AK, Glock)", M["own reload AK"] <= M["own AK x1"] - 3 && M["own reload Glock"] <= M["own Glock x1"] - 3],
  ["nothing clips but an HE (the limiter lets an explosion over by about half a dB for a few samples)", rows.every(r => !r.clip || r.name.startsWith("HE") && r.peak <= 1)]];
let bad = 0; for (const [what, ok] of rules) { console.log(`${ok ? "PASS" : "FAIL"}  ${what}`); if (!ok) bad++; }
console.log("page errors:", errs.length ? errs.join(" | ") : "none");
done(bad || errs.length ? 1 : 0);

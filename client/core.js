/* the page's base (split out of game.js 2026-11-22): the renderer, scene, camera and sun, the URL switches, and small
   helpers every part of the client uses. Nothing here reads game state, so any module can import it */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { setLite } from "../models.js";
/* every loaded model and map samples its textures anisotropically (2026-11-30): a floor or a wall seen at a slant kept its
   detail instead of smearing; it costs no memory. Up to 8 (the GPU's limit if lower) */
let ANISO = 1;
const sharpen = s => { s.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) { const t = m[k]; if (t && t.isTexture && t.anisotropy < ANISO) t.anisotropy = ANISO; } }); return s; };
/* downloads in order (2026-12-02): the map first, then the rest a few at a time, the most needed first. A phone page asked
   for every model at once (50 files, 19 MB) and, at Play, for all 80 sounds; on a slow line (an iPhone on Brave at about
   100 KB/s) the map queued behind them and was never even asked for, so the game never started. Now a model or a sound
   waits (inTurn(rank, job)) until the map is in, or 10 s pass with no map asked for, then six go at a time, the lowest rank
   first and in the order asked within a rank: 0 the arms and the guns you spawn with, 1 the sounds, 2 the fighters, 3 the
   rest. The map's own files never wait */
const NET = { open: false, busy: 0, q: [] };
function netPump() {
  while (NET.open && NET.busy < 6 && NET.q.length) { let k = 0; for (let i = 1; i < NET.q.length; i++) if (NET.q[i].rank < NET.q[k].rank) k = i;
    const j = NET.q.splice(k, 1)[0]; NET.busy++; j.go().then(() => { NET.busy--; netPump(); }); }
}
const netOpen = () => { if (!NET.open) { NET.open = true; netPump(); } };
const netWait = setTimeout(netOpen, 10000);
export const inTurn = (rank, job) => new Promise((ok, no) => { NET.q.push({ rank, go: () => Promise.resolve().then(job).then(ok, no) }); netPump(); });
export function mapFirst(p) { clearTimeout(netWait); Promise.resolve(p).then(netOpen, netOpen); }   // called with the map's download: the rest waits for it
export const netLeft = () => NET.q.length + NET.busy;   // files queued or loading (tools/perfgate.mjs measures once it is 0)
/* a loader made with a rank queues its files (inTurn), a call may give a file its own rank; without one (the map) it loads at once */
export const gltf = (rank = null) => { const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), la = L.loadAsync.bind(L);
  L.loadAsync = (u, p, r = rank) => (rank == null ? la(u, p) : inTurn(r, () => la(u, p))).then(g => { sharpen(g.scene); return g; }); return L; };   // map files are meshopt-compressed, about 17x smaller
export const $ = id => document.getElementById(id), params = new URLSearchParams(location.search);
export const AUTO = params.has("autoplay"), TEAM = ["ATLAS", "EMBER"], TEAMCOL = [0x4f86d9, 0xd09440];

/* ── renderer ────────────────────────────────────────────────────────────────── */
/* phones (2026-11-30): multi-sampled edges and up to twice the page's pixels. They drew 1.25 pixels a page pixel without
   antialiasing (990 x 450 stretched over a 2376 x 1080 screen: soft and jagged at once), and the frame-rate steps took
   it down to 0.75 for good after any loading hitch; the steps go both ways now (game.js quality). A phone's GPU resolves
   the samples in its tiles, so the edges cost little */
export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
export const PHONE = matchMedia("(pointer: coarse)").matches || new URLSearchParams(location.search).has("touch");
setLite(PHONE || new URLSearchParams(location.search).has("lite"));   // phones load the light cut of every model (models.js)
export const PR_TOP = Math.min(devicePixelRatio, PHONE ? 2 : 1.5);
renderer.setPixelRatio(PR_TOP); renderer.setSize(innerWidth, innerHeight);
ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
export { ANISO, sharpen };
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = !PHONE;   // phones: no shadow pass at all
 renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;   // redrawn 20 times a second, in render()
document.body.prepend(renderer.domElement);
export const scene = new THREE.Scene();
{ const c = document.createElement("canvas"); c.width = 2; c.height = 256; const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, "#5f8fc4"); gr.addColorStop(.55, "#a9c8e2"); gr.addColorStop(1, "#e9e4d6"); g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t; }
scene.fog = new THREE.Fog(0xd6dfe4, 70, 260);
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .45; pm.dispose(); }   // reflections on metal, wood and cloth, computed once
export const camera = new THREE.PerspectiveCamera(74, innerWidth / innerHeight, .03, 600); scene.add(camera);
export const hemi = new THREE.HemisphereLight(0xdfeeff, 0x8a7458, 1.1); scene.add(hemi);   /* the sky's light; client/maplight.js tints its ground half with the map's floor */
export const sun = new THREE.DirectionalLight(0xfff1d6, 2.1); sun.position.set(30, 60, 20); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; scene.add(sun); scene.add(sun.target);
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

export const TOUCH = params.has("touch") || matchMedia("(pointer: coarse)").matches;
if (TOUCH) document.body.classList.add("touch");
export const nowS = () => performance.now() / 1000;
/* the mouse lock asks for raw input (audit 2026-11-23): the system's pointer acceleration off, as CS reads the mouse, so
   the CS-scale sensitivity means the same turn per count. Where raw input is not offered the plain lock is taken */
export function pointerLock() {
  const el = renderer.domElement; let p;
  try { p = el.requestPointerLock({ unadjustedMovement: true }); } catch (e) { p = null; }
  if (p && p.catch) return p.catch(() => el.requestPointerLock());
  return p === null ? el.requestPointerLock() : p;
}

/* how a generated map is lit (2026-11-30, operator: "what do you suggest for map lighting?").
   A generated map's texture already holds its light: the generator painted the soft daylight, the shade under awnings
   and balconies and the dark in corners into it, so lighting it again darkens every shade twice. The glTF files also
   leave metalness unset, which reads as 1 (glTF's default), so until now every map drew as rough metal: lit by the room
   reflections and the sun's broad highlight only, the sky's light falling on nothing (map loading meant to draw them
   unlit since 2026-10-29, but that line had been cut off by a comment). Modes, chosen with ?light= or __g.light():
     grounded  the texture as made, the fighters' shadows on it, and the fighters lit to stand in it: one under a roof,
               an awning or a balcony loses the sun as the painted shade there has, and the sky's light from below takes
               the colour of the map's floor. The map casts no shadow (its shade is painted), so the sun's shadow map
               holds only what moves and can follow the camera, sharp near you
     baked     the texture as made and nothing else (what the menu's map picture shows)
     lit       the texture lit again by the sun and the sky, the map casting its own shadows: the usual game look
     pbr       the file's own material: the maps as they drew until now. It stays the default until the operator
               picks (proposed: grounded, side by side on all eight maps, 2026-11-30) */
import * as THREE from "three";
import { scene, sun, hemi } from "./core.js";

export const LIGHTS = ["grounded", "baked", "lit", "pbr"], DEFAULT_LIGHT = "pbr";
export const ML = { mode: null, meshes: [], mats: new Map(), floor: null, ground0: hemi.groundColor.clone(), whole: null, cover: new WeakMap(), t: 0 };
const CATCH = { value: .5 }, SHADE = .15, NEAR = 30;   // a fighter's shadow takes half the light off the floor; a fighter under a roof keeps 15% of the sun; the shadow map covers 30 m round the eye
/* the generated maps are painted as on a bright overcast day (soft light, dark only under things), so the sun that the
   fighters cast their shadows by stands high (70 degrees, from the same side as before): a short shadow at the feet that
   grounds them, not a long one across a floor painted without any */
const HIGH = new THREE.Vector3(Math.cos(70 * Math.PI / 180) * .832, Math.sin(70 * Math.PI / 180), Math.cos(70 * Math.PI / 180) * .555).normalize();
/* how much sky a fighter has over the chest: straight up counts twice, four ways at 60 degrees once each. A street
   between tall houses keeps most of it, an awning, a balcony or a roof takes it, as the painted shade under them says */
const SKY = [[0, 1, 0, 2], ...[0, 1, 2, 3].map(i => [Math.cos(i * Math.PI / 2) * .5, .866, Math.sin(i * Math.PI / 2) * .5, 1])];
/* the floor's colour (linear), from the texture under the faces that lie flat: the sky's light from below on a fighter */
function floorColour(meshes) {
  const S = 64, c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d", { willReadFrequently: true });
  const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), sum = [0, 0, 0]; let wsum = 0;
  for (const m of meshes) {
    const tx = m.material && m.material.map, G = m.geometry, P = G.attributes.position, UV = G.attributes.uv, I = G.index;
    if (!tx || !tx.image || !UV) continue;
    g.clearRect(0, 0, S, S); g.drawImage(tx.image, 0, 0, S, S); const px = g.getImageData(0, 0, S, S).data;
    const F = (I ? I.count : P.count) / 3, step = Math.max(1, Math.floor(F / 20000)), at = i => I ? I.getX(i) : i; m.updateWorldMatrix(true, false);
    for (let f = 0; f < F; f += step) {
      const i0 = at(f * 3), i1 = at(f * 3 + 1), i2 = at(f * 3 + 2);
      a.fromBufferAttribute(P, i0).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(P, i1).applyMatrix4(m.matrixWorld); d.fromBufferAttribute(P, i2).applyMatrix4(m.matrixWorld);
      n.crossVectors(b.sub(a), d.sub(a)); const area = n.length(); if (area < 1e-9 || Math.abs(n.y) < .8 * area) continue;   // flat faces only (the files' faces point either way: both count)
      let u = (UV.getX(i0) + UV.getX(i1) + UV.getX(i2)) / 3, v = (UV.getY(i0) + UV.getY(i1) + UV.getY(i2)) / 3; u -= Math.floor(u); v -= Math.floor(v);
      const k = (Math.min(S - 1, Math.floor(v * S)) * S + Math.min(S - 1, Math.floor(u * S))) * 4;   /* glTF textures are not flipped: v down the picture */
      sum[0] += area * lin(px[k]); sum[1] += area * lin(px[k + 1]); sum[2] += area * lin(px[k + 2]); wsum += area;
    }
  }
  return wsum ? new THREE.Color(sum[0] / wsum, sum[1] / wsum, sum[2] / wsum) : null;
}
/* the floor that catches shadows: the texture's colour, darker where the sun's shadow map holds something that moves.
   No light sums at all: a texture read, and on a desktop the shadow taps (phones draw no shadows: the texture alone) */
function catcher(sh) {
  sh.uniforms.catchK = CATCH;
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float catchK;")
    .replace("#include <lights_lambert_fragment>", "").replace("#include <lights_fragment_begin>", "").replace("#include <lights_fragment_maps>", "").replace("#include <lights_fragment_end>", "")
    .replace("vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;", [
      "float lit = 1.0;",
      "#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0",
      "\tif ( receiveShadow ) lit = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );",
      "#endif",
      "vec3 outgoingLight = diffuseColor.rgb * ( 1.0 - catchK * ( 1.0 - lit ) );"].join("\n"));
}
function material(m, mode) {
  const base = ML.mats.get(m); if (base[mode]) return base[mode];
  const tx = base.pbr.map || null, vc = !tx && !!m.geometry.attributes.color, o = { map: tx, vertexColors: vc, side: THREE.DoubleSide };
  let mat;
  if (mode === "baked") mat = new THREE.MeshBasicMaterial({ ...o, toneMapped: false });   // its colours are final: no second tone mapping
  else if (mode === "lit") mat = new THREE.MeshLambertMaterial(o);
  else { mat = new THREE.MeshLambertMaterial({ ...o, toneMapped: false }); mat.onBeforeCompile = catcher; }
  return base[mode] = mat;
}
export function initMapLight(root, mode) {   // after the map's visual and the sun are in place (game.js loadMap)
  ML.meshes = []; root.traverse(o => { if (o.isMesh) { ML.meshes.push(o); ML.mats.set(o, { pbr: o.material }); } });
  try { ML.floor = floorColour(ML.meshes); } catch (e) { ML.floor = null; }
  const sc = sun.shadow.camera; ML.whole = { pos: sun.position.clone(), tgt: sun.target.position.clone(), box: [sc.left, sc.right, sc.top, sc.bottom, sc.near, sc.far], radius: sun.shadow.radius };
  setMapLight(mode);
}
export function setMapLight(mode) {
  if (!LIGHTS.includes(mode)) mode = DEFAULT_LIGHT;
  ML.mode = mode; const near = mode === "grounded";
  for (const m of ML.meshes) { m.material = material(m, mode); m.castShadow = mode === "lit"; m.receiveShadow = mode === "lit" || near; }
  hemi.groundColor.copy(near && ML.floor ? ML.floor.clone().multiplyScalar(.85) : ML.ground0);
  const sc = sun.shadow.camera, W = ML.whole;
  if (near) { sc.left = sc.bottom = -NEAR; sc.right = sc.top = NEAR; sc.near = 1; sc.far = 260; sun.shadow.radius = 3; }   // a soft edge, as the painted shade has
  else if (W) { sun.position.copy(W.pos); sun.target.position.copy(W.tgt); [sc.left, sc.right, sc.top, sc.bottom, sc.near, sc.far] = W.box; sun.shadow.radius = W.radius; }
  sc.updateProjectionMatrix();
  return mode;
}
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
/* every frame (game.js render): the shadow map round the eye, and each fighter's share of the sun from the sky over the
   chest (SKY) against the map, ten times a second, eased in a sixth of a second; a fighter with a roof straight over the
   head casts no shadow (it would fall inside the painted shade) */
export function tickMapLight(dt, eye, fighters, W) {
  if (!ML.meshes.length || !W) return;
  const near = ML.mode === "grounded";
  if (near) { sun.target.position.set(Math.round(eye.x * 2) / 2, eye.y - 1.6, Math.round(eye.z * 2) / 2); sun.position.copy(sun.target.position).addScaledVector(HIGH, 120); }
  ML.t += dt; const probe = ML.t > .1; if (probe) ML.t = 0;
  for (const o of fighters) {
    const md = o.model, rim = md && md.sd && md.sd.rim; if (!rim || !rim.s) continue;
    let c = ML.cover.get(md); if (!c) { c = { k: 1, t: 1, up: true, cast: true }; ML.cover.set(md, c); }
    if (!near) { if (c.k !== 1 || !c.cast) { c.k = c.t = 1; rim.s.value = 1; casts(md.g, c.cast = true); } continue; }
    if (probe && md.g.visible) { let v = 0; _o.copy(md.g.position); _o.y += 1.3;
      for (const [x, y, z, w] of SKY) { _d.set(x, y, z); const open = !W.first(_o, _d, 30); if (open) v += w; if (w === 2) c.up = open; }
      c.t = SHADE + (1 - SHADE) * v / 6; }
    c.k += (c.t - c.k) * Math.min(1, dt * 6); rim.s.value = c.k;
    if (c.cast !== c.up) casts(md.g, c.cast = c.up);
  }
}
function casts(g, on) {   // a fighter's shadow off under cover and back after; the gun in hand changes, so it is looked up each time
  g.traverse(x => { if (!x.isMesh) return; if (!on && x.castShadow) { x.castShadow = false; x.userData.cast = 1; } else if (on && x.userData.cast) { x.castShadow = true; delete x.userData.cast; } });
}

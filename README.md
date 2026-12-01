# NG - Newground

A multiplayer first-person shooter in the browser, played on a new AI-generated world every day.
No install: open a link and play, on desktop or phone.

All modes and guns are on. New work is finished from start to end against [CHECKLISTS.md](CHECKLISTS.md), one
thing at a time, and a part can be switched off while it is in progress (`OFF` in `sim.js` for guns, `hidden` cards in
the menu for modes).

## What is in it

- **Netcode in the Counter-Strike tradition:** an authoritative 64-tick server that sends everyone else 64 times a
  second (compressed, about 10 KB/s a player), client-side prediction and reconciliation, other players drawn two
  updates plus the measured jitter in the past (about 40 ms on a steady line, as CS draws them), and lag compensation:
  the server rewinds to what the shooter saw, between ticks, and holds each shot to the player's usual lag so a modified
  page cannot reach back for a better moment. `server/nettest.mjs` measures hit registration under simulated latency.
- **CS weapons and their feel:** 32 items with CS:GO's damage, armour penetration and range falloff: pistols (Glock-18,
  USP-S, P250, Five-SeveN, Tec-9, CZ75-Auto, Desert Eagle), SMGs (MP9, MAC-10, MP7, UMP-45, P90), shotguns (Nova,
  XM1014), rifles (Galil AR, FAMAS, AK-47, M4A4, M4A1-S, SG 553, AUG, SSG 08, AWP), the Negev, the Zeus x27, the knife.
  Every gun its own hand-made spray pattern, none a copy of another's (a held spray walks all of it, at the gun's own
  rate of fire, through the whole magazine: the P90's 50 rounds too), spread that builds while spraying and recovers, tagging, wallbangs through thin walls, head,
  chest, stomach, arm and leg zones, CS armour and helmets, burst fire on the Glock and FAMAS.
  Each gun handles in its own way (spray recovery, how the view settles, the gun's kick, climb, twist, weight, flash and
  synthesized voice), and
  the drawn guns have their own recorded shots: a deep, barking AK, a lean, cracking M4, a suppressed USP-S.
  Every gun is one data record (`weapons.js`): ballistics, spread, recoil, feel, sound and look. Reloads can be
  cancelled as in CS (the magazine counts when it seats), a landing costs accuracy, taps recover faster than sprays,
  right click screws a silencer on the M4A4 (and off the USP-S and M4A1-S): the support hand takes it from the belt and
  screws it to the muzzle, a click a stroke; quieter, no tracer, steadier, less reach. A gun keeps its silencer as you
  left it, into the next round and in the hands of whoever picks it up.
  Each gun has its own muzzle flash, tracers every few rounds, and a Web Audio synthesizer can make every shot.
- **Grenades:** HE, flashbang, smoke, molotov and decoy, thrown, lobbed or bounced with real physics. Smoke blocks sight
  (for bots and for what the server sends), fire burns for 7 seconds and smoke puts it out.
- **Modes:** Deathmatch (the public room on today's map, or your own), Competitive (CS's short match with money, a buy
  menu, two bomb sites placed on every map automatically, the C4 planted and defused, round pay, halftime, spectating
  teammates after death, and votes), Wingman (2 v 2 on one site), Retakes (the bomb already down: hold the site or retake
  it), Gun Game (every kill hands you the next gun) and a daily challenge (8 kills against bots, fastest time wins, share
  your result), and a shooting range: every gun free, targets at 5 to 50 m that never shoot back, your accuracy,
  headshots, damage by zone and time to kill on screen, a reaction drill, the gun's spray pattern on a wall, a sound
  test (on a phone: the Range and Buy buttons), every model laid out on a table (open it holding one gun with `?range=ak`), and a grenade yard at the far end:
  a ring for each grenade (two smokes, a pop flash, a molotov, an HE) showing where to look, which click and where it
  lands, and after each throw from a ring whether it was on the mark or how far off and why. Each starts from its card in
  the menu, set up in one popup: your side, bots, their skill, freeze time.
  In the round modes everything is bought or taken from the dead, as in CS; the map's pickups (guns, armour, health,
  ammunition) belong to the respawn modes.
- **Watching it back:** a killcam through your killer's eyes, the round's best play replayed for everyone, damage numbers
  and a headshot sound, smoke lineups on every site, and lifetime stats per player name.
- **Movement:** Source-style running, air strafing and crouching, CS's landing slowdown, bunny hops and crouch-jumps.
  On the ground the body moves as Source's box does: it walks up anything a step high (18 units) and up slopes to 45
  degrees at full speed, down stairs without leaving the ground, and can stand over an edge. Raw mouse input.
- **Generated worlds:** maps made with Tencent HY-World, turned into a playable map (collision, phone version, spawns,
  bot navigation, menu preview) by one command, `tools/add-map.sh`. A public room changes to the next map of `maps/rotation.json`
  every day at midnight UTC (with `MAP_SKIP=1` an arrow beside "Next" skips ahead). Four ways to light a map are built in
  (`?light=grounded|baked|lit|pbr`, see AGENTS.md).
- **Bots** at four difficulties that play by the players' rules (the same movement and guns: they accelerate and stop,
  counter-strafe, crouch into bursts, jump, spray and pull against the recoil; they hear shots, runs and landings), and
  strafe, take cover, flank, buy, use grenades, plant, retake and defuse; a radar;
  team chat, radio calls and pings; a damage report and assists; private rooms with a 4-letter code; a leaderboard per
  map; recorded gun sounds heard in 3D, with echo from the surroundings, bullets that crack and whiz past; real models for the AK-47, M4 and Desert Eagle held in rigged first-person arms, the hands gripping each gun where its own shape says (grip, trigger, handguard, magazine), the trigger finger inside the guard on the trigger and the other fingers round the grip, pistols held two-handed with the thumbs forward, other players' hands on the same grips; a thin outline of the team's colour round every living fighter; spent cases thrown from each gun's own ejection port, muzzle flashes and tracers from each gun's own muzzle, sparks and bullet holes by calibre; touch controls on phones, drawn sharp there (up to twice the page's pixels, antialiased, the map's full texture, steps down and back up with the frame rate); settings (CS-scale sensitivity, FOV, volume, crosshair, weapon finish on every gun).

## Run it

Requires Node 20 or later.

```bash
cd server
npm install
node server.js            # http://127.0.0.1:8945
```

Open `http://127.0.0.1:8945/` in a browser. `PORT=` changes the port. The game also works under a path behind a
reverse proxy (for example `/play/`); proxy WebSocket upgrades for `ws`.

Useful environment settings: `PER_TEAM` (bots per side when a room fills, default 3), `DAILY_PERIOD` (seconds per map in
the rotation, default 86400), `STATE_DIRECTORY` (where the leaderboard is kept), `MAP_SKIP=1` (anyone may move the
public room on to the next map from the menu: for testing only).

## Add a map

Any 3D world exported as a GLB can become a map; ours come from Tencent HY-World (text or image to a 3D world, on
Tencent's site). One command does the rest:

```bash
tools/add-map.sh <world.glb> <id> "<Display name>" [--scale 35] [--activate] [--force]
```

It builds a collision mesh (about 200k faces), a desktop visual (compressed, half the triangles, 2048 px textures) and a
lighter phone visual, removes textures the game never uses, writes `maps/<id>.json`, checks the map is playable, and
renders a menu preview. It refuses a map with too little walkable ground, a walk shorter than 15 m or longer than 120 m,
or fewer than 3 safe spawns a team, and reports enclosed pockets and how much spawn ground each side has (spots at
least 4 m from the map's edge and not in a tight place: none refuses the map, fewer than 24 warns). Before the check, `tools/fillpits.mjs` guards the collision against
holes: an invisible floor tile in every hole of the ground, a lid on every small pit, and an invisible rail along a
large lower area (a street below a raised yard), so nobody can fall where they cannot climb back out; the check then
refuses a map with any pit left. Nothing reaches `maps/` until every step has passed.

The check also plays the map with the game's own movement: straight walks between walkable points (it refuses a map
where too many stop at something no higher than a step), routes walked the way bots walk them (it refuses one where
bots would keep having to glide past spots a body does not fit), floor cracks, and the time from each spawn to each
bomb site (it warns when attackers reach a site in under 8 s or defenders arrive less than 3 s ahead: Counter-Strike
gives the attackers well over 10 s, and a larger `--scale` gives the rounds that time). Then `tools/botcheck.mjs` plays
a three-minute bot-only Competitive match on it (no round finished, server errors or bots stuck most of the time refuse
the map; a lopsided side or no plants warn; `BOTCHECK=0` skips it), and `tools/vischeck.mjs` measures how the fighters
stand out against the map from 10-25 m (a warning only; `VISCHECK=0` skips it).
The raw upload is kept in `maps/originals/`.

- `--scale` sets metres per model unit (35 suits HY-World exports; try another value if the world looks too big or
  small, then compare the reported walk length).
- `--activate` adds the map to `maps/rotation.json`, the public room's rotation. Restart the server to load it, or set
  `RESTART_CMD` to a command that restarts it and the script runs it for you.
- Look around a map without playing: `http://127.0.0.1:8945/preview.html?map=<id>`.
- Play it locally: put its id alone in `maps/rotation.json` (or first in the list) and start the server; the public
  room opens on it. The room moves to the next map every `DAILY_PERIOD` seconds (default 3600; 86400 for a real day).

Needs Python 3 with `trimesh` and `fast_simplification` (`pip install trimesh fast-simplification`), Node with
`tools/package.json` installed (`cd tools && npm install`), and Google Chrome for the preview and the visibility check.

## Working on the code

Read [AGENTS.md](AGENTS.md) first: how the client, server and shared simulation fit together, the rules that
keep multiplayer correct, and traps already hit.

## Layout

```
index.html, game.js     the page and the client (rendering, input, prediction, HUD, menu)
client/*.js             the client's parts: core (renderer, scene), audio, fx, talk, comp, radar, nades, viewmodel, killcam, range, maplight
sim.js                  the simulation shared by client and server (movement, collision, weapons, navigation)
weapons.js              every weapon's numbers, one profile each (ballistics, spread, recoil, feel, audio, visuals)
models.js               player and weapon models
server/server.js        the authoritative game server (rooms, modes, bots, grenades, lag compensation, static files)
server/*test.mjs        tests: netcode (nettest), weapons and movement (feeltest), grenades (nadetest), Competitive (comptest)
maps/                   map definitions and their meshes
sounds/                 recorded gunshots, reloads, footsteps and explosions, all CC0 (see SOUNDS.md)
models/                 public-domain gun models and the first-person arms rig (see MODELS.md)
tools/                  the map pipeline and its checks, handlab (the first-person hands, gun by gun) and mixcheck (how loud each sound comes out)
vendor/                 three.js, three-mesh-bvh, spark
```

## Controls

WASD move, mouse aim and fire, Space jump, C crouch, Shift walk, R reload, 1 primary, 2 pistol, 3 knife (twice for the
Zeus), 4 grenades, 5 the bomb, Q last weapon, right click zoom (lob a grenade, burst on the Glock and FAMAS, the
silencer on the M4A4, M4A1-S and USP-S), E pick up or defuse, F inspect, B buy, Y and U chat, Z radio, middle click mark
a spot, Tab scores, K respawn if stuck. Phones get a touch stick and buttons for all of it (the Zoom button reads
Silencer on the guns that have one).

## License

GNO Network General Public License, version 6 or later (see `LICENSE.md`). The bundled maps were generated with Tencent
HY-World and carry its license terms (see `MAPS.md`). The recorded sounds are CC0 (see `SOUNDS.md`); the imported models are CC0 (see `MODELS.md`). `vendor/` holds third-party libraries under their own licenses.

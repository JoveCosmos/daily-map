# Working on NG - Newground

**How we work:** one thing at a time, finished from start to end against its checklist in `CHECKLISTS.md` (a gun has
11 stages, from its model to the operator playing it), and it can be switched off until then: guns in `sim.js` `OFF`
(nothing hands them out: pickups, buying, bots, the Gun Game ladder), modes as `hidden` cards in the menu. Do not open
new features beside the one in progress.

Notes for anyone changing this code, by hand or with a coding assistant: how the pieces fit, the rules that keep
multiplayer correct, and the traps that already cost time once. Read it before the first change.

## How it fits together

- **`sim.js` is the game.** Movement, capsule collision against the map, weapons (spread, recoil, damage, hit boxes)
  and bot navigation live here, and the **same file runs on the server and in the browser**. Anything that decides an
  outcome (where a player is, whether a shot hits) must be computed in `sim.js` from the inputs alone, never from
  `Math.random()`, the clock or the frame rate. Spread uses a seeded generator (`mulberry32`, seed from player id and
  command number) so client and server agree on every bullet. On the ground a player moves as Source's box does
  (`groundMove`: raised a step, `STEP` = 18 units, for the move across, then stood on the highest walkable floor under
  a disc as wide as the body, `support`); in the air, or when that fails, the capsule is pushed out of the map. Route
  links (`buildNav`) must fit a body, not only a centre line, and the bomb-site rule is here too (`bombSites`).
- **`weapons.js` holds every gun's numbers.** One profile per weapon in parts: `ballistics` (damage, head multiplier,
  armour ratio, falloff, wall penetration, rounds a minute, magazine, reserve, the reload split into its magazine out /
  in / bolt phases, mobility, tagging), `spread` (standing, crouched, running, in the air, on landing, the spray's own
  build-up), `recoil` (the spray pattern, recovery after a tap and after a spray), `feel` (the viewmodel's springs, FOV
  punch, shake, bob), `audio` (the recorded clip and the synthesizer's voice), `visuals` (flash shape, tracer every Nth
  round, case calibre) and an optional `silencer`. A class template (`CLASSES`: pistol, smg, rifle, sniper, shotgun,
  heavy) fills what a gun leaves out; `TEMPLATE` shows every field. Every gun has its own hand-made spray pattern
  (`PATTERNS`; a held spray stays on the last entry, so an automatic gun's pattern runs its whole magazine) and its own
  handling, flash and synthesized voice: feeltest fails a pattern that is another's scaled, mirrored or shared, and two
  guns of one class that feel alike. `flatten()` gives `sim.js` the flat `WEAPONS` table
  the rest of the code reads. **The order of `PROFILES` is the weapon's id on the wire (`WIDS`): append, never reorder.**
  A reload counts the new magazine when it seats (`phases.in`), so switching away after that keeps it (CS's reload
  cancel). The silencer state is `pflip`/`sflip` (the primary or pistol turned away from its default) and `silAt`
  (when a turn finishes); `silOn(s)` reads it, `out.sil` marks a shot, and the server applies its falloff. `equip()`
  clears it for a fresh gun, so a gun that is not fresh gets it back: a survivor's kit carries it into the next round
  (`kitOf`/`compKit`, `setFlip`) and a dropped gun carries it to whoever picks it up (`dropWeapon(..., fl)`), as in CS.
- **`server/server.js` is the authority.** It runs the simulation at 64 ticks a second, applies each player's queued
  commands, owns health, kills, pickups, bots and rooms, and sends each player the others every tick and its own state
  every other tick (`snapshot(full)`; the pickups only when they change; compressed). It rewinds other players to what
  the shooter saw when it checks a hit (lag compensation, at most 0.4 s back, between the two recorded ticks around the
  shot's view time) and holds that view time to the player's usual lag, 40 ms either way (`shotTime`). Bots are a set of
  keys and a mouse each tick (`botKeys`, `botRun`, `botTrigger`, difficulty in `BOTAIM`) run through the same `move()`
  and `weapon()` as players. It also serves the static files.
- **`game.js` is the client.** It predicts the local player by running `sim.js` on its own inputs, corrects itself when a
  snapshot disagrees (replaying the commands the server has not acknowledged yet), and draws everyone else
  interpolated two updates plus the measured jitter in the past (`interp`, 35-250 ms). It also does rendering, the HUD, the menu, settings and touch controls.
- **`client/` holds the rest of the client, one module per part:** `core.js` (renderer, scene, camera, URL switches,
  `$`, `nowS`, the download queue `inTurn`: no game state, safe to import anywhere), `audio.js`, `fx.js`, `talk.js`, `comp.js` (buy menu, lineups,
  sites, bomb), `radar.js`, `nades.js`, `viewmodel.js` (guns in hand, arms), `killcam.js`, `range.js` (the shooting range's numbers,
  panel, spray-wall pattern, grenade arc and models table) and `maplight.js` (how a generated map is lit). They import game state from
  `game.js` and `game.js` imports them back. Two rules make that work: **only the module that declares a variable
  assigns it** (an imported binding is read-only; other modules call a setter such as `setBlind`, `recoilFx`,
  `releaseMouse`), and **a module never reads `game.js` state while it loads** (that state does not exist yet; build
  such things in a function `game.js` calls, as `initViews()` does). A new file under `client/` is served as is.
- **Modes, grenades and the bomb are the server's alone.** Deathmatch, Competitive (money, buying, the C4, rounds,
  halftime, votes), Wingman (Competitive two a side on one site, `MODES.wing`), Retakes (`MODES.rt`: the bomb planted when the freeze ends,
  Ember spawned around it, set loadouts in `rtKit`, no buying), Gun Game (`LADDER`, `ggKit`, `ggLevel`;
  no pickups or drops), the daily challenge (`MODES.dc`, solo against four bots) and the shooting range (`MODES.range`,
  `RANGE`: one player on a code-built map, `rangeParts` in sim.js and `maps/range.json`; seven targets that never shoot,
  `dummyTick`; every buy free; endless ammunition, `rangeRefill`; the panel's switches arrive as `{t: "range"}`, and
  `{t: "range", go: "yard"|"line"}` moves the player; the reaction drill, `rangeDrill`; the grenade yard's lineups,
  `YARD`, solved once at start with the real grenade physics by `yardLineups` and sent in the welcome, a throw from a
  ring judged in client/range.js when its grenade goes off, which is why grenades going off, smokes, fires and fizzles
  name their thrower, `by`) live in `server.js`; `landing()` is the grenade flight shared by the bots' aim and the
  lineups (a molotov still in the air at 2 s goes out unless a floor is within 3 m under it); `DMLIKE` and
  `COMP` group them, and `game.js` mirrors that with `dmLike()` and `compLike()`; grenades fly there too (`tickNades`), and clients only draw what each snapshot
  lists (grenades, smokes, fires). The buy prices are kept in two places, `PRICE` in `server.js` and in `client/comp.js`: change
  both.
- **`models.js`** builds the soldiers and guns procedurally; most guns are a close relative's model with the parts that
  tell them apart (`VARIANT`). A few guns use a public-domain model instead (`IMPORTED`, files in `models/`, credits in
  MODELS.md): it is painted in the game's own materials and fitted to the code-built gun's box (muzzle, top, centre),
  so hands, flash and tracers need no change, and `?codeguns` shows the old one. A model file with a texture has a
  light cut for phones and for guns in other hands (`m-` file, `fileFor`): simplify it only after joining the vertices
  its texture islands split (each island simplified apart moves its border on its own, and the cut comes out torn into
  shards; MODELS.md). Weapon finishes repaint a gun's body
  materials (`applyFinish`); a gun with its own texture gets a finish copy of its material instead (`hyFinish`,
  `finShader`: the pattern projected from the gun's three sides in metres, the texture's light and dark kept, wood and
  brass left as they are; three.js drops `onBeforeCompile` when a material is copied, so a copy must set it again). The first-person arms (rebuilt 2026-11-24) are one rig for every arms file (upper arm,
  forearm, a twist bone half way and one at the wrist, hand, fingers; `models/arms-cc0.glb` here), posed in code every
  frame: `makeArms` in models.js places and turns each hand exactly, works the shoulder back from the hand so the wrist
  keeps a natural bend, picks the elbow round the reach circle and spreads the hand's turn over the twist bones; the
  sleeve does not turn with the forearm, the glove and its strap do. Where the hands go is client/hands.js: each gun's
  grip line, trigger, handguard and magazine measured off its own mesh by rays (`measure`, once per gun in idle time),
  fingers closed joint by joint until they meet the gun (`closeFingers`), reloads moving the support hand by the gun's
  parts at the reload sounds (`RELOAD`), the arms scaled by what is held (`MOUNT`). A pistol is held thumbs forward
  (`HAND.sup`): the support hand closes on the shooting hand's fingers as well as the grip (`fingerCaps`, `avoid`), and
  goes down a few millimetres where the trigger guard is in its index's way (a finger that touches before it bends stays
  straight). The trigger: `guardOf` reads the trigger guard's opening off the gun's side (a sideways ray every 3 mm
  round the grip's top, hit or miss, so a mesh that is not closed cannot fool it), the shooting hand's height and reach
  are checked against that opening, and the trigger finger tries many starts and keeps the one that meets the blade.
  Grips the rays along the gun misread (raked into the stock, or behind a magazine) are found again on that side
  picture (`sideGrip`). The silencer is screwed on and off by the support hand (`SILTURN`, in shares of the turn's
  time from weapons.js; `silPhase`, `placeSil` moves the real part): **a gun's silencer must be its own object named
  `silencer`** (`silOf` measures it as a tube in the gun's frame), and a gun built on another does not carry its base's.
  Other players' hands take their wrists' places from the same measured grip and handguard (`thirdGrips`,
  `setGrips`; the fighters' hands are not turned, they have no fingers). Every fighter's body gets
  a thin edge of its team's colour (`RIM`, `rimmed`): a copy of the body material per fighter on one shared shader, built
  on the smooth normal (the cloth's normal maps lit the whole body), switched by `sd.rim(0..1)`, which goes out as the
  fighter falls, so a lit outline always means someone alive. **`index.html`** holds the page, the menu and all CSS.
- **Bullets by calibre** (client/fx.js): `CAL` gives each gun its round, and the round sets the spent case (`CASES`,
  one instanced mesh a kind, 16 on phones, 40 on desktop), the tracer (`TRACE`) and the hole, dust and sparks (`HIT`).
  Bolt and pump guns throw their case when the bolt comes back (`CYCLE`), the rest at the shot. The case leaves the gun's
  own ejection port, measured off its mesh with the grip (`ejectPort`, `portOf`), wherever that gun is that moment: the
  one in your hands, or the one in the shooter's (`gun()` on a fighter). The muzzle flash, the muzzle light and the
  tracer start at the gun's own muzzle the same way (client/viewmodel.js `measureTip`, `tipFor`; your gun as posed that
  frame, `tipCam`; the silencer's end while it is on): a fixed point in front of the camera left the flash hanging off a
  kicking gun, and other players' flashes floated in front of their eyes.
- **The map switch is for testing.** With `MAP_SKIP=1` an arrow by the menu's "Next:" moves the public room on now
  (`/skipmap`). It is off by default: anyone could empty the public room with it every 5 seconds.
- **One way into a game.** The menu shows a card per mode (`#mgrid`); a card opens the setup popup (`#msetup`, `msOpen`)
  with only the rows that mode lists in `MODEINFO` (side for every mode, bots, their skill, freeze time) and one Start
  (`msGo`). Joining by code or invite link opens the same popup. `#play` is only Resume / Continue during a game. A new
  mode needs a card, a `MODEINFO` entry and its case in `msGo`.
- **Replays come from the server's record.** Every snapshot tick the server keeps each player's position, view, weapon
  and shots for 10 s (`record`, `e.hist`). A death sends the victim a short record (`sendKillcam`, message `kc`); a round's
  end sends everyone its best moment (`pickHighlight`, message `hl`). Only the dead or the finished round see it, so it
  gives the living nothing. The client plays both through one player (`KC`, `kcCamera`, `kcBodies` in client/killcam.js).
- **What is kept on disk** sits next to `boards.json` (or in `$STATE_DIRECTORY`): `stats.json` (lifetime numbers per
  player name, `/stats?name=`) and `challenge.json` (the daily challenge's runs, the last 30 days, `/challenge`). Names
  are free text, there are no accounts. None of these files belong in git.
- **Smoke lineups** are found by the server once per map, at start (`lineups()`, run by a warm-up room per map): it throws smokes from the attackers' route with the
  real grenade physics (`botAim`) and keeps two per site that land on it. Clients only draw them (`setLineups`).
- **Sound** is in client/audio.js: recorded clips (`sounds/`, SOUNDS.md, `CLIP_NAMES`) and code-made ones (cracks, impacts).
  The later parts of an action's sound (a reload's clicks, a silencer's threads, the bolt after your shot) wait on
  timers kept under who is acting: `later(key, ms, fn)`, `hush(key)`, `hush()` for all (`__g.snd.later(key)` counts
  them). game.js hushes yours when the gun changes, when a reload or a turn ends before its time or when you die, and
  another player's when their gun changes, they die or they fire a shotgun; a new round hushes everyone's. A sound
  tied to an action never goes on a bare setTimeout: it plays on after the action is cut short.
  `GUNCLIP` gives each gun its recording, pitch and (third number) its share of the street's echo; the drawn guns have
  their own recordings, kept whole: weight belongs in the recording, not in made-up layers (the AWP's old sine boom and
  replayed echo sounded like a drum machine).
  Anything with a place in the world plays through `at(pos, fn)`, which pans it, muffles it behind walls, delays it by
  distance and sends it to the echo; `probeEnv` sets the echo from how enclosed the listener is.
  `at()` never makes a sound quieter with distance: the caller's volume is the only falloff (`stepVol` for steps,
  `1 - d / 60` for shots). Levels are measured, not guessed: the recordings differ by up to 17 dB (the step clips are
  mastered hotter than the gunshots, the slide 17 dB hotter than the charging handle), so `TRIM` in `playClip` evens out
  the mechanism clips, and a new clip or a new volume is checked with `tools/mixcheck.mjs`. Footsteps sound every second
  footfall (`STRIDE`, 1.96 m, about 3 a second at a run) and sit well under the shooting: yours through a 2 kHz low-pass
  (`ownStep`), other players' falling with distance (`otherStep`); your reload under the gun's shot. The output ends in a
  limiter on its top 1 dB (`LIM`). Before 2026-12-01 your own steps were 4 dB under your AK spray and you and three bots
  running drowned it.
- **Maps** (`maps/<id>.json`) point to a visual mesh, a phone visual (fewer triangles, the same UVs), the visual's
  texture as its own file for phones (`visualTex`) and a collision mesh, plus a scale. The server
  loads every map in its list once; the public room rotates through `maps/rotation.json`.
- **A generated map's light is painted into its texture** (soft daylight, shade under awnings, dark corners). Its files
  leave metalness unset, which glTF reads as fully metal, so drawn with the file's own material a map is rough metal lit
  by reflections. `client/maplight.js` has four looks, `?light=grounded|baked|lit|pbr` (`__g.light(mode)` on a debug
  page): `grounded` the texture as painted with the fighters' shadows on it and the fighters darker under a roof,
  `baked` the texture alone, `lit` the texture lit again by the sun and sky, `pbr` the file's own material (the default
  for now, the look the game has had).

## Rules that keep multiplayer correct

1. **Change gameplay in `sim.js`, then restart the server.** If the client and server run different `sim.js`, prediction
   drifts and players rubber-band. Client-only changes (`game.js`, `index.html`, `models.js`) need no server restart.
2. **Never trust the client.** The server checks everything a command claims; it keeps each player's clock within
   0.25 s of real time (a client cannot bank idle time and fire a burst), runs at most 8 commands per tick, and caps the
   rewind. Keep it that way when adding actions.
3. **Do not send what a player should not know.** Snapshots are built per viewer: an enemy's position is sent only with
   line of sight, when very close, or briefly after being seen; unseen running enemies are sent as footsteps only.
   Enemy health is never sent. A new piece of state needs the same thought.
4. **Every player-state field lives in four places.** `newPlayer` and `copyPlayer` in `sim.js`, the snapshot's `me` in
   `server.js`, and the reconcile in `game.js` (the silencer's `pflip`, `sflip`, `silAt` are the latest: `pf`, `sf`, `sx`). Miss one and prediction drifts, or a copied array is shared between the
   prediction and the server's state. `copyPlayer` copies arrays and objects, never shares them.
5. **Measure netcode, do not eyeball it.** `server/nettest.mjs` connects protocol-level clients with simulated latency
   (`FAKE_LAG_MS`) and reports hit registration and prediction error. Run it after touching movement, weapons or the tick.
6. **An update without `me` is normal.** Every other update carries only the others, the events, grenades in flight and,
   when they changed, the pickups. Anything reading updates (the client's handlers, test clients) treats `me`, `gm`,
   `sm`, `fi`, `sp`, `dc` and `pk` as optional: a missing list means unchanged, never empty.

## Traps already hit (do not relearn them)

- A `//` comment added at the end of a line inside a longer line comments out the rest of it: use `/* */` when the line
  goes on. It keeps happening, and four times it went live unnoticed, because the file still parses and the page still
  loads: the feature just stops (the buy menu, the guns lying on the floor, the knife's sound, the maps' unlit look).
  Parse every edited file as a module
  (acorn), load the page, and before a commit read every hit of
  `grep -n -P '//(?:(?!https?:).)*?;\s+[A-Za-z_$][\w.$\[\]]*\s*(?:=[^=]|\()' *.js client/*.js server/server.js`.
- A HUD element whose CSS sets `display` ignores the `hidden` attribute: add `#id[hidden]{display:none}` with it.
- Code-built soldiers and guns are dozens of small meshes, a draw each: `mergeByMaterial` (models.js) joins the ones
  that share a material inside each group (the public build's phone draws 567 to 416). Keep a mesh you look up apart.
- **Shots land on whole ticks.** A gun's cycle (0.1 s for the AK) is not a whole number of ticks; rounding each gap up
  fired the AK at 549 a minute, and recovery that started "after the cycle" ran on the tick of every next shot, so a
  held spray never got past the pattern's first entries. The next shot carries the remainder, and recovery waits a tick
  past the cycle. feeltest fires through `weapon()` tick by tick: test guns that way, not their tables.
- **A route link must fit a body.** Links tested along a centre line alone passed under a stall's counter and between
  posts; the old bots glided along them and never noticed, walking bots stuck there. A stuck bot still glides to its
  next point after 1.5 s without headway; `tools/check.mjs` counts how often a map makes them.

- **The menu's layout belongs to CSS.** Never set `#start`'s `display` to `flex`, `grid` or `block` from JavaScript;
  only `"none"` (hide) or `""` (show, the stylesheet decides). Setting it once centred the whole menu and broke it.
- **Crouch is C, not Ctrl.** Ctrl+W, Ctrl+S and the like are browser shortcuts a page cannot block: Firefox closed the
  tab mid-game. Do not bind gameplay to Ctrl combinations.
- **Compressed meshes store positions as integers.** Meshes optimised with meshopt have quantized positions; convert
  them to Float32 **before** applying the map's transform, or the navigation finds a tenth of the walkable ground.
- **The map preloads while the menu is open.** Play must not hide the menu or lock the mouse until the map is loaded
  and the server answered, or players stare at the sky turning a camera nothing renders.
- **A dropped connection rejoins by reloading.** The page saves a "rejoin" note and reloads straight back into the
  room; do not try to rebuild a game on a dead socket.
- **Generated maps have holes and pockets.** A step or a jump over no ground within 6.5 m below is refused, and anyone
  4 m below the map is respawned. Holes and pits are filled in the collision when a map is added (`tools/fillpits.mjs`,
  shared finder `tools/pits.mjs`); K (respawn if stuck) stays as the last resort.
- **A floor has cracks: never test it with one ray.** The check that keeps you on the map looked under your centre
  alone in the air, and a running jump over a crack stopped dead mid-air. `overVoid` (sim.js) looks under the whole
  body, as the walk's edge guard does; anything new that asks "is there ground here?" should do the same.
- **The far ends of the map are not spawns.** `W.spawn` (the two ends of the longest walk) only anchors each side: those
  ends are by nature the most remote corners, often a dead-end alley at the map's edge. Spawns come from `spawnPoints`
  (sim.js): 4 m or more from the map's edge (found by flooding in from outside the map, so a crack is not an edge), a
  3 m line through the spot at its narrowest, open overhead. When every spot is in an enemy's sight the server takes the
  one farthest from them, and nobody spawns on top of anyone.
- **A teammate bot never blocks a human.** Players block each other as in CS, but bots in a narrow way held a player
  there for good. A human is not stopped by a teammate bot (the server's `othersOf`, the page's `blockers()`); the bot's
  own turn shoves it aside. Bots are still blocked by everyone.
- **Phones are a different machine.** They load a lighter visual (`visualMobile`), start without shadows, and judge
  performance by real frame time. Everything not in your own hands (other players' guns, floor guns and props, grenades
  in flight) draws from a copy with its colour map redrawn at 256 px (`smallMaps` in models.js): a generated model's
  512 px map each filled a phone's 40 MB budget in a Deathmatch. That memory went to the map: phones draw the light map
  mesh in the computer's 2048 px texture (`visualTex`, `mapTex` in game.js). Phones draw up to 2 pixels a page pixel
  (`PR_TOP`), every device multi-samples its edges, and every loaded texture is filtered anisotropically (`gltf()` in
  client/core.js). `quality()` in game.js steps the pixel ratio (and a computer's shadows) down and back up by the frame
  rate: two slow windows to go down, a loading hitch left out of its window, a step that did not help taken back, never
  below 1 on a phone. It once only went down, and a loading hitch left phones at 0.75 for good: keep it two-way. Test touch in landscape: a look-drag that starts on a button presses it.
- **Downloads go in turn, the map first.** A phone page once asked for all 50 models as it opened and all 80 sounds at
  Play; on a slow line (an iPhone at about 100 KB/s) the map waited behind them, was never even asked for, and the game
  never started. Models and sounds go through `inTurn(rank, job)` in client/core.js (a loader made by `gltf(rank)` queues
  by itself; `gltf()` without a rank, the map's, never waits): nothing starts until the map is in (`mapFirst`, or 10 s with
  no map asked for), then six at a time, the lowest rank first: 0 the arms and the six spawn guns, 1 the sounds, 2 the
  fighters, 3 the rest. A new model or sound needs a rank. A match can therefore start before the models are in, so
  whatever is built once from a model is built again when it arrives: the view (`rebuildViews`, once the spawn guns are
  in and again at the end), other players (`reskin`), the pickups (`renewPickup`) and a soldier's gun (`setWeapon` keyed
  by `gunKey`, which changes when that gun's model arrives).
- **Every file is checked on every load.** The server sends every file no-cache with a tag made from its content
  (`hashOf` in server.js), so a browser always asks, gets a 304 while the file is unchanged and the new file the moment
  it changes. Do not tag by size and time: a deploy that copies every file anew changes every tag, and every player
  downloads every model again. `/rooms` carries the page code's tag (`build`), and a page sitting in the menu reloads when
  it changes (`BUILD0` in game.js), so a new version reaches open pages; in a match the server's restart brings the page
  back fresh.
- **iPhone sound.** Safari mutes a page's sound with the silent switch unless the page asks for playback
  (`navigator.audioSession.type`, client/audio.js), and a call or Siri leaves the sound `interrupted`, Safari's own state
  beside `suspended`: the next touch, click or key resumes either (`wake`).
- **The HUD ignores the pointer.** `#hud` has `pointer-events: none` so overlays never block play; a panel with
  buttons (buy, radio, vote) needs `pointer-events: auto`, and on phones a z-index above `#touch`, which comes later in
  the page and covers everything.
- **A touch button acts through `press()` in `game.js`.** Its `data-key` does nothing until `press()` handles that code.
- **One writer per element.** Two places setting the same button each frame means the later one always wins: decide it
  in one place.
- **Grenades can leave the map.** A steep throw clears low walls; the server logs it and drops the grenade. Tests that
  throw should aim into the map.
- **A rigged model can draw at a size it does not measure.** A skinned mesh is measured in its bind pose but drawn
  through its bones; the imported AK came out far too big in the view. Imported guns are baked to plain meshes
  (`bakeSkins`), and a gun model returns inside a holder group because callers set its scale.
- **A sound recorded in a room carries the room.** Cut foley tight and dry (high-pass, the boom cut, the tail gated):
  the game adds the echo of where the player stands, and a second one baked into the clip sounds like a basement.
- **The page holds one map.** `getMap` keeps a single preload; a room on another map reloads the page with that map
  first (the rejoin note carries `map`). The daily challenge has its own map each day, so its Start reloads before Play
  (`dcqueue`). Without this, joining looped forever.
- **Leaving a page writes a rejoin note** that lasts 30 s: a test that opens another page right after lands back in the
  old room. Clear `sessionStorage` between test pages.
- **`?autoplay` never shows the phone's touch layer** (it only runs while playing for real), so taps there do nothing in
  that mode. Test phones by tapping through the menu like a player.
- **Other players' `alive` is 0 or 1.** It arrives in the snapshot as a number: test it as `o.alive` (truthy), never
  `=== false` or `!== false`, which read everyone as alive (the scoreboard never showed anyone else dead).
- **A message's `t` is its type.** A field called `t` in the same object overwrites it and the client drops the message
  (the challenge result did this once).
- **A phone panel fades the controls.** While scores, radio, buy, a vote or chat is open, or the player is dead, the body
  gets `tpanel` and the action buttons fade out; the stick and the panels' own buttons stay. Panels sit below the score
  bar. One writer sets `tpanel` (next to the scoreboard in `render`): add a new panel to that condition.
- **The phone's crouch button has its own input** (`TouchDuck`). It once toggled Ctrl, and when the keyboard crouch
  became C it silently did nothing. A touch button should never borrow a keyboard binding the player can change.
- **HUD text is cached.** About twenty HUD elements get a setter that skips an unchanged value (see "HUD writes only when
  the value changes" in game.js), because render() sets them every frame. Writing the same text through another
  route (a child element, `innerText`) bypasses the cache: use the same property.
- **Placed sounds have a budget** (`AT` in client/audio.js): HRTF only for near sounds and six at a time, distant ones dropped
  when many are playing, wall rays within 60 m. A new sound through `at()` inherits this; one played around it does not.
- **Headless test browsers join the game.** A test that is killed by a timeout can leave its browser running and
  connected as a phantom player. Close test browsers explicitly.

## Testing a change

- The shooting range is the test bench for a gun, a model or a sound: `?range=<gun id>` opens it holding that gun (the
  menu card "Shooting range" otherwise). Targets at 5 to 50 m, your numbers on screen, P for the panel: the gun's
  sound beside you, far off and behind a wall, its spray pattern on the spray wall, every model on the table behind you,
  and the grenade yard at the far end (the panel's "To the grenade yard"): a ring per grenade, and a note on each throw.
  Phones open the panel with a Range button and buy with Buy. Range targets never fire, so they never lose the 2 s of
  spawn protection a firing bot loses: the range takes it off them (a drill target is up for 1.6 s).
- `node server/feeltest.mjs`: the weapons and movement in `sim.js` against CS's numbers (damage and armour, spray and
  recovery, tap against spray, tagging, falloff, wallbangs, bursts, the Zeus, landing and bunny hops, landing spread,
  reload phases and reload cancel, the silencer, the AK's one-tap and the M4A4's two hits through a helmet; every gun's
  own pattern, handling and flash; a held spray and the rate of fire
  through `weapon()` tick by tick, every automatic gun through its whole magazine; steps, ramps, rough floors, ledges, the counter-strafe) and that prediction replays
  exactly. No server needed.
- The first-person hands: `node --experimental-websocket tools/handlab.mjs [game dir] [out dir] [guns]` poses the arms on each gun as the game does and
  saves six views at rest plus an eye-view strip of the draw, the reload and the inspect, with each wrist's bend in
  degrees; exit 1 on a page error or a wrist bent past a body's range.
- A map: `tools/check.mjs <id>` (its play tests need this `sim.js`; `SIM=<path>` checks against another build),
  `tools/botcheck.mjs <id> [seconds] [game dir]` (a bot-only Competitive match), `tools/vischeck.mjs <id> [game dir]`
  (how the fighters stand out; `SHOT=<prefix>` saves a few views).
- With a test server running: `server/nadetest.mjs` (all grenades through the protocol), `server/comptest.mjs` (a
  Competitive match with bots: buying, plants, defuses, halftime), `server/nettest.mjs` (hit registration).
- The sound mix, with a test server running: `node --experimental-websocket tools/mixcheck.mjs [url]` plays the game's own
  sound calls in a headless browser and measures how loud each comes out (K-weighted loudness at the output: your steps,
  shots, reloads and landing, other players' steps and shots at 3 to 40 m, an HE, you and three bots running), then checks
  the mix: your steps 12 dB under your AK spray, the running crowd 8 dB under it, a bot's steps 6 dB under its shots,
  faint at 25 m, a reload 3 dB under the gun's shot, nothing clipping but an HE's half dB. `tools/mixtests.js` repeats
  game.js's volumes: change the two together.
- Loading on a slow phone line, with a test server running: `node --experimental-websocket tools/slowload.mjs <port>
  <label> [KB/s] [latency ms] [seconds]` opens a phone page in a headless browser on a throttled line with an empty cache
  and prints when each map file was asked for and came in, when the page got into the match, and how the models and
  sounds followed (`ORDER=<n>` lists the first n requests, `DESK=1` a computer page). At 120 KB/s the game starts at
  about 55 s; before the downloads went in turn it had not started at 170 s. The phone graphics budget,
  `tools/perfgate.mjs <game dir>`, measures once the queue is empty (`netLeft()` in client/core.js).

- Run the server (`cd server && npm install && node server.js`), open `http://127.0.0.1:8945/`.
- `?autoplay&debug` starts a game straight away and exposes debug state, for scripted tests. It never captures the
  mouse, so what shows only while playing (the radar, the phone controls) stays hidden there; test those by playing.
- Server settings: `PORT` (default 8945), `DAILY_PERIOD` (seconds per map in the public room's rotation, default 86400).
- Competitive test settings: `FREEZE`, `ROUND_TIME`, `BOMB_TIME`, `HALF`, `TO_WIN`, `START_MONEY` (shorter matches),
  `BOMB_TO=<name>` (who carries the bomb), `TEST_PLANT=1` (a bomb already on A), `TEST_BOTS=ct,t` (bots per side),
  `DEBUG_COMP=1` (logs the carrier). In a browser, `?autoplay&debug` exposes `window.__g`; `__g.corr()` is the largest
  prediction correction seen, which should stay at 0 without other players; `__g.pk()` lists the pickups lying on the
  map and how many meshes each draws (0 means only its ring shows).
- Test-only server settings (never in production): `FAKE_LAG_MS`, `DM_TIME`, `GG_TIME` (Gun Game's clock), `DC_KILLS`
  (kills to finish the daily challenge), `ROUND_TIME`, `TO_WIN`, `SPAWN_AT=<weapon>`,
  `DEBUG_BOTS=1` (logs what bots decide every 30 s; an empty room pauses, so keep a client connected; `DEBUG_BOTS=2`
  also logs where they glide), `GHOST=1` (humans never spawn: bot-only matches).
- Hit registration, the measured way: `PER_TEAM=0 ROTATION=standin DUEL=1 NO_DEATH=1 FAKE_LAG_MS=150 node server.js`,
  then `node nettest.mjs ws://127.0.0.1:<port>/ws 30`, again with `NO_REWIND=1` to compare (2026-11-16: 96% against 11%;
  2026-11-23 with the page's own clock and delay: 94% at 150 and 300 ms). `BACKTRACK=1` tries a modified page reaching
  0.3 s back on its shots alone: they miss. Since 2026-12-01 nettest holds its fire while the runner is dead or
  spawn-protected and sorts each shot by its own shot event (hit, blocked by the map, miss); `hitRate` counts the shots
  that reached the runner (0, 100 and 200 ms: 100%; `NO_REWIND` at 100 ms: 31%; `BACKTRACK`: 10%). Without `NO_DEATH`
  the runner falls every few hits and the old number read 23-26%: not a regression, the test. `DEBUG_SHOTS=1` logs each
  shot (rewind, how far the ray passed the rewound chest, what it struck).
  `ROTATION=standin` matters: a generated map has no clear 12-18 m lane, and `DUEL` now refuses to start without one;
  the lane is checked from the shooter's eye to the runner's stomach, chest and neck every half metre of its strafe.
  Pace any protocol client by real time, as game.js does: commands faster than 64 a second queue on the server and
  every shot arrives later than the last.
- Check both a desktop browser and a phone (or a touch emulator in landscape).
- A server started in the background for a test: record node's own pid (`( cd server && exec node server.js ) & pid=$!`).
  `cd server && node server.js &` backgrounds a subshell, its pid is not the server's, and the server outlives the test.

## Sending work back

Small, focused changes are easiest to merge: one topic a pull request, with a sentence on how it was tested. For
gameplay, say what CS:GO does and how the change matches it. Keep the licence header and the map terms (`MAPS.md`).

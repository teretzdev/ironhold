# Mech kit data conventions

Plain data only: `mech-components.mjs` and the `mech-parts-*.mjs` modules must
stay free of three.js and Node imports.

## Mega menu

- The bottom bar has one `☰ Menu` label that opens the mega menu. The left
  column lists body parts (Legs, Torso / cockpit, ...); pick a body part, then
  pick one object to show that part alone, or `All <body part>` to show the
  whole group. Mouse over a body part on the mech outline next to the tabs to
  switch parts (click works too, and the tabs stay for keyboard use). A filter
  box above the object list narrows it by part name, note or set. Assemblies,
  battles, part sets and build tools sit under their own headings in the other
  columns. Each section shows only its heading until mouse over or keyboard
  focus (Tab to a heading to open it). The search box next to `☰ Menu` searches
  every part (name, note, set, body part, skill) and every menu view, and opens
  the chosen result. Escape clears the search or the part filter.
- View hashes still work: `#g:<groupId>` for a body part, `#p:<partId>` for one
  part, and the old keys (`#range`, `#refit`, `#config`, set keys, ...).

## Frames and units

- Units are metres. Forward is **+Z**, up is **+Y**, right is **+X**.
- Legs parts: origin on the ground under the mech, feet at `y = 0`, facing +Z.
  `mountY` is the top of the leg mount collar where the torso sits.
- Every other part: torso frame. Origin at the hip mount seam, +Y up, +Z front.
  `assembleMech` lifts these parts by `legs.mountY`.
- Pair parts are built for the right side (+X). `assembleMech` mirrors them to
  the left. Single-side parts take `side` (-1 shields, +1 weapons).
- Box coordinates are the **bottom centre** of the box. Cylinder coordinates
  are `x, z`, radius, then `y0..y1`.

## Muzzle points

- A muzzle is a fire/swing point in the part build frame. X is mirrored by
  `PartBuilder.side`, like a box.
- Add points with `p.muzzle(x, y, z, delay)` or leave the frozen point in
  `mech-muzzles.mjs`. `mech-muzzles.mjs` holds one explicit point for every part
  so box edits cannot silently move a fire point.
- `delay` (seconds, default 0) staggers multi-muzzle weapons. The training range
  reads it per point and cycles through the muzzle list for guns and rockets.
- Rules for a valid muzzle: it must be finite, sit at the front of the part
  (`z >= maxZ - 0.05`), and must not sit strictly inside a box.
- `window.__focusRange(id)` and the select box in the training range focus one
  class. `m` or the checkbox toggles muzzle markers.

## Mocap arm motion

- The source clips are from the CMU Graphics Lab Motion Capture Database
  (mocap.cs.cmu.edu, BVH conversion by Bruce Hahne, mirror
  `una-dinosauria/cmu-mocap`). CMU data is free for all uses; do not resell the
  data itself. Only the baked `mech-mocap-arms.mjs` is kept in the repo; the
  raw BVH files (about 24 MB) are not tracked.
- `mech-mocap-build.mjs` looks in `mocap/` first (ignored by git, used as a
  cache), so a complete cache builds with no network. Missing BVH files come
  from the public mirror. Pass `--offline` (or set `MOCAP_OFFLINE=1`) to stop
  with an error instead of fetching. The script parses the BVH files and writes
  `mech-mocap-arms.mjs`. It samples both arms at 30 fps in the chest frame
  (`Spine1`) and stores unit upper arm and forearm directions in the mech torso
  frame (x right, y up, z forward), plus the `hit` time of peak hand speed. Run
  `node mech-mocap-build.mjs build [--offline]` after changing clip windows, or
  `node mech-mocap-build.mjs scan <file.bvh>` to find hand speed peaks.
- In `mech-kit.html`, `buildArmRig` splits each side into an upper arm group
  (shoulder pivot) and a forearm group (elbow pivot). The hand weapon sits on a
  weapon group that pivots on the weapon grip; shields and arm muzzles ride on
  the forearm group, and hand weapon muzzles ride on the weapon group. During
  an `aim` idle, a gun or a flame attack, `aimArmWeapon` holds the weapon level
  and points its barrel at the range target (or straight forward when there is
  no target) while the arm keeps the mocap pose. Strike and rocket clips let
  the weapon follow the forearm again. `ARM_PLAN` picks the idle loop (`guard`,
  `sword_guard`, `aim`) and a list of real strike clips for each class. Every
  attack takes the next clip in the list, so consecutive attacks use different
  motion (`slash`, `slash2`, `slash3`, `slam`, `jab`, `cross`, `hook`,
  `uppercut`, `point`). Attack clips are time-warped so their fast frame lands
  on the hit.
- Arm rigs are on by default for any mech with arms, a hand weapon or a shield,
  so the range, arena, classes and sample views all use the mocap clips.

## Named sockets

- `p.socket(name, x, y, z)` adds a named anchor point; `mech-muzzles.mjs` stores
  frozen sockets too, exposed as `mech.sockets[partId]` entries.
- Current names: `grip` (hand weapons), `mount` (shields, arms), `exhaust`
  (backpacks), `feet` (legs).

## Legendary parts and skills

- Legendary parts live in `mech-parts-legendary.mjs` (`lr_*`, set `legendary`).
  Each part has `rarity: 'legendary'` and a `skill` object: `id`, `name`, `desc`,
  `kind`, `slot`, and attack values (`dmg`, `strikes`, `rounds`, `rockets`,
  `flame`, `interval`, `lunge`, `color`, `arc`, `both`).
- Skill kinds: `melee`, `gun`, `rocket`, `flame`, `beam`, `nova`, `barrier`.
  `slot` is the range muzzle key: `hand`, `shoulder`, `arms`, `legs`,
  `shoulders`, `back`, `torso`, `shield`, `extra`.
- `assembleMech(spec)` returns `mech.skills` for every equipped skill part.
  `specSkills(spec)` gives the same list without baking, and
  `skillRangeConfig(spec)` builds the range config that fires each skill in turn.
- `LEGENDARY_CLASSES` in `mech-components.mjs` holds the 10 range demo mechs
  (all 33 legendary parts fire their skill in the demo). The kit page shows them in **Legendary skills**, and all parts appear under
  the **Legendary armory** set button and in the part catalog.

## Hexapod tanks and speed walkers

- **Hexapod tanks**: `hex_legs` is a six-leg `hexapod` gait part. The kit page
  builds a live Moveen-style IK rig from its `hexJoints` and bone tags. The six
  legs walk in an alternating tripod gait. Two tank bodies sit on the legs:
  `hex_tank_body` (turret cannon, glass driver canopy) and `hex_carrier_body`
  (glass wrap cab, twin cab guns, cargo bay). Classes: **Hex Tank** (`hex_tank`)
  and **Hex Carrier** (`hex_carrier`).
- **Speed walkers**: `dart_legs` is a long-legged fast biped chassis. Two
  cockpit bodies have large glass canopies: `dart_canopy` (bubble canopy and
  nose blaster) and `kestrel_canopy` (wide twin-seat canopy and twin nose
  blasters). `dart_thruster` is their compact finned thruster pack. Classes:
  **Dart** (`dart`, 1.90 m/s) and **Kestrel** (`kestrel`, 1.70 m/s).
- Parts are in `mech-parts-hexapod.mjs` and `mech-parts-speedwalkers.mjs`, with
  gallery sets **Hexapod tanks** and **Speed walkers**.

## SandPiper launch from the Refit bay

- SandPiper uses the Refit bay storage. Open `mech-kit.html#refit` or press
  **Refit bay**, then press **SandPiper preset** to load its 4 parts on the pad
  (or open `mech-kit.html#sandpiper`, which opens the bay with the preset).
- Press **Start SandPiper** to enter its deploy-and-fire mode. The **◂ Refit bay**
  button in the HUD returns to the bay with the SandPiper preset on the pad.
  The class is `sandpiper` in `MECH_CLASSES`; its parts are in
  `mech-parts-sandpiper.mjs`.
- `B` or the Deploy pod button toggles the platform. The change takes
  `transform.deployTime` seconds (1.15 s). Movement, turning and firing are locked
  during the change. The pod lifts, the focus rail levels out and two outriggers
  fold down to the ground.
- Compact mode walks at 2.60 m/s and aims slowly. Platform mode walks at
  0.36 m/s and aims quickly. The view zooms to 1.8x on the platform; hold right
  mouse or Shift for the scope at 5.7x zoom. Left mouse fires the focus rail.
- W/S walk, A/D turn the legs, and the mouse or arrow keys aim. The HUD shows
  mode, speed, zoom, aim rate and hits.

## Refit bay: storage racks and a robot buddy

- Open `mech-kit.html#refit` or press **Refit bay**. The garage has a back wall
  with a roller door, side walls, wall lamps, a painted bay outline and a mech
  on a round service pad. Two component cabinets stand on the sides
  (Cabinet A left, Cabinet B right, 3 shelves x 2 bays = 12 bays), plus a
  tracked robot buddy with a lifting column and two IK arms, and two salvage
  pallets at the front corners.
- The cabinets show one kit group at a time, 12 parts per page (`REFIT.perPage`).
  The panel tabs pick the group, Prev/Next flip pages. Small parts sit full
  size; big parts are scaled down to fit a bay (`refitBayScale`).
- Click a shelf part in 3D (or use Auto refit / Cut off) to refit the mech. The
  buddy drives to the rack, takes the new part in its left hand, drives beside
  the mech, cuts the old part off with the saw on its right arm (sparks, 0.8 s),
  parks the old part in the rack bay the new part came from, then carries the
  new part to the mount and welds it on (0.6 s). The spec updates and the mech
  rebuilds. Click a mech part to cut it off and park it beside the racks
  (`salvage` spot). The body lifts on its column to reach high mounts.
- The **Configurator** is the default view (no hash). It uses the same bay
  scene and robot buddy: when a part select changes, the buddy fetches the new
  part from the rack, cuts the old part off and installs the new one. The spec
  is synced to `CONFIG` when the buddy finishes. Preset changes rebuild the
  scene at once. Clicking a shelf part or a mech part works here too.
- `REFIT_DEFAULT_SPEC` is the starting mech and `REFIT_SANDPIPER_SPEC` is the
  SandPiper preset. `window.__refit()` shows the bay state,
  `window.__refitSwap(slotKey, partId)` starts a swap,
  `window.__refitPresetSandpiper()` loads the SandPiper preset,
  `window.__refitStartSandpiper()` starts its deploy-and-fire mode,
  `window.__refitShelf(group, page)` sets the racks and
  `window.__stepRefit(dt, n)` steps the buddy animation.

## Checks

Run from the project root:

```
node mech-kit-check.mjs
```

It checks materials, finite values, positive sizes, one explicit muzzle per
part, muzzle safety, frozen weapon values, sockets, class and runner slots, and
the roster data. `validateKit()` runs the same part checks in the browser and is
exposed as `window.__kitCheck`.

## Class and roster data

`MECH_CLASSES`, `RUNNER_CLASSES`, `CLASS_RANGE`, and `RUNNER_RANGE` in
`mech-components.mjs` are the single source for the kit page and the range.
`mech-roster-40.mjs` is the separate 46-mech mocap/attack roster; `validateRoster`
checks it, and the check script runs it too.

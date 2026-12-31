# 3D: ring level

The model and renders in this folder are built from the WorldSmith generated map "IRONHOLD MECHA DEPOT - Ring Floorplan (WorldSmith Generated)" (item 54):

- Map file: `../maps/54_procgenMap_ironhold-mecha-depot-ring-floorplan-worldsmith-generated.map.json`
- Map image: `../images/54_procgenMap_ironhold-mecha-depot-ring-floorplan-worldsmith-generated.png`
- Raw API JSON: `../raw/54_procgenMap_ironhold-mecha-depot-ring-floorplan-worldsmith-generated.json`

The map was made with the WorldSmith map generator (algorithm `worldsmith-dungeon-v1`, seed 1837835159; presets: classic layout, medium map 64x46, 10 rooms). Room numbers match the depot key in the root `README.md`:

| Map room | Area |
| --- | --- |
| 1 | THE PIT (hub, entrance stairs at the south side) |
| 2 | BAY RING & BELT (round hall) |
| 3 | ARENA DOORS |
| 4 | GALLERY & MECH DISPLAY |
| 5 | CONSTRUCTION WORK AREA |
| 6 | MAINTENANCE WORK AREA |
| 7 | STAGING HALL & CRANES |
| 8 | PRACTICE LANE |
| 9 | ARMORY WORKSHOP & VAULT |
| 10 | WAREHOUSE |
| 11 | STAFF BARRACKS (south annex, map `room-10`) |
| 12 | MESS HALL (south annex, map `room-11`) |
| 13 | MEDBAY (south annex, map `room-12`) |
| 14 | COMMAND OFFICE (south annex, map `room-13`) |

Rooms 11-14, the staff hallway `hall-2` and doors `door-9`..`door-15` were added by hand to the south side of the map for the staff buildings. `hall-2` runs along the north side of the staff rooms: door-9 (practice lane), door-10 (gallery) and door-15 (THE PIT) open the hallway to the rest of the depot; door-11..door-14 open each staff room onto it.

`build-ring3d.mjs` reads the raw map JSON and builds the level from it: the 14 rooms (`room-0`..`room-13`), the doors `door-1`..`door-15`, `hall-1`, `hall-2` and the entrance stairs. Grid scale is 5.0 m per cell; the map origin sits at the hub centre. Room floors, walls, door openings with jambs and headers, the round hall, stairs, props and mechs are all placed from the map shapes. Mechs come from the component kit (`mech-components.mjs`, `MECH_ROSTER`) as in pass 7. The old hand-placed ring floorplan is no longer the source of the 3D level.

## Contents

- `ironhold-mecha-depot-ring.glb` — the model, in metres, Y-up: 168,136 vertices, 84,068 triangles, 4 materials, 6,002,108 bytes. Footprint 234 m by 119 m (x -107..127, z -72..47).
- `ring-collision.json` — 318 boxes, 1,493 oriented boxes, 58 cylinders and 3 arcs, 18 mechs with sizes and door-header clearance for gameplay.
- `renders/` — 1600x1000 stills: `topdown`, `overview`, `overview2`, `eye-pit`, `eye-ring`, `eye-gallery`, `eye-construction`, `eye-maintenance`, `eye-staging`, `eye-practice`, `eye-armory`, `eye-warehouse`, `eye-barracks`, `eye-medbay`, `eye-messhall`, `eye-command`, `eye-hall`. `manifest.json` lists them.

## Passes

| Pass | What it added |
| --- | --- |
| 1-3 | Geometry for the ring plan, signs and nameplates, six procedural textures with world-space UVs (tile sizes: floor and wall 4.0 m, mech armour 1.7 m, crates 1.5 m, hazard 1.15 m) |
| 4 | Normal and roughness maps for the six textures, surface atlas and emissive atlas, 71 materials merged to 4 draw calls, per-vertex tangents, collision export, viewer camera buttons, load bar and texture switch, softer fill lights |
| 5 | Smaller GLB: base, normal and roughness atlases embedded as JPEG (quality 90, 4:4:4) while the emissive atlas stays PNG, `COLOR_0` stored as normalized bytes, 16-bit indices. Size drops from 10.8 MB to 5.5 MB; renders stay the same |
| 6 | Quantized mesh attributes (`KHR_mesh_quantization`: normalized 16-bit positions, 8-bit normals and tangents) and the shared viewer module with walk-through, labels, orbit, maps, quality panel, collision overlay and deep links. Size drops from 5.5 MB to 4.0 MB |
| 7 | Mechs rebuilt from the component kit (`mech-components.mjs`, `mech-part-helpers.mjs`, `mech-parts-*.mjs`): each mech is a `MECH_ROSTER` spec assembled by `assembleMech`, and the `mech()` helper scales it under its height limit. The kit page `mech-kit.html` shows the 8 mech classes walking and fighting. Size grows from 4.0 MB to 5.5 MB (5,459,504 bytes), 151,328 vertices, 75,664 triangles. The kit now has 367 parts (27 hero, 4 Simian), 17 `MECH_ROSTER` specs (including `simian`), and 14 kit samples. Pass 8 reuses the kit with 18 mechs and lowers the GLB to 5,447,436 bytes |
| 8 | Rebuilt from the WorldSmith generated map (item 54): walls, floors, door openings, the round hall, stairs and props all come from the map rooms and doors; 18 kit mechs placed from the map; new viewer config with map rooms, doors, walkable shapes, cameras and 10 area lights (30 lamps); collision export rebuilt |
| 9 | Staff annex: map 54 gets rooms 11-14 (staff barracks, mess hall, medbay, command office) and doors 9-12 with props, signs and lights; GLB 164,124 vertices, 82,062 triangles, 5,900,712 bytes; collision 272 boxes, 1,493 oriented boxes; renders add four eye-level views |
| 10 | Staff hallway (`hall-2`) replaces the direct annex doors: doors 9-15 open the hallway to the practice lane, the gallery and THE PIT and to each staff room; hallway end caps, ceiling strip and lamps. THE PIT arena floor lift, shown lowered: six sunken spaces in two rows of three with a hazard frame, rib lines, a glow line under each rim and a piston boss. New `eye-hall` camera. GLB 168,208 vertices, 84,104 triangles, 6,004,028 bytes; collision 319 boxes, 1,493 oriented boxes; renders add `eye-hall` |
| 11 | Fix door-10: the two gallery shelves move west of the door-10 opening (`x < -41`), so the shelf no longer blocks the path from the gallery to the staff hallway; mess hall and medbay connect to spawn. Rebuild GLB, collision data and renders (same 168,208 vertices, 84,104 triangles, 6,004,028 bytes; 319 boxes, 1,493 oriented boxes) |
| 12 | Door clearance export: `build-ring3d.mjs` measures the free width across every room link (`freeGap` in the 0.45..2.6 m collision band, 15 doors, hall-1, hall-2, 2 blast doors) and lists the mechs whose turning circle fits (`doorClearance` in `ring-collision.json`). No geometry change: GLB and renders stay the same (168,208 vertices, 84,104 triangles, 6,004,028 bytes; 319 boxes, 1,493 oriented boxes) |
| 13 | Settle the arena blast doors: both red blast panels move north of the arena doorways to the wall (z -4.9..-0.3), parked open beside door-2 and door-4, so the full 4.88 m arena doorways are clear for tall mechs (7 mechs fit door-2 and door-4). `doorClearance` now measures clearance between the 0.45 m step band and the 5.3 m header, adds `passage` and `clearHeight`, and records the blast panels as `passage: false`, `state: parked open`, `clearWidth: 0`, `walkerFits: false`, `mechsPass: []`. Same GLB/vertex/byte counts (168,208 vertices, 84,104 triangles, 6,004,028 bytes; 319 boxes, 1,493 oriented boxes); overview, overview2 and topdown renders rebuilt. Web and Unity door cards show clear width, headroom, state and mech pass count |
| 14 | Full first-person play test in the built Unity player (`-ringplaytest`, 51 checks): scripted key and mouse input through the `Update` handlers covers mouse look drag, orbit drag / wheel, `[` `]` over all 17 cameras, `O` / `W` / `Esc` / `L` keys, WASD / arrows / Shift run, and a collision-grid A* room tour (`RingRouter` in `RingCollision.cs`) that walks into all 14 rooms with mouse-drag steering and held `W`. Closing an info card now clears its screen rect so a click there starts a drag. No geometry change: same GLB and collision counts |
| 15 | Fix the hall-2 split: `build-ring3d.mjs` stops door-9 and door-10 tunnel side walls at the staff hallway (`sideHoles`) and cuts a hall wall only where a door crosses its wall thickness band, so `hall-2` is one open corridor x -105..-20 and door-9 / door-10 open into it (not into the barracks / medbay behind the wall). `hall-2` clear width 4.18 m fits 4 mechs. GLB 168,136 vertices, 84,068 triangles, 6,002,108 bytes; collision 318 boxes, 1,493 oriented boxes; renders rebuilt (eye-hall, eye-gallery, eye-practice, overview, overview2, topdown, manifest). RingVerifier 58 checks (adds hall-2 clearance, corridor lanes and a walk door-9 -> hall-2 -> door-10), play test 51 checks |
| 16 | Door info cards (web viewer and Unity) show the names of the mechs that fit beside the count, e.g. `7 of 18 mechs fit: IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM)`. Names resolve duplicate mech keys (VANGUARD-7 and VANGUARD-7 GALLERY) in `data.mechs` order. Unity card rows size to their text, so long name lists wrap inside the card. Play test 52 checks (adds a door-9 card name check). Docs list the mechs that fit each door. No geometry or data change: same GLB and collision counts |

## Materials

| Material | Source materials | Maps |
| --- | --- | --- |
| `ring_world` | 14 floors, corridor floor, 2 walls, 3 crates, hazard, 7 mech armours | base + normal + roughness atlas |
| `ring_emissive` | 14 zone trims, `trim_2_glow`, `screen`, `lamp`, `spark`, `door_red`, 14 signs, 13 nameplates | emissive atlas |
| `ring_solids` | `ground`, `concrete`, `metal`, `metal_dark`, `hazard_dark`, `rock`, `panel`, `pipe`, `belt` | none (vertex colour only) |
| `glass` | display-case glass, kept separate because it is translucent | none (alpha blend) |

Base textures and colours are stored as per-vertex colour (`COLOR_0`, normalized bytes) that multiplies the base atlas. The surface atlas is 2048x1024 (six 504 px cells at 512 px pitch with a 4 px wrapped gutter); the emissive atlas is 4096x4096. The PNG files in `assets/ring/tex/` are the source images; `ring-glb.mjs` embeds each atlas as whichever is smaller: the PNG or a JPEG at quality 90 with 4:4:4 colour. That keeps the base, normal and roughness maps as JPEG and the flat emissive map as PNG. Primitive indices use 16 bits when a primitive has at most 65,535 vertices. The Khronos validator reports 0 errors, 0 warnings, 0 infos, 0 hints.

## Collision export

`ring-collision.json` is written by `build-ring3d.mjs` on every build. Units are metres; +Y is up; the floor is y = 0.

| Field | Content |
| --- | --- |
| `doorHeaderY` | 5.3 m, the underside of every door header |
| `clearance` | Tallest and widest mech, height margin, `mechsPassDoorHeaders` |
| `mechs` | Every mech: centre, height, max radius, width (turning circle), part count |
| `collision` | Blockers that cross the walking band y = 0.45..2.6 m: axis-aligned boxes, oriented boxes (OBBs), cylinders, round-wall arcs. Low floor trim under 0.45 m (step-over height, such as the bay decks in the round hall) and overhead parts (headers, trusses, lights) are left out |
| `doorClearance` | Room links (15 doors, hall-1, hall-2, blast-west, blast-east): `passage`, `clearWidth` (widest free span across the link, `freeGap`, between y 0.45 m and the 5.3 m header, every 0.5 m over the middle 60 % of the link), `clearHeight` (5.3 m header for passages, 0 for blast panels), `walkerFits` for the 0.76 m walker, `mechsPass` (mech keys whose turning circle fits the width and height), `headerY`, `state`, `kind`, plus `narrowestDoorWidth` and `mechsFitNarrowest` |
| `doorClearance` blast doors | `blast-west` / `blast-east` are red panels parked open on the arena walls beside door-2 / door-4 (`passage: false`, `state: parked open`, `panelY: [3.5, 5.32]`, `clearWidth: 0`, `clearHeight: 0`, `walkerFits: false`, `floorPassageOpen: false`, `mechsPass: []`). They are not passages; the arena doorways are door-2 (west) and door-4 (east) |

Current export: 18 mechs. Tallest mech 4.96 m (0.34 m margin under the 5.3 m door headers); widest mech 7.12 m (full turning circle).

Walkable areas and room-to-room links are not exported; take them from the map rooms and doors in item 54, or use the wall and portal collision shapes.

Door clear widths and the mechs that fit (2026-12-31, full height from the 0.45 m step band to the 5.3 m header; mech turning circle 2 x max radius). Names are the mech label names; the web viewer and Unity door cards show the same list.

| Door | Clear width | Mechs that fit (of 18) |
| --- | --- | --- |
| door-1 | 4.50 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-2 | 4.88 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-3 | 4.88 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-4 | 4.88 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-5 | 4.50 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-6 | 4.50 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-7 | 4.88 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-8 | 3.38 m | STRIPPED HULL |
| door-9 | 4.90 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-10 | 4.88 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-11 | 4.98 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-12 | 4.98 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-13 | 4.98 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-14 | 4.52 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-15 | 4.98 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| hall-1 | 4.98 m | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| hall-2 | 4.18 m | VANGUARD-7, VANGUARD-7 (GALLERY), STRIPPED HULL, STAGED FRAME A (SAW FIEND) |
| blast-west | no passage | none (parked panel) |
| blast-east | no passage | none (parked panel) |

Mech widths: champion 4.28, vanguard 4.12, vanguard gallery 4.02, colossus 4.28, phantom 4.98, stripped 2.52, stagedA 4.0, stagedB 4.28. The 10 wider mechs (5.04..7.12 m) fit no door. `hall-2` is open end to end from x = -105 to -20: door-9 and door-10 tunnel walls stop at the hallway and the hall north wall is closed behind them. The 4.18 m hall-2 width comes from the wall pilasters along the hallway.

## Commands

From the repo root:

```
npm install
npm run ring:build      # textures, atlases, GLB, ring-collision.json
npm run ring:validate   # Khronos glTF validator on the GLB
npm run ring:render     # 16 stills into renders/ (starts serve.mjs itself)
npm run ring:all        # build + validate + render

Full rebuild and check chain (GLB + collision, 17 stills, Unity assets, Unity scene, RingVerifier, Windows player, play test):

    node rebuild-ring.mjs   # from the repo root; options: --skip-renders, --skip-player, --profile, --release
npm run serve           # then open http://127.0.0.1:4180/ring-3d.html
```

`CHROME_PATH` picks a browser for the renders. `RENDER_BASE` overrides the server URL.

## Viewer

`ring-3d.html` uses the shared viewer module `level-viewer.mjs` with the config `ring-viewer.config.mjs` (cameras, lights, room and door labels, walkable shapes, spawn point, all from map item 54). It shows 42 lights (one main lamp and two softer fill lamps per area, 14 areas).

- Camera preset buttons along the bottom switch between the 17 cameras (`[` and `]` cycle).
- `Free orbit` (`o`): drag to rotate, wheel or pinch to zoom, shift-drag or right-drag to pan.
- `Walk-through` (`w`): first-person at 1.7 m eye height; WASD or arrows move, Shift runs, drag or click to lock the mouse to look, Esc exits. Movement uses the collision shapes in `ring-collision.json` and the walkable shapes in the config (14 rooms, 15 doors, hall 1, hall 2 staff hallway and the 5 steps of the entrance stairs, which go down to y = -0.55 m).
- `Labels: on/off` (`l`): room, door and mech labels over the level. Click one to jump the camera to it and open an info card (area, centre, ceiling, size; door clear width and header height; mech height, width and radius).
- `Surface textures: on/off` (`t`) and the Surface maps panel: base colour, normal, roughness and emissive maps switch separately, with a normal-strength slider (0 to 2).
- Quality & speed panel: FPS, draw calls, triangles, and High / Medium / Low presets (shadows, pixel ratio, fill lamps).
- `Collision: on/off` (`c`): wireframe overlay of collision boxes, oriented boxes, cylinders, arcs, walkable floor, door openings and mech clearance volumes.
- A load bar shows progress while the GLB loads.
- `?render=1` hides all overlays for headless stills; `?ui=1` forces them on. Deep links: `?cam=`, `?mode=walk|orbit`, `?labels=0|1`, `?maps=base,normal,rough,emissive`, `?normal=1.5`, `?quality=high|medium|low`, `?collision=1`. The page updates the URL as state changes.
- Keyboard: `h` hides or shows the HUD, `Esc` returns to the preset cameras.
- Script hooks: `window.__setCam(name)`, `window.__setTextures(on)`, `window.__setMode('walk'|'orbit'|'cam')`, `window.__setLabels(on)`, `window.__setQuality(q)`, `window.__setCollision(on)`, `window.__state()`, `window.__walkState()`, `window.__ready`, `window.__error`, `window.__camNames`.

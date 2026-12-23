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

`build-ring3d.mjs` reads the raw map JSON and builds the level from it: the 10 rooms (`room-0`..`room-9`), the doors `door-1`..`door-8`, `hall-1` and the entrance stairs. Grid scale is 5.0 m per cell; the map origin sits at the hub centre. Room floors, walls, door openings with jambs and headers, the round hall, stairs, props and mechs are all placed from the map shapes. The old hand-placed ring floorplan is no longer the source of the 3D level.

## Contents

- `ironhold-mecha-depot-ring.glb` — the model, in metres, Y-up: 100,704 vertices, 50,352 triangles, 4 materials, 5,396,436 bytes. Footprint 234 m by 104 m (x -107..127, z -72..32).
- `ring-collision.json` — collision shapes, 18 mechs with sizes and door-header clearance for gameplay.
- `renders/` — 1600x1000 stills: `topdown`, `overview`, `overview2`, `eye-pit`, `eye-ring`, `eye-gallery`, `eye-construction`, `eye-maintenance`, `eye-staging`, `eye-practice`, `eye-armory`, `eye-warehouse`. `manifest.json` lists them.

## Passes

| Pass | What it added |
| --- | --- |
| 1-3 | Geometry for the ring plan, signs and nameplates, six procedural textures with world-space UVs (tile sizes: floor and wall 4.0 m, mech armour 1.7 m, crates 1.5 m, hazard 1.15 m) |
| 4 | Normal and roughness maps for the six textures, surface atlas and emissive atlas, source materials merged to 4 draw calls, per-vertex tangents, collision export, viewer camera buttons, load bar and texture switch, softer fill lights |
| 5 | Smaller GLB: base, normal and roughness atlases embedded as JPEG (quality 90, 4:4:4) while the emissive atlas stays PNG, `COLOR_0` stored as normalized bytes, 16-bit indices |
| 6 | Rebuilt from the WorldSmith generated map (item 54): walls, floors, door openings, the round hall, stairs and props all come from the map rooms and doors; new cameras and 10 area lights (30 lamps); collision export rebuilt |

## Materials

| Material | Source materials | Maps |
| --- | --- | --- |
| `ring_world` | 10 room floors, corridor floor, walls, 3 crates, hazard, 7 mech armours | base + normal + roughness atlas |
| `ring_emissive` | 10 area trims, `trim_2_glow`, `screen`, `lamp`, `spark`, `door_red`, 10 signs, mech nameplates | emissive atlas |
| `ring_solids` | `ground`, `concrete`, `metal`, `metal_dark`, `hazard_dark`, `rock`, `panel`, `pipe`, `belt` | none (vertex colour only) |
| `glass` | display-case glass, kept separate because it is translucent | none (alpha blend) |

Base textures and colours are stored as per-vertex colour (`COLOR_0`, normalized bytes) that multiplies the base atlas. The surface atlas is 2048x1024 (six 504 px cells at 512 px pitch with a 4 px wrapped gutter); the emissive atlas is 4096x2048. The PNG files in `assets/ring/tex/` are the source images; `ring-glb.mjs` embeds each atlas as whichever is smaller: the PNG or a JPEG at quality 90 with 4:4:4 colour. That keeps the base, normal and roughness maps as JPEG and the flat emissive map as PNG. Primitive indices use 16 bits when a primitive has at most 65,535 vertices. The Khronos validator reports 0 errors, 0 warnings, 0 infos, 0 hints.

## Collision export

`ring-collision.json` is written by `build-ring3d.mjs` on every build. Units are metres; +Y is up; the floor is y = 0.

| Field | Content |
| --- | --- |
| `doorHeaderY` | 5.3 m, the underside of every door header |
| `clearance` | Tallest mech 5.0 m, widest mech turning circle 4.8 m, height margin 0.3 m, `mechsPassDoorHeaders: true` |
| `mechs` | 18 mechs: centre, height, max radius, width (turning circle), part count |
| `collision` | 231 boxes, 992 oriented boxes, 45 cylinders and 3 round-wall arcs that cross the walking band y = 0.05..2.6 m. Overhead parts (headers, trusses, lights) are left out |

Walkable areas and room-to-room links are not exported; take them from the map rooms and doors in item 54, or use the wall and portal collision shapes.

## Commands

From the repo root:

```
npm install
npm run ring:build      # textures, atlases, GLB, ring-collision.json
npm run ring:validate   # Khronos glTF validator on the GLB
npm run ring:render     # 12 stills into renders/ (starts serve.mjs itself)
npm run ring:all        # build + validate + render
npm run serve           # then open http://127.0.0.1:4180/ring-3d.html
```

`CHROME_PATH` picks a browser for the renders. `RENDER_BASE` overrides the server URL.

## Viewer

`ring-3d.html` shows 30 lights (one main lamp and two softer fill lamps per area, 10 areas).

- Camera preset buttons along the bottom switch between the 12 cameras.
- `Surface textures: on/off` turns the atlas base, normal and roughness maps off and on; signs, trims and glow lamps stay.
- A load bar shows progress while the GLB loads.
- `?render=1` hides all overlays for headless stills; `?ui=1` forces them on; `?cam=eye-pit` picks a start camera.
- Script hooks: `window.__setCam(name)`, `window.__setTextures(on)`, `window.__ready`, `window.__error`, `window.__camNames`.

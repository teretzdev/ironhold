# Hub & Spoke level: pipeline

This level follows map 52 (hub-and-spoke). That layout is **superseded and not canon**: the layout of record is the ring floorplan in `worldsmith/mecha-depot/layout/ironhold-floorplan-topdown.png`. Everything here is kept for reference only.

## Passes

| Pass | What it added | Main outputs |
| --- | --- | --- |
| 1 | First blockout: 8 rooms from map 52, mechs and props | `ironhold-mecha-depot-hubspoke.glb`, `renders/` (do not change) |
| 2 | Corridor and door widening to 9 m, door headers at 5.4 m, prop moves, mech scale fit | `ironhold-mecha-depot-hubspoke-v2.glb`, `renders-v2/` |
| 3 | Six procedural textures on floors, walls, crates, hazard strips and mech armour (world-space UVs in metres) | `assets/hubspoke/tex/*.png` |
| 4 | Normal and roughness maps, texture atlases, 61 materials merged to 3 draw calls, per-vertex tangents, gameplay export, viewer controls, more lights | atlases, `hubspoke-gameplay.json`, new `renders-v2/` |
| 5 | Smaller GLB: JPEG for the base, normal and roughness atlases (PNG for the flat emissive atlas), normalized byte `COLOR_0`, 16-bit indices | GLB drops from 10.7 MB to 5.3 MB; renders unchanged |
| 6 | Quantized mesh attributes (`KHR_mesh_quantization`: normalized 16-bit positions, 8-bit normals and tangents) and the shared viewer module with walk-through, labels, orbit, maps, quality panel, collision overlay and deep links | GLB drops from 5.3 MB to 3.9 MB; `hubspoke-glb.mjs` now re-exports `ring-glb.mjs` |
| 7 | Mechs rebuilt from the component kit (repo root: `mech-components.mjs`, `mech-part-helpers.mjs`, `mech-parts-*.mjs`): each mech is a `MECH_ROSTER` spec assembled by `assembleMech`, and the `mech()` helper scales it under its height limit. The kit page `mech-kit.html` shows the 8 mech classes | GLB grows from 3.9 MB to 4.6 MB (4,643,152 bytes), 135,540 vertices, 67,770 triangles; rebuilt `hubspoke-gameplay.json`, `renders-v2/` |

## Files

| Path | Role |
| --- | --- |
| `worldsmith/mecha-depot/maps/52_...map.json` | Input map (item 52) |
| `draw-hubspoke-map.mjs` | Draws the labeled map picture `worldsmith/mecha-depot/images/52_..._labeled.png` from the map JSON |
| `hubspoke-textures.mjs` | Makes the six seamless 512x512 textures plus `_n` normal and `_r` roughness maps |
| `hubspoke-atlas.mjs` | Packs the surface atlas (base, normal, rough) and the emissive atlas |
| `build-hubspoke-3d.mjs` | Builds geometry, colliders, atlases, the GLB and the gameplay JSON |
| `hubspoke-glb.mjs` | GLB writer: textures, vertex colours, tangents |
| `mech-components.mjs`, `mech-part-helpers.mjs`, `mech-parts-*.mjs`, `mech-parts-heroes.mjs`, `mech-parts-simian.mjs`, `mech-kit.html` (repo root) | Shared component kit: 367 parts (including 27 hero class parts and 4 Simian parts), 17 `MECH_ROSTER` specs (including `simian`), 14 kit samples, 8 `MECH_CLASSES`, `assembleMech`, and the kit browser page |
| `yard3d-geom.mjs` | Small mesh bag and quad helpers |
| `hubspoke-3d.html` | Viewer page (uses `level-viewer.mjs` and `hubspoke-viewer.config.mjs`) |
| `validate-glb.mjs` | Khronos glTF validator wrapper |
| `render-hubspoke.mjs` | Renders the 11 stills to `renders-v2/` over headless Chrome |
| `serve.mjs` | Local static server on `http://127.0.0.1:4180` |
| `assets/hubspoke/` | Room signs and mech nameplate images |
| `assets/hubspoke/tex/` | Textures, derived maps and atlases |
| `worldsmith/mecha-depot/3d/ironhold-mecha-depot-hubspoke-v2.glb` | Current level model |
| `worldsmith/mecha-depot/3d/hubspoke-gameplay.json` | Collision, walkable graph and door clearance |
| `worldsmith/mecha-depot/3d/renders-v2/` | 11 stills and `manifest.json` |

## Commands

Needs Node 20 or later. From the repo root:

```
npm install
npm run map        # redraw the labeled map picture
npm run build      # textures, atlases, GLB, gameplay JSON
npm run validate   # Khronos glTF validator on the GLB
npm run render     # 11 stills into renders-v2/
npm run all        # build + validate + render
npm run serve      # then open http://127.0.0.1:4180/hubspoke-3d.html
```

`npm run render` starts `serve.mjs` itself when nothing answers at `http://127.0.0.1:4180`. Set `CHROME_PATH` to pick a browser; the script also finds Chrome or Edge in the usual Windows and Linux paths. `RENDER_BASE` overrides the server URL.

### Curated repo

`.gitignore` ignores every path except a short whitelist. To add a file to the repo, add its path to that whitelist first, then `git add` it. A fresh clone has the same rules as this working copy.

## Textures and UVs

Each base texture is 512x512, seamless and deterministic. `hubspoke-textures.mjs` also writes a tangent-space normal map (`<name>_n.png`, from the luminance height) and a metallic-roughness map (`<name>_r.png`, G = roughness, B = 255 so the material metallic factor still applies).

The builder projects UVs in world metres for materials with `mat.uvWorld` (floor and ceiling faces use x,z; walls along x use z,y; walls along z use x,y). Sign, nameplate and trim quads keep their 0..1 bag UVs.

| Texture | Tile size | Used by |
| --- | --- | --- |
| `floor_deck` | 4.0 m | `floor_1`..`floor_8`, `corridor_floor` |
| `wall_panel` | 4.0 m | `wall`, `wall_dark` |
| `crate_wood` | 1.5 m | `crate`, `crate_dark` |
| `crate_metal` | 1.5 m | `crate_metal` |
| `hazard_stripes` | 1.15 m | `hazard` |
| `mech_armor` | 1.7 m | `mech_light`, `mech_steel`, `mech_frame`, `mech_dark`, `mech_red`, `mech_blue`, `mech_hazard` |

Base textures multiply the material base colour, which is stored as a vertex colour (`COLOR_0`).

## Atlases and draw calls

`hubspoke-atlas.mjs` builds:

- Surface atlas: `atlas_base.png`, `atlas_normal.png`, `atlas_rough.png`, each 2048x1024. The six 512 px maps sit in a 3x2 grid of 504 px cells at pitch 512 with a 4 px wrapped gutter, so mip levels do not bleed into the next cell.
- Emissive atlas: `atlas_emissive.png`, 4096x2048. 8 room signs (1024x512), 11 mech nameplates (512x256) and 11 solid swatches (128x128) for the 8 zone trims and the `screen`, `lamp`, `spark` glow colours.

The builder then merges the 61 source materials into 3 vertex-coloured materials:

| Material | Source materials | Maps |
| --- | --- | --- |
| `hubspoke_world` | 8 floors, corridor floor, 2 walls, 3 crates, hazard, 7 mech armours | base + normal + roughness atlas |
| `hubspoke_emissive` | 8 zone trims, `screen`, `lamp`, `spark`, 8 signs, 11 nameplates | emissive atlas |
| `hubspoke_solids` | `ground`, `concrete`, `metal`, `metal_dark`, `hazard_dark`, `rock`, `panel`, `pipe`, `glass` | none (vertex colour only) |

Result: 3 primitives and 3 materials (was 61), 135,540 vertices, 67,770 triangles, about 4.6 MB (4,643,152 bytes). Per-vertex tangents are written for the `hubspoke_world` primitive so the normal map needs no runtime tangent space. The Khronos validator reports 0 errors, 0 warnings, 0 infos, 0 hints.

Size choices in `ring-glb.mjs` (the shared writer; `hubspoke-glb.mjs` re-exports it, pass 5 and 6):

- Each PNG texture is compared with a JPEG at quality 90, 4:4:4 colour, mozjpeg; the smaller file is embedded. The base atlas becomes JPEG (245 KB instead of 1,807 KB), the normal map JPEG (382 KB instead of 2,022 KB), the rough map JPEG (264 KB instead of 894 KB); the flat emissive atlas stays PNG (283 KB). Texture images drop from 5.0 MB to 1.2 MB.
- `COLOR_0` is stored as normalized bytes (4 per vertex) instead of 4 floats: 429 KB instead of 1.7 MB.
- Indices use 16 bits when a primitive has 65,535 vertices or fewer: 322 KB instead of 629 KB.
- Mesh attributes are quantized with `KHR_mesh_quantization` (pass 6; byte sizes from that build): positions are normalized 16-bit integers over one box that covers the whole level (node translation and uniform scale restore metres; about 3.2 mm steps), normals and tangents are normalized 8-bit integers, and vertex strides are padded to 4 bytes. Positions drop from 1.29 MB to 0.86 MB, normals from 1.29 MB to 0.43 MB and tangents from 1.75 MB to 0.43 MB. Three.js `GLTFLoader` supports the extension natively.

## Gameplay export

`hubspoke-gameplay.json` is written by `build-hubspoke-3d.mjs` on every build. Units are metres; +Y is up; the floor is y = 0.

| Field | Content |
| --- | --- |
| `rooms` | 8 rooms: number, map id, area name, shape, world centre, radius (round rooms) or inner bounds (rect rooms), ceiling height 6 m |
| `portals` | 7 doors, gate and halls that join rooms: centre, clear width (9 m), header height (5.4 m), `mechPass`, corridor rect, lore `access` |
| `doorClearance` | Clear width and header height, tallest and widest mech, margins, `mechsPassAllDoors` |
| `graph` | Nodes (8 room centres + 7 portal centres) and edges (portal to room, with length), connectivity from THE PIT |
| `walkable` | Floor shapes: 8 rooms and 7 corridor rects |
| `mechs` | Every mech: key, centre, height, max radius, width (turning circle), part count |
| `collision` | Blockers that cross the walking band y = 0.05..2.6 m: axis-aligned boxes, oriented boxes (OBBs), cylinders, round-wall arcs. Overhead parts (headers, trusses, lights) are left out |

Walkable band check: `mechMaxHeight` 4.96 m against the 5.4 m header (margin 0.44 m) and `mechMaxWidth` 7.12 m against the 9 m doors (margin 1.88 m). Mechs come from the component kit; the `mech()` helper reduces a mech's height if it would pass its limit. The build fails if the graph does not reach all 8 rooms.

## Viewer

`hubspoke-3d.html` uses the shared viewer module `level-viewer.mjs` with the config `hubspoke-viewer.config.mjs`; rooms, doors, walkable floor and mechs come from `hubspoke-gameplay.json`. It shows the level with 24 lights (one main lamp and two softer fill lamps per zone).

- Camera preset buttons along the bottom switch between the 11 cameras (`[` and `]` cycle).
- `Free orbit` (`o`): drag to rotate, wheel or pinch to zoom, shift-drag or right-drag to pan.
- `Walk-through` (`w`): first-person at 1.7 m eye height; WASD or arrows move, Shift runs, drag or click to lock the mouse to look, Esc exits. Movement uses the collision shapes and the walkable rects, circles and corridors in `hubspoke-gameplay.json`.
- `Labels: on/off` (`l`): 8 room labels, 7 door labels and 11 mech labels. Click one to jump the camera to it and open an info card (room number, area, centre, ceiling, size; door clear width, header height, access, mech pass; mech height, width and radius).
- `Surface textures: on/off` (`t`) and the Surface maps panel: base colour, normal, roughness and emissive maps switch separately, with a normal-strength slider (0 to 2).
- Quality & speed panel: FPS, draw calls, triangles, and High / Medium / Low presets.
- `Collision: on/off` (`c`): wireframe overlay of collision shapes, walkable floor, door openings and mech clearance volumes.
- A load bar shows progress while the GLB loads.
- `?render=1` hides all overlays for headless stills; `?ui=1` forces them on. Deep links: `?cam=`, `?mode=walk|orbit`, `?labels=0|1`, `?maps=base,normal,rough,emissive`, `?normal=1.5`, `?quality=high|medium|low`, `?collision=1`.
- Script hooks: `window.__setCam(name)`, `window.__setTextures(on)`, `window.__setMode('walk'|'orbit'|'cam')`, `window.__setLabels(on)`, `window.__setQuality(q)`, `window.__setCollision(on)`, `window.__state()`, `window.__walkState()`, `window.__ready`, `window.__error`, `window.__camNames`.


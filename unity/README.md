# IRONHOLD ring level — Unity 3D conversion

This folder converts the IRONHOLD ring level (the WorldSmith.io map item 54
level in `worldsmith/mecha-depot/3d-ring/`) to a Unity project.

Unity project: `unity/IronholdRing/` — Unity Editor 6000.3.29f1 (Unity 6),
built-in render pipeline, no extra packages.

## What is converted

| Web viewer / repo | Unity project |
| --- | --- |
| `ironhold-mecha-depot-ring.glb` (150k verts, 4 materials, embedded atlas) | `Assets/Ring/Data/ring-mesh.bytes` → `Assets/Ring/Generated/RingMesh.asset` (168,136 verts, 84,068 tris, 4 submeshes) + `Assets/Ring/Textures/` |
| `ring-viewer.config.mjs` (cams, rooms, doors, walkable, spawn, walk speed, zone lights, fog, mech names) | `Assets/Resources/ring-data.json` (read by `RingStore`) |
| `ring-collision.json` (318 boxes, 1,493 obbs, 58 cylinders, 3 arcs, `doorClearance`, `mechs`) | same data in `ring-data.json`, used by `RingCollision` and the labels |
| `level-viewer.mjs` walk-through (floorAt, hitsShape, canStand, walk step) | `Assets/Scripts/RingCollision.cs` (`RingCollision`, `RingWalker`) — exact port |
| viewer cameras / orbit / walk / HUD | `Assets/Scripts/RingViewController.cs` (cam presets, orbit, walk, OnGUI HUD) |
| viewer room / door / mech labels, info cards, `L`, `T`, `Q` keys | `RingViewController.cs`: 51 labels (14 rooms, 19 doors, 18 mechs), click to jump and open the info card, surface map toggle, quality high / medium / low |
| viewer shaders (glTF PBR + emissive + glass) | `Assets/Shaders/RingWorld.shader` (`_MapsOn` for the texture toggle), `RingSolid.shader`, `RingEmissive.shader`, `RingGlass.shader` |
| viewer lighting (hemisphere, sun key, cool fill, warm rim, 14 zone lamps + 28 fill lamps, linear fog) | `RingSceneBuilder.SetupEnvironment`: Trilight ambient, 3 directional lights, 14 zone + 28 fill point lights, linear fog 300..620 |

Mesh conversion: the GLB is decoded by `unity/tools/prepare-ring-unity.mjs`
(KHR_mesh_quantization aware), node translation/scale is applied, X is negated
for Unity's left-handed space, normals/tangents are mirrored, UV v is flipped
(glTF top-left origin → Unity bottom-left). Triangle order is kept: the X
mirror already turns glTF front faces into Unity clockwise front faces.

Gameplay coordinates stay in map space (+x east, +z south) with the same
numbers as `ring-collision.json` and `ring-viewer.config.mjs`. The C# code
converts to Unity world positions only when it places objects:

    Unity position = (-mapX, y, mapZ)

## Scene

`Assets/Scenes/RingLevel.unity` is built by `Ironhold > Build Ring Scene`
(`Ironhold.EditorTools.RingSceneBuilder.Build`):

- `IRONHOLD MECHA DEPOT - RING LEVEL`
  - `Ring Model` — MeshFilter + MeshRenderer (RingWorld, RingEmissive, RingSolid, RingGlass)
  - `Lighting` — Sun Key, Fill Cool, Rim Warm, Zone Light 1..14, Fill Light 1..28
  - `Main Camera` — Camera + AudioListener + `RingViewController` (starts on `overview`)

Fill lamps come from `ring-viewer.config.mjs` `zoneLight.fillOffsets` (2 per
zone, colour 0.65 zone + 0.35 white, y = min(zone y - 0.4, 4.4), web intensity
70 → Unity 0.58). Unity zone lamps use range 55 m for the web 95 m; fill lamps
use 41 m for the web 70 m. Pixel light count is 8.

## Controls

- `[` `]` or HUD Prev / Next — previous / next camera preset (17 presets: topdown, overview, overview2, 14 eye views)
- Mouse drag — orbit (in Orbit mode) or look (in Walk mode); wheel — orbit zoom
- `W` — enter walk-through mode at the last position (spawn first time; first person, eye 1.7 m, radius 0.38 m, speed 4 m/s, Shift 8 m/s)
- `O` — toggle orbit mode; `Esc` — close the info card, else back to camera presets
- Walk: `WASD` / arrows move, left/right arrows turn, drag to look
- `L` or HUD Labels — show / hide room, door and mech labels (doors under 75 m, mechs under 62 m, in Walk mode under 70 m); click a label to jump the camera there and open its info card (`X` or `Esc` closes it)
- `T` or HUD Maps — surface maps on / off (base, normal, roughness)
- `Q` or HUD Quality — high (soft shadows, fill lamps, maps) / medium (no shadows, fill lamps, maps) / low (no shadows, no fill lamps, no maps)
- HUD buttons: Walk, Orbit, Prev, Next, Cameras/Exit, Labels, Maps, Quality

## Commands

Run from the repo root (Git Bash on Windows):

```bash
# One script: build GLB + collision, web stills, Unity assets, scene, verifier, player, play test
node rebuild-ring.mjs
# options: --skip-renders  --skip-player  --profile (windowed frame profile)  --release (zip)
```

Individual steps:

```bash
# 1. Regenerate Unity assets from the ring GLB, config and collision data
node unity/tools/prepare-ring-unity.mjs

# 2. Build the ring scene (script compile + mesh, materials, scene)
"/c/Program Files/Unity/Hub/Editor/6000.3.29f1/Editor/Unity.exe" -batchmode -quit \
  -projectPath "$(pwd -W)/unity/IronholdRing" \
  -executeMethod Ironhold.EditorTools.RingSceneBuilder.Build \
  -logFile "$TEMP/unity-build.log"

# 3. Run the checks and render screenshots to unity/IronholdRing/Screenshots
#    (no -quit: the verifier exits the editor with code 1 when a check fails or a gap is found)
"/c/Program Files/Unity/Hub/Editor/6000.3.29f1/Editor/Unity.exe" -batchmode \
  -projectPath "$(pwd -W)/unity/IronholdRing" \
  -executeMethod Ironhold.EditorTools.RingVerifier.RunChecks \
  -logFile "$TEMP/unity-verify.log"

# 4. Build a Windows player (Build/ is ignored by git)
"/c/Program Files/Unity/Hub/Editor/6000.3.29f1/Editor/Unity.exe" -batchmode -quit \
  -projectPath "$(pwd -W)/unity/IronholdRing" \
  -executeMethod Ironhold.EditorTools.RingSceneBuilder.BuildWindowsPlayer \
  -logFile "$TEMP/unity-player.log"

# 5. Play test / profile / shots in the built player
unity/IronholdRing/Build/IronholdRing.exe -batchmode -ringplaytest -logFile "$TEMP/ring-playtest.log"
unity/IronholdRing/Build/IronholdRing.exe -ringprofile 240 -screen-fullscreen 0 -screen-width 1600 -screen-height 900 -logFile "$TEMP/ring-profile.log"
unity/IronholdRing/Build/IronholdRing.exe -batchmode -ringcam overview -ringshot "$TEMP/shot.png" -logFile "$TEMP/ring-player-run.log"
# walk start: -ringwalk <x> <z> <yaw>   orbit start: -ringorbit
# full window with labels + card (needs a visible desktop): -ringuishot shot.png -ringlabel MEDBAY
```

Or open `unity/IronholdRing` in Unity 6000.3.29f1 and use the `Ironhold` menu.

## Verification (run 2026-12-31)

`RingVerifier.RunChecks`: **58 passed, 0 failed, 0 gaps**. The run exits with code 1 when a check fails or when a room or walk check is a gap (an isolated room).

- Data: 318 boxes, 1,493 obbs, 58 cylinders, 3 arcs, 36 walkable shapes, 14 rooms, 19 doors, 28 fill lamps, 18 mech names, 19 door-clearance links (15 doors, 17 passages).
- Scene: 1 mesh renderer, camera, 3 directional + 14 zone + 28 fill = 42 point lights, 4 Ironhold shaders, mesh counts match (168,136 verts, 84,068 tris, 4 submeshes).
- Door clearance: all 15 doors, hall-1 and hall-2 fit the 0.76 m walker; narrowest door door-8 3.38 m fits only the stripped mech; the arena blast panels are parked open on the wall beside door-2 / door-4 (`passage: false`) and their centres are not walkable; door-2 and door-4 each fit 7 mechs; `mechsPass` matches clear width and 5.3 m headroom for all 17 passages.
- Staff hallway `hall-2`: one open corridor from x = -105 to -20 (3 lanes clear at z = 16.5 / 17.5 / 18.5, 1,203 samples); clear width 4.18 m at the wall pilasters fits 4 mechs; walker route practice lane (-82.5, 8) → door-9 → hall-2 → door-10 → gallery (-37.5, 8) in 15.8 s. Door-9 and door-10 open into hall-2; the wall behind the hallway is closed (no direct leak into the barracks or medbay).
- Flood fill parity with the JS reference: 353,161 reachable cells of 353,450 standable (JS: 353,206 of 353,495; small difference is float vs double rounding on cell edges). All 14 rooms connect to spawn.
- Walker follows grid paths at 4 m/s from spawn to 14 rooms: pit, ring, arena, gallery, construction, maintenance, staging, practice, armory, warehouse, barracks, mess hall, medbay, command office.
- Entrance stairs: 5 steps down to floor -0.55 m, stops at z = 29.93 (stairs end at 30.0).
- Stops: pit east wall x = 19.33; gallery display-case glass z = -3.17 (glass at -3.55).
- Screenshots rendered: overview, topdown, eye-pit, eye-ring, eye-gallery, eye-staging, walk-ring, walk-gallery, walk-stairs (in `unity/IronholdRing/Screenshots/`).
- Windows player rebuilt (115,612,478 bytes, 0 errors) and run in batch mode:
  - `-ringplaytest`: **52 passed, 0 failed**. Scripted key and mouse input through the `Update` handlers: labels (51), fill lamps (28), `_MapsOn` material, `]` / `[` camera next/prev and a full cycle forward and back over all 17 camera presets, label projection, `L` key labels off/on, MEDBAY card open/close, door card lists mech names, quality high/medium/low, texture toggle, `O` key orbit with mouse drag, wheel zoom and `Esc` back, `W` key walk at spawn (eye 1.70 m), walk mouse look drag (yaw/pitch and camera rotation), no turn without the button held, pitch clamp 1.45 rad, WASD / arrow keys / Shift run, walk into all 14 rooms with a collision-grid A* route steered by mouse drag and held `W` (one check per room plus a summary), stairs floor and bottom stop, pit wall stop, glass stop, blast panels parked, camera at the walker. See `unity/RELEASE.md` for the full list.
  - `-ringprofile 240` (windowed, hidden 640x480 window in this session, Intel UHD 630, high): overview avg 0.31 ms / p95 0.35 ms / max 0.45 ms / 3217 fps; walk-ring avg 0.31 ms / p95 0.35 ms / max 0.41 ms / 3188 fps. See `unity/RELEASE.md` for the limits of this number.

Release packaging and the play test details are in `unity/RELEASE.md`.

## Door clearance, blast doors and mech pass (2026-12-31)

`build-ring3d.mjs` measures each room link across its cross-section between
the 0.45 m step band and the 5.3 m door header (`freeGap`, every 0.5 m over
the middle 60 % of the link). It exports `doorClearance` into
`ring-collision.json`, `ring-data.json` and the info cards. Each passage has
`passage: true`, `clearWidth` and `clearHeight` (5.3 m); a mech passes when
its turning circle (2 x max radius) fits `clearWidth` and its height fits
`clearHeight`.

Mechs that fit each link (of 18), in card and label name order:

| Link | Clear width | Mechs that fit (of 18) |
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
| hall-2 (staff hallway) | 4.18 m | VANGUARD-7, VANGUARD-7 (GALLERY), STRIPPED HULL, STAGED FRAME A (SAW FIEND) |
| blast-west | no passage (`passage: false`) | none (parked panel) |
| blast-east | no passage (`passage: false`) | none (parked panel) |

Mech widths are the full turning circle (2 x max radius). The 7 that pass the
4.5 m doors are IRONHOLD CHAMPION (4.28), VANGUARD-7 (4.12), VANGUARD-7 GALLERY
(4.02), COLOSSUS FRAME (4.28), STRIPPED HULL (2.52), STAGED FRAME A (4.0) and
STAGED FRAME B (4.28); PHANTOM STEALTH UNIT (4.98) also passes the 4.98 m links.
The 10 wider mechs (5.04 to 7.12 m) pass no door.

- Arena blast doors: settled as open. Both red blast panels (y 3.5..5.32) are
  parked on the arena wall north of each arena doorway (z -4.9..-0.3), clear of
  the openings. They are not passages (`passage: false`, `clearWidth: 0`,
  `walkerFits: false`, `mechsPass: []`) and their centres (25, 0) and (70, 0)
  are solid wall. The arena doorways are door-2 (west, 4.88 m, 7 mechs) and
  door-4 (east, 4.88 m, 7 mechs). Before this change the panels hung across
  part of those openings at y 3.5..5.32 and blocked tall mechs.
- Info cards: the blast door card shows `Passage: none (panel only)`,
  `State: parked open`, `Panel: y 3.5..5.32 m` and the arena doorway to use.
  Passage cards show Connects, Clear width, Headroom, State and Mech pass
  (count of 18 and the names of the mechs that fit, e.g. door-8 shows
  `1 of 18 mechs fit: STRIPPED HULL`). The web viewer shows the same list.
- Staff hallway fix (2026-12-31): door-9 and door-10 tunnel side walls now stop
  at hall-2 instead of running through it, and the hall north wall is cut only
  where a door crosses its wall band. `hall-2` is one open corridor from
  x = -105 to -20 and links door-9, door-10, door-15 and doors 11-14. Door-9 and
  door-10 open into the hallway, not through the wall behind it into the staff
  barracks or medbay. The hallway is 4.18 m wide at its wall pilasters, so 4
  mechs fit it.

## Known gaps

- Not converted from the web viewer: the collision debug overlay (`C`), the
  fly/jump cameras, separate base / normal / roughness / emissive map switches
  with the normal-strength slider, and deep links. `T` toggles all surface maps
  together.
- `-ringuishot` (full window with labels and card) needs a visible desktop
  window; it could not be viewed in this headless session, so the OnGUI label
  and card drawing is checked by data / projection / open-close checks only.
- The play test uses scripted input through the `Update` handlers; physical OS
  mouse and keyboard events are not tested here.
- Lighting intensities are tuned by eye against the web renders (zone and fill
  lamp ranges scaled by 55/95), not physically matched.
- `unity/IronholdRing/Build/`, `Library/`, `Logs/`, `Temp/`, `UserSettings/`
  and `Build/Release/` are local only and ignored by git.

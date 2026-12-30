# IRONHOLD ring level — Unity 3D conversion

This folder converts the IRONHOLD ring level (the WorldSmith.io map item 54
level in `worldsmith/mecha-depot/3d-ring/`) to a Unity project.

Unity project: `unity/IronholdRing/` — Unity Editor 6000.3.29f1 (Unity 6),
built-in render pipeline, no extra packages.

## What is converted

| Web viewer / repo | Unity project |
| --- | --- |
| `ironhold-mecha-depot-ring.glb` (150k verts, 4 materials, embedded atlas) | `Assets/Ring/Data/ring-mesh.bytes` → `Assets/Ring/Generated/RingMesh.asset` (168,208 verts, 84,104 tris, 4 submeshes) + `Assets/Ring/Textures/` |
| `ring-viewer.config.mjs` (cams, rooms, doors, walkable, spawn, walk speed, zone lights, fog) | `Assets/Resources/ring-data.json` (read by `RingStore`) |
| `ring-collision.json` (319 boxes, 1,493 obbs, 58 cylinders, 3 arcs) | same data in `ring-data.json`, used by `RingCollision` |
| `level-viewer.mjs` walk-through (floorAt, hitsShape, canStand, walk step) | `Assets/Scripts/RingCollision.cs` (`RingCollision`, `RingWalker`) — exact port |
| viewer cameras / orbit / walk / HUD | `Assets/Scripts/RingViewController.cs` (cam presets, orbit, walk, OnGUI HUD) |
| viewer shaders (glTF PBR + emissive + glass) | `Assets/Shaders/RingWorld.shader`, `RingSolid.shader`, `RingEmissive.shader`, `RingGlass.shader` |
| viewer lighting (hemisphere, sun key, cool fill, warm rim, 14 zone lamps, linear fog) | `RingSceneBuilder.SetupEnvironment`: Trilight ambient, 3 directional lights, 14 point lights, linear fog 300..620 |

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
  - `Lighting` — Sun Key, Fill Cool, Rim Warm, Zone Light 1..14
  - `Main Camera` — Camera + AudioListener + `RingViewController` (starts on `overview`)

## Controls

- `[` `]` — previous / next camera preset (17 presets: topdown, overview, overview2, 14 eye views)
- Mouse drag — orbit (in Orbit mode) or look (in Walk mode); wheel — orbit zoom
- `W` — enter walk-through mode (first person, eye 1.7 m, radius 0.38 m, speed 4 m/s, Shift 8 m/s)
- `O` — toggle orbit mode; `Esc` — back to camera presets
- Walk: `WASD` / arrows move, left/right arrows turn, drag to look
- HUD buttons: Walk, Orbit, Prev, Next, Cameras/Exit

## Commands

Run from the repo root (Git Bash on Windows):

```bash
# 1. Regenerate Unity assets from the ring GLB, config and collision data
node unity/tools/prepare-ring-unity.mjs

# 2. Build the ring scene (script compile + mesh, materials, scene)
"/c/Program Files/Unity/Hub/Editor/6000.3.29f1/Editor/Unity.exe" -batchmode -quit \
  -projectPath "$(pwd -W)/unity/IronholdRing" \
  -executeMethod Ironhold.EditorTools.RingSceneBuilder.Build \
  -logFile "$TEMP/unity-build.log"

# 3. Run the checks and render screenshots to unity/IronholdRing/Screenshots
"/c/Program Files/Unity/Hub/Editor/6000.3.29f1/Editor/Unity.exe" -batchmode \
  -projectPath "$(pwd -W)/unity/IronholdRing" \
  -executeMethod Ironhold.EditorTools.RingVerifier.RunChecks \
  -logFile "$TEMP/unity-verify.log"

# 4. Build a Windows player (Build/ is ignored by git)
"/c/Program Files/Unity/Hub/Editor/6000.3.29f1/Editor/Unity.exe" -batchmode -quit \
  -projectPath "$(pwd -W)/unity/IronholdRing" \
  -executeMethod Ironhold.EditorTools.RingSceneBuilder.BuildWindowsPlayer \
  -logFile "$TEMP/unity-player.log"

# 5. Optional: start the player in a set view, save a PNG and quit
unity/IronholdRing/Build/IronholdRing.exe -batchmode -ringcam overview \
  -ringshot "$TEMP/shot.png" -logFile "$TEMP/ring-player-run.log"
# walk start: -ringwalk <x> <z> <yaw>   orbit start: -ringorbit
```

Or open `unity/IronholdRing` in Unity 6000.3.29f1 and use the `Ironhold` menu.

## Verification (run 2026-12-30)

`RingVerifier.RunChecks`: **48 passed, 0 failed, 0 gaps**. The run exits with code 1 when a check fails or when a room or walk check is a gap (an isolated room).

- Data: 319 boxes, 1,493 obbs, 58 cylinders, 3 arcs, 36 walkable shapes, 14 rooms, 19 doors.
- Scene: 1 mesh renderer, camera, 3 directional + 14 point lights, 4 Ironhold shaders, mesh counts match.
- Flood fill parity with the JS reference: 352,940 reachable cells of 353,229 standable (JS: 352,985 of 353,274; small difference is float vs double rounding on cell edges). All 14 rooms connect to spawn.
- Walker follows grid paths at 4 m/s from spawn to 14 rooms: pit, ring, arena, gallery, construction, maintenance, staging, practice, armory, warehouse, barracks, mess hall, medbay, command office.
- Entrance stairs: 5 steps down to floor -0.55 m, stops at z = 29.93 (stairs end at 30.0).
- Stops: pit east wall x = 19.33; gallery display-case glass z = -3.17 (glass at -3.55).
- Screenshots rendered: overview, topdown, eye-pit, eye-ring, eye-gallery, eye-staging, walk-ring, walk-gallery, walk-stairs (in `unity/IronholdRing/Screenshots/`).
- Windows player rebuilt (115 MB, 0 errors) with the fixed data and started in batch mode: `-ringwalk -37.5 8.0 3.14159` saved a PNG of the clear door-10 lane with no exceptions.

## Gallery shelf fix (2026-12-30)

The two gallery shelves in `build-ring3d.mjs` now stand west of the door-10
opening (`x < -41`) instead of in front of it. Door-10 joins the gallery to the
staff hallway, so the mess hall and medbay connect to spawn again. The ring
GLB, `ring-collision.json`, the web renders and the Unity assets were rebuilt
from the fixed `build-ring3d.mjs`. `render-ring.mjs` now sets camera presets
without the viewer camera tween when it captures headless stills, and
`RingVerifier` uses the new flood-fill reference numbers.

## Known gaps (inherited from the source level, not from the Unity port)

- The two arena blast doors (`blast-west`, `blast-east`) are closed at their
  centres, as in the web data; 17 of 19 door centres are standable.
- Not converted from the web viewer: 3D room labels / info cards, the texture
  map toggles (`T`), the collision debug overlay (`C`), the fly/jump cameras,
  and the 28 small fill lamps per zone (kept: 14 main zone lamps). Lighting
  intensities are tuned by eye against the web renders, not physically matched.
- Quality `?quality=low/high` switch is not ported; shadows are one soft
  directional light with shadow distance 300 m, 6 pixel lights.
- `unity/IronholdRing/Build/`, `Library/`, `Logs/`, `Temp/`, `UserSettings/`
  are local only and ignored by git.

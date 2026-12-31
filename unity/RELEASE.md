# IRONHOLD ring level — release and play test

Windows 64-bit player for the IRONHOLD ring level (Unity 6000.3.29f1, built-in
render pipeline). `Build/` and the release zip are local build output and are
not in git.

## Package

    node rebuild-ring.mjs --release

The script builds the ring GLB and collision, the web stills, the Unity assets,
the Unity scene, runs `RingVerifier`, builds the Windows player, runs the play
test in the built player, then writes:

    unity/IronholdRing/Build/Release/IronholdRing-win64-<YYYYMMDD>.zip
    unity/IronholdRing/Build/Release/SHA256SUMS.txt

The zip holds `IronholdRing.exe`, `UnityPlayer.dll`, `IronholdRing_Data/`,
`D3D12/`, `MonoBleedingEdge/` and `UnityCrashHandler64.exe`. Unpack the zip and
run `IronholdRing.exe`. The only ship requirement is a 64-bit Windows PC with
Direct3D 11 (the player also ships the D3D12 folder).

## Player controls

| Input | Action |
| --- | --- |
| `[` `]` or HUD Prev / Next | previous / next camera preset (17 presets) |
| Mouse drag | orbit (Orbit mode) or look (Walk mode) |
| Mouse wheel | orbit zoom |
| `W` (outside Walk) | enter first-person Walk mode at the last position (spawn first time) |
| `O` | toggle Orbit mode; `Esc` returns to camera presets |
| `WASD` / arrows, `Shift` | walk / run; left and right arrows turn |
| `L` or HUD Labels | show / hide room, door and mech labels (51: 14 rooms, 19 doors, 18 mechs) |
| Click a label | jump the camera to the label and open its info card; `X` or `Esc` closes it |
| `T` or HUD Maps | surface maps on / off (base colour, normal, roughness) |
| `Q` or HUD Quality | quality high / medium / low |

Label visibility follows the web viewer: doors show under 75 m, mechs under
62 m, rooms at any distance; in Walk mode only labels within 70 m show.

Quality levels:

| Level | Shadows | 28 fill lamps | Surface maps | MSAA |
| --- | --- | --- | --- | --- |
| high | soft sun shadows | on | on (unless `T` turns them off) | on |
| medium | off | on | on (unless `T` turns them off) | on |
| low | off | off | off | off |

Lighting: 3 directional lights (sun key, cool fill, warm rim), 14 zone lamps
and 28 fill lamps (2 per zone, from `zoneLight.fillOffsets` in
`ring-viewer.config.mjs`), linear fog 300..620 m. Unity zone lamps use range
55 m for the web 95 m; fill lamps use 41 m for the web 70 m, with the same
intensity scale (web intensity / 120). Pixel light count is 8.

## Built-player flags

    IronholdRing.exe -ringplaytest -logFile playtest.log
    IronholdRing.exe -ringprofile 240 -screen-fullscreen 0 -screen-width 1600 -screen-height 900 -logFile profile.log
    IronholdRing.exe -ringcam overview -ringshot shot.png -logFile shot.log
    IronholdRing.exe -ringwalk -37.5 8.0 3.14159 -ringshot shot.png
    IronholdRing.exe -ringorbit -ringshot shot.png
    IronholdRing.exe -ringuishot shot.png -ringlabel MEDBAY   (full window with labels and card; needs a visible desktop)

- `-ringplaytest` runs the in-player test and logs `RING_PLAYTEST PASS ...` lines
  and `RING_PLAYTEST_RESULT PASS passed=N failed=0`; exit code 1 on a failure.
  The test sets `scripted = true` and feeds key and mouse values into the same
  `Update` handlers a player uses (key down / held, left mouse down / up / drag,
  scroll wheel). Checks (52): data + labels loaded (51), 28 fill lamps, sun
  light, world material `_MapsOn`; `]` / `[` camera next / prev and a full
  forward and backward cycle over all 17 camera presets (position, rotation,
  field of view / ortho size); label projection in overview; `L` key labels off
  / on; MEDBAY label card open / close and its projected rect; door-9 card
  lists the names of the mechs that fit; quality high /
  medium / low and back; texture toggle; `O` key orbit; orbit mouse drag, wheel
  zoom and `Esc` back to the preset camera; `W` key walk at spawn with eye at
  1.70 m; walk mouse look drag (yaw -0.32 rad, pitch +0.128 rad, camera
  rotation matches); mouse move without the button held does not turn; pitch
  clamp at 1.45 rad; WASD, arrow turn keys and Shift run (2.00x walk) through
  Update; walk into every one of the 14 rooms (one check per room plus a
  summary) with a grid A* route (0.40 m cells, 0.83 m planning radius) steered
  by mouse drag and held `W` (Shift run when the step is small enough); stair
  floor -0.55 m and bottom stop z = 29.97; pit east wall stop x = 19.33; gallery
  glass stop z = -3.17; arena blast panels parked (centres at x = 25 and x = 70
  blocked, door-2 and door-4 fit 7 mechs each); camera follows the walker.
  Room tour order: THE PIT, GALLERY & MECH DISPLAY, PRACTICE LANE, WAREHOUSE,
  STAFF BARRACKS, MESS HALL, MEDBAY, COMMAND OFFICE, ARENA DOORS, STAGING HALL &
  CRANES, BAY RING & BELT, CONSTRUCTION WORK AREA, ARMORY WORKSHOP & VAULT,
  MAINTENANCE WORK AREA. The tour runs at a raised `Time.timeScale` (about
  0.05 s of game time per frame; measured 25.0 s wall time in this session) so
  each movement step stays small (0.4 m or less).
- `-ringprofile [frames]` logs frame time for two views: `overview` preset and
  `walk-ring` at (2.5, -47.5) yaw 90°. It turns vsync off. It needs a window
  with a GPU; run it from a normal desktop session.
- `-ringuishot <png> [-ringlabel NAME]` selects a label, opens its info card and
  saves the full window with `ScreenCapture` after real-time waits. It needs a
  visible desktop window; in a headless session it saves a blank frame.

Last profile run (2026-12-31, Intel UHD Graphics 630, high quality, 240 frames
per view, 640x480 hidden window in this session):

| View | avg | p95 | max | fps |
| --- | --- | --- | --- | --- |
| overview | 0.31 ms | 0.35 ms | 0.45 ms | 3217 |
| walk-ring | 0.31 ms | 0.35 ms | 0.41 ms | 3188 |

The session had no visible desktop window, so the window could not be set to
1600x900 and the numbers are main-thread frame times at 640x480 without a
present wait. Run `-ringprofile` from a normal desktop for a true 1600x900
window measurement.

## Verification results (2026-12-31)

- `RingVerifier.RunChecks`: **58 passed, 0 failed, 0 gaps** (exits 1 on any
  failed or gap check).
- Built player: 115,612,478 bytes, 0 errors.
- Play test: 52 passed, 0 failed (room tour 25.0 s wall time in this run).
- Web stills rebuild from `build-ring3d.mjs` (17 PNGs in
  `worldsmith/mecha-depot/3d-ring/renders/`; eye-hall, eye-gallery, eye-practice,
  overview, overview2, topdown and manifest changed).

## Doors, blast doors and mech pass

`ring-collision.json` exports `doorClearance`: 19 entries (15 doors, 2 halls,
2 blast panels). Clear width is the widest free span across the link from the
0.45 m step band to the 5.3 m door header (`clearHeight`). A mech passes when
its turning circle (2 x max radius) fits `clearWidth` and its height fits
`clearHeight`.

| Link | Clear width | Walking | Mechs that fit (of 18) |
| --- | --- | --- | --- |
| door-1 | 4.50 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-2 | 4.88 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-3 | 4.88 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-4 | 4.88 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-5 | 4.50 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-6 | 4.50 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-7 | 4.88 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-8 (construction / armory) | 3.38 m | yes | STRIPPED HULL |
| door-9 | 4.90 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-10 | 4.88 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-11 | 4.98 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-12 | 4.98 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-13 | 4.98 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-14 | 4.52 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| door-15 | 4.98 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| hall-1 | 4.98 m | yes | IRONHOLD CHAMPION, VANGUARD-7, VANGUARD-7 (GALLERY), COLOSSUS FRAME, PHANTOM STEALTH UNIT, STRIPPED HULL, STAGED FRAME A (SAW FIEND), STAGED FRAME B (FIRESTORM) |
| hall-2 (staff hallway) | 4.18 m | yes | VANGUARD-7, VANGUARD-7 (GALLERY), STRIPPED HULL, STAGED FRAME A (SAW FIEND) |
| blast-west | no passage (`passage: false`) | no | none (parked panel) |
| blast-east | no passage (`passage: false`) | no | none (parked panel) |

Door info cards show the same list: `Mech pass: 7 of 18 mechs fit: IRONHOLD
CHAMPION, ...` in the Unity card and in the web viewer card.

- The 7 mechs that fit the 4.5 m doors are IRONHOLD CHAMPION (4.28 m),
  VANGUARD-7 (4.12), VANGUARD-7 GALLERY (4.02), COLOSSUS FRAME (4.28),
  STRIPPED HULL (2.52), STAGED FRAME A (4.0) and STAGED FRAME B (4.28).
  PHANTOM STEALTH UNIT (4.98 m) also fits hall-1, doors 11-13 and door-15
  (8 mechs). The 10 wider mechs (CHALLENGER FRAME 5.04, BULWARK DEFENSE FRAME
  6.06, IRONCLAD HEAVY ASSAULT 5.06, SPECTER RECON SCOUT 5.78, BULWARK GALLERY
  6.2, IRONCLAD GALLERY 5.06, PROJECT CHIMERA 7.12, HAMMERMILL 6.08, TRAINING
  FRAME 6.56, SPECTER GALLERY 5.78) pass no door.
- door-8 is the narrowest at 3.38 m; only stripped (2.52 m) passes.
- Arena blast doors: settled as open. Both red blast panels (y 3.5..5.32) are
  parked on the arena wall north of each arena doorway (z -4.9..-0.3), clear of
  the openings. They are not passages and their centres (25, 0) and (70, 0) are
  solid wall. The arena doorways are door-2 (west, 4.88 m) and door-4 (east,
  4.88 m); each fits 7 mechs. Before this change the panels hung across part of
  those openings at y 3.5..5.32 and blocked tall mechs.
- Staff hallway `hall-2`: open end to end from x = -105 to -20. Door-9 and
  door-10 tunnel side walls stop at the hallway, and the hall north wall is cut
  only where a door crosses its wall band, so door-9 and door-10 open into the
  hallway (not into the staff barracks or medbay behind it). The wall pilasters
  leave 4.18 m clear width, so 4 mechs fit (VANGUARD-7 4.12, VANGUARD-7 GALLERY
  4.02, STRIPPED HULL 2.52, STAGED FRAME A 4.0).

## Not verified here

- The label and info card drawing could not be seen in a full-window
  screenshot: this session has no visible desktop window, and `-ringuishot`
  saved a blank frame. The label data, selection, camera jump, projection rects
  and card open/close are checked by the play test. On a normal desktop, run
  `IronholdRing.exe -ringuishot shot.png -ringlabel MEDBAY`.
- Physical mouse and keyboard events were not tested in this headless
  batch-mode session. Mouse look, camera keys, movement keys and the room tour
  feed scripted values into the same `Update` handlers that `UnityEngine.Input`
  uses; real OS input is not covered.
- The profile numbers above are from a 640x480 hidden window, not 1600x900.
- Unity lighting is matched to the web lighting settings (3 directional tones,
  zone + fill lamps, map scale), not physically measured against the web
  renderer.

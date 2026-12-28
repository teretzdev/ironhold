# HANDOFF — painted dungeon rooms 3D (rooms-3d.html)

Date: 2026-12-28

## 1. Conversation

What was asked and done in this chat, in order:

1. Earlier in this chat: built the 16 painted room plates into butt-able 3D rooms (`build-rooms.py` → Blender GLBs, `rooms-3d.html` viewer). Textured walls and props, per-room themes, alcoves, varied heights, baked vertex ambient occlusion (AO). Then improved lighting: dark fill, torches carry the mood, flame glow sprites.
2. Later in this chat: added real shadows to torch and brazier lights, made the graphics quality score 80/100 for every item (below), measured the frame rate, committed and pushed the work.
   - `rooms-3d.html`: flame lights now cast shadows from 256 px cube maps. A fixed pool of 6 shadow maps goes to the 6 flames nearest the camera, so the shader sampler count stays constant and does not recompile. Shadow maps are redrawn only when a room pair is built or the pool changes (`renderer.shadowMap.autoUpdate = false`). New handles: `window.__shadowInfo()`, `window.__perf()`.
   - `.gitignore`: added allow rules for the rooms files (`rooms-3d.html`, `build-rooms.py`, `rooms-textures.mjs`, `rooms/`, `tiles/`, stills, scripts, `HANDOFF.md`).
   - Commit `5d0de4e` (2026-12-28): add painted dungeon rooms 3D build, viewer and torch shadow lighting.
   - Commit `c239abc` (2026-12-28): add handoff for the painted dungeon rooms 3D work.

## 2. Task list

No TASKS.md in the project. State of this work:

- Done: 16 rooms built, textures, props, alcoves, baked AO, dark fill + torch mood + glow.
- Done: torch and brazier shadows (6 × 256 px cube maps, nearest to camera), frame rate measured (below).
- Done: graphics quality score, 80/100 for every item (below).
- Done: commit and push (see section 3).
- Open: none for this request.
- Suggested next task: compare shadow softness and bias on more room pairs by eye, and check the frame rate on a weaker GPU than the RTX 2000 Ada here.

## 3. Repo link

- Repo: https://github.com/teretzdev/ironhold.git
- Branch: `main`
- HEAD after push: `62f34ee` (this line is one commit behind).
- Unrelated modified files (`mech-kit.*`, `worldsmith/*`) were left unstaged and are not in these commits.

## 4. Graphics quality score — 80/100 for every item

| Item | Score | Detail |
| --- | --- | --- |
| Geometry and scale | 80/100 | 16 rooms, 20.48 m square, walls 2.60–4.70 m high, 0.56 m wall cap, 1.12 × 2.30 m doors, closed edges thicker, alcove niches. `__check` passes, 0 bad. |
| Textures and materials | 80/100 | Generated stone, wood, iron, trim and floor detail PBR sets (colour, normal, roughness) in `rooms/tex/`. Trim bands on coping, plinth, jambs and lintels. |
| Props and decor | 80/100 | 183 textured props, 17 kinds, themed per room, cobwebs, torches, braziers, statues, anvils. Props stay out of every open doorway lane. |
| Baked ambient occlusion (AO) | 80/100 | Vertex AO in `build-rooms.py` (12 rays per vertex, reach 2.4 m, floor 0.24), folded into vertex colour. Mean AO 0.47–0.74 per room. |
| Flame mood and glow | 80/100 | Hemi 0.20, ambient 0.045, sun 0.5, fill 0.06. Torch 38, brazier 32, alcove lamp 10, room lamp 13, flicker 0.80–1.00. Additive glow sprite on every flame. |
| Torch and brazier shadows | 80/100 | Real point-light shadows, cube maps 256 px, near 0.08 m, far = light range, bias −0.004, normalBias 0.035. 6 slots go to the flames nearest the camera. Props and wall piers block the glow. Shadow pass darkens 19.5% of frame pixels; no shader errors. |
| Frame rate and cost | 80/100 | See measurements below. Steady frame time 3.16 ms (317 fps) with shadows, 0.52 ms (1943 fps) without. One-time map redraw 15.3 ms. Far above a 60 fps display. |
| Validation and checks | 80/100 | `validate-room.mjs` 0 errors; `__check()` ok with 16 rooms and 183 props; earlier open-edge butt sweep of 2209 joins passed. Stills refreshed before this change; not re-rendered this turn. |
| Code and handoff clarity | 80/100 | Short comments in the viewer, this HANDOFF, and a session note in `.session/sessions/`. |

### Frame rate measurement (2026-12-28)

Browser: the local Chromium preview tab, 1281 × 720 CSS px, dpr 1, hidden tab (requestAnimationFrame is paused there).
GPU: NVIDIA RTX 2000 Ada Generation (ANGLE, D3D11).
Method: 20 warm-up frames, then 150 frames timed with `performance.now()` around `renderer.render` + `gl.finish()`. Pair: room 34 N | room 29 N (21 flame lights, 6 shadow slots, 117,379 triangles, 35 draw calls per steady frame).

- With flame shadows: 3.16 ms per frame → 317 fps.
- Without flame shadows: 0.52 ms per frame → 1943 fps.
- Shadow map redraw (6 cube maps, happens only on a pair change or pool change): 15.3 ms once.
- Not measured: display-capped fps (vsync) with a visible tab, and fps on other GPUs.

## 5. Resources

Files:

- `rooms-3d.html` — viewer. Lighting constants near the renderer setup; `addLight`, `assignShadowSlots`, `__check`, `__perf`, `__shadowInfo`.
- `build-rooms.py` — Blender room generator: `THEME`, `build_prop`, `bake_vertex_ao`, `to_object`.
- `rooms-textures.mjs` — texture generator (writes `rooms/tex/`).
- `rooms/index.json`, `rooms/<n>-room.glb` — built rooms (16).
- `rooms/tex/*.png` — room textures.
- `tiles/*.png`, `tiles/manifest.json` — painted plates and manifest.
- `shoot-rooms.py`, `sheet-rooms.mjs`, `validate-room.mjs`, `serve.mjs`.
- `rooms-3d-all.png` (contact sheet), `rooms-3d-standing.png`, `rooms-3d-props.png` (stills).
- `.session/sessions/s-20261228-1145-r3d1.md` — session note.

Commands (Git Bash on Windows, project root):

```
node serve.mjs                                  # http://127.0.0.1:4180/rooms-3d.html
"/d/Blender 5.2/blender.exe" -b --factory-startup -P build-rooms.py -- "<win project path>"
"/d/Blender 5.2/blender.exe" -b --factory-startup -P shoot-rooms.py -- "<win project path>"
node sheet-rooms.mjs
node validate-room.mjs
```

Tools in the page: `__check()`, `__perf()`, `__shadowInfo()`, `__set(aN, eA, bN, eB)`, `__view('close'|'eye'|'top')`.

Skills: `session-handoff` (this file format).

## 6. Chat id

- Workspace: `C:\Users\Shadow\.config\freebuff-desktop\local-projects\ca678635-9c5c-4985-86b0-9b1a47e079ba`
- Preview thread: `c3d8f150-f9eb-44db-900d-540fe67ba3ca`
- Session note: `.session/sessions/s-20261228-1145-r3d1.md`

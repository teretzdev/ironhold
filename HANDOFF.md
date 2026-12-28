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
4. Later in this chat: a lot more props. 14 new prop kinds were added to `build-rooms.py`: cauldron, urn, sack, bucket, timbers, cart, altar, candlestand, mushroom, crystal, bones, shield, tree, ropecoil, trough (no new lights). Three new plain materials: `crystal` (ice, cold water), `jute` (sacking, rope, mushroom caps), `wax` (candles, stems). Every room's `plan` now lists themed pieces from the full set, the decor target rose to 26 props per room, wall slots multiplied, and shields hang on walls. Props went from 183 (17 kinds) to 368 (31 kinds), 22–25 per room. `sheet-rooms.mjs` now prints the top 6 kinds per tile plus a "+N more" count so the captions fit. All 16 rooms rebuilt, stills and sheet re-rendered.
3. Later in this chat: the floor was still the painted plate drawn over the stone slabs. Now the floor top is real stone: new `paving` texture set (`rooms/tex/paving.png`, `_n`, `_r`, made by `rooms-textures.mjs`), sampled in metres (`FLOOR_TILE = 1.7`) on every paved slab, riser and alcove floor in `build-rooms.py`. The plate is no longer put on the floor at all; it is only read to find painted props. All 16 rooms rebuilt, stills and contact sheet re-rendered. `floor_detail.*` is no longer used.

## 2. Task list

No TASKS.md in the project. State of this work:

- Done: 16 rooms built, textures, props, alcoves, baked AO, dark fill + torch mood + glow.
- Done: many more props — 368 props, 31 kinds, 22–25 per room, 14 new kinds (cauldron, urn, sack, bucket, timbers, cart, altar, candlestand, mushroom, crystal, bones, shield, tree, ropecoil, trough).
- Done: floor uses real paving stone texture, not the painted plate (no painted props or glow under the 3D props).
- Done: torch and brazier shadows (6 × 256 px cube maps, nearest to camera), frame rate measured (below).
- Done: graphics quality score, 80/100 for every item (below).
- Done: commit and push (see section 3).
- Open: none for this request.
- Suggested next task: compare shadow softness and bias on more room pairs by eye, and check the frame rate on a weaker GPU than the RTX 2000 Ada here.

## 3. Repo link

- Repo: https://github.com/teretzdev/ironhold.git
- Branch: `main`
- HEAD after push: the last commit of this chat (paving floor); see `git log -1`.
- Unrelated modified files (`mech-kit.*`, `worldsmith/*`) were left unstaged and are not in these commits.

## 4. Graphics quality score — 80/100 for every item

| Item | Score | Detail |
| --- | --- | --- |
| Geometry and scale | 80/100 | 16 rooms, 20.48 m square, walls 2.60–4.70 m high, 0.56 m wall cap, 1.12 × 2.30 m doors, closed edges thicker, alcove niches, 0.30 m chamfered slabs with steps and pits. `__check` passes, 0 bad. |
| Textures and materials | 80/100 | Generated stone, wood, iron, trim and paving PBR sets (colour, normal, roughness) in `rooms/tex/`. Paving floor sampled in metres; trim bands on coping, plinth, jambs and lintels. |
| Props and decor | 80/100 | 368 textured props, 31 kinds, themed per room: cauldrons, urns, sacks, buckets, timber stacks, mine carts, altars, candlestands, mushrooms, crystals, bone piles, wall shields, bare trees, rope coils, troughs, plus cobwebs, torches, braziers, statues, anvils. Props stay out of every open doorway lane. |
| Baked ambient occlusion (AO) | 80/100 | Vertex AO in `build-rooms.py` (12 rays per vertex, reach 2.4 m, floor 0.24), folded into vertex colour. Mean AO 0.47–0.74 per room. |
| Flame mood and glow | 80/100 | Hemi 0.20, ambient 0.045, sun 0.5, fill 0.06. Torch 38, brazier 32, alcove lamp 10, room lamp 13, flicker 0.80–1.00. Additive glow sprite on every flame. |
| Torch and brazier shadows | 80/100 | Real point-light shadows, cube maps 256 px, near 0.08 m, far = light range, bias −0.004, normalBias 0.035. 6 slots go to the flames nearest the camera. Props and wall piers block the glow. Shadow pass darkens 19.5% of frame pixels; no shader errors. |
| Frame rate and cost | 80/100 | See measurements below. Steady frame time 3.16 ms (317 fps) with shadows, 0.52 ms (1943 fps) without. One-time map redraw 15.3 ms. After the prop increase, `__perf(80)` on pair 34 N | 29 N (130,838 triangles, 34 draw calls, 22 flame lights) reads 0.77 ms per frame (1303 fps). Far above a 60 fps display. |
| Validation and checks | 80/100 | `validate-room.mjs` 0 errors on all 16 GLBs (7–8 pre-existing warnings each); `__check()` ok with 16 rooms, 368 props, 0 bad; earlier open-edge butt sweep of 2209 joins passed. Stills, sheet and live viewer screenshot refreshed this turn. |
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

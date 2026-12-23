# 3D: Hub & Spoke level (superseded)

The models and renders in this folder follow the superseded hub-and-spoke layout from map 52 (item 52). That layout is not canon.

The layout of record is the ring floorplan in `../layout/ironhold-floorplan-topdown.png`. See the root `README.md`.

The files here are kept for reference. Do not build new work from this level.

## Contents

- `ironhold-mecha-depot-hubspoke.glb`, `renders/`: pass 1 blockout (unchanged).
- `ironhold-mecha-depot-hubspoke-v2.glb`, `renders-v2/`: current level, 9 m doors and halls, procedural textures and atlases, 3 materials, quantized mesh attributes, 135,540 vertices, 67,770 triangles, about 4.6 MB (4,643,152 bytes). Mechs come from the component kit (`mech-components.mjs`).
- `hubspoke-gameplay.json`: collision shapes, walkable graph, door clearance and mech sizes, written by the builder.
- `PIPELINE.md`: passes, commands, texture tile sizes, atlas layout and gameplay export format.

Run `npm run all` from the repo root to rebuild, validate and re-render. See `PIPELINE.md`.

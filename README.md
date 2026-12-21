# IRONHOLD MECHA DEPOT

WorldSmith world and 3D level work for IRONHOLD MECHA DEPOT.

## Layout of record

The depot layout of record is the ring plan.

![IRONHOLD MECHA DEPOT top-down floorplan](worldsmith/mecha-depot/layout/ironhold-floorplan-topdown.png)

- Full-size plan: `worldsmith/mecha-depot/layout/ironhold-floorplan-topdown.png`
- Key art: `worldsmith/mecha-depot/layout/ironhold-key-art.png`

What the plan shows:

- A circular ring of maintenance bays around THE PIT at the centre.
- A belt transport that runs the ring and moves mechs from bay to bay.
- The gallery and the mech display on the left of the ring.
- Staging, the work area, the armory vault and the warehouse on the right of the ring.
- Two opposing arena blast doors, one at the top and one at the bottom, that open onto THE PIT.

## Key to the plan

The numbers on the plan match this key. The only text written by the image generator is "THE PIT" in the middle, and it is spelled correctly. All other key text is drawn by hand.

| No. | Area | What is there |
| --- | --- | --- |
| 1 | THE PIT | Central duel arena. |
| 2 | BAY RING & BELT | Circular bays round THE PIT; the belt moves mechs bay to bay. |
| 3 | ARENA DOORS | Two red blast doors, top and bottom, open onto THE PIT. |
| 4 | GALLERY & MECH DISPLAY | Left hall; six functional mechs on lit pads. |
| 5 | STAGING, PRACTICE & ARMORY | Cranes, target lane, dummies and loader arm. |
| 6 | WORK AREA | Workbenches, tools and parts. |
| 7 | WAREHOUSE | Storage room with stacked crates. |

A copy of the plan without the numbers and the key strip: `worldsmith/mecha-depot/layout/ironhold-floorplan-topdown-clean.png`.

The first plan image had garbled AI text labels. It is replaced here. The old image is still in `worldsmith/mecha-depot/images/36_aimaps_ironhold-mecha-depot-top-down-floorplan-bays-belt-arena.png`.

This plan is the same layout as:

- the world sheet, section "Highlights", entry "Layout" (`worldsmith/mecha-depot/md/01_world_ironhold-mecha-depot.md`)
- the saved WorldSmith AI map "IRONHOLD MECHA DEPOT - Top-Down Floorplan: Bays, Belt & Arena", item 36 (`worldsmith/mecha-depot/images/36_aimaps_ironhold-mecha-depot-top-down-floorplan-bays-belt-arena.png`, a smaller copy of the plan)
- the start session "The Jammed Vault", item 51 (ring of bays and belt transport)

All lore, maps, sessions and 3D work must follow this layout.

## Superseded: the hub-and-spoke layout

Map 52 (`worldsmith/mecha-depot/maps/52_procgenMap_ironhold-mecha-depot-floorplan-eight-areas-hub-spoke.map.json` and its copies in `md/` and `raw/`) and the "Hub & Spoke" 3D level built from it (`worldsmith/mecha-depot/3d/`, `hubspoke-3d.html`, `assets/hubspoke/`, the `.mjs` scripts) use a different layout: THE PIT as a square hall with seven separate rooms on spokes.

That layout is superseded and is not canon. Do not use it as the depot layout. Do not build new work from it. The files are kept for reference only.

## Repo contents

| Path | What it is |
| --- | --- |
| `worldsmith/mecha-depot/layout/` | Layout of record: top-down floorplan and key art |
| `worldsmith/mecha-depot/md/` | WorldSmith docs as Markdown (items 1-52) |
| `worldsmith/mecha-depot/raw/` | WorldSmith docs as raw API JSON |
| `worldsmith/mecha-depot/maps/` | Map files |
| `worldsmith/mecha-depot/images/` | Images saved in WorldSmith |
| `worldsmith/mecha-depot/index.json`, `manifest.json` | Export index: item ids, types, file names |
| `worldsmith/mecha-depot/3d/` | Superseded Hub & Spoke 3D level: GLB and renders |
| `hubspoke-3d.html`, `serve.mjs` | Viewer for the 3D level (run `bun serve.mjs`, then open `http://127.0.0.1:4180/hubspoke-3d.html`) |
| `build-hubspoke-3d.mjs`, `render-hubspoke.mjs`, `hubspoke-glb.mjs`, `yard3d-geom.mjs`, `validate-glb.mjs` | Scripts that build, render and check the 3D level |
| `assets/hubspoke/` | Label images for the 3D level |

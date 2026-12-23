# KILLER CLOWN TOWN — Mega Funhouse (WorldSmith)

WorldSmith conversion of the Mega Funhouse work in this repo: the 146-room blacklight show floor and the 20-chamber Backstage Snake, rebuilt as 42 WorldSmith entries with new lore, cast, monsters, items, quests, tables, and art. The 3D level and its source files at the project root are unchanged.

## Live WorldSmith project

- Platform: worldsmith.io (saved under the signed-in account)
- Status: live on worldsmith.io. All 42 entries are saved and sorted into 21 folders named "Funhouse - <type>" under My Creations > Saved Items (folder ids in `folders.json`)
- Index: `index.json` (item ids, types, raw file stems) and `manifest.json` (Markdown export summary)
- Raw API JSON: `raw/` (42 full getItem wrappers, each with `_id`, `name`, dates, and `data`)
- Markdown mirror: `md/` (42 files, 42 real entries, 208 KB total; no unhandled block types)
- Images downloaded from WorldSmith: `images/` (28 files from the 11 uploaded art images, reused across entries)
- Map definitions: `maps/` is empty; the 42 entries use no procgen map blocks
- Optimised upload art: `art/` (with `art/uploads.json` mapping image keys after upload)

## Entry set (42)

| Type | Count | Entries |
| --- | --- | --- |
| world | 5 | KILLER CLOWN TOWN; Start Here & Index; Player Handout; GM Guide & Floorplan Key; Floorplans, Renders & 3D Models |
| dungeon | 2 | The 146-Room Funhouse; The Backstage Snake - 20-Chamber Service Warren |
| npc | 4 | Ringmaster Barnaby Grin; Madame Cataract; Pippa Fizz; Mop Marlow |
| monster | 7 | Killer Klown; Bone Usher; Chatter Skulls; Tinselweb Spider; Barrel Mimic; The Grinning Wheel; The Painted Face |
| magicItem | 4 | The Golden Ticket; Blacklight Bulb; Red Nose of the Last Laugh; Mirror Pair Shard |
| trap | 1 | The Four Doorways of Killer Clown Town |
| puzzle | 1 | The Eight-Gate Mirror Circuit |
| quest | 3 | Starter Adventure: The Grinning Hour; The Twenty Doors; Night of the Shifting Rooms |
| story | 1 | Killer Clown Town: The Last Show |
| encounter | 2 | Big Top Breakout; The Wheel Turns |
| session | 1 | Opening Night: The Grinning Hour |
| shop | 1 | Pippa Fizz's Ticket Booth |
| treasure | 1 | The Prize Wall of Killer Clown Town |
| rollTable | 2 | Backstage Room Dressing (d20); Branch Room Showpieces (d10) |
| feat | 1 | Carnival Grit |
| spell | 1 | Mirror Step |
| deity | 1 | The Grinning Moon |
| group | 1 | The Showfolk of Killer Clown Town |
| calendar | 1 | Blacklight Carnival Calendar |
| mount | 1 | Carousel Charger |
| familiar | 1 | Lumen the Bulb |

## Canon kept from the build

- Show floor: 146 rooms, about 45.6 m by 45.3 m, walls 3.4 m high, 14 doorways (6 marquee, 4 arch, 3 gate, 1 curtain), 0.42 m frame depth, 2.55 m clear height, widths 1.22-1.82 m.
- Five wallpaper districts: Clown Town (3 tiles), Carnival Bones (2), Dripping Paint (2), Fortune Teller (2), Mirror Maze (2).
- Ten branch rooms (17, 4, 18, 62, 136, 91, 98, 61, 25, 135) and their showpieces across variants 1, 2, and 3.
- Showpieces: clown, skeleton, skull, barrel, wheel, booth, spider, bulb, plus the hero mask; 38 painted placements and 54 prop nodes in `funhouse-level.glb` (11.7 MB, 77 nodes, 23 materials).
- Backstage Snake: 20 chambers, 24 doors (D01-D19 main path, D20-D24 shortcuts), 8 portals in 4 pairs (A-D), 54 m by 44 m, 2,376 square metres, room height 4.0 m, wall slab 0.2 m, passed walk check.
- Shared cameras and 8 renders at 1600x1200 from `renders/render_manifest.json`.

## Embellishments added for WorldSmith

- Ringmaster Barnaby Grin and his bargain with the Grinning Moon; the Painted Face as the engine of the Grinning Hour.
- Madame Cataract, Pippa Fizz, Mop Marlow, and Tilly Fizz; the Booth Crew and Backstage Union.
- Killer Klown, Bone Usher, Chatter Skulls, Tinselweb Spider, Barrel Mimic, The Grinning Wheel, and The Painted Face stat blocks.
- The Golden Ticket, Blacklight Bulb, Red Nose of the Last Laugh, Mirror Pair Shard, Carnival Grit, Mirror Step, Carousel Charger, and Lumen the Bulb.
- Doorway trap rules, the mirror portal puzzle, three quests, a five-act story, two encounters, a starter session, a shop, a hoard, two roll tables, a deity, a faction, and a seven-night calendar.

## Source assets (project root, untouched)

- `funhouse-level.glb`, `funhouse-level-v1.glb`, `funhouse-level-v2.glb`, `funhouse-level-v3.glb`, `funhouse-level-v4.glb`
- `snake20_blockout.json`, `doorways.json`, `props.json`, `branch-rooms*.json`
- `funhouse-map.webp`, `renders/`, `stills/`
- `build-glb.mjs`, `build-map.mjs`, `render-funhouse-stills.mjs`, `render_plans.mjs`, `walkcheck_snake20.mjs`, `serve.mjs`, `viewer.html`, `render_plans.html`

## Build and publish

    python worldsmith/automation/build_funhouse.py --dry-run   # validate 42 payloads offline
    python worldsmith/automation/login_window.py              # sign in to worldsmith.io once
    python worldsmith/automation/build_funhouse.py --push     # upload art, create entries, export raw, convert md
    python worldsmith/automation/convert.py --base killer-clown-town   # rerun Markdown export only
    python worldsmith/automation/fh_refetch.py --base killer-clown-town   # re-fetch full raw wrappers + dates from the live account and re-export
    python worldsmith/automation/fh_refetch.py --wrap-only   # offline: wrap existing raw data and re-export

`build_funhouse.py --push` uploads the optimised images in `art/` to WorldSmith, creates each entry through `POST /api/content`, fetches it back with `GET /api/content/getItem`, writes `raw/` and `index.json`, then runs `convert.py --base killer-clown-town` to produce `md/`, `images/`, and `manifest.json`. It is resumable: entries already present in `index.json` are skipped.

Content modules live beside the publisher in `worldsmith/automation/`: `fh_core.py`, `fh_content_world.py`, `fh_content_guide.py`, `fh_content_dungeons.py`, `fh_content_npc.py`, `fh_content_monsters.py`, `fh_content_monsters2.py`, `fh_content_items.py`, `fh_content_quests.py`, `fh_content_story.py`, `fh_content_extras.py`, and `fh_content_rules.py`.

# Conversation export: PMB memory for sable-wake

Date: December 25, 2026
Project: sable-wake (Breachline; workspace `134291ed71d2`)

## Objective

Finish the PMB memory task for `sable-wake`:

1. Make the PMB `prepare` tool return this project's context in the Freebuff chat.
2. Record the project overview, lessons and decisions from the guard-AI and shooting work so they surface next time.
3. Record a short PMB lesson: Freebuff needs `pmb-mcp.exe` with `PMB_WORKSPACE` and `PMB_CWD` in `~/.agents/mcp.json`, because `pmb mcp serve` prints a stdout banner that breaks the MCP client.

## Key decisions

- **PMB workspace mapping**: workspace `sable-wake` is `134291ed71d2`, as defined in `.pmb/workspace.yaml` at the project root.
- **Root cause of missing PMB tools**: `pmb mcp serve --transport stdio` writes the text `Running stdio MCP server. Use Ctrl-D / Ctrl-C to stop.` on stdout before JSON-RPC. The Freebuff MCP client expects only JSON on stdout, so the PMB tools do not load.
- **Fix**: change the `pmb` entry in `~/.agents/mcp.json` to run `pmb-mcp.exe` directly, which writes only JSON-RPC on stdout.
- **`pmb mcp proxy` rejected**: it has clean stdout, but it spawns a daemon that was not confirmed to stay running, so it was not used.
- **Tool arguments**: use `metadata: {"source": "lesson", "kind": "lesson"|"decision", "project": "sable-wake", "project_name": "sable-wake"}` inside each item for `record_batch`. A top-level `kind` field is dropped by the server. `project` must be set for project-specific items.
- **Outbox drain**: keep the PMB MCP stdio process alive about 8–9 seconds after `record_batch`; otherwise `write_outbox` rows stay in `processing`.
- **Outbox reset procedure** (used once): set a stuck `write_outbox` row status from `processing` to `pending`, then call `record_batch` through a live MCP session and keep the process alive about 8 s.
- **No app restart**: rules say not to restart apps unless the user asks. The new MCP config takes effect on the next chat or restart, so the user must restart Freebuff or open a new chat to use PMB tools directly in chat.
- **No duplicate memory**: check the `events` table first. Event 33 was only recorded because no existing lesson covered the MCP config. Old duplicate events 26 and 28 were archived earlier.
- **Working tree untouched**: the sable-wake working tree has many uncommitted changes from other work (guard prefab, Unity data export, pinball, etc.). They were left untouched and nothing was committed or pushed.
- **Secrets**: API keys, cookies and tokens were never printed in chat or notes.

## Significant file changes

### `~/.agents/mcp.json` (outside project root, user config)

Changed only the `pmb` entry to run `pmb-mcp.exe`:

```json
"pmb": {
  "type": "stdio",
  "command": "C:\\Users\\Shadow\\.local\\bin\\pmb-mcp.exe",
  "args": [],
  "env": {
    "PMB_WORKSPACE": "134291ed71d2",
    "PMB_CWD": "C:\\Users\\Shadow\\.config\\freebuff-desktop\\local-projects\\ca678635-9c5c-4985-86b0-9b1a47e079ba"
  }
}
```

Old value ran `pmb` with `mcp serve --transport stdio --workspace 134291ed71d2`.

Backup before the change: `~/.agents/mcp.json.bak-before-pmb-mcp`.

Reason: `pmb-mcp.exe` gives clean JSON-RPC stdout. The other entries in the file were not changed.

### `.pmb/workspace.yaml` (existing, unchanged)

```yaml
id: 134291ed71d2
name: sable-wake
```

### PMB database (data changes, not code changes)

Path: `~/.pmb/workspaces/134291ed71d2/events.sqlite` (tables `events`, `write_outbox`).

- Events recorded earlier in the task:
  - Event 27: lesson `sable-wake Unity guard prefab (2026-12-25)`.
  - Event 31: refreshed `sable-wake project overview (updated 2026-12-25)` (decision metadata).
  - Event 32: `sable-wake Unity guard AI decision (2026-12-25)` (decision metadata).
  - Events 26 and 28 (duplicates) archived.
  - Existing events kept: shooting rule (event 19), host-leave rule (event 18), Three.js guard-AI rule and design decision, network model decision.
- Outbox rows 1–7 were `done`.
- In the follow-up, event 33 was added as a lesson, outbox row 8 became `done`:

> Freebuff MCP config for PMB (lesson, 2026-12-25): in ~/.agents/mcp.json, the pmb entry must run pmb-mcp.exe directly with env PMB_WORKSPACE=134291ed71d2 and PMB_CWD=<project root>, args []. Do not use 'pmb mcp serve --transport stdio': it prints a text banner to stdout before the JSON-RPC, which breaks the MCP client, so the PMB tools do not load in Freebuff. Freebuff reads this file only at chat start; restart Freebuff or open a new chat after a change.

- Metadata of event 33: `{"source":"lesson","kind":"lesson","project":"sable-wake","project_name":"sable-wake"}`.
- Final counts: 33 total events, 31 active events (event 33 included).

### `.session/sessions/s-20261225-0457-53d8.md`

Session note for this task. Status is `done`. Added a "Done (follow-up)" section:

```markdown
## Done (follow-up)
- Recorded PMB lesson event 33 (outbox row 8 done): Freebuff needs pmb-mcp.exe with PMB_WORKSPACE=134291ed71d2 and PMB_CWD=<project root> in ~/.agents/mcp.json. `pmb mcp serve` prints a stdout banner that breaks the MCP client. Verified: prepare returns this lesson under lessons.
```

Earlier content in the note records the disk state, completed work, the MCP fix, the next step and watch-outs (restart Freebuff; keep the MCP process alive; nest metadata under `metadata`; never print keys; do not push unless asked).

### `.session/index.md`

Existing line, unchanged in the follow-up:

```markdown
- s-20261225-0457-53d8 | PMB memory for sable-wake | done | updated 2026-12-25 05:00
```

### Temporary scripts (deleted)

Created in `C:/Users/Shadow/AppData/Local/Temp/` and deleted after use:

- `pmb_probe.py`, `pmb_probe2.py`: read the SQLite schema, counts and outbox rows, and check for duplicate lessons.
- `pmb_record.py`: start `pmb-mcp.exe` with `PMB_WORKSPACE` and `PMB_CWD`, do the MCP initialize handshake, call `record_batch`, and stay alive about 9 s to drain the outbox. It was run with `--go` to write the lesson.
- `pmb_verify.py`: check outbox row 8 and call `prepare` with a `sable-wake` message to confirm the new lesson surfaces.

### Reference files read (unchanged)

- `sable-wake/Assets/Editor/GuardPrefabBuilder.cs`: builds `Guard_Humanoid.prefab` and `GuardSelfTest.unity` (Emerald AI 2025).
- `sable-wake/Assets/SelfTest/GuardSelfTest.cs`: runtime NavMesh self-test for patrol, noise, chase, melee.
- `sable-wake/Temp/unity-guard-test4.log`: guard self-test log, `ALL PASS`.
- `sable-wake/planning/30-unity-migration.md`: Unity migration plan, Emerald AI and Moveen notes.

## Verification

- Tested `pmb-mcp.exe` with the env values: `initialize` OK; `tools/list` includes `prepare`, `record_batch`, `recall`, `project_overview`, `mark_lesson_followed`, `find_lessons`, `session_brief`, `record_keyed_fact`, `update_goal`, `list_goals`.
- `prepare` with a message naming `sable-wake` returns `project_context` with `entity`, `key_facts`, `lessons`, `decisions`, `open_goals` and related fields. The new MCP lesson appears in `lessons`.
- A generic message that does not name the project (for example "guard-AI and shooting work") returns empty context (`intents=SKIP`). Name `sable-wake` in the message so context surfaces.
- PMB tools are still absent from the current chat's tool list because Freebuff loads MCP config at chat start.

## Reasoning summary

PMB memory content was already largely in place, but the tools did not load in Freebuff. The blocker was the stdout banner from `pmb mcp serve`, which corrupts the JSON-RPC stream. Running the dedicated `pmb-mcp.exe` binary with explicit workspace and working-directory env values removes the banner and lets `prepare` return project context. Recording the MCP setup as a lesson makes this fix surface in future sessions. The follow-up lesson was written through a short-lived stdio MCP session because the chat itself still had no PMB tools, and the 9 s keep-alive let the outbox row reach `done`.

## Next steps

1. Restart Freebuff or start a new chat to load the new `pmb` MCP entry.
2. If PMB tools still do not appear, check Freebuff's MCP load logs and validate all entries in `~/.agents/mcp.json`.
3. Do not re-record memory that already exists; check `events` first.

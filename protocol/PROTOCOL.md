# Side Thing protocol v0

All links are WebSocket, text frames, one JSON object per frame.

## Envelope
```json
{"v": 0, "type": "media.state", "id": "b3f1", "ts": 1766140000123, "from": "agent:desktop", "payload": {}}
```
- `v`: protocol version (int). Breaking changes bump it.
- `type`: `<area>.<name>`, see the table.
- `id`: unique per message; a reply sets `re` to the request's `id`.
- `ts`: Unix milliseconds. `from`: `device`, `ui`, `agent:<rig>`.

## Links
| Link | Server | Client |
| --- | --- | --- |
| UI <-> core | device core `ws://localhost:8765/ws` | device UI |
| core <-> agent | agent `ws://<host>:7420/ws` | device core |
| Desktop agent <-> Laptop agent | Laptop agent `:7420` | Desktop agent (relays to core) |

## Messages
| Type | Direction | Payload |
| --- | --- | --- |
| `hello` | client -> server, first frame; the server answers with its own | `{role, rig?, version, token?, time_ms?, utc_offset_min?}` |
| `input.event` | core -> ui | `{control: "dial"\|"b1".."b4"\|"settings"\|"dial_press", action: "turn"\|"press"\|"hold"\|"release", delta?}` |
| `media.state` | core/agent -> ui | `{source: "spotify"\|"pc"\|"phone", app, title, artist, position_ms, duration_ms, playing, can_seek, art_url?}` |
| `media.command` | ui -> core -> agent | `{source, command: "play_pause"\|"next"\|"prev"\|"seek"\|"skip_seconds"\|"volume", value?}` |
| `stats.snapshot` | agent -> core -> ui | `{rig, cpu: {usage_pct, power_w?, temp_c?}, ram: {used_mb, total_mb}, gpus: [{name, usage_pct, vram_used_mb, vram_total_mb, power_w, temp_c}]}` |
| `engine.status` | agent -> core -> ui | `{rig, engine: "llama.cpp"\|"basalt"\|"strata", up, model?, tokens_per_s?, prompt_tokens_total?, predicted_tokens_total?}` |
| `deck.layout` | core -> ui | `{profile, pages: [{name, tiles: [{id, label, icon?, live?: {source, field}, action_id}]}]}` |
| `action.run` | ui -> core -> agent | `{action_id}` |
| `action.result` | agent -> core -> ui | `{action_id, ok, message?}` |
| `pomodoro.state` | core -> ui | `{phase: "work"\|"break"\|"idle", block_index, blocks_total, remaining_s}` |
| `pomodoro.command` | ui -> core | `{command: "start"\|"pause"\|"skip"\|"reset"}` |
| `notify` | core -> ui | `{app, title, body, ts}` |
| `power.command` | core -> agent | `{target_rig, command: "sleep"\|"shutdown"\|"wake"}` |
| `pair.offer` | agent -> core | `{rig, token}` |
| `pair.answer` | core -> agent | `{accepted}` |
| `companion.mood` | core -> ui | `{state: "idle"\|"working"\|"hot"\|"sleeping"\|"cheer"\|"alert"}` |
| `error` | any | `{code, message, re?}` |

Unknown `type` values are ignored and logged, so newer senders don't break older receivers.

## Auth and pairing (core <-> agent)

The agent serves only `/ws`, only on the one address in its config, and never on a wildcard address (`0.0.0.0` or `::`). It refuses a handshake that carries an `Origin` header, because a browser sends one and the device core does not. Until a link is authenticated, the agent reads nothing but the frames below.

The token is a secret the two sides share: 64 lowercase hex characters (32 random bytes), made by the agent. Each side keeps it in its git-ignored local config. It is never logged and nobody copies it by hand.

**Paired** (the agent has a token):
1. The core's first frame is `hello` with `role: "core"`, its `version` and the `token`.
2. If the token matches, the agent answers `hello` with `re` set to the core's `id`: `role: "agent"`, its `rig`, its `version`, `time_ms` (the PC's clock, Unix milliseconds) and `utc_offset_min` (minutes the PC's local time is ahead of UTC, negative west of it). The core sets its clock from these.
3. If the token is missing or wrong, the agent sends `error` with code `unauthorized` and closes the link. It does not offer to pair: to pair again, remove the token from the agent's config first.

**Unpaired** (the agent has no token):
1. The core sends `hello` as above. Any `token` in it is ignored.
2. The agent sends `pair.offer` with `re` set to the `hello`'s `id`, its `rig` and a new random `token`. Every link gets its own.
3. The core asks the person at the device. Only a button press on the device accepts. The core answers `pair.answer` with `re` set to the offer's `id`.
4. `accepted: true`: the agent stores the token in its config and then answers the `hello` as in step 2 of the paired case. The core stores the token when that `hello` arrives, not before.
5. `accepted: false`, no answer within 2 minutes, or a closed link: the agent stores nothing and closes the link. Declining gets `error` with code `pairing_declined`.
6. If another link was paired in the meantime, the offer is void: `error` with code `unauthorized`, and the link is closed.

**Error codes on this link**

| Code | Meaning | Link afterwards |
| --- | --- | --- |
| `unauthorized` | No token, a wrong token, or a first frame that is not `hello` | closed |
| `pairing_declined` | The device answered `accepted: false` | closed |
| `pairing_failed` | The agent could not store the token; nothing is paired | closed |
| `bad_frame` | The frame is not valid protocol v0 (bad JSON, missing field, bad payload). `re` is the frame's `id` when it had one | open once authenticated, closed before |

The first frame must arrive within 10 seconds. A frame larger than 64 KiB closes the link.

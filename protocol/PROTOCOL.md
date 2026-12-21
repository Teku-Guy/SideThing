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
| `hello` | client -> server, first frame | `{role, rig?, version}` |
| `input.event` | core -> ui | `{control: "dial"\|"b1".."b4"\|"settings"\|"dial_press", action: "turn"\|"press"\|"hold"\|"release", delta?}` |
| `input.event` | ui -> core | same payload: the browser's key, wheel and pointer events, mapped by the interim rule in `device/core/SPEC.md`, so the core knows there was input |
| `media.state` | core/agent -> ui | `{source: "spotify"\|"pc"\|"phone", app, title, artist, position_ms, duration_ms, playing, can_seek, art_url?}` |
| `media.command` | ui -> core -> agent | `{source, command: "play_pause"\|"next"\|"prev"\|"seek"\|"skip_seconds"\|"volume", value?}` |
| `stats.snapshot` | agent -> core -> ui | `{rig, cpu: {usage_pct, power_w?, temp_c?}, ram: {used_mb, total_mb}, gpus: [{name, usage_pct, vram_used_mb, vram_total_mb, power_w, temp_c}]}` |
| `engine.status` | agent -> core -> ui | `{rig, engine: "llama.cpp"\|"basalt"\|"strata", up, model?, tokens_per_s?, prompt_tokens_total?, predicted_tokens_total?}` |
| `deck.layout` | core -> ui | `{profile, pages: [{name, tiles: [{id, label, icon?, live?: {source, field}, action_id}]}]}` |
| `action.run` | ui -> core -> agent | `{action_id}` |
| `action.result` | agent -> core -> ui | `{action_id, ok, message?}` |
| `pomodoro.state` | core -> ui | `{phase: "work"\|"break"\|"idle", block_index, blocks_total, remaining_s, block_done?}` |
| `pomodoro.command` | ui -> core | `{command: "start"\|"pause"\|"skip"\|"reset"}` |
| `notify` | core -> ui | `{app, title, body, ts}` |
| `power.command` | core -> agent | `{target_rig, command: "sleep"\|"shutdown"\|"wake"}` |
| `companion.mood` | core -> ui | `{state: "idle"\|"working"\|"hot"\|"sleeping"\|"cheer"\|"alert"}` |
| `error` | any | `{code, message, re?}` |

Unknown `type` values are ignored and logged, so newer senders don't break older receivers.

Optional fields (the ones with `?`) are left out, never sent as null.
`pomodoro.state`'s `block_done` is present and `true` from the moment a block
ends by itself until the device takes any input. The screen is the only way to
say "that block ended" (the device has no speaker), so the UI holds a
full-screen notice while it is set, and the core clears it on the first input.

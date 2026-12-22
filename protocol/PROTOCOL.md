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
`pomodoro.state`'s `block_index` is 0-based: `0` is the first block, and `blocks_total` means the last block has ended.
`pomodoro.state`'s `block_done` is present and `true` from the moment a block
ends by itself until the device takes any input. It is never sent as `false`:
when it is not `true` it is left out, and a frame with `false` is refused. The
screen is the only way to say "that block ended" (the device has no speaker),
so the UI holds a full-screen notice while it is set, and the core clears it on
the first input.

## Errors
An `error` that answers a frame names that frame twice: the envelope's `re` and
the payload's `re` both hold the frame's `id`. When the frame had no readable
`id`, both are left out. Codes the device core sends on the UI link:

| Code | When |
| --- | --- |
| `bad_frame` | The frame is not a valid envelope. |
| `bad_payload` | The envelope is valid but the payload does not fit its `type`. |
| `hello_required` | A frame other than `hello` arrived before a valid `hello`. The frame is not acted on. |
| `bad_hello` | The `hello` has the wrong `role` for the link or an empty `version`. |

## UI link (UI <-> core)
- The UI's first frame is `hello` with `role: "ui"` and a `version` that is not
  empty (the UI's own version, as text). Until the core has taken it, the core
  sends the UI nothing but `error` frames, and acts on nothing the UI sends.
  After it, the core sends the current `pomodoro.state`. A second `hello` is
  ignored.
- A frame the UI sends is at most 8 KiB (8192 bytes). The core closes the link
  on a larger one.
- `input.event` also goes ui -> core on this link (see the table), until the
  core reads the input device itself.

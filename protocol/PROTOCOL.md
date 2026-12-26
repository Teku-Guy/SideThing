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
| `hello` | client -> server, first frame. On the core <-> agent link the agent answers with its own once the link is trusted; the core does not answer the UI's | `{role, rig?, version, nonce?, time_ms?, utc_offset_min?}` |
| `input.event` | core -> ui | `{control: "dial"\|"b1".."b4"\|"settings"\|"dial_press", action: "turn"\|"press"\|"hold"\|"release", delta?}` |
| `input.event` | ui -> core | same payload: the browser's key, wheel and pointer events, mapped by the interim rule in `device/core/SPEC.md`, so the core knows there was input |
| `media.state` | core/agent -> ui | `{source: "spotify"\|"pc"\|"phone", app, title, artist, position_ms, duration_ms, playing, can_seek, art_url?}` |
| `media.command` | ui -> core -> agent | `{source, command: "play_pause"\|"next"\|"prev"\|"seek"\|"skip_seconds"\|"volume", value?}` |
| `media.art` | agent -> core | `{key, mime: "image/jpeg"\|"image/png", part, parts, data}`: one piece of a cover picture, see "Media" |
| `stats.snapshot` | agent -> core -> ui | `{rig, cpu: {usage_pct, power_w?, temp_c?}, ram: {used_mb, total_mb}, gpus: [{name, usage_pct, vram_used_mb, vram_total_mb, power_w, temp_c}]}` |
| `engine.status` | agent -> core -> ui | `{rig, engine: "llama.cpp"\|"basalt"\|"strata", up, model?, tokens_per_s?, prompt_tokens_total?, predicted_tokens_total?}` |
| `deck.layout` | core -> ui | `{profile, pages: [{name, tiles: [{id, label, icon?, live?: {source, field}, action_id}]}]}` |
| `action.run` | ui -> core -> agent | `{action_id}` |
| `action.result` | agent -> core -> ui | `{action_id, ok, message?}` |
| `pomodoro.state` | core -> ui | `{phase: "work"\|"break"\|"idle", block_index, blocks_total, remaining_s, block_done?}` |
| `pomodoro.command` | ui -> core | `{command: "start"\|"pause"\|"skip"\|"reset"}` |
| `notify` | core -> ui | `{app, title, body, ts}` |
| `power.command` | core -> agent | `{target_rig, command: "sleep"\|"shutdown"\|"wake"}` |
| `auth.challenge` | agent -> core | `{nonce, proof}` |
| `auth.proof` | core -> agent | `{proof}` |
| `pair.offer` | agent -> core | `{rig, token}` |
| `pair.answer` | core -> agent | `{accepted}` |
| `agent.link` | core -> ui | `{rig, state: "connecting"\|"offline"\|"pairing"\|"online"\|"attention", offer?, replaces?, reason?}` |
| `agent.pair` | ui -> core | `{rig, offer, accepted}` |
| `time.now` | agent -> core, core -> ui | `{time_ms, utc_offset_min?, rough?}` |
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
`id`, both are left out. The agent follows the same rule and uses `bad_frame`, `bad_payload`, `hello_required` and `bad_hello` the same way; its other codes are under "Auth and pairing". Codes the device core sends on the UI link:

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
  After it, the core sends the current `pomodoro.state`, and then one
  `agent.link` for each agent it connects to. A second `hello` is ignored.
- If the core knows what time it is, it sends a `time.now` right after those, again
  every time its clock is set, and once a minute. See "Time".
- A frame the UI sends is at most 8 KiB (8192 bytes). The core closes the link
  on a larger one.
- `input.event` also goes ui -> core on this link (see the table), until the
  core reads the input device itself.

### Agent links on the UI link
`agent.link` tells the UI how the core's link to one agent stands. The core sends one for each agent it connects to after the UI's `hello`, and to every UI when one changes. `rig` is the name the core's config gives that agent. An agent the core does not connect to gets no `agent.link`.

| `state` | Meaning | What to show |
| --- | --- | --- |
| `connecting` | The core is trying and has no result to show yet: from its start until the first try has ended (`offline` if it has to wait before it can try), and from an accepted press until the login that follows it has ended | Nothing |
| `offline` | There is no trusted link, and nothing for the person to do on the device | "PC offline" |
| `pairing` | The agent offered to pair. `offer` names this prompt | "Pair with this PC?", and with `replaces` also "This will replace the pairing this device already has" |
| `online` | The link is trusted | Nothing |
| `attention` | There is no trusted link, and the person has to do something. `reason` says what | The text for the `reason`, below |

- `offer` is there when `state` is `pairing` and only then. `replaces` can be there only then too: it is `true` when the device already holds a token for this rig, which accepting replaces once the pairing is finished. When it is not `true` it is left out, and a frame with `false` is refused. `reason` is there when `state` is `attention` and only then.
- Only `online` means that what the agent provides can be used.
- `stats.snapshot` and `engine.status` carry the name the agent gives itself, and `agent.link` the name in the core's config. They match only when the two names are the same, so give the rig the same name on both sides. The core only logs a difference today (open: settled with the stats ticket). A tile of `deck.layout` does not say which rig its action runs on, so the UI cannot tell yet which tiles to grey out when one of several rigs is not `online` (open: it needs a field in `deck.layout`).
- A rig with no `agent.link` is not linked by the core, for example a laptop whose messages the desktop's agent relays. How to show it is decided in the UI's ticket.
- When two rigs are in `pairing`, the UI shows one prompt at a time.
- The core tries again by itself in `offline` and `attention`. It sends no `connecting` for a new try: the state stays until the new try has another result.

| `reason` | What to show |
| --- | --- |
| `not_paired` | "Not paired with this PC". To pair, run `side-agent-setup pair` on the PC. After a no or a prompt nobody answered the device may not ask again for up to 15 minutes; restarting the core ends that wait |
| `paired_elsewhere` | This PC does not hold the device's token. Run `side-agent-setup unpair` and then `pair` on the PC |
| `agent_unavailable` | "The PC's agent cannot read its settings". Its log on the PC says why |
| `pairing_failed` | "Pairing did not finish on the PC". Its log on the PC says why |
| `device_storage` | "The device cannot read or save its pairing". The core's log says why |

A `not_paired` that follows `pairing_failed` or `device_storage` does not replace it: the state stays, and nothing is sent, until a try has another result than `not_paired`. When the core can read or write its tokens again after it could not, it goes from `device_storage` to `offline` before its next try.

`agent.pair` answers the prompt. `rig` and `offer` are the ones of the `agent.link` that asked.
- The UI sends `accepted: true` only for a press of a physical button on the device that began while that prompt was on the screen. A touch does not accept. `accepted: false` may come from any input.
- The first answer to a prompt counts. The core logs and ignores an answer whose `offer` is not the one it is asking about now, so a late press accepts nothing. When its link to the core closes, the UI forgets every prompt; the core sends the ones that are still up after the next `hello`. The core sends no reply to an `agent.pair`: the next `agent.link` shows what happened.
- The core cannot see whether a button was pressed. It trusts the UI for that, because the UI is the page the core serves itself on the device's loopback address. The `Origin` check on `/ws` keeps other web pages out. It does not keep out another program on the device. When the core listens on any other address than loopback, it ignores `accepted: true`, because a UI on another machine cannot press a button on the device. The prompt then stays up. A UI whose prompt is still there after a yes should say that the pairing has to be accepted on the device, with the core listening on loopback.

## Media
`media.state` says what one player shows now, and `media.command` drives it. An agent reports the PC's current media session, the one Windows itself would show: the Spotify app, a video in a browser, or any other player that tells Windows what it plays.

- **How often.** On a trusted link the agent sends a `media.state` as soon as there is a player, again whenever the title, the artist, the app, `playing`, `can_seek` or the length changes or the position jumps (a seek), and otherwise every 5 seconds while a player is there. `position_ms` is where the track stood when the frame was made; a reader counts on from there while `playing` is true. While there is no player it sends nothing.
- **The player went away.** There is no frame for "nothing is playing". When the player closes, the agent sends its last `media.state` once more with `playing: false`, and then nothing until there is a player again.
- **`source`.** `spotify` when the player is the Spotify app, `pc` for every other player on a PC. `app` is the player's name as a person would say it ("Spotify", "Chrome"). A field the player does not give is an empty string, or `0` for a length nobody knows.
- **Commands.** `play_pause`, `next` and `prev` take no `value`. `seek` takes the new position in milliseconds, `skip_seconds` the seconds to move by (negative is back). The agent applies a command to the player it last reported, whatever `source` says. It answers only when it could not do it, with an `error` whose `re` is the command's `id`: `no_player` when there is none, `unsupported` when the player or the agent does not offer that command (`volume` for now, and `seek` while `can_seek` is false), `failed` when Windows or the player refused. A command that worked has no answer of its own: the next `media.state` shows it.
- **The cover.** A frame is at most 64 KiB and a cover is often more, so an agent sends a cover in pieces before the `media.state` that shows it. Each `media.art` carries the picture's `key` (16 lowercase hex characters, made from its bytes, so the same picture has the same key), its `mime`, `part` (from 0), `parts` (1 to 16) and `data`: at most 32 KiB of the picture in base64. The pieces go in order, with nothing else in between on that link. The `media.state` that follows names the picture as `art_url: "art:<key>"`. An agent sends a picture once to each link, and again only after another picture. A picture over 512 KiB, or one that is not a JPEG or a PNG, is not sent, and the `media.state` then has no `art_url`. The agent sends what the player gave Windows as it is: it does not make it smaller.
- **The cover, through the core.** The core keeps the last pictures it got complete from each agent (4 of them) and serves each at `/art/<key>` on the address its UI comes from, with the picture's `mime`. In the `media.state` it passes on it writes `art_url` as that path, `/art/<key>`, when it holds that picture, and leaves `art_url` out when it does not. A `media.art` that is out of order, names another `key` half way, or would make a picture over 512 KiB, drops the picture it belongs to. The UI reads `art_url` against the address it reached the core at.
- **Through the core.** The core passes an agent's `media.state` on to every UI as it came, with `from` still `agent:<rig>`, so the UI can tell which PC plays. It keeps the last one from each agent while that agent's link is `online`, and sends it to a UI that arrives after the `agent.link` frames, with `position_ms` counted on to that moment when `playing` is true. When a link stops being `online` the core forgets that agent's `media.state` and sends nothing about it: the `agent.link` frame already says the PC is away. A `media.command` from the UI goes to the agent whose `media.state` the core holds: the newest one that plays, or else the newest. When it holds none, the UI is answered with an `error` with code `no_player` and the command's `id` as `re`. An `error` the agent answers a command with is not passed on to the UI yet: the core logs it.

## Time
The Car Thing has no clock that keeps the time while it is off, and no internet. `time.now` is how it learns the time: `time_ms` is Unix milliseconds, `utc_offset_min` the minutes local time is ahead of UTC right then (negative west of it).

- **Agent -> core.** On a trusted link the agent sends one `time.now` a minute, the first one a minute after its `hello`: the PC's clock and offset, read when the frame is made. `utc_offset_min` is left out when the PC cannot tell, and the core then keeps the offset it has. The agent never sends `rough`. The core sets its clock from each one, exactly as from the `time_ms` of the agent's `hello`. A `time.now` on a link that is not trusted is a frame that is not allowed at that point, and sets nothing. With two agents the last one heard wins.
- **Core -> UI.** The core sends its own time: after the UI's `hello` (after the `agent.link` frames), every time an agent set its clock, and once a minute. `utc_offset_min` is left out while the core has never been told one. The UI counts on from the last `time.now` by itself, so a missed frame costs nothing. While the core does not know the time at all it sends no `time.now`, and the UI shows no time of day.
- **`rough`.** The core writes the time to its disk, with the offset: when an agent first sets it, when a set changes the offset or moves the time by 2 seconds or more, and otherwise 5 minutes after the last write, so the saved time is never more than 5 minutes old. When it starts, it reads that back and counts on from it: the result is behind by however long the device was without power. Until an agent sets the clock again, every `time.now` the core sends carries `rough: true`. `rough` is `true` or left out, never `false`. A UI must not show a rough time as the time of day; it may use it where being behind does no harm. The first `time.now` without `rough` replaces it. A rough time is never written back to the disk, so a device that starts many times without a PC does not drift further than its last real time plus what it counted. The core never moves from a time an agent gave it back to a rough one.
- A core that sets the system's clock (`device.set_clock`) sets it only from an agent, never from the saved time.

## Auth and pairing (core <-> agent)

The agent serves only `/ws`, only on the one address in its config, and never on a wildcard address (`0.0.0.0` or `::`). It refuses a handshake that carries an `Origin` header, because a browser sends one and the device core does not. Until a link is trusted, the agent reads nothing but the frames below.

**Token, nonce, proof.** All three are 32 bytes written as 64 lowercase hex characters; a frame that carries anything else in their place is answered with `bad_payload`.
- The token is the secret the two sides share. The agent makes it when a device pairs (not when the agent first runs). The agent keeps it in its git-ignored local config, and the core in a git-ignored file of its own. It is never logged, nobody copies it by hand, and it crosses the link once, in `pair.offer`. After that neither side sends it again.
- A nonce is 32 random bytes one side makes up for one link.
- A proof is `HMAC-SHA256(key, message)` in lowercase hex, where `key` is the token's 64 characters as ASCII and `message` is the ASCII text `sidething-v0 <side> <core nonce> <agent nonce>` with single spaces and `<side>` either `agent` or `core`.
- Worked example: token `0123456789abcdef` four times over, core nonce `c0` 32 times, agent nonce `a9` 32 times. The agent's proof is `270163f28be4d1ef0553e3cf12ded0b486748461da9751a845be19b0ea53592b` and the core's is `e3ed5e01e64d4f49a5de5a877c9333edf990202b62a8ecf30238cecad6ac9e96`. The fixtures `hello-with-nonce`, `auth-challenge` and `auth-proof` carry the same numbers.

**Paired** (the agent's config holds a token; it is read again for every new link):
1. The core's first frame is `hello` with `role: "core"`, its `version` (not empty) and a new `nonce`, sent with `from: "device"`. The agent checks all of that: a first frame that is not `hello` is `hello_required`, and a `hello` with another `role` or `from`, an empty `version` or no `nonce` is `bad_hello`.
2. The agent answers `auth.challenge` with `re` set to the `hello`'s `id`: its own new `nonce` and the agent's proof.
3. The core checks the agent's proof. If it is wrong, this is not the PC it paired with: the core closes the link and sends nothing more. If it is right, the core sends `auth.proof` with `re` set to the challenge's `id` and the core's proof.
4. The agent checks the core's proof. If it is wrong: `error` with code `unauthorized`, and the link is closed. If it is right, the link is trusted and the agent answers the `hello` (`re` is the `hello`'s `id`): `role: "agent"`, its `rig`, its `version`, `time_ms` (the PC's clock, Unix milliseconds) and `utc_offset_min` (minutes the PC's local time is ahead of UTC right now, negative west of it; left out when the PC cannot tell, and then the core keeps the offset it has). The core sets its clock from these. The offset is the one in force when the `hello` was sent. On a trusted link the agent then sends a `time.now` once a minute (see "Time"), so a daylight-saving change or a clock that was corrected reaches the core within a minute.

**Unpaired** (no token in the agent's config):
1. The core sends `hello` as above.
2. Pairing is closed unless the person at the PC opened it in the last 2 minutes (`side-agent-setup pair`). While it is closed the agent answers `error` with code `not_paired`, offers nothing and closes the link. "The last 2 minutes" is by the PC's own clock. The agent removes the pairing file when a pairing ends (stored, declined, failed, or its offer ran out), or when a device it could offer a token to says `hello` and the file is more than 2 minutes old (no token stored, no accepted token waiting, no other link's offer out in that pairing). Until then one can remain, also after a crash, a restart, a failed removal, or when the PC's clock was set back: a file dated in the future is not removed, and looks fresh once the clock catches up. `unpair` removes it and `pair` replaces it; a file that `unpair` cannot remove (it says "pairing may still be open") has to be removed by hand.
3. While it is open the agent takes the offer for this link, then looks once more that this pairing is still the open one and that no token has been stored meanwhile (`not_paired` if the pairing was closed or has become more than 2 minutes old, `pairing_busy` if another link has just paired), and only then sends `pair.offer` with `re` set to the `hello`'s `id`, its `rig` and a new random `token`. One offer is out at a time: a link from another address that asks meanwhile gets `error` with code `pairing_busy`, or `not_paired` once the pairing is more than 2 minutes old; the offer that is out is not affected by either. A new link from the same address as the offer takes the offer over and the old link is closed, so a core that lost power and came back is not kept waiting; so does any link once the offer's pairing is no longer the open one (step 8). Once a token has been accepted and waits for its proof (step 7), no new offer is made: every link that says `hello` is challenged with that token. A link that was already past that point when the token was accepted gets `pairing_busy`.
4. The core asks the person at the device. Only a button press on the device accepts. The core answers `pair.answer` with `re` set to the offer's `id`. On `accepted: true` the core first writes the offered token down as *pending*, next to any token it already holds, and then sends the answer. The pending token is the one it proves with from here on; the token it held before stays in place until step 6 has finished.
5. `accepted: false`: `error` with code `pairing_declined`, the link is closed and the pairing the offer was made in is closed. A pairing opened after that offer stays open. No answer within 2 minutes of the offer, or a closed link: the offer is void.
6. `accepted: true`: the agent goes on with step 2 of the paired case on the same link, using the offered token (`re` is the answer's `id`). It writes the token to its config only when the core's proof has arrived and is right, it is still within 2 minutes of the offer, and the pairing is still the open one; then it answers the `hello`. That `hello` is what makes the pending token the core's token: only then does the core replace the one it held before.
7. If the link drops between the answer and the agent's `hello`, the agent still holds the accepted token, in memory only, until 2 minutes after it sent the offer (however late the answer came). A new link from the core in that time runs the paired case with it: the core checks the agent's proof against its pending token first, and a right proof from the core stores it, also when another link of the core's has stored the same token a moment before. A proof that arrives after the 2 minutes gets `not_paired` and stores nothing, unless the agent has stored that same token by then (another link of the core's proved it in time; the agent waits for such a write if it is still under way, and answers `unavailable` if it cannot tell in time): then the late proof is a proof of the stored token and the link is trusted. If nothing was stored, the agent is unpaired again after that time. The agent also forgets an accepted token that is not stored yet when it restarts, and when it has to open its listening socket again (after its address went away and came back): the core's next link is then offered a new token while pairing is still open, and gets `not_paired` once it is not. The core does not drop its pending token by the clock. It keeps it until the agent settles it, on this link or a later one, however much later and across restarts of the device: a right agent proof for the pending token followed by the agent's `hello` makes it the stored token; four things drop it, and then the core goes on with the token it held before, if any: a `pair.offer`; a `not_paired`; an agent proof that fits neither the pending nor the stored token; and a link becoming trusted with the stored token (the agent proved the stored one and answered `hello`, so it never stored the pending one). `pairing_failed`, `unavailable` and a closed link do not drop it. While the core waits for the agent's `hello` after its own proof and the 10 seconds run out, the pending token stays pending and the core reconnects: the agent may have stored it already.
8. `side-agent-setup unpair`, or `pair` run again, ends a pairing that is under way. While an offer is out the agent looks about once a second whether the pairing it was made in is still the open one, and if not sends `error` with code `not_paired` and closes the link. An answer that arrives first is handled as an answer: `accepted: true` gets `not_paired`, because the pairing is closed, and `accepted: false` gets `pairing_declined`. An accepted token that is not stored yet is dropped: the agent checks before the challenge and again when it stores. A new link is never told `pairing_busy` because of an offer from a pairing that has been closed. The agent never stores a token over one that is already there.

**What the device core must do** (ticket #16). This section is meant to be enough to write the core's side without reading the agent.
- Take a token only after a press on the device. Write it down as pending before sending `pair.answer`, and make it the stored token only when the agent's `hello` arrives after the proof (steps 4, 6 and 7). Until then a token the core already had stays, so an offer that comes to nothing cannot cost the core a pairing that works.
- A `pair.offer` that was accepted with a press and confirmed by the agent's `hello` is the only thing that replaces a stored token. Being offered one while holding a token means the PC was unpaired: ask the person again.
- Nothing a peer says makes the core delete a stored token, or send any token. A pending token is dropped only in the four cases step 7 lists.
- An agent's `hello` counts only after a right agent proof on this link and the core's own `auth.proof`. One that comes earlier is a frame that is not allowed at that point: the core closes the link, sets no clock and settles no token. The `hello` must have `role: "agent"`.
- Before trust the core takes a frame only when its `from` is an `agent:<rig>`, and `auth.challenge`, `pair.offer` and `hello` only with the `re` the steps above give them. Anything else is a frame that is not allowed at that point. An `error` is taken whatever its `re` is.
- When the core cannot write the pending token down, or not within 5 seconds of the press or before the offer's 2 minutes are over, it does not answer: it closes the link and shows `device_storage`. The agent may then offer again; the next rule says when the person is asked again.
- After the person declined an offer, after an offer nobody answered in time, and after a yes the core could not write down, the core asks nobody about that rig for a while: 1 minute the first time, doubling each time up to 15 minutes. It still connects as usual. It takes a `pair.offer` in that time as a sign that the PC is not paired (a pending token is dropped), closes the link without an answer and goes to `not_paired`, unless the state is `device_storage` or `pairing_failed`, which stays. The wait starts again at 1 minute after a link was trusted, and when the core restarts there is none. So a person who declined by mistake may have to wait, and then open pairing on the PC again. An agent that ends its offer earlier, with an `error` or by closing the link, does not start the wait: running `pair` again on the PC does just that. Such prompts are limited by the backoff only.
- A pending token that is dropped is not used again from that moment on. Its removal from the core's file can come later, at the latest with the next write that works; after a restart before that, the agent settles it once more.
- Check the agent's proof before sending anything else. A core with a pending token checks against that one first and against its stored token second. If the proof fits the stored token, the pending one was never stored by the agent: go on with the stored token, and drop the pending one once this link is trusted (one of step 7's four cases). If the proof fits neither, this agent does not hold the device's token (another PC; this PC was unpaired and paired with something else; or the core dropped a pending token that the agent had in fact stored, which can happen when something else answered `not_paired` on the agent's address in between): drop a pending token, close the link, send nothing, reconnect with the backoff below, and tell the person to run `side-agent-setup unpair` and then `pair` on the PC. Never send `auth.proof` to an agent whose proof was wrong.
- A core that holds no token and gets `auth.challenge` is talking to a PC that is paired with something else. It closes the link, sends nothing, and tells the person the same.
- Show "Pair with this PC?" only while the link the offer came on is open. Take the prompt away, and treat a press as too late, when that link closes for any reason or 2 minutes after the offer arrived; after the 2 minutes the core closes the link itself. The agent closes it when the offer runs out, within about a second of `unpair` or a new `pair` on the PC (with `not_paired`), and when a newer link takes the offer over.
- Timeouts on the core's side: the TCP connect and the WebSocket upgrade get 5 seconds together. After its `hello` it waits 5 seconds for `auth.challenge`, `pair.offer` or `error`. After `pair.answer` with `accepted: true` it waits 5 seconds for `auth.challenge` or `error`. After `auth.proof` it waits 10 seconds for the agent's `hello` or `error` (the agent may be writing the token to disk). The agent keeps inside these whatever its disk does: it answers a `hello` within 4 seconds, an accepting `pair.answer` within 4 seconds and an `auth.proof` within 9 seconds, with `unavailable` or `pairing_failed` if it has nothing better by then. After `pair.answer` with `accepted: false` it waits 5 seconds for `pairing_declined` and then closes the link itself. On a timeout it closes the link and reconnects; a pending token stays pending until the agent settles it (step 7).
- A trusted link: answer WebSocket pings. The agent sends one every 15 seconds, whether or not the core has been sending, so a core hears something at least that often. Call the link dead and reconnect when nothing at all, frame or ping, has arrived for 45 seconds.
- Before the link is trusted, a frame from the agent that is not valid protocol v0, or is not one of the frames this section allows at that point (`auth.challenge` or `pair.offer` after the core's `hello`, `auth.challenge` after an accepting `pair.answer`, the agent's `hello` after `auth.proof`, and `error` at any point), means this is not a working agent: close the link, send nothing more, and reconnect with the backoff. Do not answer it with `error`. After trust, the general rules apply: answer a bad frame with `error`, ignore an unknown `type`. The core closes the link, before and after trust, on a frame larger than 64 KiB.
- The core does not check that the `rig` in the agent's `hello` is the name its own config gives that agent: the token says which PC it is. It logs a difference.
- A `hello` without `time_ms` leaves the clock as it is.
- What to show the person (the UI gets it as an `agent.link`, see "Agent links on the UI link"): for a proof that is wrong or a challenge to a core with no token, `paired_elsewhere`; for `not_paired`, and after the person declined or did not answer in time, `not_paired` (a link that closes in the last 2 seconds of the core's 2 minutes counts as not answered in time, because the agent's 2 minutes can end first; once the person has said yes it does not, and a link that closes while the token is being saved shows `offline`); for `unavailable`, `agent_unavailable`: "the PC's agent cannot read its settings" and that its log on the PC says why; for `pairing_failed`, `pairing_failed`: "pairing did not finish on the PC" and that its log says why; for every other error code, timeout and closed link, `offline`. After `pairing_failed` the agent makes no more offers in that pairing and the core keeps its pending token, because the agent may have stored the token after all (a write that was already under way when the agent gave up waiting for it can still finish). The next link settles it: if the agent did store it, the link is challenged and the pending token is confirmed; if it did not, the link gets `not_paired`, the pending token is dropped, and the person runs `side-agent-setup pair` again once the log's problem is fixed. If `pair` then answers "already paired", the write did finish: reconnect the device instead. In both cases a token the core already held is kept.
- Reconnect with one backoff for every reason: 1 second, doubling to 30 seconds, back to 1 second after a link was trusted. That covers a closed or refused link and every `error` on this link: `not_paired`, `pairing_busy`, `pairing_declined`, `pairing_failed`, `unavailable`, `unauthorized`, `hello_required`, `bad_hello`, and a `bad_frame` or `bad_payload` that closed the link. On `not_paired` keep the stored token (a pending one is dropped, step 7) and show "not paired with this PC". After `pairing_declined` do not prompt again by itself: the next link gets `not_paired` until the person opens pairing on the PC again, also when the agent could not remove its pairing file: it remembers the pairing that was declined and makes no more offers in it. The same holds after `pairing_failed`. It remembers which pairings are over in memory only (the last four of them), so if a pairing's file is still there and the agent restarts or opens its listening socket again within that pairing's 2 minutes, an offer can come once more; the answer is still the person's to give.
- After `unpair` on the PC no new login succeeds: the agent reads its config again after the proof, before its `hello`. A login that is at that very last step at the instant `unpair` finishes can still get its `hello`; like every trusted link it is then closed about 15 seconds later at most (the agent reads its config every 15 seconds on a trusted link; 16 when a read fails and is tried a second time; and up to 30 when the agent's disk does not answer at all, because that read is given 15 seconds before the link is closed for it). Treat a closed link like any other: reconnect, and act on what the next `hello` gets.

**What this does not protect against.** The link is not encrypted and frames are not signed. Pairing is trust on first use: while the person has pairing open, the first thing that reaches the agent's address gets the offer. That can be anything that can connect to that address, not only the Car Thing. The device can be shown an offer by anything that answers on the agent's address, which is why only a press accepts and why the person should start pairing on the PC first. Something that answers on the agent's address can also, by making offers that are declined or left unanswered, push the wait before the device asks again to 15 minutes. Something that sits between the two while they pair sees the token, because `pair.offer` carries it as plain text. A program that takes the offer accepts it itself, so nobody is asked on the Car Thing: the press protects the device, not the PC. Something that sits between the two only after pairing cannot learn the token and cannot pass either proof without it, but once the two ends have trusted each other through it, it can read, change, drop and add frames. A program on the PC running as the same user can read the token from the config, and can open pairing itself.

**Error codes on this link**

| Code | Meaning | Link afterwards |
| --- | --- | --- |
| `hello_required` | The first frame is not `hello` | closed |
| `bad_hello` | The `hello` has another `role` than `core`, another `from` than `device`, an empty `version` or no `nonce` | closed |
| `unauthorized` | A wrong proof; a frame out of turn before the link is trusted; a right proof of a token that is no longer the stored one (the PC was unpaired during the login); a proof of an offered token when the agent has stored a different one meanwhile; or an answer to an offer that a newer link has taken over | closed |
| `not_paired` | The agent has no token and pairing is not open on the PC; the pairing an offer was made in has been closed, declined or has failed; or the proof of an accepted token came more than 2 minutes after the offer and the agent has not stored that token | closed |
| `pairing_busy` | Another address has an offer out, a token was accepted and waits for its proof, or another link finished pairing while this one was about to be offered a token | closed |
| `pairing_declined` | The device answered `accepted: false` | closed |
| `pairing_failed` | The agent could not make or store the token, or could not do so in time. The agent holds the accepted token no longer and makes no more offers in that pairing (it remembers that until it restarts or opens its listening socket again). Usually nothing is paired; a write that was already under way when the agent gave up waiting can still finish, and then the token is stored. The core keeps its pending token and lets the next link settle it | closed |
| `unavailable` | The agent could not read its config or its pairing file (also when the disk did not answer in time: see the core's timeouts for how long the agent takes at most), or could not get random bytes for a nonce. Nothing is decided by it: the core keeps its stored token and a pending one, and tries again with the backoff. A token the agent stored just before the read that failed is still stored | closed |
| `bad_frame` | The frame is not a valid envelope (see Errors) | open once trusted, closed before |
| `bad_payload` | The envelope is valid but the payload does not fit its `type` | open once trusted, closed before |

As everywhere (see Errors), an `error` that answers a frame carries that frame's `id` as `re` in the envelope and in the payload, and neither when the frame had no readable `id`. The agent repeats an `id` as `re` only when it is at most 64 bytes long: a frame with a longer `id` is answered without `re`, in the envelope and in the payload, so an answer never grows with what it answers. The core does the same in the `error` it sends on this link. Keep ids on this link to 64 bytes or fewer.


Before a link is trusted the `message` of an `error` is a fixed text: the details go to the agent's log, not to the peer.

**Limits.** Before trust, each frame the agent waits for must arrive within 3 seconds, except the answer to an offer (2 minutes from the offer); so must the HTTP upgrade. At most 3 links may be untrusted at once, counted from the moment the TCP connection is accepted. One more closes the oldest link of the source address that holds the most of them, so one address that keeps connecting pushes out its own links and not another address's. The one link that is waiting for a press on an offer is not counted and not closed for room, so 4 links that are not trusted can be open at once. When the device answers yes, the link is counted again from that moment. When it answers no, the link is not counted again: the agent sends `pairing_declined` and closes it, after trying for at most 4 seconds to remove the pairing file. Unless the agent listens on a loopback address, it drops a link whose source address is one of the PC's own (guess: not checked on hardware, it rests on the Car Thing's end of the USB link having an address of its own): the device core connects from its own address, and a program running directly on the PC normally connects from one of the PC's. A virtual machine or WSL on the PC has an address of its own and is not caught by this. At most 2 links may be trusted: one more replaces the oldest. Untrusted links never take a trusted link's place. On a trusted link the agent sends a WebSocket ping every 15 seconds, whatever else is sent or heard, and closes the link when a ping is due and nothing has been heard since the one before, and it closes the link when the token it proved is no longer the one in the config, which it reads every 15 seconds. A frame the agent cannot send within 5 seconds closes the link. A frame larger than 64 KiB closes the link. When accepting links fails 5 times in a row the agent closes every link, opens its listening socket again and starts over (guess: that this is what happens when the USB link is unplugged has not been seen on hardware).

This keeps one misbehaving address from shutting the device out. It does not stop a peer that connects from many source addresses at once, or one that forges the device's own address on the USB link: those can still take the untrusted places as fast as the device asks for one.

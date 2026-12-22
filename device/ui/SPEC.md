# device/ui spec

The screen of the Car Thing: one page in one Chromium tab at 800x480, plain HTML, CSS and JS with no build step, no
framework and no dependency. It talks only to the device core, over `ws://<same host>/ws`, with the frames in
[`protocol/PROTOCOL.md`](../../protocol/PROTOCOL.md).

## Owns
- Drawing the four screens: Now playing, Pomodoro, Stats, Deck. Only Pomodoro is built. The other three are
  placeholders that show the last frame of their kind as text, until their own tickets build them.
- The tabs along the top, one under each preset button.
- For now, the button map and the current screen (see "Not decided yet").
- Two covers over everything: "Block done" (`pomodoro.state` with `block_done`) and a black "screen off".

## Must not
- Put anything from the socket into `innerHTML`. Text goes in with `textContent`.
- Poll, or keep a list that can grow: one frame of each kind is kept, with small limits on rigs, engines and tiles.
- Take a dependency or a build step, or load anything from the network.
- Talk to an agent directly.

## Button map
One table, `BUTTON_MAP` in `app.js`. Each control has an action for `press` and, for some, `hold`. The default is the
map in the v1 spec:

| Control | Press | Hold |
| --- | --- | --- |
| Button 1 (`b1`) | Now playing | |
| Button 2 (`b2`) | Pomodoro | start or stop the timer |
| Button 3 (`b3`) | Stats | show the next rig |
| Button 4 (`b4`) | Deck | |
| Settings (`settings`) | back to the screen before | screen off, until the next input |
| Dial (`dial`), turn | volume: `media.command` `volume`, `value` = steps turned | |
| Dial press (`dial_press`) | `media.command` `play_pause` | |

- The UI acts on `input.event` from the core: `press` is a short press, `hold` a long one, `turn` carries `delta`,
  and `release` does nothing. That `press` comes only for a short press, not at the start of a hold, is a guess
  until the core sends these events.
- The first input after "screen off" or "block done" only clears the cover.
- To remap, change `BUTTON_MAP`. The actions it can name are the keys of `ACTIONS`.

## Dev mode
The same page works in a desktop browser, and on the device until the core reads `/dev/input`:

| Browser event | Control |
| --- | --- |
| keys `1` to `4` | buttons 1 to 4 (guess for the device) |
| `Escape`, and `m` | settings button (`m` is a guess for the device) |
| `Enter` | dial press (guess) |
| mouse wheel, either axis | dial turn, one step per event (guess) |

A key held for 600 ms (`HOLD_MS`) is a hold; let go sooner and it is a press. None of these codes is recorded in
[`docs/input-map.md`](../../docs/input-map.md) yet. The table is `KEYS` in `app.js`. Load the page with `?keys=off`
to stop the keys and the wheel from acting, for when the core sends `input.event` itself.

Every key, wheel turn and touch is also reported to the core as an `input.event`, by the interim input rule that the device-core ticket adds to
`device/core/SPEC.md`, so the core knows there was input.

## Not decided yet
- The v1 spec gives the current screen and the button map to the core, read from the config. `PROTOCOL.md` has no
  message that tells the UI which screen to show or what a control does, so for now the map lives here and a remap is
  an edit to `BUTTON_MAP`. When the core owns it, `BUTTON_MAP`, `KEYS` and the hold timer leave this folder.
- `pomodoro.state` does not say whether the timer is running. "Start or stop" works it out from the once-a-second
  states, so a hold in the first second after a change can send the wrong command.
- `PROTOCOL.md` does not say what `value` means for the `volume` command. The UI sends steps, up or down.
- Screen off is only a black cover here. Turning the backlight off is the core's job.

## How to test
```
node --check device/ui/app.js
node tools/fake-core/server.js
```
Open `http://localhost:8765/?state=normal` at 800x480 and go through every screen by tab, by key and by
`/_fake/send?fixture=input-event-b1-press` (and the other `input-event-*` fixtures), in each fake-core state. The
browser console must stay free of errors. A PR that changes a screen attaches its 800x480 screenshot; the current
ones are `docs/img/screen-*.png`.

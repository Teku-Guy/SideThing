# device/ui spec

The screen of the Car Thing: one page in one Chromium tab at 800x480, plain HTML, CSS and JS with no build step, no
framework and no dependency. It talks only to the device core, over `ws://<same host>/ws`, with the frames in
[`protocol/PROTOCOL.md`](../../protocol/PROTOCOL.md).

## Owns
- Drawing the four screens: Now playing, Pomodoro, Stats, Deck. Only Pomodoro is built. The other three are
  placeholders that show the last frame of their kind as text, until their own tickets build them.
- The tabs along the top, one under each preset button (guess: the alignment is not checked on the device).
- For now, the button map and the current screen (see "Not decided yet").
- Two covers over everything: "Block done" (`pomodoro.state` with `block_done`) and a black "screen off" (see
  "Covers").

## Must not
- Put anything from the socket into `innerHTML`. Text goes in with `textContent`.
- Poll, or keep a list that can grow: one frame of each kind is kept, with small limits on rigs, engines and tiles.
- Take a dependency or a build step, or load anything from the network.
- Talk to an agent directly.

## Button map
One table, `BUTTON_MAP` in `app.js`. Each control has an action for `press` and, for some, `hold`. The default is the
map in the v1 spec. The table has the shape and the action names of `[buttons]` in
[`config/example.toml`](../../config/example.toml), where the dial press is `press` of `dial`:

| Control | Press | Hold |
| --- | --- | --- |
| Button 1 (`b1`) | `screen:now-playing` | |
| Button 2 (`b2`) | `screen:pomodoro` | `pomodoro:start-stop`: start or pause the timer |
| Button 3 (`b3`) | `screen:stats` | `stats:toggle-rig`: show the next rig |
| Button 4 (`b4`) | `screen:deck` | |
| Settings (`settings`) | `nav:back`: the screen before | `screen:off`, until the next input |
| Dial (`dial`), turn | `media:volume`: `media.command` `volume`, `value` = steps turned | |
| Dial press (`dial_press`) | `media:play-pause`: `media.command` `play_pause` | |

- The UI acts on `input.event` from the core: `press` is a short press, `hold` a long one, `turn` carries `delta`,
  and `release` does nothing. That `press` comes only for a short press, not at the start of a hold, is a guess
  until the core sends these events.
- A command that could not be sent shows "Core offline", never a success message.
- To remap, change `BUTTON_MAP`. The actions it can name are the keys of `ACTIONS`.

## Covers
- The input that finds a cover up only clears it: any key (mapped or not), a tap or a dial turn. The whole gesture is
  used up, so the hold, the release and the click of that key or tap do nothing. A dial turn uses up the turns after
  it too, until the dial has rested for 300 ms (`TURN_GAP_MS`).
- A key or tap that began before a cover came up does nothing either: it neither clears the cover nor acts under it.
- "Screen off" is cleared by the UI. "Block done" is cleared by the core, when it hears of the input.
- A new "Block done" ends "screen off", so the notice is seen. The two are never up together, so one press
  does not dismiss both. An input already on its way to the core when a block ends can still clear the notice unseen.
  The fix is in the core (ignore input for a moment after it sets `block_done`) and belongs to issue #53.

## Dev mode
The same page works in a desktop browser, and on the device until the core reads `/dev/input`:

| Browser event | Control |
| --- | --- |
| keys `1` to `4` | buttons 1 to 4 |
| `m` | settings button |
| `Escape` | back button by the dial; it counts as the settings button until the protocol has a control for it |
| `Enter` | dial press |
| mouse wheel, either axis | dial turn, one step per event. On the device, right gave "volume up" and left "volume down"; the axis Chromium uses was not recorded (guess: horizontal) |

A key held for 600 ms (`HOLD_MS`) is a hold; let go sooner and it is a press. The device's codes are recorded in
[`docs/input-map.md`](../../docs/input-map.md). They are kernel codes. On the device the owner saw buttons 1 to 4 switch tabs, a hold of button 2 start the timer, and the dial give "volume up" to the right and "volume down" to the left (the message only; the core ignores the command); the keys Chromium reports for the settings button, the back button and the dial press are a (guess). The table is `KEYS` in `app.js`. Load the page with `?keys=off`
to stop the keys and the wheel from acting, for when the core sends `input.event` itself. They then do not clear
"screen off" either: the core's `input.event` does, and doing both would let one press wake the screen and act. With no link to the core, any key, turn or tap clears it.

Every key, wheel turn and touch is also reported to the core as an `input.event`, by the interim input rule in
[`device/core/SPEC.md`](../core/SPEC.md), so the core knows there was input.

## Not decided yet
- The v1 spec gives the current screen and the button map to the core, read from the config. `PROTOCOL.md` has no
  message that tells the UI which screen to show or what a control does, so for now the map lives here and a remap is
  an edit to `BUTTON_MAP`. When the core owns it, `BUTTON_MAP`, `KEYS` and the hold timer leave this folder.
- `config/example.toml` and the default map in issue #15 disagree. The UI follows the issue:
  - `dial.turn` is `context` in the config, and volume (`media:volume`) here.
  - The config also has holds that the issue does not: `b1` `media:switch-source`, `b4` `screen:notifications` and
    `dial` `voice:push-to-talk`. They do nothing here.
- `pomodoro.state` does not say whether the timer is running. The page knows at once after its own start or pause.
  Otherwise it goes by the once-a-second states, so "start or stop" can send the wrong command for up to 2.5 seconds
  after something else paused the timer, and for about a second after the page connects or something else started it.
  The real fix is a `running` field in `pomodoro.state`: protocol first, then the core.
- Volume: `value` is sent as relative steps, up or down, added up over 100 ms. `PROTOCOL.md` does not define what
  `value` means for `volume` yet.
- Known limit: the core logs and ignores `media.command` until it has an agent link, but the UI still shows
  "Volume +3". The message means the command was sent, not that the volume changed.
- Screen off is only a black cover here. Turning the backlight off is the core's job.

## How to test
```
node --check device/ui/app.js
node --test tools/ui-test/input.test.js
node tools/fake-core/server.js
```
The second line tests the input handling (covers, holds, dial, two keys, lost focus) in a real browser against the
fake core. It uses only Node 22 and a Chrome, Chromium or Edge already on the machine, which it starts headless with an
empty profile. Set `CHROMIUM` to the program's path to choose one. With no browser it reports "skipped" and passes. CI
does not run it. By hand:

Open `http://localhost:8765/?state=normal` at 800x480 and go through every screen by tab, by key and by
`/_fake/send?fixture=input-event-b1-press` (and the other `input-event-*` fixtures), in each fake-core state. For
the covers, send `input-event-settings-hold` and `pomodoro-state-block-done`, then clear them by key and by touch. The
browser console must stay free of errors. A PR that changes a screen attaches its 800x480 screenshot; the current
ones are `docs/img/screen-*.png`.

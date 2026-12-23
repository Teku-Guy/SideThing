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
- The pairing prompt, and what is wrong with the link to a PC (see "The link to a PC" and "Pairing prompt").

## Must not
- Put anything from the socket into `innerHTML`. Text goes in with `textContent`.
- Poll, or keep a list that can grow: one frame of each kind is kept, with small limits on rigs, engines, links and tiles.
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
- What lies over what, from the top: "Block done", the pairing prompt, the screens. "Screen off" is never up together
  with either of the first two: both end it when they come up, because the person has to see them.
- "Screen off" is cleared by the UI. "Block done" is cleared by the core, when it hears of the input.
- A new "Block done" ends "screen off", so the notice is seen. The two are never up together, so one press
  does not dismiss both. An input already on its way to the core when a block ends can still clear the notice unseen.
  The fix is in the core (ignore input for a moment after it sets `block_done`) and belongs to issue #53.

## The link to a PC
The UI keeps the last `agent.link` of each rig, at most 8 (`MAX_LINKS`; a ninth rig is dropped), and forgets them all
when its link to the core closes. A payload that is not what `PROTOCOL.md` says (a missing `state` or `reason`, one that is not text, an `offer`, `replaces` or `reason` with a state that has none, or `replaces` that is not `true`) is dropped, and what was there stays. The UI shows what
the core sent last, also when one state follows another quickly.

| `state` | What the UI does |
| --- | --- |
| `online` | Nothing is greyed out, no text |
| `connecting` | Greyed out, no text |
| `offline` | Greyed out, "PC offline" |
| `pairing` | Greyed out, under the pairing prompt |
| a `state` or `reason` this page does not know, from a newer core | Greyed out, no text, and a prompt for that rig goes away. The first one is logged to the console |
| `attention` | Greyed out, the text of `PROTOCOL.md` for the `reason`, and what to do about it |

- The text has a row of its own above the footer. The row is there only while there is a text, and the screen above it
  gets that much shorter, so it covers nothing.
- With more than one linked rig each text starts with the name of its rig. With more than one text, those for
  `attention` come first, and what to do is there for the first of them only, with the name of its rig. What to do goes
  below the text when it does not fit behind it, on at most two lines. What is still too long is cut off.
- Greyed out are the Now playing, Stats and Deck screens. The Pomodoro never is. Which rig decides is under "Not
  decided yet".
- While Now playing is greyed out, the dial and the dial press send no `media.command` and show the text of that row
  (without what to do), or "PC not connected" when there is none.

## Pairing prompt
"Pair with this PC?" with the name of the rig, over the whole screen, while an `agent.link` says `pairing`. It goes away
with any other `agent.link` for that rig, and when the link to the core closes. A new `offer` is a new prompt. When two
rigs ask, the prompt that is up stays and the other one comes after it. The core holds back prompts that would come too
soon after a no; the UI has no rule of its own for that.

With `replaces` the prompt is red instead of blue, says "This will replace the pairing this device already has", and the
key hint is "Press the dial: replace the pairing". The input rules are the same.

It is a small state machine, `prompt` in `app.js`:

| Phase | When | Input |
| --- | --- | --- |
| `covered` | "Block done" is over it | Belongs to "Block done" |
| `settling` | The first 700 ms in view (`PROMPT_SETTLE_MS`), again after "Block done" has gone, and again when a yes got no answer | Used up, answers nothing |
| `asking` | After that | Answers, see below: a yes at once, a no only when it began 1.5 s (`PROMPT_NO_MS`) or more after the prompt came into view |
| `waiting` | An answer was sent. "Waiting for the PC..." after a yes, "Not pairing. Waiting for the PC..." after a no, with no button and no key hints | Used up, answers nothing |

What answers, by the trust rule in `PROTOCOL.md` (only a press of a physical button that began while that prompt was on
the screen says yes; a no may come from anything):

| Input | Result |
| --- | --- |
| Dial press (`Enter`) that goes down and comes up while the same prompt is `asking` | Yes, sent when it comes up, however long it was held |
| Settings (`m`) or back button (`Escape`), the same way, that goes down after the 1.5 s | No |
| Tap or mouse click on "Do not pair" that begins after the 1.5 s and ends while the same prompt is `asking` | No |
| Any other tap or click | Nothing. A touch never says yes |
| Key repeat | Nothing |
| A key or finger that was down before the prompt, or before "Block done" went away | Nothing, also when it is let go on the prompt |
| Buttons 1 to 4, any other key, a dial turn | Nothing |
| `input.event` from the core, `settings` `press`, that arrives after the 1.5 s (the event does not say when the press began) | No |
| Any other `input.event` from the core | Nothing. It does not say when the press began, so it cannot be a yes |

- The input that answered does nothing else, and neither does one that began on a prompt that has gone since.
- The 700 ms are there because a press in the first moment was meant for what was on the screen before. They are longer
  than a hold (`HOLD_MS`), so a short press that began before the prompt has ended by then.
- A no takes longer to count than a yes because it is easier to give by accident and costs more: after a no the core asks
  nobody about that rig for a minute or more.
- `Enter` is the dial press also when "Do not pair" has the focus: it says yes. Space on that button does nothing.
- With two answering keys down at once, the one that comes up first answers.
- With `?keys=off` the browser's keys do not answer, so nothing can say yes, and the prompt says so.
- When no `agent.link` has come 4 seconds after an answer (`PROMPT_WAIT_MS`): after a yes the prompt asks again and says
  that the pairing has to be accepted on the device, with the core listening on loopback (a core that other machines can
  reach ignores a yes). After a no the prompt goes away, and the same offer does not bring it back.

**Why "Block done" is on top.** The core clears it on the first input of any kind. Under the prompt, the press that
answers would also clear a notice nobody saw. On top, one press clears the notice and the next one answers.

![The pairing prompt](../../docs/img/pair-prompt.png)
![The prompt when a yes replaces a pairing](../../docs/img/pair-prompt-replaces.png)
![The Deck while the PC is offline](../../docs/img/pc-offline.png)
![The text for an attention reason](../../docs/img/pc-not-paired.png)

On the Car Thing a yes by the dial and a no by the settings and by the back button were tried once each, on 2026-12-22; the rest of this table was not. When the dial is held, Xorg or Chromium there may report it as key repeats, and
that these are marked as repeats is a (guess). A key that goes down again without having come up answers nothing, so
an unmarked repeat is not a new press. If repeats arrived as an up and a down each time, a dial held while a prompt
appears could still count as a new press, so holding the dial through an appearing prompt must be tried on the device.
A key press counts from when it went down (the event's own time), not from when the page got to it. The dial press, the settings button and the back button were seen to reach the page as
`Enter`, `m` and `Escape` on the device, and to answer a real prompt there: see `docs/input-map.md`.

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
- Known limit: the core logs and ignores `media.command` and `action.run` until their tickets are built, also when the PC
  is online, but the UI still shows "Volume +3". The message means the command was sent, not that the volume changed.
- What to grey out. `PROTOCOL.md` says that only `online` means what an agent provides can be used, and that a deck tile
  does not say which rig it needs. The media controls do not say it either. So for now:
  - The Deck and Now playing are greyed out unless at least one linked rig is `online`. With one linked rig that is the
    state of that rig. With several, a tile for a rig that is offline is not greyed out while another rig is online.
    With none, both are greyed out.
  - The Stats screen goes by the `agent.link` of the rig it shows. A rig without one (for example a laptop whose messages
    the desktop's agent relays) goes by the rule above.
  - Now playing is greyed out for every `source`, also `phone` and `spotify`. If the core provides those itself one day,
    they do not need a PC and this has to change.
- `stats.snapshot` and `engine.status` carry the name the agent gives itself, and `agent.link` the name in the core's
  config. They match only when both configs use the same name. The core only logs a difference today. With different
  names the Stats screen treats the rig as one without an `agent.link`.
- How to accept a pairing once the core reads the buttons itself and sends `input.event` (issue #53): the message has to
  say that the press began on the prompt, or the core has to decide it.
- Screen off is only a black cover here. Turning the backlight off is the core's job.

## Memory
JS heap in headless Chromium on a desktop (2026-12-22, `?state=normal`, after a garbage collection, one run each): 0.46 and 0.52 MB
before the agent link, 0.47 and 0.53 MB with it, each at 3 s and at 63 s after loading. 0.57 MB after 200 prompts more. Not
measured on the Car Thing.

## How to test
```
node --check device/ui/app.js
node --test tools/ui-test/input.test.js
node tools/fake-core/server.js
```
The second line tests the input handling (covers, holds, dial, two keys, lost focus), the pairing prompt and the greying out in a real browser against the
fake core. It uses only Node 22 and a Chrome, Chromium or Edge already on the machine, which it starts headless with an
empty profile. Set `CHROMIUM` to the program's path to choose one. With no browser it reports "skipped" and passes. CI
does not run it. By hand:

Open `http://localhost:8765/?state=normal` at 800x480 and go through every screen by tab, by key and by
`/_fake/send?fixture=input-event-b1-press` (and the other `input-event-*` fixtures), in each fake-core state. For
the covers, send `input-event-settings-hold` and `pomodoro-state-block-done`, then clear them by key and by touch. The
browser console must stay free of errors. A PR that changes a screen attaches its 800x480 screenshot; the current
ones are `docs/img/screen-*.png`, `pair-*.png` and `pc-*.png`. The fake core has a state for the prompt and for each text.

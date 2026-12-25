# Input map

Recorded on the project's Car Thing on 2026-12-22, running the Debian kiosk image (kernel 4.9.113), by reading
`/dev/input/event*` as root while every control was used. `evtest` is not on that image; a short Python reader did the same job.
Our own image may number the `event` nodes differently, so find a device by its name, not its number.

| Control | /dev/input device | Event type | Code | Notes |
| --- | --- | --- | --- | --- |
| Dial turn | `event1`, name `rotary@0` | `EV_REL` (2) | `REL_HWHEEL` (6) | value `1` to the right (clockwise), `-1` to the left. Asked for one click, the recording has eight `1` events over 2.2 s, so either more than one click was turned or one click sends several. Events per click: not known. |
| Dial press | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_ENTER` (28) | value `1` down, `0` up |
| Button 1 | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_1` (2) | top edge, far left |
| Button 2 | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_2` (3) | |
| Button 3 | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_3` (4) | |
| Button 4 | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_4` (5) | |
| Settings button | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_M` (50) | top edge, far right |
| Back button | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_ESC` (1) | the button on the front, by the dial: worked out by elimination (the only `gpio-keys` code left). On 2026-12-22 the owner was asked to press it and the page showed `key Escape`, see below. |
| Touch | `event3`, name `tlsc6x_dbg` | `EV_KEY` (1) and `EV_ABS` (3) | `BTN_TOUCH` (330); `ABS_MT_SLOT`, `ABS_MT_POSITION_X`, `ABS_MT_POSITION_Y`, `ABS_MT_TRACKING_ID`, `ABS_MT_TOUCH_MAJOR`, `ABS_MT_WIDTH_MAJOR`, `ABS_MT_PRESSURE` | `BTN_TOUCH` was recorded on every tap. The `ABS_MT` codes are from the device's capability list; their values were not recorded. |

The `gpio-keys` device sends no repeat events while a key is held (it has no `EV_REP`), so a hold is the time between
value `1` and value `0`. A 1.4-second hold of button 2 was recorded that way.

There is also `event2`, name `aml_vkeypad`, with one key (`KEY_POWER`, 116). Nothing we pressed made it send an event.

## What Chromium receives

The UI from the screens PR was loaded in the kiosk's Chromium 120 (under Xorg) while the owner used the controls.
Two sources: the core's log, and what the owner saw on the screen and reported afterwards.

- Buttons 1 to 4 arrive as keys: the owner saw each one switch to its tab, 1 to 4. The UI does that on the keys `1` to `4`.
- A hold works: the owner reported that holding button 2 started the timer. The log has Pomodoro Start too, but the
  on-screen Start button sends the same command.
- The dial turn arrives as wheel events with the sign the UI expects: the owner reported "vol up" turning right and
  "vol down" turning left. That is the UI's own message; the core ignores `media.command` for now, so no volume changed.
  Chromium uses the horizontal axis: one click is a `wheel` event with `deltaX` 120 (right) or -120 (left), `deltaY` 0 and `deltaMode` 0, seen with the new `ui/` on the device on 2026-12-25.
- Touch works: the log has Pomodoro Skip and Reset, which the UI sends only when its on-screen buttons are tapped.
- A fifth button works: the owner reported that "the 5th button seems to go to the last tab". That fits the UI's "back"
  action (the tab shown before), which it does on `m` and `Escape`, so one of those keys arrived.
- The dial press, the settings button and the back button reach the page as `Enter`, `m` and `Escape`. This was seen
  on 2026-12-22 with a pairing prompt on the device's screen (the page of #61, the core of #60, and the agent on the
  PC over USB). Each time the page's footer was read over the browser's debug port afterwards:
  - The owner pressed the dial: the footer showed `key Enter`, and the core logged that the pairing was accepted.
  - The owner was asked to press the settings button: the footer showed `key m`, and the core logged a decline.
  - The owner was asked to press the back button by the dial: the footer showed `key Escape`, and the core logged a
    decline.
- Not tried: holding the dial while a prompt appears, and whether a held key repeats (`device/ui/SPEC.md`).

So the UI runs on the device with its desktop key handling, before `device-core` reads `/dev/input` itself.

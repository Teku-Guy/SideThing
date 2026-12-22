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
| Back button | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_ESC` (1) | the button on the front, by the dial: worked out by elimination (the only `gpio-keys` code left), not pressed on its own (guess). This table did not list it before. |
| Touch | `event3`, name `tlsc6x_dbg` | `EV_KEY` (1) and `EV_ABS` (3) | `BTN_TOUCH` (330); `ABS_MT_SLOT`, `ABS_MT_POSITION_X`, `ABS_MT_POSITION_Y`, `ABS_MT_TRACKING_ID`, `ABS_MT_TOUCH_MAJOR`, `ABS_MT_WIDTH_MAJOR`, `ABS_MT_PRESSURE` | `BTN_TOUCH` was recorded on every tap. The `ABS_MT` codes are from the device's capability list; their values were not recorded. |

The `gpio-keys` device sends no repeat events while a key is held (it has no `EV_REP`), so a hold is the time between
value `1` and value `0`. A 1.4-second hold of button 2 was recorded that way.

There is also `event2`, name `aml_vkeypad`, with one key (`KEY_POWER`, 116). Nothing we pressed made it send an event.

## What Chromium receives

The UI from the screens PR was loaded in the kiosk's Chromium 120 (under Xorg) while the owner used the controls.
Only the core's log was kept, so this is what it shows:

- Touch works: the log has Pomodoro Skip and Reset, which the UI sends only when its on-screen buttons are tapped.
- The dial reaches the page: the log has `media.command`, which the UI sends only for a dial turn (a wheel event) or a
  dial press (`Enter`). The log does not say which, so each one alone is a (guess).
- Buttons 1 to 4 arriving as the keys `1` to `4`, `m` for settings and `Escape` for back: (guess), from the kernel codes.
  The log has Pomodoro Start and Pause, but the on-screen buttons send those too. The owner reported that every control
  did something on screen; which screen action each one caused was not written down.
- Wheel axis and sign for a turn to the right: not recorded (guess: horizontal, positive to the right).

The UI loads and takes touch on the device. Whether its desktop key handling covers every control still needs a check:
the UI's footer shows the last input it saw (`key 1`, `dial right`, `touch x,y`), so pressing each control once and
noting the footer and the screen would settle it.

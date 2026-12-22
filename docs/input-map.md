# Input map

Recorded on the project's Car Thing on 2026-12-22, running the Debian kiosk image (kernel 4.9.113), by reading
`/dev/input/event*` as root while every control was used. `evtest` is not on that image; a short Python reader did the same job.
Our own image may number the `event` nodes differently, so find a device by its name, not its number.

| Control | /dev/input device | Event type | Code | Notes |
| --- | --- | --- | --- | --- |
| Dial turn | `event1`, name `rotary@0` | `EV_REL` (2) | `REL_HWHEEL` (6) | value `1` to the right (clockwise), `-1` to the left. A turn sends a run of events; how many one click sends was not pinned down (guess: one). |
| Dial press | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_ENTER` (28) | value `1` down, `0` up |
| Button 1 | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_1` (2) | top edge, far left |
| Button 2 | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_2` (3) | |
| Button 3 | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_3` (4) | |
| Button 4 | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_4` (5) | |
| Settings button | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_M` (50) | top edge, far right |
| Back button | `event0`, name `gpio-keys` | `EV_KEY` (1) | `KEY_ESC` (1) | on the front, by the dial. This table did not list it before. |
| Touch | `event3`, name `tlsc6x_dbg` | `EV_KEY` (1) and `EV_ABS` (3) | `BTN_TOUCH` (330); `ABS_MT_SLOT`, `ABS_MT_POSITION_X`, `ABS_MT_POSITION_Y`, `ABS_MT_TRACKING_ID`, `ABS_MT_TOUCH_MAJOR`, `ABS_MT_WIDTH_MAJOR`, `ABS_MT_PRESSURE` | `BTN_TOUCH` was recorded on every tap. The `ABS_MT` codes are from the device's capability list; their values were not recorded. |

The `gpio-keys` device sends no repeat events while a key is held (it has no `EV_REP`), so a hold is the time between
value `1` and value `0`. A two-second hold of button 2 was recorded that way.

There is also `event2`, name `aml_vkeypad`, with one key (`KEY_POWER`, 116). Nothing we pressed made it send an event.

## What Chromium receives

On the Debian kiosk image (Chromium 120 under Xorg), with no extra setup:

- The buttons arrive as key events. Pressing buttons 1 to 4 switched screens in our UI, which listens for the keys `1` to `4`,
  and holding button 2 started and paused the Pomodoro.
- The dial press arrives as the `Enter` key.
- The dial turn arrives as wheel events. Turning it made our UI send its volume command. Which wheel axis and which sign
  Chromium reports for a turn to the right was not recorded (guess: the horizontal axis, positive to the right).
- Touch arrives as pointer events: taps on the on-screen tabs and buttons worked.

So the UI can run on the device with its desktop key handling, before `device-core` reads `/dev/input` itself.

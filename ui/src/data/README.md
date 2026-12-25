# Shared facts: what to call from a look

Every fact a screen shows comes from here, so the eight looks say the same thing. A look only lays it out. All of the helpers are pure functions with tests, and all of them take odd input (missing, `NaN`, negative, endless, an empty list), so a look needs no guards of its own. `types.ts` has the shapes and `sample.ts` the made-up data. The looks use these helpers already.

Data reaches the screens through `normalise()` in `../state/normalise.ts`, which makes it complete and valid first. The helpers still take odd input, for a test or a preview that hands a screen its data directly.

Rules:

- Do not write a local copy of a helper in a look, and do not wrap one in a second one.
- A figure that is not known is "–" (`UNKNOWN` in `words.ts`), never "0". Every reading of the machine (`Reading` in `types.ts`) is `undefined` when it is not known, also after `normalise()`, so never draw one without a helper. A volume that is not known arrives as 0 with `volumeKnown: false`, and the length of a phase as 0: `volumeText()` and `phaseLengthText()` write "–" for them. Only the track's times and the time left arrive as a plain 0, and nothing tells that 0 from a real one.
- `more`, `before` and `after` count what is hidden. Say it on the screen with `moreOf()`, such as "+2 more GPUs", when it is not 0.
- Busy is not hot. Colour a temperature with `tooWarm()` and a bar with `busy()`, never one with the other.
- Adding a line that is always there changes the picture, so the compare score of that screen will move.

## `stats.ts`

| Helper | Gives, for example | Use it for |
| --- | --- | --- |
| `HOT_LOAD`, `HOT_C` | `85`, `80` | the limits behind `isHot`, `busy` and `tooWarm`. The buddy uses the same `HOT_C` |
| `GPUS_SHOWN`, `ENGINES_SHOWN` | `2`, `2` | the defaults of `gpusToShow` and `enginesToShow` |
| `isHot(gpu)` | `true` at 85% or 80° | used by `gpusToShow` to put these first. Not for a colour: use `tooWarm` or `busy` |
| `percent(load)` | `"23%"`, `"–"` | a load in words |
| `whole(load)` | `"23"`, `"–"` | a load whose "%" is set smaller. Leave the "%" out when it gives `UNKNOWN` |
| `loadShare(load)` | `0.23`, 0 when not known | every bar, ring and arc |
| `reading(load)` | `23` or `undefined` | sums only, rarely needed: use `loadShare` for drawing and `percent` for writing |
| `amount(value, max?)` | `"21.2"`, `"–"` | gigabytes and rates |
| `ramPercent(stats)` | `66.25` or `undefined` | how full the memory is. For a bar: `loadShare(ramPercent(stats))` |
| `cpuDetail(stats)` | `"16 threads"` | the line under the CPU's figure |
| `ramDetail(stats)` | `"of 32 GB"` | the line under the memory's figure |
| `temperature(gpu)` | `"71°"`, `""` | a temperature on its own |
| `gpuDetail(gpu, { withWatts })` | `"71° · 21.4 of 24 GB"`, and with `withWatts: true` `"… · 312 W"` | the line under a GPU's figure. Watts are off unless asked for: ask where the line has room |
| `gpusToShow(stats, max = 2)` | `{ shown, more }` | the GPUs to draw. When they do not all fit, the hot and busy ones come first |
| `enginesToShow(stats, max = 2)` | `{ shown, more }` | the engines to draw. When they do not all fit, the ones writing come first |
| `busiest(stats, maxGpus = 2)` | `2`: 0 CPU, 1 memory, 2 and up the GPUs as `gpusToShow` gives them | where the buddy stands. Give it the same `max` as `gpusToShow` |
| `shortGpuName(name)` | `"RTX 4090"` | a GPU's name. Keep the whole name in the bar's `label` for a screen reader |
| `tooWarm(tempC)` | `true` from 80° | colours a temperature, and nothing else |
| `busy(load)` | `true` from 85% | a bar that may take the warning colour. Busy is not hot |
| `isWriting(engine)` | `true` | whether an engine is writing. `engineLine` and `enginesToShow` ask it already |
| `engineLine(engine)` | `"42.6 tok/s"`, `"Ready"`, `"Not running"` | what an engine is doing |

`engineLine` already says "Not running", so the model's line under it is just `engine.running ? engine.model ?? "" : ""`.

## `pomodoro.ts`

| Helper | Gives, for example | Use it for |
| --- | --- | --- |
| `lengthStops(pomodoro, focus)` | two of `{ which, index, name, label, value: "25 min", minutes, step, focused, open, canLess, canMore }` | the two lengths before a session. Start is the third stop, index 2 |
| `presetStops(pomodoro, focus)` | three of `{ id, name: "Classic", label: "25 / 5", spoken: "Classic, 25 minutes work, 5 minutes break", active, focused }` | the presets before a session, in the order of the dial, before the lengths. `spoken` is the button's `aria-label`, `active` its `aria-pressed`: the timer has just these two lengths, however they were set. `focused` is `data-focus`. A tap calls `actions.usePreset(id)` |
| `PRESETS` | `{ id: "classic", name: "Classic", workMin: 25, breakMin: 5 }`, then `long` 50 and 10, `short` 15 and 3 | the three fixed presets. `presetStops` uses them already, and so do `../focus.ts` and the stand-in. A new one must have lengths that can be set, or it would never be marked |
| `inSession(pomodoro)` | `true` while running or paused | which of the two screens to draw |
| `phaseName(phase)` | `"Work"`, `"Break"` | the phase's name |
| `roundLine(pomodoro)` | `"Round 3"` | the round |
| `timerCaption(pomodoro)` | `"Work · Round 3"`, before a session `"25 min work · 5 min break"` | both on one line, for a small card |
| `bigTime(leftSec)` | `{ text: "37:42", unit: "", spoken: "37 minutes 42 seconds left" }` | the big time, and the timer's `aria-label` |
| `statusLine(pomodoro)` | `"Ends 3:10 PM"`, `"Running"` (also when nobody knows the time of day), `"Paused"`, `"Ready"` | what the timer is doing, `"Session done"` at the summary. Never `""`: always draw it, at a fixed height, so nothing jumps |
| `nextLine(pomodoro)` | `"Next: Break · 5 min"` | what comes after this phase. `""` outside a session |
| `spentShare(pomodoro)` | `0.246` | the bar, the dial, the buddy's walk |
| `primaryLabel(pomodoro)` | `"Pause"`, `"Resume"`, `"Start"` | the main button |
| `phaseLengthText(pomodoro, which?)`, `phaseMinutes(pomodoro, which?)` | `"50 min"`, `50` | how long a phase is; left out, the one that counts down. "–" and 0 when it is not known |
| `LIMITS`, `stepOf(which)`, `DEFAULT_MINUTES`, `clampLength(which, minutes)` | `{ min: 5, max: 180, step: 5 }`, `5`, `25` | what a length can be set to. `lengthStops` uses them already |
| `turnedWords(pomodoro)` | `{ caption: "Round 3 done", headline: "Break time", length: "5 min", line: "Break time · 5 min" }`, or `null` | used by the notice of a changeover and the always-on display, not by the looks |
| `stopQuestion(pomodoro)`, `summaryLine(pomodoro)` | `{ title, line, stop, keep }`, `"3 rounds · 1 h 15 min focused"` | used by the Stop question and the summary, not by the looks |
| `timerNotice(pomodoro)` | `"stop"`, `"summary"`, `"turn"` or `null` | which of those is up. Used by the app |
| `elapsedShare(total, left)` | `0.246` | used by `spentShare` |
| `otherPhase(phase)` | `"break"` for `"work"` | the phase that comes next. `nextLine` uses it already |
| `LONGEST_BLOCK_MIN` | `1440` | the longest phase `normalise()` lets through: a day, as in the core's config. Longer than the dial can set |

The quiet hint for the dial ("Back to undo", "Turn to choose · press to start", "Press to use", "Press to change", "Turn to set · press to keep") is `timerHint(focus, pomodoro)` in `../components/lines.ts`.

`bigTime` turns to hours and minutes at 100 minutes: `{ text: "3:00", unit: "h" }`. Draw `unit` small beside the time when it is not empty, or three hours reads as three minutes. `text.split(":")` still gives two pieces.

## `deck.ts`

| Helper | Gives, for example | Use it for |
| --- | --- | --- |
| `DECK_TILES` | `8` | the most tiles a look draws and a page holds. The dial goes round as many: `../focus.ts` takes the number from here |
| `tilesToShow(deck)` | `{ shown, more }` | the open page's tiles. Never reorder `shown`: the dial counts by it. `more` is 0 for data that came through `normalise()`, which splits a long page |
| `pageNames(deck)`, `pageCount(deck)` | `["Everyday", "Models"]`, `2` | the page buttons. A page with no name is "Page 2" |
| `pageIndex(deck)` | `0`, or `-1` for none | the page that is open |
| `tileState(tile)` | `"idle"`, `"running"`, `"done"`, `"failed"` | the check, the ring and the colours. Draw the check only for `"done"` |
| `tileNote(tile)` | `"Hold to run"`, `"Working…"`, `"Done"`, `"No answer"`, `"Didn't work"`, `""` | the line under a tile's name. It must not move the name when it comes or goes: always keep its place, or let it take none, as `DeckTile` does |
| `tileNoteShort(tile)` | as `tileNote`, but always `"Didn't work"` for a failure | a tile too narrow for the PC's message. For a tile with one line, `oneLineNote()` in `../components/lines.ts` chooses between the two |
| `splitPages(pages)` | `"Everyday"`, `"Everyday 2"` | cuts pages to `DECK_TILES` each. `normalise()` does it, a look does not need it |
| `NOTE_MAX` | `24` | the longest message, in characters, that `tileNote` writes. A look does not need it |

A tile's `status` is `running` from the press, then `ok` or `failed`, and is taken away again after a while. Its `message` is what the PC said about the run. When a tile failed, `tileNote` gives that message if it is no longer than `NOTE_MAX`, and "Didn't work" if it is longer or there is none.

## `media.ts`

| Helper | Gives, for example | Use it for |
| --- | --- | --- |
| `sourceLine(media, "app" \| "device")` | `"Spotify · Desktop"`, `"Desktop · Spotify"` | where the music plays. The second value says which comes first |
| `volumeText(media)` | `"60%"`, `"–"` | the volume in words. Never write `media.volume` yourself: it is 0 when it is not known. Ask `hasVolume()` in `../components/lines.ts` before drawing a bar of it |
| `longClock(sec)` | `"4:12"`, `"1:23:45"` | the two times at the track bar |
| `hasTrack(media)` | `false` for an empty title | whether there is a track to show |
| `isLive(media)` | `true` with no length | a stream: leave the length, the bar and the seek buttons out. Ask `hasTrack` first |
| `titleSize(title, { oneLine, twoLine, max })` | `{ size: 48, lines: 1 }` | the title on Now playing. With 2 lines use `line-clamp-2 break-words` |
| `playedShare(media)` | `0.43` | the track bar |
| `trackClock(sec)` | `"4:12"` | used by `longClock`, `timeLeft` and `bigTime`. In a look use `longClock` |

`titleSize` takes px or class names, whichever the look uses. Whole class names, so the build can see them:

```tsx
const title = titleSize(media.title, { oneLine: "text-[48px] truncate", twoLine: "text-[34px] line-clamp-2", max: 16 });
```

## `words.ts`

Constants for words used in more than one place: `UNKNOWN`, `DONE`, `WORKING`, `DIDNT_WORK`, `HOLD_TO_RUN`, `NOT_RUNNING`, `READY`, `HELLO` (the greeting when nobody knows the time of day), `PC_AWAY` ("is asleep or off", after the PC's name, only when that is known: use `linkLine()`), `CONNECTING`, `WORK`, `BREAK`, `PAUSED`, `RUNNING`, `SESSION_DONE`, `CLASSIC`, `LONG_FOCUS`, `SHORT` (the names of the timer's three presets, which `presetStops()` gives), `REPEATS` ("Repeats until you stop", under the two lengths), `TURN_TO_CHOOSE`, `PRESS_TO_USE`, `PRESS_TO_CHANGE`, `TURN_TO_SET`, `BACK_TO_UNDO`, `VOLUME_UNKNOWN`, `YOUR_PC`, `LIVE` (what plays has no end), `NOTHING_PLAYING`. The helpers already use most of them, so a look rarely needs one. `LIVE` and `REPEATS` are two it does: no helper writes them. Do not type these words into a look.

| Helper | Gives, for example | Use it for |
| --- | --- | --- |
| `pcName(name)` | `"Desktop"`, `"Your PC"` | the PC's name in a sentence |
| `moreOf(count, one, many?)` | `"+2 more GPUs"` | everything that is hidden |
| `NO_TILES`, `NO_ENGINES`, `ENGINES_NOT_YET` | `"No tiles yet"`, `"No AI engine found"`, `"Waiting for the PC"` | empty places |
| `enginesLine(stats)` | one of the two above, `""` when there are engines | in place of the engines when there are none |
| `degrees(tempC)` | `"84°"`, `""` | a temperature that is not on a GPU of its own (`temperature(gpu)` uses it) |
| `blockLengthText(minutes)` | `"50 min"`, `"3 h 10 min"`, `"–"` | any length of time |
| `linkOf(data)` | `"ok"`, `"off"`, `"unreachable"` | how the link to the PC stands, also when the data says only `pcOn` |
| `linkLine(link, pc, reason?)` | `"Desktop is asleep or off"`, `"Desktop is offline"`, `"Not paired with this PC"`, `""` | why the PC cannot be used. `""` while connecting. In a look use `awayLine()` in `../components/lines.ts`, which says "Connecting…" then |
| `linkHelp(link, reason?)` | `"Run side-agent-setup pair on the PC"`, `""` | the quieter line under it |
| `lastSeen(data.staleSec)` | `"Last seen 3 min ago"`, `""` | beside readings that have gone |

## `clock.ts`

The time of day is not always known: the device's own clock cannot be believed, so the time comes with the data (`data.clock`, a `ClockReading`), and `useNow()` in `../app/useNow.ts` counts on from it. `now` below is what that hook gives, a `WallClock` or `undefined` for not known. Every helper takes `undefined` and gives something that is not a wrong time. Nothing here reads the system clock, and a look never asks for the time: `App` hands `now` to the moments that draw a clock, and puts the greeting and the end time into the data with `atTimeOfDay()`. See "The time of day" in `../../SPEC.md`.

| Helper | Gives, for example | Use it for |
| --- | --- | --- |
| `wallClock(reading, laterMs?)` | `{ year: 2026, month: 11, day: 23, weekday: 3, hours: 14, minutes: 32 }`, or `undefined` | what the clock on the wall shows `laterMs` after a reading, in the zone the reading names. The zone of this machine plays no part |
| `clockTime(now)` | `"2:32 PM"`, `""` when not known | every time of day. Draw no clock for `""` |
| `dateLine(now)` | `"Wednesday, December 23"`, `""` | the date on the PC-off screen |
| `greetingAt(now)` | `"Good afternoon"`, `"Hello"` when not known | the Deck's greeting. `atTimeOfDay` puts it in `deck.greeting` |
| `isNightAt(now)` | `true` from 7 PM to 6 AM, `false` when not known | the window of the Buddy home |
| `endTime(reading, leftSec)` | `"3:10 PM"`, `""` | when a phase ends, for whoever fills `pomodoro.endsAt` |
| `atTimeOfDay(data, now)` | the data, with the greeting for this hour, and with no `endsAt` when the time is not known | used by the app, once, before any screen gets the data |
| `readingOf(value)`, `movedOn(reading, laterMs)`, `msToNextMinute(reading, laterMs)` | a `ClockReading` or `undefined`; the reading that much later; milliseconds | used by `normalise()`, the stand-in and `useNow()` |

`odd.ts` is what the helpers above use to judge odd input. A look does not need it.

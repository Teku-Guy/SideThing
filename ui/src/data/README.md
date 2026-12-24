# Shared facts: what to call from a look

Every fact a screen shows comes from here, so the eight looks say the same thing. A look only lays it out. All of these are pure functions with tests, and all of them take odd input (missing, `NaN`, negative, endless, an empty list), so a look needs no guards of its own. `types.ts` has the shapes and `sample.ts` the made-up data.

Rules when adopting them:

- Delete the local copy named under "replaces". Do not wrap a helper in a second one.
- A figure that is not known is "–" (`UNKNOWN` in `words.ts`), never "0".
- `more`, `before` and `after` count what is hidden. Say it on the screen, such as "+2 more", when it is not 0.
- Adding the temperature, or a status line that is always there, changes the picture, so the compare score of that screen will move.

## `stats.ts`

| Helper | Gives, for example | Replaces in the looks |
| --- | --- | --- |
| `HOT_LOAD`, `HOT_C` | `85`, `80` | `const HOT = 85` in seven `Stats.tsx` |
| `isHot(gpu)` | `true` at 85% or 80° | `reading(gpu.load) >= HOT`; Liquid's `arc * 100 >= HOT`; `fill="warn"` always on in Bento's small GPU cards; Aurora has no hot state |
| `percent(load)` | `"23%"`, `"–"` | the local `percent()`; Liquid's and Bento's `` `${Math.round(load)}%` ``; Bento Deck's `loadPercent()` |
| `whole(load)` | `"23"`, `"–"` | Mono's `whole()`. Leave the small "%" out when it gives `UNKNOWN` |
| `loadShare(load)` | `0.23`, 0 when not known | `reading(x) / 100`, Aurora's `arcShare()`, Liquid's `share()`, Car Mode's `share(x, 100)`: every bar, ring and arc |
| `reading(load)` | `23` or `undefined` | rarely needed. **Not** the local `reading()`, which gave 0 for unknown: use `loadShare` for drawing and `percent` for writing |
| `amount(value, max?)` | `"21.2"`, `"–"` | the local `amount()` |
| `ramPercent(stats)` | `66.25` or `undefined` | `ramShare` and the `ramUsedGb / ramTotalGb` sums. For a bar: `loadShare(ramPercent(stats))` |
| `cpuDetail(stats)` | `"16 threads"` | `const threads = …` and its `"thread" : "threads"` |
| `ramDetail(stats)` | `"of 32 GB"` | `` `of ${amount(stats.ramTotalGb)} GB` `` |
| `temperature(gpu)` | `"71°"`, `""` | the `tempC` code in Canvas and Car Mode |
| `gpuDetail(gpu, { withWatts })` | `"71° · 21.4 of 24 GB"`, and with `withWatts: true` `"… · 312 W"` | the GPU's `detail:` line. Watts are off unless asked for: ask where the line has room |
| `gpusToShow(stats, max = 2)` | `{ shown, more }` | `(Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2)`, and `stats.gpus[0]` in Bento's small cards: `gpusToShow(stats, 1).shown[0]` |
| `enginesToShow(stats, max = 2)` | `{ shown, more }` | the same line for `stats.engines` |
| `busiest(stats, maxGpus = 2)` | `2`: 0 CPU, 1 memory, 2 and up the GPUs as `gpusToShow` gives them | `const loads = […]` and `loads.indexOf(Math.max(…))`. Give it the same `max` as `gpusToShow` |
| `shortGpuName(name)` | `"RTX 4090"` | `label: gpu.name`. Keep the whole name in the bar's `label` for a screen reader |
| `engineLine(engine)` | `"42.6 tok/s"`, `"Ready"`, `"Not running"` | `const rate = …; const value = …`, and "off", "Off", "not running", "No model loaded", "Running" |

`engineLine` already says "Not running", so the model's line under it is just `engine.running ? engine.model ?? "" : ""`.

## `pomodoro.ts`

| Helper | Gives, for example | Replaces in the looks |
| --- | --- | --- |
| `hasTimer(pomodoro)`, `noTimerWords` | `false`; `{ title: "No timer set", line: "Your blocks will show here" }` | "No session", "No block", "No block running". Without a timer draw these words in place of the time, the list and the bar |
| `currentIndex(pomodoro)` | `0`, or `-1` with no blocks | `const asked = …; const current = …` in every `Pomodoro.tsx`, and `blocks[pomodoro.current]` in Bento |
| `spentShare(pomodoro)` | `0.246` | `elapsedShare((running?.minutes ?? 0) * 60, pomodoro.leftSec)`: the bar, the dial, the buddy's walk |
| `blockName(block)` | `"Work"`, `"Break"` | the local `blockName()` |
| `blockMinutes(block)` | `50` | Car Mode's `minutes()`, Mono's `shareOfLength()`, Canvas's `blockShare()` |
| `blockLength(block)` | `"50 min"` | `blockLength()` in Vinyl, Bento and Aurora, Liquid's `blockMinutes()` |
| `blockCaption(pomodoro)` | `"Work · 1 of 3"` | `kicker`, `header`, `title`, `blockLine`, `sessionLine` |
| `statusLine(pomodoro)` | `"Ends 3:10 PM"`, `"Running"`, `"Paused"`, `"Ready"` | `endsLine`, `ends`, and "ends …" inside Mono's and Canvas's caption. Never `""`: always draw it, at a fixed height, so nothing jumps |
| `primaryLabel(pomodoro)` | `"Pause"`, `"Resume"`, `"Start"` | `pomodoro.running ? "Pause" : "Resume"`, also in `aria-label` (`` `${primaryLabel(pomodoro)} the block` ``) |
| `blockWindow(pomodoro, rows)` | `{ blocks, first, before, after }` | `blocks.slice(0, MAX…)`, Mono's `start` and `shown`, Car Mode's `shownBlocks()` |
| `blockFill(pomodoro, index)` | `1`, `0.246`, `0` | Mono's `shareOf()`, Car Mode's `share`, Canvas's `index === current ? spent : 0` |
| `bigTime(leftSec)` | `{ text: "37:42", unit: "", spoken: "37 minutes 42 seconds left" }` | `timeLeft(pomodoro.leftSec)` where it is drawn big, and the timer's `aria-label` |
| `sessionOver(pomodoro)` | `true` after the last block | nothing yet |
| `blockDone(pomodoro)` | `{ caption, headline, length, start, dismiss, over }` | used by `BlockDoneOverlay`, not by the looks |
| `sessionLength(blocks)` | `"1 h 50 min"` | already shared |
| `elapsedShare(total, left)`, `timeLeft(sec)` | `0.246`, `"37:42"` | already shared. Prefer `spentShare` and `bigTime` |

In a windowed list, the place of a row among all the blocks is `first + row`:

```tsx
const { blocks, first, before, after } = blockWindow(pomodoro, 4);
blocks.map((block, row) => {
  const index = first + row; // number it index + 1, fill it with blockFill(pomodoro, index)
  const isCurrent = index === currentIndex(pomodoro);
});
```

`bigTime` turns to hours and minutes at 100 minutes: `{ text: "3:00", unit: "h" }`. Draw `unit` small beside the time when it is not empty, or three hours reads as three minutes. `text.split(":")` still gives two pieces.

## `deck.ts`

| Helper | Gives, for example | Replaces in the looks |
| --- | --- | --- |
| `DECK_TILES` | `8` | `slice(0, 8)`, and `SQUARES` in Bento's `slice` |
| `tilesToShow(deck)` | `{ shown, more }` | `const tiles = …; const shown = tiles.slice(0, 8)`. Never reorder `shown`: the dial counts by it |
| `pageNames(deck)`, `pageCount(deck)` | `["Everyday", "Models"]`, `2` | `Array.isArray(deck.pages) ? deck.pages : []` |
| `pageIndex(deck)` | `0`, or `-1` for none | `const page = Number.isInteger(deck.page) && …` |
| `tileState(tile)` | `"idle"`, `"running"`, `"done"`, `"failed"` | `done`, `result`, `ran`: use it for the check, the ring and the colours. Draw the check only for `"done"` |
| `tileNote(tile)` | `"Hold to run"`, `"Working…"`, `"Done"`, `"Didn't work"`, `""` | Vinyl's `noteOf()`, Mono's `Hold`, Car Mode's `HOLD`, Liquid's `On` and `Hold`, and `tile.result` written out |

## `media.ts`

| Helper | Gives, for example | Replaces in the looks |
| --- | --- | --- |
| `sourceLine(media, "app" \| "device")` | `"Spotify · Desktop"`, `"Desktop · Spotify"` | `` `${media.app} · ${media.device}` ``. The second value says which comes first; only Green Room puts the device first |
| `longClock(sec)` | `"4:12"`, `"1:23:45"` | `trackClock()` for the two times at the track bar |
| `hasTrack(media)` | `false` for an empty title | Bento's small music cards, which draw an empty title |
| `isLive(media)` | `true` with no length | nothing yet. Leave the length and the bar's fill out. Ask `hasTrack` first |
| `titleSize(title, { oneLine, twoLine, max })` | `{ size: 48, lines: 1 }` | the one fixed size and `truncate` on every `<h1>`. With 2 lines use `line-clamp-2 break-words` |
| `trackClock(sec)`, `playedShare(media)` | `"4:12"`, `0.43` | already shared |

`titleSize` takes px or class names, whichever the look uses. Whole class names, so the build can see them:

```tsx
const title = titleSize(media.title, { oneLine: "text-[48px] truncate", twoLine: "text-[34px] line-clamp-2", max: 16 });
```

## `words.ts`

Constants for words used in more than one place: `UNKNOWN`, `DONE`, `WORKING`, `DIDNT_WORK`, `HOLD_TO_RUN`, `NOT_RUNNING`, `READY`, `PC_AWAY` ("is asleep or off", after the PC's name), `WORK`, `BREAK`, `PAUSED`, `RUNNING`, `SESSION_DONE`, `NOTHING_PLAYING`, `NO_TIMER`. The helpers already use them, so a look rarely needs one. Do not type these words into a look.

`odd.ts` is what the helpers above use to judge odd input. A look does not need it.

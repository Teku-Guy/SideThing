# ui: the Side Thing front end (in progress)

The new front end, built on the branch `feat/frontend-ui`. It will replace `device/ui` once it is finished; until then `device/ui` is the one that runs on the device and this folder does not touch it.

## Contents

| Section | What it answers |
| --- | --- |
| [What it is](#what-it-is) | What this app is, in three lines |
| [What it must not do](#what-it-must-not-do) | The hard rules: licence, network, data, sizes, movement |
| [Layout](#layout) | Which file holds what |
| [Data and controls](#data-and-controls) | How data and actions reach a screen, what "not known" looks like, the stand-in, the Pomodoro timer's model and its three presets |
| [The time of day](#the-time-of-day) | Where every clock, date, greeting and end time comes from, and what shows when nobody knows the time |
| [The link to the PC](#the-link-to-the-pc) | What shows when the PC is off, not reached, not paired or silent |
| [Switches in the address](#switches-in-the-address) | Every `?switch=` of the page |
| [The dial and the buttons](#the-dial-and-the-buttons) | What each control does on each screen, highlights, and the timer: its presets, its two lengths, Skip, Stop, undo |
| [Shared components](#shared-components) | The pieces any look may use, and their props |
| [Where the looks differ](#where-the-looks-differ) | Tabs, Deck pages, the Pomodoro screen of each look and its preset chips, busy and hot, and what only one look does |
| [Moments](#moments) | What shows over the screens: volume, hold, the changeover notice, the Stop question, the summary, peek, timer frame, always-on |
| [Mascots](#mascots) | The buddy: moods, places, bubble, reactions, faces, flipbook, memory. Also PC off, empty screens and shared movement |
| [The Settings page](#the-settings-page) | Its rows, and what a press, a tap and Back do |
| [The token contract](#the-token-contract) | Every `--st-` token: its class and its meaning |
| [Tickets](#tickets) | Where work is written down |
| [Commands](#commands) | How to run, check, compare and record |
| [Dependencies, and why](#dependencies-and-why) | The reason for each package |
| [Not verified yet](#not-verified-yet) | What has not been tried on the Car Thing |

## What it is

- One React app that draws the Car Thing's 800x480 screen, scaled to fit whatever window it is in. Keys 1 to 4 stand in for the four top buttons. The PC draws it first; the backend is connected later.
- Built from small components, so a screen, a look or a mascot can be changed without touching the rest.
- Every look is a folder: its colour tokens, its tab bar and its four screens. Components use Tailwind classes that read the tokens, so a shared component never knows which look is on.

## What it must not do

- No code copied from Nocturne UI. That project is GPL-3.0 and this app is MIT. Its way of organising components is the model, not its code.
- No network loads at run time: no web fonts, no CDN scripts, no remote images.
- No protocol frames in components. Screens take the shapes in `src/data/types.ts`. Only the two adapters in `src/state/` (`fromProtocol.ts`, `toProtocol.ts`) may use the protocol's own shapes. They are written and tested, and connected to nothing yet.
- No text under 14 px and no control under 48 px (main controls 60 px or more). The screen is about 4 inches corner to corner.
- Only `transform` and `opacity` are animated. The single properties `translate`, `rotate` and `scale` are transforms too and are allowed. `prefers-reduced-motion` turns motion off.

## Layout

```
ui/
  src/
    main.tsx, App.tsx     the page, and the app put together: the data, the inputs, what is drawn over what
    app/urlSwitches.ts    the address's switches for the app itself and for the link, with tests
    app/layers.ts         what is up over the screens, decided in one place, with tests
    app/useDial.ts        carries out what focus.ts decides, and runs its clocks
    app/useBuddy.ts       the buddy's mood, sleep, hops, lean and words
    app/useSettingsPage.ts  the settings, kept in the browser, and the open Settings page
    app/Body.tsx          what fills the space under the tabs: the look's screen, PC off, connecting or empty
    app/Part.tsx          an error boundary round each part that is not the screen itself
    app/PlayNote.tsx      says "Playing" or "Paused" on Stats after a press of the dial
    settings.ts           look, mode, effects, screen: from the address, then saved in the browser. Also the timer's two lengths
    styles/app.css        Tailwind and the token contract
    looks/ids.ts          the list of looks (no components, so anything may import it)
    looks/registry.ts     each look's parts, by id
    looks/<id>/           one look: tokens.css, Tabs.tsx and its four screens
    looks/buddyWalk.ts    the corner that the sweep of a round dial has reached, for the buddy. No look uses it now
    components/           pieces any look may use: Stage, Icon, ProgressBar, MiniPlayer, ...
    components/lines.ts   lines that need the data and the dial: why the PC is away, the timer's hint, the volume
    data/types.ts         what the screens show
    data/sample.ts        made-up data, the same values as the prototype
    data/                 formatting, sums, clock times and wording shared by every look, with tests. See data/README.md
    state/actions.ts      everything a screen can ask for (play, seek, skip a phase, run a tile, ...)
    state/timer.ts        the Pomodoro timer's rules, as pure functions with tests: rounds, skip, stop, summary
    state/standin.ts      the stand-in for the backend: made-up data that reacts to those actions, with tests
    state/playback.ts     the stand-in over time: tile answers, the story, and the address's data switches
    state/scenes.ts, drift.ts, stress.ts   named situations and the story, stats that move, the stress scene
    state/normalise.ts    the one door for data: makes complete, valid data out of anything
    state/valid.ts        checks what normalise() promises, for tests. The screens never call it
    state/protocol.ts     the wire protocol's frames, and the check of one that comes in
    state/fromProtocol.ts, toProtocol.ts   frames to the UI's data, and actions to messages. Wired to nothing yet
    state/useStandIn.ts   the hook that runs the stand-in and hands out the data and the actions
    input.ts, swipe.ts    the dial, buttons and swipes as the page hears them
    focus.ts              what the dial does on the screen in front, as a pure function with tests
    moments/              what shows over or in place of a screen: volume, hold, peek, the timer's notices, PC off, always-on, buddy. Fade.tsx lets them fade out
                          TurnNotice.tsx a phase has begun, SummaryNotice.tsx a session was stopped, both drawn by FullNotice.tsx. StopQuestion.tsx asks
    mascots/              the 39 mascots: engine, one file per version in kinds/, registry, gallery
    settings-page/        the Settings page: model.ts (behaviour), rows.ts (which rows), SettingsPage.tsx (the view), LookPreview.tsx (each look in small)
  reference/
    prototype.html        the approved mock-up, whole. Do not edit it.
    <look>/               that look cut into small files: a picture, the markup and the CSS per screen
  scripts/                screenshot, compare, contrast and rule checks
  baseline/               144 recorded pictures of the screens and moments, see its README
  tickets/                one small file per piece of work
```

Looks are not colour swaps. Each look lays the same data out its own way, so each has its own tab bar and four screens in `looks/<id>/`. What they share is the data, the helpers in `data/`, and the components. A piece first written for one look moves to `components/` when a second look needs it.

## Data and controls

- Every screen is handed all the data (`media`, `pomodoro`, `stats`, `deck`) and an `actions` object, and takes what it shows. It also gets `focus` (what the dial has selected, and what it can undo), `pcOn` (false while the PC cannot be used, for whatever reason, which matters on Pomodoro, the one screen that stays), `link`, `linkReason` and `staleSec` (see The link to the PC), and `open(screen)`, which goes to another screen (`ScreenProps` in `looks/registry.ts`). A look may put a little of another screen on each one: Bento's small cards and Green Room's mini player open the screen they are about. Its buttons call `actions.togglePlay()`, `actions.runTile(id)` and so on. A screen never changes data itself and keeps none of its own.
- A screen is drawn again only when something it reads has changed (`Screen` in `app/Body.tsx`). It notes which props a screen takes, so take only what you show. A screen is not drawn at all while something that fills the stage covers it: Settings, the changeover notice, the summary, the Buddy home and the always-on display. It stays for the first 0.25 s, while the cover fades in.
- Formatting, sums and wording come from the helpers in `src/data/`, so all eight looks say the same thing. [`src/data/README.md`](src/data/README.md) lists them. Do not write a second version in a look.
- Data comes in by one door, `normalise()` in `state/normalise.ts`. It takes anything at all and gives back complete, valid data: every list is a list, every text a text, every number finite and inside its range. What the machine measures (loads, gigabytes, watts, threads: the type `Reading`) is `undefined` when it is missing or makes no sense, never a false 0, and the helpers write "–" for it. A temperature or token rate that is not known is left out. A volume that nobody reported is 0 with `volumeKnown: false`: write it with `volumeText()`, which gives "–", and draw no bar for it (`hasVolume()` in `components/lines.ts`). A `workMin` or `breakMin` of 0 during a session means that the length is not known, and `phaseLengthText()` writes "–". The track's times and the time left have no way to say so, and are 0. A deck page with more than `DECK_TILES` (8) tiles becomes several, "Everyday" and "Everyday 2". A tile whose `hold` is an odd value keeps its hold, so a broken value cannot put Shut down one tap away. The adapter for the real backend goes through it too.
- If a screen still breaks while drawing, `components/ErrorBoundary.tsx` shows "Something went wrong on this screen" in its place and the tabs and the dial go on working. Any button, a press of the dial or a touch tries it again, and so does another screen or look. A second one around the whole app does the same.
- The tabs, the backdrop and each overlay have a boundary of their own (`app/Part.tsx`), so one that breaks never takes the rest along. A small part is then left out without a word. A part that fills the stage (`fills`: the changeover notice and the summary, Settings, the Buddy home, the always-on display) shows the message in its place.
- Until the backend is connected, `state/standin.ts` answers the actions with made-up data: the track plays through a short album, the timer counts down and goes from work to break and back, and tiles run. When the device core is connected, the same actions go to it and the screens do not change.
- That adapter is `state/fromProtocol.ts`: `receive()` keeps what each frame said and `toSampleData()` makes the UI's data of it. `state/toProtocol.ts` gives the message each action becomes, and `state/protocol.ts` has the frames. They are pure functions with tests. `state/useCore.ts` opens the socket, and only when the address says so: `?core=1` is the core that served the page and `?core=localhost:8765` the one there (`ws://<host>/ws`). Without `?core=` the page runs on the stand-in, as before, and that stays the default until a core serves this page on the device. `state/useData.ts` picks between the two, and the one not used stands still. On the link the page says `hello`, keeps what the frames say, and sends what a call becomes; `state/core.ts` has the rules, pure and tested. When the link closes the page forgets what the core said (not the time of day, which it counts on), and tries again after 1 second, then 2, up to 10. While there is no link the screens are as with a PC that has not answered yet: the page has no words of its own for a core that is away. Three things the protocol has no place for are the page's own on this link: the Stop question, the two lengths before a session (shown and remembered, but the core's session runs its own blocks whatever they say), and the open deck page. The volume is never known, and Back undoes no skip. To try it on a PC: `node tools/fake-core/server.js`, `npm run dev`, then `http://localhost:5199/?core=localhost:8765`. The tables at their tops say what has no place on either side: the protocol does not say what a volume's value means, for one, and knows a different timer (see The Pomodoro timer). It does not say which tiles need a full hold either, so with this adapter every tile asks for one.
- A deck tile's last run is its `status`: `running` from the press, then `ok` or `failed`, then nothing again. In the stand-in the answer comes after 0.6 s and stays 5 s (`state/playback.ts`). `message` holds what the PC said, such as why it failed. A tile that failed shows it under its name when it is at most `NOTE_MAX` (24) characters, and "Didn't work" when it is longer or there is none (`tileNote` in `data/deck.ts`). A look whose tile has less room than that writes "Didn't work" where the message would be cut (`oneLineNote` in `components/lines.ts`, and `DeckTile`).
- `Deck.pages` holds every page with its own tiles, and `Deck.tiles` the tiles of the page that is open, which is the list screens and the dial read. `actions.showDeckPage(index)` opens another. Every look has page buttons, see Where the looks differ. `runTile` finds only the tiles of the open page.
- `pomodoro.endsAt` is worked out from the clock when a phase starts, and is empty while the timer stands still. A timer that runs with no known end says "Running". A frozen page keeps the time in the sample.
- Named situations (`?scene=`) are in `state/scenes.ts`, made of small functions with tests. There is one for each mood of the buddy, and three that strain a layout: a live stream, very long text, and more of everything than fits, with the longest lengths in the twelfth round. `stress` strains the device instead (`state/stress.ts`): every reading changes on every tick and the tiles run one after another, while the changeover notice is put away at once, to see whether memory grows over hours. Without `scene` the data is the plain sample, which the comparisons depend on. `left`, `pc` and `empty` work on top of a scene.
- `?scene=story` plays a day in the life, to watch the buddy react: quiet, the timer starts, music starts, the next track, a model writes and finishes, a GPU gets hot and cools, five minutes are left, the break begins, the PC sleeps and wakes. It takes 84 seconds and starts again. `speed` runs it faster, and the clock of the track and the timer with it. With `?freeze=1` it stays on its first step.
- `?live=1` makes the stats move: loads, sparklines, memory, tokens per second, and a GPU's temperature following its load. They wander around the numbers the scene set, so the mood does not change by itself, and the same run gives the same numbers every time (`state/drift.ts`). In the story and the stress scene they always move. Otherwise they stand still.

### The Pomodoro timer

The timer is a loop of two lengths: work, break, work, break, until the person stops it. There is no list of blocks and no end. The device runs it itself, so it needs no PC. Its shape is `PomodoroTimer` in `data/types.ts`, its rules are pure functions in `state/timer.ts`, and its limits and wording are in `data/pomodoro.ts`.

| Field | Meaning |
| --- | --- |
| `workMin`, `breakMin` | The two lengths, in minutes. 0 when not known, which only a backend can cause |
| `state` | `setup`: no session. `running`: a phase counts down. `paused`: a phase stands still part way. `summary`: the session was stopped, and what it came to shows for a few seconds |
| `phase`, `round` | `work` or `break`, and the round, counted from 1. A break belongs to the round of the work before it |
| `leftSec`, `endsAt` | What is left of the phase, and the clock time it ends |
| `roundsDone`, `focusedSec`, `ranSec` | The rounds that count as done, the seconds of work that really ran, and the seconds the session ran, breaks too and pauses not |
| `turned` | A phase began by itself a moment ago: which one, and its round. The changeover notice shows while it is set |
| `confirmStop` | The Stop question is up |
| `summary` | The rounds and the focused time, only in the state `summary` |

- Work is 5 to 180 minutes in steps of 5, a break 1 to 60 in steps of 1 (`LIMITS`). A new device starts with 25 and 5 (`DEFAULT_MINUTES`). The lengths can be changed only before a session.
- There are three presets, fixed in `PRESETS` in `data/pomodoro.ts`: Classic (25 and 5), Long focus (50 and 10) and Short (15 and 3). Using one sets both lengths at once (`actions.usePreset(id)`, `setLengths` in `state/timer.ts`), only before a session, and they are remembered as if they had been set by hand. During a session the presets are not on the screen.
- A preset is marked as the one in use whenever the timer has just its two lengths, however they were set: by the preset, by hand or from the address (`presetStops` in `data/pomodoro.ts`). With any other lengths none is marked. A new device shows Classic marked.
- The two lengths are remembered in the browser under `sidething.pomodoro` (`settings.ts`), and saved only once the person has changed one or used a preset. Nothing about a session is ever kept: a page that is loaded again is back at setup. Reset settings does not touch the lengths.
- A phase that runs out begins the next one by itself, with the seconds that were left over. After a page has slept for hours, whole rounds go by at once.
- A work phase that ran out counts as a round. One left early, by Skip or by Stop, counts when at least half of it ran. When it does not count, the next work phase has the same number.
- Skip leaves the phase for the next one, at its full length, and that one runs, also from a pause. It shows no notice.
- For 5 seconds after a skip (`UNDO_MS` in `state/standin.ts`) the timer as it was is kept, and Back on the Pomodoro screen puts it back. `focus.undo` is `skip` meanwhile, and every look writes "Back to undo" (`timerHint` in `components/lines.ts`). Nothing else on the timer can be undone.
- Stop asks first once the session has run for more than 60 seconds (`ASK_AFTER_SEC`). The timer goes on behind the question. Before that it stops at once.
- After Stop the summary shows for 6 seconds (`SUMMARY_SEC`), and then the setup is back. With less than a minute of work there is no summary.
- A normal page opens in `setup`, with the remembered lengths. A frozen page, a scene, `left` and `moment` take their timer from the sample in place of that (`quiet` and the story begin in setup, with the sample's lengths). The sample is work of 50 minutes in round 1, running, with 37:42 left and a break of 10 to come. `pomo` and the switches beside it pick any other state.
- `normalise()` gives back a timer whose fields agree. An unknown state is `setup`, and so is a `summary` with nothing in it. Before and after a session the lengths are never 0: one that is missing is the default. In a session a length is 0 or 1 to 1440 minutes, in the core's range and not in the dial's steps. The round is at least 1. `endsAt` and `turned` are kept only while the timer runs, `turned` only when it names the phase that runs, and `confirmStop` only in a session.

What the protocol cannot carry yet, as the tables in `state/toProtocol.ts` and `fromProtocol.ts` say:

- The core's session is a fixed list of blocks from its config, and it ends after the last one. The UI works out the round and the lengths from the blocks it sees, and is back at setup when the list is over.
- The timer can be two other things, with no screen of their own (`kind` in the data, rules in `state/timer.ts`). A length turned one step below its shortest makes them, with the dial or the minus: the break below 1 minute is "Off", a countdown, which runs the work length once and then says "Time's up"; work below 5 minutes is "No limit", a stopwatch, which counts up from 0:00 until it is stopped and then says what it counted. Turned up again the length is back at its shortest and the timer is a Pomodoro, and so it is after a preset. A stopwatch has no break to set ("–"). Neither has rounds, a changeover or a break, and neither counts as work in the tally. What either came to stays up until it is put away, because nobody may be looking when it ends. When a countdown is up the notice is an alarm for the eye (`alarm` on `FullNotice`): the screen flashes three times, then glows in three bright colours in turn, and for a minute rings in those colours go out from where the middle of the device's dial is (110 px right of the screen and 150 px down, measured on a photo), at both effects levels; then all of it rests. The still rings of the other notices are left out. The device has no speaker, so there is no sound. For both, the second button of a session says "Restart" and begins again from the start (`skipLabel()`); a stopwatch stops without asking. Every look draws them through the helpers in `data/pomodoro.ts` (`sessionName()`, `roundLine()`, `nextLine()`, `setupLine()`, `lengthStops()`, `spentShare()`, `doneWord()`), so no look knows of them but for the label of that button. The value of a length is still figures and units to a look: "Off" and the "No" of "No limit" are set as large as a figure, "limit" as small as a unit, so a look tells a unit by its small first letter. The kind is kept with the two lengths and with a session that runs. On a link to a core there are neither: its timer is a list of blocks. `?pomo=setup|work|paused|summary&kind=countdown|stopwatch` poses them.
- The stand-in keeps the session that runs (`state/kept.ts`, in the browser under `sidething.session`): saved when it changes and every 15 seconds while it runs, and taken away when it ends. A page that loads again goes on with it as if it had never been away, phases and all, with the time in between measured by the device's own clock, which is years off but only counts on. When that time cannot be told (the clock went back because the device was switched off, or it was away for over 12 hours) the session is paused where it was saved. A pause stays a pause. Only the person's own timer is kept: not a frozen page, and not one the address poses (`?pomo=`, `?scene=`, `?left=`, `?moment=`).
- The stand-in counts the work that was done, by day (`sidething.focus`): seconds of work as they pass, whole minutes at a time, and rounds as they count, so a session that nobody stops still counts. The day is the PC's, from `data.clock`; work done while nobody knew the day waits and is added to the day that is known next. 14 days are kept. It reaches the screens as `pomodoro.tally` (today, and the seven days that end today), which is no part of the timer's rules. Before a session the line that says "Repeats until you stop" says "Today 50 min · 2 rounds" instead once there is something to say (`setupLine()`), and the summary after Stop adds today and the seven days. Putting a skip back with Back takes nothing off the count. On a link to a core there is no tally: the core does not say how much was worked.
- No message sets a length. So the presets are the UI's own, as the two lengths are: using one sends nothing, and the core's session does not follow it.
- No message puts a skip back, so Back could not undo one.
- No message carries the focused time. It would be 0, and Stop would show no summary.
- A pause has no message of its own on the way in: it shows once no frame has come for 2.5 seconds (`SILENT_MS`).

Not built, by decision: presets of one's own, saved or named, a longer break every fourth round, making a phase that runs longer, and a sound at a changeover. The device has no speaker yet. `moments/TurnNotice.tsx` is the place for the sound when it can make one.

### The time of day

The Car Thing has no battery for its clock and no network, so after every power-up its own clock starts at a date years ago (guess: seen on the device, not measured by this app). The UI therefore never reads the system clock for a time of day. The time comes with the data, and it can be not known.

- `data.clock` is `{ epochMs, utcOffsetMin }` (`ClockReading` in `data/types.ts`): the moment the PC said it was when the data arrived, and its zone. `normalise()` leaves it out unless both parts can be a time. Left out means not known.
- `useNow(data.clock)` in `app/useNow.ts` is the one answer to "what time is it". `App` calls it once and hands the result (`WallClock`, or `undefined`) to the always-on display, the Buddy home and the PC-off screen. It counts on from the moment the reading arrived with `performance.now()`, which only measures and cannot be set, and gives a new value on each minute. A new reading, with another moment or zone, takes over when it arrives. That `performance.now()` keeps time over days on the Car Thing has not been tried (guess: it does, the device does not sleep).
- The helpers are in `data/clock.ts`, and no look or moment decides anything: `wallClock()`, `clockTime()`, `dateLine()`, `greetingAt()`, `isNightAt()`, `endTime()`. `atTimeOfDay(data, now)` gives the data as it may be shown: the Deck's greeting for this hour, and no `pomodoro.endsAt` when the time is not known. `App` does that once, before any screen gets the data.
- With the time not known, nothing shows a wrong one:

| Where | With the time not known |
| --- | --- |
| Always-on display, Buddies off | No clock. A phase that runs or stands paused is the big figure, as before with its caption (", paused" after it). With no session the track's title is the big line, with the artist under it, or else the line saying why the PC is away. With none of them the display is black |
| Always-on display, Buddies on | No clock. The one line stands alone beside the buddy, larger, on up to two lines |
| Buddy home | No clock in the corner, and the cards begin where it was. The window shows day |
| PC off, PC not reached | No date and no clock. The timer takes the clock's place, large, with its caption where the date was. "Last seen" stays |
| Green Room's Deck | "Hello" in place of "Good afternoon" |
| The timer's status line | "Running" in place of "Ends 3:10 PM". The countdown goes on: it needs no time of day |

- The stand-in has no PC, so it puts the browser's clock into `data.clock`, but only when that clock can be believed (`state/standinClock.ts`): one that reads earlier than the moment the build was made is certainly wrong. Vite writes that moment into the build as `__BUILD_TIME__` (`vite.config.ts`, typed in `src/build.d.ts`); a test has none and sets its own. So on a desktop every clock shows. When the browser's clock cannot be believed, the stand-in asks the server the page came from: every answer carries a `Date` header, and on the Car Thing that server is the PC, so the clocks show there too (seen on the device). It asks with a `HEAD` request every 10 minutes, or 30 seconds after no answer, and takes the zone from the browser, which the device has right. This is for the stand-in only and goes when the page is connected to a core. The stand-in reads the browser's clock again when it has been set, has changed zone, or has slept.
- A frozen page (`freeze=1`) is always 2:32 PM on Wednesday, December 23 (`FROZEN_READING`), whatever the machine's clock says, and keeps the sample's "Ends 3:10 PM".
- What only measures how long something took still uses the system clock or `performance.now()`: the stand-in's tick (`performance.now()`), the five seconds of an undo, the dial's and the hold's timing, idle and drowsy timers, animation. A wrong date does them no harm. A system clock that is set while the page is open does look to the ones on `Date.now()` like a long wait: the always-on display may come up once, and an undo is over.
- From the backend the time comes as `time.now` (see "Time" in `protocol/PROTOCOL.md`). `receive()` in `state/fromProtocol.ts` keeps the last one with the moment it arrived, and `toSampleData()` puts it into `data.clock`, counted on to the moment it is called for (`clockShown()`). Nobody hands `toSampleData()` a clock. A later frame takes the place of an earlier one. A frame with no `utc_offset_min` keeps the offset heard before, and while none was ever heard there is no `data.clock`, because a moment with no zone is no local time. A `rough` time (the one the core saved before it lost power) is never a time of day: with only a rough one there is no `data.clock`, and a rough one never takes the place of a real one. With `?core=` this is where `data.clock` comes from; without it the stand-in fills it.

### The link to the PC

`pcOn` false means that the PC cannot be used, not that it is off. Why is in `link`, one of the states below, and `linkOf()` in `data/words.ts` fills it in when the data says only `pcOn`: `ok` or `off`. `normalise()` drops a `link` that disagrees with `pcOn`.

| `link` | What it means | What the screens say |
| --- | --- | --- |
| `ok` | The PC can be used | Nothing |
| `connecting` | There is no result yet | "Connecting…", and that the timer works without the PC. Never that the PC is off |
| `pairing` | The PC offered to pair | "Pair with this PC?" There is no prompt to answer it yet |
| `attention` | A person has to do something | What is wrong and what to do about it, from `linkReason`: `not_paired`, `paired_elsewhere`, `agent_unavailable`, `pairing_failed` or `device_storage`. Without a reason, "Desktop needs your attention" |
| `unreachable` | There is no link. The PC may be off, or on with its agent stopped | "Desktop is offline" |
| `off` | The PC is known to be asleep or off | "Desktop is asleep or off" |

- `linkLine()` gives the line and `linkHelp()` the quieter one under it, both in `data/words.ts`. `awayLine()` in `components/lines.ts` is the line for a screen: "Connecting…" while connecting, and "" while the PC can be used, so it also says whether to draw what the PC sends. Do not write "asleep or off" from `pcOn` alone. The Buddy home uses `linkLine()` too (`propsFor` in `mascots/home.ts`).
- `staleSec` is how old the last stats are, once they are too old to count. It is left out while they are fresh and when none ever came. Every Stats screen and the PC-off screen then write "Last seen 3 min ago" (`lastSeen()`), on most Stats in place of the count of hidden things, and on Bento on the CPU's card. The readings themselves are "–": only the names stay.
- The adapter calls stats too old after `STALE_MS` (10 seconds, in `state/fromProtocol.ts`) without a frame. A track whose sender has been silent that long stands still. This is the UI's own rule, because the protocol gives none. The core's `offline` becomes `unreachable`, never `off`.
- With no engines to list, `enginesLine()` says "No AI engine found", or "Waiting for the PC" while no reading has come.

### Switches in the address

Every switch the page reads. They are for development and screenshots, can be combined, and an unknown value is ignored unless the table says otherwise.

| Switch | Values | What it does |
| --- | --- | --- |
| `look` | a look's id: `green-room`, `mono`, `vinyl`, `bento`, `canvas`, `aurora`, `car-mode`, `liquid` | The look. This one, `mode`, `fx` and `buddyShows` win over what the browser saved, and are then saved themselves |
| `mode` | `dark`, `light` | The colour mode |
| `fx` | `rich`, `lite` | The effects level. `lite` is the one for the Car Thing |
| `screen` | `now`, `pomodoro`, `stats`, `deck` | The screen to open on. Never saved: without it the page opens on Now playing |
| `buddyShows` | `on`, `off` | Buddies on or off |
| `settings` | `1` | Starts with Settings open |
| `freeze` | `1` | Stops the clock and all movement, so a screenshot shows the same moment every time. `scripts/compare.mjs` adds it. The page then never dims or goes idle, and leaves the timer frame out unless `moment=frame` asks for it |
| `moment` | `vol`, `hold`, `done`, `stop`, `peek`, `frame`, `glance`, `aod`, `home`, `says`, `off` | Keeps one moment on screen, see Moments. `done` pins the changeover notice, by itself that of a break that has just begun, and with `pomo=work` that of work. `stop` pins the Stop question. Both need a session. The summary is `pomo=summary`. `hold` needs a deck page with a hold tile. `glance` is the plain always-on display and `aod` the one with the buddy, whatever the Buddies setting. `home` is the Buddy home and `says` the small buddy's bubble: both need Buddies on. `off` is the PC-off screen, on the Pomodoro screen too |
| `focus` | a number from 0 | Starts with that tile or control highlighted. `2` is the third. Ignored where the dial has nothing to highlight. On Pomodoro it counts Work, Break, Start before a session, not the presets, and Pause, Skip, Stop during one |
| `scrub` | `1` | Starts with the track bar selected on Now playing |
| `pomo` | `setup`, `work`, `break`, `paused`, `summary` | Puts the timer in that state, a quarter into the phase |
| `round` | 1 to 99 | The round the timer is in, or for `pomo=summary` the rounds done (3 if left out) |
| `work`, `break` | minutes | The two lengths, brought into their limits and steps. They are not saved |
| | | `round`, `work` or `break` without `pomo` shows work running |
| `phase` | `break` | With `pomo=paused`: a pause of the break. Otherwise it is one of work |
| `open` | `work`, `break` | Before a session: starts with that length open. Wins over `preset` and `focus` |
| `preset` | 0 to 2 | Before a session: starts with that preset highlighted. `1` is the second, Long focus. Wins over `focus`. Nothing during a session |
| `undo` | `skip` | Keeps the hint "Back to undo" up during a session. Only the hint: with nothing skipped, Back undoes nothing |
| `scene` | `quiet`, `focus`, `music`, `writing`, `hot`, `done` | Starts the data in a mood: nothing going on, only the timer, a track and no model writing, the sample as it is, a GPU at 84 °C, a work phase that has just run out into its break. `quiet` has no session, the others have one |
| | `live`, `long`, `many` | A radio stream with no length; a 90-character title and artist on a track of over three hours; four GPUs, five engines, a break in round 12 with lengths of 180 and 60 minutes, and twenty tiles, which make three pages |
| | `story` | Plays the story |
| | `stress` | Changes every reading on every tick, runs the tiles one after another and shows no changeover notice, to watch the memory on the device |
| `speed` | 0.25 to 20 | How many times faster the story or the stress scene runs. A number outside the range is brought into it. Nothing without one of them |
| `live` | `1` | Makes the stats move |
| `left` | seconds, more than 0 | Starts with that much left on the phase, to watch it change over. Nothing without a session |
| `pc` | `off` | Starts with the PC off |
| `link` | `ok`, `connecting`, `pairing`, `attention`, `unreachable`, `off` | Shows how the link to the PC stands. All but `ok` make the PC one that cannot be used |
| `reason` | `not_paired`, `paired_elsewhere`, `agent_unavailable`, `pairing_failed`, `device_storage` | With `link=attention`: what a person has to do |
| `stale` | seconds, more than 0 | Shows readings that stopped coming that long ago |
| `volume` | `unknown` | A volume that nobody reported |
| `clock` | `unknown`, or a time as `09:15` (24-hour) | `unknown`: the page as it is when nobody knows the time of day, with no clock, date, greeting by the hour or end time. A time: the page at that time, on the frozen page's day, in place of the browser's clock. Both work with `freeze=1` too. See The time of day |
| `empty` | `now`, `deck`, `all` | Starts with nothing playing, with no tiles, or both |
| `fail` | a tile's id, such as `record` | That tile fails each time it is run |
| `idle` | seconds, more than 0 | The wait before the always-on display, in place of the setting |
| `drowsy` | seconds, more than 0 | How long the buddy stays awake after a touch, in place of 4 minutes |
| `antics` | `fast` | 2 seconds between antics |
| `home` | `fast` | 3 seconds between passers-by in the Buddy home, and between the moves of the dimmed one. The buddy sits down after 4 seconds |
| `flipbook` | `1`, or `frame0`, `frame1`, ... | Uses the flipbook at the rich level too, or also holds it on that frame. Any value that is not empty turns it on, `0` as well |
| `keys` | `1` | Lists the last five key and wheel events in the top left corner, as the page hears them, to check the device's controls (`components/KeyProbe.tsx`). Everything still works as usual |
| `gallery` | `mascots` | Shows the mascots in place of the screens: all of them, or what the next five ask for |
| `mascot` | a mascot's id, such as `wave` | Gallery: that one, in all six states |
| `state` | `idle`, `typing`, `hot`, `cheer`, `music`, `nap` | Gallery, with `mascot`: that state alone, large |
| `variant` | `worried`, `warm`, `tired`, `calm` | Gallery, with `mascot` and `state`: another way to show it. The first three are for `hot`, `calm` is for `music`. The gallery shows a state as it is drawn: without this switch `hot` is the red one |
| `face` | `happy`, `surprised`, `wince`, `wink`, `yawn`, `focused` | Gallery, with `mascot` and `state`, at the lite level only: holds that face. The gallery's mascot is a big one, so of these it has only the poses with the eyes shut, and only with `state=idle` |
| `still` | `1` | Gallery: no movement |
| `plain` | `1` | Gallery, with `mascot` and `state`: a plain grey behind it, as `scripts/mascot-compare.mjs` uses |

### The dial and the buttons

On the device the buttons are expected to arrive as these same keys and the dial as a sideways wheel, as recorded for `device/ui` in `docs/input-map.md` (guess: not rechecked with this app). `?keys=1` shows what really arrives.

| Control | On a PC | What it does |
| --- | --- | --- |
| Swipe | a quick sideways stroke of a finger, or of the mouse with its button down | Left goes to the next screen and right to the one before, round and round. Not while Settings, the buddy home, one of the timer's notices or a peek is up, and not when it begins on the track bar, a tile that needs a hold, the mini player's volume or an input. The tap a swipe would end in is swallowed |
| Buttons 1 to 4 | keys 1 to 4 | A tap shows Now playing, Pomodoro, Stats or Deck. Held, it peeks at that screen until let go. The last one pressed wins: a second button going down drops the first |
| | | Over one of the timer's notices: puts it away and shows the button's screen, with no wait. The Stop question then counts as "Keep going". Held, it puts a changeover away and peeks, and only puts the question or the summary away |
| Dial turn | Left and Right arrows, or the mouse wheel | Now playing and Stats: the volume. The volume overlay shows while the dial turns and for 1.2 s after |
| | | Now playing, after a tap on the track bar or its times: 5 seconds back or forward a step, with no volume overlay |
| | | Deck: moves a highlight over the tiles in reading order, round and round. With no tiles it is the volume |
| | | Pomodoro, before a session: moves the highlight over the three presets, Work, Break and Start. It stops at both ends: on the first preset and on Start. With a length open it changes that length, 5 minutes a step for work and 1 for a break |
| | | Pomodoro, during a session: moves a highlight over Pause or Resume, Skip and Stop, round and round |
| | | Over a changeover: the volume. Over the Stop question: goes between Stop and Keep going. Over the summary, while a peek is up or while a tile is being held: nothing |
| Dial press | Enter | Uses what is highlighted: runs the tile, or presses the control. While scrubbing it only ends that |
| | | With nothing highlighted, where a press is for the music (Now playing and Stats, with a track and the PC on): presses are counted until 0.35 s pass without another (`PRESS_COUNT_MS` in `app/useDial.ts`). One plays or pauses, two go to the next track, three or more to the one before. So a single press acts 0.35 s late. A player decides itself what "the one before" is: most start the track again first |
| | | With nothing highlighted: pauses the timer or goes on with it on Pomodoro, plays or pauses the music on Now playing and Stats. On Stats a note says which for 1.2 s (`app/PlayNote.tsx`), but not on Green Room, Mono and Bento, which show the music there anyway |
| | | Pomodoro, before a session: on Start it starts. On a preset it uses it, and the highlight goes to Start. On a length it opens it. With a length open it keeps it and moves on to the next stop: from Work to Break, from Break to Start |
| | | Deck, with nothing highlighted: highlights the first tile and runs nothing. It never touches the music |
| | | After the highlight went by itself: only brings it back where it was |
| | | Over one of the timer's notices: closes a changeover or the summary, and takes the highlighted answer of the Stop question. Not in the notice's first moment, see Moments |
| Dial hold | Enter held for 0.6 s | Opens Settings. A hold never also counts as a press |
| | | In Settings: the same as a press, so a slow press is not lost |
| | | Over one of the timer's notices: the same as a press |
| | | Deck, on a highlighted tile that needs a hold (Sleep, Shut down): holds that tile instead, from the moment the dial goes down. A short press does not run it |
| Settings button (the small fifth one) | m | Opens Settings, and closes it. One of the timer's notices is put away with it, with no wait, and the Stop question then counts as "Keep going" |
| Back | Escape | In Settings: undoes what the dial changed in the open row, then closes the page. In the Buddy home: closes it. On Pomodoro, for 5 s after a skip: undoes it. With a length open: closes it, with the value kept and the highlight still on it. Before a session otherwise: puts the highlight back on Start. Over a changeover or the summary: closes it. Over the Stop question: keeps going. On a screen: ends scrubbing, takes the highlight away, or ends a hold. During a peek: nothing |
| Gear | a click | At the right end of every look's tab bar. Opens Settings |

What opens Settings besides the gear is not settled, so it is one constant, `OPEN_SETTINGS_WITH` in `App.tsx`.

What counts as a swipe is in `swipe.ts`: at least `SWIPE_MIN_PX` (70) px sideways (guess), within `SWIPE_MAX_MS` (700) ms (guess), and `SWIPE_SIDEWAYS` (2) times as far sideways as up or down. Distances are in the stage's own pixels. A swipe never begins inside an element marked `data-no-swipe`, in Settings (`data-settings`) or in an input.

A tap right after a swipe must not be lost. Chrome takes a quick sideways stroke for a fling and swallows a tap that comes within about 0.6 s of it. So the page takes a finger's sideways moves for itself: `touchmove` is listened to as not passive and stopped (`takesMove` in `swipe.ts`), but not in Settings, whose list a finger scrolls. This was seen in desktop Chrome with touch switched on (guess: the same on the device).

The dial belongs to the screen in front. `focus.ts` decides what each input means there: a state (which tile or control is highlighted, whether the dial is scrubbing, whether a tile is being held), the events, and what the app should do. `app/layers.ts` says what is in front, `app/useDial.ts` passes the input on and does what comes back, and `App.tsx` joins the two. What the timer shows over the screens takes the dial first of all, then Settings and the buddy home, and nothing acts behind a peek.

- The highlight appears with the first turn: a step right lands on the first item, a step left on the last. It goes after 15 seconds without dial input (`HIGHLIGHT_REST_MS`), and the first press after that only shows it again, because whoever presses may still count on it. Scrubbing ends after 4 seconds without a turn. Both go when a button on the screen is touched, because the finger has taken over, and when the screen changes or something comes over it. A touch on the track bar then starts scrubbing afresh. Until the dial is used, no screen looks any different, but for Pomodoro before a session, where the highlight rests on Start.
- A press belongs to what was in front when it began. If that changes while the dial is down (another screen, a peek, a phase running out, the always-on display, the PC going), the press and the hold are spent (`isSpent` in `app/useDial.ts`).
- A press that changed what a press means is followed by 0.4 s in which another press does nothing (`DOUBLE_PRESS_MS`, `pressMoved` in `focus.ts`): after a skip, after asking to stop, after starting a session, after using a preset, after opening or keeping a length, after answering one of the timer's notices, after closing the Buddy home, after ending scrubbing, and after showing the highlight. By touch, a second Skip within that time does nothing either, and nor does any tap within 0.4 s of a notice being put away.
- A screen is handed `focus` (`index`, `scrubbing`, `setting` (the length that is open, `work` or `break`), `preset` and `undo` for Pomodoro, and `tooShort` for the Deck). `focus.preset` is the highlighted preset, counted from 0 and left out when none is, and `focus.index` is null meanwhile. It puts `data-focus` on the button of the highlighted tile or control and draws the ring in its own way. The outline is on the button itself, because Liquid's glass may not be wrapped. The ring comes and goes at once, since only `transform` and `opacity` may be animated.
- `focus.tooShort` is true for a second after the dial was pressed, not held, on a tile that needs a hold. Every look then makes that tile's "Hold to run" stand out.
- A deck shows 8 tiles at most, and every Pomodoro screen has its stops in the markup in the order of `PRESETS` and then `SETUP_STOPS` before a session, and of `POMODORO_CONTROLS` during one. A look that shows others must change `focus.ts` with it.

The timer, by the dial and by touch:

- Before a session there are six stops in one row: the three presets, Work, Break and Start. The highlight rests on Start, so one press starts. The row has two ends and does not go round: a turn on from Start stays there, and a quick turn back always ends on the first preset (`turnSetup` in `focus.ts`). During a session, and on the Deck, the highlight still goes round.
- A press on a preset uses it and puts the highlight on Start, so a second press starts, once the 0.4 s are over.
- `timerHint()` says what the dial does: "Turn to choose · press to start", on a preset "Press to use", on a length "Press to change", and with one open "Turn to set · press to keep".
- An open length closes, with its value kept, by a press, Back, a tap on it, or 15 seconds without input. After those 15 seconds the highlight is back on Start, and so it is from a preset or a length that was only highlighted.
- By touch, a tap on a preset uses it, and closes a length that is open, because its value has just been replaced. The highlight is on Start after it.
- By touch, a tap on a length opens it, and only the open one has a minus and a plus. Each is off at its end of the range. Both ways call `actions.adjustLength(which, deltaMin)`. Start works while a length is open.
- A hold of the dial opens Settings here as elsewhere.
- During a session nothing is highlighted until the dial turns, and a press pauses or goes on. The highlight goes when a phase runs out.
- The Stop question begins with "Stop" highlighted, so a second press of the dial stops, once the question has been up for 0.4 s. Left alone for 15 seconds (`QUESTION_REST_MS`) it goes and the session goes on. A tap beside the card does the same.

### Shared components

- `Tabs` is each look's own, and all take the same props (`TabsProps` in `looks/registry.ts`): `current`, `onPick`, `dim` (the screens to draw dimmed, because they need the PC and it is off) and `onSettings`. With `onSettings` the bar ends in a gear, at least 48 px to touch, that opens Settings.
- `ScrubZone` makes the track bar on Now playing work by touch. It is a see-through button at least 48 px high over the bar and its times. With `positionSec` and `durationSec` a tap goes to that place in the track and a drag moves through it, and both hand the dial the track as well. Without them a tap only hands the dial the track. With a length of 0 (a live stream) it does nothing. While the dial scrubs it writes "Turn to scrub", in the middle of its element, which is between the two times when that is the row of times. `hint` puts the words elsewhere. It finds the bar by its label, "Track position". A swipe never starts on it (`data-no-swipe`, which works on any element). If it reaches over something else that is touched, put `data-not-scrub` on that, as Canvas and Car Mode do.
- `Transport` draws the five controls of Now playing (back 10 seconds, previous, play or pause, next, forward 10 seconds) with no element around them. A look gives the classes for a jump, a step and play, and lays them out in its own row. `tint={false}` leaves out the shared press tint, `tintPlay` adds it to play, and `whenLive` says what becomes of the jumps in a live stream: `gone` (the default), `room` or `unseen`. Every look uses it, so the names a screen reader hears are the same everywhere.
- `VolumeFigure` writes the volume as a speaker and a figure, and `VolumeBar` as a speaker and a short bar. Both write "–" for a volume that is not known, and `VolumeBar` draws no bar for it. A look never works the volume's text or label out for itself.
- `TrackTimes` is the row under a track bar: the two times and the `ScrubZone` over them and the bar. The looks whose times stand elsewhere (Car Mode, Canvas, Mono) place a `ScrubZone` themselves.
- `ProgressBar` takes `selected` while the dial scrubs: a thicker accent bar with a big handle, drawn over the space around it, so nothing else moves. `head` draws the bar that runs across the whole screen, with a small glowing dot at the end of the filled part. `fill="hot"` is Canvas's colour for a busy reading.
- `MiniPlayer` shows the track and a play button. Its button is named "Pause music" or "Play music", so that it is not taken for the timer's. With no track it says "Nothing playing", and with `away`, the line from `awayLine()`, it says why the PC cannot be used. Either way it keeps its place and has nothing to press. Its bars show only while music plays, and a live stream has no time and no bar. `onOpen` makes the cover and title a button for going to Now playing. `actions` adds the volume by touch, a − and a + with the level between them, one step of the dial a tap. A volume that is not known is "–", and then both buttons work. Only Green Room uses this component, on Pomodoro, Stats and Deck, and it passes all of these.
- `PlayingBars` move while `playing` is true, the default. With false they lie low and still.
- `DeckTile` draws a tile with its name in the middle. When there is a note it stands under the name: "Working…", "Done", why it failed (or "Didn't work") with a warning sign and the warning colour, or "Hold to run". A name of one line does not move for it; a name of two lines moves up to make room. Why it failed is written only when all of it can be read there. `tooShort` makes "Hold to run" stand out. `tileState()` and `tileNote()` in `data/deck.ts` give the state and the words, for the looks that draw their own tiles too. Only Green Room uses this component.
- `break-dashes` and `break-dashes-y` (for an upright bar) are classes in `styles/app.css` that cut the filled part of a bar into dashes. They mark a break, where work is solid: in the timer frame, on the always-on display, in the Buddy home and on most Pomodoro screens.
- The timer's controls have the same accessible names on every look, and the shared tests find them by these: `Work length`, `Break length`, `Shorter`, `Longer`, `Start`, `Pause`, `Resume`, `Skip`, `Stop`. No other button on the Pomodoro screen may have one of these names. The time has `role="timer"` and is read out in words.
- The three presets are buttons in a group named "Presets" (`role="group"`). Each is named by `presetStops().spoken`: "Classic, 25 minutes work, 5 minutes break", "Long focus, 50 minutes work, 10 minutes break", "Short, 15 minutes work, 3 minutes break". Each shows its `label`, such as "25 / 5", and its name, has `aria-pressed`, true on the one in use, and `data-focus` while the dial is on it. The shared tests find them by these names too. A look draws its own chips: there is no shared component for them.
- `Icon` has a `stop`, a filled square, for the Stop buttons that carry a sign.
- `data-press="tint"` on a button inside `<main>` tints it while it is pressed, for one with no fill of its own, where shrinking hardly shows (`styles/motion.css`).

### Where the looks differ

Tabs: the four top buttons are above x = 100, 300, 500 and 700, and every tab's word is centred there, with the gear over the empty end of the last tab. Bento and Car Mode keep a margin at the sides, so their words are up to 18 and 12 px nearer the middle. How a look dims the tabs of screens that need the PC is in the table under Mascots.

Deck pages: normally a page has 8 tiles at most, because `normalise()` splits a longer one. Handed more, every look counts them: "+2 more tiles".

| Look | How it shows the pages |
| --- | --- |
| Green Room | A chip with the name for each, beside the greeting. With many pages the names are cut, but for the open one's |
| Mono | The names under the tiles. When they do not all fit, only the open page's name and "2 of 9", between two arrows. Nothing with one page |
| Vinyl | The names over the knobs, the open one on a pill. When they do not all fit, the open page's name among dots, 9 at most. Nothing with one page |
| Bento | A small card with the open page's name over a mark for each page, 4 at most. No card with one page |
| Canvas | Dots under the tiles, 7 at most. With more pages the open one's name and number stand beside them |
| Aurora | The open page's name and dots, 7 at most. A smaller dot at an end says that there are more that way. Nothing with one page |
| Car Mode | The names, each with a mark. When they do not all fit, dots, 9 at most, with the open page's name and number |
| Liquid | The open page's name on glass and dots, 7 at most. With more pages its number too |

Pomodoro: every look draws the same things. Before a session there are the three presets, the two lengths, Start, "Repeats until you stop" and the hint. The one preset in use is told by more than a colour, and nothing moves or changes size when another one becomes it. During one there are the phase, the round, the time left, when it ends, what is next, how far it has gone, Pause or Resume, Skip and Stop. Stop is quieter than the others or stands apart. The place of the minus and plus is kept free, so nothing moves when a length opens. Green Room, Mono, Vinyl and Bento also say there why the PC cannot be used.

- **Green Room**: two cards joined by a pair of arrows, Start under the first, and the mini player below. The open card has an accent edge and its value in the accent, with the plus over the minus. Work has a green name, heavy figures and a solid bar. A break has thin figures, a dashed bar and a soft green glow behind the whole screen. Paused, the time goes grey, the bar fades, and a pause sign stands beside "Paused". The presets are three pills over the cards, each as wide as its words, where the two lengths used to be written out. The one in use has an accent edge and a tick on an accent disc, and the others an empty ring. "Repeats until you stop" moved under the hint, beside Start, and nothing was made smaller.
- **Mono**: two large figures in brackets. The highlighted one's brackets close to a frame. The open one's are bright, with the minus and plus outside, and the other length goes grey. In work the time fills the screen over a solid line. In a break the word and the time share one line at a smaller size, over a dashed line. Paused, the time goes grey, the line fades and "Paused" is bold. The presets are three in a row over the figures, each one line of words, the name and then the two lengths, with no fill and no edge. The one in use is white and underlined in the accent, and the others are grey. While a length is open all three go grey and the underline faint. The gap over "Repeats until you stop" shrank to make room.
- **Vinyl**: two amplifier knobs, whose marks point at the lengths on a scale, and Start as a disc. The open knob's scale lights up to the mark, with the minus and plus at its ends. During a session a round dial of ticks holds the time. In work the accent sweeps round its rim. A break is the other side of the record: a warm face with grooves, and ticks that light up one by one. Paused, the sweep fades, the time goes grey and "Paused" stands on a solid pill. The presets are a row of the amplifier's source switches over the knobs, each with a small lamp. The one in use has its lamp lit in the accent, its face filled, and its edge and name in the text colour. The gap between the rows shrank from 24 to 16 px to make room.
- **Bento**: two cards one over the other, the open one washed in the accent, and Start as the one filled card. During a session the time has the large card, with cards for Pause, Skip and Stop beside it, and the round and what is next below, beside the music and the GPU. In a break the time's card is washed in the accent and the bar is dashed. Paused, the time goes grey and "Paused" stands on a solid pill. The presets are a row of three small cards over the two lengths, the middle one the widest. The one in use is washed in the accent, edged with it and ticked. The two cards under them are lower, with figures of 70 px in place of 88.
- **Canvas**: the plan in big words on the picture, and two frosted panels, of which the open one brightens. The picture tells the phase. Work is a night with a high moon, or in light mode a day with a high sun. A break is a dawn, with a big sun behind the hills, and its bar is dashed. Paused, the moon or sun dims, and the time and the bar fade. The presets are three frosted pills of one width between the plan and the panels, which stop short of the right edge, where the buddy stands. The one in use is brighter, has the accent's edge, and its disc is filled with a check. The panels are 116 px high in place of 124.
- **Aurora**: before a session the ring shows one round, a solid arc for work and a beaded one for the break, beside two glass cards. The open card is filled with the accent, and Start gives up its fill meanwhile. In work a solid sweep fills the ring. In a break it is made of teal beads, and the whole sky turns to sea colours. Paused, the sweep, the time and the name fade, and "Paused" stands on a pill of the accent. The presets are three small panes of glass over the two cards. The one in use is lit from within in the ring's violet (`--st-preset-on`), with a brighter edge and the dot in its mark filled. The cards are 74 px high in place of 84, with smaller type. The column beside the ring begins 12 px higher, so during a session its panel is 220 px high in place of 180 and its main button 72 px in place of 76.
- **Car Mode**: two rows of very large type, name on the left and value on the right, over a large Start. The open row has a green edge and value, with the minus and plus between the two. In work the word is green and the time is not. In a break the time is green and lighter in weight, the word is not, and the bar is dashed. Paused, the time fades, the word and the bar lose their green, and "Paused" stands on a solid pill. The presets are three pills of one width in a line at the top, the figures large over the name. The one in use is the solid one, filled with the text colour. The rows are 96 px high in place of 120, with figures of 80 px in place of 100, and Start is 88 px high in place of 92.
- **Liquid**: two round lenses of glass, and Start in a long pill of glass. The open lens is filled white, with a bead of glass on each side for the minus and plus. During a session one larger lens holds the time, and a pane beside it the phase and its bar. In work the pane is lit white. In a break the lens and the pane are sea-green and the bar is dashed. Paused, the light in the pane is out, the time fades and "Paused" stands on a white pill (dark in light mode). The presets are three low pills of glass over the lenses, each with a bead in front of its words. The one in use has its bead filled with a tick and its rim lit all the way round in the accent (`lg-picked`). The lenses are 224 px across in place of 252, with figures of 96 px in place of 104.

Busy is not hot. `tooWarm()` is true from 80 °C and colours the temperature, and nothing else does. `busy()` is true from 85% load and may colour a bar: Green Room's history, Vinyl's arc, Canvas's bar and Car Mode's bar, the arc of a GPU on Liquid, and the bars in a peek. Mono, Bento and Aurora leave a busy reading as it is. Vinyl writes a temperature that is too high in the danger colour with a warning sign, and Bento's Stats in the warning colour with one.

What only one look does:

- Mono fills nothing. A line at the top of its Stats says what the music is doing.
- Vinyl: the record is out of its sleeve while a track plays and tucked in while it is paused, so the picture says which it is even where nothing turns. At the rich level it slides, at lite it is simply there.
- Bento is a tray of cards. The GPU card shows the machine's first GPU, and another one only when that one is too warm and the first is not. With the PC away, one card on Pomodoro says why, in place of the music and the GPU.
- Canvas picks the size of its title by an estimate of its width: 58 px, or 48 px, or two lines at 40 px. Behind the PC-off screen and "Nothing playing" its picture is drawn without the sun or the moon, which would show through the panel.
- Aurora: the three lights of its sky are marked `data-aurora-light`. They drift and are blurred at the rich level. At lite they are plain soft gradients that stand still.
- Car Mode: the track bar runs along the bottom edge of the screen. While a phase runs the timer frame is there, so the bar is lifted off the edge and stands between the margins.
- Liquid: at the lite level no pane of glass has a `backdrop-filter`. A clear blue tint takes its place, denser on the tab bar and the timer's lens (`lg-blur`). At rich the glass bends and blurs what is behind it, but not while something covers the whole screen.

At the lite level no look blurs what is behind a panel. A live stream has no bar, no times and no jumps: it says "Live" (`LIVE` in `data/words.ts`). A volume that is not known has a "–" where its bar or figure is. Every look shows the volume on Now playing. The prototype drew none on Aurora: there it hangs under the cover, on the far side from the dial and from the volume panel.

### Moments

A moment is something shown over whatever screen is up: the volume while the dial turns, a hold being confirmed, a phase that has just begun. Moments live in `src/moments/`, are drawn by `App.tsx` over the screen as `layersOf` in `app/layers.ts` says, and use the shared token classes, so one moment serves every look. `?moment=<name>` keeps one on screen for a screenshot, and `node scripts/compare.mjs <look> moment-<name>` scores it against the prototype (names: `vol`, `hold`, `done`, `peek`, `frame`, `glance`, `off`; `pair` has no drawing in the prototype, so only `baseline/` measures it). The prototype still draws the old timer, a list of blocks, so its score says little for a picture with the timer in it, `pomodoro` and `moment-done` most of all. For those the recorded pictures in `baseline/` are the measure.

A swipe slides the screens across: the one it leads to comes in from the side the finger went to, and the one it left goes out the other way, both over the whole width in 0.26 seconds, transform only (`styles/motion.css`). `App.tsx` puts `data-slide` on `<main>` and draws the screen that was left once more beside it, inert and hidden from readers, in a `data-slide-out` element that it takes away after 320 ms. It runs at both effects levels, because it answers what the finger just did, and takes the place of the parts rising in. A button changes the screen at once, as before. Not on a frozen page, and not on Liquid, whose glass cannot see through a parent that moves.

The pairing prompt (`moments/PairQuestion.tsx`) is the one moment that takes the front from everything, the always-on display and Settings too: a PC asks to pair, and a yes hands it the device, so the answer is only ever a press here. It is up while the core's `agent.link` says `pairing`, and the core takes it away when the offer runs out. The dial starts on "Not now", any turn goes to the other answer, a press takes the one highlighted, and Back says no. The buttons, a swipe and a hold do nothing meanwhile. After a yes it says "Pairing…"; if the prompt is still up 3 seconds later the core did not take the press (it does not listen on loopback), and the prompt says that pairing has to be answered on the device itself. A new offer is a new question and starts on "Not now" again. `?moment=pair` and `?moment=pair-replaces` show it on the stand-in, where an answer only puts it away.

The volume is a small panel at the right edge, beside the dial: 232 x 264 px, 16 px from the edge, in the look's own surface. In it are an arc filled by the volume, the level in big figures, and which speaker it is. In the arc's opening stands a speaker, at 0 one that is crossed out, and at 100 the word "Max". A volume that is not known is "–" with no arc. Nothing outside the panel is covered or dimmed.

The cards that float over a screen (the volume, a hold, a peek, the Stop question) are marked `data-float`. At the rich level such a card is the look's surface with what is behind it blurred. At lite nothing is blurred, so the same surface lies on the look's background colour and nothing shows through. Over the changeover notice it is that solid card at both levels (`styles/motion.css`).

The volume, a hold, a peek, the timer's three notices and the plain always-on display have a root marked `data-moment`, and fade in. The notices say which they are: `data-moment="turn"`, `"stop"` or `"summary"`. All but the always-on display also fade out, in 0.12 s: `App.tsx` wraps them in `moments/Fade.tsx`, which keeps what was last drawn for that long, out of reach of touch and of a screen reader. The always-on display goes at once, and Settings has a fade of its own.

A deck tile with `hold: true` (Sleep, Shut down) never runs on a plain press. Its button takes `{...holdProps(tile, actions)}` from `moments/holdProps.ts`: a finger going down starts a hold, and only one that lasts 1.5 s runs the tile. The hold card shows from 0.2 s, so a tap does not flash it: a ring that fills, the tile's icon and name, "Keep holding" with the PC's name, and "Let go to cancel". The card is low and wide, 340 x 152 px. It stands above the tile if it fits there, then beside it, and under it only when nothing else is free, because a finger may be on the tile. It also keeps clear of the small buddy where it can (`holdCardPlace` in `moments/aboveOverlay.ts`). A shade lies over the rest of the screen.

What ends a hold is decided in one place, `holdContinues` in `moments/hold.ts`, with tests. `useHold.ts` listens to the whole window and tells it everything that happens, so a hold does not depend on its button still being there. A hold ends when:

- the finger that began it comes up, is taken away by the browser, leaves the tile, or moves more than 15 px from where it went down. Fingers are told apart by pointer id, so another one coming up changes nothing.
- the dial comes up, for a hold by the dial. Turning the dial meanwhile neither ends the hold nor moves it to another tile.
- any other button is pressed, Back too.
- something else is in front: another screen or deck page, Settings, a peek, one of the timer's notices, the always-on display, the PC going off, or the tile moving to another place.
- the window loses focus, or the page is hidden.

A dial press that went to a tile is spent, whatever became of the hold: it is not also a press or a hold of the screen that is up by then.

The timer has three notices, and one shows at a time (`timerNotice` in `data/pomodoro.ts`): the summary, then the Stop question, then a changeover. While one is up the dial and Back are about it alone.

| Notice | When | What it shows | What closes it |
| --- | --- | --- | --- |
| Changeover (`TurnNotice.tsx`) | A phase ran out and the next one began by itself | The whole screen: "Round 3 done" and "Break time", or "Round 4" and "Back to work", with the new length and the time left | By itself, once the new phase is 5 seconds old (`TURN_SEC`). A press or hold of the dial, Back, a tap anywhere, a top button, the settings button |
| Stop question (`StopQuestion.tsx`) | Stop, once the session has run for over a minute | A card over the timer's screen, which takes no input meanwhile: "Stop the session?", the round and the focused time, "Stop" and "Keep going" | An answer. Back, a tap beside the card, 15 seconds without a turn of the dial, a top button and the settings button all keep going |
| Summary (`SummaryNotice.tsx`) | The session was stopped after a minute of work or more | The whole screen: "Session done" and "3 rounds · 1 h 15 min focused". Without the rounds when none counted | By itself after 6 seconds. The same inputs as a changeover |

- A changeover holds nothing up: the timer runs behind it. It shows over any screen, over Settings and over the Buddy home, and these are there again when it goes. It hides a peek and ends a hold on a tile. The dial's turn is still the volume while the PC is there, and the volume shows above it.
- In its first moment a notice ignores a press or hold of the dial, Back and a tap, because they were meant for what was there before: 0.8 s for a changeover, which comes unasked, and 0.4 s for the other two (`NOTICE_GRACE_MS` in `app/useDial.ts`). A press or tap is judged by when it began, so a slow one does not slip through. The top buttons and the settings button do not wait.
- The changeover and the summary are drawn by `FullNotice.tsx`. A look colours them with `--st-done-bg` and `--st-done-fg`. With Buddies on, a large buddy stands in the rings with what it says in a bubble over its head: it cheers for a break and for the summary, and is only awake when work begins. The rings ripple for a changeover and lie still for the summary.
- After a skip there is no notice, because the person did it and knows.

A top button held for 350 ms peeks at its screen (Now playing, Pomodoro or Stats) for as long as it stays down, and is not a tap. A tap switches screens when the button comes up. The peek takes every touch, the dial and Back do nothing behind it, and the small buddy is hidden meanwhile. While a phase runs and another screen is up, the timer frame shows its progress round the edge: a line 3 px wide in `--st-frame`, 2 px in from the edge of the screen, that fills clockwise from the top left. In a break the filled part is dashed (`break-dashes`). It is drawn as four straight strips and four corners, so that a tick redraws one of them and not a picture the size of the screen. It lies under the small buddy, and is not drawn on Pomodoro or under something that fills the stage.

Always-on: after the screen has been left alone for the time set in Settings (off, 1 min, 5 min), the always-on display takes over, dim on black. With Buddies off it is the plain one (`moments/Glance.tsx`): the clock, or the time left with the clock small in the corner while a phase runs, under "Work · Round 3", and the track, if there is one and the PC is on, or else why the PC cannot be used. It is white on black in every look and both modes. Only the bar of the running phase, dashed in a break, has the look's accent, and always the dark mode's, because a light mode's accent is too deep for black. With Buddies on it is the dimmed Buddy home (below). It stays away while Settings, the Stop question or the summary is up. A changeover does not wake it and does not cover it. The plain display says it itself for those 5 seconds: the line over the time becomes "Break time · 5 min" and brighter, and the bar brightens and beats five times. The dimmed Buddy home says it in its one line.

The input that wakes the screen does nothing else. `stepWake` in `moments/idle.ts` decides what belongs to it, with tests, and `useIdle.ts` stops all of it before the app hears it:

- a touch, down to the click it ends in, however late that comes, and with it any finger that joins before the first is up
- a key, until it comes up
- a turn, until the wheel has rested for 0.2 s

A finger or key that was already down when the display came up is still heard coming up, so nothing is left held.

Brightness below 100% puts a dark layer over everything (`dimOpacity` in `moments/idle.ts`); on the device the backlight should do this instead (guess: not tried). There is no such layer over the always-on display, which is dim as it is. While Settings is open the screen never goes darker than at 30%, so that the Brightness row can be read (`pageBrightness` in `settings-page/rows.ts`). The default is 100%, so the looks show as designed.

### Mascots

Thirteen characters, three versions of each, in `src/mascots/`. Each version is one file in `kinds/` holding a `MascotSpec`: its own shapes as SVG text and a few switches for the parts all mascots share (eyes, mouth, arms, headphones). `engine.ts` puts one together for a state (`idle`, `typing`, `hot`, `cheer`, `music`, `nap`), `Mascot.tsx` shows it, and `registry.ts` lists them, groups the versions into families and says which mascot belongs to which look. Their colours and movement are in `mascots.css`.

The drawings were brought over from the approved prototype as they were drawn there, so the mascots are the two exceptions to this app's rules: they are built as SVG text and set as markup (all of it written in this repo, never from outside), and `src/mascots/` may use fixed colours. Do not redraw one in JSX: change its shapes in its `kinds/` file.

`?gallery=mascots` shows them all, `&mascot=wave` one in all six states, and `&state=music&still=1` one alone. `node scripts/mascot-compare.mjs <mascot|all> [look] [dark|light]` scores each state against the prototype's drawing and must stay at 0.00%.

A state can have a variant, another way to show it (`mascots/drawAs.ts`, and the clips in `mascots/flipbook.ts`):

| State | Variant | When |
| --- | --- | --- |
| `hot` | `worried` | Nerves in place of heat: no red, no steam, the brows turned over. The small buddy wears it while Sleep or Shut down is being held |
| `hot` | `warm` | A GPU got hot: the worried face with a thin red over it, never the solid red of the drawing |
| `hot` | `tired` | After 20 seconds of that: slumped, eyes half shut, one arm fanning, moving little and slowly |
| `music` | `calm` | Music while a work phase runs: a small sway at half the pace |

A cheer settles after 6 seconds, and the buddy is idle from then on (`mascots/useSpent.ts`).

The buddy is the mascot the settings ask for (`buddyFor` in `mascots/buddy.ts`): the look's own, or a chosen character, in one of its three versions. What it is doing comes from the data (`moodOf` in `mascots/mood.ts`): it cheers when a break begins by itself, for as long as that is news, and over the summary, sweats over a GPU that is too warm (80 °C, however busy it is), types along with a model, listens to music, and watches the timer. With nothing louder going on it falls asleep once it has been left alone for a while (below). Buddies are one switch in Settings, off to begin with. On, a small buddy stands on the four screens, and the always-on display is the dimmed Buddy home (below).

PC off: `pcOn` in the data is false while the PC cannot be used. Now playing, Stats and Deck then give way to the PC-off screen (`moments/PcOff.tsx`), all on one panel, because some looks paint a bright picture behind it. `--st-gutter` is the margin at its sides. On it are the date and time, how the link stands ("Desktop is asleep or off" only when that is known, with the PC's own name) over what to do or what comes back, "Last seen 3 min ago" at the end of the date's line when `staleSec` is set, and the timer with "Press the dial to start the timer" (or resume, or pause). While the link is `connecting` they give way to a panel saying "Connecting…" instead, with the buddy awake beside the words. The Pomodoro screen stays, because the device runs the timer itself. The tabs of those three screens are dimmed, all but the tab of the screen in front, and can still be pressed. `App` hands each look's `Tabs` the list as `dim`, and the look dims the label itself, never anything that holds Liquid's glass. How is up to the look, and the words must stay readable:

| Look | A dimmed tab |
| --- | --- |
| Green Room, Aurora, Liquid | Fades, to 70%, 80% and 75% |
| Mono | Stays the quiet grey, and the tabs that still work step forward |
| Vinyl, Car Mode | Thinner and quiet, and the tabs that still work go bright |
| Bento | Thinner and fainter |
| Canvas | Thinner and fainter, and the night picture stands behind the screens that need the PC |

With the PC away the dial no longer turns the volume, a dial press starts and pauses the timer from any screen (on Pomodoro the dial works as it always does), and only the timer can be peeked at.

Nothing to show: with no track (an empty `media.title`) Now playing gives way to `moments/Empty.tsx` saying "Nothing playing" over "Start something on Desktop and it shows up here.", with the PC's own name, and a Deck with no tiles to "No tiles yet", each on one panel, with the buddy napping beside the words when Buddies is On. These two screens were not in the approved mock-ups (guess: a first design).

The PC-off panel is marked `data-panel="pc-off"`, and the empty and connecting ones `data-panel="empty"`. A look can take the panel away with `--st-panel` and `--st-panel-line`, as Mono does, or draw its own by the attribute, as Liquid does.

Movement shared by every look is in `styles/motion.css`: a screen's parts rise in one after another when it arrives (not on Liquid, whose glass cannot see through a moving parent), and a button gives a little when pressed. The volume, a hold, a peek, the timer's notices, the plain always-on display and Settings fade in, the words of a full-screen notice rise, and the rings of a changeover ripple a few times. Only transform and opacity move, an animation is never left applied after it ends, and nothing moves on a frozen page or when the system asks for less motion. At the lite effects level only the short answers are left: a press, a moment fading in, the words of a notice rising, and the beat of the always-on bar at a changeover. Movement that belongs to one look (Aurora's drifting colours, Canvas's glow round the sun or the moon, Vinyl's record turning and sliding, and the way its parts land, Liquid's light) goes in that look's own CSS under the same conditions.

With Buddies switched on, a small buddy (`moments/CornerBuddy.tsx`) sits in the bottom right corner of the four screens. `styles/buddy.css` moves it where a look has something in that corner and takes it off the screens with no free corner (guess: first placements, to be looked at).

A tap on the small buddy (the middle of it, 48 x 52 px, never the space around it) presses it flat for a moment and opens the Buddy home (`moments/BuddyHome.tsx`): the buddy, large, in a room of its own over the whole stage, and it hops as it arrives. Not on the Deck, where the small buddy can stand on a tile: it takes no taps there, and they reach the tile. Back, a dial press or a top button closes the home, and the button also shows its screen. Settings opening, the Stop question, the summary or the PC going off closes it too. A changeover only shows over it for a moment.

What stands in the room comes from what is going on (`propsFor` in `mascots/home.ts`, with tests): a desk and laptop while a model writes, a speaker while music plays, a thermometer over a hot GPU, a lamp and a drawn shade for a nap, a card with the time left while a phase runs (its bar dashed in a break), and a line saying why the PC cannot be used. The window shows the sun by day and the moon from 19:00 to 06:00, and on the floor stands one thing that belongs to the look, such as Green Room's microphone (`mascots/HomeArt.tsx`). Every 20 to 40 seconds something crosses the room in 6 seconds, a leaf or a paper plane by day and a firefly or a paper plane at night, and the buddy turns to watch it, eyes and body, first to the side it comes from and then, as it passes, to the other (`moments/usePasserBy.ts`). Awake with nothing to do for 25 seconds, it sits down, until it is touched or something happens. A tap on the big buddy gets one of three answers by turns, a hop, a giggle or a proud stretch, and it speaks. A dial turn still sets the volume, and the buddy says the level in place of the overlay.

With Buddies on, the home is also the always-on display, and there the first touch only wakes the screen. The room falls away then: on black, at low strength, are the buddy, the clock and one line for the most useful thing going on (a hot GPU, the running phase, a model writing, the track, why the PC cannot be used, in that order). What the buddy is saying takes its place, and a changeover comes before both, larger and brighter: "Break time · 5 min". Nothing in it moves by itself: the buddy is the still drawing, with no flipbook and so no canvas, and nobody passes by. Every 3 minutes all of it goes 8 to 12 px to one side, never more than 24 px from its place either way, so nothing burns into the screen (`nextDrift` in `mascots/home.ts`). The plain always-on display does not move. The dimmed home uses the look's dark colours in light mode too, because dark words and outlines would be lost on black. How the home runs on the Car Thing has not been measured (guess: light enough, as only the buddy, two rings and one passer-by ever move, and nothing at all once it is dimmed).

A screen can give the buddy a place of its own by marking one element inside `<main>`. This wins over `styles/buddy.css`, also on a screen the buddy is otherwise taken off. The buddy is always kept whole on the stage, and slides from one place to the next.

| Attribute | Value | Meaning |
| --- | --- | --- |
| `data-buddy-spot` | none needed | The buddy stands at this element. The first one that is drawn counts |
| `data-buddy-at` | `above` (the default) | On top of the element, its feet on the top edge |
| | `left`, `right` | Beside the element, its feet level with the bottom edge |
| | `top-left`, `top-right`, `bottom-left`, `bottom-right` | Inside that corner of the element |
| `data-buddy-shift` | 0 to 1, 0.5 if left out | For `above` only: how far along the element's width it stands. Give it the share of the phase gone and the buddy walks along the progress bar |
| `data-buddy-quiet` | none needed | The buddy stands here but says nothing. No look uses it yet |

`mascots/spot.ts` holds the sums, with tests, and `moments/useBuddyPlace.ts` does the measuring. The buddy is 76 px square, and the middle of it takes a tap, so a spot must not put it over anything that can be pressed. It never stands higher than the foot of the tabs, 52 px down. On top of an element that is wide enough, its body never hangs past either end. When its spot goes away and the screen stays, it keeps its place for 3 seconds, to be seen reacting: on the Deck that is a tile being run again.

The buddy reacts to what your hand does. It leans the way the dial turns for 0.4 s. It looks worried (the variant above) while Sleep or Shut down is being held. In those two moments it comes out on top of the overlay. Where its square would cover what the overlay shows (an element marked `data-overlay-box`: the volume panel, the hold card), it hops aside for as long: onto the top edge of the hold card or beside it, or to the left of the volume panel. For a hold it comes even to a screen that has no place for it. If it fits there no better, it stays underneath. `moments/aboveOverlay.ts` and `overlaySpots` in `mascots/spot.ts` hold the sums, with tests. Tapped in its home, it also says the next of a few friendly lines (`PET_LINES` in `mascots/says.ts`).

The small buddy's bubble is measured, out of sight, before it shows (`mascots/SpeechBubble.tsx`, with the sums in `bubbleSpot` in `mascots/spot.ts`). It goes to the buddy's left when the buddy is more than 270 px from the left edge of the stage, and otherwise to its right, then to the other side, then over its head, on one line of up to 260 px or on two of up to 170 px. It never covers a control, the track bar or an overlay's card, covers words only when every place does, and is left out where no place is free. A line that a newer one took the place of does not come back, and a change of mood ends the one that was up (`mascots/useLine.ts`).

The corner buddy also notices you and speaks up. It hops once when a press, a turn or a touch wakes it. For a moment worth a glance it says one short line in a bubble for 4.5 seconds (`sayAbout` in `mascots/says.ts`): the PC going to sleep (only when `link` is `off`) or coming back; "Nice work!" when a break begins by itself, "Break's over" when work does, "Well done!" at the summary; a GPU getting hot or cooling; a model starting or finishing; "Let's focus" when the person starts, resumes or skips to a work phase; "5 minutes left" on a phase that was longer; a new track. It says one thing at a time, the first of these that applies. A line ends early when the timer changes its state or its phase, so "Let's focus" never hangs over a break. While the PC is away only the lines about the timer are said. A new track is not said on Now playing, where the title is on the screen already. On the Deck it says nothing while the PC is on, because the bubble would cover a tile. Nobody talks in their sleep: a napping buddy is awake while it speaks and for 2 seconds after (`mascots/useTalkingMood.ts`).

When the PC goes, the small buddy says goodbye: it stays where it is for 4 seconds (`leaving`, `LEAVE_MS` in `moments/CornerBuddy.tsx`), yawns, falls asleep and fades away. It takes no taps meanwhile.

While a work phase runs, the buddy keeps its moves small (`calm`): the small sway to music, and awake no antic but a stretch now and then.

`restlessness()` in `mascots/mood.ts`, with tests, says when a buddy with nothing louder going on sleeps, and `app/useBuddy.ts` asks it twice a second. It stays awake for 4 minutes after the last press, turn or touch, then naps, and every 4 minutes it stirs: awake for 20 seconds, and off again. `?drowsy=` changes the first wait only. A frozen page shows the mood as it is.

A reaction is one short movement about something that just happened. `reactionFor` in `mascots/reactions.ts`, with tests, compares the data with the data a moment ago, and `useReaction` hands the answer to the small buddy and to the one in the Buddy home. One at a time, the first of these that applies:

| Reaction | When |
| --- | --- |
| `flinch` | A tile failed |
| `fan` | A GPU got too warm. It looks worried while it fans itself |
| `nod` | A tile worked |
| `stand` | The timer started or went on, or a work phase began |
| `lean-in` | A model started to write |
| `bounce` | Another track plays |

As the PC goes or comes back only `stand` can happen, because everything else changes at once then.

One thing at a time moves the mascot as a whole, the first of these that applies:

1. A touch: a hop, and in the Buddy home a giggle or a proud stretch by turns. Another one starts at once (`mascots/useHop.ts`).
2. A reaction. A touch ends it for good, and one that comes during a touch waits for it (`mascots/useReact.ts`).
3. The squash as its mood changes. The drawing changes at the bottom of it (`mascots/useSwap.ts`).
4. An antic.
5. The movement of its state.

Antics are the little things a calm buddy does by itself (`mascots/antics.ts`). One plays at random every 12 to 30 seconds, never the same one twice in a row, on any `Mascot` given `antics`, which the small buddy and the one in the Buddy home are, except while they speak, while the small one is on top of an overlay or says goodbye, and while the one in the home sits or watches something go by. One that wakes by itself stretches at once. A touch, a reaction or a change of mood ends one at once.

| State | Antics |
| --- | --- |
| `idle` | `wiggle`, `spin`, `stretch-up`, `squash`, `hop-twice`, `look-around`, `walk` |
| `nap` | `nod`, `dip`, `roll-over`, `snore-puff`, `twitch` |
| `music` | `big-bounce`, `shimmy`, `twirl` |

The other states have none. `spin` and `twirl` turn the picture about like a coin, so only the record does them, in all its versions: any other character would turn into a line. A walk goes towards the middle of the stage. The small buddy goes 34 px at most and stops before it would cover a word or a control, or leave what it stands on (`roomToWalk` in `mascots/spot.ts`). With less than 14 px free it does something else. Each antic moves the whole mascot as one piece, with a transform on its wrapper (`mascots/antics.css`), because moving parts inside the drawing is what cost the Car Thing its memory. None play on a frozen page or for someone who has asked for less motion.

On the Car Thing (the lite effects level) nothing inside a mascot moves: drawn that way, one moving mascot cost 30 to 70 MB there. The mascot moves as one piece instead, bobbing, swaying, jumping or shaking with its state.

The flipbook is how a mascot still blinks, looks about and moves its arms there. For a mascot, a state (or its variant) and a size, 16 or 24 poses are drawn once, side by side, into one wide picture, and the picture slides behind a window one frame wide (whole frames, on a transform), so nothing is drawn again while it plays. It is used at the lite effects level only, and never on a `still` mascot, on a frozen page or for someone who has asked for less motion. Until it is ready, or if it cannot be made, the drawing shows and moves as one piece as above. Touches, reactions, antics, the squash and the lean play on top of it.

- The clips, one for each state, are lists of parts and where each part is at which frame, in `mascots/flipbook.ts`. Change a movement there. A mascot without a part is not affected by it, and `idle` must start at rest. `flipbook.test.ts` checks both the limit of 24 frames and that every part named exists.
- Most clips go round and round. `idle` and `nap` are played from a random playlist instead (`playlist` in `flipbook.ts`), so nothing comes round on a beat. Idle is 12 frames of breathing and 12 poses to cut to: it breathes for 3 to 7 seconds, then blinks, sometimes twice, or looks to one side for 1 to 2 seconds. Asleep, each breath takes its own time. While there is something to look at (the dial turning, a passer-by) an idle buddy keeps its eyes to that side.
- Asleep on the flipbook, one "z" at a time rises beside the head, a small piece of its own (`mascots/mascots.css`). The three in the drawing are left out of the strip, because they are too small to read on the small buddy.
- Faces: a short moment also has a face of its own, held in place of the clip (`FACES` in `flipbook.ts`). A giggle and a tile that worked are `happy`, a proud stretch is a `wink`, a tile that failed a `wince`, another track `surprised`, the timer starting `focused`. A `yawn` comes before a nap (1.6 seconds, `mascots/useYawn.ts`), with the stretch it wakes with, and in the goodbye. A cheer and the worry over a hold are faces already and get none.
- The faces are seven more frames, made the first time one is asked for and put beside the clip on its canvas. Their pixels go 30 seconds after the last one was shown. Only a mascot of up to 100 px has them. A bigger one makes do with the shut eyes of its own idle clip, for the happy, wink, wince and yawn faces.
- A mascot over 100 px (the Buddy home, the timer's full-screen notices, Settings, the empty screens) has a cheaper strip: down to half the pixels each way, stretched by the page, but never under 132 px a frame, and 16 frames in place of 24 for music and the cheer.
- `mascots/useFlipbook.ts` draws the mascot once out of sight on the stage, copies the colours each part ended up with into the strip (a picture cannot see the page's CSS), and paints the strip to a canvas. A canvas and not an `<img>` of the SVG: without a graphics chip the browser drew the SVG again at every step. Blurs are left out as they are elsewhere at this level, a few faint lines stand in for the glow of lava, and words use the system's font.
- The six strips used last are kept as text, about 25 to 125 KB each. The pixels exist only while a mascot is on show. By the sums (width x height x 4 bytes) that is about 0.9 MB for the 76 px buddy at 24 frames, 1.1 MB with its faces, and 2 MB for one of 230 px. Chrome keeps several copies of a canvas, so the real cost is a few times that. None of this has been measured on the Car Thing since the strips were made smaller (guess). With six on show at once, any more move as one piece.
- When the mood changes, the next strip is made ready as text while the old one still shows.
- In the Buddy home at the lite level the rings of the speaker move in steps, eight a second, because smooth ones had the whole room drawn 60 times a second.

### The Settings page

`settings-page/model.ts` is how the page behaves, as a pure function with tests: a list of rows; a row of two choices (Mode, Buddies) switches on one press or tap; another short row changes in place as the dial turns and applies at once; a long row (Look, Buddy) opens its own page of choices and changes only on a press. `rows.ts` says which rows there are and how they map to `Settings`. `SettingsPage.tsx` only draws the state and reports touches. While the page is open the dial belongs to it. The rows are Look, Mode, Buddies, Buddy, Buddy version, Always-on, Brightness and Reset settings. The effects level has no row, only its switch in the address.

- A press keeps a choice, and a hold of the dial counts as a press. What the dial changed in place is a try: the hardware Back undoes it. What a finger changed is meant: it is kept at once, and no Back undoes it. From the list Back closes the page.
- The Back button at the top left of the page leaves the open row, or closes the page from the list, and undoes nothing.
- The settings button and the top buttons close the page at once, from anywhere. A row being changed in place keeps what it shows. A changeover of the timer shows over the page for a moment and leaves it open; a press of the dial or Back is then about the notice.
- By touch, a tap opens a row. In a row being changed in place two buttons change it, ‹ and › for a row that goes round and − and + for Brightness, which stops at its ends, and Done closes it. A tap on its name closes it too, and so does a tap on another row. All of these keep the change.
- The list is longer than its window, which shows six whole rows and a strip of the next one under a veil with an arrow. It scrolls only as far as it must to keep the selected row in view with one more row on either side (`scrollFor` in `model.ts`). A finger can scroll it too, and it always comes to rest with a whole row at the top. A turn of the dial only moves the selection, and brings it back into view. At either end the list gives a little and comes back.
- The card beside the list describes the row the dial is on: its name, what it stands at, one sentence on what it does (`about` in `rows.ts`), and a line saying what a press, a turn and Back do right now (`helpLine`). The Look row has a small picture of the look, and the three buddy rows the buddy.
- Reset settings asks first: the first press or tap turns the row into "Reset them all?" with Reset and Cancel, and only a second press, or a tap on Reset, does it. The second press counts only once the question has stood for 0.5 s (`CONFIRM_AFTER_MS`), so a double press never resets anything. Back, a turn, or a second tap on the row is a no. It puts every row above it back to the defaults in `settings.ts`, and keeps the screen, the effects level and the timer's two lengths. When there is nothing to reset the row says "All default".
- A page of choices shows eight cards at a time. With more than that, as Buddy has, two buttons under the cards go to the previous or next group, and the dial goes through them all.
- Each look is shown by `LookPreview.tsx`, on the Look page and on the card beside the list: its Now playing, or for Mono its timer, boiled down to the few shapes that make it that look, in its own colours and type and in the mode that is on. Its background is the look's `--st-wash`, or `--st-preview-bg` where a look sets one, because its real background is a component or is there only on some screens. A new look needs a drawing there. The cards on the Buddy page show the character, and beside them the one the dial points at stands large, with its name and version. With Buddies off it says there how to switch them on, the buddy on the card beside the list is faded, and the sentence under it says that you will not see it yet.
- The page fades in while its parts rise, and fades out when it closes, taking no touches meanwhile. On a frozen page, and for someone who has asked for less motion, it comes and goes at once.

## The token contract

Set by every look in `looks/<id>/tokens.css` on `[data-look="<id>"]`, with a second block for `[data-mode="light"]`. A look sets the tokens its own screens use; it does not have to set another look's. A shared component that reads a token the look does not set draws nothing there, so a look that reuses `MiniPlayer`, `DeckTile` or `CoverArt` must set their tokens too. Use them through Tailwind only.

| Token | Tailwind | Meaning |
| --- | --- | --- |
| `--st-fg` | `text-fg`, `bg-fg/8` | Text colour, as `r g b` |
| `--st-bk` | `bg-bk` | Screen background, as `r g b` |
| `--st-room` | `bg-room`, `text-room`, `fill-room`, `stroke-room` | The walls of the Buddy home, as `r g b`, and whatever there is drawn in the wall's colour. A look that leaves it out gets `--st-bk`. Canvas and Liquid set it |
| `--st-home-lights` | none: `looks/liquid/glass.css` applies it | Liquid: the wallpaper's soft lights on the walls of the Buddy home, which covers the wallpaper. Not on the always-on display |
| `--st-gutter` | `left-[var(--st-gutter,32px)]` | The margin at the sides of the PC-off panel. Left out, it is 32 px. Mono sets 48 and Bento 24 |
| `--st-panel`, `--st-panel-line` | `bg-[color:var(--st-panel,var(--st-surf))]`, `border-[color:var(--st-panel-line,var(--st-line))]` | The fill and the border of the PC-off, empty and connecting panels. Left out, they are `--st-surf` and `--st-line`. Mono makes both transparent |
| `--st-preview-bg` | none: `LookPreview` applies it | What a look's small picture in Settings paints behind its tiny screen, as a CSS `background` laid out at 800x480. Left out, it is the look's `--st-wash`. Green Room, Aurora, Car Mode and Liquid set it |
| `--st-shade` | `shadow-shade/55` | What shadows are made of: black in dark, white in light, as `r g b` |
| `--st-acc` | `bg-acc`, `text-acc` | The look's accent |
| `--st-ink` | `text-ink` | Text on top of the accent |
| `--st-surf`, `--st-line` | `bg-surface`, `border-line` | A panel and its border |
| `--st-card`, `--st-card-shadow` | `bg-card`, `shadow-card` | Green Room and Bento: a flat list card, and its whole shadow (none in dark, a lift in light) |
| `--st-chip` | `bg-chip` | The fill of a quiet pill or chip |
| `--st-off` | `bg-off` | Green Room, Car Mode and Liquid: the dot that means an engine is not running |
| `--st-mini`, `--st-mini-shadow` | `bg-mini`, `shadow-mini` | The mini player bar and its whole shadow (offset, blur and colour) |
| `--st-tile`, `--st-tile-shadow` | `bg-tile`, `shadow-tile` | Green Room: a deck tile or a page chip, and its whole shadow (none in dark, a lift in light) |
| `--st-tile-ink` | `text-tile-ink` | The glyph drawn on a tile's gradient square, and on Car Mode, which paints whole tiles, its words too |
| `--st-tile-1` to `--st-tile-8` | none: `gradientOf()` in `DeckTile.tsx` and the Decks of Aurora and Bento apply them | The eight gradients of the Deck's tiles, in tile order: of the icon squares, or on Car Mode of the whole tiles |
| `--st-tile-1-ink` to `--st-tile-8-ink` | `text-tile-1-ink` … `text-tile-8-ink` | Bento: the colour of the glyph on each tile's tinted square, in tile order |
| `--st-wash` | none: `Stage` applies it | A background image for the whole screen, or `none`. A look may set it per screen with `[data-screen="now"]` |
| `--st-cover` | none: `CoverArt` applies it | The cover art of what is playing, drawn as gradients, or `none`. When the data has `media.art` (the core's `/art/<key>`, which only a link to a core gives), `CoverArt` lays the player's picture over it, fitted to the square, and the drawn one shows only if the picture does not load. The picture is fetched from the core the page talks to (`coverUrl()` in `data/media.ts`). The colour around a real cover follows it in the looks whose screen is lit by the cover, see `--st-art` |
| `--st-art` | none: set on the stage by the app, read by a look's tokens as `rgb(var(--st-art, <its own colour>) / <alpha>)` | The colour of the cover that plays, as `r g b`, with `data-art-tint` on the stage beside it. `app/useCoverTint.ts` draws the cover 16 px small and `coverTint()` in `data/tint.ts` picks the colour: vivid pixels count most, black and white hardly, and the result is brought to one brightness so a look can darken or pale it. It is there only with a real cover on a PC that is on; without it every look keeps its own colours, so the pictures of the stand-in do not change. Every look with colour uses it on Now playing: Green Room's wash, Car Mode's glow and cover shadow, the light of Aurora's sky behind the cover (`--st-blob-1`), the disc and the soft light behind the cover in Liquid's wallpaper (`--st-art-disc`, `--st-art-light`), the light on Vinyl's wall and a glow behind Bento's cards (both `--st-wash`). Canvas, whose picture is the cover, paints the whole screen with the cover itself: the stage also carries `--st-art-url`, and Canvas's wash is that under its shade, fitted to the screen (a small cover is enlarged and looks soft). Mono has no cover and no colour, and stays so. The change is at once, not faded |
| `--st-disc` | none: Vinyl's Now playing and `LookPreview` apply it, and on Canvas it is part of `--st-wash` | Vinyl: the record behind the cover. Canvas: the sun or the moon in the picture, lower and larger in a break on Pomodoro, which is left out behind the PC-off panel and "Nothing playing" |
| `--st-disc-light` | none: part of Canvas's `--st-disc` | Canvas: how bright the sun or the moon is: 1, and 0.3 on Pomodoro while the timer is paused |
| `--st-disc-sheen`, `--st-disc-shadow`, `--st-sleeve-shadow` | none: Vinyl's Now playing applies them | Vinyl: the light on the record, and the whole shadows of the record and of the sleeve |
| `--st-cover-shadow` | `shadow-[var(--st-cover-shadow)]` | Green Room's Now playing: the cover's whole shadow |
| `--st-cover-glow` | none: Car Mode's Now playing applies it | Car Mode: the warm glow behind the cover, there only while there is a cover |
| `--st-art-shadow` | `shadow-art` | Aurora's, Car Mode's and Liquid's Now playing: the cover's whole shadow — its lift, and the light along its top edge |
| `--st-play-shadow` | `shadow-play` | Aurora's Now playing and Pomodoro: the glow under the main button, in the button's own colour |
| `--st-dial-ticks`, `--st-dial-sweep-mask` | none: Vinyl's Pomodoro applies them | The timer dial: its ticks, and the mask that keeps the accent sweep on the rim. The sweep itself is built by the screen from the share of the phase gone |
| `--st-dial-rest` | none: Vinyl's Pomodoro applies it | The face of the timer dial in a break: warm, with grooves near the rim |
| `--st-sub` | `text-sub` | Secondary text |
| `--st-faint` | `text-faint` | Text dimmer than secondary, such as a tab that is not the current one |
| `--st-meta`, `--st-clock` | `text-meta`, `text-clock` | Liquid's Now playing: the app-and-device label above the title, and the track clock (a near-black in light, where the prototype dims these differently to its own text colour) |
| `--st-caption` | `text-caption` | Liquid's Stats: the one line under a gauge's figure — the plain colour at 82%, which is a different near-black in light from `--st-meta`'s |
| `--st-knob-a`, `--st-knob-b` | none: they are part of `--st-knob-face` | Vinyl: the two ends of the gradient on a round knob |
| `--st-knob-face` | none: Vinyl's Deck and Pomodoro apply it | A round knob's face, as one gradient |
| `--st-knob-shadow`, `--st-knob-ok-shadow` | `shadow-knob`, `shadow-knob-ok` | A round knob's whole shadow, and the whole shadow it takes once it has run |
| `--st-track-knob`, `--st-track-knob-shadow` | `shadow-track-knob`; the face: none, `ProgressBar` applies it | Liquid's track bar: the chunky `knob="big"` handle's gradient face, and its whole shadow (a lift and a pale ring) |
| Liquid's glass | the class `lg` (and `lg on` for a filled one), from `looks/liquid/glass.css` | Liquid: glass that bends what is behind it, with a bright rim and a highlight. It needs pseudo-elements and an SVG filter, so it is a class the look owns, not tokens. Only the rich level has a `backdrop-filter`. At lite no pane has one, because a blur is slow on the device: every pane is a clear tint with the same rim and shine, and the two marked `lg-blur`, the tab bar and the timer's lens, take a denser tint. `lg-lens` bends the hardest, for the timer. `lg-small` is for a low pane, whose shine would lie behind its words: a deeper tint and less shine. `lg-deep` is for a tile that failed, whose amber words need a deeper blue. `lg-rest` is for the timer in a break: sea-green glass (`--st-rest-glass`). `lg-picked` is for the timer's preset that is in use: its rim is lit all the way round in the accent, at the same size. Never put `lg` inside an element that is animated or has `overflow-hidden`, a `transform` or a `filter`: that cuts the glass off from the picture behind it |
| `--st-text-shadow` | `[text-shadow:var(--st-text-shadow)]` | Liquid: the soft shadow under words set straight on the wallpaper; `none` in light |
| `--st-wallpaper`, `--st-veil` | none: Liquid's `Backdrop` applies them | Liquid: the picture behind the glass, and the layer over it that makes it pale in light mode |
| `--st-lift` | `[box-shadow:var(--st-lift)]` | Liquid: the whole shadow under its main button |
| `--st-rest-glass` | none: `looks/liquid/glass.css` applies it | Liquid's Pomodoro: the sea-green tint of the glass in a break, as `r g b` |
| `--st-tab-text` | `text-(--st-tab-text)` | Liquid: a tab that is not the current one. Its text shadow is `--st-tab-shadow`, a name Bento uses for a box shadow |
| `--st-glass`, `--st-glass-line`, `--st-glass-shadow` | `style={{ backgroundImage: "var(--st-glass)" }}`, `border-glass-line`, `shadow-glass` | Aurora: a glass panel (its fill is a gradient, so it is applied as an image), its edge and its whole shadow. Pair with `backdrop-blur-[24px]` |
| `--st-control-line` | `border-control-line` | Aurora: the edge of a round control button next to the play button (its fill is `--st-chip`) |
| `--st-ring-track`, `--st-ring-sweep-a`, `--st-ring-sweep-b` | none: Aurora's Pomodoro applies them | Aurora's Pomodoro ring: the track under the sweep, and the two ends of the sweep's gradient (the same colour twice in light mode, where the sweep is flat) |
| `--st-ring-rest` | none: Aurora's Pomodoro applies it | Aurora's Pomodoro: the teal of the ring's beads in a break, and of the mark on the break's card |
| `--st-preset-on`, `--st-preset-on-line` | `style={{ backgroundImage: "var(--st-preset-on)" }}`, `border-(color:--st-preset-on-line)` | Aurora's Pomodoro: the fill of the preset that is in use, glass lit from within in the ring's violet over a shade that keeps its words readable, and its edge. Light mode has its own two |
| `--st-tabs-bg`, `--st-tabs-line`, `--st-tabs-shadow`, `--st-tab-on`, `--st-tab-on-shadow` | used by Aurora's `Tabs` | Aurora: the pill that holds the tabs, and the current tab on it |
| `--st-blob-1` to `--st-blob-3` | `bg-blob-1` … | Aurora: the three blurred lights behind every screen, drawn by its `Backdrop` (`data-aurora-light`), at lite as plain gradients; a look may set them per screen. In a break on Pomodoro they are sea colours |
| `--st-blob-opacity`, `--st-blob-3-opacity` | `opacity-(--st-blob-opacity)`, `opacity-(--st-blob-3-opacity)` | Aurora: how strong the first two of those lights are, and the third |
| `--st-words-scrim`, `--st-ring-well`, `--st-control-scrim` | `bg-(image:--st-control-scrim)` for the last; the others: none, the screens apply them | Aurora: what keeps words readable over the lights: a shade under words on the open sky, the inside of the timer ring, and a shade in each round control, in Start while a length is open, and under the words below the Deck |
| `--st-hint-scrim` | `bg-(image:--st-hint-scrim)` | Aurora's Pomodoro: the pill under the hint, which stands on the open sky |
| `--st-run`, `--st-run-ink` | `bg-run`, `text-run-ink` | Aurora: the chip saying what a running engine is doing on Stats, the check on a tile that worked on the Deck, and their ink. Both stay the same colour in light mode |
| `--st-gauge-1a` to `--st-gauge-4b` | none: Aurora's Stats applies them | Aurora's Stats: the two ends of each of the four gauge arcs, in gauge order; the track under them is `--st-ring-track` |
| `--st-blobi-shadow` | `shadow-blobi` | Aurora's Deck: the whole shadow of a tile's gradient square (a light top edge and a lift, which turns pale in light mode) |
| `--st-frost`, `--st-frost-line` | `bg-frost`, `border-frost-line` | Canvas: a frosted panel over the picture and its edge. Pair with `backdrop-blur-[20px]` |
| `--st-frost-open` | `bg-(--st-frost-open)` | Canvas's Pomodoro: the panel of the length that is open, and of one while it is pressed |
| `--st-scrim` | none: part of Canvas's `--st-wash` | Canvas: the shade over the picture that keeps words readable |
| `--st-glow`, `--st-glow-at` | none: `looks/canvas/motion.css` applies them | Canvas: the colour of the light that drifts round the sun or the moon, and where its middle is |
| `--st-spark`, `--st-hot-bar` | `bg-spark`, `text-spark`, `bg-hot-bar` | Canvas's Stats: the mint of its wide sparkline and of a running engine's dot, and the amber bar of a GPU that is busy. Light mode has a deeper one of each |
| `--st-title-shadow` | `text-shadow-title` | Canvas: the whole text-shadow glow under Now playing's big title, and under the plan and the phase's name on Pomodoro |
| `--st-num-shadow` | `text-shadow-num` | Canvas: the whole text-shadow glow under Pomodoro's big time |
| `--st-done`, `--st-done-ink` | `bg-done`, `text-done-ink` | Canvas's Deck: the mint disc marking a tile that has run, and the check drawn on it. Both stay the same colour in light mode |
| `--st-tab`, `--st-tab-shadow`, `--st-ok` | `bg-tab`, `shadow-tab`, `bg-ok` | Bento: the card under the current tab and its whole shadow. `--st-ok` is the colour of something that is on or done, on Bento, Canvas's tabs and Car Mode's Deck |
| `--st-idle` | `bg-idle` | Bento: the dot of something at rest: an engine that is not running, a live stream that is paused |
| `--st-card-wash` | `bg-(--st-card-wash)` | Bento's Pomodoro: a card with a wash of the accent, for the length that is open and for the time in a break |
| `--st-track`, `--st-control`, `--st-rule`, `--st-soft` | `bg-track`, `text-control`, `border-rule`, `text-soft` | Greys in place of fills: the empty part of a bar and the transport icons or edges of controls (Mono, Car Mode), the hairlines (also Vinyl), a tile's name and quiet words (Mono, Bento) |
| `--st-warn`, `--st-bad` | `text-warn`, `text-bad` | Warning and danger |
| `--st-done-bg`, `--st-done-fg` | `bg-done-bg`, `text-done-fg`, `border-done-fg` | The changeover notice and the summary: their background, and everything drawn on it. Left out, they are the accent and its ink |
| `--st-frame` | `stroke-frame` | The line round the screen while a phase runs. Left out, it is the accent. Aurora, Car Mode and Liquid set it: Liquid's is a green, so that it does not read as a second white rim beside the tab bar's |
| `--st-display-weight` | `font-display` | The weight of the huge words and figures in the volume, the timer's full-screen notices, PC-off and the empty moments. Left out, it is 800. Mono sets 300 |
| `--st-gauge`, `--st-hot` | `stroke-gauge`, `stroke-hot` | Vinyl's Stats gauges: the arc's colour, and the soft yellow the arc of a busy GPU takes. Busy is not hot, so it is no alarm. Light mode deepens both |
| `--st-run-dot`, `--st-run-dot-shadow` | `bg-run-dot`, `shadow-run-dot` | Liquid's Stats: the dot of a running engine, and the glow that goes round it (light mode has a deeper green) |
| `--st-gauge-track`, `--st-gauge-sweep`, `--st-gauge-sweep-hot` | none: Liquid's Stats applies them | Liquid's Stats gauges: the track under the arc, the arc's colour, and the amber the arc of a busy GPU takes (light mode has its own three) |
| `--st-rad` | `rounded-look` | A panel's corner radius |
| `--st-buddy-right`, `--st-buddy-bottom`, `--st-buddy-display` | none: `moments/useBuddyPlace.ts` reads them | Where the small buddy sits when the screen marks no spot: its gaps from the right and bottom edges, and `none` to take it off. Set in `styles/buddy.css`, not in a look's tokens |
| `--st-font` | `font-look` | The look's typeface |

The tokens of the full-screen notices, the frame and the display weight are the ones a look may leave out, with `--st-room`, `--st-gutter`, `--st-panel`, `--st-panel-line` and `--st-preview-bg`: they fall back to the value named in the table.

A colour that only one look uses goes in that look's CSS file as a new `--st-…` token, with a line added to this table. Components do not hold hex colours, and `npm run rules` checks it. The one exception is `src/mascots/`, see Mascots.

## Tickets

The owner chose to keep this front end's tickets as small files in `tickets/` on this branch, with one GitHub issue for the whole front end, instead of one issue per ticket. Branches are named `feat/ui-<ticket>`.

## Commands

Run these in `ui/`.

- `npm install`, once
- `npm run dev`, then open `http://localhost:5199/?look=green-room&screen=now&mode=dark`
- `npm run check`: `npm run typecheck`, `npm test`, `npm run rules` and `npm run build`, one after another. It must pass before a pull request. CI runs all but the rules
- `npm run rules`: reads the source for breaks of this file's rules: hex colours outside a look's `tokens.css`, text under 14 px, movement of anything but transform and opacity, something around a Liquid `lg` that cuts the glass off, and a CSS file nothing imports. A line that must break one says why, on it or on the line before, in a comment: `rules-ok: <reason>`
- `npm run contrast -- <look|all> [dark|light]`: with the UI running, measures every text on the four screens and Settings as the browser draws it, and prints those under the WCAG limit (4.5:1, or 3:1 for large text). `--with "pomo=setup&open=work"` adds switches to the address
- `npm run check:pictures`: with the UI running, compares every screen and moment with the 144 recorded pictures in `baseline/`, and fails when more than 0.10% of a picture differs. After a change that was meant, `node scripts/baseline.mjs --update <look> <screen>` records one screen again, and `node scripts/baseline.mjs record` all of them. The pictures are of the rich level with Buddies off, and those with the timer in them were recorded again after its redesign. The timer's setup screen, where the presets are, has its own pair of pictures (`pomodoro-setup`). See [`baseline/README.md`](baseline/README.md)
- Tests run without a page. One that needs a page is named `*.dom.test.tsx` and asks for jsdom in its first line, `// @vitest-environment jsdom`, so the others stay fast. jsdom lays nothing out, so sizes and places are not tested there
- `node scripts/compare.mjs <look> <screen> [dark|light]`: screenshots the running UI and scores it against the prototype. It prints the share of pixels that differ, where they are, and every piece of text with its place, size and colour, and writes pictures to `.compare/`.
- `node scripts/reference.mjs <look>`: cuts a look out of the prototype again, after `scripts/looks.mjs` gains the look.

## Dependencies, and why

| Package | Why |
| --- | --- |
| `react`, `react-dom` | The component model the owner chose, as Nocturne UI uses. |
| `vite`, `@vitejs/plugin-react` | Dev server and build. |
| `tailwindcss`, `@tailwindcss/vite` | Styling, chosen by the owner. Version 4: configured in CSS, no config file. |
| `typescript`, `@types/react`, `@types/react-dom` | Type checking, so mistakes are caught before review. |
| `vitest` | Unit tests. |
| `jsdom`, `@testing-library/react`, `@testing-library/dom` | A page for the tests named `*.dom.test.tsx`, which check what needs real events and real drawing: holds, waking, the timer by the dial and by touch, scrubbing, the error boundary, the mascot's hop and squash. The second needs the third. Development only. |
| `@fontsource-variable/figtree`, `@fontsource-variable/manrope` | The two typefaces the looks use, as files in the build, so nothing loads from the network. SIL Open Font License. |
| `pngjs`, `pixelmatch` | Read and compare screenshots in `scripts/compare.mjs`. Development only. |

A new dependency needs a line here saying why.

## Not verified yet

- Pages of this app have been loaded on the Car Thing through its browser's debug port, and the memory left was measured, for builds up to the second wave of this work: three pages left 106 to 116 MB available. Before that a Pomodoro page left about 122 MB, and a page with several mascots whose parts moved inside the drawing locked the device. Of what was built since, only the pages of the new timer have been loaded there: a break screen with the buddy left about 146 MB available. The rest of the app is expected to run unchanged in its browser (guess).
- Real dial turns, button presses, touches and swipes have not been tried with this app on the device (guess: they arrive as described under The dial and the buttons).
- Holding a tile, waking the screen, dragging along the track bar, setting the timer's lengths and answering its notices are covered by the jsdom tests. They are expected to work the same with the device's touch screen, dial and buttons (guess).
- `reference/prototype.html` loads its fonts from Google Fonts, so `scripts/reference.mjs` needs the network to redraw the pictures. The app itself bundles its fonts.

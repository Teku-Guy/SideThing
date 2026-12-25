# ui: the Side Thing front end (in progress)

The new front end, built on the branch `feat/frontend-ui`. It will replace `device/ui` once it is finished; until then `device/ui` is the one that runs on the device and this folder does not touch it.

## Contents

| Section | What it answers |
| --- | --- |
| [What it is](#what-it-is) | What this app is, in three lines |
| [What it must not do](#what-it-must-not-do) | The hard rules: licence, network, data, sizes, movement |
| [Layout](#layout) | Which file holds what |
| [Data and controls](#data-and-controls) | How data and actions reach a screen, what "not known" looks like, the stand-in |
| [The link to the PC](#the-link-to-the-pc) | What shows when the PC is off, not reached, not paired or silent |
| [Switches in the address](#switches-in-the-address) | Every `?switch=` of the page |
| [The dial and the buttons](#the-dial-and-the-buttons) | What each control does on each screen, highlights, setting the timer, undo |
| [Shared components](#shared-components) | The pieces any look may use, and their props |
| [Where the looks differ](#where-the-looks-differ) | Tabs, Deck pages, busy and hot, and what only one look does |
| [Moments](#moments) | What shows over the screens: volume, hold, block done, peek, timer frame, always-on |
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
    settings.ts           look, mode, effects, screen: from the address, then saved in the browser
    styles/app.css        Tailwind and the token contract
    looks/ids.ts          the list of looks (no components, so anything may import it)
    looks/registry.ts     each look's parts, by id
    looks/<id>/           one look: tokens.css, Tabs.tsx and its four screens
    looks/barWidths.ts    how wide the bars of a row of blocks are (Canvas, Car Mode)
    looks/buddyWalk.ts    where the fill of a row of bars or of a round dial ends, for the buddy
    components/           pieces any look may use: Stage, Icon, ProgressBar, MiniPlayer, ...
    components/lines.ts   lines that need the data and the dial: why the PC is away, the timer's hint, the volume
    data/types.ts         what the screens show
    data/sample.ts        made-up data, the same values as the prototype
    data/                 formatting, sums, clock times and wording shared by every look, with tests. See data/README.md
    state/actions.ts      everything a screen can ask for (play, seek, skip a block, run a tile, ...)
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
    moments/              what shows over or in place of a screen: volume, hold, peek, block done, PC off, always-on, buddy. Fade.tsx lets the small ones fade out
    mascots/              the 39 mascots: engine, one file per version in kinds/, registry, gallery
    settings-page/        the Settings page: model.ts (behaviour), rows.ts (which rows), SettingsPage.tsx (the view), LookPreview.tsx (each look in small)
  reference/
    prototype.html        the approved mock-up, whole. Do not edit it.
    <look>/               that look cut into small files: a picture, the markup and the CSS per screen
  scripts/                screenshot, compare, contrast and rule checks
  baseline/               120 recorded pictures of the screens and moments, see its README
  tickets/                one small file per piece of work
```

Looks are not colour swaps. Each look lays the same data out its own way, so each has its own tab bar and four screens in `looks/<id>/`. What they share is the data, the helpers in `data/`, and the components. A piece first written for one look moves to `components/` when a second look needs it.

## Data and controls

- Every screen is handed all the data (`media`, `pomodoro`, `stats`, `deck`) and an `actions` object, and takes what it shows. It also gets `focus` (what the dial has selected, and what it can undo), `pcOn` (false while the PC cannot be used, for whatever reason, which matters on Pomodoro, the one screen that stays), `link`, `linkReason` and `staleSec` (see The link to the PC), and `open(screen)`, which goes to another screen (`ScreenProps` in `looks/registry.ts`). A look may put a little of another screen on each one: Bento's small cards and Green Room's mini player open the screen they are about. Its buttons call `actions.togglePlay()`, `actions.runTile(id)` and so on. A screen never changes data itself and keeps none of its own.
- A screen is drawn again only when something it reads has changed (`Screen` in `app/Body.tsx`). It notes which props a screen takes, so take only what you show. A screen is not drawn at all while something that fills the stage covers it: Settings, the block-done screen, the Buddy home and the always-on display. It stays for the first 0.25 s, while the cover fades in.
- Formatting, sums and wording come from the helpers in `src/data/`, so all eight looks say the same thing. [`src/data/README.md`](src/data/README.md) lists them. Do not write a second version in a look.
- Data comes in by one door, `normalise()` in `state/normalise.ts`. It takes anything at all and gives back complete, valid data: every list is a list, every text a text, every number finite and inside its range. What the machine measures (loads, gigabytes, watts, threads: the type `Reading`) is `undefined` when it is missing or makes no sense, never a false 0, and the helpers write "–" for it. A temperature or token rate that is not known is left out. A volume that nobody reported is 0 with `volumeKnown: false`: write it with `volumeText()`, which gives "–", and draw no bar for it (`hasVolume()` in `components/lines.ts`). A block's `minutes` of 0 means that its length is not known, and `blockLength()` writes "–". The track's times and the time left have no way to say so, and are 0. A deck page with more than `DECK_TILES` (8) tiles becomes several, "Everyday" and "Everyday 2". A tile whose `hold` is an odd value keeps its hold, so a broken value cannot put Shut down one tap away. The adapter for the real backend goes through it too.
- If a screen still breaks while drawing, `components/ErrorBoundary.tsx` shows "Something went wrong on this screen" in its place and the tabs and the dial go on working. Any button, a press of the dial or a touch tries it again, and so does another screen or look. A second one around the whole app does the same.
- The tabs, the backdrop and each overlay have a boundary of their own (`app/Part.tsx`), so one that breaks never takes the rest along. A small part is then left out without a word. A part that fills the stage (`fills`: block done, Settings, the Buddy home, the always-on display) shows the message in its place.
- Until the backend is connected, `state/standin.ts` answers the actions with made-up data: the track plays through a short album, the timer counts down and moves through its blocks, and tiles run. When the device core is connected, the same actions go to it and the screens do not change.
- That adapter is `state/fromProtocol.ts`: `receive()` keeps what each frame said and `toSampleData()` makes the UI's data of it. `state/toProtocol.ts` gives the message each action becomes, and `state/protocol.ts` has the frames. They are pure functions with tests, and nothing opens a socket yet. The tables at their tops say what has no place on either side: the protocol has no message that sets a block's length, for one, and does not say what a volume's value means. It does not say which tiles need a full hold either, so with this adapter every tile asks for one.
- A deck tile's last run is its `status`: `running` from the press, then `ok` or `failed`, then nothing again. In the stand-in the answer comes after 0.6 s and stays 5 s (`state/playback.ts`). `message` holds what the PC said, such as why it failed. A tile that failed shows it under its name when it is at most `NOTE_MAX` (24) characters, and "Didn't work" when it is longer or there is none (`tileNote` in `data/deck.ts`). A look whose tile has less room than that writes "Didn't work" where the message would be cut (`oneLineNote` in `components/lines.ts`, and `DeckTile`).
- `Deck.pages` holds every page with its own tiles, and `Deck.tiles` the tiles of the page that is open, which is the list screens and the dial read. `actions.showDeckPage(index)` opens another. Every look has page buttons, see Where the looks differ. `runTile` finds only the tiles of the open page.
- `Pomodoro.endsAt` is worked out from the clock when a block starts, and is empty while the timer stands still. A timer that runs with no known end says "Running". A frozen page keeps the time in the sample.
- For 5 seconds after a skip or a reset (`UNDO_MS` in `state/standin.ts`) the timer as it was is kept, and Back on the Pomodoro screen puts it back. `focus.undo` is `skip` or `reset` meanwhile, and every look writes "Back to undo" (`timerHint` in `components/lines.ts`). Skipping the last block ends the session, as when it runs out.
- Named situations (`?scene=`) are in `state/scenes.ts`, made of small functions with tests. There is one for each mood of the buddy, and three that strain a layout: a live stream, very long text, and more of everything than fits. `stress` strains the device instead (`state/stress.ts`): every reading changes on every tick and the tiles run one after another, to see whether memory grows over hours. Without `scene` the data is the plain sample, which the comparisons depend on. `left`, `pc` and `empty` work on top of a scene.
- `?scene=story` plays a day in the life, to watch the buddy react: quiet, the timer starts, music starts, the next track, a model writes and finishes, a GPU gets hot and cools, five minutes are left, the block ends, the PC sleeps and wakes. It takes 84 seconds and starts again. `speed` runs it faster, and the clock of the track and the timer with it. With `?freeze=1` it stays on its first step.
- `?live=1` makes the stats move: loads, sparklines, memory, tokens per second, and a GPU's temperature following its load. They wander around the numbers the scene set, so the mood does not change by itself, and the same run gives the same numbers every time (`state/drift.ts`). In the story and the stress scene they always move. Otherwise they stand still.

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

- `linkLine()` gives the line and `linkHelp()` the quieter one under it, both in `data/words.ts`. `awayLine()` in `components/lines.ts` is the line for a screen: "Connecting…" while connecting, and "" while the PC can be used, so it also says whether to draw what the PC sends. Do not write "asleep or off" from `pcOn` alone. The Buddy home still does (`moments/BuddyHome.tsx`): it is not handed `link`.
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
| `moment` | `vol`, `hold`, `done`, `peek`, `frame`, `glance`, `aod`, `home`, `says`, `off` | Keeps one moment on screen, see Moments. `hold` needs a deck page with a hold tile. `glance` is the plain always-on display and `aod` the one with the buddy, whatever the Buddies setting. `home` is the Buddy home and `says` the small buddy's bubble: both need Buddies on. `off` is the PC-off screen, on the Pomodoro screen too |
| `focus` | a number from 0 | Starts with that tile or control highlighted. `2` is the third. Ignored where the dial has nothing to highlight, such as a block that has not begun |
| `scrub` | `1` | Starts with the track bar selected on Now playing |
| `scene` | `quiet`, `focus`, `music`, `writing`, `hot`, `done` | Starts the data in a mood: nothing going on, only the timer, a track and no model writing, the sample as it is, a GPU at 84 °C, a block that has just ended |
| | `live`, `long`, `many` | A radio stream with no length; a 90-character title and artist on a track of over three hours; four GPUs, five engines, eight blocks and twenty tiles, which make three pages |
| | `story` | Plays the story |
| | `stress` | Changes every reading on every tick, runs the tiles one after another and goes straight from one block into the next, to watch the memory on the device |
| `speed` | 0.25 to 20 | How many times faster the story or the stress scene runs. A number outside the range is brought into it. Nothing without one of them |
| `live` | `1` | Makes the stats move |
| `left` | seconds, more than 0 | Starts with that much left on the current block, to watch it end |
| `pc` | `off` | Starts with the PC off |
| `link` | `ok`, `connecting`, `pairing`, `attention`, `unreachable`, `off` | Shows how the link to the PC stands. All but `ok` make the PC one that cannot be used |
| `reason` | `not_paired`, `paired_elsewhere`, `agent_unavailable`, `pairing_failed`, `device_storage` | With `link=attention`: what a person has to do |
| `stale` | seconds, more than 0 | Shows readings that stopped coming that long ago |
| `volume` | `unknown` | A volume that nobody reported |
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
| Swipe | a quick sideways stroke of a finger, or of the mouse with its button down | Left goes to the next screen and right to the one before, round and round. Not while Settings, the buddy home, the block-done screen or a peek is up, and not when it begins on the track bar, a tile that needs a hold, the mini player's volume or an input. The tap a swipe would end in is swallowed |
| Buttons 1 to 4 | keys 1 to 4 | A tap shows Now playing, Pomodoro, Stats or Deck. Held, it peeks at that screen until let go. The last one pressed wins: a second button going down drops the first |
| | | On the block-done screen, after its first 0.8 s: closes it and shows the button's screen. The next block stays ready. Held, it only closes it |
| Dial turn | Left and Right arrows, or the mouse wheel | Now playing and Stats: the volume. The volume overlay shows while the dial turns and for 1.2 s after |
| | | Now playing, after a tap on the track bar or its times: 5 seconds back or forward a step, with no volume overlay |
| | | Deck: moves a highlight over the tiles in reading order, round and round. With no tiles it is the volume |
| | | Pomodoro, before the block has begun ("Ready"): sets its length, 5 minutes a step, from 5 to 180. Nothing is highlighted |
| | | Pomodoro, running or paused part way: moves a highlight over start or pause, skip and reset, round and round |
| | | On the block-done screen: the volume. While a peek is up or a tile is being held: nothing |
| Dial press | Enter | Uses what is highlighted: runs the tile, or presses the control. While scrubbing it only ends that |
| | | With nothing highlighted: starts or pauses the timer on Pomodoro, plays or pauses the music on Now playing and Stats. On Stats a note says which for 1.2 s (`app/PlayNote.tsx`), but not on Green Room, Mono and Bento, which show the music there anyway. A block that is ready starts |
| | | Deck, with nothing highlighted: highlights the first tile and runs nothing. It never touches the music |
| | | After the highlight went by itself: only brings it back where it was |
| | | On the block-done screen: starts the next block, or closes the screen after the last block, once the screen has been up for 0.8 s |
| Dial hold | Enter held for 0.6 s | Opens Settings. A hold never also counts as a press |
| | | In Settings: the same as a press, so a slow press is not lost |
| | | Deck, on a highlighted tile that needs a hold (Sleep, Shut down): holds that tile instead, from the moment the dial goes down. A short press does not run it |
| Settings button (the small fifth one) | m | Opens Settings, and closes it. On the block-done screen, after its first 0.8 s, it puts that away first |
| Back | Escape | In Settings: undoes what the dial changed in the open row, then closes the page. In the Buddy home: closes it. On Pomodoro, for 5 s after a skip or a reset: undoes it, also when skipping the last block brought up the block-done screen. On the block-done screen: "later". It closes and the next block stays ready, also after 0.8 s. On a screen: ends scrubbing, takes the highlight away, or ends a hold. During a peek: nothing |
| Gear | a click | At the right end of every look's tab bar. Opens Settings |

What opens Settings besides the gear is not settled, so it is one constant, `OPEN_SETTINGS_WITH` in `App.tsx`.

What counts as a swipe is in `swipe.ts`: at least `SWIPE_MIN_PX` (70) px sideways (guess), within `SWIPE_MAX_MS` (700) ms (guess), and `SWIPE_SIDEWAYS` (2) times as far sideways as up or down. Distances are in the stage's own pixels. A swipe never begins inside an element marked `data-no-swipe`, in Settings (`data-settings`) or in an input.

A tap right after a swipe must not be lost. Chrome takes a quick sideways stroke for a fling and swallows a tap that comes within about 0.6 s of it. So the page takes a finger's sideways moves for itself: `touchmove` is listened to as not passive and stopped (`takesMove` in `swipe.ts`), but not in Settings, whose list a finger scrolls. This was seen in desktop Chrome with touch switched on (guess: the same on the device).

The dial belongs to the screen in front. `focus.ts` decides what each input means there: a state (which tile or control is highlighted, whether the dial is scrubbing, whether a tile is being held), the events, and what the app should do. `app/layers.ts` says what is in front, `app/useDial.ts` passes the input on and does what comes back, and `App.tsx` joins the two. Settings, the block-done screen, the buddy home and the PC-off screen still take the dial first, and nothing acts behind a peek.

- The highlight appears with the first turn: a step right lands on the first item, a step left on the last. It goes after 15 seconds without dial input (`HIGHLIGHT_REST_MS`), and the first press after that only shows it again, because whoever presses may still count on it. Scrubbing ends after 4 seconds without a turn. Both go when a button on the screen is touched, because the finger has taken over, and when the screen changes or something comes over it. A touch on the track bar then starts scrubbing afresh. Until the dial is used, no screen looks any different, but for a Pomodoro block that is ready.
- A press belongs to what was in front when it began. If that changes while the dial is down (another screen, a peek, a block ending, the always-on display, the PC going), the press and the hold are spent (`isSpent` in `app/useDial.ts`).
- A press that changed what a press means is followed by 0.4 s in which another press does nothing (`DOUBLE_PRESS_MS`, `pressMoved` in `focus.ts`): after a skip or a reset, after closing the block-done screen or the Buddy home, after ending scrubbing, and after showing the highlight. A second Skip or Reset within that time does nothing by touch either.
- A screen is handed `focus` (`index`, `scrubbing`, `setting` and `undo` for Pomodoro, and `tooShort` for the Deck). It puts `data-focus` on the button of the highlighted tile or control and draws the ring in its own way. The outline is on the button itself, because Liquid's glass may not be wrapped. The ring comes and goes at once, since only `transform` and `opacity` may be animated.
- `focus.tooShort` is true for a second after the dial was pressed, not held, on a tile that needs a hold. Every look then makes that tile's "Hold to run" stand out.
- A deck shows 8 tiles at most, and every Pomodoro screen shows its three controls in the order of `POMODORO_CONTROLS`. A look that shows others must change `focus.ts` with it.

Setting the timer:

- `isReady()` in `data/pomodoro.ts` says whether the current block has not begun: the timer stands still, no block has just ended, and all of the block's time is left. A block whose length is not known is never ready. `focus.setting` is true while the dial then sets the length. The look marks the big time and writes "Turn to set · press to start".
- By touch, minus and plus buttons beside the time do the same. They are there whenever the block is ready, and each is off at its end of the range. Both ways call `actions.adjustBlockMinutes(deltaMin)`, which does nothing unless the block is ready and lands on a multiple of 5.
- Reset (`resetBlock`) stops the timer and puts the block back to its full length, ready to be set or started. Before a block has begun there is nothing to reset, so the button is off or not shown, by look.
- Skip (`skipBlock`) lines up the next block, ready and not started, so its length can be set first. Skipping the last block ends the session, and the block-done screen says so. Back undoes a skip or a reset for 5 seconds.
- `stopTimer` is what "End session" does on the block-done screen, and "Close" after the last block: the first block is ready again. At any other time it does what Reset does.
- `dismissBlockDone` puts the block-done screen away and starts nothing: the next block stays ready. Back, a top button, the settings button and, after the last block, a press of the dial do this.
- A length that was set lasts until the page is loaded again. It is not saved.

### Shared components

- `Tabs` is each look's own, and all take the same props (`TabsProps` in `looks/registry.ts`): `current`, `onPick`, `dim` (the screens to draw dimmed, because they need the PC and it is off) and `onSettings`. With `onSettings` the bar ends in a gear, at least 48 px to touch, that opens Settings.
- `ScrubZone` makes the track bar on Now playing work by touch. It is a see-through button at least 48 px high over the bar and its times. With `positionSec` and `durationSec` a tap goes to that place in the track and a drag moves through it, and both hand the dial the track as well. Without them a tap only hands the dial the track. With a length of 0 (a live stream) it does nothing. While the dial scrubs it writes "Turn to scrub", in the middle of its element, which is between the two times when that is the row of times. `hint` puts the words elsewhere. It finds the bar by its label, "Track position". A swipe never starts on it (`data-no-swipe`, which works on any element). If it reaches over something else that is touched, put `data-not-scrub` on that, as Canvas and Car Mode do.
- `ProgressBar` takes `selected` while the dial scrubs: a thicker accent bar with a big handle, drawn over the space around it, so nothing else moves. `head` draws the bar that runs across the whole screen, with a small glowing dot at the end of the filled part. `fill="hot"` is Canvas's colour for a busy reading.
- `MiniPlayer` shows the track and a play button. With no track it says "Nothing playing", and with `away`, the line from `awayLine()`, it says why the PC cannot be used. Either way it keeps its place and has nothing to press. Its bars show only while music plays, and a live stream has no time and no bar. `onOpen` makes the cover and title a button for going to Now playing. `actions` adds the volume by touch, a − and a + with the level between them, one step of the dial a tap. A volume that is not known is "–", and then both buttons work. Only Green Room uses this component, on Pomodoro, Stats and Deck, and it passes all of these.
- `PlayingBars` move while `playing` is true, the default. With false they lie low and still.
- `DeckTile` draws a tile with its name in the middle. When there is a note it stands under the name: "Working…", "Done", why it failed (or "Didn't work") with a warning sign and the warning colour, or "Hold to run". A name of one line does not move for it; a name of two lines moves up to make room. Why it failed is written only when all of it can be read there. `tooShort` makes "Hold to run" stand out. `tileState()` and `tileNote()` in `data/deck.ts` give the state and the words, for the looks that draw their own tiles too. Only Green Room uses this component.
- `barWidths()` in `looks/barWidths.ts` shares a row out to blocks by their minutes, but gives each at least enough for its name. Canvas and Car Mode use it.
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

Busy is not hot. `tooWarm()` is true from 80 °C and colours the temperature, and nothing else does. `busy()` is true from 85% load and may colour a bar: Green Room's history, Vinyl's arc, Canvas's bar and Car Mode's bar, the arc of a GPU on Liquid, and the bars in a peek. Mono, Bento and Aurora leave a busy reading as it is. Vinyl writes a temperature that is too high in the danger colour with a warning sign, and Bento's Stats in the warning colour with one.

What only one look does:

- Mono fills nothing. A line at the top of its Stats says what the music is doing.
- Vinyl: the record is out of its sleeve while a track plays and tucked in while it is paused, so the picture says which it is even where nothing turns. At the rich level it slides, at lite it is simply there.
- Bento is a tray of cards. The GPU card shows the machine's first GPU, and another one only when that one is too warm and the first is not. With the PC away, one card on Pomodoro says why, in place of the music and the GPU.
- Canvas picks the size of its title by an estimate of its width: 58 px, or 48 px, or two lines at 40 px. Behind the PC-off screen and "Nothing playing" its picture is drawn without the sun or the moon, which would show through the panel.
- Aurora: the three lights of its sky are marked `data-aurora-light`. They drift and are blurred at the rich level. At lite they are plain soft gradients that stand still.
- Car Mode: the track bar runs along the bottom edge of the screen. While a block runs the timer frame is there, so the bar is lifted off the edge and stands between the margins.
- Liquid: at the lite level no pane of glass has a `backdrop-filter`. A clear blue tint takes its place, denser on the tab bar and the timer's lens (`lg-blur`). At rich the glass bends and blurs what is behind it, but not while something covers the whole screen.

At the lite level no look blurs what is behind a panel. A live stream has no bar, no times and no jumps: it says "Live" (`LIVE` in `data/words.ts`). A volume that is not known has a "–" where its bar or figure is. Aurora shows no volume on Now playing.

### Moments

A moment is something shown over whatever screen is up: the volume while the dial turns, a hold being confirmed, a block ending. Moments live in `src/moments/`, are drawn by `App.tsx` over the screen as `layersOf` in `app/layers.ts` says, and use the shared token classes, so one moment serves every look. `?moment=<name>` keeps one on screen for a screenshot, and `node scripts/compare.mjs <look> moment-<name>` scores it against the prototype (names: `vol`, `hold`, `done`, `peek`, `frame`, `glance`, `off`).

The volume is a small panel at the right edge, beside the dial: 232 x 264 px, 16 px from the edge, in the look's own surface. In it are an arc filled by the volume, the level in big figures, and which speaker it is. In the arc's opening stands a speaker, at 0 one that is crossed out, and at 100 the word "Max". A volume that is not known is "–" with no arc. Nothing outside the panel is covered or dimmed.

The cards that float over a screen (the volume, a hold, a peek) are marked `data-float`. At the rich level such a card is the look's surface with what is behind it blurred. At lite nothing is blurred, so the same surface lies on the look's background colour and nothing shows through. Over the block-done screen it is that solid card at both levels (`styles/motion.css`).

The volume, a hold, a peek, the block-done screen and the plain always-on display have a root marked `data-moment`, and fade in. The first three also fade out, in 0.12 s: `App.tsx` wraps them in `moments/Fade.tsx`, which keeps what was last drawn for that long, out of reach of touch and of a screen reader. The other two go at once, and Settings has a fade of its own.

A deck tile with `hold: true` (Sleep, Shut down) never runs on a plain press. Its button takes `{...holdProps(tile, actions)}` from `moments/holdProps.ts`: a finger going down starts a hold, and only one that lasts 1.5 s runs the tile. The hold card shows from 0.2 s, so a tap does not flash it: a ring that fills, the tile's icon and name, "Keep holding" with the PC's name, and "Let go to cancel". The card is low and wide, 340 x 152 px. It stands above the tile if it fits there, then beside it, and under it only when nothing else is free, because a finger may be on the tile. It also keeps clear of the small buddy where it can (`holdCardPlace` in `moments/aboveOverlay.ts`). A shade lies over the rest of the screen.

What ends a hold is decided in one place, `holdContinues` in `moments/hold.ts`, with tests. `useHold.ts` listens to the whole window and tells it everything that happens, so a hold does not depend on its button still being there. A hold ends when:

- the finger that began it comes up, is taken away by the browser, leaves the tile, or moves more than 15 px from where it went down. Fingers are told apart by pointer id, so another one coming up changes nothing.
- the dial comes up, for a hold by the dial. Turning the dial meanwhile neither ends the hold nor moves it to another tile.
- any other button is pressed, Back too.
- something else is in front: another screen or deck page, Settings, a peek, the block-done screen, the always-on display, the PC going off, or the tile moving to another place.
- the window loses focus, or the page is hidden.

A dial press that went to a tile is spent, whatever became of the hold: it is not also a press or a hold of the screen that is up by then.

When a Pomodoro block runs out the timer stops with `pomodoro.finished` set to the block that ended and `current` already on the next one. The block-done screen shows over any screen until the person answers it, and over Settings, which closes and keeps what a row was changed to. It says which block ended ("Work block 1 of 3 done"), "Break time" or "Back to work", and for how long, if that is known. Its first button, "Start break" or "Start work", starts the next block, and so does a dial press. Its second, "End session", puts the session back to its first block, ready. Back means "later": the screen closes and the next block stays ready. A top button does the same and shows its screen. After the last block it says "Session done" and the length of the session, the first button is "Close" and the second "Start again", and a dial press closes. A line under the buttons says what a press of the dial does. The words come from `blockDone()` in `data/pomodoro.ts`. A look colours the screen with `--st-done-bg` and `--st-done-fg`. With Buddies on, a large buddy cheers in the rings, and what it says is in a bubble over its head.

For its first 0.8 s the block-done screen ignores a dial press, Back and a tap on its buttons (`BLOCK_DONE_GRACE_MS` in `app/useDial.ts`), because they were meant for what was there before. A top button or the settings button does not close it then either. A press or tap is judged by when it began, so a slow one does not slip through. The dial's turn is still the volume there, and the volume shows above it.

A top button held for 350 ms peeks at its screen (Now playing, Pomodoro or Stats) for as long as it stays down, and is not a tap. A tap switches screens when the button comes up. The peek takes every touch, the dial and Back do nothing behind it, and the small buddy is hidden meanwhile. While a block runs and another screen is up, the timer frame shows its progress round the edge: a line 3 px wide in `--st-frame`, 2 px in from the edge of the screen, that fills clockwise from the top left. It is drawn as four straight strips and four corners, so that a tick redraws one of them and not a picture the size of the screen. It lies under the small buddy, and is not drawn on Pomodoro or under something that fills the stage.

Always-on: after the screen has been left alone for the time set in Settings (off, 1 min, 5 min), the always-on display takes over, dim on black. With Buddies off it is the plain one (`moments/Glance.tsx`): the clock, or the time left with the clock small in the corner while a block runs, and the track, if there is one and the PC is on, or else why the PC cannot be used. It is white on black in every look and both modes. Only the bar of the running block has the look's accent, and always the dark mode's, because a light mode's accent is too deep for black. With Buddies on it is the dimmed Buddy home (below). It stays away while Settings is up, and while the block-done screen is, until that has been up for the same wait with nobody there. Then it takes over (`doneRested` in `App.tsx`), and the first touch brings the block-done screen back.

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
| `music` | `calm` | Music while a work block runs: a small sway at half the pace |

A cheer settles after 6 seconds, and the buddy is idle from then on (`mascots/useSpent.ts`).

The buddy is the mascot the settings ask for (`buddyFor` in `mascots/buddy.ts`): the look's own, or a chosen character, in one of its three versions. What it is doing comes from the data (`moodOf` in `mascots/mood.ts`): it cheers when a block ends, sweats over a GPU that is too warm (80 °C, however busy it is), types along with a model, listens to music, and watches the timer. With nothing louder going on it falls asleep once it has been left alone for a while (below). Buddies are one switch in Settings, off to begin with. On, a small buddy stands on the four screens, and the always-on display is the dimmed Buddy home (below).

PC off: `pcOn` in the data is false while the PC cannot be used. Now playing, Stats and Deck then give way to the PC-off screen (`moments/PcOff.tsx`), all on one panel, because some looks paint a bright picture behind it. `--st-gutter` is the margin at its sides. On it are the date and time, how the link stands ("Desktop is asleep or off" only when that is known, with the PC's own name) over what to do or what comes back, "Last seen 3 min ago" at the end of the date's line when `staleSec` is set, and, if there are blocks, the timer and "Press the dial to start the timer" (or resume, or pause). While the link is `connecting` they give way to a panel saying "Connecting…" instead, with the buddy awake beside the words. The Pomodoro screen stays, because the device runs the timer itself. The tabs of those three screens are dimmed, all but the tab of the screen in front, and can still be pressed. `App` hands each look's `Tabs` the list as `dim`, and the look dims the label itself, never anything that holds Liquid's glass. How is up to the look, and the words must stay readable:

| Look | A dimmed tab |
| --- | --- |
| Green Room, Aurora, Liquid | Fades, to 70%, 80% and 75% |
| Mono | Stays the quiet grey, and the tabs that still work step forward |
| Vinyl, Car Mode | Thinner and quiet, and the tabs that still work go bright |
| Bento | Thinner and fainter |
| Canvas | Thinner and fainter, and the night picture stands behind the screens that need the PC |

With the PC away the dial no longer turns the volume, a dial press starts and pauses the timer from anywhere, and only the timer can be peeked at.

Nothing to show: with no track (an empty `media.title`) Now playing gives way to `moments/Empty.tsx` saying "Nothing playing" over "Start something on Desktop and it shows up here.", with the PC's own name, and a Deck with no tiles to "No tiles yet", each on one panel, with the buddy napping beside the words when Buddies is On. These two screens were not in the approved mock-ups (guess: a first design).

The PC-off panel is marked `data-panel="pc-off"`, and the empty and connecting ones `data-panel="empty"`. A look can take the panel away with `--st-panel` and `--st-panel-line`, as Mono does, or draw its own by the attribute, as Liquid does.

Movement shared by every look is in `styles/motion.css`: a screen's parts rise in one after another when it arrives (not on Liquid, whose glass cannot see through a moving parent), and a button gives a little when pressed. The volume, a hold, a peek, the block-done screen, the plain always-on display and Settings fade in, and the rings of the block-done screen ripple a few times. Only transform and opacity move, an animation is never left applied after it ends, and nothing moves on a frozen page or when the system asks for less motion. At the lite effects level only the short answers are left: a press, and a moment fading in. Movement that belongs to one look (Aurora's drifting colours, Canvas's glow round the sun or the moon, Vinyl's record turning and sliding, and the way its parts land, Liquid's light) goes in that look's own CSS under the same conditions.

With Buddies switched on, a small buddy (`moments/CornerBuddy.tsx`) sits in the bottom right corner of the four screens. `styles/buddy.css` moves it where a look has something in that corner and takes it off the screens with no free corner (guess: first placements, to be looked at).

A tap on the small buddy (the middle of it, 48 x 52 px, never the space around it) presses it flat for a moment and opens the Buddy home (`moments/BuddyHome.tsx`): the buddy, large, in a room of its own over the whole stage, and it hops as it arrives. Not on the Deck, where the small buddy can stand on a tile: it takes no taps there, and they reach the tile. Back, a dial press or a top button closes the home, and the button also shows its screen. Settings opening, a block ending or the PC going off closes it too.

What stands in the room comes from what is going on (`propsFor` in `mascots/home.ts`, with tests): a desk and laptop while a model writes, a speaker while music plays, a thermometer over a hot GPU, a lamp and a drawn shade for a nap, a card with the time left while a block runs, and a line saying the PC is asleep or off. The window shows the sun by day and the moon from 19:00 to 06:00, and on the floor stands one thing that belongs to the look, such as Green Room's microphone (`mascots/HomeArt.tsx`). Every 20 to 40 seconds something crosses the room in 6 seconds, a leaf or a paper plane by day and a firefly or a paper plane at night, and the buddy turns to watch it, eyes and body, first to the side it comes from and then, as it passes, to the other (`moments/usePasserBy.ts`). Awake with nothing to do for 25 seconds, it sits down, until it is touched or something happens. A tap on the big buddy gets one of three answers by turns, a hop, a giggle or a proud stretch, and it speaks. A dial turn still sets the volume, and the buddy says the level in place of the overlay.

With Buddies on, the home is also the always-on display, and there the first touch only wakes the screen. The room falls away then: on black, at low strength, are the buddy, the clock and one line for the most useful thing going on (a hot GPU, the running block, a model writing, the track, the PC being asleep, in that order), or which block ended while its notice waits, or what the buddy is saying. Nothing in it moves by itself: the buddy is the still drawing, with no flipbook and so no canvas, and nobody passes by. Every 3 minutes all of it goes 8 to 12 px to one side, never more than 24 px from its place either way, so nothing burns into the screen (`nextDrift` in `mascots/home.ts`). The plain always-on display does not move. The dimmed home uses the look's dark colours in light mode too, because dark words and outlines would be lost on black. How the home runs on the Car Thing has not been measured (guess: light enough, as only the buddy, two rings and one passer-by ever move, and nothing at all once it is dimmed).

A screen can give the buddy a place of its own by marking one element inside `<main>`. This wins over `styles/buddy.css`, also on a screen the buddy is otherwise taken off. The buddy is always kept whole on the stage, and slides from one place to the next.

| Attribute | Value | Meaning |
| --- | --- | --- |
| `data-buddy-spot` | none needed | The buddy stands at this element. The first one that is drawn counts |
| `data-buddy-at` | `above` (the default) | On top of the element, its feet on the top edge |
| | `left`, `right` | Beside the element, its feet level with the bottom edge |
| | `top-left`, `top-right`, `bottom-left`, `bottom-right` | Inside that corner of the element |
| `data-buddy-shift` | 0 to 1, 0.5 if left out | For `above` only: how far along the element's width it stands. Give it the share of a block gone and the buddy walks along the progress bar |
| `data-buddy-quiet` | none needed | The buddy stands here but says nothing. No look uses it yet |

`mascots/spot.ts` holds the sums, with tests, and `moments/useBuddyPlace.ts` does the measuring. The buddy is 76 px square, and the middle of it takes a tap, so a spot must not put it over anything that can be pressed. It never stands higher than the foot of the tabs, 52 px down. On top of an element that is wide enough, its body never hangs past either end. When its spot goes away and the screen stays, it keeps its place for 3 seconds, to be seen reacting: on the Deck that is a tile being run again.

The buddy reacts to what your hand does. It leans the way the dial turns for 0.4 s. It looks worried (the variant above) while Sleep or Shut down is being held. In those two moments it comes out on top of the overlay. Where its square would cover what the overlay shows (an element marked `data-overlay-box`: the volume panel, the hold card), it hops aside for as long: onto the top edge of the hold card or beside it, or to the left of the volume panel. For a hold it comes even to a screen that has no place for it. If it fits there no better, it stays underneath. `moments/aboveOverlay.ts` and `overlaySpots` in `mascots/spot.ts` hold the sums, with tests. Tapped in its home, it also says the next of a few friendly lines (`PET_LINES` in `mascots/says.ts`).

The small buddy's bubble is measured, out of sight, before it shows (`mascots/SpeechBubble.tsx`, with the sums in `bubbleSpot` in `mascots/spot.ts`). It goes to the buddy's left when the buddy is more than 270 px from the left edge of the stage, and otherwise to its right, then to the other side, then over its head, on one line of up to 260 px or on two of up to 170 px. It never covers a control, the track bar or an overlay's card, covers words only when every place does, and is left out where no place is free. A line that a newer one took the place of does not come back, and a change of mood ends the one that was up (`mascots/useLine.ts`).

The corner buddy also notices you and speaks up. It hops once when a press, a turn or a touch wakes it. For a moment worth a glance it says one short line in a bubble for 4.5 seconds (`sayAbout` in `mascots/says.ts`): the PC going to sleep (only when `link` is `off`) or coming back, "Nice work!" after a work block, a GPU getting hot or cooling, a model starting or finishing, "Let's focus" when a work block starts, five minutes left on a block, a new track. It says one thing at a time, the first of these that applies. A new track is not said on Now playing, where the title is on the screen already. On the Deck it says nothing while the PC is on, because the bubble would cover a tile. Nobody talks in their sleep: a napping buddy is awake while it speaks and for 2 seconds after (`mascots/useTalkingMood.ts`).

When the PC goes, the small buddy says goodbye: it stays where it is for 4 seconds (`leaving`, `LEAVE_MS` in `moments/CornerBuddy.tsx`), yawns, falls asleep and fades away. It takes no taps meanwhile.

While a block that is not a break runs, the buddy keeps its moves small (`calm`): the small sway to music, and awake no antic but a stretch now and then.

`restlessness()` in `mascots/mood.ts`, with tests, says when a buddy with nothing louder going on sleeps, and `app/useBuddy.ts` asks it twice a second. It stays awake for 4 minutes after the last press, turn or touch, then naps, and every 4 minutes it stirs: awake for 20 seconds, and off again. `?drowsy=` changes the first wait only. A frozen page shows the mood as it is.

A reaction is one short movement about something that just happened. `reactionFor` in `mascots/reactions.ts`, with tests, compares the data with the data a moment ago, and `useReaction` hands the answer to the small buddy and to the one in the Buddy home. One at a time, the first of these that applies:

| Reaction | When |
| --- | --- |
| `flinch` | A tile failed |
| `fan` | A GPU got too warm. It looks worried while it fans itself |
| `nod` | A tile worked |
| `stand` | The timer started |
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
- A mascot over 100 px (the Buddy home, the block-done screen, Settings, the empty screens) has a cheaper strip: down to half the pixels each way, stretched by the page, but never under 132 px a frame, and 16 frames in place of 24 for music and the cheer.
- `mascots/useFlipbook.ts` draws the mascot once out of sight on the stage, copies the colours each part ended up with into the strip (a picture cannot see the page's CSS), and paints the strip to a canvas. A canvas and not an `<img>` of the SVG: without a graphics chip the browser drew the SVG again at every step. Blurs are left out as they are elsewhere at this level, a few faint lines stand in for the glow of lava, and words use the system's font.
- The six strips used last are kept as text, about 25 to 125 KB each. The pixels exist only while a mascot is on show. By the sums (width x height x 4 bytes) that is about 0.9 MB for the 76 px buddy at 24 frames, 1.1 MB with its faces, and 2 MB for one of 230 px. Chrome keeps several copies of a canvas, so the real cost is a few times that. None of this has been measured on the Car Thing since the strips were made smaller (guess). With six on show at once, any more move as one piece.
- When the mood changes, the next strip is made ready as text while the old one still shows.
- In the Buddy home at the lite level the rings of the speaker move in steps, eight a second, because smooth ones had the whole room drawn 60 times a second.

### The Settings page

`settings-page/model.ts` is how the page behaves, as a pure function with tests: a list of rows; a row of two choices (Mode, Buddies) switches on one press or tap; another short row changes in place as the dial turns and applies at once; a long row (Look, Buddy) opens its own page of choices and changes only on a press. `rows.ts` says which rows there are and how they map to `Settings`. `SettingsPage.tsx` only draws the state and reports touches. While the page is open the dial belongs to it. The rows are Look, Mode, Buddies, Buddy, Buddy version, Always-on, Brightness and Reset settings. The effects level has no row, only its switch in the address.

- A press keeps a choice, and a hold of the dial counts as a press. What the dial changed in place is a try: the hardware Back undoes it. What a finger changed is meant: it is kept at once, and no Back undoes it. From the list Back closes the page.
- The Back button at the top left of the page leaves the open row, or closes the page from the list, and undoes nothing.
- The settings button and the top buttons close the page at once, from anywhere. A row being changed in place keeps what it shows. A block that ends closes the page the same way.
- By touch, a tap opens a row. In a row being changed in place two buttons change it, ‹ and › for a row that goes round and − and + for Brightness, which stops at its ends, and Done closes it. A tap on its name closes it too, and so does a tap on another row. All of these keep the change.
- The list is longer than its window, which shows six whole rows and a strip of the next one under a veil with an arrow. It scrolls only as far as it must to keep the selected row in view with one more row on either side (`scrollFor` in `model.ts`). A finger can scroll it too, and it always comes to rest with a whole row at the top. A turn of the dial only moves the selection, and brings it back into view. At either end the list gives a little and comes back.
- The card beside the list describes the row the dial is on: its name, what it stands at, one sentence on what it does (`about` in `rows.ts`), and a line saying what a press, a turn and Back do right now (`helpLine`). The Look row has a small picture of the look, and the three buddy rows the buddy.
- Reset settings asks first: the first press or tap turns the row into "Reset them all?" with Reset and Cancel, and only a second press, or a tap on Reset, does it. The second press counts only once the question has stood for 0.5 s (`CONFIRM_AFTER_MS`), so a double press never resets anything. Back, a turn, or a second tap on the row is a no. It puts every row above it back to the defaults in `settings.ts`, and keeps the screen and the effects level. When there is nothing to reset the row says "All default".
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
| `--st-cover` | none: `CoverArt` applies it | The cover art of what is playing, drawn as gradients, or `none` |
| `--st-disc` | none: Vinyl's Now playing and `LookPreview` apply it, and on Canvas it is part of `--st-wash` | Vinyl: the record behind the cover. Canvas: the sun or the moon in the picture, which is left out behind the PC-off panel and "Nothing playing" |
| `--st-disc-sheen`, `--st-disc-shadow`, `--st-sleeve-shadow` | none: Vinyl's Now playing applies them | Vinyl: the light on the record, and the whole shadows of the record and of the sleeve |
| `--st-cover-shadow` | `shadow-[var(--st-cover-shadow)]` | Green Room's Now playing: the cover's whole shadow |
| `--st-cover-glow` | none: Car Mode's Now playing applies it | Car Mode: the warm glow behind the cover, there only while there is a cover |
| `--st-art-shadow` | `shadow-art` | Aurora's, Car Mode's and Liquid's Now playing: the cover's whole shadow — its lift, and the light along its top edge |
| `--st-play-shadow` | `shadow-play` | Aurora's Now playing and Pomodoro: the glow under the main button, in the button's own colour |
| `--st-dial-ticks`, `--st-dial-sweep-mask` | none: Vinyl's Pomodoro applies them | The timer dial: its ticks, and the mask that keeps the accent sweep on the rim. The sweep itself is built by the screen from the share of the block gone |
| `--st-sub` | `text-sub` | Secondary text |
| `--st-faint` | `text-faint` | Text dimmer than secondary, such as a tab that is not the current one |
| `--st-meta`, `--st-clock` | `text-meta`, `text-clock` | Liquid's Now playing: the app-and-device label above the title, and the track clock. On its Pomodoro: the block's name over the time, and the line under it (a near-black in light, where the prototype dims these differently to its own text colour) |
| `--st-caption` | `text-caption` | Liquid's Stats: the one line under a gauge's figure — the plain colour at 82%, which is a different near-black in light from `--st-meta`'s |
| `--st-knob-a`, `--st-knob-b` | none: they are part of `--st-knob-face` | Vinyl: the two ends of the gradient on a round knob |
| `--st-knob-face` | none: Vinyl's Deck applies it | A round knob's face, as one gradient |
| `--st-knob-shadow`, `--st-knob-ok-shadow` | `shadow-knob`, `shadow-knob-ok` | A round knob's whole shadow, and the whole shadow it takes once it has run |
| `--st-track-knob`, `--st-track-knob-shadow` | `shadow-track-knob`; the face: none, `ProgressBar` applies it | Liquid's track bar: the chunky `knob="big"` handle's gradient face, and its whole shadow (a lift and a pale ring) |
| Liquid's glass | the class `lg` (and `lg on` for a filled one), from `looks/liquid/glass.css` | Liquid: glass that bends what is behind it, with a bright rim and a highlight. It needs pseudo-elements and an SVG filter, so it is a class the look owns, not tokens. Only the rich level has a `backdrop-filter`. At lite no pane has one, because a blur is slow on the device: every pane is a clear tint with the same rim and shine, and the two marked `lg-blur`, the tab bar and the timer's lens, take a denser tint. `lg-lens` bends the hardest, for the timer. `lg-small` is for a low pane, whose shine would lie behind its words: a deeper tint and less shine. `lg-deep` is for a tile that failed, whose amber words need a deeper blue. Never put `lg` inside an element that is animated or has `overflow-hidden`, a `transform` or a `filter`: that cuts the glass off from the picture behind it |
| `--st-text-shadow` | `[text-shadow:var(--st-text-shadow)]` | Liquid: the soft shadow under words set straight on the wallpaper; `none` in light |
| `--st-wallpaper`, `--st-veil` | none: Liquid's `Backdrop` applies them | Liquid: the picture behind the glass, and the layer over it that makes it pale in light mode |
| `--st-lift` | `[box-shadow:var(--st-lift)]` | Liquid: the whole shadow under its main button |
| `--st-block-fill` | `bg-(--st-block-fill)` | Liquid's Pomodoro: the fill of the current block in the list |
| `--st-tab-text` | `text-(--st-tab-text)` | Liquid: a tab that is not the current one. Its text shadow is `--st-tab-shadow`, a name Bento uses for a box shadow |
| `--st-glass`, `--st-glass-line`, `--st-glass-shadow` | `style={{ backgroundImage: "var(--st-glass)" }}`, `border-glass-line`, `shadow-glass` | Aurora: a glass panel (its fill is a gradient, so it is applied as an image), its edge and its whole shadow. Pair with `backdrop-blur-[24px]` |
| `--st-control-line` | `border-control-line` | Aurora: the edge of a round control button next to the play button (its fill is `--st-chip`) |
| `--st-ring-track`, `--st-ring-sweep-a`, `--st-ring-sweep-b` | none: Aurora's Pomodoro applies them | Aurora's Pomodoro ring: the track under the sweep, and the two ends of the sweep's gradient (the same colour twice in light mode, where the sweep is flat) |
| `--st-tabs-bg`, `--st-tabs-line`, `--st-tabs-shadow`, `--st-tab-on`, `--st-tab-on-shadow` | used by Aurora's `Tabs` | Aurora: the pill that holds the tabs, and the current tab on it |
| `--st-blob-1` to `--st-blob-3` | `bg-blob-1` … | Aurora: the three blurred lights behind every screen, drawn by its `Backdrop` (`data-aurora-light`), at lite as plain gradients; a look may set them per screen |
| `--st-blob-opacity`, `--st-blob-3-opacity` | `opacity-(--st-blob-opacity)`, `opacity-(--st-blob-3-opacity)` | Aurora: how strong the first two of those lights are, and the third |
| `--st-words-scrim`, `--st-ring-well`, `--st-control-scrim` | `bg-(image:--st-control-scrim)` for the last; the others: none, the screens apply them | Aurora: what keeps words readable over the lights: a shade under words on the open sky, the inside of the timer ring, and a shade in each round control and under the words below the Deck |
| `--st-run`, `--st-run-ink` | `bg-run`, `text-run-ink` | Aurora: the chip saying what a running engine is doing on Stats, the check on a tile that worked on the Deck, and their ink. Both stay the same colour in light mode |
| `--st-gauge-1a` to `--st-gauge-4b` | none: Aurora's Stats applies them | Aurora's Stats: the two ends of each of the four gauge arcs, in gauge order; the track under them is `--st-ring-track` |
| `--st-blobi-shadow` | `shadow-blobi` | Aurora's Deck: the whole shadow of a tile's gradient square (a light top edge and a lift, which turns pale in light mode) |
| `--st-frost`, `--st-frost-line` | `bg-frost`, `border-frost-line` | Canvas: a frosted panel over the picture and its edge. Pair with `backdrop-blur-[20px]` |
| `--st-scrim` | none: part of Canvas's `--st-wash` | Canvas: the shade over the picture that keeps words readable |
| `--st-glow`, `--st-glow-at` | none: `looks/canvas/motion.css` applies them | Canvas: the colour of the light that drifts round the sun or the moon, and where its middle is |
| `--st-spark`, `--st-hot-bar` | `bg-spark`, `text-spark`, `bg-hot-bar` | Canvas's Stats: the mint of its wide sparkline and of a running engine's dot, and the amber bar of a GPU that is busy. Light mode has a deeper one of each |
| `--st-title-shadow` | `text-shadow-title` | Canvas: the whole text-shadow glow under Now playing's big title |
| `--st-num-shadow` | `text-shadow-num` | Canvas: the whole text-shadow glow under Pomodoro's big time |
| `--st-done`, `--st-done-ink` | `bg-done`, `text-done-ink` | Canvas's Deck: the mint disc marking a tile that has run, and the check drawn on it. Both stay the same colour in light mode |
| `--st-tab`, `--st-tab-shadow`, `--st-ok` | `bg-tab`, `shadow-tab`, `bg-ok` | Bento: the card under the current tab and its whole shadow. `--st-ok` is the colour of something that is on or done, on Bento, Canvas's tabs and Car Mode's Deck |
| `--st-idle` | `bg-idle` | Bento: the dot of something at rest: an engine that is not running, a live stream that is paused |
| `--st-track`, `--st-control`, `--st-rule`, `--st-soft` | `bg-track`, `text-control`, `border-rule`, `text-soft` | Greys in place of fills: the empty part of a bar and the transport icons or edges of controls (Mono, Car Mode), the hairlines (also Vinyl), a tile's name and quiet words (Mono, Bento) |
| `--st-warn`, `--st-bad` | `text-warn`, `text-bad` | Warning and danger |
| `--st-done-bg`, `--st-done-fg` | `bg-done-bg`, `text-done-fg`, `border-done-fg` | The block-done screen: its background, and everything drawn on it. Left out, they are the accent and its ink |
| `--st-frame` | `stroke-frame` | The line round the screen while a block runs. Left out, it is the accent. Aurora, Car Mode and Liquid set it: Liquid's is a green, so that it does not read as a second white rim beside the tab bar's |
| `--st-display-weight` | `font-display` | The weight of the huge words and figures in the volume, block-done, PC-off and empty moments. Left out, it is 800. Mono sets 300 |
| `--st-gauge`, `--st-hot` | `stroke-gauge`, `stroke-hot` | Vinyl's Stats gauges: the arc's colour, and the soft yellow the arc of a busy GPU takes. Busy is not hot, so it is no alarm. Light mode deepens both |
| `--st-run-dot`, `--st-run-dot-shadow` | `bg-run-dot`, `shadow-run-dot` | Liquid's Stats: the dot of a running engine, and the glow that goes round it (light mode has a deeper green) |
| `--st-gauge-track`, `--st-gauge-sweep`, `--st-gauge-sweep-hot` | none: Liquid's Stats applies them | Liquid's Stats gauges: the track under the arc, the arc's colour, and the amber the arc of a busy GPU takes (light mode has its own three) |
| `--st-rad` | `rounded-look` | A panel's corner radius |
| `--st-buddy-right`, `--st-buddy-bottom`, `--st-buddy-display` | none: `moments/useBuddyPlace.ts` reads them | Where the small buddy sits when the screen marks no spot: its gaps from the right and bottom edges, and `none` to take it off. Set in `styles/buddy.css`, not in a look's tokens |
| `--st-font` | `font-look` | The look's typeface |

The block-done, frame and display tokens are the ones a look may leave out, with `--st-room`, `--st-gutter`, `--st-panel`, `--st-panel-line` and `--st-preview-bg`: they fall back to the value named in the table.

A colour that only one look uses goes in that look's CSS file as a new `--st-…` token, with a line added to this table. Components do not hold hex colours, and `npm run rules` checks it. The one exception is `src/mascots/`, see Mascots.

## Tickets

The owner chose to keep this front end's tickets as small files in `tickets/` on this branch, with one GitHub issue for the whole front end, instead of one issue per ticket. Branches are named `feat/ui-<ticket>`.

## Commands

Run these in `ui/`.

- `npm install`, once
- `npm run dev`, then open `http://localhost:5199/?look=green-room&screen=now&mode=dark`
- `npm run check`: `npm run typecheck`, `npm test`, `npm run rules` and `npm run build`, one after another. It must pass before a pull request. CI runs all but the rules
- `npm run rules`: reads the source for breaks of this file's rules: hex colours outside a look's `tokens.css`, text under 14 px, movement of anything but transform and opacity, something around a Liquid `lg` that cuts the glass off, and a CSS file nothing imports. A line that must break one says why, on it or on the line before, in a comment: `rules-ok: <reason>`
- `npm run contrast -- <look|all> [dark|light]`: with the UI running, measures every text on the four screens and Settings as the browser draws it, and prints those under the WCAG limit (4.5:1, or 3:1 for large text)
- `npm run check:pictures`: with the UI running, compares every screen and moment with the 120 recorded pictures in `baseline/`, and fails when more than 0.10% of a picture differs. After a change that was meant, `node scripts/baseline.mjs --update <look> <screen>` records one screen again, and `node scripts/baseline.mjs record` all of them. The pictures are of the rich level with Buddies off. See [`baseline/README.md`](baseline/README.md)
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
| `jsdom`, `@testing-library/react`, `@testing-library/dom` | A page for the tests named `*.dom.test.tsx`, which check what needs real events and real drawing: holds, waking, setting the timer, scrubbing, the error boundary, the mascot's hop and squash. The second needs the third. Development only. |
| `@fontsource-variable/figtree`, `@fontsource-variable/manrope` | The two typefaces the looks use, as files in the build, so nothing loads from the network. SIL Open Font License. |
| `pngjs`, `pixelmatch` | Read and compare screenshots in `scripts/compare.mjs`. Development only. |

A new dependency needs a line here saying why.

## Not verified yet

- Pages of this app have been loaded on the Car Thing through its browser's debug port, and the memory left was measured, for builds up to the second wave of this work: three pages left 106 to 116 MB available. Before that a Pomodoro page left about 122 MB, and a page with several mascots whose parts moved inside the drawing locked the device. Nothing built since has been on the device. The rest of the app is expected to run unchanged in its browser (guess).
- Real dial turns, button presses, touches and swipes have not been tried with this app on the device (guess: they arrive as described under The dial and the buttons).
- Holding a tile, waking the screen, dragging along the track bar and setting the timer are covered by the jsdom tests. They are expected to work the same with the device's touch screen, dial and buttons (guess).
- `reference/prototype.html` loads its fonts from Google Fonts, so `scripts/reference.mjs` needs the network to redraw the pictures. The app itself bundles its fonts.

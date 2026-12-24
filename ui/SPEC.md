# ui: the Side Thing front end (in progress)

The new front end, built on the branch `feat/frontend-ui`. It will replace `device/ui` once it is finished; until then `device/ui` is the one that runs on the device and this folder does not touch it.

## What it is

- One React app that draws the Car Thing's 800x480 screen, scaled to fit whatever window it is in. Keys 1 to 4 stand in for the four top buttons. The PC draws it first; the backend is connected later.
- Built from small components, so a screen, a look or a mascot can be changed without touching the rest.
- Every look is a folder: its colour tokens, its tab bar and its four screens. Components use Tailwind classes that read the tokens, so a shared component never knows which look is on.

## What it must not do

- No code copied from Nocturne UI. That project is GPL-3.0 and this app is MIT. Its way of organising components is the model, not its code.
- No network loads at run time: no web fonts, no CDN scripts, no remote images.
- No protocol frames in components. Screens take the shapes in `src/data/types.ts`. One adapter will fill those from the protocol when the backend is connected.
- No text under 14 px and no control under 48 px (main controls 60 px or more). The screen is about 4 inches corner to corner.
- Only `transform` and `opacity` are animated, and `prefers-reduced-motion` turns motion off.

## Layout

```
ui/
  src/
    main.tsx, App.tsx     the page and which screen shows
    settings.ts           look, mode, effects, screen: from the address, then saved in the browser
    styles/app.css        Tailwind and the token contract
    looks/ids.ts          the list of looks (no components, so anything may import it)
    looks/registry.ts     each look's parts, by id
    looks/<id>/           one look: tokens.css, Tabs.tsx and its four screens
    components/           pieces any look may use: Stage, Icon, ProgressBar, MiniPlayer, ...
    data/types.ts         what the screens show
    data/sample.ts        made-up data, the same values as the prototype
    data/media.ts, pomodoro.ts   formatting and sums shared by every look, with tests
    state/actions.ts      everything a screen can ask for (play, seek, skip a block, run a tile, ...)
    state/standin.ts      the stand-in for the backend: made-up data that reacts to those actions, with tests
    state/useStandIn.ts   the hook that runs the stand-in and hands out the actions
    input.ts              the dial and buttons as the page hears them
    focus.ts              what the dial does on the screen in front, as a pure function with tests
    moments/              what shows over a screen for a moment: the volume overlay, and more to come
    mascots/              the 39 mascots: engine, one file per version in kinds/, registry, gallery
    settings-page/        the Settings page: model.ts (behaviour), rows.ts (which rows), SettingsPage.tsx (the view)
  reference/
    prototype.html        the approved mock-up, whole. Do not edit it.
    <look>/               that look cut into small files: a picture, the markup and the CSS per screen
  scripts/                screenshot and compare tools
  tickets/                one small file per piece of work
```

Looks are not colour swaps. Each look lays the same data out its own way, so each has its own tab bar and four screens in `looks/<id>/`. What they share is the data, the helpers in `data/`, and the components. A piece first written for one look moves to `components/` when a second look needs it.

## Data and controls

- Every screen is handed all the data (`media`, `pomodoro`, `stats`, `deck`) and an `actions` object, and takes what it shows. A look may put a little of another screen on each one. Its buttons call `actions.togglePlay()`, `actions.runTile(id)` and so on. A screen never changes data itself and keeps none of its own.
- Until the backend is connected, `state/standin.ts` answers the actions with made-up data: the track plays through a short album, the timer counts down and moves through its blocks, a tile that runs says "Done". When the device core is connected, the same actions go to it and the screens do not change.
- `?freeze=1` in the address stops the clock. `scripts/compare.mjs` adds it, so a screenshot shows the same moment every time.
- `?scene=<name>` starts the stand-in in a named situation, one for each mood of the buddy: `quiet` (nothing going on, so it naps), `focus` (only the timer), `music` (a track and no model writing), `writing` (the sample as it is), `hot` (a GPU at 84 °C) and `done` (a block has just ended). They are in `state/scenes.ts`, made of small functions with tests, and `left`, `pc` and `empty` work on top of them. Without `scene` the data is the plain sample, which the comparisons depend on.
- `?scene=story` plays a day in the life, to watch the buddy react: quiet, the timer starts, music starts, the next track, a model writes and finishes, a GPU gets hot and cools, five minutes are left, the block ends, the PC sleeps and wakes. It takes 84 seconds and starts again. `&speed=4` runs it four times faster (0.25 to 20), and the clock of the track and the timer with it; `speed` does nothing without the story. With `?freeze=1` it stays on its first step.
- `?live=1` makes the stats move: loads, sparklines, memory, tokens per second, and a GPU's temperature following its load. They wander around the numbers the scene set, so the mood does not change by itself, and the same run gives the same numbers every time (`state/drift.ts`). In the story they always move. Otherwise they stand still.

On the device the buttons are expected to arrive as these same keys and the dial as a sideways wheel, as recorded for `device/ui` in `docs/input-map.md` (guess: not rechecked with this app).

| Control | On a PC | What it does |
| --- | --- | --- |
| Swipe | a quick sideways stroke of a finger, or of the mouse with its button down | Left goes to the next screen and right to the one before, round and round. Not while Settings, the buddy home or the block-done screen is up. The tap a swipe would end in is swallowed |
| Buttons 1 to 4 | keys 1 to 4 | A tap shows Now playing, Pomodoro, Stats or Deck. Held, it peeks at that screen until let go |
| Dial turn | Left and Right arrows, or the mouse wheel | Now playing and Stats: the volume. The volume overlay shows while the dial turns and for 1.2 s after |
| | | Now playing, after a tap on the track bar or its times: 5 seconds back or forward a step, with no volume overlay |
| | | Deck: moves a highlight over the tiles in reading order, round and round. With no tiles it is the volume |
| | | Pomodoro: moves a highlight over start or pause, skip and reset, round and round |
| Dial press | Enter | Uses what is highlighted: runs the tile, or presses the control. While scrubbing it only ends that |
| | | With nothing highlighted: starts or pauses the timer on Pomodoro, plays or pauses the music elsewhere |
| Dial hold | Enter held for 0.6 s | Opens Settings. A hold never also counts as a press |
| | | Deck, on a highlighted tile that needs a hold (Sleep, Shut down): holds that tile instead, from the moment the dial goes down. A short press does not run it |
| Settings button (the small fifth one) | m | Opens Settings, and closes it |
| Back | Escape | In Settings: leaves a row, then closes the page. On a screen: ends scrubbing, or takes the highlight away |

What opens Settings is not settled, so it is one constant, `OPEN_SETTINGS_WITH` in `App.tsx`.

The dial belongs to the screen in front. `focus.ts` decides what each input means there: a state (which tile or control is highlighted, whether the dial is scrubbing, whether a tile is being held), the events, and what the app should do. `App.tsx` only says what is in front, passes the input on and does what comes back. Settings, the block-done screen, the buddy home and the PC-off screen still take the dial first.

- The highlight appears with the first turn: a step right lands on the first item, a step left on the last. It goes after 6 seconds without dial input. Scrubbing ends after 4 seconds without a turn. Both go when the screen changes or something comes over it. Until the dial is used, no screen looks any different.
- A screen is handed `focus` (`index` and `scrubbing`). It puts `data-focus` on the button of the highlighted tile or control and draws the ring in its own way with `outline-acc`. The outline is on the button itself, because Liquid's glass may not be wrapped. The ring comes and goes at once, since only `transform` and `opacity` may be animated.
- A deck shows 8 tiles at most, and every Pomodoro screen shows its three controls in the order of `POMODORO_CONTROLS`. A look that shows others must change `focus.ts` with it.
- Now playing makes its bar tappable with `components/ScrubZone.tsx`, a see-through button at least 48 px high over the bar and its times, and passes `selected` to `ProgressBar`, which then draws a thicker accent bar with a big handle over the space around it. Nothing else on the screen moves.
- `?focus=2` starts with the third tile or control highlighted (they count from 0), and `?scrub=1` with the track bar selected. With `?freeze=1` they stay, for screenshots.

### Moments

A moment is something shown over whatever screen is up: the volume while the dial turns, a hold being confirmed, a block ending. Moments live in `src/moments/`, are drawn by `App.tsx` over the screen, and use only the shared token classes, so one moment serves every look. `?moment=<name>` keeps one on screen for a screenshot, and `node scripts/compare.mjs <look> moment-<name>` scores it against the prototype (names: `vol`, `hold`, `done`, `peek`, `frame`, `alert`, `glance`).

A deck tile with `hold: true` (Sleep, Shut down) never runs on a plain press. Its button takes `{...holdProps(tile, actions)}` from `moments/holdProps.ts`: a finger going down starts a hold, the hold overlay fills over 1.5 s, and only a hold that lasts runs the tile. Letting go, or sliding off, cancels it. `moments/hold.ts` holds the sums, with tests.

When a Pomodoro block runs out the timer stops with `pomodoro.finished` set to the block that ended and `current` already on the next one. The block-done screen shows over any screen until the person starts the next block (its first button, or a dial press) or skips it. `?left=5` starts with five seconds left on the block, to watch it happen.

A top button held for 350 ms peeks at its screen (Now playing, Pomodoro or Stats) for as long as it stays down, and is not a tap. A tap switches screens when the button comes up. While a block runs and another screen is up, the timer frame shows its progress around the edge; a page frozen with `?freeze=1` leaves the frame out, so a screenshot shows the screen alone.

Always-on: after the screen has been left alone for the time set in Settings (off, 1 min, 5 min), the always-on display takes over, dim on black. The first press, turn or touch only wakes the screen and does nothing else. Brightness below 100% puts a dark layer over everything (`moments/idle.ts`); on the device the backlight should do this instead (guess: not tried). The default is 100%, so the looks show as designed. A page frozen with `?freeze=1` never dims or goes idle. `?idle=3` makes the always-on display take over after three seconds.

### Mascots

Thirteen characters, three versions of each, in `src/mascots/`. Each version is one file in `kinds/` holding a `MascotSpec`: its own shapes as SVG text and a few switches for the parts all mascots share (eyes, mouth, arms, headphones). `engine.ts` puts one together for a state (`idle`, `typing`, `hot`, `cheer`, `music`, `nap`), `Mascot.tsx` shows it, and `registry.ts` lists them, groups the versions into families and says which mascot belongs to which look. Their colours and movement are in `mascots.css`.

The drawings were brought over from the approved prototype as they were drawn there, so the mascots are the two exceptions to this app's rules: they are built as SVG text and set as markup (all of it written in this repo, never from outside), and `src/mascots/` may use fixed colours. Do not redraw one in JSX: change its shapes in its `kinds/` file.

`?gallery=mascots` shows them all, `&mascot=wave` one in all six states, and `&state=music&still=1` one alone. `node scripts/mascot-compare.mjs <mascot|all> [look] [dark|light]` scores each state against the prototype's drawing and must stay at 0.00%.

The buddy is the mascot the settings ask for (`buddyFor` in `mascots/buddy.ts`): the look's own, or a chosen character, in one of its three versions. What it is doing comes from the data (`moodOf` in `mascots/mood.ts`): it cheers when a block ends, sweats over a hot GPU, types along with a model, listens to music, watches the timer, and naps when nothing is going on. Buddies are one switch in Settings, off to begin with. On, a small buddy stands on the four screens, and the always-on display is the dimmed Buddy home (below). `?moment=aod` shows the always-on display with the buddy and `?moment=glance` the plain one without.

PC off: `pcOn` in the data is false while the PC is off or asleep. Now playing, Stats and Deck then give way to the PC-off screen (`moments/PcOff.tsx`): the date and time, the timer, and what comes back when the PC wakes. The Pomodoro screen stays, because the device runs the timer itself. The tabs of those three screens fade to about a third, all but the tab of the screen in front, and can still be pressed: `App` hands each look's `Tabs` the list as `dim`, and the look fades the label itself, never anything that holds Liquid's glass. The dial no longer turns the volume, a dial press starts and pauses the timer from anywhere, and only the timer can be peeked at. `?pc=off` starts that way.

Nothing to show: with no track (an empty `media.title`) Now playing gives way to `moments/Empty.tsx` saying "Nothing playing", and a Deck with no tiles to "No tiles yet", each with the buddy napping beside the words when Buddies is On. These two screens were not in the approved mock-ups (guess: a first design). `?empty=now`, `?empty=deck` or `?empty=all` starts that way.

Movement shared by every look is in `styles/motion.css`: a screen's parts rise in one after another when it arrives (not on Liquid, whose glass cannot see through a moving parent), and a button gives a little when pressed. Only transform and opacity move, an animation is never left applied after it ends, and nothing moves on a frozen page, at the lite effects level, or when the system asks for less motion. Movement that belongs to one look (Aurora's drifting colours, Liquid's light) goes in that look's own CSS under the same conditions.

With Buddies switched on, a small buddy (`moments/CornerBuddy.tsx`) sits in the bottom right corner of the four screens. `styles/buddy.css` moves it where a look has something in that corner and takes it off the screens with no free corner (guess: first placements, to be looked at). `?buddyShows=on` asks for it in the address.

A tap on the small buddy opens the Buddy home (`moments/BuddyHome.tsx`): the buddy, large, in a room of its own over the whole stage. Back, a dial press or a top button closes it, and the button also shows its screen. Settings opening, a block ending or the PC going off closes it too. What stands in the room comes from what is going on (`propsFor` in `mascots/home.ts`, with tests): a desk and laptop while a model writes, a speaker while music plays, a thermometer over a hot GPU, a lamp and a drawn shade for a nap, a card with the time left while a block runs, and a line saying the PC is asleep. The window shows the sun by day and the moon from 19:00 to 06:00. Every 20 to 40 seconds a paper plane, a leaf or, at night, a firefly crosses the room and the buddy leans to watch it (`moments/usePasserBy.ts`). A tap on the big buddy makes it hop and speak. A dial turn still sets the volume, and the buddy says the level in place of the overlay. With Buddies on, the home is also the always-on display, and there the first touch only wakes the screen. The room falls away then: on black, at low strength, are the buddy, the clock and one line for the most useful thing going on (a hot GPU, the running block, a model writing, the track, the PC being asleep, in that order), or what the buddy is saying. A passer-by still crosses, faintly. It uses the look's dark colours in light mode too, because dark words and outlines would be lost on black. `?moment=home` holds it open, with Buddies on, and `?home=fast` shortens the wait between passers-by to 3 seconds. How it runs on the Car Thing has not been measured (guess: light enough, as only the buddy, two rings and one passer-by ever move).

A screen can give the buddy a place of its own by marking one element inside `<main>`. This wins over `styles/buddy.css`, also on a screen the buddy is otherwise taken off. The buddy is always kept whole on the stage, and slides from one place to the next.

| Attribute | Value | Meaning |
| --- | --- | --- |
| `data-buddy-spot` | none needed | The buddy stands at this element. The first one that is drawn counts |
| `data-buddy-at` | `above` (the default) | On top of the element, its feet on the top edge |
| | `left`, `right` | Beside the element, its feet level with the bottom edge |
| | `top-left`, `top-right`, `bottom-left`, `bottom-right` | Inside that corner of the element |
| `data-buddy-shift` | 0 to 1, 0.5 if left out | For `above` only: how far along the element's width it stands. Give it the share of a block gone and the buddy walks along the progress bar |

`mascots/spot.ts` holds the sums, with tests, and `moments/useBuddyPlace.ts` does the measuring. The buddy is 76 px square, and the mascot itself takes a tap, so a spot must not put it over anything that can be pressed.

The buddy reacts to what your hand does. It leans the way the dial turns for 0.4 s. It looks worried (the `hot` face) while Sleep or Shut down is being held. The volume and hold overlays darken the screen, so in those two moments the buddy comes out on top of them, unless its square or its bubble would cover what the overlay shows: the volume arc, or an element marked `data-overlay-box` (the big number, the hold card). There it stays underneath. `moments/aboveOverlay.ts` holds the sums, with tests. Tapped in its home, it hops and says the next of a few friendly lines (`PET_LINES` in `mascots/says.ts`). A tap on the small one does not reach the screen under it. Its bubble goes to its left where a whole line fits there, and to its right otherwise.

The corner buddy also notices you and speaks up. Left alone for 45 seconds with nothing louder going on it dozes off, and it hops once when the next press or turn wakes it. For a moment worth a glance it says one short line in a bubble for a few seconds (`sayAbout` in `mascots/says.ts`): a new track, five minutes left on a block, a GPU getting hot or cooling, a model finishing, the PC going to sleep or coming back. `?drowsy=2` shortens the wait and `?moment=says` holds a bubble up.

Antics are the little things a calm buddy does by itself (`mascots/antics.ts`): a spin, a wiggle, a stretch, a squash, two hops, a look around, a short walk, a nod, a slow dip. One plays at random every 12 to 30 seconds, never the same one twice in a row, on any `Mascot` given `antics`, which the small buddy and the one in the Buddy home are. They play only while the buddy is idle or napping, and a napping one only nods or dips. Each moves the whole mascot as one piece, with transform and opacity on its wrapper (`mascots/antics.css`), because moving parts inside the drawing is what cost the Car Thing its memory. None play on a frozen page or for someone who has asked for less motion. `?antics=fast` shortens the wait to 2 seconds.

On the Car Thing (the lite effects level) nothing inside a mascot moves: drawn that way, one moving mascot cost 30 to 70 MB there. The mascot moves as one piece instead, bobbing, swaying, jumping or shaking with its state.

The flipbook is how a mascot still blinks, looks about and moves its arms there. For a mascot, a state and a size, up to 24 poses are drawn once, side by side, into one wide picture, and the picture slides behind a window one frame wide (`steps()` on a transform), so nothing is drawn again while it plays. It is used at the lite effects level only, and never on a `still` mascot, on a frozen page or for someone who has asked for less motion. Until it is ready, or if it cannot be made, the drawing shows and moves as one piece as above. Antics, the hop and the lean play on top of it.

- The clips, one for each state, are lists of parts and where each part is at which frame, in `mascots/flipbook.ts`. Change a movement there. A mascot without a part is not affected by it, and `idle` must start at rest. `flipbook.test.ts` checks both the limit of 24 frames and that every part named exists.
- `mascots/useFlipbook.ts` draws the mascot once out of sight on the stage, copies the colours each part ended up with into the strip (a picture cannot see the page's CSS), and paints the strip to a canvas. A canvas and not an `<img>` of the SVG: without a graphics chip the browser drew the SVG again at every step. Blurs are left out as they are elsewhere at this level, a few faint lines stand in for the glow of lava, and words use the system's font.
- The six strips used last are kept as text, about 25 to 125 KB each. The pixels exist only while a mascot is on show: about 0.9 MB for the 76 px buddy and 8 MB for one of 230 px, at 24 frames (width x height x 4 bytes; not measured on the Car Thing (guess)). With six on show at once, any more move as one piece.
- `?flipbook=1` uses it at the rich level too, and `?flipbook=frame0` holds it on that frame.

### The Settings page

`settings-page/model.ts` is how the page behaves, as a pure function with tests: a list of rows; a short row changes in place as the dial turns and applies at once; a long row (Look) opens its own page of choices and changes only on a press. `rows.ts` says which rows there are and how they map to `Settings`. `SettingsPage.tsx` only draws the state and reports touches. While the page is open the dial belongs to it.

## The token contract

Set by every look in `looks/<id>/tokens.css` on `[data-look="<id>"]`, with a second block for `[data-mode="light"]`. A look sets the tokens its own screens use; it does not have to set another look's. A shared component that reads a token the look does not set draws nothing there, so a look that reuses `MiniPlayer`, `DeckTile` or `CoverArt` must set their tokens too. Use them through Tailwind only.

| Token | Tailwind | Meaning |
| --- | --- | --- |
| `--st-fg` | `text-fg`, `bg-fg/8` | Text colour, as `r g b` |
| `--st-bk` | `bg-bk` | Screen background, as `r g b` |
| `--st-room` | `bg-room`, `text-room`, `fill-room`, `stroke-room` | The walls of the Buddy home, as `r g b`, and whatever there is drawn in the wall's colour. A look that leaves it out gets `--st-bk`. Only Liquid sets it, white in light mode, where its `--st-bk` stays blue |
| `--st-shade` | `shadow-shade/55` | What shadows are made of: black in dark, white in light, as `r g b` |
| `--st-acc` | `bg-acc`, `text-acc` | The look's accent |
| `--st-ink` | `text-ink` | Text on top of the accent |
| `--st-surf`, `--st-line` | `bg-surface`, `border-line` | A panel and its border |
| `--st-card`, `--st-card-shadow` | `bg-card`, `shadow-card` | A flat list card, and its whole shadow (none in dark, a lift in light) |
| `--st-chip` | `bg-chip` | The fill of a quiet pill or chip |
| `--st-off` | `bg-off` | The dot that means an engine is not running |
| `--st-mini`, `--st-mini-shadow` | `bg-mini`, `shadow-mini` | The mini player bar and its whole shadow (offset, blur and colour) |
| `--st-tile`, `--st-tile-shadow` | `bg-tile`, `shadow-tile` | A deck tile or a page chip, and its whole shadow (none in dark, a lift in light) |
| `--st-tile-ink` | `text-tile-ink` | The glyph drawn on a tile's gradient square |
| `--st-tile-glyph-shadow` | `drop-shadow-tile-glyph` | Car Mode's Deck: the whole drop shadow under a tile's big glyph, in the screen's background colour |
| `--st-tile-1` to `--st-tile-8` | none: `DeckTile` applies it | The eight icon-square gradients of the Deck screen, in tile order |
| `--st-tile-1-ink` to `--st-tile-8-ink` | `text-tile-1-ink` … `text-tile-8-ink` | Bento: the colour of the glyph on each tile's tinted square, in tile order |
| `--st-wash` | none: `Stage` applies it | A background image for the whole screen, or `none`. A look may set it per screen with `[data-screen="now"]` |
| `--st-cover` | none: `CoverArt` applies it | The cover art of what is playing, drawn as gradients, or `none` |
| `--st-disc` | none: a look's Now playing applies it | The record behind the cover, drawn as gradients, or `none` |
| `--st-art-shadow` | `shadow-art` | Aurora's and Liquid's Now playing: the cover's whole shadow — its lift, and the light along its top edge |
| `--st-play-shadow` | `shadow-play` | Aurora Now playing: the glow under the play button, in the button's own colour |
| `--st-dial-ticks`, `--st-dial-sweep-mask` | none: Vinyl's Pomodoro applies them | The timer dial: its ticks, and the mask that keeps the accent sweep on the rim. The sweep itself is built by the screen from the share of the block gone |
| `--st-sub` | `text-sub` | Secondary text |
| `--st-faint` | `text-faint` | Text dimmer than secondary, such as a tab that is not the current one |
| `--st-meta`, `--st-clock` | `text-meta`, `text-clock` | Liquid's Now playing: the app-and-device label above the title, and the track clock (a near-black in light, where the prototype dims these differently to its own text colour) |
| `--st-caption` | `text-caption` | Liquid's Stats: the one line under a gauge's figure — the plain colour at 82%, which is a different near-black in light from `--st-meta`'s |
| `--st-knob-a`, `--st-knob-b` | `from-knob-a`, `to-knob-b` | Vinyl: the two ends of the gradient on a round knob |
| `--st-knob-face` | none: Vinyl's Deck applies it | A round knob's face, as one gradient |
| `--st-knob-shadow`, `--st-knob-ok-shadow` | `shadow-knob`, `shadow-knob-ok` | A round knob's whole shadow, and the whole shadow it takes once it has run |
| `--st-track-knob`, `--st-track-knob-shadow` | `shadow-track-knob`; the face: none, `ProgressBar` applies it | Liquid's track bar: the chunky `knob="big"` handle's gradient face, and its whole shadow (a lift and a pale ring) |
| Liquid's glass | the class `lg` (and `lg on` for a filled one), from `looks/liquid/glass.css` | Liquid: glass that bends what is behind it, with a bright rim and a highlight. It needs pseudo-elements and an SVG filter, so it is a class the look owns, not tokens. Never put `lg` inside an element that is animated or has `overflow-hidden`, a `transform` or a `filter`: that cuts the glass off from the picture behind it |
| `--st-text-shadow` | `[text-shadow:var(--st-text-shadow)]` | Liquid's Now playing and Deck: the soft shadow under words set straight on the wallpaper; `none` in light |
| `--st-glass`, `--st-glass-line`, `--st-glass-shadow` | `style={{ backgroundImage: "var(--st-glass)" }}`, `border-glass-line`, `shadow-glass` | Aurora: a glass panel (its fill is a gradient, so it is applied as an image), its edge and its whole shadow. Pair with `backdrop-blur-[24px]` |
| `--st-control-line` | `border-control-line` | Aurora: the edge of a round control button next to the play button (its fill is `--st-chip`) |
| `--st-ring-track`, `--st-ring-sweep-a`, `--st-ring-sweep-b` | none: Aurora's Pomodoro applies them | Aurora's Pomodoro ring: the track under the sweep, and the two ends of the sweep's gradient (the same colour twice in light mode, where the sweep is flat) |
| `--st-tabs-bg`, `--st-tabs-line`, `--st-tabs-shadow`, `--st-tab-on`, `--st-tab-on-shadow` | used by Aurora's `Tabs` | Aurora: the pill that holds the tabs, and the current tab on it |
| `--st-blob-1` to `--st-blob-3` | `bg-blob-1` … | Aurora: the three blurred lights behind every screen, drawn by its `Backdrop`; a look may set them per screen |
| `--st-run`, `--st-run-ink` | `bg-run`, `text-run-ink` | Aurora's Stats: the chip saying an engine is running, and its ink. Both stay the same colour in light mode |
| `--st-gauge-1a` to `--st-gauge-4b` | none: Aurora's Stats applies them | Aurora's Stats: the two ends of each of the four gauge arcs, in gauge order; the track under them is `--st-ring-track` |
| `--st-blobi-shadow` | `shadow-blobi` | Aurora's Deck: the whole shadow of a tile's gradient square (a light top edge and a lift, which turns pale in light mode) |
| `--st-frost`, `--st-frost-line` | `bg-frost`, `border-frost-line` | Canvas: a frosted panel over the picture and its edge. Pair with `backdrop-blur-[20px]` |
| `--st-spark`, `--st-hot-bar` | `bg-spark`, `text-spark`, `bg-hot-bar` | Canvas's Stats: the mint of its wide sparkline and of a running engine's dot, and the bar of a reading that has run hot. Both stay the same colour in light mode |
| `--st-title-shadow` | `text-shadow-title` | Canvas: the whole text-shadow glow under Now playing's big title |
| `--st-num-shadow` | `text-shadow-num` | Canvas: the whole text-shadow glow under Pomodoro's big time |
| `--st-done`, `--st-done-ink` | `bg-done`, `text-done-ink` | Canvas's Deck: the mint disc marking a tile that has run, and the check drawn on it. Both stay the same colour in light mode |
| `--st-tab`, `--st-tab-shadow`, `--st-ok` | `bg-tab`, `shadow-tab`, `bg-ok` | Bento: the card under the current tab and its whole shadow, and the colour of something that is on or done |
| `--st-idle` | `bg-idle` | Bento: the dot of a Pomodoro block that is not the one running |
| `--st-track`, `--st-control`, `--st-rule`, `--st-soft` | `bg-track`, `text-control`, `border-rule`, `text-soft` | Mono's and Car Mode's greys: the empty part of a bar, the transport icons, the hairlines between tiles, a tile's name |
| `--st-warn`, `--st-bad` | `text-warn`, `text-bad` | Warning and danger |
| `--st-gauge`, `--st-hot` | `stroke-gauge`, `stroke-hot` | Vinyl's Stats gauges: the arc's colour, and the hotter one a hard-working gauge takes (the slice keeps both into light mode) |
| `--st-run-dot`, `--st-run-dot-shadow` | `bg-run-dot`, `shadow-run-dot` | Liquid's Stats: the dot of a running engine, and the glow that goes round it (both stay the same colour in light mode) |
| `--st-gauge-track`, `--st-gauge-sweep`, `--st-gauge-sweep-hot` | none: Liquid's Stats applies them | Liquid's Stats gauges: the track under the arc, the arc's colour, and the warm end a gauge takes once it is working hard (all three are the accent in light mode) |
| `--st-rad` | `rounded-look` | A panel's corner radius |
| `--st-font` | `font-look` | The look's typeface |

A colour that only one look uses goes in that look's CSS file as a new `--st-…` token, with a line added to this table. Components do not hold hex colours. The one exception is `src/mascots/`, see Mascots.

## Tickets

The owner chose to keep this front end's tickets as small files in `tickets/` on this branch, with one GitHub issue for the whole front end, instead of one issue per ticket. Branches are named `feat/ui-<ticket>`.

## Commands

Run these in `ui/`.

- `npm install`, once
- `npm run dev`, then open `http://localhost:5199/?look=green-room&screen=now&mode=dark`
- `npm run typecheck`, `npm test`, `npm run build`: all three must pass before a pull request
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
| `jsdom`, `@testing-library/react`, `@testing-library/dom` | A page for the tests named `*.dom.test.tsx`, which check that holds and waking are wired to real events. The second needs the third. Development only. |
| `@fontsource-variable/figtree`, `@fontsource-variable/manrope` | The two typefaces the looks use, as files in the build, so nothing loads from the network. SIL Open Font License. |
| `pngjs`, `pixelmatch` | Read and compare screenshots in `scripts/compare.mjs`. Development only. |

A new dependency needs a line here saying why.

## Not verified yet

- Nothing in this folder has run on the Car Thing. The built app is expected to run unchanged in its browser (guess).
- `reference/prototype.html` loads its fonts from Google Fonts, so `scripts/reference.mjs` needs the network to redraw the pictures. The app itself bundles its fonts.

# 002-mini-player: Mini player bar

**Needs:** 001 (for `ProgressBar.tsx`)

## Goal

Pomodoro, Stats and Deck all end with the same thin bar that shows what is playing: a small cover, title, artist, the track bar and the controls the slice shows. Build it once as `MiniPlayer`, taking `media` as its prop. Find it at the bottom of the slice's markup. Also read `ui/src/screens/NowPlaying.tsx` and `ui/src/components/ProgressBar.tsx`, and reuse the cover art by moving `CoverArt` into `ui/src/components/CoverArt.tsx` (you may change `NowPlaying.tsx` only for that import).

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/green-room/pomodoro.html`: the prototype's markup for this screen
- `ui/reference/green-room/look.css`: every CSS rule the prototype applies in this look, shared ones included
- `ui/src/data/types.ts` and `ui/src/data/sample.ts`
- `ui/src/components/Icon.tsx`, `ui/src/components/Tabs.tsx` (as an example of the style)
- `ui/src/styles/app.css` and `ui/src/looks/green-room.css`
- `ui/src/screens/NowPlaying.tsx` and `ui/src/components/ProgressBar.tsx`

## Change only

- `ui/src/components/MiniPlayer.tsx` (new)
- `ui/src/components/CoverArt.tsx` (new: the cover art moved out of `NowPlaying.tsx`)
- `ui/src/screens/NowPlaying.tsx` (only to import `CoverArt` from its new file)
- `ui/src/screens/Pomodoro.tsx` (only to place the bar at the bottom, above the placeholder's space)
- `ui/src/looks/green-room.css`, `ui/src/styles/app.css`, `ui/SPEC.md` (only to add tokens)

## How to build it

- Rebuild the prototype's layout with Tailwind classes. Take sizes, weights, gaps and positions from the slice's markup and CSS. The tab bar and the screen's background already exist: build what is inside `.main`.
- Use the token classes (`text-fg`, `bg-surface`, `text-acc`, `text-sub`, `rounded-look`). The prototype's `--g` is `acc`, `--sub` is `sub`, `rgba(var(--fg),.07)` is `bg-fg/7`.
- A colour that has no token goes into `green-room.css` as a new `--st-…` token, with a light-mode value, a line in `app.css`'s `@theme inline` block, and a line in the SPEC's table. No hex colours in the component.
- All values come from the props. No text or number from the sample data is typed into the component.
- Buttons are real `<button type="button">` elements with an `aria-label` when they only show an icon. They do nothing yet.
- Nothing under 14 px. No control under 48 px.

## Check

```
npm run typecheck
npm test
npm run dev          (leave it running in another terminal)
node scripts/compare.mjs green-room pomodoro dark
node scripts/compare.mjs green-room pomodoro light
```

## Done when

- In both compare runs, the text pieces that belong to the bar (title, artist, position) are marked `OK`. The rest of the Pomodoro screen is ticket 003's.
- The bar is 56 px tall at the bottom of the screen, as in the picture `ui/reference/green-room/pomodoro-dark.png` (a reviewer checks the picture).
- `node scripts/compare.mjs green-room now dark` gives the same result as before this ticket.

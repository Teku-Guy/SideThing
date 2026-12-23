# 001-now-playing: Now playing screen, Green Room

**Needs:** nothing

## Goal

Build the Now playing screen: cover art on the left, the source line, title and artist, the track bar with both times, the transport row (back 10, previous, play or pause, next, forward 10) and the volume bar. The cover art in the prototype is a drawn sunset made of CSS gradients: rebuild it as a small `CoverArt` piece inside `NowPlaying.tsx`. The screen's warm background gradient belongs to this screen in this look.

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/green-room/now.html`: the prototype's markup for this screen
- `ui/reference/green-room/look.css`: the prototype's CSS for this look
- `ui/src/data/types.ts` and `ui/src/data/sample.ts`
- `ui/src/components/Icon.tsx`, `ui/src/components/Tabs.tsx` (as an example of the style)
- `ui/src/styles/app.css` and `ui/src/looks/green-room.css`

## Change only

- `ui/src/screens/NowPlaying.tsx`
- `ui/src/looks/green-room.css`, `ui/src/styles/app.css`, `ui/SPEC.md` (only to add tokens)
- `ui/src/components/ProgressBar.tsx` (new: the track bar with its knob, also used for volume)

## How to build it

- Rebuild the prototype's layout with Tailwind classes. Take sizes, weights, gaps and positions from the slice's markup and CSS. The tab bar already exists: build what is inside `.main`.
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
node scripts/compare.mjs green-room now dark
node scripts/compare.mjs green-room now light
```

## Done when

- Both compare runs report under 6% differing pixels, and no area of the grid is over 25%.
- The text list has the same words as the slice, each within 4 px of the prototype's place and at the same size and weight.
- Play shows the pause icon when `media.playing` is true and the play icon when false.

# 004-stats: Stats screen, Green Room

**Needs:** 002

## Goal

Build the Stats screen above the mini player: the PC's name with its hint, CPU, RAM, one card per GPU, and one row per engine. Also read `ui/src/components/MiniPlayer.tsx`. The sample histories are not the prototype's, so the sparkline shapes will differ from the picture: match their size, place and colours. The line "Hold 3 for the next PC" is fixed text. It must work for one GPU or two, and for an engine that is not running. A GPU at 85% load or more is drawn in the warning colour, as the prototype does for GPU 0.

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/green-room/stats.html`: the prototype's markup for this screen
- `ui/reference/green-room/look.css`: every CSS rule the prototype applies in this look, shared ones included
- `ui/src/data/types.ts` and `ui/src/data/sample.ts`
- `ui/src/components/Icon.tsx`, `ui/src/components/Tabs.tsx` (as an example of the style)
- `ui/src/styles/app.css` and `ui/src/looks/green-room.css`
- `ui/src/components/MiniPlayer.tsx`

## Change only

- `ui/src/screens/Stats.tsx`
- `ui/src/components/Sparkline.tsx` (new: a small line chart of a `number[]` history, as the slice draws under each figure)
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
node scripts/compare.mjs green-room stats dark
node scripts/compare.mjs green-room stats light
```

## Done when

- Both compare runs report under 8% differing pixels, and no area of the grid is over 30%.
- Both compare runs end with `text pieces to fix: 0`, or only pieces another ticket owns are left.
- With the second GPU removed from the sample (try it, then put it back), nothing overflows or overlaps.

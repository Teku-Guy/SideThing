# 047: Green Room's cover breathes

**Needs:** nothing

## Goal

On Green Room's Now playing the cover art stands still. In the prototype it breathes with the music: it grows very slightly and back, for as long as music is playing, and holds still when paused.

- The cover: `transform: scale(1.018)` at the end, 3.2 s, `infinite alternate`, easing `cubic-bezier(0.65, 0, 0.35, 1)`.
- It moves only while music is playing. `NowPlaying.tsx` knows that from `media.playing`: put `data-breathe` on the cover's element only when it is true (`data-breathe={media.playing || undefined}`), and point the rule at `[data-breathe]`.

If the cover is drawn by the shared `CoverArt` component, wrap nothing and change nothing in `CoverArt`: put the attribute on the element in `NowPlaying.tsx` that already holds the cover.

## Rules for movement (all of them apply)

- Write the movement as CSS in the new file named under "Change only", and import that file in `ui/src/styles/app.css` on the line after the look's `tokens.css` import.
- Every rule starts with `[data-stage][data-look="green-room"][data-fx="rich"]:not([data-frozen])` and sits inside `@media (prefers-reduced-motion: no-preference) { ... }`, exactly as `ui/src/styles/motion.css` does it. That keeps it off the Car Thing, off screenshots, and off for people who asked for less motion.
- Only `transform` and `opacity` may be animated. Never `filter`, a colour, a size or a position.
- Name every `@keyframes` with the look's name first, such as `aurora-drift-1`.
- To point a rule at an element, add a `data-` attribute to that element in the component (for example `data-drift="1"`). Do not change any class, size or position in the component: with the page frozen it must look exactly as it does now.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/styles/motion.css` (the finished example), `ui/src/styles/app.css`
- `ui/src/looks/green-room/NowPlaying.tsx`, `ui/src/components/CoverArt.tsx`

## Change only

- `ui/src/looks/green-room/motion.css` (new)
- `ui/src/looks/green-room/NowPlaying.tsx` (only to add the `data-` attribute)
- `ui/src/styles/app.css` (one `@import` line)

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is). Run the compare commands once before you change anything and note their two lines.

```
npm run typecheck
npm test
npm run build
node scripts/compare.mjs green-room now dark
node scripts/compare.mjs green-room now light
```

## Done when

- `npm run typecheck`, `npm test` and `npm run build` pass, and the build prints no CSS warning.
- Every compare gives the same `differing pixels:` and `text pieces to fix:` lines as before you started (the compare pages are frozen, so nothing may have moved).
- Every rule in the new file follows the rules above.

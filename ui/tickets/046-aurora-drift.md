# 046: Aurora's colours drift

**Needs:** nothing

## Goal

Aurora's background is three soft blobs of colour, drawn in `Backdrop.tsx`, and they stand still. In the prototype they drift slowly, each on its own path, so the colour behind the screen is never the same twice. Make them drift.

The three paths, as the prototype has them, each running forwards then backwards for ever (`infinite alternate`) with the easing `cubic-bezier(0.65, 0, 0.35, 1)`:

- first blob, 16 s: at 50% `translate(190px, 110px) scale(1.25)`, at the end `translate(60px, 220px) scale(0.95)`
- second blob, 20 s: at 50% `translate(-230px, -90px) scale(1.2)`, at the end `translate(-80px, -230px) scale(1.05)`
- third blob, 13 s: at 50% `translate(-260px, 120px) scale(1.3)`, at the end `translate(-420px, 30px) scale(0.9)`

The prototype also turns the blobs' hue as they move. Leave that out: it animates a filter.

## Rules for movement (all of them apply)

- Write the movement as CSS in the new file named under "Change only", and import that file in `ui/src/styles/app.css` on the line after the look's `tokens.css` import.
- Every rule starts with `[data-stage][data-look="aurora"][data-fx="rich"]:not([data-frozen])` and sits inside `@media (prefers-reduced-motion: no-preference) { ... }`, exactly as `ui/src/styles/motion.css` does it. That keeps it off the Car Thing, off screenshots, and off for people who asked for less motion.
- Only `transform` and `opacity` may be animated. Never `filter`, a colour, a size or a position.
- Name every `@keyframes` with the look's name first, such as `aurora-drift-1`.
- To point a rule at an element, add a `data-` attribute to that element in the component (for example `data-drift="1"`). Do not change any class, size or position in the component: with the page frozen it must look exactly as it does now.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/styles/motion.css` (the finished example), `ui/src/styles/app.css`
- `ui/src/looks/aurora/Backdrop.tsx`

## Change only

- `ui/src/looks/aurora/motion.css` (new)
- `ui/src/looks/aurora/Backdrop.tsx` (only to add `data-` attributes)
- `ui/src/styles/app.css` (one `@import` line)

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is). Run the compare commands once before you change anything and note their two lines.

```
npm run typecheck
npm test
npm run build
node scripts/compare.mjs aurora now dark
node scripts/compare.mjs aurora stats light
```

## Done when

- `npm run typecheck`, `npm test` and `npm run build` pass, and the build prints no CSS warning.
- Every compare gives the same `differing pixels:` and `text pieces to fix:` lines as before you started (the compare pages are frozen, so nothing may have moved).
- Every rule in the new file follows the rules above.

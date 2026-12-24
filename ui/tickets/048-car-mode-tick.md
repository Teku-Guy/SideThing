# 048: Car Mode's colon ticks

**Needs:** nothing

## Goal

On Car Mode's Pomodoro screen the time left is written in very large figures with a colon between minutes and seconds. In the prototype the colon ticks: it fades to a quarter strength and back every two seconds, like a clock's, while the timer runs, and holds steady when paused.

- The colon: `opacity: 0.25` at 50%, 2 s, `infinite`, easing `cubic-bezier(0.65, 0, 0.35, 1)`.
- It ticks only while the timer is running (`pomodoro.running`): put `data-tick` on the colon's element only then (`data-tick={pomodoro.running || undefined}`), and point the rule at `[data-tick]`.

If the time is written as one piece of text today, split it into the minutes, a `<span>` holding the colon, and the seconds, without changing any size, spacing or class of the whole: with the page frozen it must look exactly as it does now, and the compare's text list must still find the time. If the compare then reports the time as `MISSING` or `EXTRA`, the split changed how the text is laid out: undo it, leave the component as it was, and say so in your last message.

## Rules for movement (all of them apply)

- Write the movement as CSS in the new file named under "Change only", and import that file in `ui/src/styles/app.css` on the line after the look's `tokens.css` import.
- Every rule starts with `[data-stage][data-look="car-mode"][data-fx="rich"]:not([data-frozen])` and sits inside `@media (prefers-reduced-motion: no-preference) { ... }`, exactly as `ui/src/styles/motion.css` does it. That keeps it off the Car Thing, off screenshots, and off for people who asked for less motion.
- Only `transform` and `opacity` may be animated. Never `filter`, a colour, a size or a position.
- Name every `@keyframes` with the look's name first, such as `aurora-drift-1`.
- To point a rule at an element, add a `data-` attribute to that element in the component (for example `data-drift="1"`). Do not change any class, size or position in the component: with the page frozen it must look exactly as it does now.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/styles/motion.css` (the finished example), `ui/src/styles/app.css`
- `ui/src/looks/car-mode/Pomodoro.tsx`

## Change only

- `ui/src/looks/car-mode/motion.css` (new)
- `ui/src/looks/car-mode/Pomodoro.tsx` (only to add the `data-` attribute, and the `<span>` if needed)
- `ui/src/styles/app.css` (one `@import` line)

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is). Run the compare commands once before you change anything and note their two lines.

```
npm run typecheck
npm test
npm run build
node scripts/compare.mjs car-mode pomodoro dark
node scripts/compare.mjs car-mode pomodoro light
```

## Done when

- `npm run typecheck`, `npm test` and `npm run build` pass, and the build prints no CSS warning.
- Every compare gives the same `differing pixels:` and `text pieces to fix:` lines as before you started (the compare pages are frozen, so nothing may have moved).
- Every rule in the new file follows the rules above.

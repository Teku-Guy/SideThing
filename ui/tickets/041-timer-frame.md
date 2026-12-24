# 041: the timer frame

**Needs:** nothing

## Goal

While a Pomodoro block is running and a screen other than Pomodoro is up, the edge of the screen shows how far the block has got. `App.tsx` already shows `TimerFrame` at the right times, and `TimerFrame.tsx` draws a plain bar along the top. Make it the prototype's frame: a thin line around the whole screen that fills clockwise as the block passes.

As the slice draws it: one SVG, 800 by 480, over the whole screen, holding two rounded rectangles in the same place (x 3, y 3, width 794, height 474, corner radius 16, no fill, 4 px stroke):

1. the track: the text colour at 10% (`className="stroke-fg/10"`)
2. the part that has passed: the accent (`className="stroke-acc"`), round line ends, `pathLength={1}` and `strokeDasharray={`${share} 1`}`, where `share` is the 0 to 1 value the component already works out with `elapsedShare`

Keep `aria-hidden` and `pointer-events-none`: the frame must never block a touch. Remove the plain bar. Use only the shared token classes. Add no new tokens.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/moments/TimerFrame.tsx`, `ui/src/moments/VolumeOverlay.tsx` (a finished overlay with an SVG, as an example)
- `ui/reference/green-room/moment-frame.html`: the prototype's markup

## Change only

- `ui/src/moments/TimerFrame.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is).

```
npm run typecheck
npm test
node scripts/compare.mjs green-room moment-frame dark
node scripts/compare.mjs green-room moment-frame light
node scripts/compare.mjs green-room stats dark
```

The last command must give the same `differing pixels:` and `text pieces to fix:` lines as before you started.

## Done when

- Both moment runs report under 1.5% differing pixels and `text pieces to fix: 0`.
- With a share of 0 only the track shows, and with 1 the accent goes all the way round (reason it through from the code).
- No hex colour and no new token in the component.

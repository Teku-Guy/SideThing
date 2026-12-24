# 042: the peek card

**Needs:** nothing

## Goal

Holding the top button of another screen shows a small card with that screen's key facts, until the button is let go. That already works, and `Peek.tsx` draws it plainly. Give it the prototype's look. Change nothing about when it shows, and keep `PEEKABLE`, `role="status"`, the `aria-label` and `pointer-events-none`.

The card, as the slice draws it: 340 px wide, top 54 px, padding 14 px 20 px 12 px, `bg-surface`, a `border-line` edge, `rounded-look`, `backdrop-blur-xl`, and the same shadow as `HoldOverlay.tsx`'s card. It sits under the button that is held: the four top buttons are centred at x = 100, 300, 500 and 700, so its left edge is that centre minus 170, kept between 16 and 444 (set `left` in the `style` prop, as a number).

Inside, for the Stats peek (the one the slice shows):

1. A caption, "Stats · " and the PC's name: 14 px, bold, upper case, letter-spacing 1.6 px, in the accent, 4 px above the rows.
2. One row each for the CPU and every GPU, 38 px tall, 16 px bold, in three columns of 70 px, the rest, and 64 px with a 12 px gap: the name ("CPU", "GPU 0", "GPU 1"), a bar, and the load as a whole percentage, right-aligned with `tabular-nums`. The bar is 4 px tall and fully round: a track in the text colour at 20% and a fill as wide as the load. The fill is the accent, or the warning colour (`bg-warn`) when the load is 80 or more.
3. One row for each engine that is running, 38 px tall, 16 px bold, the name at the left and its rate at the right ("42.6 tok/s", one decimal). The first of these rows has a `border-line` line above it and 4 px of space above that.
4. At the bottom, centred, 14 px, in secondary text: "Let go of button N to close".

Give the Now playing and Pomodoro peeks the same card, caption style and bottom line, and keep what they say today (title and artist; the time left and which block), tidied to the same sizes: the main line 20 px extra bold for the title and 40 px for the time.

It must look right in every look and in light and dark, so use only the shared token classes. Add no new tokens.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/moments/Peek.tsx`, `ui/src/moments/HoldOverlay.tsx` (a finished card, as an example)
- `ui/reference/green-room/moment-peek.html`: the prototype's markup
- `ui/reference/green-room/look.css`: only the rules for `.sbar`, `.cap2`, `.sub2` and `.mcard`
- `ui/src/data/types.ts` (the `Stats`, `Gpu` and `Engine` types), `ui/src/styles/app.css`

## Change only

- `ui/src/moments/Peek.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is). The compare shows the Stats peek over Now playing.

```
npm run typecheck
npm test
node scripts/compare.mjs green-room moment-peek dark
node scripts/compare.mjs green-room moment-peek light
node scripts/compare.mjs green-room now dark
```

The last command must give the same `differing pixels:` and `text pieces to fix:` lines as before you started.

## Done when

- Both moment runs report under 1.5% differing pixels and `text pieces to fix: 0`.
- No hex colour and no new token in the component.

# 043: the always-on display's look

**Needs:** nothing

## Goal

After the screen has been left alone for a while, the always-on display takes over: dim, on black, only what matters at a glance. That already works, and `Glance.tsx` draws it plainly. Give it the prototype's look. Change nothing about when it shows, and keep the `clock` prop, the ticking clock, `role="status"` and the `aria-label`.

This screen is the one place that does not follow the look's colours: it is always black with white text at low strength, so a lit pixel is rare. Use `bg-black` and `text-white` with opacity classes, and `text-acc` / `bg-acc` for the two accents. No hex colours.

As the slice draws it, over the whole 800x480 screen, when a block is running:

1. Top right (right 36 px, top 28 px): the clock time, 18 px, semibold, `tabular-nums`, white at 38%.
2. At left 40 px, centred top to bottom and nudged up a little (the slice uses `translateY(-54%)`):
   - a caption, "Work · 1 of 3": 14 px, bold, upper case, letter-spacing 1.6 px, in the accent at 75%
   - the time left, 176 px, light (weight 300), letter-spacing -7 px, line-height 1.02, `tabular-nums`, white at 62%
   - the track, "Title · Artist": 20 px, medium, white at 40%. Leave it out when there is no title.
3. Along the bottom (left 40 px, right 40 px, bottom 30 px): a bar 4 px tall and fully round, its track white at 10% and its fill the accent at 60%, as wide as the share of the block that has passed.

When no block is running there is no caption, no bar and no small clock: the big figure is the clock time itself, in the same big style, with the track under it.

White at a strength is written as a Tailwind class such as `text-white/62`.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/moments/Glance.tsx`
- `ui/reference/green-room/moment-glance.html`: the prototype's markup
- `ui/reference/green-room/look.css`: only the rules for `.cap2`, `.num` and `.sbar`
- `ui/src/styles/app.css`

## Change only

- `ui/src/moments/Glance.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is).

```
npm run typecheck
npm test
node scripts/compare.mjs green-room moment-glance dark
node scripts/compare.mjs green-room moment-glance light
node scripts/compare.mjs green-room pomodoro dark
```

The last command must give the same `differing pixels:` and `text pieces to fix:` lines as before you started. The text list also names pieces of the Pomodoro screen underneath, which this display covers: only the pieces listed above are yours to match.

## Done when

- Both moment runs report under 1.5% differing pixels, and the clock, caption, time left and track lines are `OK`.
- With no block running the clock is the big figure (reason it through from the code).
- No hex colour in the component.

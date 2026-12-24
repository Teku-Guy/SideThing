# 045: the PC-off screen's look

**Needs:** nothing

## Goal

While the PC is off, the screens that need it give way to a clock: the date, the time, the timer the device still runs, and a line saying what comes back. That already works, and `PcOff.tsx` draws it plainly. Give it the prototype's look. Change nothing about what it shows or when: keep the props, the ticking clock, and the `at` prop that fixes the moment for screenshots.

As the slice draws it, filling the screen's main area (`absolute inset-0`), stacked and centred top to bottom with 40 px of side padding:

1. The date: 15 px, bold, upper case, letter-spacing 1.6 px, the text colour at 60% (`text-fg/60`).
2. The time: 150 px, extra bold, letter-spacing -6 px, line-height 1.02, `tabular-nums`, pulled 5 px to the left (`-ml-[5px]`). After it, in the same line, "AM" or "PM": 34 px, no letter-spacing, the text colour at 55%, 12 px to the right of the time.
3. 18 px lower, two cards side by side with a 12 px gap, the first as wide as its content and the second taking the rest (a grid of `auto 1fr`). Each card: 72 px tall, 20 px of side padding, its contents in a row centred top to bottom with a 14 px gap, `bg-surface`, a `border-line` edge, `rounded-look`.
   - The timer card: a 10 px dot in the accent, then the time left (20 px, bold, `tabular-nums`) over "Work, 1 of 3" (15 px, medium, secondary text). Leave the whole card out when there is no block, as now.
   - The PC card: the `pc` icon (`<Icon name="pc" />`) at 26 px in the text colour at 60%, then "<pc> is off" (17 px, bold) over "Music, stats and the Deck return when it wakes" (15 px, medium, secondary text).

It must look right in every look and in light and dark, so use only the shared token classes. Add no new tokens. If `Icon.tsx` has no `pc` icon, use the one it has for a computer or monitor and say which in your last message.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/moments/PcOff.tsx`, `ui/src/moments/Peek.tsx` (a finished card, as an example)
- `ui/reference/green-room/moment-off.html`: the prototype's markup
- `ui/reference/green-room/look.css`: only the rules for `.mcard`, `.sub2` and `.num`
- `ui/src/components/Icon.tsx`, `ui/src/styles/app.css`

## Change only

- `ui/src/moments/PcOff.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is).

```
npm run typecheck
npm test
node scripts/compare.mjs green-room moment-off dark
node scripts/compare.mjs green-room moment-off light
node scripts/compare.mjs green-room pomodoro dark
```

In the prototype's picture the three other tabs are faded and ours are not: that is not this ticket's to change, and it accounts for a small share of the difference along the top. The last command must give the same `differing pixels:` and `text pieces to fix:` lines as before you started.

## Done when

- Both moment runs report under 1.5% differing pixels, and every text piece of the clock and the two cards is `OK`.
- No hex colour and no new token in the component.

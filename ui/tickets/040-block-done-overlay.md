# 040: the block-done screen's look

**Needs:** nothing

## Goal

When a Pomodoro block runs out, the timer stops and a screen takes over until the person starts or skips the next block. That already works, and `BlockDoneOverlay.tsx` draws it plainly. Give it the prototype's look. Change nothing about how it behaves: keep `blockDone(pomodoro)`, both buttons and their `onClick`, `role="alertdialog"` and the `aria-label`.

As the slice draws it, over the whole 800x480 screen, in the accent colour with ink-coloured text (`bg-acc text-ink`) and `overflow-hidden`:

1. Three rings at the right, each 420 px across, 40 px past the right edge and centred top to bottom, with a 3 px ink border and fully round. All three sit in the same place: a later ticket makes them ripple outward one after another. Until then draw them still and faint, at 25% opacity, and mark each with `data-ripple`. They are behind the text.
2. A block of text at left 44 px, centred top to bottom, above the rings:
   - the caption (`words.caption`), 15 px, bold, upper case, letter-spacing 1.6 px, 70% opacity
   - the headline (`words.headline`), 98 px, extra bold, letter-spacing -4 px, line-height 1.05
   - the length (`words.length`), 26 px, semibold, 80% opacity
   - 28 px lower, the two buttons side by side with a 12 px gap, both 64 px tall and fully round, 19 px bold: the first (`words.start`) filled with ink and written in the accent, 30 px of side padding; the second ("Skip it") with a 2 px ink border and no fill, 26 px of side padding
   - 14 px lower, "or press the dial", 15 px, semibold, 65% opacity

Opacity goes on the text's own element as a Tailwind class (`opacity-70`), as the slice does it.

It must look right in every look and in light and dark, so use only the shared token classes `bg-acc`, `text-ink`, `bg-ink`, `text-acc`, `border-ink`. Add no new tokens.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/moments/BlockDoneOverlay.tsx`, `ui/src/moments/HoldOverlay.tsx` (a finished overlay, as an example)
- `ui/reference/green-room/moment-done.html`: the prototype's markup
- `ui/reference/green-room/look.css`: only the rule for `.ov .rip`
- `ui/src/styles/app.css`

## Change only

- `ui/src/moments/BlockDoneOverlay.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is).

```
npm run typecheck
npm test
node scripts/compare.mjs green-room moment-done dark
node scripts/compare.mjs green-room moment-done light
node scripts/compare.mjs green-room pomodoro dark
```

The reference picture shows the rings at full strength and ours are faint on purpose, so a little under 1% of difference along the ring is expected. The last command must give the same `differing pixels:` and `text pieces to fix:` lines as before you started.

## Done when

- Both moment runs report under 1.5% differing pixels and `text pieces to fix: 0`.
- Both buttons are still `<button>` elements at least 48 px tall with their `onClick`.
- No hex colour and no new token in the component.

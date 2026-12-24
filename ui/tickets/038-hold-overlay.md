# 038: the hold overlay's look

**Needs:** nothing

## Goal

Hold to confirm already works: holding a tile that asks for it (Sleep, Shut down) shows an overlay, and the tile runs only if the hold lasts 1.5 seconds. `HoldOverlay.tsx` draws it plainly. Give it the prototype's look. Change nothing about how it behaves.

As the slice draws it, over the whole 800x480 screen:

1. A scrim over the whole screen: the `shade` colour at 66% (`bg-shade/66`).
2. A card in the middle, 420 by 272 px, at left 190 and top 104: `bg-surface`, a `border-line` edge, `rounded-look`, and a soft shadow in the shade colour (`shadow-[0_24px_60px_black] shadow-shade/55`). Its contents are stacked and centred.
3. In the card, a ring 124 px across: a faint full circle (the text colour at 14%) and over it the part of the hold that has passed, in the danger colour (`stroke-bad`), starting at the top and going clockwise, with round ends. How much is drawn comes from `progress` (0 to 1): on the filled circle set `pathLength={1}` and `strokeDasharray={`${progress} 1`}`. The slice rotates the SVG by -90 degrees so the ring starts at the top: do the same with a `-rotate-90` class.
4. In the middle of the ring, the tile's icon (`<Icon name={icon} />`) at 44 px in the danger colour.
5. Under the ring: "Keep holding to " and the tile's label in lower case, 22 px, extra bold; and under that "Let go to cancel" in 15 px secondary text.

Keep `role="status"`, the `aria-label`, and `pointer-events-none`. Leave out the percentage figure: the ring says it.

It must look right in every look and in light and dark, so use only the shared token classes: `text-fg`, `text-sub`, `text-bad`, `stroke-bad`, `stroke-fg/14`, `bg-surface`, `border-line`, `rounded-look`, `shade`. Add no new tokens.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/moments/HoldOverlay.tsx`, `ui/src/moments/VolumeOverlay.tsx` (a finished overlay, as an example)
- `ui/reference/green-room/moment-hold.html`: the prototype's markup for the overlay
- `ui/reference/green-room/look.css`: only the rules for `.scrim`, `.mcard` and `.sub2`
- `ui/src/components/Icon.tsx`, `ui/src/styles/app.css`

## Change only

- `ui/src/moments/HoldOverlay.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is). The compare shows the overlay with the hold complete, which is how the reference picture was taken: a full ring.

```
npm run typecheck
npm test
node scripts/compare.mjs green-room moment-hold dark
node scripts/compare.mjs green-room moment-hold light
node scripts/compare.mjs green-room deck dark
```

The last command must give the same `differing pixels:` and `text pieces to fix:` lines as before you started.

## Done when

- Both moment runs report under 1.5% differing pixels and `text pieces to fix: 0`.
- With `progress` at 0 only the faint ring shows, and at 0.5 the danger colour covers the right half (reason it through from the code).
- No hex colour and no new token in the component.

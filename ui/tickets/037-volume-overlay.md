# 037: the volume overlay's look

**Needs:** nothing

## Goal

The volume overlay already works: turning the dial shows it over any screen, and it hides 1.2 seconds after the dial stops. `VolumeOverlay.tsx` draws it plainly. Give it the prototype's look. Change nothing about when it shows.

As the slice draws it, over the whole 800x480 screen:

1. A shade that darkens the right side and fades to nothing on the left, so the screen underneath stays readable on the left. In the slice it is a gradient of `rgba(var(--bk), …)`: use the `shade` colour for it (`from-shade/95` and so on, or an inline `backgroundImage` built from `rgb(var(--st-shade) / …)` is NOT allowed: use Tailwind's gradient classes with `shade`).
2. An arc at the right edge, beside where the hand is on the dial: a faint full track and, over it, the filled part in the accent. It is an SVG of the full screen size with the slice's path. How much is filled comes from `media.volume`: on the filled path set `pathLength={1}` and `strokeDasharray={`${volume} 1`}`. The track is the text colour at 16% (`stroke-fg/16` or `className="stroke-fg/16"`), the filled part `stroke-acc`.
3. To the left of the arc, right-aligned and centred top to bottom: a small caption "Volume" in the accent, the level as a whole number from 0 to 100 in very large type, and under it where the sound comes out (`media.output`).

Keep `role="status"`, the `aria-label` with the level, and `pointer-events-none`: the overlay must not block touches. The page behind is not this ticket's to change.

It must look right in every look and in light and dark, so use only the shared token classes: `text-fg`, `text-sub`, `text-acc`, `stroke-acc`, `stroke-fg/16`, `shade`. Add no new tokens.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/moments/VolumeOverlay.tsx`
- `ui/reference/green-room/moment-vol.html`: the prototype's markup for the overlay
- `ui/reference/green-room/look.css`: only the rules for `.cap2`, `.sub2` and `.num`
- `ui/src/data/types.ts` (the `Media` type), `ui/src/styles/app.css`

## Change only

- `ui/src/moments/VolumeOverlay.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is).

```
npm run typecheck
npm test
node scripts/compare.mjs green-room moment-vol dark
node scripts/compare.mjs green-room moment-vol light
node scripts/compare.mjs green-room now dark
```


## Done when

- Both Green Room moment runs report under 1.5% differing pixels and `text pieces to fix: 0`.
- With `media.volume` at 0 the arc shows only its track, and at 1 it is full (reason it through from the code; the sample is 0.6).
- No hex colour and no new token in the component.

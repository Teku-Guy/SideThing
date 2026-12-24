# 039: hold to confirm on every look's Deck

**Needs:** nothing

## Goal

Hold to confirm works on Green Room's Deck: a tile with `hold: true` (Sleep, Shut down) can be held, and runs only if the hold lasts. The other seven looks' Deck screens still leave those tiles doing nothing. Connect them, the same way, and change nothing else.

In each file below, find the `<button>` that draws a deck tile (it is inside a `.map` over the tiles, and its `onClick` is left out or `undefined` for a tile with `hold`). Add one line to that button, after its `onClick`:

```tsx
{...holdProps(tile, actions)}
```

and add the import at the top of the file:

```tsx
import { holdProps } from "../../moments/holdProps";
```

Use the names the file already uses: if the tile variable is called `item` or the actions come as `props.actions`, write it with those. If the tile button is in a small component of its own inside the file that is not handed `actions`, hand `actions` down to it as a prop. `holdProps` returns nothing for a tile that needs no hold, so it goes on every tile's button, not only on held ones. Do not change any class, text or layout.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/moments/holdProps.ts`
- `ui/src/looks/green-room/Deck.tsx` and `ui/src/components/DeckTile.tsx`: the finished example
- The seven files under "Change only"

## Change only

- `ui/src/looks/mono/Deck.tsx`
- `ui/src/looks/vinyl/Deck.tsx`
- `ui/src/looks/bento/Deck.tsx`
- `ui/src/looks/canvas/Deck.tsx`
- `ui/src/looks/aurora/Deck.tsx`
- `ui/src/looks/car-mode/Deck.tsx`
- `ui/src/looks/liquid/Deck.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is). Run every compare once before you change anything and note its `differing pixels:` and `text pieces to fix:` lines; they must be the same when you finish.

```
npm run typecheck
npm test
node scripts/compare.mjs mono deck dark
node scripts/compare.mjs vinyl deck dark
node scripts/compare.mjs bento deck dark
node scripts/compare.mjs canvas deck dark
node scripts/compare.mjs aurora deck dark
node scripts/compare.mjs car-mode deck dark
node scripts/compare.mjs liquid deck dark
```

## Done when

- `npm run typecheck` and `npm test` pass.
- All seven compares give the same two lines as before.
- Each of the seven files imports `holdProps` and spreads it on its tile button.

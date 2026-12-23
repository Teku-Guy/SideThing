# 005-deck: Deck screen, Green Room

**Needs:** 002

## Goal

Build the Deck screen above the mini player: the greeting, the page chips with the current one marked, the grid of eight tiles (icon square, label, and a result or a "Hold to run" line when the tile has one), and the recently run row. Also read `ui/src/components/MiniPlayer.tsx`. Each tile's icon square has its own two-colour gradient in the prototype: put each whole gradient in `green-room.css` as a token, `--st-tile-1` to `--st-tile-8`, and apply it with an inline `backgroundImage: "var(--st-tile-N)"`.

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/green-room/deck.html`: the prototype's markup for this screen
- `ui/reference/green-room/look.css`: every CSS rule the prototype applies in this look, shared ones included
- `ui/src/data/types.ts` and `ui/src/data/sample.ts`
- `ui/src/components/Icon.tsx`, `ui/src/components/Tabs.tsx` (as an example of the style)
- `ui/src/styles/app.css` and `ui/src/looks/green-room.css`
- `ui/src/components/MiniPlayer.tsx`

## Change only

- `ui/src/screens/Deck.tsx`
- `ui/src/components/DeckTile.tsx` (new)
- `ui/src/looks/green-room.css`, `ui/src/styles/app.css`, `ui/SPEC.md` (only to add tokens)

## How to build it

- Rebuild the prototype's layout with Tailwind classes. Take sizes, weights, gaps and positions from the slice's markup and CSS. The tab bar and the screen's background already exist: build what is inside `.main`.
- Use the token classes (`text-fg`, `bg-surface`, `text-acc`, `text-sub`, `rounded-look`). The prototype's `--g` is `acc`, `--sub` is `sub`, `rgba(var(--fg),.07)` is `bg-fg/7`.
- A colour that has no token goes into `green-room.css` as a new `--st-…` token, with a light-mode value, a line in `app.css`'s `@theme inline` block, and a line in the SPEC's table. No hex colours in the component.
- All values come from the props. No text or number from the sample data is typed into the component.
- Buttons are real `<button type="button">` elements with an `aria-label` when they only show an icon. They do nothing yet.
- Nothing under 14 px. No control under 48 px.

## Check

```
npm run typecheck
npm test
npm run dev          (leave it running in another terminal)
node scripts/compare.mjs green-room deck dark
node scripts/compare.mjs green-room deck light
```

## Done when

- Both compare runs report under 8% differing pixels, and no area of the grid is over 30%.
- Both compare runs end with `text pieces to fix: 0`, or only pieces another ticket owns are left.
- A deck with one tile (try it, then put the sample back) still lays out cleanly.

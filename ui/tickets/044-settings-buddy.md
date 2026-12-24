# 044: the buddy on the Settings page

**Needs:** nothing

## Goal

Settings now has three buddy rows (Buddy, Buddy version, Buddy shows) and they already work as text. Draw the buddy itself in two places, and let a row's own page hold more than eight choices. `model.ts` and `rows.ts` are finished: do not change them.

1. **The card on the right of the list.** Above its caption, show the buddy the rows stand for now: `<Mascot kind={mascotOf(state.values)} size={150} />` (`Mascot` from `../mascots/Mascot`, `mascotOf` from `./rows`). It changes as the Look, Buddy and Buddy version rows change, because it is worked out from `state.values`. Keep the caption, the look's name and the help line under it, in that order, as the slice lays them out.

2. **A row's own page with more than eight choices.** The Buddy row has fourteen choices and the page shows eight cards (four across, two rows). Show the eight that hold the pointer: choices 0 to 7 while the pointer is on one of them, 8 to 13 while it is there, and so on (`Math.floor(state.pointer / 8)` picks the group). A card's `tapOption` must still send the choice's real index, not its place among the eight. When there is more than one group, write which is showing in the help line's place, before the help: "1 of 2 · Turn to point. Press to choose. Back to leave it as it was."

3. **Buddy's own page.** On the Buddy row's page each card shows its character above the name: for the first choice ("Match the look") the look's own mascot, for the others that character. Work it out the same way the card does, with the pointer's choice put in place of the buddy: `mascotOf({ ...state.values, buddy: index })`, drawn with `<Mascot kind={...} size={64} still />`. Only the Buddy row's page gets pictures (`row.id === "buddy"`); the Look page stays as it is.

Everything else on the page stays as it is: sizes, colours, the touch arrows.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/settings-page/SettingsPage.tsx`, `ui/src/settings-page/rows.ts`, `ui/src/settings-page/model.ts`
- `ui/src/mascots/Mascot.tsx`
- `ui/reference/green-room/settings.html`: the prototype's markup for the list and the card

## Change only

- `ui/src/settings-page/SettingsPage.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is).

```
npm run typecheck
npm test
node scripts/shot.mjs "http://localhost:5199/?look=green-room&settings=1&freeze=1" .compare/settings.png
```

There is no compare for this page. The shot must be written without an error.

## Done when

- `npm run typecheck` and `npm test` pass.
- The card on the right shows the mascot above the caption.
- The Buddy page shows eight cards at a time, each with a mascot, and the card for choice 9 sends `tapOption` with `option: 9`.
- No hex colour in the component.

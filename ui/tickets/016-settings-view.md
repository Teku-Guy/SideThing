# 016: the Settings page's look

**Needs:** the Settings page's behaviour (merged with this ticket's branch)

## Goal

The Settings page already works: `model.ts` decides what the dial, the buttons and touches do, and `SettingsPage.tsx` draws it plainly. Give `SettingsPage.tsx` the prototype's layout. Change nothing about how it behaves.

Two views, both filling the whole 800x480 screen over whatever is behind:

1. **The list** (`state.mode` is `list`, or `editing` a row whose `opens` is `inline`). As in the slice: the heading "Settings" at the top left, the rows down the left side, and a card on the right.
   - A row: its label on the left, its current value on the right. The row the dial is on is filled with the accent, with the ink colour for its text. A row being edited in place is not filled: it has a 3 px accent outline and its value reads `‹ value ›`.
   - The card on the right shows the current look: its name in large type, a small caption above it saying which look it is of how many ("Look 2 of 3"), and one line of help under it. The help reads "Turn to move. Press to open. Back to close." on the list, and "Turn to change. Press to keep." while a row is edited in place. The slice's card also has a mascot and a row of swatches: leave both out, they are later tickets.
2. **A row's own page** (`state.mode` is `editing` and the row's `opens` is `page`). The heading reads "Settings › " and the row's label. Under it, a grid of large cards, one per choice, four to a row, each showing the choice's name. The card the dial points at (`state.pointer`) has a 3 px accent outline. The card of the value in use now (`state.values[row.id]`) carries a small "Current" caption. One line of help at the bottom: "Turn to point. Press to choose. Back to leave it as it was."

Every row is a `<button>` that reports `tapRow`; every choice card is a `<button>` that reports `tapOption`. Keep `role="dialog"` and `aria-label="Settings"` on the page, `aria-current` on the row the dial is on, and `aria-pressed` on the card it points at.

It must look right in every look and in light and dark, so use only the shared token classes: `bg-bk`, `text-fg`, `text-sub`, `bg-surface`, `border-line`, `bg-acc`, `text-acc`, `text-ink`, `ring-acc`, `rounded-look`. Add no new tokens.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/settings-page/SettingsPage.tsx`, `ui/src/settings-page/model.ts`, `ui/src/settings-page/rows.ts`
- `ui/reference/green-room/settings.html`: the prototype's markup for the list, for sizes, weights and spacing. It has six rows and a mascot; the app has four rows and no mascot yet
- `ui/reference/green-room/look.css`: only the rules for `.mcard`, `.cap2` and `.sub2`
- `ui/src/styles/app.css`

## Change only

- `ui/src/settings-page/SettingsPage.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is). There is no compare score for this page. Check it by reading the page's text and sizes:

```
npm run typecheck
npm test
node scripts/shot.mjs "http://localhost:5199/?settings=1&look=green-room&freeze=1" .compare/settings-green-room.png
node scripts/shot.mjs "http://localhost:5199/?settings=1&look=mono&mode=light&freeze=1" .compare/settings-mono-light.png
node scripts/compare.mjs green-room deck dark
```

The last command must give the same `differing pixels:` and `text pieces to fix:` lines as before you started: the page must not change any screen.

## Done when

- `npm run typecheck` and `npm test` pass (the tests in `settings-page/` must not be changed).
- Nothing on the page is under 14 px, every row and card is at least 48 px high, and nothing runs past the 800x480 screen with the four rows.
- No hex colour and no new token in the component.
- A reviewer looks at the two pictures.

# 011: make Mono's controls work

**Needs:** the stand-in state (merged)

## Goal

Every control on Mono's four screens calls the action it stands for, so the look can be used. The stand-in state already answers the actions; this ticket only connects buttons to them. Nothing about how the screens look may change.

Each screen is already handed an `actions` prop by `App.tsx` (see `LookParts` in `registry.ts`). Add `actions: Actions` to each screen's props and call it from the controls:

| Control | Call |
| --- | --- |
| Play or pause (the big one, and the mini player's) | `actions.togglePlay()` |
| −10 and +10 | `actions.seekBy(-10)`, `actions.seekBy(10)` |
| Previous, Next | `actions.previousTrack()`, `actions.nextTrack()` |
| Pomodoro: pause or resume, skip, reset | `actions.togglePomodoro()`, `actions.skipBlock()`, `actions.resetBlock()` |
| A deck tile that has no `hold` | `actions.runTile(tile.id)` |
| A deck tile with `hold: true` | nothing yet: hold-to-confirm is a later ticket. Leave it without an `onClick` |
| A deck page chip, where the look has them | `actions.showDeckPage(index)` |
| A "recently run" chip, where the look has them | `actions.runTile(id)` of the tile with that label, if there is one |

Mono has no mini player and its Deck has its own `Tile` inside `Deck.tsx`: do not add either shared component. Mono's Stats screen has no controls: add `actions: _actions` to its props (the underscore keeps the type check quiet) and change nothing else there.

## Read these, and nothing else

- `ui/SPEC.md`, `ui/tickets/README.md`
- `ui/src/state/actions.ts`, `ui/src/looks/registry.ts`, `ui/src/App.tsx`
- `ui/src/looks/mono/NowPlaying.tsx`, `Pomodoro.tsx`, `Stats.tsx`, `Deck.tsx`
- `ui/src/data/types.ts`

## Change only

- `ui/src/looks/mono/NowPlaying.tsx`, `Pomodoro.tsx`, `Stats.tsx`, `Deck.tsx`

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is). Run every compare once before you change anything and note two lines of each, the one starting `differing pixels:` and the one starting `text pieces to fix:`; they must be the same when you finish.

```
npm run typecheck
npm test
node scripts/compare.mjs mono now dark
node scripts/compare.mjs mono pomodoro dark
node scripts/compare.mjs mono stats dark
node scripts/compare.mjs mono deck dark
node scripts/compare.mjs green-room pomodoro dark
node scripts/compare.mjs green-room deck dark
```

## Done when

- `npm run typecheck` and `npm test` pass.
- Every compare gives the same `differing pixels:` and `text pieces to fix:` lines as before the change.
- Every control in the table that this look has carries an `onClick`, except deck tiles with `hold: true`, and no button calls an action that is not its own.

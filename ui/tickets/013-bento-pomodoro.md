# 013: Pomodoro screen, Bento

**Needs:** the ticket before it, merged

## Goal

Build Bento's Pomodoro screen: exactly what the slice shows, no more. Bento is a tray of rounded cards, one job per card, in a grid; match the slice, not Green Room or Mono. If the slice has no mini player, volume bar or page chips, do not add one.

The controls work from the start: every button calls its action from the `actions` prop (see the table in `ui/tickets/done/010-green-room-controls.md`). A deck tile with `hold: true` gets no `onClick`.

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/bento/pomodoro.html`: the prototype's markup for this screen
- `ui/reference/bento/look.css`: every CSS rule the prototype applies in this look
- `ui/src/data/types.ts`, `ui/src/data/sample.ts`, `ui/src/data/media.ts`, `ui/src/data/pomodoro.ts`
- `ui/src/state/actions.ts`, `ui/tickets/done/010-green-room-controls.md` (only its table)
- `ui/src/looks/green-room/Pomodoro.tsx`: the same screen in the first look, as an example of a finished one with working controls
- `ui/src/looks/bento/Tabs.tsx`, `ui/src/looks/bento/tokens.css`, `ui/src/styles/app.css`
- In `ui/src/components/`: `Icon.tsx`, `ProgressBar.tsx`, `CoverArt.tsx`, `Sparkline.tsx`, `PlayingBars.tsx`, and any other file there you want to reuse

## Change only

- `ui/src/looks/bento/Pomodoro.tsx`
- `ui/src/looks/bento/tokens.css`, `ui/src/styles/app.css`, `ui/SPEC.md` (only to add tokens)
- A file in `ui/src/components/`, only to add a prop whose default keeps today's behaviour

## How to build it

- Rebuild the prototype's layout with Tailwind classes. Take sizes, weights, gaps and positions from the slice's markup and CSS. The tab bar and the screen's background already exist: build what is inside `.main`.
- Use the token classes (`text-fg`, `text-sub`, `text-soft`, `bg-card`, `shadow-card`, `border-fg/6` for a card's edge, `bg-surface`, `border-line`, `text-acc`, `bg-ok`, `rounded-look`). A colour that has no token goes into Bento's `tokens.css` as a new `--st-…` token with a light-mode value, a line in `app.css`'s `@theme inline` block, and a line in the SPEC's table. No hex colours in the component. Bento sets `--st-card` already; if you reuse a shared component that reads a token Bento does not set (`--st-cover`, `--st-mini`, `--st-tile-…`, `--st-off`), set that token in Bento's `tokens.css` too.
- Every screen is handed all the data as props: `media`, `pomodoro`, `stats`, `deck` and `actions` (`ScreenProps` in `ui/src/looks/registry.ts`). Take the ones this screen shows, including any card that shows a little of another screen. No text or number from the sample data is typed into the component.
- Buttons are real `<button type="button">` elements with an `aria-label` when they only show an icon.
- Nothing under 14 px. No control under 48 px.

## Check

The dev server must be running (you are told its address). Run the last command once before you change anything and note its `differing pixels:` and `text pieces to fix:` lines; they must be the same when you finish.

```
npm run typecheck
npm test
node scripts/compare.mjs bento pomodoro dark
node scripts/compare.mjs bento pomodoro light
node scripts/compare.mjs green-room pomodoro dark
```

## Done when

- Both Bento compare runs report under 8% differing pixels, no area of the grid over 30%, and `text pieces to fix: 0`.
- Green Room's compare for this screen gives the same two lines as before.
- Every control on the screen calls its own action, except deck tiles with `hold: true`.

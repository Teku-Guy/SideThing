# 026: Pomodoro screen, Aurora

**Needs:** the ticket before it, merged

## Goal

Build Aurora's Pomodoro screen: exactly what the slice shows, no more. Aurora floats glass panels over a dark, colourful sky; match the slice, not the other looks. If the slice has no mini player, volume bar or page chips, do not add one.

The sky (the three blurred lights, the `.blob` elements in the slice) already exists: `Backdrop.tsx` draws it behind every screen. Do not draw it again. A glass panel is `rounded-[20px] border border-glass-line shadow-glass backdrop-blur-[24px]` with `style={{ backgroundImage: "var(--st-glass)" }}`.

The prototype drifts and pulses some parts; leave motion out, it is a later ticket. The reference pictures were taken with motion switched off.

The controls work from the start: every button calls its action from the `actions` prop (see the table in `ui/tickets/done/010-green-room-controls.md`). A deck control with `hold: true` gets no `onClick`.

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/aurora/pomodoro.html`: the prototype's markup for this screen
- `ui/reference/aurora/look.css`: every CSS rule the prototype applies in this look
- `ui/src/data/types.ts`, `ui/src/data/sample.ts`, `ui/src/data/media.ts`, `ui/src/data/pomodoro.ts`
- `ui/src/state/actions.ts`, `ui/tickets/done/010-green-room-controls.md` (only its table)
- `ui/src/looks/green-room/Pomodoro.tsx`: the same screen in the first look, as an example of a finished one with working controls
- `ui/src/looks/aurora/Backdrop.tsx`, `ui/src/looks/aurora/Tabs.tsx`, `ui/src/looks/aurora/tokens.css`, `ui/src/styles/app.css`
- In `ui/src/components/`: `Icon.tsx`, `ProgressBar.tsx`, and any other file there you want to reuse

## Change only

- `ui/src/looks/aurora/Pomodoro.tsx`
- `ui/src/looks/aurora/tokens.css`, `ui/src/styles/app.css`, `ui/SPEC.md` (only to add tokens)
- A file in `ui/src/components/`, only to add a prop whose default keeps today's behaviour

## How to build it

- Rebuild the prototype's layout with Tailwind classes. Take sizes, weights, gaps and positions from the slice's markup and CSS. The tab bar and the screen's background already exist: build what is inside `.main`.
- Use the token classes (`text-fg`, `text-sub`, `text-faint`, `text-acc`, `bg-acc`, `text-ink`, `bg-surface`, `border-line`, `border-glass-line`, `shadow-glass`, `bg-chip`, `bg-ok`). A colour that has no token goes into Aurora's `tokens.css` as a new `--st-…` token with a light-mode value, a line in `app.css`'s `@theme inline` block when it is used as a class, and a line in the SPEC's table. No hex colours in the component.
- Every screen is handed all the data as props: `media`, `pomodoro`, `stats`, `deck` and `actions` (`ScreenProps` in `ui/src/looks/registry.ts`). Take the ones this screen shows. No text or number from the sample data is typed into the component.
- Buttons are real `<button type="button">` elements with an `aria-label` when they only show an icon.
- Nothing under 14 px. No control under 48 px.

## Check

The dev server must be running (you are told its address). Run the last command once before you change anything and note its `differing pixels:` and `text pieces to fix:` lines; they must be the same when you finish.

```
npm run typecheck
npm test
node scripts/compare.mjs aurora pomodoro dark
node scripts/compare.mjs aurora pomodoro light
node scripts/compare.mjs green-room pomodoro dark
```

## Done when

- Both Aurora compare runs report under 8% differing pixels, no area of the grid over 30%, and `text pieces to fix: 0`.
- Green Room's compare for this screen gives the same two lines as before.
- Every control on the screen calls its own action, except deck controls with `hold: true`.

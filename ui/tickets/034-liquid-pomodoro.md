# 034: Pomodoro screen, Liquid

**Needs:** the ticket before it, merged

## Goal

Build Liquid's Pomodoro screen: exactly what the slice shows, no more. Liquid sets words straight on a bright wallpaper and puts its controls on clear glass that bends the wallpaper; match the slice, not the other looks. If the slice has no mini player, volume bar or page chips, do not add one.

What already exists, and must not be drawn again:
- The wallpaper and its filters: `Backdrop.tsx`.
- The glass: the class `lg`, from `ui/src/looks/liquid/glass.css`. Wherever the slice has `class="lg …"`, give the element the class `lg` plus Tailwind classes for its size, radius and layout. A filled one (`lg on` in the slice) is `lg on`. Do not copy the slice's glass CSS (`background`, `backdrop-filter`, `box-shadow`, `::before`, `::after`) into the component.

Three rules that keep the glass working. Break one and the glass goes flat grey, though every text line still says OK:
1. Nothing that holds a `lg` element, at any depth, may have `overflow-hidden`, a `transform`, a `filter`, `opacity` below 1, or an animation. That includes `truncate` on a parent (it sets overflow hidden): put `truncate` on the text's own span.
2. Do not wrap the screen in a positioned box with a `z-index`.
3. What is inside a `lg` element is already lifted above its highlight; do not add `z-index` there.

Words set straight on the wallpaper carry a soft shadow: put `[text-shadow:var(--st-text-shadow)]` on the screen's outer element. Words inside a filled `lg on` take none (glass.css does that).

The prototype moves a light round each rim, pulses the track knob and makes glass arrive like a drop; leave motion out, it is a later ticket. The reference pictures were taken with motion switched off.

The controls work from the start: every button calls its action from the `actions` prop (see the table in `ui/tickets/done/010-green-room-controls.md`). A deck control with `hold: true` gets no `onClick`.

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/liquid/pomodoro.html`: the prototype's markup for this screen
- `ui/reference/liquid/look.css`: every CSS rule the prototype applies in this look
- `ui/src/data/types.ts`, `ui/src/data/sample.ts`, `ui/src/data/media.ts`, `ui/src/data/pomodoro.ts`
- `ui/src/state/actions.ts`, `ui/tickets/done/010-green-room-controls.md` (only its table)
- `ui/src/looks/green-room/Pomodoro.tsx`: the same screen in the first look, as an example of a finished one with working controls
- `ui/src/looks/liquid/glass.css`, `ui/src/looks/liquid/Backdrop.tsx`, `ui/src/looks/liquid/Tabs.tsx` (an example of `lg` in use), `ui/src/looks/liquid/tokens.css`, `ui/src/styles/app.css`
- In `ui/src/components/`: `Icon.tsx`, `ProgressBar.tsx`, and any other file there you want to reuse

## Change only

- `ui/src/looks/liquid/Pomodoro.tsx`
- `ui/src/looks/liquid/tokens.css`, `ui/src/styles/app.css`, `ui/SPEC.md` (only to add tokens)
- A file in `ui/src/components/`, only to add a prop whose default keeps today's behaviour

## How to build it

- Rebuild the prototype's layout with Tailwind classes. Take sizes, weights, gaps and positions from the slice's markup and CSS. The tab bar and the screen's background already exist: build what is inside `.main`.
- Use the token classes (`text-fg`, `text-sub`, `text-faint`, `text-acc`, `bg-acc`, `text-ink`, `bg-surface`, `border-line`, `text-sub`, `bg-chip`, `bg-ok`). A colour that has no token goes into Liquid's `tokens.css` as a new `--st-…` token with a light-mode value, a line in `app.css`'s `@theme inline` block when it is used as a class, and a line in the SPEC's table. No hex colours in the component.
- Every screen is handed all the data as props: `media`, `pomodoro`, `stats`, `deck` and `actions` (`ScreenProps` in `ui/src/looks/registry.ts`). Take the ones this screen shows. No text or number from the sample data is typed into the component.
- Buttons are real `<button type="button">` elements with an `aria-label` when they only show an icon.
- Nothing under 14 px. No control under 48 px.

## Check

The dev server must be running (you are told its address). Run the last command once before you change anything and note its `differing pixels:` and `text pieces to fix:` lines; they must be the same when you finish.

```
npm run typecheck
npm test
node scripts/compare.mjs liquid pomodoro dark
node scripts/compare.mjs liquid pomodoro light
node scripts/compare.mjs green-room pomodoro dark
```

## Done when

- Both Liquid compare runs report under 8% differing pixels, no area of the grid over 30%, and `text pieces to fix: 0`.
- Green Room's compare for this screen gives the same two lines as before.
- Every control on the screen calls its own action, except deck controls with `hold: true`.

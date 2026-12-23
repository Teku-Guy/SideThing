# 007: Pomodoro screen, Mono

**Needs:** the ticket before it, merged

## Goal

Build Mono's Pomodoro screen: exactly what the slice shows, no more. The helpers in `ui/src/data/pomodoro.ts` already format the time and the session length. Mono is black and white with thin type and no filled panels; match the slice, not Green Room. If the slice has no cover art, mini player, volume bar or page chips, do not add one.

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/mono/pomodoro.html`: the prototype's markup for this screen
- `ui/reference/mono/look.css`: every CSS rule the prototype applies in this look
- `ui/src/data/types.ts`, `ui/src/data/sample.ts`, `ui/src/data/media.ts`, `ui/src/data/pomodoro.ts`
- `ui/src/looks/green-room/Pomodoro.tsx`: the same screen in the first look, as an example of a finished one
- `ui/src/looks/mono/Tabs.tsx`, `ui/src/looks/mono/tokens.css`, `ui/src/styles/app.css`
- In `ui/src/components/`: `Icon.tsx`, `ProgressBar.tsx`, and any other file there you want to reuse

## Change only

- `ui/src/looks/mono/Pomodoro.tsx`
- `ui/src/looks/mono/tokens.css`, `ui/src/styles/app.css`, `ui/SPEC.md` (only to add tokens)
- A file in `ui/src/components/`, only to add a prop whose default keeps today's behaviour

## How to build it

- Rebuild the prototype's layout with Tailwind classes. Take sizes, weights, gaps and positions from the slice's markup and CSS. The tab bar and the screen's background already exist: build what is inside `.main`.
- Use the token classes (`text-fg`, `text-sub`, `text-faint`, `border-line`, `bg-surface`, and Mono's greys `bg-track`, `text-control`, `border-rule`, `text-soft`). A colour that has no token goes into Mono's `tokens.css` as a new `--st-…` token with a light-mode value, a line in `app.css`'s `@theme inline` block, and a line in the SPEC's table. No hex colours in the component.
- All values come from the `pomodoro` and `media` props. No text or number from the sample data is typed into the component.
- Buttons are real `<button type="button">` elements with an `aria-label` when they only show an icon. They do nothing yet.
- Nothing under 14 px. No control under 48 px.

## Check

The dev server must be running at http://localhost:5199 (`npm run dev` in another terminal, unless you were told it already is).

```
npm run typecheck
npm test
node scripts/compare.mjs mono pomodoro dark
node scripts/compare.mjs mono pomodoro light
node scripts/compare.mjs green-room pomodoro dark
```

Run the last command once before you change anything and note its two result lines. It must give the same two lines when you finish.

## Done when

- Both Mono compare runs report under 8% differing pixels, no area of the grid over 30%, and `text pieces to fix: 0`.
- Green Room's compare for this screen gives the same result as before.

# 006: Now playing screen, Mono

**Needs:** the ticket before it, merged

## Goal

Build Mono's Now playing screen: the source line, title, artist, the track bar with both times, the transport row and the volume. Mono has no cover art on this screen and no mini player on the others unless the slice shows one. Mono is black and white with thin type and no filled panels; match the slice, not Green Room.

## Read these, and nothing else

- `ui/SPEC.md`
- `ui/tickets/README.md`
- `ui/reference/mono/now.html`: the prototype's markup for this screen
- `ui/reference/mono/look.css`: every CSS rule the prototype applies in this look
- `ui/src/data/types.ts`, `ui/src/data/sample.ts`, `ui/src/data/media.ts`, `ui/src/data/pomodoro.ts`
- `ui/src/looks/green-room/NowPlaying.tsx`: the same screen in the first look, as an example of a finished one
- `ui/src/looks/mono/Tabs.tsx`, `ui/src/looks/mono/tokens.css`, `ui/src/styles/app.css`
- In `ui/src/components/`: `Icon.tsx`, `ProgressBar.tsx`, and any other file there you want to reuse

## Change only

- `ui/src/looks/mono/NowPlaying.tsx`
- `ui/src/looks/mono/tokens.css`, `ui/src/styles/app.css`, `ui/SPEC.md` (only to add tokens)
- A file in `ui/src/components/`, only to add a prop whose default keeps today's behaviour

## How to build it

- Rebuild the prototype's layout with Tailwind classes. Take sizes, weights, gaps and positions from the slice's markup and CSS. The tab bar and the screen's background already exist: build what is inside `.main`.
- Use the token classes (`text-fg`, `text-sub`, `text-faint`, `border-line`, `bg-surface`). A colour that has no token goes into Mono's `tokens.css` as a new `--st-…` token with a light-mode value, a line in `app.css`'s `@theme inline` block, and a line in the SPEC's table. No hex colours in the component.
- All values come from the `media` and `media` props. No text or number from the sample data is typed into the component.
- Buttons are real `<button type="button">` elements with an `aria-label` when they only show an icon. They do nothing yet.
- Nothing under 14 px. No control under 48 px.

## Check

```
npm run typecheck
npm test
node scripts/compare.mjs mono now dark
node scripts/compare.mjs mono now light
node scripts/compare.mjs green-room now dark     (must be unchanged if you touched a shared component)
```

## Done when

- Both Mono compare runs report under 8% differing pixels, no area of the grid over 30%, and `text pieces to fix: 0`.
- Green Room's compare for this screen gives the same result as before.

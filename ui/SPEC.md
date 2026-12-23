# ui: the Side Thing front end (in progress)

The new front end, built on the branch `feat/frontend-ui`. It will replace `device/ui` once it is finished; until then `device/ui` is the one that runs on the device and this folder does not touch it.

## What it is

- One React app that draws the Car Thing's 800x480 screen. The PC draws it first; the backend is connected later.
- Built from small components, so a screen, a look or a mascot can be changed without touching the rest.
- Every look is a file of colour tokens. Components use Tailwind classes that read those tokens, so a component never knows which look is on.

## What it must not do

- No code copied from Nocturne UI. That project is GPL-3.0 and this app is MIT. Its way of organising components is the model, not its code.
- No network loads at run time: no web fonts, no CDN scripts, no remote images.
- No protocol frames in components. Screens take the shapes in `src/data/types.ts`. One adapter will fill those from the protocol when the backend is connected.
- No text under 14 px and no control under 48 px (main controls 60 px or more). The screen is 4 inches wide.
- Only `transform` and `opacity` are animated, and `prefers-reduced-motion` turns motion off.

## Layout

```
ui/
  src/
    main.tsx, App.tsx     the page and which screen shows
    settings.ts           look, mode, effects, screen: from the address, then saved in the browser
    styles/app.css        Tailwind and the token contract
    looks/<id>.css        one look's tokens, dark and light
    looks/index.ts        the list of looks
    components/           shared pieces: Stage, Tabs, icons, bars
    screens/              one file per screen
    data/types.ts         what the screens show
    data/sample.ts        made-up data, the same values as the prototype
  reference/
    prototype.html        the approved mock-up, whole. Do not edit it.
    <look>/               that look cut into small files: a picture, the markup and the CSS per screen
  scripts/                screenshot and compare tools
  tickets/                one small file per piece of work
```

## The token contract

Set by every look on `[data-look="<id>"]`, with a second block for `[data-mode="light"]`. Use them through Tailwind only.

| Token | Tailwind | Meaning |
| --- | --- | --- |
| `--st-fg` | `text-fg`, `bg-fg/8` | Text colour, as `r g b` |
| `--st-bk` | `bg-bk` | Screen background, as `r g b` |
| `--st-acc` | `bg-acc`, `text-acc` | The look's accent |
| `--st-ink` | `text-ink` | Text on top of the accent |
| `--st-surf`, `--st-line` | `bg-surface`, `border-line` | A panel and its border |
| `--st-sub` | `text-sub` | Secondary text |
| `--st-warn`, `--st-bad` | `text-warn`, `text-bad` | Warning and danger |
| `--st-rad` | `rounded-look` | A panel's corner radius |
| `--st-font` | `font-look` | The look's typeface |

A colour that only one look uses goes in that look's CSS file as a new `--st-…` token, with a line added to this table. Components do not hold hex colours.

## Commands

Run these in `ui/`.

- `npm install`, once
- `npm run dev`, then open `http://localhost:5199/?look=green-room&screen=now&mode=dark`
- `npm run typecheck`, `npm test`, `npm run build`: all three must pass before a pull request
- `node scripts/compare.mjs <look> <screen> [dark|light]`: screenshots the running UI and scores it against the prototype. It prints the share of pixels that differ, where they are, and every piece of text with its place, size and colour, and writes pictures to `.compare/`.
- `node scripts/reference.mjs <look>`: cuts a look out of the prototype again, after `scripts/looks.mjs` gains the look.

## Dependencies, and why

| Package | Why |
| --- | --- |
| `react`, `react-dom` | The component model the owner chose, as Nocturne UI uses. |
| `vite`, `@vitejs/plugin-react` | Dev server and build. |
| `tailwindcss`, `@tailwindcss/vite` | Styling, chosen by the owner. Version 4: configured in CSS, no config file. |
| `typescript`, `@types/react`, `@types/react-dom` | Type checking, so mistakes are caught before review. |
| `vitest` | Unit tests. |
| `pngjs`, `pixelmatch` | Read and compare screenshots in `scripts/compare.mjs`. Development only. |

A new dependency needs a line here saying why.

## Not verified yet

- Nothing in this folder has run on the Car Thing. Its browser is Chromium 120 with no graphics chip (guess: the built app runs there unchanged).
- The prototype names the fonts Figtree and Manrope but does not ship them, so today every screenshot uses the fallback font. Bundling the fonts is a ticket.

# ui

The new front end of Side Thing: the Car Thing's 800x480 screen as a React app, in eight looks. It is in progress and will replace `device/ui` when it is finished. Until the backend is connected it shows made-up data that reacts to the controls.

## Run it

In this folder:

```
npm install          # once
npm run dev          # then open http://localhost:5199/
npm run check        # types, tests, rules and build: run it before a pull request
npm run build        # only the build, which writes dist/
```

On a PC, the arrow keys or the mouse wheel turn the dial, Enter presses it (hold it for Settings), keys 1 to 4 are the top buttons, m is the settings button and Escape is Back. A click is a touch, a quick sideways drag is a swipe to the next screen, and the gear at the right end of the tabs opens Settings too.

## See one look or screen

Put it in the address:

```
http://localhost:5199/?look=aurora&screen=pomodoro&mode=light
```

- `look`: `green-room`, `mono`, `vinyl`, `bento`, `canvas`, `aurora`, `car-mode`, `liquid`
- `screen`: `now`, `pomodoro`, `stats`, `deck`
- `mode`: `dark`, `light`

The look and the mode are remembered in the browser. The other switches, such as `scene=story`, `freeze=1` and `keys=1`, are in the table "Switches in the address" in the SPEC.

## Read more

- [`SPEC.md`](SPEC.md): what this module does and must not do, the controls, the colour tokens, the commands, the dependencies
- [`src/data/README.md`](src/data/README.md): the shared helpers for everything a screen writes or draws
- [`baseline/README.md`](baseline/README.md): recorded pictures of every screen, to see what a change altered. None are recorded yet
- [`tickets/README.md`](tickets/README.md): how work is split up

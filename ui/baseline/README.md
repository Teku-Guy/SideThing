# Recorded pictures

`npm run check:pictures` compares the build with the pictures in this folder and prints PASS or FAIL for each. They show how every screen should look now. The prototype's pictures, which the design started from, are in `reference/`.

There are 144: for each of the eight looks the four screens in dark and light, the timer's setup screen in dark and light, and eight moments in dark. They are drawn at the rich effects level with Buddies off, on a frozen page. The lite level, the buddy, Settings and the link states are not in them.

The pictures with the timer in them were recorded again after the Pomodoro timer was redesigned as two lengths that repeat: for each look `pomodoro` in both modes, `moment-done`, `moment-glance` and `moment-off`. `pomodoro` is work running, and `moment-done` is the notice that a break has begun. The two lengths before a session, a running break, a pause, the Stop question and the summary are not in the pictures.

They were recorded once more when the timer's three presets were added. The presets are on the setup screen, which the first set of pictures did not include; `pomodoro-setup` was added for it afterwards (see below). Only Aurora's `pomodoro` changed, in both modes, because its running screen was resized with the setup: the panel beside the ring is taller and the main button a little smaller. The other pictures that were written again differ by no pixel that the check counts.

To check a build:

1. Start the UI: `npm run dev`
2. In another window: `npm run check:pictures`, or `node scripts/baseline.mjs check --only <look>` for one look

After a change that was meant to alter a screen, record that screen again, look at the new picture and commit it with the change:

```
node scripts/baseline.mjs --update <look> <screen>
```

`<screen>` is `now`, `pomodoro`, `stats`, `deck`, or a moment: `moment-vol`, `moment-hold`, `moment-done`, `moment-peek`, `moment-frame`, `moment-glance` or `moment-off`. A screen is recorded in dark and light at once. `node scripts/baseline.mjs record` records all 120 again. The options are at the top of `scripts/baseline.mjs`.

A picture fails when more than 0.10% of its pixels differ. What the build drew and where it differs are then in `.compare/baseline/`.

Text is drawn a little differently by each system and browser, so record and check on the same computer. CI does not run this check.


The timer's setup screen, with the three presets, has its own pictures: `pomodoro-setup-dark.png` and `pomodoro-setup-light.png` in each look's folder (the address is in `STATES` in `scripts/baseline.mjs`). With the pairing prompt (`moment-pair`), which the prototype does not have, that makes 144 pictures.

# Recorded pictures

`npm run check:pictures` compares the build with the pictures in this folder and prints PASS or FAIL for each. They show how every screen should look now. The prototype's pictures, which the design started from, are in `reference/`.

There are 120: for each of the eight looks the four screens in dark and light, and seven moments in dark. They are drawn at the rich effects level with Buddies off, on a frozen page. The lite level, the buddy, Settings and the link states are not in them.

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

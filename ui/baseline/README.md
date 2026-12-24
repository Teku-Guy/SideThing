# Recorded pictures

`npm run check:pictures` compares the build with the pictures in this folder and prints PASS or FAIL for each. They show how every screen should look now. The prototype's pictures, which the design started from, are in `reference/`.

There are none here yet. Record them once the looks are settled:

1. Start the UI: `npm run dev`
2. Record all 120 pictures: `node scripts/baseline.mjs record`
3. Look at them, then commit them.

After a change that was meant to alter a screen, record that screen again and commit it with the change:

```
node scripts/baseline.mjs --update <look> <screen>
```

`<screen>` is `now`, `pomodoro`, `stats`, `deck`, or a moment such as `moment-vol`. The options are at the top of `scripts/baseline.mjs`.

A picture fails when more than 0.10% of its pixels differ. What the build drew and where it differs are then in `.compare/baseline/`.

Text is drawn a little differently by each system and browser, so record and check on the same computer. CI does not run this check.

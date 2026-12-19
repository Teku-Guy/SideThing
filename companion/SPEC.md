# companion spec

Settings app for Side Thing on Windows. Rust + [Slint](https://slint.dev), Fluent style. Opened from the agent's tray icon; exits fully when closed, so it costs no memory the rest of the time.

## Screens
1. **Deck editor**: pages of a 4x2 tile grid matching the 800x480 screen. Drag an action onto a tile; set label, icon, live value.
2. **Actions**: create launch, hotkey, multi-action and script actions; pick which rig runs each.
3. **Buttons and dial**: map press and hold for buttons 1-4, settings, dial turn and dial press.
4. **Pomodoro blocks**: list of work/break blocks with durations; presets.
5. **Rigs and engines**: Desktop and laptop addresses (LAN, VPN), MAC for Wake-on-LAN, engine URLs.
6. **Profiles**: switch the deck automatically by foreground app.

## Rules
- Reads and writes `config/*.toml` only; the agent watches the files and reloads.
- Target under 40 MB while open (guess, measure).
- Keyboard and mouse friendly; dark theme to match the device.

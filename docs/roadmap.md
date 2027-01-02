# Roadmap

Last updated 2027-01-01. The v1 plan lives in GitHub: [spec #13](https://github.com/Teku-Guy/SideThing/issues/13) and its sub-issues, with blocking edges.

## Done
- Rust workspace and protocol crate (#14), CI (#30), fake core for UI work (#31)
- Device core that serves the UI and runs the Pomodoro (#28)
- Agent install, log and release build (#22, #33)
- Agent listener, pairing and the link to the device (#34, #16)
- Input codes recorded on the device (#3), flash research (#29)
- Debian kiosk running on the device

## Built on `feat/frontend-ui`, not merged into `main`
- New front end: eight looks, 39 buddies, settings, always-on display, and a timer with presets, countdown and stopwatch
- PC media on Now playing, with cover art and controls (#20). Left: testing seek in a real player
- PC volume on the dial (#32). Left: mute on a hold, and a configurable step
- PC time kept in step and saved on the device

## Next
- PC and GPU stats (#18, #35), then llama.cpp and Basalt (#19)
- Deck actions (#21), and power with hold-to-confirm (#23)
- The core owns the current screen, the button map and the input (#53, #17, #15)
- Screen sleep (#24)

## Paused
- Our own Yocto image (#25, #26). It is in open pull requests and has not been flashed yet, and development stays on the Debian image for now. The v1 sign-off (#27) depends on it.

## Later
- Laptop agent and Strata (v1.1)
- Phone, voice, Spotify Web API and the companion app (v2)

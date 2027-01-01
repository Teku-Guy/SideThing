# Side Thing

Custom software that turns a retired Spotify Car Thing into a desk companion with a touch screen, a dial and a small animated buddy.

![A real screenshot inside an illustrated device](01-hero.webp)

## The problem

The Car Thing is solid hardware that does nothing without its original service. Replacement software usually depends on an app running on a PC. I wanted a device that could do useful work on my desk, including when the PC is asleep.

## What it does

- **Now playing:** shows what Windows is playing, with cover art. The dial sets the PC's volume.
- **Pomodoro:** work and break lengths set with the dial, three presets, a countdown and a stopwatch.
- **Stats and Deck:** screens for PC readings and programmable tiles. They are designed and built, and run on sample data for now.
- **Eight looks and 39 buddies:** every screen in eight designs, with characters that react to music and the timer.

![The four screens, shown with sample data](03-screens.webp)
![The eight looks, shown with sample data](02-eight-looks.webp)
![All 39 buddies](04-buddies.webp)
![Timer setup, settings, the always-on display and more, shown with sample data](05-moments.webp)

## How it works

There are three parts. A React interface fills the 800x480 screen. A Rust core runs the timer and manages the connection. A Rust agent on Windows reads the system's media sessions and controls the volume. They talk over WebSockets, and the device and the PC are linked by USB.

A new PC has to be paired with a physical button press on the device. After that, both sides prove they hold the same token on every connection.

## Built with

- **Device:** Spotify Car Thing (Amlogic S905D2, quad Cortex-A53, 512 MB of memory), Debian, Chromium
- **Core and agent:** Rust, Tokio, Axum, Windows media and audio APIs
- **Interface:** TypeScript, React, Tailwind CSS, Vite
- **Process:** written specs, GitHub Issues, automated tests, CI on Windows and Linux

## My role

I set the direction, made the product and design decisions, backed up and flashed the device by hand, and tested on the real hardware. Coding agents, both Claude and local models, wrote much of the code from specs and tickets.

## What I learned

- **Memory shapes design.** One moving buddy cost 30 to 70 MB on the device, and a page of several locked it up. Buddies now move as a single piece there.
- **Prove the way back first.** Before flashing anything, I made two full backups, checked that they matched, and tested restoring one.
- **The USB port can be the bug.** Backups kept failing on the PC's own ports. A powered hub and a timing fix solved it.
- **Small budgets catch problems early.** Adding cover art pushed the Windows agent to 21 MB. Loading media only while a device is connected, and handing unused memory back to Windows, brought it down to 6 to 10 MB.

## Status

In development. Now playing, volume and the timer have been shown on the device. Live PC stats and working deck tiles come next. The new interface and the media features are on the [`feat/frontend-ui`](https://github.com/Teku-Guy/SideThing/tree/feat/frontend-ui) branch.

Independent project, not affiliated with or endorsed by Spotify.

## The image files

Single screens are in [`screens/`](screens), at twice the device's 800x480. The exception is [`on-device-aurora-volume.webp`](screens/on-device-aurora-volume.webp), which was captured on the Car Thing itself at its own size. [`social-card.png`](social-card.png) is 1200x630, for link previews. Every screen shows sample data, and the device around the hero image and the social card is an illustration.

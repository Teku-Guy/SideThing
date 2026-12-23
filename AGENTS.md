# Working on Side Thing (for humans and coding models)

This repo is built to be worked on one module at a time, often by local models with small context windows.

## Rules
- Work inside one module folder per task. Each module has a `SPEC.md` (or README) that says what it owns, what it must not do, and how to test it.
- Every message between modules is defined in [`protocol/PROTOCOL.md`](protocol/PROTOCOL.md) and [`protocol/messages.schema.json`](protocol/messages.schema.json). Change the protocol first, in its own commit, then the modules.
- Do not add a dependency without a line in the module's SPEC saying why.
- Memory budgets: device core under 15 MB, device UI one Chromium tab, agent under 20 MB working set on Windows (measured over one minute while polled). Measure before and after every feature.
- Anything marked `(guess)` in docs has not been checked on real hardware. Verify it, then remove the marker.
- This repo is public. Never commit, or write into issues or PRs, real hostnames, IPs, ports of the owner's services, MAC addresses, VPN names, emails or hardware details. Use placeholders like `<host>` and `<basalt-port>`; real values live only in the git-ignored `config/local.toml` and `AGENTS.local.md`.

## Branching and review
- One branch per ticket (`feat/<issue>-<slug>`, `fix/...`, `docs/...`), PR into `main`. Only the owner merges.
- A PR is ready when CI is green and Claude has reviewed it. PRs that touch auth, pairing, power or flashing always get a Claude review before merge.
- Agents never push to `main`, never force-push, never change repo settings or visibility.

## Library docs: use Context7
Training data goes stale. Before writing code against a library, crate, CLI or Yocto layer (and always when an attempt fails on one), pull its current docs through the Context7 MCP server: resolve the library ID, then query only the topic you need (for example "windows crate GlobalSystemMediaTransportControlsSessionManager", "tokio-tungstenite accept with headers", "kas-container build"). Put the version from `Cargo.toml` or the layer branch in the query. Quote the doc snippet you relied on in the PR description.

## When a local model gets stuck
Escalate in this order:
1. **First failure:** stop guessing. Pull the docs for every library involved from Context7 (above), re-read the ticket and the module SPEC, then try again.
2. **Second failure:** hand off to Claude as below.

After two failed attempts at a ticket (tests still red, build still broken, or a Yocto build that will not complete), hand it to Claude Code with limited tools and turns, then continue from its result:

```
claude -p "Fix #<issue>: see the ticket and AGENTS.md. Make cargo test pass." --allowedTools "Read,Edit,Bash(cargo *)" --max-turns 25
claude -p "Get the Yocto build for #<issue> to complete: see the ticket and AGENTS.md." --allowedTools "Read,Edit,Bash(kas-container *)" --max-turns 25
```

Flashing is never handed off: it stays with the owner.

## Licenses
The app (everything outside `image/`) is MIT. Nocturne is GPL-3.0, so anything copied or adapted from it, including Yocto recipes, goes under `image/` and that folder is GPL-3.0 with its own LICENSE file. Never copy Nocturne code into the MIT parts.

## Brick safety (hard rules)
The Car Thing's USB recovery mode lives in its read-only boot ROM, so a bad flash should be recoverable as long as we can put back everything it overwrote. These rules keep that true. The sources are in [`docs/research/nocturne-flash.md`](docs/research/nocturne-flash.md), and the steps in [`docs/setup-device.md`](docs/setup-device.md).
1. Before the first flash, take two full dumps into two new folders and compare their hashes, because the tool can hide errors. Keep copies off the PC and out of the repo. The dump does not save `reserved`, `boot0` or `boot1`: save raw copies of those before any image that writes `reserved`, such as Nocturne.
2. Never write the bootloader, `boot0`, `boot1`, env or `reserved`, unless the owner approved that flash or restore and everything it overwrites can be put back from checked copies or stock images. Use only superbird-tool or flashthing, plus superbird-fip-tools to put back stock `boot0` and `boot1`.
3. Never run any `fastboot` command (`fastboot flashing unlock` has bricked every device it was tried on).
4. Every image change keeps a known-good image to fall back to.
5. Flashing is done by a human, never by a coding agent.

## v1 decisions
The v1 spec is issue #13. Highlights: the Car Thing is the hub; one Rust workspace (`protocol`, `device-core`, `agent`), which replaced the Python scaffold core; plain JS UI with no build step; the agent listens only on the USB link and requires a token; our own Yocto image on Nocturne's board support layer.

## Skills (Claude Code)
This repo enables two skill packs in `.claude/settings.json`. Trust the folder when Claude Code asks, then install each once:
- **gstack** ([garrytan/gstack](https://github.com/garrytan/gstack)): run `/plugin install gstack@gstack`, then `/gstack:gstack-setup` (needs Bun; on Windows also Node.js). Its setup adds hooks to your user `~/.claude/settings.json`.
- **Matt Pocock's skills** ([mattpocock/skills](https://github.com/mattpocock/skills)): run `/plugin install mattpocock-skills@mattpocock`, then `/setup-matt-pocock-skills` once in this repo. For other agents (opencode, Cursor): `npx skills@latest add mattpocock/skills -a <agent>`.

Suggested flow per feature:
1. `/grill-me` or `/office-hours` to pressure-test the idea.
2. `/plan-eng-review` to settle architecture, data flow and the test plan.
3. `/to-spec` then `/to-tickets` to split it into GitHub issues.
4. `/implement` (TDD) on one ticket, one module at a time.
5. `/review` and `/code-review` on the diff, then `/gstack-ship` to open the PR.

## Commands
- Device core tests: `cargo test -p sidething-device-core`. Run it: `cargo run -p sidething-device-core`, then open `http://localhost:8765/`
- Rust, from the repo root: `cargo build --workspace` and `cargo test --workspace` (Windows-only features are behind `cfg(windows)`)
- UI in a desktop browser, no device or agent needed: `node tools/fake-core/server.js`, then open `http://localhost:8765/?state=normal` at 800x480 (states: `normal`, `block-done`, `empty`, `offline`, `core-offline`, `pairing`, and one for each link problem such as `not-paired`; see [`tools/fake-core/README.md`](tools/fake-core/README.md))
- New front end (in progress on `feat/frontend-ui`, replaces `device/ui` when finished): in `ui/`, `npm install` once, then `npm run dev`, `npm run typecheck`, `npm test`, `npm run build`. Its rules, which differ from `device/ui`'s, are in [`ui/SPEC.md`](ui/SPEC.md)
- Fake core tests: `node --test tools/fake-core/server.test.js`
- UI input tests, in a Chrome, Chromium or Edge already installed (skipped without one, not run in CI): `node --test tools/ui-test/input.test.js`
- Before a PR: `cargo fmt --all --check` and `cargo clippy --workspace --all-targets -- -D warnings`

## Machines
- **Car Thing**: Amlogic S905D2, 512 MB RAM, 800x480 touch, dial + 4 buttons + settings button. Debian 11 kiosk image.
- **Desktop rig**: Windows 11, NVIDIA GPUs. Car Thing plugs in here over USB. Runs Basalt (Prometheus metrics; URL in `config/local.toml`).
- **Laptop rig**: Windows 11, NVIDIA GPU, wired Ethernet (for Wake-on-LAN). Runs Strata. Reachable over LAN or VPN.
- Real names, addresses and specs for these machines: read `AGENTS.local.md` if it exists (git-ignored, on the owner's machines only).

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on Teku-Guy/SideThing. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root, created as terms and decisions are resolved. See `docs/agents/domain.md`.

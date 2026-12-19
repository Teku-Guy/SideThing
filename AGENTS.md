# Working on Side Thing (for humans and coding models)

This repo is built to be worked on one module at a time, often by local models with small context windows.

## Rules
- Work inside one module folder per task. Each module has a `SPEC.md` (or README) that says what it owns, what it must not do, and how to test it.
- Every message between modules is defined in [`protocol/PROTOCOL.md`](protocol/PROTOCOL.md) and [`protocol/messages.schema.json`](protocol/messages.schema.json). Change the protocol first, in its own commit, then the modules.
- Do not add a dependency without a line in the module's SPEC saying why.
- Memory budgets are hard limits: device core under 60 MB RSS, device UI one Chromium tab, agent under 15 MB idle on Windows. Measure before and after.
- Anything marked `(guess)` in docs has not been checked on real hardware. Verify it, then remove the marker.
- This repo is public. Never commit, or write into issues or PRs, real hostnames, IPs, ports of the owner's services, MAC addresses, VPN names, emails or hardware details. Use placeholders like `<host>` and `<basalt-port>`; real values live only in the git-ignored `config/local.toml` and `AGENTS.local.md`.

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
- Device core tests: `cd device/core && python3 -m unittest discover -s tests`
- Agent build: `cd agent && cargo build` (Windows-only features are behind `cfg(windows)`)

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

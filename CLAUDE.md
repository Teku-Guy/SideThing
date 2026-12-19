# CLAUDE.md

Notes for Claude Code in this repo. The shared rules for every coding agent live in AGENTS.md and are imported here, so read them first and don't repeat them in this file.

@AGENTS.md

## Claude's role here

- Claude mostly coordinates: writes specs and tickets, keeps the protocol in shape, and reviews PRs. Local models (run through Hermes) pick up `ready-for-agent` issues and write most of the code.
- When asked to build something, check the issue tracker first. If the work is bigger than one module, split it into tickets (see `docs/agents/`) instead of doing it all in one PR.
- Write tickets a small local model can finish alone: one module, the files to touch, the protocol messages involved, acceptance criteria, and the test command. Link the module's `SPEC.md` rather than restating it.
- When reviewing a PR, check it against the ticket, the module's `SPEC.md`, `protocol/PROTOCOL.md`, and the memory budgets in AGENTS.md. Flag scope creep and new dependencies that the SPEC doesn't justify.

## Keep private details out of the repo

This repo is public-facing. Never commit, or write into issues, PRs or comments:

- hostnames, IP addresses, ports of the owner's own services, MAC addresses, tailnet names
- emails, account names, or other personal details
- descriptions of the owner's personal setup beyond what the docs already say in general terms

Use placeholders (`<host>`, `<port>`, `00:00:00:00:00:00`, `example.local`) and put real values in `config/local.toml`, which is git-ignored. `config/example.toml` should hold only placeholders, but the scaffold version still has some concrete addresses and ports: don't treat anything in it as safe to copy. If you find a real value in the repo, point it out instead of copying it elsewhere.

## Working conventions

- Protocol changes come first, in their own commit, and update both `protocol/PROTOCOL.md` and `protocol/messages.schema.json`.
- Mark anything not verified on real hardware with `(guess)`, as AGENTS.md says. Don't remove a marker without evidence.
- Run the module's tests before opening a PR (commands are in AGENTS.md). The agent's Windows-only code is behind `cfg(windows)`, so a Linux `cargo build` doesn't prove it works on Windows: say so in the PR.
- Keep the repo owner as the commit author and add a `Co-Authored-By: Claude` trailer.
- One branch and one PR per ticket. Reference the issue in the PR body (`Closes #<n>`).

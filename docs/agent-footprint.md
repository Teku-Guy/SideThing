# Agent footprint log

The agent runs on every PC all day, next to whatever else is running, so it has
to stay small. **The limit is a 20 MB working set, averaged over one minute while
being polled** — the same rule as in [`agent/SPEC.md`](../agent/SPEC.md). Add a
row here after every ticket that adds a feature.

## How to measure

Build with `cargo build --release`, start `target\release\sidething-agentw.exe`
directly (or let the task start it once it is installed), and run this in
PowerShell on that PC. It takes one minute. Always use this command, so the
numbers can be compared. Stop only the process you started when it finishes.

```powershell
$p = Get-Process sidething-agent, sidething-agentw -ErrorAction SilentlyContinue | Select-Object -First 1; $c = $p.TotalProcessorTime.TotalSeconds; Start-Sleep 60; $p.Refresh(); '{0:N1} MB, {1:N2}% of one core' -f ($p.WorkingSet64 / 1MB), (($p.TotalProcessorTime.TotalSeconds - $c) / 60 * 100)
```

"Memory" here is the working set: the physical memory Windows has given the
agent. "One core" is a percentage of a single core, not of the machine.

Nothing answers the agent over the network yet — the WebSocket server is #34 — so
for now there is nothing to poll it with. Rows measured that way say so, and
should be re-measured once there is.

## If a change goes over

Crossing 20 MB does not fail the ticket by itself. It means the feature is not
merged until these are written down under the table:

1. **Why** it went over.
2. **How** it can be reduced, and what was tried.
3. **Keep or scrap:** if it cannot be reduced, the owner decides whether the
   feature is worth it.

| Date | Change | Host | Memory | CPU (one core) | Over? |
| --- | --- | --- | --- | --- | --- |
| 2026-12-19 | Agent that opens its log and waits, started directly — not polled yet, no server | desktop | 6.4 MB | 0.00% | No |

The first row's numbers came from the same 60-second window read straight off the
Windows process-memory API, because PowerShell scripts could not be run on that
PC at the time; `WorkingSet64` is the same figure either way.

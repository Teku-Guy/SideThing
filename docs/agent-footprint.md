# Agent footprint log

The agent runs on every PC all day, next to whatever else is running, so it has
to stay small. **The limit is a 20 MB working set, averaged over one minute while
being polled** — the same rule as in [`agent/SPEC.md`](../agent/SPEC.md). Add a
row here after every ticket that adds a feature.

## How to measure

Build with `cargo build --release -p sidething-agent`, then run this in PowerShell from the repo root. It starts the windowless agent, reads its memory every second for a minute, and stops only that process. Always measure this way, so the rows can be compared.

```powershell
$p = Start-Process .\target\release\sidething-agentw.exe -PassThru
Start-Sleep 2
$cpu = $p.TotalProcessorTime.TotalSeconds
$clock = [Diagnostics.Stopwatch]::StartNew()
$memory = 1..60 | ForEach-Object { Start-Sleep 1; $p.Refresh(); $p.WorkingSet64 / 1MB }
$share = ($p.TotalProcessorTime.TotalSeconds - $cpu) / $clock.Elapsed.TotalSeconds * 100
'{0:N1} MB, {1:N2}% of one core' -f ($memory | Measure-Object -Average).Average, $share
Stop-Process -Id $p.Id
```

"Memory" is the working set: the physical memory Windows has given the agent. Nothing polls the agent until the server in #34 exists, so measure again then, while it is polled.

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

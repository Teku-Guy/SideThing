# Agent footprint log

The agent runs on every PC all day, next to whatever else is running, so it has
to stay small. **The limit is a 25 MB working set (20 MB until 2026-12-26, when the owner raised it), averaged over one minute while
being polled** — the same rule as in [`agent/SPEC.md`](../agent/SPEC.md). Add a
row here after every ticket that adds a feature.

## How to measure

Build with `cargo build --release -p sidething-agent`, then run this in PowerShell from the repo root. It starts the windowless agent, reads its memory every second for a minute, and stops only that process. Always measure this way, so the rows can be compared.

```powershell
$p = Start-Process .\target\release\side-agent.exe -PassThru
Start-Sleep 2
$cpu = $p.TotalProcessorTime.TotalSeconds
$clock = [Diagnostics.Stopwatch]::StartNew()
$memory = 1..60 | ForEach-Object { Start-Sleep 1; $p.Refresh(); $p.WorkingSet64 / 1MB }
$share = ($p.TotalProcessorTime.TotalSeconds - $cpu) / $clock.Elapsed.TotalSeconds * 100
'{0:N1} MB, {1:N2}% of one core' -f ($memory | Measure-Object -Average).Average, $share
Stop-Process -Id $p.Id
```

"Memory" is the working set: the physical memory Windows has given the agent.

Since #34 the agent serves its WebSocket when its config names an address. To measure it serving, put `listen = "127.0.0.1:<port>"` under `[agent]` in a scratch config, set `$env:SIDETHING_CONFIG` to that file before `Start-Process`, and open a link to `/ws` inside the loop. It sends no stats yet, so until the pollers exist "polled" means this: a config with a token, one client that proves it and holds its link open (answering the agent's pings), and the same client logging in on a new link once a second. The rows from #34 say which of the two they measured; the client was a throwaway program and is not in the repo.

## If a change goes over

Crossing 25 MB does not fail the ticket by itself. It means the feature is not
merged until these are written down under the table:

1. **Why** it went over.
2. **How** it can be reduced, and what was tried.
3. **Keep or scrap:** if it cannot be reduced, the owner decides whether the
   feature is worth it.

| Date | Change | Host | Memory | CPU (one core) | Over? |
| --- | --- | --- | --- | --- | --- |
| 2026-12-19 | Agent that opens its log and waits, started directly — not polled yet, no server | desktop | 6.4 MB | 0.00% | No |
| 2026-12-21 | WebSocket server with token check and pairing (#34), listening on loopback, one new unpaired link opened every second | desktop | 7.9 MB | 0.07% | No |
| 2026-12-26 | Media sessions asked every half second, listening on loopback, no link open and nothing playing | desktop | 18.3 MB | 0.00% | No, but close |
| 2026-12-26 | The same with covers read from Windows, Spotify playing (a 177 KB PNG cover), no link open | desktop | 21.2 MB | 0.08% | **Yes, by 1.2 MB** |
| 2026-12-26 | Media asked only while a trusted link is open: no link open | desktop | 9.5 MB | 0.03% | No |
| 2026-12-26 | The same with the device core linked and Spotify paused on a track with an 85 KB cover, before memory was handed back | desktop | 21.1 MB | 0.08% | Yes |
| 2026-12-26 | The same, with memory handed back to Windows 3 seconds after the sessions are opened and after each new cover (measured from 12 seconds after the start) | desktop | 6.3 MB (3.5 to 6.6) | 0.00% | No |

The media row is 10 MB above the one before it. That is what loading Windows' media sessions costs (the WinRT runtime and its proxy to the system's media service), not the agent's own data. It was not measured with a link open or with something playing, which may add to it (guess). If stats and engines push the total over 20 MB, the options are to ask Windows for the sessions only while a device is connected, or to move media into a helper that runs only then.

**The cover row is over the limit.** As the rule above asks:

1. **Why.** Reading a cover loads Windows' stream classes (`Windows.Storage.Streams`) on top of the media sessions, and the agent holds the picture's bytes once (up to 512 KiB) plus the copy that is being read. It was measured with a track playing, which the row before was not, so part of the 2.9 MB may be the playing session and not the cover (guess: the two were not measured apart).
2. **How it can be reduced.** Not tried yet: ask Windows for sessions and covers only while a device is connected (already agreed with the owner, and it takes the agent back to about 8 MB whenever no Car Thing is there); read the cover once when the track changes and once two seconds later, not every four seconds; hand the working set back to Windows after each cover is read (`SetProcessWorkingSetSize`), which lowers the number Windows shows without changing what the agent needs; or move media into a helper program that runs only while a device is connected.
3. **Keep or scrap.** Settled by reducing it, the same day (the last three rows): the sessions and covers are asked for only while a trusted link is open, the cover is read every 10 seconds and not every 4, and the agent hands its working set back to Windows once what it loaded has been used (`SetProcessWorkingSetSize`). The owner raised the limit to 25 MB the same day, "for now", so rows before that were judged against 20 MB. What the last row does not show: it was measured with the track paused, not playing, and for one minute, so a long run with many track changes is not measured (guess: each new cover is followed by another hand-back, so it should stay near this). Handing memory back lowers what Windows counts against the agent; the libraries stay loaded, and pages the agent needs again are given back as it touches them.
| 2026-12-21 | Pairing only while opened on the PC, HMAC-SHA256 proofs both ways, link caps and keepalive (#34), same measurement as the row above | desktop | 8.0 MB | 0.07% | No |
| 2026-12-21 | Same build line after the security and spec reviews (#34): paired, one trusted link held open, plus one full login (hello, challenge, proof, hello) on a new link every second, 70 of 70 answered | desktop | 8.2 MB | 0.33% | No |
| 2026-12-22 | After the pre-merge reviews (#34): OS file lock, shared store reads, a ping every 15 s. Paired, one trusted link held open, plus one full login on a new link every second, 70 of 70 answered | desktop | 8.2 MB | 0.34% | No |
| 2026-12-22 | Third review round (#34), measured on the tree of the commit that adds this row (its parent is `ee610bc`): reads of the config under a shared lock, deadlines on the store. Paired, one trusted link held open, plus one full login on a new link every second, 70 of 70 answered | desktop | 8.2 MB | 0.36% | No |
| 2026-12-22 | Fifth review round (#34), measured on the tree of the commit that adds this row (its parent is `6aab03d`): looks at the store run beside the socket, writes ask whether they are still wanted. Paired, one trusted link held open, plus one full login on a new link every second, 70 of 70 answered | desktop | 8.2 MB | 0.33% | No |

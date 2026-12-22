# tools/superbird

Helpers for running [superbird-tool](https://github.com/ThingLabsOSS/superbird-tool) on Windows. How to use them is in
[docs/setup-device.md](../../docs/setup-device.md), Part 1.

## windows_fix.py

- **Owns:** the waits superbird-tool needs on Windows while it loads its helper program into the Car Thing's RAM.
- **Must not:** write to the device. It refuses every command that is not in `READ_ONLY_COMMANDS`. It must also not
  change which USB requests or bytes are sent: only the waits.
- **Runs inside** a superbird-tool checkout at `da05fb49`, with pyamlboot at `d2857f43`. It replaces private pyamlboot
  methods, so a different version of either needs a new test.
- **Test:** with the Car Thing in USB Mode, read `env`, `logo` and `boot_a` with `--dump_partition` and compare their
  hashes with a backup made earlier. There is no automated test, because it needs the device.
- **Also imported** by `raw_capture.py`, for the same waits (below).

## raw_capture.py

**Never run on a device (guess).** It was written from source and tested against a fake device only
(`tests/fake_device.py`). A person runs it; a coding agent never does. Its first real run is the test of everything
marked (guess) here.

- **Owns:** copying the raw eMMC areas that `--dump_device` skips, in USB burn mode, into a new folder: the start of the
  user area, `reserved`, the gaps between the stock partitions, `boot0` and `boot1`. It is "method A" of the way-back
  research ([docs/research/yocto-way-back.md](../../docs/research/yocto-way-back.md), section 1; that document comes
  with its own pull request, which has to merge first), the cross-check for the copies taken over SSH ("method B").
  **It is not enough alone:** take method B first, and trust a copy only when both methods agree.
  File names, sector ranges and the `SHA256SUMS` format are the same as method B's, so the two folders can be compared.
- **Must not:** send anything that writes. Every device command passes `ReadOnlyLink.check()`, the one allow-list, and a
  command that does not match it is never sent.

### What it can send

Three commands, and nothing else:

| Command | Limits checked before sending |
| --- | --- |
| `mmc dev 1 0`, `mmc dev 1 1`, `mmc dev 1 2` | exactly these three texts: user area, `boot0`, `boot1` |
| `amlmmc key` | only while the user area is selected |
| `mmc read <address> <lba> <count>` | all three as `0x` hex; 1 to 4096 sectors; the read ends inside the selected hardware partition (the sizes you gave); the address is sector-aligned and the read stays inside the 2 MiB RAM buffer at `0x13000000`; a hardware partition was selected and the device confirmed it; a read that touches the key area (sectors 73760 to 74271) only after `amlmmc key` |
| `mmc read 0x13000000 0x1000 0x1` or `mmc read 0x13000000 0x2000 0x1` with a boot partition selected | the one exception to "ends inside": the single sector just past the stated end of the boot partition (`0x1000` for 4096 sectors, `0x2000` for 8192), sent only to see the device refuse it |

And one USB request: pyamlboot's `readSimpleMemory` (read 64 bytes of RAM), only inside that RAM buffer.

`amlmmc key` writes nothing to storage: it sets a flag in the vendor program's RAM that lets `mmc read` cross the key
area.

**`mmc dev` is not a plain read.** In the vendor source (spsgsb/uboot at `fd61b370`) every `mmc dev` runs the eMMC
start-up code again (`common/cmd_mmc.c`, `init_mmc_device(dev, true)`), so each one:

- sets the eMMC's volatile registers again: timing and bus width (`drivers/mmc/mmc.c`, the `mmc_switch` calls for
  `EXT_CSD_HS_TIMING` and `EXT_CSD_BUS_WIDTH`), and for `boot0` and `boot1` the "which area is selected" bits of
  EXT_CSD byte 179. These are lost at power-off; none is stored on the eMMC.
- **can repeat the vendor program's start-up repair.** If its partition check did not pass when it started, the
  "checked" flag stays unset, and every later `mmc dev` tries again: it can rewrite the partition table in `reserved`
  and the three test patterns there (`mmc_init` in `drivers/mmc/mmc.c`, the block that calls `mmc_device_init` and
  `mmc_pattern_check`). A full capture sends `mmc dev` five times.
- switches the key-area guard back on.

Whether the device runs that source is a (guess). This is the main reason method B has to be taken first: it reads
`reserved` before any burn-mode session can change it.

The order, for a full capture (`--dry-run` prints it for your numbers without touching USB):

```
mmc dev 1 0
amlmmc key
mmc read 0x13000000 <lba> <count>     for user-start.raw, reserved.raw, each gap file; at most 0x1000 sectors a time,
                                      each followed by reading that RAM out
mmc read 0x13000000 0x1000 0x1        the sector just past a boot partition's end (0x2000 on a 4 MiB part):
                                      the user area has it, so this must succeed
mmc dev 1 1
mmc read 0x13000000 0x1000 0x1        the same sector again: boot0 does not have it, so this must be refused
mmc read 0x13000000 0x0 0x1000        boot0.raw; a second read from 0x1000 on a 4 MiB part
mmc dev 1 0                           back to the user area, so that boot1 is entered from there too
mmc read 0x13000000 0x1000 0x1        must succeed
mmc dev 1 2
mmc read 0x13000000 0x1000 0x1        must be refused
mmc read 0x13000000 0x0 0x1000        boot1.raw; the same
mmc dev 1 0                           always last, also after a failure
```

The read that must be refused has no effect in the vendor source: `mmc_bread` compares the sector number with the
partition's size and returns before it sends anything to the eMMC or touches RAM (`drivers/mmc/mmc.c`, "block number
exceeds max") (guess, like all of that source).

### What it cannot guarantee

- **The session is not strictly read-only.** Entering burn mode loads the vendor program into RAM and starts it. In the
  published source that program can write by itself: it repairs three test patterns in `reserved`, can rewrite the
  partition table there, and can save its environment (the research document, "Burn mode sends no write command, but
  it is not strictly read-only"). That can happen when it starts, and the `reserved` part of it again at every
  `mmc dev` this script sends (above). This script cannot prevent that and neither can any other burn-mode tool. It is
  why method B is taken first.
- **The handshake is not this script's.** Entering burn mode is superbird-tool's own code with `windows_fix.py`'s
  waits. That code writes the helper program to RAM (not to storage) and sends one command of its own, `amlmmc part 1`
  (a listing), which the allow-list above does not cover.
- **Stale reads are caught at the first and last sector of each read, not in between.** If `mmc read` fails without
  saying so, the RAM buffer still holds the previous chunk. The script (1) stops on any answer that is not `success`;
  (2) keeps a copy of what the buffer held, and after each read compares the first and the last sector with it; (3) if
  either is unchanged (two chunks of zeros in a row, identical `boot0` and `boot1`), reads a different single sector
  over that spot until the RAM there changes, repeats the real read, and requires the old bytes back. A read that does
  nothing fails (2) and (3). **Not caught:** a read that fills the first and last sector, skips sectors in between and
  still answers `success`. Comparing with method B is what catches that. If every sector tried in step (3) holds
  the same bytes (for example an erased boot partition), the read cannot be proven and the script stops.
- **A select that does not switch is caught only by size.** Each boot partition is entered from the user area, and the
  sector just past its stated end is asked for before and after the `mmc dev`: the user area must read it, the boot
  partition must refuse it. So a `mmc dev 1 1` or `mmc dev 1 2` that answers `success` and stays on the user area stops
  the run, and so does a `--boot` smaller than the real partition (a larger one fails at the read itself). **Not
  caught:** a device that switches to the *other* boot partition, or to anything else of the stated size. The contents cannot decide it: the vendor writes the same image to `boot0`,
  `boot1` and the start of the user area, so identical files can be genuine. The script prints a `NOTE` when a boot
  file equals the start of `user-start.raw` or the other boot file, and does not stop. Only method B settles it.
- **Bit errors the eMMC reports only in its status are not seen.** In the vendor source `mmc_read_blocks` checks that
  the read command went through and does not look at the card-status bits of the answer, so an ECC error reported only
  there would pass as a good read, twice in a row and with a correct proof. Only the comparison with method B, which
  reads through the Linux driver, catches that.
- **It does not know your device.** The boot partition size, the end of `data` and the user-area size are the numbers
  you give it. It checks them against the allowed values (4096 or 8192; 7733248 or 7634944; size not below the end) and
  cannot check them against the device. A read past the real end is answered `failed`, which stops the run, and a
  boot partition larger than stated stops it too (above). A wrong user-area size or `data` end is not detected if it
  is too small: the tail is then cut short or missing.
- **Speed and waits are guesses.** About 232 MiB at the 545 KB/s upstream measured is seven to eight minutes (guess). It
  waits up to 5 s for each command's answer and 0.2 s after it (guess).

### Running it

Windows PowerShell, in the `superbird-tool` folder set up as in [docs/setup-device.md](../../docs/setup-device.md)
step 1, venv active. Copy **both** `windows_fix.py` and `raw_capture.py` there. Take method B first. Then put the
Car Thing in USB Mode (hold buttons 1 and 4 while plugging in) and use the three numbers recorded for method B:

```powershell
python raw_capture.py --boot <4096 or 8192> --end <end> --size <size> --dry-run C:\carthing-backup\raw-method-a
python raw_capture.py --boot <4096 or 8192> --end <end> --size <size> C:\carthing-backup\raw-method-a
```

- The folder must not exist. Nothing is ever overwritten, and a folder from a failed run is not reused.
- The run is good only if it ends with `ALL OK` and then the line telling you to unplug. While it runs, every file is
  called `<name>.partial`; the files get their names, and `SHA256SUMS` is written, only after everything was read, the
  user area was selected again and every file was read back from disk with the same hash.
- **A folder without `SHA256SUMS` is not a capture**, whatever its files are called. That file is written last. If the
  run prints `STOPPED`, the folder normally holds only `.partial` files; if the very last renames failed, a few files
  may already have their names, and the folder is still unusable. Never complete such a folder by hand.
- After any error the Car Thing stops answering until it loses power (as in the guide, step 3). After an error the
  script sends `mmc dev 1 0` once more, but an answer then may belong to an earlier command, so it never tells you the
  user area is selected.
- **Always unplug the Car Thing for ten seconds afterwards**, whether it worked or not and whatever was printed: the
  key-area guard may still be off, and a boot partition may still be selected.
- For the read-back after a restore, into another new folder (`env.dump` is only copied when asked for):
  ```powershell
  python raw_capture.py --boot <...> --end <...> --size <...> --only user-start.raw,reserved.raw,env.dump,boot0.raw,boot1.raw C:\carthing-backup\raw-readback-1
  ```
- Then compare with method B as the research document says ("How to verify the copies").

### Why it imports windows_fix.py

`windows_fix.py` is unchanged: its `READ_ONLY_COMMANDS` list and its behaviour when run are the same. Importing it
applies its patched waits, and `raw_capture.py` then calls superbird-tool's `enter_burn_mode` itself. The other way,
adding a command to `READ_ONLY_COMMANDS`, would not have worked alone: that list only filters `superbird_tool.py`'s own
flags, and none of them reads sectors of a hardware partition. On Linux and macOS the same import is used; the longer
waits are harmless there (guess).

### Test

From the repo root, no device and no extra packages:

```
python -m unittest discover -s tools/superbird/tests
```

The fake device models the three hardware partitions, the RAM buffer (a failed read leaves the old bytes), the
key-area guard and its reset by `mmc dev`, replies, USB errors and short reads, from the vendor source. Whether the real
device behaves like that source is what the first real run shows.

## Dependencies

- `raw_capture.py` adds none: it uses the Python standard library, and pyamlboot through superbird-tool.

- `libusb` (PyPI, pinned in the guide): ships `libusb-1.0.dll`. pyusb needs that DLL for its libusb-1.0 backend, the one
  that worked with WinUSB; Windows does not include it.
- pyusb and pyamlboot are superbird-tool's own dependencies.

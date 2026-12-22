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
- **Also imported** by `raw_capture.py` and `first_stage_proof.py`, for the same waits (below). The file itself is
  unchanged by either.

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
  either is unchanged (two chunks of zeros in a row, the zeros that end both boot partitions), reads a different single sector
  over that spot until the RAM there changes, repeats the real read, and requires the old bytes back. A read that does
  nothing fails (2) and (3). **Not caught:** a read that fills the first and last sector, skips sectors in between and
  still answers `success`. Comparing with method B is what catches that. If every sector tried in step (3) holds
  the same bytes (for example an erased boot partition), the read cannot be proven and the script stops.
- **A select that does not switch is caught only by size.** Each boot partition is entered from the user area, and the
  sector just past its stated end is asked for before and after the `mmc dev`: the user area must read it, the boot
  partition must refuse it. So a `mmc dev 1 1` or `mmc dev 1 2` that answers `success` and stays on the user area stops
  the run, and so does a `--boot` smaller than the real partition (a larger one fails at the read itself). **Not
  caught:** a device that switches to the *other* boot partition, or to anything else of the stated size; and a card
  that reports the switch as done but did not switch (the refusal comes from the size the vendor program believes,
  not from the card). The contents alone cannot decide it. On the one device read so far (method B, 2026-12-22)
  `boot0` holds the same image as the user area from sector 1, behind an info sector of its own, and `boot1` holds
  another bootloader; the vendor's writer is meant to put one image in all three places, so on another device
  identical boot files can be genuine. The script prints a `NOTE` when a boot file equals the start of
  `user-start.raw`, sector 0 included, or the other boot file, and does not stop. Only method B settles it: if method
  B shows `boot0` and `boot1` different and this capture shows them identical, this capture is wrong, and
  `compare_captures.py` stops on it.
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
- **Only run this while the device has the stock layout** (now, or after the restore folder was written back). Once
  our own image is flashed, burn mode itself may write a partition table or test pattern into that install.
- **Always unplug the Car Thing for ten seconds afterwards**, whether it worked or not and whatever was printed: the
  key-area guard may still be off, and a boot partition may still be selected.
- For the read-back after a restore, into another new folder (`env.raw` is only copied when asked for; the name is the one
  `compare_captures.py --readback` expects):
  ```powershell
  python raw_capture.py --boot <...> --end <...> --size <...> --only user-start.raw,reserved.raw,env.raw,boot0.raw,boot1.raw C:\carthing-backup\raw-readback-1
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

## first_stage_proof.py

**Never run on a device (guess).** Written from superbird-tool's source and tested against a fake device only
(`tests/fake_device.py`, `FakeUsbModeCarThing`). A person runs it; a coding agent never does.

- **Owns:** one question. Do the 64 KiB our flash would put in `boot0`, `boot1` and the user area start this unit? It
  answers it from RAM, over USB, without sending a write.
- **Must not:** send any command to the vendor program. No eMMC command at all, not `mmc dev`, not the `amlmmc part 1`
  that superbird-tool's own `enter_burn_mode` sends, no memory read. `HandshakeLink` is the only code that talks to the
  device and has three methods: load the verified 64 KiB and run them, read the first stage's next request, answer it
  with that piece of the vendor program.

### What it does

superbird-tool enters burn mode by sending a first stage (`images/superbird.bl2.encrypted.bin`, 64 KiB) to the chip's
RAM at `0xfffa0000`, running it, and handing it the vendor program (`images/superbird.bootloader.img`) piece by piece as
it asks (`superbird_device.py` at `da05fb49`, `bl2_boot` and `enter_burn_mode`). This script does the same with the
first stage **from a file you name**, then looks whether the device shows up in burn mode, as `--find_device` does,
and ends.

Before USB is touched it refuses, with exit status 2:

- a first stage that is not exactly 65536 bytes (`--first-stage`), or an image that is not 2 MiB or 4 MiB
  (`--from-image`, which takes the 65536 bytes from byte 512);
- 64 KiB whose SHA-256 is not the one given with `--sha256` (all 64 hex digits; there is no default);
- a vendor program that is not superbird-tool's own file at `da05fb49` (by SHA-256, fixed in the script);
- with `--boot-bin`, 64 KiB that are not bytes 512 to 66047 of that 2 MiB boot file;
- an image whose first sector is not mostly zeros. That is how the backup's `bootloader.dump` is caught: it is 2 MiB
  too, but its first stage starts at byte 0;
- a device that is not in the chip's ROM USB Mode, by `--find_device`'s rule and by its USB product string
  (`GX-CHIP`). A device already in burn mode is refused: superbird-tool treats that as success, and here it would be a
  false pass, because the usual first stage has already run.

What goes over USB is exactly what superbird-tool's handshake sends, with another first stage: the 64 KiB, "run", and
for each request of the first stage pyamlboot's `OKAY` acknowledgement, the piece asked for, and an `AMLS` block with
its checksum. A request for bytes the vendor program does not have gets its `OKAY` (pyamlboot sends that as soon as it
reads the request) and no data.

### What a pass shows, and what it does not

`BURN MODE REACHED` (exit status 0) is printed only if `--find_device`'s rule says burn mode **and** the USB product
string reads `M8-CHIP`; the string is printed. superbird-tool also counts a string it cannot read as burn mode; this
script reads the string up to five times, a second apart (descriptor reads only), and if it still cannot be read
says `NOT PROVEN`, adds that the first stage appears to have started and that this is not its failure, and asks for
a repeat after ten seconds unplugged. A pass shows, for this unit `(guess, until it has run once)`:

- the ROM took these exact 64 KiB over USB and ran them. If this unit's ROM checks a first stage's signature, it
  accepted this one `(guess: whether it checks, and whether the check is the same from USB and from eMMC)`;
- the first stage started on this unit's hardware: it set up memory, talked over USB and asked for the vendor program
  `(guess: that those requests come from the first stage and not from the ROM; in superbird-tool's flow they follow
  "run")`;
- it accepted superbird-tool's vendor program and started it.

It does **not** show:

- **that the ROM finds a first stage on the eMMC, or in which copy.** Over USB the ROM is handed the bytes. From the
  eMMC it has to read them itself, from sector 1 of the user area, then `boot0`, then `boot1` by mainline U-Boot's
  documentation `(guess)`. Nothing here exercises that. The other half of the evidence is the capture: these same
  bytes are in the user area and in `boot0` of a unit that starts every day;
- **that the first stage loads the rest from the eMMC.** Started over USB it takes the next program over USB. Started
  from the eMMC it reads the partition table and a bundle from storage: other code in the same 64 KiB;
- **that it accepts our bundle.** It was given the vendor program, not the bundle inside `superbird-boot.bin`;
- anything about `boot1`'s own first stage, or about a flash.

`NOT PROVEN` (exit status 1) is not "disproven". The script says how far it got: nothing answered after "run" (the
first stage did not start, or the ROM did not take it), or the first stage asked for the vendor program and burn mode
never came (it may refuse that program, which says nothing about ours). Either way: do not flash on that run.

**The device may start normally by itself.** If a first stage does not start, or the device does not show up on USB
again within 10 to 20 seconds, the chip can give up on USB and start from the eMMC as at any power-on `(guess)`. A
normal start can save its environment to `env`, like any other start of the stock system. That is one more reason to
take method B and the backup first, and to unplug the device as soon as the script has ended.

**Can a failed try leave anything behind?** Not in storage, as far as the requests go: write RAM, run, and the first
stage's own requests for data are all it sends, and none names the eMMC. The ROM is mask ROM and keeps its state in RAM
`(guess: its source is not public)`. What the first stage does by itself when it starts is not known; the argument
that it is harmless is that the same 64 KiB already start this unit at every power-on, if the documented ROM order
holds `(guess)`. Unplugging for ten seconds clears RAM.

**What it cannot guarantee** is the same as for every burn-mode session: once the vendor program runs it can, by
itself, repair the partition table and the test patterns in `reserved` and save its environment (see "What it cannot
guarantee" under `raw_capture.py`). So take method B first, and run this only while the device has the stock layout.

### Running it

Windows PowerShell, in the `superbird-tool` folder set up as in [docs/setup-device.md](../../docs/setup-device.md)
step 1, venv active. Copy **both** `windows_fix.py` and `first_stage_proof.py` there.

1. On the PC only, get the hash of the first stage that is on the device today, from the method B capture, and check
   that the build's boot file carries the same one. Neither line touches USB:
   ```powershell
   python first_stage_proof.py --show-hash --from-image C:\carthing-backup\raw-method-b\boot0.raw
   python first_stage_proof.py --from-image C:\carthing-backup\raw-method-b\boot0.raw --boot-bin <build>\superbird-boot.bin --sha256 <the 64 hex digits just printed> --dry-run
   ```
   The bytes sent are `boot0.raw`'s; `--boot-bin` makes the script refuse unless the build's boot file holds the same
   64 KiB at byte 512, and `--sha256` unless they have that hash. `--from-image` is for copies of a boot partition
   and for a boot image that starts with a sector of mostly zeros `(guess: whether our superbird-boot.bin does)`. It
   refuses the backup's `bootloader.dump`, whose first stage starts at byte 0.
2. Put the Car Thing in USB Mode (unplug it, hold buttons 1 and 4, plug it in) and run the same line without
   `--dry-run`:
   ```powershell
   python first_stage_proof.py --from-image C:\carthing-backup\raw-method-b\boot0.raw --boot-bin <build>\superbird-boot.bin --sha256 <the same 64 hex digits>
   ```
3. Write down the last lines it prints. **Then unplug the Car Thing for ten seconds**, whether it passed or not, before
   doing anything else with it.

### Test

`python -m unittest discover -s tools/superbird/tests` (`test_first_stage_proof.py`). The fake has the four pyamlboot
methods the handshake uses and keeps every other call, a bulk command above all, as forbidden. Tested: a wrong size,
a wrong or shortened hash, a boot file that differs, `bootloader.dump` given as an image, another vendor program, a
device not in ROM USB Mode or already in burn mode, burn mode without the `M8-CHIP` string, a first stage that does not start, one
that starts and never reaches burn mode, one that never stops asking or asks outside the vendor program, a USB error
at each step, and that nothing but the handshake's own requests is ever sent. How a real ROM and first stage answer is
what the first real run shows.

## compare_captures.py and make_restore_folder.py

PC-only helpers for the way back from our own image. The steps they belong to are in
`docs/research/yocto-way-back.md` (sections 1 and 6). They read and write files on the PC and nothing else.

- **Own:** comparing the two raw captures (`raw-method-a`, `raw-method-b`), comparing a read-back with the restore
  folder, and building and checking the restore folder for leg (e1) and the optional gaps folder.
- **Must not:** talk to a device or to USB, run `flashthing-cli`, `superbird_tool.py` or `fastboot`, or change a
  capture folder. They use the Python standard library only.
- **`superbird_layout.py`** holds the stock partition table once (from flashthing's `lib/src/partitions.rs` at
  `8014613`). Every file name, sector and size the two tools use is derived from it.

```
python compare_captures.py raw-method-a raw-method-b --boot-sectors <4096 or 8192> --user-sectors <size> --end-sectors <end> --bootloader-dump <backup>/bootloader.dump --boot-bin <build>/superbird-boot.bin --ext-csd-179 <byte 179 in hex>
python make_restore_folder.py raw-method-b <new folder> --cross-check raw-method-a --env-dump <backup>/env.dump --env-dump-sha256 <hash> --boot-sectors <4096 or 8192> --user-sectors <size> --end-sectors <end> [--gaps-out <new folder>]
python make_restore_folder.py --check <restore folder> --boot-sectors <4096 or 8192> --capture raw-method-b --env-dump-sha256 <hash>
python make_restore_folder.py --check-gaps <gaps folder> --user-sectors <size> --end-sectors <end>
python compare_captures.py --readback <restore folder> <read-back folder> --boot-sectors <4096 or 8192>
```

`<size>` and `<end>` are the numbers the capture block in the document uses. Every folder, the method A folder and a
read-back folder included, needs a `SHA256SUMS` made with `sha256sum *.raw > SHA256SUMS`. A read-back folder holds
`user-start.raw`, `reserved.raw`, `env.raw`, `boot0.raw` and `boot1.raw`.

Exit status of `compare_captures.py`: `0` only if every check ran and everything matched (the last line then starts
with `OK:`); `1` for a hard stop (a key-area or partition-table difference, any difference the document does not
explain, a folder that does not verify, a first stage in the user area or in `boot0` that is not the boot file's);
`3` if the only findings are ones the document explains, such as a rewritten test pattern or a key area that is one
repeated byte, or if the first-stage check was left out. `3` is not a pass: a person decides. `2` is a mistake on the
command line. `make_restore_folder.py` exits `0` only if it built the folders, or checked one and found it right.

Lines that start with `RECORDED:` are facts to write down. They change no exit status. A `boot1` that differs from
`boot0` is one: see the next section.

### The first-stage check, and what was read from a device

The first real capture (method B, over SSH, 2026-12-22) changed what this check has to ask. On that device:

- the first stage at sector 1 of the user area and the one in `boot0` are the same 64 KiB, and they are the first 64 KiB
  of the backup's `bootloader.dump`. `bootloader.dump` equals the user area, sectors 1 to 4096, and `boot0` from byte
  512 holds the same image;
- `boot1` holds the same info sector, **another first stage and another bundle**;
- EXT_CSD byte 179 reads `0x00`: no boot partition is enabled, and the device starts all the same;
- the key area is all zeros, and so are the gaps and the user area after the bootloader. Data ends where the device
  ends, so there is no `gap-tail.raw`.

Which copy the ROM starts was **not observed** on that device, and the two sources do not agree:

- Mainline U-Boot's Amlogic boot-flow document (u-boot at `9caa9de`, `doc/board/amlogic/boot-flow.rst`, "eMMC"): the
  ROM of GXL and newer chips looks for the first stage at sector 1 of the user area, then in `boot0`, then in `boot1`.
- superbird-fip-tools (at `a1696cf`, `docs/boot-chain.md`): the ROM loads the first stage "from boot0 or boot1 (per
  EXT_CSD BOOT_PARTITION_ENABLE)", and `boot1` is the default on the Car Thing. That rests on a register reading of
  `0x11` on their units, not on a test that tells `boot0` from `boot1`.

This device reads `0x00` (nothing enabled) and starts. That weakens the second reading for this device; it does not
settle it `(guess, both ways)`. An earlier version of this tool went by the second reading alone and expected
`boot1`; that rule stopped on this healthy device. The tool now checks what holds under either reading:

- **stop:** the first stage in the user area (sector 1) or in `boot0` is not the first 64 KiB of `bootloader.dump`, or
  not the 64 KiB at byte 512 of the boot file; `bootloader.dump` matches neither the user area from sector 1 nor a
  boot partition; either file is not 2 MiB;
- **recorded, no stop:** `boot1`'s first stage differs from `boot0`'s; the bundle after it differs; `boot0` and
  `boot1` differ in their first 2 MiB. Nothing requires `boot0` to equal `boot1`. **The tool cannot tell a damaged
  `boot1` from a different but valid one**, and says so on each of these lines. `boot1.raw` is its only copy: restore
  it to `boot1` only;
- **decision (`3`), `boot1-suspect`:** sector 0 of `boot1` (the info sector) differs from `boot0`'s; a sector of
  `boot1`'s first stage is one repeated byte (blank, cut short); `boot1`'s bundle is blank, or has a sector of one
  repeated byte before its last sector of data. These are the only signs of a broken `boot1` the tool can see. **Not
  seen:** a bundle that is cut short and blank from there on, because a bundle ends in padding anyway;
- **decision, `boot0-not-dump`:** `boot0` from its second sector is not `bootloader.dump` over its whole length (2 MiB
  less one sector on a 2 MiB part). Each of the three copies is compared with the whole dump and the result is
  always printed, also when it does not match;
- **decision, `dump-origin`:** the user-area copy is not `bootloader.dump` over its whole 2 MiB, or on a 4 MiB part
  `boot1` is not;
- **decision, `boot-enable`:** `boot1`'s first stage is not the boot file's and `--ext-csd-179` says `boot1` is
  enabled for boot, or was not given. Under the second reading the ROM would then start that other first stage. The
  same when `boot1`'s first stage is the boot file's and the bundle after it is not `boot0`'s;
- **decision, `blank-key-area`:** the key area is one repeated byte in both captures. Read from the running system
  that means empty: the published kernel source has no guard on that area `(guess: that the device runs that
  source)`. Read in burn mode a refused read can look the same, which is why both captures must show it;
- `--ext-csd-179` takes the byte as read from the device (`0x00` on that device). No value of it is a stop.

`make_restore_folder.py` refuses a capture that is incomplete, has a wrong size or does not match its own hashes; a
capture that does not agree with the second one (a finding that needs a decision needs `--accept <kind>` from the
owner: `test-pattern`, `blank-key-area`, `equal-files` or `boot1-suspect`; a `RECORDED` line needs none); an
`env.dump` of the wrong size or hash; an output path that exists; and steps that overlap or are out of order. The
restore folder holds the five files, `meta.json` exactly as the document prints it, and a `SHA256SUMS` that also covers
`meta.json`. `--check` prints what each step writes where, in sectors and MiB: read that before running anything.
**Without `--capture`, `--check` cannot tell whether `boot0.raw` and `boot1.raw` were swapped** (with `SHA256SUMS`
rewritten to match): it prints a `WARNING` and still passes. Always give `--capture`.

What they prove:

- each folder is complete, has the right sizes and matches the hashes written when it was made;
- the two captures are the same bytes, or exactly where they are not (which area of `reserved`, which bytes);
- both partition tables parse, have a right checksum, match each other entry by entry and match the stock table as a
  device stores it (its `bootloader` entry is 8192 sectors, not the 4096 that tools write there; `data` has two sizes);
- the first stage at sector 1 of `user-start.raw` and in `boot0.raw` is the one in the dump and in the boot file given;
- `meta.json` has the document's steps, order and sectors and nothing else, and the files are the ones hashed.

What they do not prove:

- that a capture holds what is on the device: two methods that agree are the evidence, the tool only compares them.
  **Two captures that are wrong in the same way pass.** Comparison cannot find an error both share;
- that the two folders came from two methods. **A plain copy of capture A passes as capture B.** The tool refuses the
  same folder given twice, under any spelling, and files that are hard links of each other, but it cannot tell two
  honest captures from one folder copied;
- which copy of the first stage the ROM starts. The check takes the order from documentation (above). The tool says
  what each of the three places holds; only a serial log of one power-on shows which one was used;
- that the whole device was captured. `--user-sectors` is what the person read from the device: **a number that is
  too small hides a tail that was never captured**, and the tool then expects no `gap-tail.raw`;
- that the right files were given. Which folder is method B's, which `env.dump` is the backup's and which boot file
  is the build's are things the person tells the tool;
- that every device stores the table one device did. The table format comes from `spsgsb/uboot` at `fd61b37`, and the
  parser read a real `reserved.raw` on 2026-12-22: 18 entries, version `01.00.00`, checksum `0x4337b596`, and the stock
  table this tool builds is that table byte for byte, flags included (0 for `bootloader` to `fip_b`, 1 for `logo` to
  `settings`, 4 for `data`). One device is the evidence for the flags of the twelve entries the vendor program does
  not build in. If another device's table is refused, stop and ask; do not work around it;
- that flashthing reads the folder as intended, that a restore works, or that the device starts afterwards. Leg (e1)
  is untested;
- without `--capture` and `--env-dump-sha256`, `--check` cannot tell a file that was replaced together with its line
  in `SHA256SUMS`. It says in its output which of the two comparisons it ran;
- `make_restore_folder.py` does not run the first-stage check. That is a separate run of `compare_captures.py`.

- **Test:** `python -m unittest discover -s tools/superbird/tests` from the repo root (about a minute and a half; some
  tests write captures at their real size, more than 1 GB of temporary files at a time, removed afterwards). The main good
  case is a synthetic unit shaped like the one device read so far (`fixtures.World`, shape `read`, and
  `device_like_emmc` in `test_tools_agree.py`): `boot1` different, key area zeros, no tail gap. It goes from a fake
  capture through compare, restore folder, check and read-back.
- **Opt-in, on a real capture:** `tests/test_real_capture.py` is skipped unless three environment variables name a
  capture on this PC. It reads those folders, works in a temporary folder outside the repo and removes it. Nothing
  real is ever put in the repo:
  ```powershell
  $env:SUPERBIRD_REAL_CAPTURE = "C:\carthing-backup\raw-method-b"
  $env:SUPERBIRD_REAL_BACKUP = "C:\carthing-backup\<a full, checked backup>"
  $env:SUPERBIRD_REAL_SIZES = "<boot>,<size>,<end>"
  $env:SUPERBIRD_REAL_EXT_CSD_179 = "<byte 179 in hex>"   # optional; without it a boot1 that differs needs a decision
  python -m unittest discover -s tools/superbird/tests -p test_real_capture.py -v
  ```
  Run on 2026-12-22 against the first method B capture: the folder verifies, the table is the stock one byte for
  byte, compare does not stop (it records `boot1` and asks about the empty key area), and a restore folder builds and
  passes its check. The second capture there is a copy of the first, so it says nothing about two methods agreeing.

## Dependencies

- `raw_capture.py` and `first_stage_proof.py` add none: they use the Python standard library, and pyamlboot through
  superbird-tool.

- `libusb` (PyPI, pinned in the guide): ships `libusb-1.0.dll`. pyusb needs that DLL for its libusb-1.0 backend, the one
  that worked with WinUSB; Windows does not include it.
- pyusb and pyamlboot are superbird-tool's own dependencies.
- `compare_captures.py`, `make_restore_folder.py` and `superbird_layout.py` have none.

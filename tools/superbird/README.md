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
python compare_captures.py raw-method-a raw-method-b --boot-sectors <4096 or 8192> --user-sectors <size> --end-sectors <end> --bootloader-dump <backup>/bootloader.dump --boot-bin <build>/superbird-boot.bin --boot-selection <boot1 or unread>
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
explain, a folder that does not verify); `3` if the only findings are ones the document explains, such as a rewritten
test pattern or a key area that is one repeated byte, or if the first-stage check was left out. `3` is not a pass: a person decides. `2` is a mistake on the
command line. `make_restore_folder.py` exits `0` only if it built the folders, or checked one and found it right.

`make_restore_folder.py` refuses a capture that is incomplete, has a wrong size or does not match its own hashes; a
capture that does not agree with the second one (an explained finding needs `--accept <kind>` from the owner); an
`env.dump` of the wrong size or hash; an output path that exists; and steps that overlap or are out of order. The
restore folder holds the five files, `meta.json` exactly as the document prints it, and a `SHA256SUMS` that also covers
`meta.json`. `--check` prints what each step writes where, in sectors and MiB: read that before running anything.

What they prove:

- each folder is complete, has the right sizes and matches the hashes written when it was made;
- the two captures are the same bytes, or exactly where they are not (which area of `reserved`, which bytes);
- both partition tables parse, have a right checksum, match each other entry by entry and match the stock table as a
  device stores it (its `bootloader` entry is 8192 sectors, not the 4096 that tools write there; `data` has two sizes);
- the first stage in `boot1.raw` (and `boot0.raw`) is the one in the dump and in the boot file given;
- `meta.json` has the document's steps, order and sectors and nothing else, and the files are the ones hashed.

What they do not prove:

- that a capture holds what is on the device: two methods that agree are the evidence, the tool only compares them.
  **Two captures that are wrong in the same way pass.** Comparison cannot find an error both share;
- that the two folders came from two methods. **A plain copy of capture A passes as capture B.** The tool refuses the
  same folder given twice, under any spelling, and files that are hard links of each other, but it cannot tell two
  honest captures from one folder copied;
- that the whole device was captured. `--user-sectors` is what the person read from the device: **a number that is
  too small hides a tail that was never captured**, and the tool then expects no `gap-tail.raw`;
- that the right files were given. Which folder is method B's, which `env.dump` is the backup's and which boot
  partition the ROM uses are things the person tells the tool;
- that the device's partition table is stored the way the vendor source says `(guess)`: the table format comes from
  `spsgsb/uboot` at `fd61b37` and has not been tried on a real `reserved.raw`. If a real table is refused, stop and
  ask; do not work around it;
- that flashthing reads the folder as intended, that a restore works, or that the device starts afterwards. Leg (e1)
  is untested;
- without `--capture` and `--env-dump-sha256`, `--check` cannot tell a file that was replaced together with its line
  in `SHA256SUMS`. It says in its output which of the two comparisons it ran;
- `make_restore_folder.py` does not run the first-stage check. That is a separate run of `compare_captures.py`.

- **Test:** `python -m unittest discover -s tools/superbird/tests` from the repo root (about half a minute; one test
  writes two captures at their real size, about 500 MB of temporary files).

## Dependencies

- `libusb` (PyPI, pinned in the guide): ships `libusb-1.0.dll`. pyusb needs that DLL for its libusb-1.0 backend, the one
  that worked with WinUSB; Windows does not include it.
- pyusb and pyamlboot are superbird-tool's own dependencies.
- `compare_captures.py`, `make_restore_folder.py` and `superbird_layout.py` have none.

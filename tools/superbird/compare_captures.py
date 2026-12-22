#!/usr/bin/env python3
"""Compare two raw captures of the Car Thing's eMMC, or a restore folder and a read-back.

PC only. This program never talks to a device or to USB: it reads files and prints.

  compare_captures.py raw-method-a raw-method-b --boot-sectors 4096 --user-sectors N
      --end-sectors N --bootloader-dump <backup>/bootloader.dump
      --boot-bin <build>/superbird-boot.bin [--ext-csd-179 0x00]

  compare_captures.py --readback <restore folder> <read-back folder> --boot-sectors 4096

Exit status: 0 only if every check ran and everything matched; 1 for a hard stop;
3 if the only findings are ones the specification explains (or a check was left out),
which a person still has to decide on; 2 for a mistake on the command line.

Lines that start with RECORDED are facts to write down. They do not change the exit status:
a boot1 that holds another bootloader than boot0 is one (see check_first_stage). A boot1 that
looks blank or broken, a boot0 that is not the dump after its first stage, and a boot1 that
differs while EXT_CSD byte 179 enables it (or was not given) are decisions.
"""

import argparse
import os
import sys

import superbird_layout as layout

EXIT_MATCH = 0
EXIT_STOP = 1
EXIT_USAGE = 2
EXIT_DECISION = 3

DECISION_PATTERN = "test-pattern"
DECISION_ENV = "env-first-64k"
DECISION_BLANK_KEY = "blank-key-area"
DECISION_EQUAL_FILES = "equal-files"
DECISION_DUMP_ORIGIN = "dump-origin"
DECISION_NOT_CHECKED = "not-checked"
DECISION_BOOT1 = "boot1-suspect"
DECISION_BOOT0 = "boot0-not-dump"
DECISION_BOOT_ENABLE = "boot-enable"

CANNOT_TELL = "This tool cannot tell a damaged boot1 from a different but valid one."


class Report:
    """Collects findings. A stop always wins over a decision, and both over a match."""

    def __init__(self, out):
        self.out = out
        self.stops = []
        self.decisions = []
        self.decision_kinds = []
        self.records = []

    def say(self, text):
        print(text, file=self.out)

    def stop(self, text):
        self.stops.append(text)
        self.say("STOP: " + text)

    def record(self, text):
        """A fact to write down. It never changes the exit status."""
        self.records.append(text)
        self.say("RECORDED: " + text)

    def decide(self, text, kind):
        self.decisions.append(text)
        self.decision_kinds.append(kind)
        self.say("DECISION NEEDED: " + text)

    def status(self):
        if self.stops:
            return EXIT_STOP
        if self.decisions:
            return EXIT_DECISION
        return EXIT_MATCH


def _sizes(specs):
    return {spec.name: spec.sectors * layout.SECTOR_BYTES for spec in specs}


def _where(diff):
    start = diff.region.first * layout.SECTOR_BYTES
    end = start + diff.region.sectors * layout.SECTOR_BYTES - 1
    return "%d byte(s) differ, first at byte %d, last at byte %d (this area is bytes %d to %d of the file)" % (
        diff.count,
        diff.first,
        diff.last,
        start,
        end,
    )


def report_file_differences(name, diffs, report, env_first_explained=False):
    """Turn the differing regions of one file into stops and decisions."""
    for diff in diffs:
        kind, label = diff.region.kind, diff.region.label
        text = "%s: %s: %s" % (name, label, _where(diff))
        if name == "reserved.raw" and kind == layout.KIND_KEY:
            report.stop(text + ". The key area may hold device keys and this would be their only copy.")
        elif name == "reserved.raw" and kind == layout.KIND_TABLE:
            report.stop(
                text + ". The vendor program may rewrite the table by itself, but a changed table is a stop:"
                " writes by name go where the table says."
            )
        elif name == "reserved.raw" and kind == layout.KIND_PATTERN:
            report.decide(
                text + ". The vendor program rewrites a test pattern at start-up if its checksum is wrong."
                " Keep both sets and write this down.",
                DECISION_PATTERN,
            )
        elif env_first_explained and diff.region.first == 0 and diff.region.sectors == layout.ENV_SAVE_SECTORS:
            report.decide(
                text + ". The vendor program can save its environment by itself at start-up; (e2) writes it again.",
                DECISION_ENV,
            )
        else:
            report.stop(text + ". Nothing in the specification explains a difference here.")


def read_table(folder, report):
    """Parse the partition table of a folder's reserved.raw. Returns it, or None after a stop."""
    path = os.path.join(folder, "reserved.raw")
    with open(path, "rb") as handle:
        data = handle.read(layout.MPT_BYTES)
    try:
        table = layout.parse_mpt(data)
    except layout.MptError as error:
        report.stop("%s: the partition table cannot be read: %s" % (path, error))
        return None
    if table.checksum != table.computed:
        report.stop(
            "%s: partition table checksum is 0x%08x, the entries add up to 0x%08x"
            % (path, table.checksum, table.computed)
        )
        return None
    return table


def compare_tables(name_a, table_a, name_b, table_b, report):
    """Entry by entry: name, offset, size, flags, then count, version and checksum."""
    same = True
    for index in range(max(table_a.count, table_b.count)):
        entry_a = table_a.entries[index] if index < table_a.count else None
        entry_b = table_b.entries[index] if index < table_b.count else None
        if entry_a != entry_b:
            same = False
            report.stop(
                "partition table entry %d differs: %s has %s, %s has %s"
                % (index, name_a, _entry_text(entry_a), name_b, _entry_text(entry_b))
            )
    if (table_a.version, table_a.checksum) != (table_b.version, table_b.checksum):
        same = False
        report.stop(
            "partition table header differs: version %d checksum 0x%08x against version %d checksum 0x%08x"
            % (table_a.version, table_a.checksum, table_b.version, table_b.checksum)
        )
    return same


def _entry_text(entry):
    if entry is None:
        return "no entry"
    return "%s at byte %d, %d bytes, flags 0x%x" % (entry.name, entry.offset_bytes, entry.size_bytes, entry.mask_flags)


def print_table(table, report):
    report.say("partition table: version %d, %d entries, checksum 0x%08x" % (table.version, table.count, table.checksum))
    for index, entry in enumerate(table.entries):
        report.say(
            "  %2d %-10s first sector %8d, %8d sectors, flags 0x%x"
            % (
                index,
                entry.name,
                entry.offset_bytes // layout.SECTOR_BYTES,
                entry.size_bytes // layout.SECTOR_BYTES,
                entry.mask_flags,
            )
        )


def _same_folder(folder_a, folder_b):
    return layout.same_file(folder_a, folder_b)


def _shared_files(folder_a, folder_b, names, report):
    """A file that is one file under two names (a hard link) is one copy, not two."""
    for name in names:
        if layout.same_file(os.path.join(folder_a, name), os.path.join(folder_b, name)):
            report.stop("%s is one and the same file in both folders (a link), not two copies" % name)


def compare_capture_folders(folder_a, folder_b, spec, report):
    """Verify both captures and compare them. Findings go to the report."""
    if _same_folder(folder_a, folder_b):
        report.stop("both arguments name the same folder; two captures by two methods are needed")
        return
    specs = spec.expected_files()
    sizes = _sizes(specs)
    hashes = {}
    for folder in (folder_a, folder_b):
        problems, hashes[folder] = layout.verify_folder(folder, sizes)
        for problem in problems:
            report.stop(problem)
        if not problems:
            report.say("%s: %d files, sizes right, all match their %s" % (folder, len(sizes), layout.MANIFEST_NAME))
    if not report.stops:
        _shared_files(folder_a, folder_b, sizes, report)
    if report.stops:
        return

    for file_spec in specs:
        name = file_spec.name
        path_a, path_b = os.path.join(folder_a, name), os.path.join(folder_b, name)
        diffs = layout.compare_regions(path_a, path_b, layout.regions_for(file_spec))
        if not diffs:
            if hashes[folder_a][name] != hashes[folder_b][name]:  # cannot happen; never report "same" on it
                report.stop("%s: hashes differ but no differing byte was found" % name)
            else:
                report.say("%s: same (%d sectors)" % (name, file_spec.sectors))
        report_file_differences(name, diffs, report)

    tables = {folder: read_table(folder, report) for folder in (folder_a, folder_b)}
    if all(tables.values()):
        if compare_tables(folder_a, tables[folder_a], folder_b, tables[folder_b], report):
            print_table(tables[folder_a], report)
        for folder in (folder_a, folder_b):
            if tables[folder].version != 1:
                report.stop("%s: partition table version text is not 01.00.00, the one the stock table has" % folder)
            for problem in layout.mpt_against_stock(tables[folder], spec.end_sectors):
                report.stop("%s: partition table is not the stock one: %s" % (folder, problem))

    key = next(r for r in layout.reserved_regions() if r.kind == layout.KIND_KEY)
    blank = [
        layout.repeated_byte(
            os.path.join(folder, "reserved.raw"), key.first * layout.SECTOR_BYTES, key.sectors * layout.SECTOR_BYTES
        )
        for folder in (folder_a, folder_b)
    ]
    if any(value is not None for value in blank):
        report.decide(
            "the key area is one repeated byte value (%s). Read from the running system (method B) that means"
            " empty: the published kernel source has no guard on this area (guess: that the device runs that"
            " source). Read in burn mode (method A) a refused read can look the same. Write this down."
            % ", ".join("0x%02x in %s" % (v, f) for f, v in zip((folder_a, folder_b), blank) if v is not None),
            DECISION_BLANK_KEY,
        )

    for folder in (folder_a, folder_b):
        _boot_copies(folder, report)
        _stale_reads(folder, specs, hashes[folder], report)


def _boot_copies(folder, report):
    """Are the first 2 MiB of boot0 and boot1 the same? A fact to write down, never a stop.

    They differ on the one device read so far (2026-12-22). A cause that fits the vendor source
    (spsgsb/uboot at fd61b37): its bootloader writer goes user area, boot0, boot1 and stops at the
    first failed write (common/cmd_aml_mmc.c, amlmmc_write_bootloader), and a 2 MiB image written
    from sector 1 ends one sector past a 2 MiB boot0, where the write of its last chunk is refused
    (drivers/mmc/mmc_write.c, mmc_write_blocks). So boot1 would never be reached (guess).
    """
    length = layout.BOOT_IMAGE_SECTORS * layout.SECTOR_BYTES
    diff = layout.compare_span(os.path.join(folder, "boot0.raw"), 0, os.path.join(folder, "boot1.raw"), 0, length)
    if diff is None:
        report.say("%s: boot0 and boot1 are identical in their first 2 MiB" % folder)
    else:
        report.record(
            "%s: boot0 and boot1 DIFFER in their first 2 MiB (%d bytes, first at byte %d)."
            " Restore them one file each, never one image to both. %s" % (folder, diff.count, diff.first, CANNOT_TELL)
        )
    _boot1_looks_wrong(folder, report)


def _boot1_looks_wrong(folder, report):
    """The two signs of a blank or broken boot1 that can be seen without knowing what it should hold.

    The vendor writer puts the same info sector at the start of both boot partitions (spsgsb/uboot
    at fd61b37, common/cmd_aml_mmc.c, amlmmc_write_info_sector), and a first stage is encrypted, so
    none of its sectors is one repeated byte (true of both first stages on the one device read so
    far). Anything subtler than that is not seen here.
    """
    sector = layout.SECTOR_BYTES
    boot0, boot1 = os.path.join(folder, "boot0.raw"), os.path.join(folder, "boot1.raw")
    diff = layout.compare_span(boot0, 0, boot1, 0, sector)
    if diff is not None:
        report.decide(
            "%s: sector 0 of boot1 (the info sector) differs from boot0's (%d byte(s), first at byte %d)."
            " boot1 may be damaged, or was never written by the vendor writer. %s" % (folder, diff.count, diff.first, CANNOT_TELL),
            DECISION_BOOT1,
        )
    first = layout.FIRST_STAGE_FIRST_SECTOR
    after = first + layout.FIRST_STAGE_SECTORS
    with open(boot1, "rb") as handle:
        data = handle.read((1 + layout.BOOT_IMAGE_SECTORS) * sector)  # the image: sectors 1 to 4096, or to the end
    end = len(data) // sector
    blank = [i for i in range(first, end) if data[i * sector : (i + 1) * sector].count(data[i * sector]) == sector]
    stage_blank = [i for i in blank if i < after]
    if stage_blank:
        report.decide(
            "%s: %d of the %d sectors of boot1's first stage are one repeated byte (the first is sector %d)."
            " A first stage has none: boot1 is blank, cut short or damaged there. %s"
            % (folder, len(stage_blank), layout.FIRST_STAGE_SECTORS, stage_blank[0], CANNOT_TELL),
            DECISION_BOOT1,
        )
    # The bundle ends in padding, so sectors of one repeated byte at its end are normal. A bundle that
    # holds nothing else, or has such a sector before its last sector of data, is not.
    holds = [i for i in range(after, end) if i not in set(blank)]
    if not holds:
        report.decide(
            "%s: boot1's bundle (sectors %d to %d) is one repeated byte in every sector: it is blank. %s"
            % (folder, after, end - 1, CANNOT_TELL),
            DECISION_BOOT1,
        )
    else:
        holes = [i for i in blank if after <= i < holds[-1]]
        if holes:
            report.decide(
                "%s: %d sector(s) of boot1's bundle are one repeated byte before its last sector of data (sector %d);"
                " the first is sector %d. On the one device read so far a bundle has none: boot1 may be damaged"
                " there. A bundle that is cut short and then blank looks like padding and is NOT seen. %s"
                % (folder, len(holes), holds[-1], holes[0], CANNOT_TELL),
                DECISION_BOOT1,
            )


def _stale_reads(folder, specs, hashes, report):
    """Item 6: equal files that are not all zeros may be a stale read."""
    by_hash = {}
    for file_spec in specs:
        by_hash.setdefault(hashes[file_spec.name], []).append(file_spec)
    for group in by_hash.values():
        names = [s.name for s in group]
        if len(group) < 2 or set(names) == {"boot0.raw", "boot1.raw"}:
            continue
        first = group[0]
        if layout.is_all_zero(os.path.join(folder, first.name), 0, first.sectors * layout.SECTOR_BYTES):
            report.say("%s: %s are all zeros" % (folder, ", ".join(names)))
        else:
            report.decide(
                "%s: %s hold the same bytes and are not all zeros. That can be a stale read." % (folder, ", ".join(names)),
                DECISION_EQUAL_FILES,
            )


def _span_text(diff):
    return "%d byte(s) differ, first at byte %d of the 64 KiB, last at byte %d" % (diff.count, diff.first, diff.last)


BOOT_ENABLE_NAMES = {0: "none", 1: "boot0", 2: "boot1", 7: "the user area"}


def check_first_stage(folder, spec, dump, boot_bin, report, ext_csd=None):
    """The first stage the ROM starts, and what bootloader.dump is a copy of.

    Two sources say where the ROM looks, and they do not agree:

    - Mainline U-Boot's Amlogic boot-flow document (u-boot at 9caa9de, doc/board/amlogic/boot-flow.rst,
      "eMMC"): the ROM of GXL and newer chips looks at sector 1 of the user area, then in boot0,
      then in boot1.
    - superbird-fip-tools (ThingLabsOSS, at a1696cf, docs/boot-chain.md): the ROM loads the first
      stage "from boot0 or boot1 (per EXT_CSD BOOT_PARTITION_ENABLE)", and boot1 is the default on
      the Car Thing. That rests on a register reading of 0x11 on their units, not on a test that
      tells boot0 from boot1.

    The one device read so far has 0x00 in that register (nothing enabled) and starts. That weakens
    the second claim for that device. It does not settle it: which copy a ROM used has not been
    observed on any Car Thing (guess). So:

    - the first stage at sector 1 of the user area and the one in boot0 must both be the dump's
      and the boot file's: a difference is a STOP;
    - boot0 from its second sector on must be the dump over its whole length, and so must the
      user-area copy: a difference after the first stage is a DECISION;
    - boot1 is compared with boot0 and with the boot file. A boot1 that holds another bootloader
      is RECORDED, and nothing requires boot0 to equal boot1. It becomes a DECISION if byte 179
      says boot1 is enabled for boot, or if the byte was not given, because then the second source
      would have the ROM start that other first stage. The same goes for a boot1 whose first
      stage is the boot file's and whose bundle is not boot0's.
    """
    sector = layout.SECTOR_BYTES
    image_bytes = layout.BOOT_IMAGE_SECTORS * sector
    for label, path in (("bootloader.dump", dump), ("the boot file", boot_bin)):
        if not os.path.isfile(path):
            report.stop("%s: %s is not a file" % (label, path))
        elif os.path.getsize(path) != image_bytes:
            report.stop("%s is %d bytes, not %d" % (label, os.path.getsize(path), image_bytes))
    if report.stops:
        return
    stage_at = layout.FIRST_STAGE_FIRST_SECTOR * sector
    stage_bytes = layout.FIRST_STAGE_SECTORS * sector
    boot0, boot1 = os.path.join(folder, "boot0.raw"), os.path.join(folder, "boot1.raw")
    user = os.path.join(folder, "user-start.raw")

    for label, path in (("the user area (sector 1)", user), ("boot0", boot0)):
        from_dump = layout.compare_span(path, stage_at, dump, 0, stage_bytes)
        if from_dump is not None:
            report.stop("first stage in %s is not the start of bootloader.dump: %s" % (label, _span_text(from_dump)))
        from_bin = layout.compare_span(path, stage_at, boot_bin, stage_at, stage_bytes)
        if from_bin is not None:
            report.stop("first stage in %s is not the one in the boot file: %s" % (label, _span_text(from_bin)))
        if from_dump is None and from_bin is None:
            report.say("first stage in %s: same as bootloader.dump and the boot file" % label)

    diff = layout.compare_span(boot0, stage_at, boot1, stage_at, stage_bytes)
    if diff is None:
        report.say("first stage in boot1: the same as in boot0")
    else:
        report.record(
            "first stage in boot1: DIFFERENT from boot0's (%s). Not a stop by itself: mainline U-Boot documents"
            " that the ROM tries the user area, then boot0, then boot1 (guess: not observed on a Car Thing)."
            " boot1.raw is the only copy of that first stage. %s" % (_span_text(diff), CANNOT_TELL)
        )
    ours = layout.compare_span(boot1, stage_at, boot_bin, stage_at, stage_bytes)
    enable = None if ext_csd is None else (ext_csd >> 3) & 7
    if ours is not None and enable == 2:
        report.decide(
            "EXT_CSD byte 179 says boot1 is enabled for boot, and the first stage in boot1 is not the one in the"
            " boot file (%s). By superbird-fip-tools' reading the ROM starts the first stage in boot1; by mainline"
            " U-Boot's it starts the user area's. Which one holds is not known." % _span_text(ours),
            DECISION_BOOT_ENABLE,
        )
    elif ours is not None and enable is None:
        report.decide(
            "the first stage in boot1 is not the one in the boot file (%s), and EXT_CSD byte 179 was not given."
            " If it says boot1 is enabled for boot, superbird-fip-tools' reading has the ROM start that first"
            " stage. Read the byte and give it with --ext-csd-179." % _span_text(ours),
            DECISION_BOOT_ENABLE,
        )
    elif enable == 1 and layout.compare_span(boot0, stage_at, boot_bin, stage_at, stage_bytes) is not None:
        report.decide(
            "EXT_CSD byte 179 says boot0 is enabled for boot, and the first stage in boot0 is not the one in the"
            " boot file.",
            DECISION_BOOT_ENABLE,
        )
    rest_at = stage_at + stage_bytes
    rest_bytes = min(spec.boot_sectors * sector, sector + image_bytes) - rest_at
    diff = layout.compare_span(boot0, rest_at, boot1, rest_at, rest_bytes)
    if diff is None:
        report.say("bundle after the first stage in boot1: the same as in boot0")
    else:
        report.record(
            "bundle after the first stage in boot1: DIFFERENT from boot0's (%d byte(s) differ, first at byte %d"
            " of the partition, last at byte %d). %s" % (diff.count, rest_at + diff.first, rest_at + diff.last, CANNOT_TELL)
        )
        if ours is None and enable in (2, None):
            report.decide(
                "the first stage in boot1 is the boot file's, but the bundle after it is not boot0's, and EXT_CSD"
                " byte 179 %s. By superbird-fip-tools' reading the ROM starts from boot1, and that bundle is then"
                " the one its first stage can fall back to. It is damaged, or it is another build."
                % ("says boot1 is enabled for boot" if enable == 2 else "was not given (--ext-csd-179)"),
                DECISION_BOOT_ENABLE,
            )

    # Each copy against the whole dump. On a 2 MiB part a boot partition ends one sector before the dump does.
    boot_span = image_bytes if spec.boot_sectors > layout.BOOT_IMAGE_SECTORS else image_bytes - sector
    whole = {}
    for label, path, span in (("the user area", user, image_bytes), ("boot0", boot0, boot_span), ("boot1", boot1, boot_span)):
        diff = layout.compare_span(path, sector, dump, 0, span)
        whole[label] = diff is None
        if diff is None:
            report.say("bootloader.dump matches %s (%d bytes from its second sector)" % (label, span))
        else:
            report.say(
                "bootloader.dump does NOT match %s: %d byte(s) differ in the %d bytes from its second sector,"
                " first at byte %d, last at byte %d" % (label, diff.count, span, diff.first, diff.last)
            )
    if not any(whole.values()):
        report.stop("bootloader.dump matches neither the user area from sector 1 nor a boot partition")
        return
    if not whole["boot0"]:
        report.decide(
            "boot0 from its second sector is not bootloader.dump over its whole length (above). After the first"
            " stage that is the bundle a first stage falls back to. It is damaged, or it is another build.",
            DECISION_BOOT0,
        )
    if not whole["the user area"]:
        report.decide(
            "the user area from sector 1 is not bootloader.dump over its whole length (above). By the vendor"
            " source a 2 MiB part's bootloader.dump is a copy of the user area; on any part the user-area copy"
            " is the one the documented ROM order tries first.",
            DECISION_DUMP_ORIGIN,
        )
    if spec.boot_sectors > layout.BOOT_IMAGE_SECTORS and not whole["boot1"]:
        report.decide("by the vendor source a 4 MiB part's bootloader.dump is a copy of boot1; here it is not", DECISION_DUMP_ORIGIN)


def ext_csd_179(text):
    """The value of EXT_CSD byte 179 as a person read it: one byte in hex, with or without 0x."""
    digits = text.strip().lower()
    if digits.startswith("0x"):
        digits = digits[2:]
    if not 1 <= len(digits) <= 2 or any(c not in "0123456789abcdef" for c in digits):
        raise argparse.ArgumentTypeError("%r is not one byte in hex, such as 0x00 or 11" % text)
    return int(digits, 16)


def say_ext_csd_179(value, report):
    """Print what the byte says. No value of it is a stop; check_first_stage uses its boot-enable bits.

    Bits 5 to 3 (BOOT_PARTITION_ENABLE) tell the card which area to send in the eMMC standard's
    own boot mode, and 0 means none. Whether the Amlogic ROM goes by them is what the two sources
    in check_first_stage disagree on.
    """
    if value is None:
        report.say("EXT_CSD byte 179 was not given (--ext-csd-179): nothing is recorded for it")
        return
    enable, access = (value >> 3) & 7, value & 7
    report.say(
        "EXT_CSD byte 179 as given: 0x%02x. Boot-enable bits: %d (%s). Area selected when it was read: %d."
        " Sources disagree on whether the ROM goes by the boot-enable bits (superbird-fip-tools: yes, boot1 on"
        " the Car Thing; mainline U-Boot: no, user area, then boot0, then boot1). A device that reads 0 and"
        " starts weakens the first reading and does not settle it."
        % (value, enable, BOOT_ENABLE_NAMES.get(enable, "a reserved value"), access)
    )


READBACK_ENV_NAME = "env.raw"


def compare_readback(restore_folder, readback_folder, boot_sectors, report):
    """The read-back after (e1): the restore folder against what was read from the device."""
    import make_restore_folder  # here, because that module imports this one

    if _same_folder(restore_folder, readback_folder):
        report.stop("both arguments name the same folder")
        return
    problems = make_restore_folder.check_restore_folder(restore_folder, boot_sectors)[0]
    for problem in problems:
        report.stop("restore folder: " + problem)
    pairs = [
        (layout.user_start_spec(), "user-start.raw"),
        (layout.reserved_spec(), "reserved.raw"),
        (layout.env_spec(), READBACK_ENV_NAME),
    ] + [(s, s.name) for s in layout.boot_specs(boot_sectors)]
    sizes = {theirs: spec.sectors * layout.SECTOR_BYTES for spec, theirs in pairs}
    problems = layout.verify_folder(readback_folder, sizes)[0]
    for problem in problems:
        report.stop(problem)
    if report.stops:
        return
    for spec, their_name in pairs:
        if layout.same_file(os.path.join(restore_folder, spec.name), os.path.join(readback_folder, their_name)):
            report.stop("%s is one and the same file in both folders (a link), not a read-back" % their_name)
    if report.stops:
        return
    report.say("%s: %d files, sizes right, all match their %s" % (readback_folder, len(sizes), layout.MANIFEST_NAME))

    # The partition table first: if it changed, nothing else matters before (e2).
    ours = os.path.join(restore_folder, "reserved.raw")
    theirs = os.path.join(readback_folder, "reserved.raw")
    table_region = [r for r in layout.reserved_regions() if r.kind == layout.KIND_TABLE]
    if layout.compare_regions(ours, theirs, table_region):
        report.say("The partition table read back is NOT the one in the restore folder. Do not run (e2).")
    else:
        report.say("partition table: read back identical to the restore folder's")
    tables = {folder: read_table(folder, report) for folder in (restore_folder, readback_folder)}
    if all(tables.values()):
        if compare_tables(restore_folder, tables[restore_folder], readback_folder, tables[readback_folder], report):
            print_table(tables[restore_folder], report)

    for spec, their_name in pairs:
        diffs = layout.compare_regions(
            os.path.join(restore_folder, spec.name), os.path.join(readback_folder, their_name), layout.regions_for(spec)
        )
        if not diffs:
            report.say("%s: read back the same (%d sectors)" % (spec.name, spec.sectors))
        report_file_differences(spec.name, diffs, report, env_first_explained=(spec.name == "env.dump"))


def build_parser():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder_a", help="first capture folder (or, with --readback, the restore folder)")
    parser.add_argument("folder_b", help="second capture folder (or, with --readback, the read-back folder)")
    parser.add_argument("--readback", action="store_true", help="compare a restore folder with a read-back after (e1)")
    parser.add_argument("--boot-sectors", type=int, required=True, help="boot partition size: 4096 or 8192")
    parser.add_argument("--user-sectors", type=int, help="user-area sectors, from /sys/block/mmcblk0/size")
    parser.add_argument("--end-sectors", type=int, help="where stock data ends: 3256496 + bytes of the backup's data file / 512")
    parser.add_argument("--bootloader-dump", help="the backup's bootloader.dump")
    parser.add_argument("--boot-bin", help="the build's superbird-boot.bin")
    parser.add_argument(
        "--ext-csd-179",
        type=ext_csd_179,
        metavar="HEX",
        help="EXT_CSD byte 179 as read from the device, for example 0x00. No value is a stop; without it a boot1 that differs needs a decision",
    )
    parser.add_argument("--no-first-stage", action="store_true", help="leave the first-stage check out (never exits 0)")
    return parser


def main(argv=None, out=None):
    out = out or sys.stdout
    parser = build_parser()
    args = parser.parse_args(argv)
    report = Report(out)

    if args.readback:
        if args.boot_sectors not in layout.BOOT_SECTOR_CHOICES:
            parser.error("--boot-sectors must be 4096 or 8192")
        compare_readback(args.folder_a, args.folder_b, args.boot_sectors, report)
        if report.stops:
            report.say("STOP: do not run (e2). %d hard stop(s) above." % len(report.stops))
        elif report.decisions:
            report.say("NOT A PASS: %d explained difference(s) above. Write them down; a person decides." % len(report.decisions))
        else:
            report.say("OK: THE READ-BACK MATCHES THE RESTORE FOLDER")
        return report.status()

    if args.user_sectors is None or args.end_sectors is None:
        parser.error("--user-sectors and --end-sectors are required")
    first_stage = (args.bootloader_dump, args.boot_bin)
    if args.no_first_stage:
        if any(first_stage):
            parser.error("--no-first-stage cannot be combined with --bootloader-dump or --boot-bin")
    elif not all(first_stage):
        parser.error("give --bootloader-dump and --boot-bin, or --no-first-stage")
    try:
        spec = layout.CaptureSpec(args.boot_sectors, args.user_sectors, args.end_sectors)
    except layout.LayoutError as error:
        report.stop(str(error))
        report.say("STOP: do not flash.")
        return report.status()

    say_ext_csd_179(args.ext_csd_179, report)
    compare_capture_folders(args.folder_a, args.folder_b, spec, report)
    agree = not report.stops
    if agree and not args.no_first_stage:
        check_first_stage(args.folder_a, spec, args.bootloader_dump, args.boot_bin, report, args.ext_csd_179)
    if agree and args.no_first_stage:
        report.decide("the first-stage check was left out, so what the ROM starts is not established", DECISION_NOT_CHECKED)

    if report.stops:
        report.say("STOP: do not flash. %d hard stop(s) above." % len(report.stops))
    elif report.decisions:
        report.say("NOT A PASS: %d finding(s) above need a person's decision." % len(report.decisions))
    else:
        report.say("OK: BOTH CAPTURES AGREE AND THE FIRST STAGE IS CHECKED")
    return report.status()


if __name__ == "__main__":
    sys.exit(main())

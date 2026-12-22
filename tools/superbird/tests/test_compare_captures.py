"""compare_captures.py: every class of difference, every refusal, and the exit status of each."""

import os
import random
import shutil
import unittest

import fixtures
from fixtures import B, ToolTestCase, run, world

import compare_captures
import superbird_layout as layout

KEY_FIRST, KEY_LAST = 32, 32 + 512 - 1  # sectors of the key area inside reserved
PATTERNS = (6144, 12288, 14336)  # first sectors of the three test patterns
PATTERN_SECTORS = 256


class CompareCase(ToolTestCase):
    def first_stage_args(self, source=None):
        source = source or world()
        dump = self.write("bootloader.dump", source.dump)
        boot_bin = self.write("superbird-boot.bin", source.boot_bin)
        return ["--bootloader-dump", dump, "--boot-bin", boot_bin, "--ext-csd-179", "0x00"]

    def compare(self, a, b, source=None, extra=None):
        source = source or world()
        extra = self.first_stage_args(source) if extra is None else extra
        return run(compare_captures, [a, b] + source.size_args() + extra)

    def assertMatch(self, result, *needles):
        status, out = result
        self.assertEqual(status, 0, out)
        self.assertIn("OK: BOTH CAPTURES AGREE AND THE FIRST STAGE IS CHECKED", out)
        self.assertNotIn("STOP", out)
        self.assertNotIn("DECISION", out)
        for needle in needles:
            self.assertIn(needle, out)


class AgreementTest(CompareCase):
    def test_two_captures_that_agree(self):
        a, b = self.pair()
        self.assertMatch(
            self.compare(a, b),
            "reserved.raw: same (131072 sectors)",
            "gap-before-data.raw: same (16384 sectors)",
            "boot1.raw: same (4096 sectors)",
            "partition table: version 1, 18 entries",
            " 3 env        first sector   237568,    16384 sectors",
            "boot0 and boot1 are identical in their first 2 MiB",
            "first stage in the user area (sector 1): same as bootloader.dump and the boot file",
            "first stage in boot0: same as bootloader.dump and the boot file",
            "first stage in boot1: the same as in boot0",
            "bundle after the first stage in boot1: the same as in boot0",
            "EXT_CSD byte 179 as given: 0x00",
            "bootloader.dump matches the user area (%d bytes from its second sector)" % B(4096),
            "bootloader.dump matches boot0 (%d bytes from its second sector)" % B(4095),
            "bootloader.dump matches boot1 (%d bytes from its second sector)" % B(4095),
        )

    def test_four_mib_boot_partitions_and_a_tail(self):
        source = world(boot=8192, tail=24, end=fixtures.SMALL_END)
        a, b = self.pair(source)
        self.assertMatch(
            self.compare(a, b, source), "gap-tail.raw: same (24 sectors)", "boot0.raw: same (8192 sectors)",
            "bootloader.dump matches boot1",
        )  # fmt: skip

    def test_sha256sum_binary_mode_lines_are_read(self):
        a = self.capture("raw-method-a", binary=True)
        b = self.capture("raw-method-b")
        self.assertMatch(self.compare(a, b))

    def test_gaps_that_are_all_zeros_may_be_identical(self):
        a, b = self.pair()
        for folder in (a, b):
            for name in ("gap-before-fip_a.raw", "gap-before-fip_b.raw"):
                fixtures.rewrite(os.path.join(folder, name), b"\0" * B(16384))
            fixtures.rehash(folder)
        self.assertMatch(self.compare(a, b), "gap-before-fip_a.raw, gap-before-fip_b.raw are all zeros")


class ReservedDifferenceTest(CompareCase):
    def differ(self, offset, length=1):
        a, b = self.pair()
        self.change(a, "reserved.raw", offset, length)
        return self.compare(a, b)

    def test_key_area_first_and_last_byte(self):
        for offset in (B(KEY_FIRST), B(KEY_LAST + 1) - 1):
            with self.subTest(offset=offset):
                self.assertStop(
                    self.differ(offset),
                    "reserved.raw: key area: 1 byte(s) differ, first at byte %d, last at byte %d" % (offset, offset),
                    "this area is bytes %d to %d" % (B(32), B(544) - 1),
                    "The key area may hold device keys and this would be their only copy.",
                    "do not flash",
                )

    def test_key_area_count_and_span(self):
        result = self.differ(B(KEY_FIRST) + 10, 300)
        self.assertStop(result, "key area: 300 byte(s) differ, first at byte %d, last at byte %d" % (B(32) + 10, B(32) + 309))

    def test_last_byte_before_the_key_area_is_the_partition_table(self):
        result = self.differ(B(KEY_FIRST) - 1)
        self.assertStop(result, "reserved.raw: partition table: 1 byte(s) differ", "a changed table is a stop")
        self.assertNotIn("key area", result[1])

    def test_first_byte_after_the_key_area_is_unexplained(self):
        result = self.differ(B(KEY_LAST + 1))
        self.assertStop(result, "area with no name in the vendor source", "Nothing in the specification explains")
        self.assertNotIn("key area:", result[1])

    def test_each_test_pattern_is_explained_but_not_a_pass(self):
        for first in PATTERNS:
            for offset in (B(first), B(first + PATTERN_SECTORS) - 1):
                with self.subTest(offset=offset):
                    result = self.differ(offset)
                    self.assertDecision(result, "test pattern at", "first at byte %d" % offset, "rewrites a test pattern")
                    self.assertNotIn("STOP", result[1])

    def test_bytes_next_to_a_test_pattern_are_unexplained(self):
        for first in PATTERNS:
            for offset in (B(first) - 1, B(first + PATTERN_SECTORS)):
                with self.subTest(offset=offset):
                    self.assertStop(self.differ(offset), "Nothing in the specification explains")

    def test_device_tree_copy_and_ddr_parameters_are_named(self):
        self.assertStop(self.differ(B(8192)), "reserved.raw: device tree copy at 4 MiB: 1 byte(s) differ")
        self.assertStop(self.differ(B(16384 + 4) - 1), "reserved.raw: DDR parameters at 8 MiB")

    def test_last_byte_of_reserved(self):
        self.assertStop(self.differ(B(131072) - 1), "last at byte %d" % (B(131072) - 1))

    def test_a_test_pattern_does_not_hide_the_key_area(self):
        a, b = self.pair()
        self.change(a, "reserved.raw", B(PATTERNS[0]))
        self.change(a, "reserved.raw", B(KEY_FIRST) + 3)
        result = self.compare(a, b)
        self.assertStop(result, "key area", "DECISION NEEDED: reserved.raw: test pattern at 3 MiB")

    def test_key_area_of_one_repeated_byte_in_both_needs_a_decision(self):
        for value in (0x00, 0xFF, 0x5A):
            with self.subTest(value=value):
                a, b = self.pair()
                for folder in (a, b):
                    fixtures.put(os.path.join(folder, "reserved.raw"), B(KEY_FIRST), bytes([value]) * B(512))
                    fixtures.rehash(folder)
                result = self.compare(a, b)
                self.assertDecision(result, "the key area is one repeated byte value (0x%02x in" % value, "raw-method-a", "0x%02x in %s" % (value, b))
                self.assertNotIn("STOP", result[1])

    def test_key_area_blank_in_one_capture_only_is_said_for_that_one(self):
        a, b = self.pair()
        fixtures.put(os.path.join(a, "reserved.raw"), B(KEY_FIRST), b"\0" * B(512))
        fixtures.rehash(a)
        result = self.compare(a, b)
        self.assertStop(result, "reserved.raw: key area:", "the key area is one repeated byte value (0x00 in %s)" % a)

    def test_key_area_zero_but_for_its_last_byte_is_not_reported_as_zeros(self):
        a, b = self.pair()
        for folder in (a, b):
            fixtures.put(os.path.join(folder, "reserved.raw"), B(KEY_FIRST), b"\0" * (B(512) - 1) + b"\1")
            fixtures.rehash(folder)
        self.assertMatch(self.compare(a, b))


class OtherFileDifferenceTest(CompareCase):
    def test_every_other_file_is_a_hard_stop(self):
        cases = (
            ("user-start.raw", 0, "user-start.raw: sector 0: 1 byte(s) differ"),
            ("user-start.raw", B(1), "user-start.raw: bootloader copy (sectors 1 to 4096)"),
            ("user-start.raw", B(73728) - 1, "user-start.raw: stretch outside every partition"),
            ("gap-before-env.raw", B(32768) - 1, "gap-before-env.raw: whole file: 1 byte(s) differ"),
            ("gap-before-data.raw", 0, "gap-before-data.raw: whole file"),
            ("boot0.raw", 0, "boot0.raw: spacer sector 0"),
            ("boot0.raw", B(1), "boot0.raw: first stage (64 KiB)"),
            ("boot1.raw", B(4096) - 1, "boot1.raw: signed bundle and the rest"),
        )
        for name, offset, needle in cases:
            with self.subTest(name=name, offset=offset):
                a, b = self.pair()
                self.change(b, name, offset)
                self.assertStop(self.compare(a, b), needle, "Nothing in the specification explains", "do not flash")

    def test_tail_difference(self):
        source = world(tail=24)
        a, b = self.pair(source)
        self.change(a, "gap-tail.raw", B(24) - 1)
        self.assertStop(self.compare(a, b, source), "gap-tail.raw: whole file")

    def test_equal_gap_files_that_are_not_zeros_need_a_decision(self):
        a, b = self.pair()
        for folder in (a, b):
            shutil.copyfile(os.path.join(folder, "gap-before-misc.raw"), os.path.join(folder, "copy"))
            os.remove(os.path.join(folder, "gap-before-settings.raw"))
            os.rename(os.path.join(folder, "copy"), os.path.join(folder, "gap-before-settings.raw"))
            fixtures.rehash(folder)
        result = self.compare(a, b)
        self.assertDecision(result, "gap-before-misc.raw, gap-before-settings.raw hold the same bytes", "stale read")

    def test_boot0_and_boot1_that_differ_are_recorded_and_change_no_exit_status(self):
        a, b = self.pair()
        self.change([a, b], "boot1.raw", B(4096) - 1)
        result = self.compare(a, b)
        self.assertMatch(
            result,
            "RECORDED: %s: boot0 and boot1 DIFFER in their first 2 MiB (1 bytes, first at byte %d)" % (a, B(4096) - 1),
            "RECORDED: %s: boot0 and boot1 DIFFER" % b,
            "Restore them one file each, never one image to both. This tool cannot tell a damaged boot1 from a different but valid one.",
            "first stage in boot1: the same as in boot0",
            "RECORDED: bundle after the first stage in boot1: DIFFERENT from boot0's (1 byte(s) differ, first at byte %d of the partition, last at byte %d)" % (B(4096) - 1, B(4096) - 1),
        )

    def test_boot_copies_are_compared_over_2_mib_only(self):
        source = world(boot=8192)
        a, b = self.pair(source)
        self.change([a, b], "boot1.raw", B(4097))
        result = self.compare(a, b, source)
        self.assertMatch(result, "boot0 and boot1 are identical in their first 2 MiB", "bundle after the first stage in boot1: the same")
        self.assertNotIn("RECORDED", result[1])
        self.change([a, b], "boot0.raw", B(4096) - 1)  # boot1 still holds the dump, as on a 4 MiB part it should
        self.assertDecision(self.compare(a, b, source), "RECORDED: %s: boot0 and boot1 DIFFER" % a,
                            "DECISION NEEDED: boot0 from its second sector is not bootloader.dump over its whole length")

    def test_the_bundle_is_compared_up_to_the_last_sector_of_the_image(self):
        # on a 4 MiB part the 2 MiB image sits in sectors 1 to 4096: one sector past "the first 2 MiB"
        source = world(boot=8192)
        a, b = self.pair(source)
        self.change([a, b], "boot1.raw", B(4097) - 1)
        result = self.compare(a, b, source)
        self.assertDecision(result, "boot0 and boot1 are identical in their first 2 MiB", "RECORDED: bundle after the first stage in boot1: DIFFERENT",
                            "bootloader.dump matches boot0", "4 MiB part's bootloader.dump is a copy of boot1; here it is not")


class DeviceShapedTest(CompareCase):
    """A unit shaped like the one device read so far: see fixtures.World, shape "read"."""

    def test_it_is_not_stopped_and_only_the_empty_key_area_needs_a_decision(self):
        source = fixtures.read_world()
        self.assertIsNone(source.spec.tail_spec())
        self.assertNotIn("gap-tail.raw", source.files)
        a, b = self.pair(source)
        result = self.compare(a, b, source, self.first_stage_args(source) + ["--ext-csd-179", "0x00"])
        self.assertDecision(
            result,
            "EXT_CSD byte 179 as given: 0x00. Boot-enable bits: 0 (none)",
            "DECISION NEEDED: the key area is one repeated byte value (0x00 in %s, 0x00 in %s)" % (a, b),
            "RECORDED: %s: boot0 and boot1 DIFFER in their first 2 MiB" % a,
            "first stage in the user area (sector 1): same as bootloader.dump and the boot file",
            "first stage in boot0: same as bootloader.dump and the boot file",
            "RECORDED: first stage in boot1: DIFFERENT from boot0's",
            "RECORDED: bundle after the first stage in boot1: DIFFERENT from boot0's",
            "bootloader.dump matches the user area",
            "bootloader.dump matches boot0",
            "gap-before-data.raw are all zeros",
            "NOT A PASS: 1 finding(s) above need a person's decision.",
        )
        self.assertNotIn("STOP", result[1])
        self.assertNotIn("bootloader.dump matches boot1", result[1])
        self.assertEqual(result[1].count("DECISION NEEDED"), 1)

    def test_with_a_key_area_that_holds_something_it_is_a_match(self):
        # so the only thing between this shape and exit status 0 is the empty key area
        source = fixtures.read_world()
        a, b = self.pair(source)
        for folder in (a, b):
            fixtures.put(os.path.join(folder, "reserved.raw"), B(KEY_FIRST) + 5, b"k")
            fixtures.rehash(folder)
        self.assertMatch(self.compare(a, b, source), "RECORDED: first stage in boot1: DIFFERENT")

    def test_another_first_stage_in_the_user_area_or_boot0_still_stops(self):
        source = fixtures.read_world()
        for name, label in (("user-start.raw", "the user area (sector 1)"), ("boot0.raw", "boot0")):
            a, b = self.pair(source)
            self.change([a, b], name, B(1) + 9)
            self.assertStop(self.compare(a, b, source), "first stage in %s is not the one in the boot file" % label)


class FolderRefusalTest(CompareCase):
    def test_file_changed_after_the_manifest_was_written(self):
        for which in (0, 1):
            with self.subTest(folder=which):
                pair = self.pair()
                for folder in pair:  # the same change in both: only the manifest can tell
                    fixtures.poke(os.path.join(folder, "gap-before-logo.raw"), 5)
                fixtures.rehash(pair[1 - which])
                self.assertStop(self.compare(*pair), "gap-before-logo.raw does not match its hash in SHA256SUMS")

    def test_missing_file(self):
        a, b = self.pair()
        os.remove(os.path.join(b, "boot0.raw"))
        self.assertStop(self.compare(a, b), "boot0.raw is missing")

    def test_extra_file(self):
        a, b = self.pair()
        self.write(os.path.join("raw-method-a", "notes.txt"), b"x")
        self.assertStop(self.compare(a, b), "unexpected entry notes.txt")

    def test_extra_raw_file_listed_in_the_manifest(self):
        a, b = self.pair()
        self.write(os.path.join("raw-method-b", "gap-tail.raw"), b"x" * B(1))
        fixtures.rehash(b)
        self.assertStop(self.compare(a, b), "unexpected entry gap-tail.raw", "lists gap-tail.raw, which is not expected")

    def test_no_manifest(self):
        a, b = self.pair()
        os.remove(os.path.join(a, "SHA256SUMS"))
        self.assertStop(self.compare(a, b), "no SHA256SUMS, so the folder cannot be verified")

    def test_manifest_without_a_line_for_a_file(self):
        a, b = self.pair()
        path = os.path.join(b, "SHA256SUMS")
        lines = [line for line in fixtures.read(path).decode().splitlines() if "boot1.raw" not in line]
        fixtures.rewrite(path, ("\n".join(lines) + "\n").encode())
        self.assertStop(self.compare(a, b), "SHA256SUMS has no line for boot1.raw")

    def test_manifest_that_is_not_one(self):
        a, b = self.pair()
        fixtures.rewrite(os.path.join(b, "SHA256SUMS"), b"hello\n")
        self.assertStop(self.compare(a, b), "is not a sha256sum line")

    def test_wrong_size(self):
        a, b = self.pair()
        path = os.path.join(a, "user-start.raw")
        fixtures.rewrite(path, fixtures.read(path)[:-1])
        fixtures.rehash(a)
        self.assertStop(self.compare(a, b), "user-start.raw is %d bytes, expected %d" % (B(73728) - 1, B(73728)))

    def test_boot_size_given_does_not_match_the_files(self):
        a, b = self.pair()
        result = run(compare_captures, [a, b, "--boot-sectors", 8192, "--user-sectors", fixtures.STOCK_END,
                                        "--end-sectors", fixtures.STOCK_END] + self.first_stage_args())  # fmt: skip
        self.assertStop(result, "boot0.raw is %d bytes, expected %d" % (B(4096), B(8192)))

    def test_tail_expected_but_not_captured(self):
        a, b = self.pair()
        result = run(compare_captures, [a, b, "--boot-sectors", 4096, "--user-sectors", fixtures.STOCK_END + 8,
                                        "--end-sectors", fixtures.STOCK_END] + self.first_stage_args())  # fmt: skip
        self.assertStop(result, "gap-tail.raw is missing")

    def test_tail_captured_but_not_expected(self):
        source = world(tail=24)
        a, b = self.pair(source)
        result = run(compare_captures, [a, b, "--boot-sectors", 4096, "--user-sectors", fixtures.STOCK_END,
                                        "--end-sectors", fixtures.STOCK_END] + self.first_stage_args(source))  # fmt: skip
        self.assertStop(result, "unexpected entry gap-tail.raw")

    def test_numbers_that_cannot_be_right(self):
        a, b = self.pair()
        for boot, user, end, needle in (
            (4096, fixtures.STOCK_END - 1, fixtures.STOCK_END, "ends before data does"),
            (4096, fixtures.STOCK_END, fixtures.STOCK_END - 8, "the end of data must be"),
            (2048, fixtures.STOCK_END, fixtures.STOCK_END, "must be 4096 or 8192"),
        ):
            result = run(compare_captures, [a, b, "--boot-sectors", boot, "--user-sectors", user,
                                            "--end-sectors", end] + self.first_stage_args())  # fmt: skip
            self.assertStop(result, needle)

    def test_the_same_folder_twice(self):
        a, _ = self.pair()
        self.assertStop(self.compare(a, a), "same folder")
        self.assertStop(self.compare(a, os.path.join(a, "..", "raw-method-a")), "same folder")

    @unittest.skipUnless(os.name == "nt", "these spellings exist on Windows only")
    def test_the_same_folder_under_another_spelling(self):
        a, _ = self.pair()
        self.assertStop(self.compare(a, "\\\\?\\" + os.path.abspath(a)), "same folder")

    def test_a_second_folder_made_of_links_to_the_first(self):
        a, _ = self.pair()
        linked = self.path("linked")
        os.mkdir(linked)
        try:
            for name in os.listdir(a):
                os.link(os.path.join(a, name), os.path.join(linked, name))
        except OSError:
            self.skipTest("this file system has no hard links")
        self.assertStop(self.compare(a, linked), "user-start.raw is one and the same file in both folders", "boot1.raw is one and the same file")
        # one linked file is enough
        _, b = self.pair()
        os.remove(os.path.join(b, "gap-before-misc.raw"))
        os.link(os.path.join(a, "gap-before-misc.raw"), os.path.join(b, "gap-before-misc.raw"))
        result = self.compare(a, b)
        self.assertStop(result, "gap-before-misc.raw is one and the same file")
        self.assertNotIn("boot1.raw is one and the same", result[1])

    def test_a_folder_that_does_not_exist(self):
        a, _ = self.pair()
        self.assertStop(self.compare(a, self.path("nowhere")), "is not a folder")

    def test_command_line_mistakes_exit_2(self):
        a, b = self.pair()
        sizes = world().size_args()
        for argv in (
            [a, b] + sizes,  # neither the first-stage files nor --no-first-stage
            [a, b] + sizes + self.first_stage_args()[:2],  # the dump without the boot file
            [a, b] + sizes + self.first_stage_args()[2:],
            [a, b] + sizes + self.first_stage_args()[:2] + ["--no-first-stage"],
            [a, b] + sizes + self.first_stage_args() + ["--no-first-stage"],
            [a, b] + sizes[:2] + self.first_stage_args(),
            [a, b, "--boot-sectors", "4096"] + sizes[2:4] + self.first_stage_args(),
            [a] + sizes + self.first_stage_args(),
            [a, b] + sizes + self.first_stage_args() + ["--boot-selection", "boot1"],
            [a, b] + sizes + self.first_stage_args()[:4] + ["--ext-csd-179"],
        ):
            status, out = run(compare_captures, argv)
            self.assertEqual(status, 2, out)
            self.assertNotIn("OK:", out)


class PartitionTableTest(CompareCase):
    def with_table(self, table, folders=2):
        a, b = self.pair()
        for folder in (a, b)[:folders]:
            fixtures.put(os.path.join(folder, "reserved.raw"), 0, table)
            fixtures.rehash(folder)
        return self.compare(a, b)

    def entries(self):
        return layout.stock_mpt_entries(fixtures.STOCK_END)

    def test_the_table_a_device_stores_passes(self):
        """The 18 rows of upstream's raw `amlmmc part 1` output, not the code's own table."""
        from test_layout import upstream_entries

        table = layout.build_mpt(upstream_entries(4476752, layout.SECTOR_BYTES))
        status, out = self.with_table(table)
        self.assertEqual(status, 0, out)
        self.assertIn(" 0 bootloader first sector        0,     8192 sectors", out)

    def test_the_tool_value_for_bootloader_is_not_what_a_device_stores(self):
        from test_layout import upstream_entries

        entries = upstream_entries(4476752, layout.SECTOR_BYTES)
        entries[0] = entries[0]._replace(size_bytes=B(4096))
        self.assertStop(self.with_table(layout.build_mpt(entries)), "not the stock one: entry bootloader is")

    def test_not_a_table(self):
        good = layout.build_mpt(self.entries())
        self.assertStop(self.with_table(b"XPT\0" + good[4:]), "the partition table cannot be read: does not start with MPT")
        self.assertStop(self.with_table(good[:4] + b"09.00.00" + good[12:]), "unknown version text")

    def test_wrong_checksum(self):
        good = bytearray(layout.build_mpt(self.entries()))
        good[21] ^= 0x10
        self.assertStop(self.with_table(bytes(good)), "partition table checksum is 0x")

    def test_table_that_is_not_the_stock_one_in_both_captures(self):
        entries = self.entries()
        entries[3] = entries[3]._replace(offset_bytes=entries[3].offset_bytes + layout.SECTOR_BYTES)
        result = self.with_table(layout.build_mpt(entries))
        self.assertStop(result, "partition table is not the stock one: entry env starts at byte")
        self.assertIn("reserved.raw: same", result[1])

    def test_data_size_must_fit_the_end_given(self):
        result = self.with_table(layout.build_mpt(layout.stock_mpt_entries(fixtures.SMALL_END)))
        self.assertStop(result, "not the stock one: entry data is")

    def test_entry_that_differs_between_the_captures(self):
        entries = self.entries()
        entries[5] = entries[5]._replace(mask_flags=1)
        result = self.with_table(layout.build_mpt(entries), folders=1)
        self.assertStop(
            result,
            "reserved.raw: partition table:",
            "partition table entry 5 differs",
            "fip_b at byte %d, %d bytes, flags 0x1" % (B(294912), B(8192)),
            "flags 0x0",
        )
        self.assertNotIn("entry 4 differs", result[1])

    def test_entry_count_that_differs(self):
        result = self.with_table(layout.build_mpt(self.entries()[:-1]), folders=1)
        self.assertStop(result, "partition table entry 17 differs", "has no entry", "stock entry data is missing")

    def test_header_that_differs(self):
        result = self.with_table(layout.build_mpt(self.entries(), b"01.02.00"), folders=1)
        self.assertStop(result, "partition table header differs: version 2")

    def test_version_text_other_than_the_stock_one_in_both_captures(self):
        result = self.with_table(layout.build_mpt(self.entries(), b"01.02.00"))
        self.assertStop(result, "partition table version text is not 01.00.00")
        self.assertIn("reserved.raw: same", result[1])

    def test_bytes_of_the_table_area_after_the_entries(self):
        a, b = self.pair()
        self.change(b, "reserved.raw", layout.MPT_BYTES)
        result = self.compare(a, b)
        self.assertStop(result, "reserved.raw: partition table: 1 byte(s) differ, first at byte 1304")
        self.assertNotIn("entry", result[1].split("partition table: version")[0])


class FirstStageTest(CompareCase):
    STAGE_FIRST = 1
    STAGE_LAST = 128

    def run_with(self, source=None, dump=None, boot_bin=None, change=None, both=True, extra=("--ext-csd-179", "0x00")):
        source = source or world()
        a, b = self.pair(source)
        for name, offset in change or ():
            self.change([a, b] if both else a, name, offset)
        dump_path = self.write("bootloader.dump", source.dump if dump is None else dump)
        bin_path = self.write("superbird-boot.bin", source.boot_bin if boot_bin is None else boot_bin)
        return self.compare(a, b, source, ["--bootloader-dump", dump_path, "--boot-bin", bin_path] + list(extra))

    def flipped(self, data, offset):
        data = bytearray(data)
        data[offset] ^= 0xFF
        return bytes(data)

    def test_dump_first_stage_differs_at_either_end(self):
        for offset in (0, B(128) - 1):
            result = self.run_with(dump=self.flipped(world().dump, offset))
            self.assertStop(
                result,
                "STOP: first stage in the user area (sector 1) is not the start of bootloader.dump",
                "STOP: first stage in boot0 is not the start of bootloader.dump",
                "first at byte %d of the 64 KiB" % offset,
            )
            self.assertNotIn("is not the one in the boot file", result[1])
            self.assertEqual(result[1].count("STOP: first stage"), 2)

    def test_boot_file_first_stage_differs_at_either_end(self):
        for offset in (B(1), B(129) - 1):
            result = self.run_with(boot_bin=self.flipped(world().boot_bin, offset))
            self.assertStop(
                result,
                "STOP: first stage in the user area (sector 1) is not the one in the boot file",
                "STOP: first stage in boot0 is not the one in the boot file",
                "first at byte %d of the 64 KiB" % (offset - B(1)),
            )
            self.assertNotIn("is not the start of bootloader.dump", result[1])
            self.assertEqual(result[1].count("STOP: first stage"), 2)
            self.assertIn("raw-method-a: boot0 and boot1 are identical", result[1])

    def test_boot_file_may_differ_outside_the_first_stage(self):
        for offset in (0, B(1) - 1, B(129), B(4096) - 1):
            result = self.run_with(boot_bin=self.flipped(world().boot_bin, offset))
            self.assertMatch(result)

    def test_dump_and_boot_file_must_be_2_mib(self):
        self.assertStop(self.run_with(dump=world().dump[:-1]), "bootloader.dump is %d bytes, not %d" % (B(4096) - 1, B(4096)))
        self.assertStop(self.run_with(boot_bin=world().boot_bin + b"\0"), "the boot file is %d bytes" % (B(4096) + 1))

    def test_missing_dump(self):
        a, b = self.pair()
        extra = ["--bootloader-dump", self.path("none"), "--boot-bin", self.write("bin", world().boot_bin)]
        self.assertStop(self.compare(a, b, extra=extra), "is not a file")

    def test_user_area_first_stage_differs_at_either_end(self):
        for sector_offset in (B(1), B(129) - 1):
            result = self.run_with(change=[("user-start.raw", sector_offset)])
            self.assertStop(
                result,
                "first stage in the user area (sector 1) is not the start of bootloader.dump",
                "first stage in the user area (sector 1) is not the one in the boot file",
                "first at byte %d of the 64 KiB" % (sector_offset - B(1)),
                "first stage in boot0: same as bootloader.dump and the boot file",
            )
            self.assertNotIn("first stage in boot0 is not", result[1])

    def test_user_area_may_differ_just_outside_the_first_stage(self):
        for offset in (B(1) - 1, B(129)):
            result = self.run_with(change=[("user-start.raw", offset)])
            self.assertNotIn("first stage in the user area (sector 1) is not", result[1])
            self.assertIn("first stage in the user area (sector 1): same", result[1])

    def test_boot0_first_stage_differs_at_either_end(self):
        for offset in (B(1), B(129) - 1):
            result = self.run_with(change=[("boot0.raw", offset)])
            self.assertStop(
                result,
                "first stage in boot0 is not the start of bootloader.dump",
                "first stage in boot0 is not the one in the boot file",
                "first at byte %d of the 64 KiB" % (offset - B(1)),
                "first stage in the user area (sector 1): same as bootloader.dump and the boot file",
            )
            self.assertNotIn("first stage in the user area (sector 1) is not", result[1])

    def test_boot1_first_stage_differs_and_nothing_stops(self):
        for offset in (B(1), B(1) + 7, B(129) - 1):
            result = self.run_with(change=[("boot1.raw", offset)])
            self.assertMatch(
                result,
                "RECORDED: first stage in boot1: DIFFERENT from boot0's (1 byte(s) differ, first at byte %d of the 64 KiB" % (offset - B(1)),
                "Not a stop by itself: mainline U-Boot documents that the ROM tries the user area, then boot0, then boot1 (guess",
                "This tool cannot tell a damaged boot1 from a different but valid one.",
                "bundle after the first stage in boot1: the same as in boot0",
                "first stage in boot0: same as bootloader.dump and the boot file",
            )

    def test_boot1_bundle_differs_at_either_end_and_nothing_stops(self):
        for offset in (B(129), B(4096) - 1):
            result = self.run_with(change=[("boot1.raw", offset)])
            self.assertMatch(
                result,
                "first stage in boot1: the same as in boot0",
                "RECORDED: bundle after the first stage in boot1: DIFFERENT from boot0's (1 byte(s) differ, first at byte %d of the partition" % offset,
            )

    def test_boot1_that_is_another_bootloader_altogether(self):
        source = world()
        a, b = self.pair(source)
        for folder in (a, b):
            fixtures.put(os.path.join(folder, "boot1.raw"), B(1), random.Random("another").randbytes(B(3000)))
            fixtures.rehash(folder)
        result = self.compare(a, b, source)
        self.assertMatch(result, "RECORDED: first stage in boot1: DIFFERENT", "RECORDED: bundle after the first stage in boot1: DIFFERENT",
                         "bootloader.dump matches the user area", "bootloader.dump matches boot0")
        self.assertNotIn("bootloader.dump matches boot1", result[1])
        self.assertEqual(result[1].count("RECORDED"), 4)
        self.assertEqual(result[1].count("cannot tell a damaged boot1"), 4)

    def test_the_info_sector_of_boot1_is_not_part_of_the_first_stage_or_the_bundle(self):
        result = self.run_with(change=[("boot1.raw", B(1) - 1)])
        self.assertDecision(result, "first stage in boot1: the same as in boot0", "bundle after the first stage in boot1: the same",
                            "sector 0 of boot1 (the info sector) differs from boot0's (1 byte(s), first at byte %d)" % (B(1) - 1))
        self.assertIn("boot0 and boot1 DIFFER", result[1])

    def test_a_blank_or_broken_boot1_is_never_a_match(self):
        zeros, ones = b"\0" * B(4096), b"\xff" * B(4096)
        cases = {
            "all zeros": (0, zeros, "128 of the 128 sectors of boot1's first stage are one repeated byte (the first is sector 1)", True),
            "all 0xff": (0, ones, "128 of the 128 sectors of boot1's first stage are one repeated byte", True),
            "first stage zeros": (B(1), zeros[: B(128)], "128 of the 128 sectors", False),
            "cut short, then zeros": (B(65), zeros[: B(4031)], "64 of the 128 sectors of boot1's first stage are one repeated byte (the first is sector 65)", False),
            "all zeros, bundle": (0, zeros, "boot1's bundle (sectors 129 to 4095) is one repeated byte in every sector: it is blank.", True),
            "its last sector blank": (B(128), ones[: B(1)], "1 of the 128 sectors of boot1's first stage are one repeated byte (the first is sector 128)", False),
            "its first sector blank": (B(1), b"\x5a" * B(1), "1 of the 128 sectors of boot1's first stage are one repeated byte (the first is sector 1)", False),
            "junk info sector": (0, random.Random("junk").randbytes(B(1)), "sector 0 of boot1 (the info sector) differs from boot0's", None),
        }
        for source in (world(), fixtures.read_world()):
            for name, (offset, data, needle, info_too) in cases.items():
                with self.subTest(name=name, shape=source.shape):
                    a, b = self.pair(source)
                    for folder in (a, b):
                        fixtures.put(os.path.join(folder, "boot1.raw"), offset, data)
                        if source.shape == "read":  # leave only this finding: give the key area something
                            fixtures.put(os.path.join(folder, "reserved.raw"), B(KEY_FIRST) + 5, b"k")
                        fixtures.rehash(folder)
                    result = self.compare(a, b, source)
                    self.assertDecision(result, "DECISION NEEDED: %s: " % a, needle, "This tool cannot tell a damaged boot1 from a different but valid one.")
                    self.assertNotIn("STOP", result[1])
                    if info_too is not None:
                        self.assertEqual("the info sector) differs" in result[1], info_too and source.files["boot0.raw"][: B(1)] != data[: B(1)])
                    else:
                        self.assertNotIn("one repeated byte", result[1])

    def test_a_damaged_boot0_bundle_is_never_a_match(self):
        for offset in (B(129), B(200), B(4096) - 1):
            with self.subTest(offset=offset):
                result = self.run_with(change=[("boot0.raw", offset)])
                self.assertDecision(
                    result,
                    "first stage in boot0: same as bootloader.dump and the boot file",
                    "bootloader.dump does NOT match boot0: 1 byte(s) differ in the %d bytes from its second sector, first at byte %d, last at byte %d" % (B(4095), offset - B(1), offset - B(1)),
                    "DECISION NEEDED: boot0 from its second sector is not bootloader.dump over its whole length",
                    "bootloader.dump matches the user area",
                )
                # the same damage in boot1 too: boot0 and boot1 still agree, and it is still said
                result = self.run_with(change=[("boot0.raw", offset), ("boot1.raw", offset)])
                self.assertDecision(result, "bundle after the first stage in boot1: the same as in boot0",
                                    "bootloader.dump does NOT match boot0", "bootloader.dump does NOT match boot1",
                                    "DECISION NEEDED: boot0 from its second sector is not bootloader.dump")
                self.assertNotIn("RECORDED", result[1])

    def test_four_mib_part_boot0_is_compared_over_the_whole_image(self):
        source = world(boot=8192)
        for offset, damaged in ((B(4097) - 1, True), (B(4097), False)):
            result = self.run_with(source, change=[("boot0.raw", offset)])
            if damaged:
                self.assertDecision(result, "bootloader.dump does NOT match boot0: 1 byte(s) differ in the %d bytes" % B(4096),
                                    "DECISION NEEDED: boot0 from its second sector is not bootloader.dump")
            else:
                self.assertMatch(result, "bootloader.dump matches boot0 (%d bytes" % B(4096))

    def test_ext_csd_byte_179_is_printed(self):
        texts = {
            "0x00": "EXT_CSD byte 179 as given: 0x00. Boot-enable bits: 0 (none). Area selected when it was read: 0.",
            "0": "EXT_CSD byte 179 as given: 0x00. Boot-enable bits: 0 (none)",
            "0x11": "EXT_CSD byte 179 as given: 0x11. Boot-enable bits: 2 (boot1). Area selected when it was read: 1.",
            "0A": "EXT_CSD byte 179 as given: 0x0a. Boot-enable bits: 1 (boot0). Area selected when it was read: 2.",
            "0x38": "EXT_CSD byte 179 as given: 0x38. Boot-enable bits: 7 (the user area). Area selected when it was read: 0.",
            "0x18": "Boot-enable bits: 3 (a reserved value)",
            "ff": "EXT_CSD byte 179 as given: 0xff. Boot-enable bits: 7 (the user area). Area selected when it was read: 7.",
        }
        for value, text in texts.items():
            with self.subTest(value=value):
                result = self.run_with(extra=["--ext-csd-179", value])
                self.assertMatch(result, text, "Sources disagree on whether the ROM goes by the boot-enable bits",
                                 "superbird-fip-tools: yes, boot1 on the Car Thing; mainline U-Boot: no", "does not settle it")
                self.assertNotIn("was not given", result[1])
                result = self.run_with(change=[("boot0.raw", B(1) + 7)], extra=["--ext-csd-179", value])
                self.assertStop(result, "first stage in boot0 is not")

    def test_boot1_that_differs_needs_a_decision_when_byte_179_enables_it_or_is_not_given(self):
        for offset in (B(1), B(129) - 1):
            for value, enabled in (("0x00", False), ("0x08", False), ("0x38", False), ("0x18", False), ("0x07", False), ("0x30", False), ("0x28", False),
                                   ("0x10", True), ("0x11", True), ("0x12", True), ("0x50", True)):
                with self.subTest(value=value, offset=offset):
                    result = self.run_with(change=[("boot1.raw", offset)], extra=["--ext-csd-179", value])
                    if enabled:
                        self.assertDecision(
                            result,
                            "DECISION NEEDED: EXT_CSD byte 179 says boot1 is enabled for boot, and the first stage in boot1 is not the one in the boot file"
                            " (1 byte(s) differ, first at byte %d of the 64 KiB" % (offset - B(1)),
                            "By superbird-fip-tools' reading the ROM starts the first stage in boot1; by mainline U-Boot's it starts the user area's.",
                            "RECORDED: first stage in boot1: DIFFERENT",
                        )
                        self.assertNotIn("STOP", result[1])
                    else:
                        self.assertMatch(result, "RECORDED: first stage in boot1: DIFFERENT")
            result = self.run_with(change=[("boot1.raw", offset)], extra=[])
            self.assertDecision(result, "the first stage in boot1 is not the one in the boot file (1 byte(s) differ, first at byte %d" % (offset - B(1)),
                                "and EXT_CSD byte 179 was not given", "give it with --ext-csd-179")
        # outside the first stage, or with boot1 holding the boot file's first stage, the byte decides nothing
        for value in ("0x10", None):
            extra = [] if value is None else ["--ext-csd-179", value]
            self.assertMatch(self.run_with(extra=extra))
        self.assertMatch(self.run_with(change=[("boot1.raw", B(4097))], extra=["--ext-csd-179", "0x10"], source=world(boot=8192)))  # past the image

    def test_boot1_with_the_right_first_stage_and_another_bundle(self):
        needle = "DECISION NEEDED: the first stage in boot1 is the boot file's, but the bundle after it is not boot0's, and EXT_CSD byte 179 "
        for offset in (B(129), B(4096) - 1):
            for value, text in (("0x10", "says boot1 is enabled for boot"), ("0x12", "says boot1 is enabled for boot"), (None, "was not given (--ext-csd-179)")):
                extra = [] if value is None else ["--ext-csd-179", value]
                result = self.run_with(change=[("boot1.raw", offset)], extra=extra)
                self.assertDecision(result, needle + text, "RECORDED: bundle after the first stage in boot1: DIFFERENT", "first stage in boot1: the same as in boot0")
                self.assertEqual(result[1].count("DECISION NEEDED"), 1)
            for value in ("0x00", "0x08", "0x38"):
                self.assertMatch(self.run_with(change=[("boot1.raw", offset)], extra=["--ext-csd-179", value]), "RECORDED: bundle after")
        # with another first stage as well, one decision says it, not two
        result = self.run_with(change=[("boot1.raw", B(1)), ("boot1.raw", B(129))], extra=["--ext-csd-179", "0x10"])
        self.assertEqual(result[1].count("DECISION NEEDED"), 1)
        self.assertNotIn("but the bundle after it", result[1])

    def test_a_blank_or_holed_boot1_bundle_is_never_a_match(self):
        # the right first stage, a key area that holds something, byte 179 at 0x00: only the bundle is wrong
        source = fixtures.read_world()
        last = 2559  # the last sector of boot1 that holds data in this fixture
        cases = {
            "bundle zeroed": (B(129), b"\0" * B(4096 - 129), "boot1's bundle (sectors 129 to 4095) is one repeated byte in every sector: it is blank."),
            "bundle 0xff": (B(129), b"\xff" * B(4096 - 129), "boot1's bundle (sectors 129 to 4095) is one repeated byte in every sector"),
            "first sector of the bundle": (B(129), b"\0" * B(1), "1 sector(s) of boot1's bundle are one repeated byte before its last sector of data (sector %d); the first is sector 129" % last),
            "a hole": (B(1000), b"\x33" * B(3), "3 sector(s) of boot1's bundle are one repeated byte before its last sector of data (sector %d); the first is sector 1000" % last),
            "the sector before the last": (B(last - 1), b"\0" * B(1), "1 sector(s) of boot1's bundle are one repeated byte before its last sector of data (sector %d); the first is sector %d" % (last, last - 1)),
        }
        for name, (offset, data, needle) in cases.items():
            with self.subTest(name=name):
                a, b = self.pair(source)
                for folder in (a, b):
                    fixtures.put(os.path.join(folder, "boot0.raw"), B(1), source.files["boot0.raw"][B(1) : B(129)])
                    fixtures.put(os.path.join(folder, "boot1.raw"), B(1), source.files["boot0.raw"][B(1) : B(129)])
                    fixtures.put(os.path.join(folder, "boot1.raw"), offset, data)
                    fixtures.put(os.path.join(folder, "reserved.raw"), B(KEY_FIRST) + 5, b"k")
                    fixtures.rehash(folder)
                result = self.compare(a, b, source)
                self.assertDecision(result, "first stage in boot1: the same as in boot0", needle, "This tool cannot tell a damaged boot1 from a different but valid one.")
                self.assertNotIn("STOP", result[1])
                self.assertNotIn("boot1's first stage are one repeated byte", result[1])

    def test_padding_at_the_end_of_boot1s_bundle_is_normal(self):
        source = fixtures.read_world()
        for offset, length in ((B(2559), B(1)), (B(2000), B(4096 - 2000))):  # the last data sector blank; cut short at 2000
            a, b = self.pair(source)
            for folder in (a, b):
                fixtures.put(os.path.join(folder, "boot1.raw"), offset, b"\0" * length)
                fixtures.put(os.path.join(folder, "reserved.raw"), B(KEY_FIRST) + 5, b"k")
                fixtures.rehash(folder)
            self.assertMatch(self.compare(a, b, source))  # NOT seen: the tool says so in its text for a hole

    def test_the_boot_file_decides_whether_boot1_differs_not_boot0(self):
        # boot1 holds the boot file's first stage and boot0 does not: boot0 stops, and byte 179 adds nothing for boot1
        result = self.run_with(change=[("boot0.raw", B(1) + 3)], extra=["--ext-csd-179", "0x10"])
        self.assertStop(result, "STOP: first stage in boot0 is not the one in the boot file")
        self.assertNotIn("boot1 is enabled for boot", result[1])

    def test_ext_csd_byte_179_that_is_not_one_hex_byte(self):
        for value in ("", "0x", "100", "0x100", "zz", "-1", "1 1", "boot1", "0x0x1"):
            with self.subTest(value=value):
                status, out = self.run_with(extra=["--ext-csd-179=" + value])
                self.assertEqual(status, 2, out)
                self.assertNotIn("OK", out)

    def test_the_old_boot_selection_option_is_gone(self):
        for selection in ("boot1", "unread"):
            status, out = self.run_with(extra=["--boot-selection", selection])
            self.assertEqual(status, 2, out)
            self.assertNotIn("OK", out)

    USER_NOT_DUMP = "DECISION NEEDED: the user area from sector 1 is not bootloader.dump over its whole length"
    BOOT0_NOT_DUMP = "DECISION NEEDED: boot0 from its second sector is not bootloader.dump over its whole length"

    def test_two_mib_part_dump_matches_only_the_user_area(self):
        result = self.run_with(change=[("boot0.raw", B(200)), ("boot1.raw", B(200))])
        self.assertDecision(result, "bootloader.dump matches the user area", self.BOOT0_NOT_DUMP)
        self.assertNotIn("bootloader.dump matches boot", result[1])
        self.assertNotIn(self.USER_NOT_DUMP, result[1])

    def test_two_mib_part_boot_partitions_are_compared_up_to_their_last_sector(self):
        # the last sector of a boot partition holds the dump's last sector but one
        result = self.run_with(change=[("boot0.raw", B(4096) - 1), ("boot1.raw", B(4096) - 1)])
        self.assertDecision(result, "bootloader.dump matches the user area", self.BOOT0_NOT_DUMP,
                            "first at byte %d, last at byte %d" % (B(4095) - 1, B(4095) - 1))
        self.assertNotIn("bootloader.dump matches boot", result[1])

    def test_two_mib_part_dump_only_matches_the_boot_partitions(self):
        result = self.run_with(change=[("user-start.raw", B(200))])
        self.assertDecision(result, "bootloader.dump matches boot0", "bootloader.dump matches boot1", self.USER_NOT_DUMP,
                            "bootloader.dump does NOT match the user area: 1 byte(s) differ in the %d bytes" % B(4096))
        self.assertNotIn(self.BOOT0_NOT_DUMP, result[1])

    def test_two_mib_part_dump_only_matches_boot0(self):
        result = self.run_with(change=[("user-start.raw", B(200)), ("boot1.raw", B(300))])
        self.assertDecision(result, "bootloader.dump matches boot0", self.USER_NOT_DUMP)
        self.assertNotIn("bootloader.dump matches boot1", result[1])
        self.assertNotIn("matches the user area", result[1])

    def test_two_mib_part_dump_only_matches_boot1(self):
        result = self.run_with(change=[("user-start.raw", B(200)), ("boot0.raw", B(300))])
        self.assertDecision(result, "bootloader.dump matches boot1", self.USER_NOT_DUMP, self.BOOT0_NOT_DUMP)
        self.assertNotIn("bootloader.dump matches boot0", result[1])

    def test_two_mib_part_last_sector_of_the_dump_is_only_in_the_user_area(self):
        result = self.run_with(dump=self.flipped(world().dump, B(4096) - 1))
        status, out = result
        self.assertDecision(result, "bootloader.dump matches boot1", "bootloader.dump matches boot0", self.USER_NOT_DUMP)
        self.assertNotIn("matches the user area", out)

    def test_four_mib_part_user_area_copy_that_is_not_the_dump(self):
        source = world(boot=8192)
        result = self.run_with(source, change=[("user-start.raw", B(4097) - 1)])
        self.assertDecision(result, "bootloader.dump matches boot1", "bootloader.dump matches boot0", self.USER_NOT_DUMP)
        self.assertNotIn("matches the user area", result[1])
        self.assertMatch(self.run_with(source, change=[("user-start.raw", B(4097))]))

    def test_four_mib_part_last_sector_of_the_dump_counts_for_the_boot_partitions(self):
        source = world(boot=8192)
        result = self.run_with(source, dump=self.flipped(source.dump, B(4096) - 1))
        self.assertStop(result, "STOP: bootloader.dump matches neither the user area from sector 1 nor a boot partition")

    def test_four_mib_part_dump_only_matches_the_user_area(self):
        source = world(boot=8192)
        result = self.run_with(source, change=[("boot0.raw", B(300)), ("boot1.raw", B(300))])
        self.assertDecision(result, "bootloader.dump matches the user area", "4 MiB part's bootloader.dump is a copy of boot1; here it is not", self.BOOT0_NOT_DUMP)

    def test_dump_that_matches_nothing(self):
        result = self.run_with(change=[("user-start.raw", B(200)), ("boot0.raw", B(300)), ("boot1.raw", B(300))])
        self.assertStop(result, "STOP: bootloader.dump matches neither the user area from sector 1 nor a boot partition")
        self.assertNotIn("DECISION", result[1])
        for offset in (B(129), B(4096) - 1):  # each of the three is compared from its second sector to its end
            result = self.run_with(change=[("user-start.raw", offset + B(1)), ("boot0.raw", offset), ("boot1.raw", offset)])
            self.assertStop(result, "bootloader.dump matches neither")

    def test_first_stage_is_not_checked_when_the_captures_disagree(self):
        result = self.run_with(change=[("gap-before-env.raw", 0)], both=False)
        self.assertStop(result)
        self.assertNotIn("first stage in", result[1])

    def test_leaving_the_first_stage_out_is_never_a_pass(self):
        a, b = self.pair()
        result = self.compare(a, b, extra=["--no-first-stage"])
        self.assertDecision(result, "the first-stage check was left out")


class ReportTest(unittest.TestCase):
    def test_a_stop_wins_over_a_decision_and_both_over_a_match(self):
        import io

        report = compare_captures.Report(io.StringIO())
        self.assertEqual(report.status(), 0)
        report.decide("x", "kind")
        self.assertEqual(report.status(), 3)
        report.stop("y")
        self.assertEqual(report.status(), 1)
        self.assertEqual(report.out.getvalue(), "DECISION NEEDED: x\nSTOP: y\n")

    def test_a_recorded_fact_changes_no_exit_status(self):
        import io

        report = compare_captures.Report(io.StringIO())
        report.record("z")
        self.assertEqual((report.status(), report.records, report.stops, report.decisions), (0, ["z"], [], []))
        self.assertEqual(report.out.getvalue(), "RECORDED: z\n")
        report.decide("x", "kind")
        report.record("z")
        self.assertEqual(report.status(), 3)
        self.assertEqual((compare_captures.EXIT_MATCH, compare_captures.EXIT_STOP, compare_captures.EXIT_DECISION), (0, 1, 3))


if __name__ == "__main__":
    unittest.main()

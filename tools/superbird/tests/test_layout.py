"""The shared layout: every range is derived from the stock table and must equal the specification."""

import hashlib
import os
import re
import struct
import unittest

import fixtures
from fixtures import ToolTestCase

import superbird_layout as layout

# Copied from docs/research/yocto-way-back.md, section 1, "What to save, and where to put
# it": file, first sector, sectors. The code derives these; this copy must stay a copy.
SPEC_TABLE = [
    ("user-start.raw", 0, 73728),
    ("reserved.raw", 73728, 131072),
    ("gap-before-env.raw", 204800, 32768),
    ("gap-before-fip_a.raw", 253952, 16384),
    ("gap-before-fip_b.raw", 278528, 16384),
    ("gap-before-logo.raw", 303104, 16384),
    ("gap-before-dtbo_a.raw", 335872, 16384),
    ("gap-before-dtbo_b.raw", 360448, 16384),
    ("gap-before-vbmeta_a.raw", 385024, 16384),
    ("gap-before-vbmeta_b.raw", 403456, 16384),
    ("gap-before-boot_a.raw", 421888, 16384),
    ("gap-before-boot_b.raw", 471040, 16384),
    ("gap-before-system_a.raw", 520192, 16384),
    ("gap-before-system_b.raw", 1593432, 16384),
    ("gap-before-misc.raw", 2666672, 16384),
    ("gap-before-settings.raw", 2699440, 16384),
    ("gap-before-data.raw", 3240112, 16384),
]

# Same section, "How to verify the copies", step 2: the pieces of reserved.raw in bytes
# (offset, length) at 512 bytes a sector, and what the block calls them.
SPEC_RESERVED_PIECES = [
    ("partition table", 0, 16384),
    ("key area", 16384, 262144),
    ("other", 278528, 2867200),
    ("test pattern", 3145728, 131072),
    ("other", 3276800, 3014656),
    ("test pattern", 6291456, 131072),
    ("other", 6422528, 917504),
    ("test pattern", 7340032, 131072),
    ("other", 7471104, 59637760),
]

SPEC_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "docs", "research", "yocto-way-back.md"
)


# Copied from the raw output of `bulkcmd 'amlmmc part 1'` quoted in
# bishopdynamics/superbird-tool, superbird_partitions.py at commit 6f62d6c
# ("Part Start Sectors x Size Type name"): name, start sector, sectors. This is what a
# device stores, written down without going through the code's own table. That file
# adds: "on some devices, partition 17 is 4476752 sectors".
UPSTREAM_AMLMMC_PART = [
    ("bootloader", 0, 8192),
    ("reserved", 73728, 131072),
    ("cache", 221184, 0),
    ("env", 237568, 16384),
    ("fip_a", 270336, 8192),
    ("fip_b", 294912, 8192),
    ("logo", 319488, 16384),
    ("dtbo_a", 352256, 8192),
    ("dtbo_b", 376832, 8192),
    ("vbmeta_a", 401408, 2048),
    ("vbmeta_b", 419840, 2048),
    ("boot_a", 438272, 32768),
    ("boot_b", 487424, 32768),
    ("system_a", 536576, 1056856),
    ("system_b", 1609816, 1056856),
    ("misc", 2683056, 16384),
    ("settings", 2715824, 524288),
    ("data", 3256496, 4378448),
]
# Same file, "From the Kernel boot log": byte offset and size of the first and last rows.
UPSTREAM_KERNEL_LOG = {"bootloader": (0x0, 0x400000), "reserved": (0x2400000, 0x4000000), "data": (0x63616000, 0x859EA000)}


# The flags word of each entry, in table order, as read from a device on 2026-12-22 (the
# partition table of a method B reserved.raw). Neither upstream output above shows flags.
# Written out here on its own, so that a slip in superbird_layout.STOCK_PARTITIONS shows.
DEVICE_FLAGS = (0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 4)
# SHA-256 of the 1304 bytes of that table (data ends at sector 7733248). The table is the
# stock one and holds nothing of the unit: names, offsets, sizes, flags.
DEVICE_TABLE_SHA256 = "b90843904c31422637649f01fe5c93f06b3794115659488f4fb1dfbc71a79358"
DEVICE_TABLE_CHECKSUM = 0x4337B596  # also in upstream's serial log of a stock unit (fip-tools, docs/boot-chain.md)


def upstream_entries(data_sectors=None, sector_bytes=512):
    """MPT entries built from the upstream rows, with the flags read from a device."""
    rows = [(n, f, data_sectors if n == "data" and data_sectors else s) for n, f, s in UPSTREAM_AMLMMC_PART]
    return [layout.MptEntry(n, s * sector_bytes, f * sector_bytes, g) for (n, f, s), g in zip(rows, DEVICE_FLAGS)]


def names_firsts_sectors(specs):
    return [(s.name, s.first, s.sectors) for s in specs]


class StockLayoutTest(unittest.TestCase):
    def test_capture_files_equal_the_specification_table(self):
        spec = layout.CaptureSpec(4096, fixtures.STOCK_END, fixtures.STOCK_END)
        want = SPEC_TABLE + [("boot0.raw", 0, 4096), ("boot1.raw", 0, 4096)]
        self.assertEqual(names_firsts_sectors(spec.expected_files()), want)

    def test_four_mib_boot_partitions(self):
        spec = layout.CaptureSpec(8192, fixtures.STOCK_END, fixtures.STOCK_END)
        self.assertEqual(names_firsts_sectors(spec.expected_files())[-2:], [("boot0.raw", 0, 8192), ("boot1.raw", 0, 8192)])
        self.assertEqual([s.area for s in spec.expected_files()[-2:]], ["boot0", "boot1"])

    def test_fifteen_gaps_of_128_mib(self):
        gaps = layout.gap_specs()
        self.assertEqual(len(gaps), 15)
        self.assertEqual(sum(g.sectors for g in gaps) * 512, 128 * 1024 * 1024)

    def test_user_start_ends_where_reserved_begins(self):
        start, reserved = layout.user_start_spec(), layout.reserved_spec()
        self.assertEqual(start.first + start.sectors, reserved.first)
        self.assertEqual(start.sectors * 512, 37748736)
        self.assertEqual(reserved.sectors * 512, 67108864)

    def test_env_is_the_stock_env_partition(self):
        self.assertEqual(names_firsts_sectors([layout.env_spec()]), [("env.dump", 237568, 16384)])
        self.assertEqual(layout.env_spec().sectors * 512, 8388608)

    def test_stock_ends(self):
        self.assertEqual(layout.stock_ends(), (7733248, 7634944))

    def test_tail(self):
        self.assertIsNone(layout.CaptureSpec(4096, 7733248, 7733248).tail_spec())
        tail = layout.CaptureSpec(4096, 7733249, 7733248).tail_spec()
        self.assertEqual(tuple(tail), ("gap-tail.raw", "user", 7733248, 1))
        spec = layout.CaptureSpec(4096, 7634944 + 2048, 7634944)
        self.assertEqual(names_firsts_sectors(spec.expected_files())[-3], ("gap-tail.raw", 7634944, 2048))
        self.assertEqual(names_firsts_sectors(spec.all_gap_specs())[:-1], SPEC_TABLE[2:])

    def test_numbers_that_cannot_be_right_are_refused(self):
        for boot, user, end in ((2048, 7733248, 7733248), (4097, 7733248, 7733248), (4096, 7733247, 7733248),
                                (4096, 7733248, 7733247), (4096, 9000000, 7700000), (0, 7733248, 7733248)):  # fmt: skip
            with self.assertRaises(layout.LayoutError, msg=(boot, user, end)):
                layout.CaptureSpec(boot, user, end)

    def test_reserved_regions_equal_the_specification_pieces(self):
        got = [(r.kind, r.first * 512, r.sectors * 512) for r in layout.reserved_regions()]
        merged = []
        for kind, first, length in got:  # the code names more areas than the block does
            if merged and kind == "other" and merged[-1][0] == "other":
                merged[-1] = ("other", merged[-1][1], merged[-1][2] + length)
            else:
                merged.append((kind, first, length))
        self.assertEqual(merged, SPEC_RESERVED_PIECES)

    def test_named_areas_inside_reserved(self):
        named = {r.label: (r.first * 512, r.sectors * 512) for r in layout.reserved_regions()}
        self.assertEqual(named["device tree copy at 4 MiB"], (4 << 20, 512 * 1024))
        self.assertEqual(named["DDR parameters at 8 MiB"], (8 << 20, 2048))
        self.assertEqual(named["fastboot context at 5 MiB"], (5 << 20, 512))
        self.assertEqual(named["test pattern at 6 MiB (magic)"], (6 << 20, 128 * 1024))

    def test_regions_cover_each_file_exactly_once(self):
        spec = layout.CaptureSpec(8192, fixtures.STOCK_END + 5, fixtures.STOCK_END)
        for file_spec in spec.expected_files() + [layout.env_spec()]:
            cursor = 0
            for region in layout.regions_for(file_spec):
                self.assertEqual(region.first, cursor, file_spec.name)
                self.assertGreater(region.sectors, 0)
                cursor += region.sectors
            self.assertEqual(cursor, file_spec.sectors, file_spec.name)

    def test_first_stage_and_env_windows(self):
        boot = {r.label: (r.first * 512, r.sectors * 512) for r in layout.boot_regions(4096)}
        self.assertEqual(boot["first stage (64 KiB)"], (512, 65536))
        env = [(r.first * 512, r.sectors * 512) for r in layout.env_regions()]
        self.assertEqual(env, [(0, 65536), (65536, 8388608 - 65536)])
        user = [(r.first, r.sectors) for r in layout.user_start_regions()]
        self.assertEqual(user, [(0, 1), (1, 4096), (4097, 4095), (8192, 73728 - 8192)])

    def test_the_builder_gives_the_table_read_from_a_device_byte_for_byte(self):
        self.assertEqual(layout.SECTOR_BYTES, 512)
        self.assertEqual([p.flags for p in layout.STOCK_PARTITIONS], list(DEVICE_FLAGS))
        table = layout.build_mpt(layout.stock_mpt_entries(fixtures.STOCK_END))
        self.assertEqual(len(table), 1304)
        self.assertEqual(hashlib.sha256(table).hexdigest(), DEVICE_TABLE_SHA256)
        parsed = layout.parse_mpt(table)
        self.assertEqual((parsed.version, parsed.count, parsed.checksum), (1, 18, DEVICE_TABLE_CHECKSUM))
        self.assertEqual([e.mask_flags for e in parsed.entries], list(DEVICE_FLAGS))
        # the version 1 checksum does not cover the flags of entries after the first: only the bytes do
        blind = layout.build_mpt([e._replace(mask_flags=0) for e in layout.stock_mpt_entries(fixtures.STOCK_END)])
        self.assertEqual(layout.parse_mpt(blind).checksum, DEVICE_TABLE_CHECKSUM)
        self.assertNotEqual(hashlib.sha256(blind).hexdigest(), DEVICE_TABLE_SHA256)

    def test_hwpart_numbers(self):
        self.assertEqual(layout.BOOT_HWPART, {"boot0.raw": 1, "boot1.raw": 2})

    def test_mib(self):
        self.assertEqual(layout.mib(73728), "36.00 MiB")
        self.assertEqual(layout.mib(4096), "2.00 MiB")


class MptTest(ToolTestCase):
    sector_bytes = 512

    def test_layout_of_the_stored_table(self):
        self.assertEqual(layout.MPT_BYTES, 24 + 32 * 40)
        raw = layout.build_mpt(layout.stock_mpt_entries(fixtures.STOCK_END))
        self.assertEqual(len(raw), 1304)
        self.assertEqual(raw[:13], b"MPT\x0001.00.00\x00")
        self.assertEqual(struct.unpack_from("<I", raw, 16)[0], 18)
        # second entry: reserved, 64 MiB at 36 MiB; size comes before offset
        self.assertEqual(raw[64:72], b"reserved")
        self.assertEqual(struct.unpack_from("<QQ", raw, 64 + 16), (64 << 20, 36 << 20))

    def test_round_trip(self):
        table = layout.parse_mpt(layout.build_mpt(layout.stock_mpt_entries(fixtures.SMALL_END)))
        self.assertEqual((table.version, table.count), (1, 18))
        self.assertEqual(table.checksum, table.computed)
        self.assertEqual(table.entries[3], layout.MptEntry("env", 8 << 20, 237568 * 512, 0))
        self.assertEqual(table.entries[-1].size_bytes, 4378448 * 512)
        self.assertEqual(layout.mpt_against_stock(table, fixtures.SMALL_END), [])

    def test_the_table_a_device_stores_is_accepted_as_stock(self):
        self.assertEqual(len(UPSTREAM_AMLMMC_PART), 18)
        for data_sectors, end in ((None, fixtures.SMALL_END), (4476752, fixtures.STOCK_END)):
            entries = upstream_entries(data_sectors)
            table = layout.parse_mpt(layout.build_mpt(entries))
            self.assertEqual(layout.mpt_against_stock(table, end), [], end)
            self.assertEqual(layout.stock_mpt_entries(end), entries)
        by_name = {e.name: (e.offset_bytes, e.size_bytes) for e in upstream_entries()}
        for name, want in UPSTREAM_KERNEL_LOG.items():
            self.assertEqual(by_name[name], want, name)

    def test_only_the_stored_bootloader_entry_departs_from_the_tool_table(self):
        tool = [(p.name, p.offset, p.size_alt or p.size) for p in layout.STOCK_PARTITIONS]
        differing = [(a, b) for a, b in zip(tool, UPSTREAM_AMLMMC_PART) if a != b]
        self.assertEqual(differing, [(("bootloader", 0, 4096), ("bootloader", 0, 8192))])
        self.assertEqual(layout.STORED_BOOTLOADER_SECTORS, 8192)
        # the 2 MiB that tools read and write there stays 4096 sectors
        self.assertEqual(layout.partition("bootloader").size, 4096)
        self.assertEqual(layout.BOOT_IMAGE_SECTORS, 4096)

    def test_a_table_with_the_tool_value_for_bootloader_is_not_the_stored_one(self):
        entries = upstream_entries()
        entries[0] = entries[0]._replace(size_bytes=4096 * 512)
        problems = layout.mpt_against_stock(layout.parse_mpt(layout.build_mpt(entries)), fixtures.SMALL_END)
        self.assertEqual(len(problems), 1)
        self.assertIn("entry bootloader is 2097152 bytes long, stock is 4194304 (8192 sectors)", problems[0])

    def test_version_1_checksum_counts_only_the_first_entry(self):
        entries = [layout.MptEntry("bootloader", 4 << 20, 0, 0), layout.MptEntry("reserved", 64 << 20, 36 << 20, 7)]
        raw = layout.build_mpt(entries)
        first = sum(struct.unpack("<10I", raw[24:64]))
        self.assertEqual(struct.unpack_from("<I", raw, 20)[0], (2 * first) & 0xFFFFFFFF)
        other = layout.build_mpt([entries[0], layout.MptEntry("else", 1, 2, 3)])
        self.assertEqual(raw[20:24], other[20:24])  # the vendor's bug: later entries do not count

    def test_version_2_checksum_counts_every_entry(self):
        entries = [layout.MptEntry("bootloader", 4 << 20, 0, 0), layout.MptEntry("reserved", 64 << 20, 36 << 20, 7)]
        raw = layout.build_mpt(entries, b"01.02.00")
        words = struct.unpack("<20I", raw[24:104])
        self.assertEqual(struct.unpack_from("<I", raw, 20)[0], sum(words) & 0xFFFFFFFF)
        self.assertEqual(layout.parse_mpt(raw).version, 2)
        self.assertEqual(layout.parse_mpt(raw).checksum, layout.parse_mpt(raw).computed)

    def test_checksum_wraps_at_32_bits(self):
        entries = [layout.MptEntry("x" * 16, 0xFFFFFFFFFFFFFFFF, 0xFFFFFFFFFFFFFFFF, 0xFFFFFFFF)] * 3
        table = layout.parse_mpt(layout.build_mpt(entries))
        self.assertLess(table.computed, 1 << 32)
        self.assertEqual(table.checksum, table.computed)

    def test_bad_tables(self):
        good = layout.build_mpt(layout.stock_mpt_entries(fixtures.STOCK_END))
        for bad in (
            b"MPX\0" + good[4:],
            b"MPTX" + good[4:],
            good[:4] + b"01.00.01\0\0\0\0" + good[16:],
            good[:16] + struct.pack("<I", 33) + good[20:],
            good[:1303],
        ):
            with self.assertRaises(layout.MptError):
                layout.parse_mpt(bad)
        self.assertEqual(layout.parse_mpt(good[:16] + struct.pack("<I", 32) + good[20:]).count, 32)

    def test_wrong_checksum_is_visible(self):
        good = bytearray(layout.build_mpt(layout.stock_mpt_entries(fixtures.STOCK_END)))
        good[20] ^= 1
        table = layout.parse_mpt(bytes(good))
        self.assertNotEqual(table.checksum, table.computed)

    def test_against_stock(self):
        def problems(change):
            entries = layout.stock_mpt_entries(fixtures.STOCK_END)
            change(entries)
            return layout.mpt_against_stock(layout.parse_mpt(layout.build_mpt(entries)), fixtures.STOCK_END)

        def move_env(entries):
            entries[3] = entries[3]._replace(offset_bytes=entries[3].offset_bytes + 512)

        def grow_env(entries):
            entries[3] = entries[3]._replace(size_bytes=entries[3].size_bytes + 512)

        def rename(entries):
            entries[4] = entries[4]._replace(name="fip_c")

        def flag(index, value):
            def change(entries):
                entries[index] = entries[index]._replace(mask_flags=value)

            return change

        self.assertEqual(problems(lambda e: None), [])
        self.assertEqual(len(problems(move_env)), 1)
        self.assertIn("env starts at byte", problems(move_env)[0])
        self.assertIn("env is", problems(grow_env)[0])
        self.assertEqual(len(problems(rename)), 2)  # one unknown, one missing
        self.assertEqual(problems(flag(17, 1)), ["entry data has flags 0x1, stock is 0x4"])
        self.assertEqual(problems(flag(5, 1)), ["entry fip_b has flags 0x1, stock is 0x0"])
        self.assertEqual(problems(flag(6, 0)), ["entry logo has flags 0x0, stock is 0x1"])
        self.assertIn("missing", problems(lambda e: e.pop())[0])
        self.assertIn("twice", problems(lambda e: e.append(e[0]))[0])
        self.assertIn("not in the stock table", problems(lambda e: e.append(layout.MptEntry("extra", 1, 1, 0)))[0])
        # the other stock size of data is a difference for this unit
        entries = layout.stock_mpt_entries(fixtures.SMALL_END)
        table = layout.parse_mpt(layout.build_mpt(entries))
        self.assertIn("data is", layout.mpt_against_stock(table, fixtures.STOCK_END)[0])


class FileHelperTest(ToolTestCase):
    def test_compare_span(self):
        a = self.write("a", bytes(range(256)) * 20000)  # crosses the 1 MiB chunk size
        data = bytearray(bytes(range(256)) * 20000)
        b = self.write("b", bytes(data))
        self.assertIsNone(layout.compare_span(a, 0, b, 0, len(data)))
        for index in (0, 5, (1 << 20) - 1, 1 << 20, len(data) - 1):
            data[index] ^= 0x01
        b = self.write("b", bytes(data))
        self.assertEqual(tuple(layout.compare_span(a, 0, b, 0, len(data))), (5, 0, len(data) - 1))
        self.assertEqual(tuple(layout.compare_span(a, 1, b, 1, len(data) - 2)), (3, 4, (1 << 20) - 1))
        self.assertIsNone(layout.compare_span(a, 6, b, 6, 100))
        self.assertEqual(tuple(layout.compare_span(a, 256, b, 0, 256)), (2, 0, 5))
        with self.assertRaises(ValueError):
            layout.compare_span(a, 0, b, 0, len(data) + 1)
        with self.assertRaises(ValueError):
            layout.compare_span(a, 1, b, 0, len(data))

    def test_is_all_zero(self):
        path = self.write("z", b"\0" * 100 + b"\1" + b"\0" * 100)
        self.assertTrue(layout.is_all_zero(path, 0, 100))
        self.assertFalse(layout.is_all_zero(path, 0, 101))
        self.assertFalse(layout.is_all_zero(path, 100, 1))
        self.assertTrue(layout.is_all_zero(path, 101, 100))
        with self.assertRaises(ValueError):
            layout.is_all_zero(path, 101, 101)

    def test_repeated_byte(self):
        path = self.write("r", b"\xff" * 300 + b"\0" * 300 + b"\1")
        self.assertEqual(layout.repeated_byte(path, 0, 300), 0xFF)
        self.assertEqual(layout.repeated_byte(path, 300, 300), 0)
        self.assertIsNone(layout.repeated_byte(path, 299, 2))
        self.assertIsNone(layout.repeated_byte(path, 300, 301))
        self.assertEqual(layout.repeated_byte(path, 600, 1), 1)
        middle = self.write("mid", b"\xff" * 10 + b"\0" + b"\xff" * 10)
        self.assertIsNone(layout.repeated_byte(middle, 0, 21))
        with self.assertRaises(ValueError):
            layout.repeated_byte(path, 600, 2)

    def test_same_file(self):
        path = self.write("one", b"x")
        other = self.write("two", b"x")
        self.assertTrue(layout.same_file(path, os.path.join(self.tmp, ".", "one")))
        self.assertFalse(layout.same_file(path, other))
        self.assertFalse(layout.same_file(path, self.path("none")))
        self.assertTrue(layout.same_file(self.path("none"), self.path("x", "..", "none")))
        try:
            os.link(path, self.path("link"))
        except OSError:
            self.skipTest("this file system has no hard links")
        self.assertTrue(layout.same_file(path, self.path("link")))
        if os.name == "nt":
            self.assertTrue(layout.same_file(self.tmp, "\\\\?\\" + os.path.abspath(self.tmp)))

    def test_verify_folder_refuses_a_symbolic_link(self):
        folder = self.path("s")
        os.mkdir(folder)
        target = self.write("target", b"abc")
        try:
            os.symlink(target, os.path.join(folder, "a.raw"))
        except (OSError, NotImplementedError):
            self.skipTest("symbolic links cannot be made here")
        fixtures.rehash(folder)
        self.assertEqual(layout.verify_folder(folder, {"a.raw": 3})[0], ["%s: a.raw is not a plain file" % folder])

    def test_manifest_lines(self):
        folder = self.path("m")
        os.mkdir(folder)

        def manifest(text):
            with open(os.path.join(folder, "SHA256SUMS"), "w", newline="") as handle:
                handle.write(text)
            return layout.read_manifest(folder)

        digest = "ab" * 32
        self.assertEqual(manifest("%s  a.raw\n%s *b.raw\r\n" % (digest, digest)), {"a.raw": digest, "b.raw": digest})
        for bad in (
            "%s a.raw\n" % digest,
            "%s  a.raw\n" % digest[:-1],
            "%s  a.raw\n" % digest.upper(),
            "%s  ../a.raw\n" % digest,
            "%s  sub\\a.raw\n" % digest,
            "%s  \n" % digest,
            "%s  a.raw\n%s  a.raw\n" % (digest, digest),
            "garbage\n",
        ):
            with self.assertRaises(ValueError, msg=bad):
                manifest(bad)

    def test_verify_folder_accepts_only_the_exact_list(self):
        folder = self.path("v")
        os.mkdir(folder)
        self.write(os.path.join("v", "a.raw"), b"abc")
        self.assertIn("cannot be verified", layout.verify_folder(folder, {"a.raw": 3})[0][0])
        fixtures.rehash(folder)
        problems, hashes = layout.verify_folder(folder, {"a.raw": 3})
        self.assertEqual(problems, [])
        self.assertEqual(hashes, {"a.raw": layout.sha256_file(os.path.join(folder, "a.raw"))})
        self.assertEqual(layout.verify_folder(folder, {"a.raw": None})[0], [])
        self.assertIn("is 3 bytes, expected 4", layout.verify_folder(folder, {"a.raw": 4})[0][0])
        self.assertIn("is missing", layout.verify_folder(folder, {"a.raw": 3, "b.raw": 1})[0][0])
        self.assertEqual(layout.verify_folder(folder, {"a.raw": 4})[1], {})
        self.assertIn("unexpected entry", "".join(layout.verify_folder(folder, {})[0]))
        os.mkdir(os.path.join(folder, "sub"))
        self.assertIn("unexpected entry sub", layout.verify_folder(folder, {"a.raw": 3})[0][0])
        self.assertIn("not a folder", layout.verify_folder(self.path("nowhere"), {})[0][0])
        # a folder where a file is expected, with a line in the manifest that names it
        with open(os.path.join(folder, "SHA256SUMS"), "a", newline="\n") as handle:
            handle.write("%s  sub\n" % ("0" * 64))
        self.assertEqual(layout.verify_folder(folder, {"a.raw": 3, "sub": None})[0], ["%s: sub is not a plain file" % folder])


@unittest.skipUnless(os.path.isfile(SPEC_PATH), "the specification is not in this checkout yet")
class SpecificationFileTest(unittest.TestCase):
    """When the specification is in the checkout, read it and compare, so the two cannot drift."""

    def test_table_in_the_specification(self):
        with open(SPEC_PATH, encoding="utf-8") as handle:
            text = handle.read()
        rows = re.findall(r"^\| `((?:user-start|reserved|gap-before-\w+)\.raw)` \| (\d+) \| (\d+) \|", text, re.M)
        self.assertEqual([(n, int(f), int(s)) for n, f, s in rows], SPEC_TABLE)


if __name__ == "__main__":
    unittest.main()

"""Every sector, count and byte size in the document against the stock partition table."""

import re
import unittest

import wayback as w


class SectorTable(unittest.TestCase):
    """The table in section 1, "What to save, and where to put it"."""

    @classmethod
    def setUpClass(cls):
        cls.rows = w.table("File", "First sector", "Sectors", "First (hex)", "Sectors (hex)", "Bytes")
        cls.fixed = {r[0].strip("`"): r[1:] for r in cls.rows if re.fullmatch(r"`[\w.-]+`", r[0])
                     and r[1].isdigit()}

    def test_lists_exactly_the_uncovered_ranges(self):
        got = {name: (w.number(r[0]), w.number(r[1])) for name, r in self.fixed.items()}
        self.assertEqual(got, w.expected_ranges())
        self.assertEqual(len(self.rows), len(self.fixed) + 2, "only the tail and boot rows are extra")

    def test_hex_and_bytes_agree_with_the_decimal_sectors(self):
        for name, (first, count, first_hex, count_hex, size) in self.fixed.items():
            with self.subTest(name):
                self.assertEqual(w.number(first_hex), int(first))
                self.assertEqual(w.number(count_hex), int(count))
                self.assertEqual(w.number(size), int(count) * w.SECTOR)

    def test_tail_and_boot_rows(self):
        tail, boot = self.rows[-2:]
        self.assertEqual(tail, ["`gap-tail.raw`, only if there is a tail", "`<end>`",
                                "`<size>` - `<end>`", "the same, in hex", "the same, in hex",
                                "512 times the sectors"])
        self.assertEqual(boot[0], "`boot0.raw`, `boot1.raw`")
        self.assertEqual(boot[1:4], ["0 of their own partition", "4096 or 8192", "`0x0`"])
        self.assertEqual([w.number(n) for n in boot[4].split(" or ")], list(w.BOOT_SIZES))
        self.assertEqual([w.number(n) for n in boot[5].split(" or ")],
                         [n * w.SECTOR for n in w.BOOT_SIZES])

    def test_raw_files_and_named_partitions_tile_the_user_area(self):
        """No sector is left out and none is held twice, for both sizes of `data`."""
        for end in (w.END_LARGE, w.END_SMALL):
            for size in (end, end + 2048):
                pieces = [(w.number(r[0]), w.number(r[1]), n) for n, r in self.fixed.items()]
                # bootloader is inside user-start.raw; reserved is reserved.raw.
                pieces += [(s, c, n) for n, s, c in w.STOCK
                           if n not in ("bootloader", "reserved", "cache", "data")]
                pieces.append((w.START["data"], end - w.START["data"], "data"))
                if size > end:
                    pieces.append((end, size - end, "gap-tail.raw"))
                at = 0
                for first, count, name in sorted(pieces):
                    self.assertEqual(first, at, f"hole or overlap before {name}")
                    at = first + count
                self.assertEqual(at, size)


class CaptureAndCompareBlocks(unittest.TestCase):
    def test_every_grab_line_matches_the_table(self):
        lines = w.grab_lines()
        self.assertEqual(len(lines), w.block("capture").count("grab ") , "a grab line was not understood")
        want = [(n, "mmcblk0", str(f), str(c)) for n, (f, c) in w.expected_ranges().items()]
        want += [("gap-tail.raw", "mmcblk0", '"$end"', "$((size - end))"),
                 ("boot0.raw", "mmcblk0boot0", "0", '"$boot"'),
                 ("boot1.raw", "mmcblk0boot1", "0", '"$boot"')]
        self.assertEqual(lines, want)

    def test_tail_is_taken_only_when_there_is_one(self):
        for name, verb in (("capture", "grab"), ("compare", "check")):
            lines = [x for x in w.block(name).splitlines() if "gap-tail" in x]
            self.assertEqual(len(lines), 1)
            self.assertTrue(lines[0].startswith(f'if [ "$size" -gt "$end" ]; then {verb} '), lines[0])

    def test_compare_block_expects_the_same_files_and_sizes(self):
        body = w.block("compare")
        got = dict(re.findall(r"(?m)^(?:check|sizes) (\S+) (\d+)$", body))
        self.assertEqual({n: int(c) for n, c in got.items()},
                         {n: c for n, (_, c) in w.expected_ranges().items()})
        self.assertIn('then check gap-tail.raw $((size - end)); fi\n', body)
        for boot in ("boot0", "boot1"):
            self.assertIn(f'\ncheck {boot}.raw "$boot"\n', body)

    def test_compare_block_covers_every_byte_of_reserved(self):
        """The strict pieces plus the three excused patterns are the whole file, once."""
        body = w.block("compare")
        pieces = [(int(o), int(n)) for o, n in re.findall(r'(?m)^piece "[^"]+" (\d+) (\d+)$', body)]
        self.assertEqual(pieces[1], w.KEY_AREA)
        self.assertEqual(pieces[0], (0, w.KEY_AREA[0]))
        loop = re.search(r"for p in ([\d ]+); do\n +cmp -s -i \$p -n (\d+) ", body)
        excused = [(int(p), int(loop[2])) for p in loop[1].split()]
        self.assertEqual(excused, [(p, w.PATTERN_LENGTH) for p in w.PATTERNS])
        at = 0
        for offset, length in sorted(pieces + excused):
            self.assertEqual(offset, at)
            at += length
        self.assertEqual(at, w.COUNT["reserved"] * w.SECTOR)

    def test_method_a_command_list(self):
        """The whole block, labels included: they say which partition goes to which file."""
        ranges = w.expected_ranges()
        gaps = sum(c for n, (_, c) in ranges.items() if n.startswith("gap-"))
        self.assertEqual(gaps * w.SECTOR, 128 << 20)

        def span(name):
            first, count = ranges[name]
            return f"0x{first:X}".ljust(7) + f" to 0x{first + count - 1:X}   -> {name} ({count * 512 >> 20} MiB)"

        pad = " " * 35
        self.assertEqual(w.block("method_a").splitlines(), [
            "mmc dev 1 0                      select the user area",
            "amlmmc key                       RAM flag; without it the read across the key area is refused",
            "mmc read 0x13000000 <lba> <n>    in chunks of at most 0x1000 sectors (2 MiB):",
            pad + span("user-start.raw"),
            pad + span("reserved.raw"),
            pad + "each gap in the table -> its own file (128 MiB in all),",
            pad + "and gap-tail.raw if there is a tail",
            "mmc dev 1 1                      select boot0",
            "mmc read 0x13000000 0 0x1000     -> boot0.raw (2 MiB); then 0x1000 more from 0x1000 if the part is 4 MiB",
            "mmc dev 1 2                      select boot1",
            "mmc read 0x13000000 0 0x1000     -> boot1.raw; same",
            "mmc dev 1 0                      always end on the user area",
        ])


class Prose(unittest.TestCase):
    """Numbers in the running text."""

    def test_stated_ranges(self):
        text = w.flat()
        env, key = w.START["env"], w.START["reserved"] + w.KEY_AREA[0] // w.SECTOR
        key_end = key + w.KEY_AREA[1] // w.SECTOR - 1
        for claim in (
            f"sectors 0 to {w.START['reserved'] - 1} (36 MiB)",
            f"64 MiB of the user area starting at sector {w.START['reserved']} (36 MiB)",
            f"Stock `data` ends at sector {w.END_LARGE}, or {w.END_SMALL} on devices",
            f"take {w.START['data']} plus the size in bytes of the backup's `data` file divided by 512",
            f"key area, sectors {key} to {key_end}",
            f"key area (sectors {key} to {key_end})",
            f"key area (bytes {w.KEY_AREA[0]:,} to {sum(w.KEY_AREA) - 1:,} of `reserved.raw`)",
            f"(sectors {env} to {env + w.COUNT['env'] - 1}, `{env:#x}` and `{w.COUNT['env']:#x}`;",
            f"from sector {env} (",
            f"`env.dump` at sector {env}",
            f"`reserved.raw` at sector {w.START['reserved']}",
            f"the other {w.COUNT['env'] * w.SECTOR - 65536:,} bytes would keep our bytes",
            "15 gaps, 128 MiB in all",
            "leaves 16 MiB empty after `reserved`",
            "about 545 KB/s, the roughly 232 MiB take",
            "the partition table at offset 0, the key area at 16 KiB (256 KiB long), "
            "eMMC test patterns at 3, 6 and 7 MiB",
            "in the three test patterns at 3, 6 and 7 MiB of `reserved` (128 KiB each",
            "look at bytes 16 KiB to 272 KiB of `reserved.raw`",
            "The first 16 KiB of the `reserved.raw` just read must be",
            "`cmp -n 16384 <restore folder>/reserved.raw <read-back folder>/reserved.raw`",
            "4 MiB: the whole file is `boot1`, sectors 1 to 4096.",
            "2 MiB: the whole file is the user area, sectors 1 to 4096.",
            "gives `bootloader` 4 MiB (sectors 0 to 8191), though flashing tools treat it as 2 MiB",
            "the 64 KiB from byte 512 of `user-start.raw` and of `boot0.raw` must be byte-identical to "
            "the 64 KiB from byte 512 of our `superbird-boot.bin`",
            "sectors 1 to 4096 of `user-start.raw`, byte for byte",
            "a user area of 7,733,248 sectors, which is exactly where stock `data` ends, so there is no tail",
            "**The key area reads as all zeros**, all 262,144 bytes.",
            "bytes 0 to 65535 of Terbium's `bootloader.dump`",
            "A difference in `env` after byte 65,536 is not explained.",
            "cut it to its first 2 MiB (`head -c 2097152`)",
            "`head -c 65536 bootloader.dump | git hash-object --stdin`",
            "### Which copy the ROM starts, and what EXT_CSD byte 179 says",
            "was read on their units with `boot0` selected: boot-enable 2.",
            "byte 226 is 16, the boot partition size in units of 128 KiB, which is the 2 MiB that Linux reports",
            "third number writes that byte**, any byte from 0 to 191",
            "The kernel can show all 512 bytes as hex digits",
            "uses RAM at `0x13000000` as a staging area",
            "our 2 MiB boot image is exactly 4096 sectors and fits both",
            "that `unbrick.bin` is 64,000,000 bytes and `stock-boot-partition.bin` 2,097,152, "
            f"that `mpt.bin` is at most {w.COUNT['reserved'] * 512:,}, and",
        ):
            with self.subTest(claim):
                self.assertIn(claim, text)
        gaps = [c for n, (_, c) in w.expected_ranges().items() if n.startswith("gap-")]
        self.assertEqual((len(gaps), sum(gaps) * w.SECTOR), (15, 128 << 20))
        total = sum(c for _, c in w.expected_ranges().values()) + 2 * w.BOOT_SIZES[0]
        self.assertEqual(total * w.SECTOR, 232 << 20)

    def test_byte_179_values(self):
        """Bits 5 to 3 are the boot-enable bits, 0 on the owner's unit; bits 2 to 0 say what
        is selected. Upstream's units had boot-enable 2, read with boot0 selected."""
        enabled = 0
        rows = w.table("Selected right now", "Whole byte")
        self.assertEqual([w.number(value) for _, value in rows], [enabled << 3 | access for access in (0, 1, 2)])
        for access, (what, _) in enumerate(rows):
            self.assertIn(f"`mmc dev 1 {access}`", what)
        self.assertIn("**This unit reads `0x00`**: nothing enabled, user area selected.", w.flat())
        self.assertNotIn("register does not decide it", w.flat())  # 0x00 shows only that the ROM needs no bit set
        self.assertIn(f"Upstream's `{2 << 3 | 1:#x}` (", w.flat())
        self.assertIn(f"byte 179 is characters {179 * 2 + 1} and {179 * 2 + 2} ", w.flat())
        self.assertEqual(16 * (128 << 10), w.BOOT_SIZES[0] * w.SECTOR)

    def test_this_unit_fits_the_stock_layout(self):
        """The sizes read from the owner's device are ones the layout already knows."""
        text = w.flat()
        self.assertIn("three numbers are 4096, 7733248 and 7733248.", text)
        self.assertEqual((w.BOOT_SIZES[0], w.END_LARGE), (4096, 7733248))
        self.assertIn("`boot0` and `boot1` are 4096 sectors (2 MiB) each, the user area is 7,733,248 sectors", text)
        # 19 files: no tail on this unit.
        self.assertEqual(len(w.expected_ranges()) + 2, 19)
        self.assertEqual(text.count("19 files"), 2)

    def test_sector_and_byte_pairs(self):
        """Every "N sectors (M MiB)", "N sectors, M bytes" and "N * 512" pair."""
        text = w.flat()
        n = r"((?:0x[\da-fA-F]+|\d[\d,]*))"
        exact = re.findall(n + r" sectors[,:(]? \(?(\d[\d,]*) bytes", text)
        self.assertGreaterEqual(len(exact), 1)
        for sectors, size in exact:
            self.assertEqual(w.number(sectors) * w.SECTOR, w.number(size), (sectors, size))
        rounded = re.findall(n + r" sectors[,:]? \((\d+(?:\.\d+)?) (MiB|GiB)", text)
        self.assertGreaterEqual(len(rounded), 3)
        for sectors, size, unit in rounded:
            real = w.number(sectors) * w.SECTOR / {"MiB": 1 << 20, "GiB": 1 << 30}[unit]
            digits = len(size.partition(".")[2])
            self.assertEqual(round(real, digits), float(size), (sectors, size, unit))
        boots = re.findall(r"(\d+) = (\d+) MiB\b", text)
        self.assertEqual([int(sectors) for sectors, _ in boots], list(w.BOOT_SIZES))
        for sectors, size in boots:
            self.assertEqual(int(sectors) * w.SECTOR, int(size) << 20)

    def test_factory_archive_targets(self):
        """Section 2 lists where the archive's files go; same partitions, same starts."""
        seen = {}
        for _, step, files, target, _ in w.table("#", "Step", "File", "Target (user area unless said)", "Size"):
            names = re.findall(r"`([\w-]+)\.(?:dump|bin)`", files)
            starts = [int(x) for x in re.findall(r"\b\d{5,}\b", target)]
            if starts:
                self.assertEqual(len(names), len(starts), files)
                seen.update(zip(names, starts))
        want = {n: s for n, s, _ in w.STOCK if n not in ("bootloader", "cache", "reserved")}
        want = {{"settings": "zero-settings", "data": "zero-data"}.get(n, n): s for n, s in want.items()}
        want["mpt"] = w.START["reserved"]
        self.assertEqual(seen, want)
        rows = {row[0]: row[1:4] for row in w.table("#", "Step", "File", "Target (user area unless said)", "Size")}
        self.assertEqual(rows["1"], ["writeUserArea", "`unbrick.bin`", "sector 0"])
        self.assertEqual(rows["18"], ["writeUserArea", "`stock-boot-partition.bin`", "sector 0"])
        self.assertEqual(rows["19"], ["writeBootPartition", "`stock-boot-partition.bin`", "`boot0`, sector 0"])
        self.assertEqual(rows["20"], ["writeBootPartition", "`stock-boot-partition.bin`", "`boot1`, sector 0"])
        rooms = 0
        for _, _, files, _, size in w.table("#", "Step", "File", "Target (user area unless said)", "Size"):
            room = re.match(r"room (\d+) MiB", size)
            if room:
                for name in re.findall(r"`(?:zero-)?([\w-]+)\.\w+`", files):
                    self.assertEqual(int(room[1]) << 20, w.COUNT[name] * w.SECTOR, name)
                    rooms += 1
        self.assertEqual(rooms, 12)

    def test_factory_archive_sizes(self):
        rows = re.findall(r"(?m)^  \| (`[^|]+) \| ([\d,]+) \|$", w.TEXT)
        seen = {n: w.number(size) for files, size in rows for n in re.findall(r"`([\w-]+)\.\w+`", files)}
        want = {n: c * w.SECTOR for n, _, c in w.STOCK
                if n not in ("bootloader", "cache", "reserved", "settings", "data")}
        want["zero-settings"] = w.COUNT["settings"] * w.SECTOR
        self.assertEqual(seen, want)
        self.assertIn(f"{w.COUNT['data'] * 512:,} or {w.DATA_SMALL * 512:,} bytes", w.flat())

    def test_no_big_number_is_unexplained(self):
        """Any number of five digits or more must follow from the layout or be listed here.

        This is what catches a digit changed by accident in a sentence no other test reads."""
        known = {2097152, 2096640, 4194304, 65536, 65535, 66047, 8192 * 512}
        for start, count in [(s, c) for _, s, c in w.STOCK] + list(w.expected_ranges().values()):
            known |= {start, count, start + count, start + count - 1, count * w.SECTOR}
        for end, count in ((w.END_LARGE, w.COUNT["data"]), (w.END_SMALL, w.DATA_SMALL)):
            known |= {end, count, count * w.SECTOR}
        known |= {w.COUNT["data"] - w.DATA_SMALL, w.COUNT["env"] * w.SECTOR - 65536}
        first_key = w.START["reserved"] + 32
        known |= {first_key, first_key + 511, 16384, 278527, 262144}
        edges = sorted([0, 16384, 278528, w.COUNT["reserved"] * 512]
                       + [e for p in w.PATTERNS for e in (p, p + w.PATTERN_LENGTH)])
        known |= set(edges) | {b - a for a, b in zip(edges, edges[1:])}
        known |= {
            64000000, 124999,  # unbrick.bin: bytes, and its last sector
            297850536,         # factory archive download, from Terbium's manifest
            7990784,           # flashthing-cli release file
            2793472,           # erase length in flashthing issue #5
            65267,             # differing bytes, check O
            8014613,           # a short commit that happens to be all digits
            10001000,          # the vendor's `lock` default
        }
        self.assertEqual(64000000 // 512 - 1, 124999)
        text = re.sub(r"https?://[^\s)]+|#L[\d-]+(?:, #L[\d-]+)*", " ", w.TEXT)
        text = re.sub(r"\b0x[\da-fA-F]+|\b(?=[\da-f]*[a-f])[\da-f]{7,}\b", " ", text)
        found = re.findall(r"(?<![\w,.])(\d{1,3}(?:,\d{3})+|\d{5,})(?![\w])", text)
        self.assertGreater(len(found), 100)
        odd = sorted({n for n in found if w.number(n) >= 10000 and w.number(n) not in known})
        self.assertEqual(odd, [], "not derived from the stock layout")


if __name__ == "__main__":
    unittest.main()

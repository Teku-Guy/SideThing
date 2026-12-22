"""The meta.json the owner would flash to get the raw areas back (section 6).

Field names were read in flashthing at 80146130826532482d703d8f351fb2aede0bf54a,
lib/src/config.rs: `FlashConfig` needs name, version (a string), description, steps and
metadataVersion; a step is {"type": ..., "value": ...}; `WriteUserAreaValue` is lba, data
and an optional sparse; `WriteBootPartitionValue` is hwpart (1 = boot0, 2 = boot1) and
data; a file is {"filePath": ...}. lib/src/lib.rs accepts metadataVersion 1 and 2.
Nothing there rejects unknown fields, so flashthing would ignore a misspelled optional
one without a word. That is why these tests compare the exact set of keys.
"""

import json
import re
import unittest

import wayback as w

FROM_BACKUP = {"env.dump": (w.START["env"], w.COUNT["env"])}


def no_repeats(pairs):
    keys = [k for k, _ in pairs]
    if len(keys) != len(set(keys)):
        raise ValueError(f"a key appears twice: {keys}")
    return dict(pairs)


class RestoreFolder(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meta = json.loads(w.block("restore"), object_pairs_hook=no_repeats)
        cls.steps = [(s["type"], s["value"]) for s in cls.meta["steps"]]
        cls.user = [(v["data"]["filePath"], v["lba"]) for t, v in cls.steps if t == "writeUserArea"]
        cls.boot = [(v["data"]["filePath"], v["hwpart"]) for t, v in cls.steps if t == "writeBootPartition"]

    def test_top_level_fields(self):
        self.assertEqual(set(self.meta), {"metadataVersion", "name", "version", "description", "steps"})
        self.assertIn(self.meta["metadataVersion"], (1, 2))
        for key in ("name", "version", "description"):
            self.assertIsInstance(self.meta[key], str)

    def test_only_the_two_raw_write_steps_with_exact_fields(self):
        fields = {"writeUserArea": ("lba", int), "writeBootPartition": ("hwpart", int)}
        for step in self.meta["steps"]:
            with self.subTest(step):
                self.assertEqual(set(step), {"type", "value"})
                self.assertIn(step["type"], fields)
                key, kind = fields[step["type"]]
                # The exact set also rules out `sparse`, true or false.
                self.assertEqual(set(step["value"]), {key, "data"})
                self.assertIs(type(step["value"][key]), kind)
                self.assertEqual(set(step["value"]["data"]), {"filePath"})
                self.assertRegex(step["value"]["data"]["filePath"], r"^[\w.-]+$")

    def test_each_file_goes_back_where_it_came_from(self):
        ranges = {**w.expected_ranges(), **FROM_BACKUP}
        self.assertEqual(self.user, [(n, ranges[n][0]) for n in ("user-start.raw", "reserved.raw", "env.dump")])

    def test_boot_partitions_and_order(self):
        self.assertEqual(self.boot, [("boot0.raw", 1), ("boot1.raw", 2)])
        self.assertEqual(self.steps[-1][1]["data"]["filePath"], "boot1.raw", "boot1 must be last")

    def test_every_file_has_a_source(self):
        captured = {line[0] for line in w.grab_lines()}
        for name, _ in self.user + self.boot:
            if name in captured:
                continue
            self.assertIn(name, FROM_BACKUP)
            self.assertIn(f"`{name}` is the one from the backup", w.flat())

    def test_steps_do_not_overlap(self):
        ranges = {**w.expected_ranges(), **FROM_BACKUP}
        spans = sorted((lba, lba + ranges[name][1]) for name, lba in self.user)
        for (_, end), (start, _) in zip(spans, spans[1:]):
            self.assertLessEqual(end, start)

    def test_step_table_agrees_with_the_json(self):
        rows = w.table("Step", "File", "Target", "Sectors", "Bytes")
        ranges = {**w.expected_ranges(), **FROM_BACKUP}
        want = [[str(i), f"`{n}`", "user area", f"{lba} to {lba + ranges[n][1] - 1}", f"{ranges[n][1] * 512:,}"]
                for i, (n, lba) in enumerate(self.user, 1)]
        want += [["4", "`boot0.raw`", "`boot0`", "0 to 4095, or 0 to 8191 on a 4 MiB part",
                  "2,097,152 or 4,194,304"],
                 ["5", "`boot1.raw`", "`boot1`", "the same", "the same"]]
        self.assertEqual(rows, want)

    def test_other_lists_of_the_files_agree(self):
        """The checklist and the route table name the same five files."""
        files = [n for n, _ in self.user + self.boot]
        for pattern in (r"owner's own (`user-start\.raw`.*?)\. Untested",
                        r"the restore folder below: the owner's (.*?) \|"):
            found = re.search(pattern, w.flat())
            self.assertIsNotNone(found, pattern)
            self.assertEqual(re.findall(r"`([\w.-]+)`", found[1]), files)


class Statements(unittest.TestCase):
    """Sentences a person acts on, word for word."""

    def test_our_archive_has_exactly_these_four_steps(self):
        self.assertIn(
            "It must hold exactly these four steps and nothing else: `bulkcmd` `amlmmc key`; "
            "`writeBootPartition` hwpart 1 `superbird-boot.bin`; `writeBootPartition` hwpart 2 "
            "`superbird-boot.bin`; `writeUserArea` lba 0 `superbird.wic`. Set `\"sparse\": false` on the "
            "`.wic` step. Any other step, such as a fifth `writeUserArea` for `bandaid.ext4`, means the "
            "build changed: stop and re-read section 4.", w.flat())
        self.assertIn(
            "four steps, `bulkcmd` `amlmmc key`, `writeBootPartition` hwpart 1 and hwpart 2 with "
            "`superbird-boot.bin`, and `writeUserArea` lba 0 with `superbird.wic` and `sparse` on.", w.flat())
        self.assertNotRegex(w.flat(), r'`"sparse": true`')

    def test_other_statements(self):
        for claim in (
            "If `bootloader.dump` is ever written to the user area by hand, it goes to sector 1, never 0:",
            # The ROM's order, and its strength: documented, not observed.
            '"If not found it checks the boot0 partition, then the boot1 partition"',
            "**This is documented upstream, not observed on this unit**",
            "**That order is documented upstream, not observed on this unit** `(guess)`.",
            "**Record the value of byte 179; it is not a stop condition.**",
            "**If either differs, stop and do not flash:**",
            "A different first stage there is expected on this unit; it is written down and is not a stop.",
            "**`boot1.raw` from method B is now the only copy of that `boot1` bootloader.**",
            "**On this unit they differ, so do not run it that way:**",
            "**A blank key area stays a decision point until method A has read it too.**",
            "**Method A has not been run.**",
            "**Do not instead drop the archive's last three steps and write only the boot partitions.**",
            "6. **Never run yet, and it needs the owner at the device.**",
            "It must refuse unless the device starts in ROM USB mode, and unless the file equals bytes 512 to "
            "66047 of our boot file.",
            "Copy it off the PC now; `boot1.raw` exists nowhere else.",
            "**If the documented order is wrong** `(guess)`. After step 4 the user area has no first stage, so "
            "every start needs the ROM to go on to a boot partition. If it does not, our image never starts and "
            "flashing it again will not help.",
            "If a complete flash of our archive still gives a black screen, do not repeat it: run (e1), then (e2)",
            "No fallback with byte 179 at `0x00` has been published.",
            "whether the ROM would obey them if set is not known `(guess)`",
            "**Is it possible without fastboot? Yes, by the source.**",
            "If they are equal there is no tail. If `<size>` is larger, save the rest as `gap-tail.raw` with "
            "both methods. If `<size>` is smaller, something is wrong: stop.",
            "`hwpart` (1 for `boot0`, 2 for `boot1`)",
            "Do the read-back first, then (e2).",
            "`env.dump` is the one from the backup; the other four are the ones in `raw-method-b`, once "
            "method A has agreed with them (section 1).",
        ):
            with self.subTest(claim):
                self.assertIn(claim, w.flat())

    def test_a_failed_capture_is_never_a_source(self):
        self.assertEqual(re.findall(r"`[^`]*raw-method-b-failed[^`]*`|raw-method-b-failed", w.flat()),
                         ["`mv raw-method-b raw-method-b-failed`"])


class GapsFolder(unittest.TestCase):
    """The document describes the optional second folder in words and gives no JSON. These
    check the words, and that a folder built by them fits beside the first one."""

    def test_rule_is_stated(self):
        text = w.flat()
        self.assertIn("one `writeUserArea` step per file with `lba` set to its first sector (decimal) "
                      "from the table in section 1", text)
        self.assertIn("`gap-tail.raw` included if there is one, in a second folder", text)

    def test_both_folders_and_the_backup_put_back_every_sector(self):
        spans = [(f, f + c) for f, c in w.expected_ranges().values()]
        spans += [(s, s + c) for n, s, c in w.STOCK if n not in ("bootloader", "reserved", "cache")]
        at = 0
        for start, end in sorted(spans):
            self.assertEqual(start, at)
            at = end
        self.assertEqual(at, w.END_LARGE)


if __name__ == "__main__":
    unittest.main()

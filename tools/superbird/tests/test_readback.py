"""compare_captures.py --readback: the restore folder against what was read back after (e1)."""

import os
import shutil
import unittest

import fixtures
from fixtures import B, ToolTestCase, run, world

import compare_captures
import make_restore_folder
import superbird_layout as layout
from test_compare_captures import KEY_FIRST, KEY_LAST, PATTERNS


class ReadbackTest(ToolTestCase):
    """The read-back after (e1): restore folder against what was read from the device."""

    def setUp(self):
        super().setUp()
        source = world()
        a, b = self.pair()
        env = self.write("env.dump", source.env)
        self.restore = self.path("restore")
        status, out = run(make_restore_folder, [b, self.restore, "--cross-check", a, "--env-dump", env,
                                                "--env-dump-sha256", layout.sha256_file(env)] + source.size_args())  # fmt: skip
        self.assertEqual(status, 0, out)
        self.readback = self.path("read-back")
        os.mkdir(self.readback)
        for name in ("user-start.raw", "reserved.raw", "boot0.raw", "boot1.raw"):
            shutil.copyfile(os.path.join(self.restore, name), os.path.join(self.readback, name))
        shutil.copyfile(env, os.path.join(self.readback, "env.raw"))
        fixtures.rehash(self.readback)

    def compare_readback(self, boot=4096):
        return run(compare_captures, ["--readback", self.restore, self.readback, "--boot-sectors", boot])

    def differ(self, name, offset):
        self.change(self.readback, name, offset)
        return self.compare_readback()

    def test_identical_read_back(self):
        status, out = self.compare_readback()
        self.assertEqual(status, 0, out)
        self.assertIn("OK: THE READ-BACK MATCHES THE RESTORE FOLDER", out)
        self.assertIn("partition table: read back identical", out)
        self.assertIn("env.dump: read back the same (16384 sectors)", out)
        self.assertNotIn("STOP", out)

    def test_changed_partition_table_stops_before_e2(self):
        result = self.differ("reserved.raw", B(32) - 1)
        self.assertStop(result, "The partition table read back is NOT the one in the restore folder. Do not run (e2).", "STOP: do not run (e2)")

    def test_changed_table_entry_is_listed(self):
        entries = layout.stock_mpt_entries(fixtures.STOCK_END)
        entries[3] = entries[3]._replace(offset_bytes=0)
        fixtures.put(os.path.join(self.readback, "reserved.raw"), 0, layout.build_mpt(entries))
        fixtures.rehash(self.readback)
        self.assertStop(self.compare_readback(), "Do not run (e2)", "partition table entry 3 differs")

    def test_test_patterns_are_explained(self):
        result = self.differ("reserved.raw", B(PATTERNS[1]))
        self.assertDecision(result, "test pattern at 6 MiB", "partition table: read back identical")

    def test_first_64_kib_of_env_is_explained(self):
        for offset in (0, B(128) - 1):
            result = self.differ("env.raw", offset)
            self.assertDecision(result, "env.dump: first 64 KiB", "(e2) writes it again")
            self.assertNotIn("STOP", result[1])

    def test_env_after_64_kib_is_not_explained(self):
        self.assertStop(self.differ("env.raw", B(128)), "env.dump: after the first 64 KiB", "Nothing in the specification explains")

    def test_key_area_and_everything_else_stop(self):
        for name, offset, needle in (
            ("reserved.raw", B(KEY_FIRST), "key area"),
            ("reserved.raw", B(KEY_LAST + 1), "Nothing in the specification explains"),
            ("user-start.raw", 0, "user-start.raw: sector 0"),
            ("boot0.raw", B(1), "boot0.raw: first stage"),
            ("boot1.raw", B(4096) - 1, "boot1.raw: signed bundle"),
        ):
            with self.subTest(name=name, offset=offset):
                self.assertStop(self.differ(name, offset), needle, "STOP: do not run (e2)")
                self.change(self.readback, name, offset)  # put it back

    def test_first_sector_of_a_user_area_file_is_not_taken_for_env(self):
        result = self.differ("user-start.raw", 5)
        self.assertStop(result, "user-start.raw: sector 0")

    def test_read_back_folder_must_verify(self):
        fixtures.poke(os.path.join(self.readback, "boot1.raw"), 0)
        self.assertStop(self.compare_readback(), "boot1.raw does not match its hash")

    def test_read_back_folder_must_be_complete_and_nothing_more(self):
        os.remove(os.path.join(self.readback, "env.raw"))
        fixtures.rehash(self.readback)
        self.assertStop(self.compare_readback(), "env.raw is missing")
        self.write(os.path.join("read-back", "env.raw"), world().env)
        self.write(os.path.join("read-back", "gap-before-env.raw"), b"x")
        fixtures.rehash(self.readback)
        self.assertStop(self.compare_readback(), "unexpected entry gap-before-env.raw")

    def test_restore_folder_must_pass_its_own_check(self):
        fixtures.poke(os.path.join(self.restore, "reserved.raw"), B(40))
        for folder in (self.readback,):
            fixtures.poke(os.path.join(folder, "reserved.raw"), B(40))
            fixtures.rehash(folder)
        self.assertStop(self.compare_readback(), "restore folder: ", "reserved.raw does not match its hash")

    def test_wrong_boot_size(self):
        self.assertStop(self.compare_readback(boot=8192), "restore folder: ")
        status, out = self.compare_readback(boot=1000)
        self.assertEqual(status, 2, out)

    def test_a_read_back_that_is_a_link_to_the_restore_folder(self):
        os.remove(os.path.join(self.readback, "boot0.raw"))
        try:
            os.link(os.path.join(self.restore, "boot0.raw"), os.path.join(self.readback, "boot0.raw"))
        except OSError:
            self.skipTest("this file system has no hard links")
        os.remove(os.path.join(self.readback, "env.raw"))
        os.link(os.path.join(self.restore, "env.dump"), os.path.join(self.readback, "env.raw"))
        result = self.compare_readback()
        self.assertStop(result, "boot0.raw is one and the same file", "env.raw is one and the same file")

    def test_same_folder(self):
        result = run(compare_captures, ["--readback", self.restore, self.restore, "--boot-sectors", 4096])
        self.assertStop(result, "same folder")


if __name__ == "__main__":
    unittest.main()

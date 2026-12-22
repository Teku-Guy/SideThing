"""Opt-in: run the PC-only tools against a real capture that is on this PC. Skipped otherwise.

Nothing real is in the repo, and this test puts nothing there. It reads the folders named by
three environment variables, works in a temporary folder outside the repo, and removes it:

    SUPERBIRD_REAL_CAPTURE   a capture folder (for example method B's), with its SHA256SUMS
    SUPERBIRD_REAL_BACKUP    the backup folder that holds bootloader.dump and env.dump
    SUPERBIRD_REAL_SIZES     boot,user,end in sectors, for example 4096,7733248,7733248
    SUPERBIRD_REAL_EXT_CSD_179  optional: EXT_CSD byte 179 as read from the device, for example 0x00.
                             Without it a boot1 that differs from the boot file needs a decision.
    SUPERBIRD_REAL_BOOT_BIN  optional: the build's superbird-boot.bin. Without it a stand-in is
                             made from bootloader.dump, so the boot file's own check proves nothing.

It never changes the folders it reads. The second capture the tools ask for is a plain copy of the
first, so "the two captures agree" proves nothing here either: what this test shows is that the
tools read real files, that the stock table is the real one byte for byte, and that a restore
folder can be built from them and passes its check.

    python -m unittest discover -s tools/superbird/tests -p test_real_capture.py -v
"""

import os
import shutil
import tempfile
import unittest

import fixtures  # noqa: F401  (puts tools/superbird on the path)
from fixtures import run

import compare_captures
import make_restore_folder
import superbird_layout as layout

CAPTURE = os.environ.get("SUPERBIRD_REAL_CAPTURE")
BACKUP = os.environ.get("SUPERBIRD_REAL_BACKUP")
SIZES = os.environ.get("SUPERBIRD_REAL_SIZES")
BOOT_BIN = os.environ.get("SUPERBIRD_REAL_BOOT_BIN")
EXT_CSD = os.environ.get("SUPERBIRD_REAL_EXT_CSD_179")
REPO = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))


@unittest.skipUnless(CAPTURE and BACKUP and SIZES, "no real capture named (SUPERBIRD_REAL_CAPTURE, _BACKUP, _SIZES)")
class RealCaptureTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.boot, cls.user, cls.end = (int(n) for n in SIZES.split(","))
        cls.spec = layout.CaptureSpec(cls.boot, cls.user, cls.end)
        cls.tmp = tempfile.mkdtemp(prefix="superbird-real-")
        cls.addClassCleanup(shutil.rmtree, cls.tmp, True)
        assert not os.path.realpath(cls.tmp).startswith(REPO + os.sep), "the temporary folder is inside the repo"
        cls.before = cls.snapshot()
        cls.copy = os.path.join(cls.tmp, "copy-of-the-capture")
        shutil.copytree(CAPTURE, cls.copy)
        cls.dump = os.path.join(BACKUP, "bootloader.dump")
        cls.env = os.path.join(BACKUP, "env.dump")
        cls.boot_bin = BOOT_BIN
        if not cls.boot_bin:  # a stand-in: the dump's bytes one sector further on, as a boot file has them
            cls.boot_bin = os.path.join(cls.tmp, "stand-in-boot.bin")
            with open(cls.dump, "rb") as source, open(cls.boot_bin, "wb") as target:
                target.write(b"\0" * 512 + source.read()[:-512])
        cls.sizes = ["--boot-sectors", cls.boot, "--user-sectors", cls.user, "--end-sectors", cls.end]

    @staticmethod
    def snapshot():
        """Names, sizes and modification times of everything this test reads."""
        seen = {}
        for folder in (CAPTURE, BACKUP):
            for name in sorted(os.listdir(folder)):
                info = os.stat(os.path.join(folder, name))
                seen[(folder, name)] = (info.st_size, info.st_mtime_ns)
        return seen

    def tearDown(self):
        self.assertEqual(self.snapshot(), self.before, "a folder that is only read was changed")

    def test_1_the_folder_verifies_and_the_table_is_the_stock_one_byte_for_byte(self):
        sizes = {spec.name: spec.sectors * 512 for spec in self.spec.expected_files()}
        problems, hashes = layout.verify_folder(CAPTURE, sizes)
        self.assertEqual(problems, [])
        self.assertEqual(sorted(hashes), sorted(sizes))
        with open(os.path.join(CAPTURE, "reserved.raw"), "rb") as handle:
            raw = handle.read(layout.MPT_BYTES)
        table = layout.parse_mpt(raw)
        self.assertEqual(table.checksum, table.computed)
        self.assertEqual(layout.mpt_against_stock(table, self.end), [])
        self.assertEqual(raw == layout.build_mpt(layout.stock_mpt_entries(self.end)), True, "the table bytes differ from the stock table")

    def test_2_compare_does_not_stop(self):
        first_stage = ["--bootloader-dump", self.dump, "--boot-bin", self.boot_bin] + (["--ext-csd-179", EXT_CSD] if EXT_CSD else [])
        status, out = run(compare_captures, [self.copy, CAPTURE] + self.sizes + first_stage)
        lines = [line for line in out.splitlines() if line.startswith(("STOP", "DECISION", "RECORDED", "first stage", "bundle", "bootloader.dump", "OK", "NOT A PASS"))]
        self.assertIn(status, (compare_captures.EXIT_MATCH, compare_captures.EXIT_DECISION), "\n".join(lines))
        self.assertNotIn("STOP", out)
        self.assertIn("first stage in the user area (sector 1): same as bootloader.dump and the boot file", out)
        self.assertIn("first stage in boot0: same as bootloader.dump and the boot file", out)
        print("\n" + "\n".join(line.replace(self.tmp, "<tmp>") for line in lines))

    def test_3_a_restore_folder_is_built_and_passes_its_check(self):
        out_folder, gaps = os.path.join(self.tmp, "restore"), os.path.join(self.tmp, "restore-gaps")
        digest = layout.sha256_file(self.env)
        accept = [x for kind in make_restore_folder.ACCEPT_KINDS for x in ("--accept", kind)]
        status, out = run(make_restore_folder, [CAPTURE, out_folder, "--cross-check", self.copy, "--gaps-out", gaps,
                                                "--env-dump", self.env, "--env-dump-sha256", digest] + accept + self.sizes)  # fmt: skip
        self.assertEqual(status, 0, out)
        for name in ("user-start.raw", "reserved.raw", "boot0.raw", "boot1.raw"):
            self.assertIsNone(layout.compare_span(os.path.join(out_folder, name), 0, os.path.join(CAPTURE, name), 0, os.path.getsize(os.path.join(CAPTURE, name))), name)
        self.assertIsNone(layout.compare_span(os.path.join(out_folder, "env.dump"), 0, self.env, 0, os.path.getsize(self.env)))
        status, out = run(make_restore_folder, ["--check", out_folder, "--boot-sectors", self.boot, "--capture", CAPTURE, "--env-dump-sha256", digest])
        self.assertEqual(status, 0, out)
        self.assertIn("CHECK PASSED", out)
        self.assertIn("boot0.raw -> boot0 (hwpart 1), sectors 0 to %d" % (self.boot - 1), out)
        self.assertIn("boot1.raw -> boot1 (hwpart 2), sectors 0 to %d" % (self.boot - 1), out)
        print("\n" + "\n".join(line.replace(self.tmp, "<tmp>") for line in out.splitlines()))
        status, out = run(make_restore_folder, ["--check-gaps", gaps, "--user-sectors", self.user, "--end-sectors", self.end])
        self.assertEqual(status, 0, out)
        self.assertEqual(out.count(" -> user area"), 15 + (1 if self.user > self.end else 0))
        self.assertEqual("gap-tail.raw" in out, self.user > self.end)
        # a read-back that returns exactly what was restored is a match
        back = os.path.join(self.tmp, "read-back")
        os.mkdir(back)
        for name in ("user-start.raw", "reserved.raw", "boot0.raw", "boot1.raw"):
            shutil.copyfile(os.path.join(CAPTURE, name), os.path.join(back, name))
        shutil.copyfile(self.env, os.path.join(back, compare_captures.READBACK_ENV_NAME))
        layout.write_manifest(back, sorted(os.listdir(back)))
        status, out = run(compare_captures, ["--readback", out_folder, back, "--boot-sectors", self.boot])
        self.assertEqual(status, 0, out)


if __name__ == "__main__":
    unittest.main()

"""One run at the real sector size, 512 bytes, so the size arithmetic is proven once.

The files are created at their real lengths (about 232 MiB a capture) and are zeros but
for a few bytes, so this is slow only by the time it takes to hash them.
"""

import os

import fixtures
from fixtures import ToolTestCase, run

import compare_captures
import make_restore_folder
import superbird_layout as layout
from test_make_restore_folder import SPEC_E1_META

# Bytes, from the table in docs/research/yocto-way-back.md, section 1.
REAL_BYTES = {
    "user-start.raw": 37748736,
    "reserved.raw": 67108864,
    "gap-before-env.raw": 16777216,
    "gap-before-data.raw": 8388608,
    "gap-tail.raw": 512 * 2048,
    "boot0.raw": 4194304,
    "boot1.raw": 4194304,
}
STAGE = bytes(range(256)) * 256  # 64 KiB that is not zeros


class RealSizeTest(ToolTestCase):
    sector_bytes = 512

    def make_capture(self, name, spec):
        folder = self.path(name)
        os.mkdir(folder)
        for file_spec in spec.expected_files():
            with open(os.path.join(folder, file_spec.name), "wb") as handle:
                handle.truncate(file_spec.sectors * 512)
                if file_spec.name == "reserved.raw":
                    handle.write(layout.build_mpt(layout.stock_mpt_entries(spec.end_sectors)))
                    handle.seek(16384)
                    handle.write(b"key")
                elif file_spec.name != "gap-tail.raw" and not file_spec.name.startswith("gap-"):
                    handle.seek(512)
                    handle.write(STAGE)  # user-start, boot0, boot1: the first stage at byte 512
                    handle.write(STAGE[:1024])  # and a bundle that holds something
        fixtures.rehash(folder)
        return folder

    def test_compare_build_and_check_at_real_sizes(self):
        self.assertEqual(layout.SECTOR_BYTES, 512)
        spec = layout.CaptureSpec(8192, fixtures.STOCK_END + 2048, fixtures.STOCK_END)
        a, b = self.make_capture("raw-method-a", spec), self.make_capture("raw-method-b", spec)
        for name, size in REAL_BYTES.items():
            self.assertEqual(os.path.getsize(os.path.join(a, name)), size, name)
        self.assertEqual(sum(os.path.getsize(os.path.join(a, n)) for n in os.listdir(a) if n.endswith(".raw")),
                         (36 + 64 + 128 + 1 + 4 + 4) * 1024 * 1024)  # fmt: skip
        dump = self.write("bootloader.dump", STAGE + STAGE[:1024] + b"\0" * (2097152 - len(STAGE) - 1024))
        boot_bin = self.write("superbird-boot.bin", b"\0" * 512 + STAGE + b"\x01" * (2097152 - 512 - len(STAGE)))
        sizes = ["--boot-sectors", 8192, "--user-sectors", spec.user_sectors, "--end-sectors", spec.end_sectors]
        first_stage = ["--bootloader-dump", dump, "--boot-bin", boot_bin]

        status, out = run(compare_captures, [a, b] + sizes + first_stage)
        self.assertEqual(status, 0, out)
        self.assertIn("OK: BOTH CAPTURES AGREE AND THE FIRST STAGE IS CHECKED", out)
        self.assertIn("bootloader.dump matches boot1", out)
        self.assertIn("17 data       first sector  3256496,  4476752 sectors", out)

        # one byte, the last of the key area: bytes 16,384 to 278,527 of reserved.raw
        fixtures.poke(os.path.join(a, "reserved.raw"), 278527)
        fixtures.rehash(a)
        status, out = run(compare_captures, [a, b] + sizes + first_stage)
        self.assertEqual(status, 1, out)
        self.assertIn("key area: 1 byte(s) differ, first at byte 278527, last at byte 278527 (this area is bytes 16384 to 278527", out)
        fixtures.poke(os.path.join(a, "reserved.raw"), 278527)
        fixtures.poke(os.path.join(a, "reserved.raw"), 7 * 1024 * 1024 + 131071)  # last byte of the pattern at 7 MiB
        fixtures.rehash(a)
        status, out = run(compare_captures, [a, b] + sizes + first_stage)
        self.assertEqual(status, 3, out)
        self.assertIn("test pattern at 7 MiB (random): 1 byte(s) differ, first at byte 7471103", out)

        env = self.write("env.dump", b"env" + b"\0" * (8388608 - 3))
        restore, gaps = self.path("restore"), self.path("gaps")
        status, out = run(make_restore_folder, [b, restore, "--cross-check", a, "--gaps-out", gaps, "--env-dump", env,
                                                "--env-dump-sha256", layout.sha256_file(env), "--accept", "test-pattern"] + sizes)  # fmt: skip
        self.assertEqual(status, 0, out)
        self.assertEqual(fixtures.read(os.path.join(restore, "meta.json")), SPEC_E1_META.encode())
        want = {"user-start.raw": 37748736, "reserved.raw": 67108864, "env.dump": 8388608, "boot0.raw": 4194304, "boot1.raw": 4194304}
        for name, size in want.items():
            self.assertEqual(os.path.getsize(os.path.join(restore, name)), size)
        status, out = run(make_restore_folder, ["--check", restore, "--boot-sectors", 8192, "--capture", b])
        self.assertEqual(status, 0, out)
        self.assertIn("step 3: writeUserArea env.dump -> user area, sectors 237568 to 253951 (16384 sectors, 8.00 MiB)", out)
        self.assertIn("step 4: writeBootPartition boot0.raw -> boot0 (hwpart 1), sectors 0 to 8191 (8192 sectors, 4.00 MiB)", out)
        status, out = run(make_restore_folder, ["--check-gaps", gaps, "--user-sectors", spec.user_sectors, "--end-sectors", spec.end_sectors])
        self.assertEqual(status, 0, out)
        self.assertIn("step 16: writeUserArea gap-tail.raw -> user area, sectors 7733248 to 7735295 (2048 sectors, 1.00 MiB)", out)
        # an env.dump one sector short is refused at the real size too
        short = self.write("short.dump", b"\0" * (8388608 - 512))
        status, out = run(make_restore_folder, [b, self.path("r2"), "--cross-check", a, "--env-dump", short,
                                                "--env-dump-sha256", layout.sha256_file(short), "--accept", "test-pattern"] + sizes)  # fmt: skip
        self.assertEqual(status, 1, out)
        self.assertIn("env.dump is 8388096 bytes, the env partition is 8388608", out)

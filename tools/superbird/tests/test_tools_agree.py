"""raw_capture.py and the PC-only tools were written separately. These tests make them agree.

raw_capture.py and superbird_layout.py each write the stock partition table down on their own,
and each derives the capture's files from it. The first class compares the two. The second
runs a capture against the fake device and hands the folder to compare_captures.py and
make_restore_folder.py, at the real sector size, so a difference in a file name, a size or the
SHA256SUMS format shows up here and not on the owner's PC.
"""
import hashlib
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

import compare_captures  # noqa: E402
import make_restore_folder  # noqa: E402
import raw_capture as rc  # noqa: E402
import superbird_layout as layout  # noqa: E402
from fake_device import FakeCarThing, FakeEmmc  # noqa: E402
from fixtures import run  # noqa: E402

AREA_HWPART = {'user': rc.USER, 'boot0': rc.BOOT0, 'boot1': rc.BOOT1}
BOOT, END = 4096, 7733248


class TablesAndFileLists(unittest.TestCase):
    def test_the_two_stock_tables_are_equal_entry_by_entry(self):
        self.assertEqual(len(rc.STOCK_PARTITIONS), len(layout.STOCK_PARTITIONS))
        for ours, theirs in zip(rc.STOCK_PARTITIONS, layout.STOCK_PARTITIONS):
            self.assertEqual(tuple(ours), tuple(theirs)[:4])      # the PC tools also know each entry's flags
        self.assertEqual(rc.DATA_ENDS, layout.stock_ends())
        self.assertEqual(rc.BOOT_SIZES, layout.BOOT_SECTOR_CHOICES)
        self.assertEqual(rc.SECTOR, layout.SECTOR_BYTES)

    def test_a_full_capture_is_the_file_list_the_pc_tools_expect(self):
        for boot in layout.BOOT_SECTOR_CHOICES:
            for end in layout.stock_ends():
                for size in (end, end + 1, end + 5000):
                    spec = layout.CaptureSpec(boot, size, end)
                    theirs = [(f.name, AREA_HWPART[f.area], f.first, f.sectors) for f in spec.expected_files()]
                    self.assertEqual([tuple(a) for a in rc.choose_areas(boot, end, size)], theirs, (boot, end, size))

    def test_the_read_back_is_the_file_list_compare_captures_expects(self):
        names = ['user-start.raw', 'reserved.raw', compare_captures.READBACK_ENV_NAME, 'boot0.raw', 'boot1.raw']
        ours = rc.choose_areas(BOOT, END, END, names)
        self.assertEqual([a.name for a in ours], names)
        env = layout.env_spec()
        self.assertEqual([(a.first, a.sectors) for a in ours if a.name == 'env.raw'], [(env.first, env.sectors)])
        self.assertEqual(layout.BOOT_HWPART, {'boot0.raw': rc.BOOT0, 'boot1.raw': rc.BOOT1})
        key = next(r for r in layout.reserved_regions() if r.kind == layout.KIND_KEY)
        reserved = layout.reserved_spec()
        self.assertEqual((rc.KEY_FIRST, rc.KEY_LAST),
                         (reserved.first + key.first, reserved.first + key.first + key.sectors - 1))

    def test_both_refuse_the_same_numbers(self):
        for boot, end, size in ((2048, END, END), (4096, END - 1, END), (4096, END, END - 1), (8192, 0, END)):
            with self.assertRaises(rc.UsageError):
                rc.choose_areas(boot, end, size)
            with self.assertRaises(layout.LayoutError):
                layout.CaptureSpec(boot, size, end)


def stock_like_emmc(key_byte=None):
    """A fake eMMC that looks stock where the PC tools look: the partition table at the start of
    `reserved`, both boot partitions and the start of the user area holding one image, zeros in
    the gaps. Nothing here is device data."""
    zeros = [(0, 4096, 73728 - 4096), (0, 73728 + 20480, 131072 - 20480)]
    zeros += [(0, a.first, a.sectors) for a in rc.choose_areas(BOOT, END, END) if a.name.startswith('gap-')]
    emmc = FakeEmmc(END, BOOT, zeros, same_boot=True)
    image = emmc.read(1, 0, BOOT)
    table = layout.build_mpt(layout.stock_mpt_entries(END))
    table += bytes(-len(table) % 512)
    for at in range(0, BOOT * 512, 512):
        emmc.patches[(0, at // 512)] = image[at:at + 512]
    for at in range(0, len(table), 512):
        emmc.patches[(0, 73728 + at // 512)] = table[at:at + 512]
    if key_byte is not None:                       # one byte inside the key area, sector 73760 on
        sector = bytearray(emmc.read(0, rc.KEY_FIRST + 7, 1))
        sector[100] ^= key_byte
        emmc.patches[(0, rc.KEY_FIRST + 7)] = bytes(sector)
    return emmc


class EndToEnd(unittest.TestCase):
    """One capture set, made once, at the real sector size (about 232 MiB a capture)."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix='superbird-agree-')
        cls.addClassCleanup(shutil.rmtree, cls.tmp, True)
        cls.emmc = stock_like_emmc()
        cls.first = cls.capture('raw-method-b', cls.emmc)          # stands in for the other method's folder
        cls.second = cls.capture('raw-method-a', cls.emmc)
        dump = cls.emmc.read(0, 1, 4096)                           # 2 MiB part: a copy of the user area from sector 1
        cls.dump = cls.write('bootloader.dump', dump)
        cls.boot_bin = cls.write('superbird-boot.bin', bytes(512) + dump[:65536] + b'\x01' * (2097152 - 512 - 65536))
        cls.env_bytes = cls.emmc.read(0, 237568, 16384)
        cls.env = cls.write('env.dump', cls.env_bytes)
        cls.sizes = ['--boot-sectors', BOOT, '--user-sectors', END, '--end-sectors', END]
        cls.stage = ['--bootloader-dump', cls.dump, '--boot-bin', cls.boot_bin, '--boot-selection', 'boot1']

    @classmethod
    def write(cls, name, data):
        path = os.path.join(cls.tmp, name)
        with open(path, 'wb') as handle:
            handle.write(data)
        return path

    @classmethod
    def capture(cls, name, emmc, *extra):
        folder = os.path.join(cls.tmp, name)
        lines = []
        code = rc.main(['--boot', str(BOOT), '--end', str(END), '--size', str(END), *extra, folder],
                       open_device=lambda: FakeCarThing(emmc), say=lines.append)
        assert code == 0, '\n'.join(lines)
        return folder

    def test_the_folder_passes_the_pc_tools_own_verification(self):
        spec = layout.CaptureSpec(BOOT, END, END)
        sizes = {f.name: f.sectors * layout.SECTOR_BYTES for f in spec.expected_files()}
        problems, hashes = layout.verify_folder(self.second, sizes)
        self.assertEqual(problems, [])
        self.assertEqual(sorted(hashes), sorted(sizes))
        self.assertEqual(layout.read_manifest(self.second), hashes)
        with open(os.path.join(self.second, 'reserved.raw'), 'rb') as handle:
            self.assertEqual(hashes['reserved.raw'], hashlib.sha256(handle.read()).hexdigest())
        # and the manifest is byte for byte what the PC tools would write themselves
        with open(os.path.join(self.second, layout.MANIFEST_NAME), 'rb') as handle:
            ours = handle.read()
        copy = os.path.join(self.tmp, 'manifest-copy')
        os.mkdir(copy)
        for name in sizes:
            os.link(os.path.join(self.second, name), os.path.join(copy, name))
        layout.write_manifest(copy, sorted(sizes))
        with open(os.path.join(copy, layout.MANIFEST_NAME), 'rb') as handle:
            self.assertEqual(ours, handle.read())

    def test_two_captures_of_the_same_device_are_a_match(self):
        status, out = run(compare_captures, [self.second, self.first] + self.sizes + self.stage)
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        self.assertIn('OK: BOTH CAPTURES AGREE AND THE FIRST STAGE IS CHECKED', out)
        self.assertIn('bootloader.dump matches the user area', out)

    def test_a_device_that_differs_in_the_key_area_stops(self):
        other = self.capture('raw-other-device', stock_like_emmc(key_byte=0x01))
        status, out = run(compare_captures, [other, self.first] + self.sizes + self.stage)
        self.assertEqual(status, compare_captures.EXIT_STOP, out)
        self.assertIn('key area: 1 byte(s) differ', out)
        self.assertIn('STOP: do not flash', out)
        self.assertNotIn('BOTH CAPTURES AGREE', out)

    def test_restore_folder_is_built_checked_and_read_back(self):
        out_folder = os.path.join(self.tmp, 'restore')
        digest = hashlib.sha256(self.env_bytes).hexdigest()
        status, out = run(make_restore_folder, [self.first, out_folder, '--cross-check', self.second, '--env-dump',
                                                self.env, '--env-dump-sha256', digest] + self.sizes)
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        status, out = run(make_restore_folder, ['--check', out_folder, '--boot-sectors', BOOT, '--capture', self.first,
                                                '--env-dump-sha256', digest])
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        # The read-back after a restore, taken with raw_capture.py --only, against that folder.
        back = self.capture('raw-readback-1', self.emmc, '--only',
                            'user-start.raw,reserved.raw,env.raw,boot0.raw,boot1.raw')
        status, out = run(compare_captures, ['--readback', out_folder, back, '--boot-sectors', BOOT])
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        self.assertIn('OK: THE READ-BACK MATCHES THE RESTORE FOLDER', out)


if __name__ == '__main__':
    unittest.main()

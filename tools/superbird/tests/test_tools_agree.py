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


def device_like_emmc():
    """A fake eMMC shaped like the one device read so far (2026-12-22), with made-up bytes.

    The user area holds zeros in sector 0, a bootloader in sectors 1 to 2551 and zeros up to
    `reserved`. `reserved` holds the stock table, a key area of zeros, the three test patterns
    and the area at 4 MiB, and zeros elsewhere. The gaps are zeros, and data ends where the
    device ends. boot0 holds an info sector and the user area's bootloader. boot1 holds the same
    info sector and another, longer bootloader. Both boot partitions end in zeros.
    """
    image_sectors, other_sectors = 2551, 2559
    zeros = [(0, 0, 1), (0, 1 + image_sectors, 73728 - 1 - image_sectors)]
    cursor = 3                                           # the table fills the first three sectors of `reserved`
    for first, sectors in ((6144, 256), (8192, 1024), (12288, 256), (14336, 256), (131072, 0)):
        zeros.append((0, 73728 + cursor, first - cursor))
        cursor = first + sectors
    zeros += [(0, a.first, a.sectors) for a in rc.choose_areas(BOOT, END, END) if a.name.startswith('gap-')]
    zeros += [(1, 1 + image_sectors, BOOT - 1 - image_sectors), (2, 1 + other_sectors, BOOT - 1 - other_sectors)]
    emmc = FakeEmmc(END, BOOT, zeros)
    table = layout.build_mpt(layout.stock_mpt_entries(END))
    table += bytes(-len(table) % 512)
    for at in range(0, len(table), 512):
        emmc.patches[(0, 73728 + at // 512)] = table[at:at + 512]
    info = b'made-up!' + bytes(504)
    emmc.patches[(1, 0)] = emmc.patches[(2, 0)] = info
    image = emmc.read(0, 1, image_sectors)
    for at in range(image_sectors):
        emmc.patches[(1, 1 + at)] = image[at * 512:(at + 1) * 512]
    return emmc


class DeviceShapedEndToEnd(unittest.TestCase):
    """Capture (fake), compare, restore folder, check and read-back for a unit shaped like the one
    device read so far: boot1 different, boot selection 0, key area zeros, no tail gap."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix='superbird-shaped-')
        cls.addClassCleanup(shutil.rmtree, cls.tmp, True)
        cls.emmc = device_like_emmc()
        cls.notes = []
        cls.first = cls.capture('raw-method-b')                    # stands in for the other method's folder
        cls.second = cls.capture('raw-method-a')
        cls.dump = cls.write('bootloader.dump', cls.emmc.read(0, 1, 4096))
        cls.boot_bin = cls.write('superbird-boot.bin', bytes(512) + cls.emmc.read(0, 1, 128) + b'\x01' * (2097152 - 512 - 65536))
        cls.env_bytes = cls.emmc.read(0, 237568, 16384)
        cls.env = cls.write('env.dump', cls.env_bytes)
        cls.sizes = ['--boot-sectors', BOOT, '--user-sectors', END, '--end-sectors', END]

    @classmethod
    def write(cls, name, data):
        path = os.path.join(cls.tmp, name)
        with open(path, 'wb') as handle:
            handle.write(data)
        return path

    @classmethod
    def capture(cls, name, *extra):
        folder = os.path.join(cls.tmp, name)
        lines = []
        fake = FakeCarThing(cls.emmc)
        code = rc.main(['--boot', str(BOOT), '--end', str(END), '--size', str(END), *extra, folder],
                       open_device=lambda: fake, say=lines.append)
        assert code == 0, '\n'.join(lines)
        assert fake.forbidden == [] and cls.emmc.writes == []
        cls.notes += [line for line in lines if line.startswith('NOTE')]
        return folder

    def test_1_the_fake_is_shaped_like_that_device(self):
        boot0, boot1 = self.emmc.read(1, 0, BOOT), self.emmc.read(2, 0, BOOT)
        self.assertEqual(boot0[:512], boot1[:512])
        self.assertNotEqual(boot0[512:512 + 65536], boot1[512:512 + 65536])
        self.assertEqual(boot0[512:], self.emmc.read(0, 1, BOOT - 1))
        self.assertEqual(self.emmc.read(0, rc.KEY_FIRST, 512), bytes(512 * 512))
        self.assertEqual(len(boot0.rstrip(b'\0')) + 8 * 512, len(boot1.rstrip(b'\0')))
        self.assertNotIn('gap-tail.raw', os.listdir(self.second))
        self.assertEqual(len(os.listdir(self.second)), 19 + 1)
        self.assertEqual(self.notes, [])

    def test_2_compare_records_boot1_and_asks_only_about_the_key_area(self):
        stage = ['--bootloader-dump', self.dump, '--boot-bin', self.boot_bin, '--ext-csd-179', '0x00']
        status, out = run(compare_captures, [self.second, self.first] + self.sizes + stage)
        self.assertEqual(status, compare_captures.EXIT_DECISION, out)
        self.assertNotIn('STOP', out)
        self.assertEqual(out.count('DECISION NEEDED'), 1)
        for line in ('EXT_CSD byte 179 as given: 0x00. Boot-enable bits: 0 (none)',
                     'DECISION NEEDED: the key area is one repeated byte value (0x00 in',
                     'boot0 and boot1 DIFFER in their first 2 MiB',
                     'first stage in the user area (sector 1): same as bootloader.dump and the boot file',
                     'first stage in boot0: same as bootloader.dump and the boot file',
                     "RECORDED: first stage in boot1: DIFFERENT from boot0's",
                     "RECORDED: bundle after the first stage in boot1: DIFFERENT from boot0's",
                     'bootloader.dump matches the user area', 'bootloader.dump matches boot0',
                     'gap-before-data.raw are all zeros'):
            self.assertIn(line, out)
        self.assertNotIn('bootloader.dump matches boot1', out)

    def test_3_restore_folder_is_built_checked_and_read_back(self):
        out_folder, gaps = os.path.join(self.tmp, 'restore'), os.path.join(self.tmp, 'restore-gaps')
        digest = hashlib.sha256(self.env_bytes).hexdigest()
        build = [self.first, out_folder, '--cross-check', self.second, '--gaps-out', gaps, '--env-dump', self.env,
                 '--env-dump-sha256', digest] + self.sizes
        status, out = run(make_restore_folder, build)
        self.assertEqual(status, compare_captures.EXIT_STOP, out)
        self.assertIn('--accept blank-key-area was not given', out)
        status, out = run(make_restore_folder, build + ['--accept', 'blank-key-area'])
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        self.assertNotIn('gap-tail', out)
        for name, hwpart in (('boot0.raw', 1), ('boot1.raw', 2)):
            with open(os.path.join(out_folder, name), 'rb') as handle:
                self.assertTrue(handle.read() == self.emmc.read(hwpart, 0, BOOT), name)
        status, out = run(make_restore_folder, ['--check', out_folder, '--boot-sectors', BOOT, '--capture', self.first,
                                                '--env-dump-sha256', digest])
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        self.assertIn('boot0.raw and boot1.raw hold DIFFERENT bytes', out)
        self.assertIn('writeBootPartition boot0.raw -> boot0 (hwpart 1), sectors 0 to 4095', out)
        self.assertIn('writeBootPartition boot1.raw -> boot1 (hwpart 2), sectors 0 to 4095', out)
        status, out = run(make_restore_folder, ['--check-gaps', gaps, '--user-sectors', END, '--end-sectors', END])
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        self.assertEqual(out.count(' -> user area'), 15)
        back = self.capture('raw-readback-1', '--only', 'user-start.raw,reserved.raw,env.raw,boot0.raw,boot1.raw')
        status, out = run(compare_captures, ['--readback', out_folder, back, '--boot-sectors', BOOT])
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        self.assertIn('OK: THE READ-BACK MATCHES THE RESTORE FOLDER', out)
        # a read-back in which the device holds boot0's image in boot1 too is not a match
        swapped = os.path.join(self.tmp, 'raw-readback-2')
        shutil.copytree(back, swapped)
        shutil.copyfile(os.path.join(swapped, 'boot0.raw'), os.path.join(swapped, 'boot1.raw'))
        os.remove(os.path.join(swapped, layout.MANIFEST_NAME))
        layout.write_manifest(swapped, sorted(os.listdir(swapped)))
        status, out = run(compare_captures, ['--readback', out_folder, swapped, '--boot-sectors', BOOT])
        self.assertEqual(status, compare_captures.EXIT_STOP, out)
        self.assertIn('boot1.raw: first stage (64 KiB):', out)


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
        cls.stage = ['--bootloader-dump', cls.dump, '--boot-bin', cls.boot_bin]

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

    @classmethod
    def capture_in_sessions(cls, name, emmc, faults):
        """A capture that loses USB once per entry of `faults` (add_fault arguments), each time with a
        new fake device as after a power cut, and is gone on with --resume until it is whole."""
        folder = os.path.join(cls.tmp, name)
        numbers = ['--boot', str(BOOT), '--end', str(END), '--size', str(END)]
        for index, fault in enumerate(list(faults) + [None]):
            fake = FakeCarThing(emmc)
            if fault:
                fake.add_fault('usb', *fault[0], **fault[1])
            lines = []
            code = rc.main(numbers + (['--resume'] if index else []) + [folder], open_device=lambda: fake,
                           say=lines.append)
            assert code == (1 if fault else 0), '\n'.join(lines)
            assert fake.forbidden == [] and emmc.writes == []
        return folder

    def test_a_capture_taken_in_three_sessions_passes_the_pc_tools_too(self):
        # USB is lost inside reserved.raw and again at the first read of boot1; the third session finishes it.
        resumed = self.capture_in_sessions('raw-method-a-resumed', self.emmc, [
            (('mmc read 0x13000000 0x20000',), {}), (('mmc read 0x13000000 0x0 0x1000',), {'nth': 2})])
        ledger = rc.Ledger.load(rc.ledger_path(resumed))
        self.assertEqual([r['outcome'] for r in ledger.of('session-end')], ['usb-lost', 'usb-lost', 'read-all'])
        sessions = {r['name']: r['session'] for r in ledger.of('file')}
        self.assertEqual((sessions['user-start.raw'], sessions['reserved.raw'], sessions['boot0.raw'],
                          sessions['boot1.raw']), (1, 2, 2, 3))
        spec = layout.CaptureSpec(BOOT, END, END)
        sizes = {f.name: f.sectors * layout.SECTOR_BYTES for f in spec.expected_files()}
        problems, hashes = layout.verify_folder(resumed, sizes)       # nothing but the files and SHA256SUMS in it
        self.assertEqual(problems, [])
        self.assertEqual(hashes, layout.read_manifest(self.second))   # the same bytes as the one-session capture
        with open(os.path.join(resumed, layout.MANIFEST_NAME), 'rb') as ours, \
                open(os.path.join(self.second, layout.MANIFEST_NAME), 'rb') as theirs:
            self.assertEqual(ours.read(), theirs.read())
        status, out = run(compare_captures, [resumed, self.first] + self.sizes + self.stage)
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        self.assertIn('OK: BOTH CAPTURES AGREE AND THE FIRST STAGE IS CHECKED', out)
        out_folder = os.path.join(self.tmp, 'restore-from-resumed')
        digest = hashlib.sha256(self.env_bytes).hexdigest()
        status, out = run(make_restore_folder, [self.first, out_folder, '--cross-check', resumed, '--env-dump',
                                                self.env, '--env-dump-sha256', digest] + self.sizes)
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)
        status, out = run(make_restore_folder, ['--check', out_folder, '--boot-sectors', BOOT, '--capture', resumed,
                                                '--env-dump-sha256', digest])
        self.assertEqual(status, compare_captures.EXIT_MATCH, out)

    def test_a_folder_that_stopped_is_not_a_capture_for_the_pc_tools(self):
        stopped = os.path.join(self.tmp, 'raw-stopped')
        fake = FakeCarThing(self.emmc)
        fake.add_fault('usb', 'mmc dev 1 0', nth=3)                    # every file read, the last select lost
        code = rc.main(['--boot', str(BOOT), '--end', str(END), '--size', str(END), stopped],
                       open_device=lambda: fake, say=lambda line: None)
        self.assertEqual(code, 1)
        spec = layout.CaptureSpec(BOOT, END, END)
        self.assertEqual(sorted(os.listdir(stopped)), sorted(f.name for f in spec.expected_files()))
        status, out = run(compare_captures, [stopped, self.first] + self.sizes + self.stage)
        self.assertEqual(status, compare_captures.EXIT_STOP, out)
        self.assertIn('no SHA256SUMS, so the folder cannot be verified', out)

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

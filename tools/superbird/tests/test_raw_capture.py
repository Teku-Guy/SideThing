"""Tests for raw_capture.py against a fake device. No USB, pyusb or pyamlboot is needed.

Run from the repo root:  python -m unittest discover -s tools/superbird/tests
"""
import hashlib
import os
import struct
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

import raw_capture as rc  # noqa: E402
from fake_device import FakeCarThing, FakeEmmc, FakeSoc  # noqa: E402

# The expected-file list of docs/research/yocto-way-back.md, section 1: the table under "What to
# save, and where to put it", which is also the list of `grab` lines in method B and of `check`
# lines in "How to verify the copies". Copied here as data: file, first sector, sectors, bytes.
# If the script and the document ever disagree, the tests below fail.
DOC_USER_FILES = (
    ('user-start.raw', 0, 73728, 37748736),
    ('reserved.raw', 73728, 131072, 67108864),
    ('gap-before-env.raw', 204800, 32768, 16777216),
    ('gap-before-fip_a.raw', 253952, 16384, 8388608),
    ('gap-before-fip_b.raw', 278528, 16384, 8388608),
    ('gap-before-logo.raw', 303104, 16384, 8388608),
    ('gap-before-dtbo_a.raw', 335872, 16384, 8388608),
    ('gap-before-dtbo_b.raw', 360448, 16384, 8388608),
    ('gap-before-vbmeta_a.raw', 385024, 16384, 8388608),
    ('gap-before-vbmeta_b.raw', 403456, 16384, 8388608),
    ('gap-before-boot_a.raw', 421888, 16384, 8388608),
    ('gap-before-boot_b.raw', 471040, 16384, 8388608),
    ('gap-before-system_a.raw', 520192, 16384, 8388608),
    ('gap-before-system_b.raw', 1593432, 16384, 8388608),
    ('gap-before-misc.raw', 2666672, 16384, 8388608),
    ('gap-before-settings.raw', 2699440, 16384, 8388608),
    ('gap-before-data.raw', 3240112, 16384, 8388608),
)
# The same document: `env` for the read-back after a restore is sectors 237568 to 253951, and the
# restore folder calls the backup's copy env.dump; a read-back is env.raw, as compare_captures.py expects. Stock data ends at 7733248, or 7634944 if it is the
# smaller one. The key area is sectors 73760 to 74271.
DOC_ENV = ('env.raw', 237568, 16384, 8388608)
DOC_ENDS = (7733248, 7634944)
DOC_KEY = (73760, 74271)
END = 7733248


def doc_files(boot, end, size):
    """(file, hardware partition, first sector, sectors) as the document lists them."""
    files = [(name, 0, first, sectors) for name, first, sectors, _ in DOC_USER_FILES]
    if size > end:
        files.append(('gap-tail.raw', 0, end, size - end))
    return files + [('boot0.raw', 1, 0, boot), ('boot1.raw', 2, 0, boot)]


def doc_commands(files):
    """The command sequence of method A for these files, written out independently of plan()."""
    commands = []
    selected = None
    for name, hwpart, first, sectors in files:
        if hwpart != selected:
            if hwpart != 0:
                # A boot partition is entered from the user area. The sector just past its end is asked
                # for twice: the user area must have it, the boot partition must refuse it.
                if selected != 0:
                    commands.append('mmc dev 1 0')
                commands.append('mmc read 0x13000000 0x%x 0x1' % sectors)
            commands.append(f'mmc dev 1 {hwpart}')
            if hwpart == 0 and any(n == 'reserved.raw' for n, *_ in files):
                commands.append('amlmmc key')
            if hwpart != 0:
                commands.append('mmc read 0x13000000 0x%x 0x1' % sectors)
            selected = hwpart
        for offset in range(0, sectors, 0x1000):
            commands.append('mmc read 0x13000000 0x%x 0x%x' % (first + offset, min(0x1000, sectors - offset)))
    return commands + ['mmc dev 1 0']


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.folder = os.path.join(self._tmp.name, 'raw-method-a')
        self.lines = []

    def run_main(self, fake, *args, boot=4096, end=END, size=END):
        opened = []

        def open_device():
            opened.append(1)
            if isinstance(fake, Exception):
                raise fake
            return fake
        if '--ram-read' not in args:        # most tests here read with the bulk read; test_raw_capture_upload.py has the default
            args = ('--ram-read', 'bulk', *args)
        code = rc.main(['--boot', str(boot), '--end', str(end), '--size', str(size), *args, self.folder],
                       open_device=open_device, say=self.lines.append)
        self.opened = len(opened)
        return code

    def text(self):
        return '\n'.join(self.lines)

    def assert_files_equal_emmc(self, emmc, files):
        self.assertEqual(sorted(os.listdir(self.folder)), sorted([f[0] for f in files] + ['SHA256SUMS']))
        sums = []
        for name, hwpart, first, sectors in files:
            with open(os.path.join(self.folder, name), 'rb') as handle:
                data = handle.read()
            self.assertEqual(len(data), sectors * 512, name)
            expected = b''.join(emmc.read(hwpart, first + at, min(8192, sectors - at)) for at in range(0, sectors, 8192))
            self.assertTrue(data == expected, f'{name} does not hold the bytes of its sectors')
            sums.append(f'{hashlib.sha256(expected).hexdigest()}  {name}\n')
        with open(os.path.join(self.folder, 'SHA256SUMS'), 'rb') as handle:
            self.assertEqual(handle.read(), ''.join(sorted(sums, key=lambda line: line.split('  ')[1])).encode())

    def ledger(self):
        return rc.Ledger.load(rc.ledger_path(self.folder))

    def assert_failed_safely(self, fake, code, alive=True, go_on=None, changed=()):
        """A stopped run: no SHA256SUMS, every file is unfinished or in the ledger with its hash, the
        ledger says how the session ended, and the person is told the truth about going on."""
        self.assertEqual(code, 1, self.text())
        self.assertIn('STOPPED: this capture is not usable', self.text())
        self.assertIn('unplug the Car Thing for ten seconds', self.text())
        self.assertNotIn('selected again', self.text())      # never claimed after an error
        self.assertNotIn('ALL OK', self.text())
        self.assertIn('whatever was printed above', self.text())
        if os.path.isdir(self.folder):
            self.assertIn('no SHA256SUMS', self.text())
            recorded = {r['name']: r['sha256'] for r in self.ledger().of('file')}
            for name in os.listdir(self.folder):
                if name.endswith('.partial'):
                    self.assertNotIn(name[:-8], recorded)
                    continue
                self.assertIn(name, recorded, f'{name} looks complete after a failure and no ledger line says so')
                if name in changed:
                    continue
                with open(os.path.join(self.folder, name), 'rb') as handle:
                    self.assertEqual(hashlib.sha256(handle.read()).hexdigest(), recorded[name])
            ends = self.ledger().of('session-end')
            self.assertEqual(len(ends), len(self.ledger().of('session')))
            can_go_on = ends[-1]['outcome'] != 'stopped'
            self.assertEqual('TO GO ON' in self.text(), can_go_on, self.text())
            self.assertEqual('cannot be gone on with' in self.text(), not can_go_on, self.text())
            if go_on is not None:
                self.assertEqual(can_go_on, go_on, ends[-1])
        self.assertEqual(fake.commands()[-1], 'mmc dev 1 0', 'the last command must select the user area')
        if alive:
            self.assertEqual(fake.selected, 0)
        self.assertEqual(fake.forbidden, [])
        self.assertEqual(fake.emmc.writes, [])


class Geometry(unittest.TestCase):
    def test_file_list_and_sizes_equal_the_document(self):
        for boot in (4096, 8192):
            for end in DOC_ENDS:
                for size in (end, end + 5000):
                    areas = rc.choose_areas(boot, end, size)
                    self.assertEqual([tuple(a) for a in areas], doc_files(boot, end, size))
        for area, (_, _, _, size_bytes) in zip(rc.choose_areas(4096, END, END), DOC_USER_FILES):
            self.assertEqual(area.sectors * rc.SECTOR, size_bytes)
        self.assertEqual(sum(a.sectors for a in rc.choose_areas(4096, END, END)) * 512, 232 * 1024 * 1024)

    def test_user_files_touch_and_do_not_overlap(self):
        areas = [a for a in rc.all_areas(8192, END, END + 7) if a.hwpart == 0]
        self.assertEqual(areas[0].first, 0)
        self.assertEqual(areas[0].first + areas[0].sectors, areas[1].first)
        for before, after in zip(areas, areas[1:]):
            self.assertLessEqual(before.first + before.sectors, after.first)
        self.assertEqual(areas[-1].first + areas[-1].sectors, END + 7)

    def test_env_is_only_on_request_and_matches_the_document(self):
        self.assertNotIn('env.raw', [a.name for a in rc.choose_areas(4096, END, END)])
        chosen = rc.choose_areas(4096, END, END, ['env.raw'])
        self.assertEqual([(a.name, a.first, a.sectors, a.sectors * 512) for a in chosen], [DOC_ENV])
        self.assertEqual(chosen[0].hwpart, 0)

    def test_constants_from_the_document(self):
        self.assertEqual(rc.DATA_ENDS, DOC_ENDS)
        self.assertEqual((rc.KEY_FIRST, rc.KEY_LAST), DOC_KEY)
        self.assertEqual((rc.RAM_BUFFER, rc.CHUNK_SECTORS, rc.MEM_BLOCK), (0x13000000, 0x1000, 64))
        self.assertEqual((rc.USER, rc.BOOT0, rc.BOOT1, rc.EMMC_DEVICE), (0, 1, 2, 1))

    def test_numbers_are_validated(self):
        for boot, end, size in ((2048, END, END), (4095, END, END), (0, END, END), (16384, END, END),
                                (4096, END - 1, END), (4096, 0, END), (4096, END, END - 1),
                                (4096, 7634944, 7634943), (4096, END, END + rc.MAX_TAIL_SECTORS + 1)):
            with self.assertRaises(rc.UsageError, msg=(boot, end, size)):
                rc.choose_areas(boot, end, size)
        rc.choose_areas(4096, END, END + rc.MAX_TAIL_SECTORS)

    def test_only_takes_known_names_once(self):
        for only in (['nope.raw'], [], [''], ['boot0.raw', 'boot0.raw'], ['gap-tail.raw'], ['../boot0.raw'],
                     ['boot0.raw', 'SHA256SUMS']):
            with self.assertRaises(rc.UsageError, msg=only):
                rc.choose_areas(4096, END, END, only)
        chosen = rc.choose_areas(4096, END, END + 1, ['boot1.raw', 'gap-tail.raw', 'user-start.raw'])
        self.assertEqual([a.name for a in chosen], ['user-start.raw', 'gap-tail.raw', 'boot1.raw'])


class AllowList(unittest.TestCase):
    def link(self, boot=4096, size=END):
        self.fake = FakeCarThing(FakeEmmc(size, boot))
        return rc.ReadOnlyLink(self.fake, boot, size, 'control')

    FORBIDDEN = (
        'mmc write 0x13000000 0x0 0x1000', 'mmc write 0x13000000 0 0x1000', 'mmc erase 0x0 0x1000', 'mmc erase',
        'amlmmc write bootloader 0x13000000 0x0 0x1000', 'amlmmc erase 1', 'amlmmc erase data', 'amlmmc erase',
        'amlmmc ext_csd 1 179', 'amlmmc ext_csd 1 179 0', 'amlmmc ext_csd 1 179 0x12', 'amlmmc env', 'amlmmc part 1',
        'amlmmc read bootloader 0x13000000 0x0 0x200', 'amlmmc key 1', 'amlmmc keys', 'amlmmc', 'amlmmc  key',
        'store erase boot', 'store init 3', 'store rom_write 0x13000000 0 0x200000', 'store rom_read 0x13000000 0 1',
        'efuse write 0 1 1', 'efuse read', 'env default -a', 'env save', 'env set bootcmd x', 'setenv bootcmd x',
        'saveenv', 'fastboot', 'fastboot flashing unlock', 'reset', 'reboot', 'bootm', 'booti 0x1080000',
        'mw.b 0x13000000 0 0x200', 'upload store bootloader normal 0x200000', 'download store boot_a normal 0x1000',
        'download get_status', 'disk_initial 0', 'low_power', 'mmc partconf 1 1 2 0', 'mmc bootbus 1 2 0 1',
        'mmc rescan', 'mmc info', 'mmc dev', 'mmc dev 1', 'mmc dev 0 0', 'mmc dev 2 0', 'mmc dev 1 3', 'mmc dev 1 7',
        'mmc dev 1 00', 'mmc dev 1 0 0', 'mmc dev 1 -1', 'mmc dev 01 0', 'mmc dev 1 0x0', 'mmc  dev 1 0',
        ' mmc dev 1 0', 'mmc dev 1 0 ', 'mmc dev 1 0\n', 'mmc dev 1 0;saveenv', 'mmc dev 1 0; mmc write 0 0 1',
        'mmc dev 1 0\nmmc write 0x13000000 0x0 0x1', 'mmc dev 1 0\0mmc erase 0 1', 'MMC DEV 1 0', 'Mmc dev 1 0',
        'mmc read', 'mmc read 0x13000000', 'mmc read 0x13000000 0x0', 'mmc read 0x13000000 0x0 0x1000 0x1',
        'mmc read 0x13000000 0 0x1000', 'mmc read 13000000 0x0 0x1000', 'mmc read 0x13000000 0x0 4096',
        'mmc read 0X13000000 0x0 0x1000', 'mmc read 0x13000000 0x0 0X1000', 'mmc read 0x13000000 0x0 0x1000 ',
        'mmc read 0x13000000 0x0 0x1000;reset', 'mmc read 0x13000000 0x0 0x1000\nreset',
        'mmc read 0x13000000 -0x1 0x1000', 'mmc read 0x013000000 0x0 0x1000', 'mmc read 0x13000000 0x0 0x',
        'mmc read 0x13000000  0x0 0x1000', 'mmc readx 0x13000000 0x0 0x1000', 'mmcread 0x13000000 0x0 0x1000',
        'mmc read bootloader 0x13000000 0x0 0x1000', 'amlmmc key;mmc write 0x13000000 0x0 0x1', 'amlmmc key\n',
        '', ' ', 'help', 'echo', 'run bootcmd', 'usb start', 'go 0x13000000', 'sf erase 0 1', 'nand erase',
    )

    def test_every_forbidden_command_is_refused_and_never_sent(self):
        for text in self.FORBIDDEN + (None, 5, b'mmc dev 1 0', ['mmc dev 1 0'], ('amlmmc key',)):
            link = self.link()
            link.send('mmc dev 1 0')                 # so that nothing is refused only for lack of a select
            link.send('amlmmc key')
            before = list(self.fake.log)
            with self.assertRaises(rc.Refused, msg=repr(text)):
                link.send(text)
            with self.assertRaises(rc.Refused, msg=repr(text)):
                link.pretend(text)
            self.assertEqual(self.fake.log, before, f'{text!r} reached the device')
            self.assertEqual(self.fake.forbidden, [])

    def test_the_fake_would_notice_a_forbidden_command(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        fake.bulk_cmd('mmc write 0x13000000 0x0 0x1')
        fake.bulk_cmd('saveenv')
        self.assertEqual(fake.forbidden, ['mmc write 0x13000000 0x0 0x1', 'saveenv'])
        self.assertEqual(fake.emmc.writes, ['mmc write 0x13000000 0x0 0x1'])

    def test_the_three_allowed_forms(self):
        link = self.link()
        self.assertEqual(link.check('mmc dev 1 0'), ('select', 0))
        self.assertEqual(link.check('mmc dev 1 1'), ('select', 1))
        self.assertEqual(link.check('mmc dev 1 2'), ('select', 2))
        link.send('mmc dev 1 0')
        self.assertEqual(link.check('amlmmc key'), ('key',))
        self.assertEqual(link.check('mmc read 0x13000000 0x0 0x1000'), ('read', 0x13000000, 0, 0x1000))
        self.assertEqual(self.fake.commands(), ['mmc dev 1 0'])

    def test_builders_only_make_allowed_text(self):
        self.assertEqual(rc.cmd_select(2), 'mmc dev 1 2')
        self.assertEqual(rc.cmd_key(), 'amlmmc key')
        self.assertEqual(rc.cmd_read(0x13000000, 73728, 4096), 'mmc read 0x13000000 0x12000 0x1000')
        link = self.link()
        for bad in (rc.cmd_select(3), rc.cmd_select(-1), rc.cmd_select('0;reset'), rc.cmd_select(None)):
            with self.assertRaises(rc.Refused, msg=bad):
                link.send(bad)
        self.assertEqual(self.fake.log, [])

    def test_read_needs_a_confirmed_select(self):
        link = self.link()
        with self.assertRaises(rc.Refused):
            link.send('mmc read 0x13000000 0x0 0x1')
        self.fake.add_fault('failed', 'mmc dev')
        with self.assertRaises(rc.DeviceError):
            link.send('mmc dev 1 0')
        with self.assertRaises(rc.Refused):
            link.send('mmc read 0x13000000 0x0 0x1')
        self.assertEqual(self.fake.commands(), ['mmc dev 1 0'])

    def test_read_arguments_out_of_range(self):
        bad_user = (
            (0x13000000, 0, 0), (0x13000000, 0, 0x1001), (0x13000000, 0, 0x2000), (0x13000000, END, 1),
            (0x13000000, END - 1, 2), (0x13000000, END - 0xfff, 0x1000), (0x13000000, 0xffffffff, 1),
            (0x12fffe00, 0, 1), (0x13000001, 0, 1), (0x13000100, 0, 1), (0x13200000, 0, 1), (0x13000200, 0, 0x1000),
            (0x131ffe00, 0, 2), (0x0, 0, 1), (0x1000000, 0, 1), (0xfffa0000, 0, 1), (0x1080000, 0, 1),
        )
        for address, lba, count in bad_user:
            link = self.link()
            link.send('mmc dev 1 0')
            with self.assertRaises(rc.Refused, msg=(hex(address), lba, count)):
                link.send(rc.cmd_read(address, lba, count))
        for address, lba, count in ((0x13000000, END - 0x1000, 0x1000), (0x13000000, END - 1, 1),
                                    (0x131ffe00, 0, 1), (0x13000200, 0, 0xfff), (0x13000000, 0, 1)):
            link = self.link()
            link.send('mmc dev 1 0')
            link.send(rc.cmd_read(address, lba, count))
        self.assertEqual(self.fake.forbidden, [])

    def test_boot_partition_end_is_enforced(self):
        for boot, lba, count, fine in ((4096, 0, 0x1000, True), (4096, 0x1000, 0x1000, False), (4096, 1, 0x1000, False),
                                       (4096, 4095, 1, True), (4096, 4096, 1, False), (8192, 0x1000, 0x1000, True),
                                       (8192, 0x1001, 0x1000, False), (8192, 8192, 1, False), (8192, 8191, 1, True)):
            for hwpart in (1, 2):
                link = self.link(boot=boot)
                link.send(f'mmc dev 1 {hwpart}')
                if fine:
                    link.send(rc.cmd_read(0x13000000, lba, count))
                else:
                    with self.assertRaises(rc.Refused, msg=(boot, lba, count)):
                        link.send(rc.cmd_read(0x13000000, lba, count))
        with self.assertRaises(rc.UsageError):
            rc.ReadOnlyLink(self.fake, 2048, END)

    def test_key_area_reads_need_the_key_command_after_every_select(self):
        link = self.link()
        link.send('mmc dev 1 0')
        link.send(rc.cmd_read(0x13000000, 73759, 1))
        link.send(rc.cmd_read(0x13000000, 74272, 1))
        for lba, count in ((73760, 1), (74271, 1), (73728, 0x1000), (73759, 2), (74000, 16), (73000, 0x1000)):
            with self.assertRaises(rc.Refused, msg=(lba, count)):
                link.send(rc.cmd_read(0x13000000, lba, count))
        link.send('amlmmc key')
        link.send(rc.cmd_read(0x13000000, 73728, 0x1000))
        link.send('mmc dev 1 0')                     # every select switches the guard on again
        with self.assertRaises(rc.Refused):
            link.send(rc.cmd_read(0x13000000, 73728, 0x1000))
        self.assertEqual(self.fake.forbidden, [])

    def test_a_rehearsed_select_also_switches_the_guard_back_on(self):
        link = rc.ReadOnlyLink(None, 4096, END)
        link.pretend('mmc dev 1 0')
        link.pretend('amlmmc key')
        link.pretend('mmc read 0x13000000 0x12000 0x1000')
        link.pretend('mmc dev 1 0')
        with self.assertRaises(rc.Refused):
            link.pretend('mmc read 0x13000000 0x12000 0x1000')

    def test_read_past_the_end_is_only_sent_to_see_it_refused(self):
        for boot in (4096, 8192):
            for hwpart in (1, 2):
                link = self.link(boot=boot)
                link.send(f'mmc dev 1 {hwpart}')
                probe = rc.cmd_read(0x13000000, boot, 1)
                self.assertEqual(link.check(probe), ('end', 0x13000000, boot, 1))
                with self.assertRaises(rc.Refused):
                    link.send(probe)                              # never as an ordinary read
                self.assertEqual(self.fake.commands(), [f'mmc dev 1 {hwpart}'])
                link.expect_refusal(probe)                        # the fake refuses it, as the source does
                self.assertEqual(self.fake.commands()[-1], probe)
                for other in (rc.cmd_read(0x13000000, boot + 1, 1), rc.cmd_read(0x13000000, boot, 2),
                              rc.cmd_read(0x13000000, boot - 1, 2), rc.cmd_read(0x13000200, boot, 1),
                              rc.cmd_read(0x13000000, 0, 1), rc.cmd_read(0x13000000, boot - 1, 1),
                              'mmc dev 1 0', 'amlmmc key', 'mmc write 0x13000000 0x1000 0x1', None):
                    before = list(self.fake.log)
                    with self.assertRaises(rc.Refused, msg=other):
                        link.expect_refusal(other)
                    self.assertEqual(self.fake.log, before)
        link = self.link()
        link.send('mmc dev 1 0')                                  # the user area has no such read
        for lba in (END, 4096):
            with self.assertRaises(rc.Refused):
                link.expect_refusal(rc.cmd_read(0x13000000, lba, 1))
        self.assertEqual(self.fake.commands(), ['mmc dev 1 0'])

    def test_a_read_past_the_end_that_is_not_refused_stops(self):
        for kind, error in (('silent', rc.WrongPartition), ('garbage', rc.DeviceError), ('empty', rc.DeviceError),
                            ('failed-inside', rc.DeviceError), ('usb', rc.DeviceError)):
            link = self.link()
            link.send('mmc dev 1 1')
            self.fake.add_fault(kind, 'mmc read')
            with self.assertRaises(error, msg=kind):
                link.expect_refusal('mmc read 0x13000000 0x1000 0x1')
        fake = FakeCarThing(FakeEmmc(END, 8192))                  # the part is really 4 MiB
        link = rc.ReadOnlyLink(fake, 4096, END)
        link.send('mmc dev 1 2')
        with self.assertRaises(rc.WrongPartition):
            link.expect_refusal('mmc read 0x13000000 0x1000 0x1')

    def test_key_command_only_with_the_user_area_selected(self):
        link = self.link()
        with self.assertRaises(rc.Refused):
            link.send('amlmmc key')
        for hwpart in (1, 2):
            link.send(f'mmc dev 1 {hwpart}')
            with self.assertRaises(rc.Refused):
                link.send('amlmmc key')
        self.assertNotIn('amlmmc key', self.fake.commands())

    def test_ram_reads_stay_inside_the_buffer(self):
        link = self.link()
        for address, length in ((0x13000000, 0), (0x12ffffff, 1), (0x12fffe00, 512), (0x13200000, 1),
                                (0x13000000, 0x200001), (0x131fffff, 2), (0, 64), (0xfffa0000, 64), (0x13000000, -1)):
            with self.assertRaises(rc.Refused, msg=(hex(address), length)):
                link.read_ram(address, length)
        self.assertEqual(self.fake.log, [])
        self.assertEqual(len(link.read_ram(0x131fffff, 1)), 1)
        self.assertEqual(len(link.read_ram(0x13000000, 0x200000)), 0x200000)

    def test_ram_is_read_in_pieces_of_at_most_64_bytes(self):
        fake = FakeCarThing(FakeEmmc(END, 4096), mem_block=64)
        link = rc.ReadOnlyLink(fake, 4096, END, 'control')
        data = link.read_ram(0x13000040, 1000)
        self.assertEqual(data, bytes(fake.ram[0x40:0x40 + 1000]))
        self.assertEqual(fake.log, [('mem', 0x13000040 + at, min(64, 1000 - at)) for at in range(0, 1000, 64)])

    def test_bulk_ram_reads_are_whole_sectors_inside_the_buffer_64_kib_a_request(self):
        fake = FakeCarThing(FakeEmmc(END, 4096), large_block=0x1000000)     # a transport that would give more
        self.assertEqual(rc.ReadOnlyLink(fake, 4096, END).ram_read, 'upload')       # the default
        link = rc.ReadOnlyLink(fake, 4096, END, 'bulk')
        for address, length in ((0x13000000, 0), (0x13000000, 1), (0x13000000, 511), (0x13000000, 513),
                                (0x13000001, 512), (0x130001ff, 512), (0x12fffe00, 512), (0x13200000, 512),
                                (0x131ffe00, 1024), (0x13000000, 0x200200), (0, 512), (0x13000000, -512)):
            with self.assertRaises(rc.Refused, msg=(hex(address), length)):
                link.read_ram(address, length)
        self.assertEqual(fake.log, [])
        self.assertEqual(link.read_ram(0x13000200, 0x28000), bytes(fake.ram[0x200:0x28200]))
        self.assertEqual(fake.log, [('large', 0x13000200, 0x10000), ('large', 0x13010200, 0x10000),
                                    ('large', 0x13020200, 0x8000)])
        self.assertEqual(len(link.read_ram(0x13000000, 0x200000)), 0x200000)
        self.assertEqual(len(link.read_ram(0x131ffe00, 512)), 512)

    def test_a_transport_that_cannot_read_whole_sectors_is_refused(self):
        for large_block in (0, 1, 511, 513, 1000, -512):
            fake = FakeCarThing(FakeEmmc(END, 4096), large_block=large_block)
            with self.assertRaises(rc.Refused, msg=large_block):
                rc.ReadOnlyLink(fake, 4096, END, 'bulk').read_ram(0x13000000, 512)
            self.assertEqual(fake.log, [])
        fake = FakeCarThing(FakeEmmc(END, 4096), large_block=1024)
        rc.ReadOnlyLink(fake, 4096, END, 'bulk').read_ram(0x13000000, 2048)
        self.assertEqual(fake.log, [('large', 0x13000000, 1024), ('large', 0x13000400, 1024)])

    def test_only_the_three_ways_of_reading_ram(self):
        for ram_read in ('', 'both', 'BULK', None, 'write', 'download', 'Upload', 'upload '):
            with self.assertRaises(rc.UsageError):
                rc.ReadOnlyLink(FakeCarThing(FakeEmmc(END, 4096)), 4096, END, ram_read)
        self.assertEqual(rc.RAM_READS, ('upload', 'control', 'bulk'))
        self.lines = []
        import contextlib
        import io
        with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
            rc.main(['--boot', '4096', '--end', str(END), '--size', str(END), '--ram-read', 'both', 'x'],
                    open_device=lambda: self.fail('opened'), say=self.lines.append)

    def test_replies_other_than_success_stop(self):
        class Answers:
            mem_block = 64

            def __init__(self, reply):
                self.reply = reply

            def bulk_cmd(self, text):
                return self.reply

        for reply in (b'failed:', b'failed:' + bytes(505), b'', bytes(512), b'Success', b'SUCCESS', b' success',
                      b'failed:success', b'succes', b'success failed', b'successfailed:', b'\0success', b'ok',
                      b'Failed, bootloader is new\n', b'success\0failed'):
            with self.assertRaises(rc.DeviceError, msg=reply):
                rc.ReadOnlyLink(Answers(reply), 4096, END).send('mmc dev 1 0')
        for reply in (b'success', b'success' + bytes(505), bytearray(b'success\0\0')):
            link = rc.ReadOnlyLink(Answers(reply), 4096, END)
            link.send('mmc dev 1 0')
            self.assertEqual(link.selected, 0)

    def test_the_whole_plan_passes_the_allow_list(self):
        for boot in (4096, 8192):
            for only in (None, ['env.raw', 'boot1.raw'], ['reserved.raw']):
                link = rc.ReadOnlyLink(None, boot, END + 9)
                for step in rc.plan(rc.choose_areas(boot, END, END + 9, only)):
                    link.pretend(rc.step_command(step))
                self.assertEqual(link.selected, 0)


class FakeModel(unittest.TestCase):
    """Pins the fake to the vendor source, so the other tests mean something."""

    def setUp(self):
        self.emmc = FakeEmmc(END, 4096)
        self.fake = FakeCarThing(self.emmc)

    def ok(self, text):
        return self.fake.bulk_cmd(text).rstrip(b'\0') == b'success'

    def test_key_guard(self):
        self.assertTrue(self.ok('mmc dev 1 0'))
        self.assertFalse(self.ok('mmc read 0x13000000 0x12000 0x1000'))
        self.assertFalse(self.ok('mmc read 0x13000000 0x12020 0x1'))
        self.assertFalse(self.ok('mmc read 0x13000000 0x1221f 0x1'))
        self.assertTrue(self.ok('mmc read 0x13000000 0x1201f 0x1'))
        self.assertTrue(self.ok('mmc read 0x13000000 0x12220 0x1'))
        self.assertTrue(self.ok('amlmmc key'))
        self.assertTrue(self.ok('mmc read 0x13000000 0x12000 0x1000'))
        self.assertEqual(bytes(self.fake.ram), self.emmc.read(0, 73728, 4096))
        self.assertTrue(self.ok('mmc dev 1 0'))          # mmc_init again: the flag is cleared
        self.assertFalse(self.ok('mmc read 0x13000000 0x12000 0x1000'))

    def test_a_failed_read_leaves_the_previous_chunk_in_ram(self):
        self.ok('mmc dev 1 0')
        self.assertTrue(self.ok('mmc read 0x13000000 0x0 0x1000'))
        before = bytes(self.fake.ram)
        self.assertFalse(self.ok('mmc read 0x13000000 0x12000 0x1000'))      # refused: key area
        self.assertFalse(self.ok('mmc read 0x13000000 0x%x 0x1000' % END))  # refused: past the end
        self.assertEqual(bytes(self.fake.ram), before)

    def test_hardware_partitions_hold_different_bytes_and_have_an_end(self):
        chunks = []
        for hwpart in (0, 1, 2):
            self.assertTrue(self.ok(f'mmc dev 1 {hwpart}'))
            self.assertEqual(self.fake.selected, hwpart)
            self.assertTrue(self.ok('mmc read 0x13000000 0x0 0x1000'))
            chunks.append(bytes(self.fake.ram))
            self.assertEqual(chunks[-1], self.emmc.read(hwpart, 0, 4096))
        self.assertEqual(len(set(chunks)), 3)
        self.assertFalse(self.ok('mmc read 0x13000000 0x1000 0x1000'))       # boot1 is 4096 sectors here
        self.assertFalse(self.ok('mmc read 0x13000000 0x1 0x1000'))

    def test_short_memory_read_and_dead_device(self):
        self.fake.add_fault('short', memory=True, nth=2)
        self.assertEqual(len(self.fake.read_mem(0x13000000, 64)), 64)
        self.assertEqual(len(self.fake.read_mem(0x13000000, 64)), 63)
        self.fake.add_fault('usb', 'amlmmc')
        with self.assertRaises(OSError):
            self.fake.bulk_cmd('amlmmc key')
        with self.assertRaises(OSError):
            self.fake.bulk_cmd('mmc dev 1 0')
        with self.assertRaises(OSError):
            self.fake.read_mem(0x13000000, 64)
        self.assertEqual(len(self.fake.log), 5)


class FullCapture(Base):
    def check_full(self, boot, size, emmc=None):
        emmc = emmc or FakeEmmc(size, boot)
        fake = FakeCarThing(emmc)
        code = self.run_main(fake, boot=boot, size=size)
        self.assertEqual(code, 0, self.text())
        files = doc_files(boot, END, size)
        self.assert_files_equal_emmc(emmc, files)
        self.assertEqual(fake.forbidden, [])
        self.assertEqual(emmc.writes, [])
        self.assertEqual(fake.selected, 0)
        self.assertIn('ALL OK', self.text())
        self.assertIn('unplug the Car Thing for ten seconds', self.lines[-1])
        return fake, files

    def test_exact_command_sequence_and_bytes_with_2_mib_boot_partitions(self):
        fake, files = self.check_full(4096, END)
        expected = doc_commands(files)
        self.assertEqual(fake.commands(), expected)
        self.assertEqual(expected[:3], ['mmc dev 1 0', 'amlmmc key', 'mmc read 0x13000000 0x0 0x1000'])
        self.assertEqual(expected[-11:], [
            'mmc read 0x13000000 0x31a0b0 0x1000',
            'mmc read 0x13000000 0x1000 0x1', 'mmc dev 1 1', 'mmc read 0x13000000 0x1000 0x1',
            'mmc read 0x13000000 0x0 0x1000',
            'mmc dev 1 0', 'mmc read 0x13000000 0x1000 0x1', 'mmc dev 1 2', 'mmc read 0x13000000 0x1000 0x1',
            'mmc read 0x13000000 0x0 0x1000', 'mmc dev 1 0'])
        self.assertEqual(len(expected), 2 + 114 + 4 + 5 + 1)

    def test_exact_command_sequence_and_bytes_with_4_mib_boot_partitions_and_a_tail(self):
        fake, files = self.check_full(8192, END + 5000)
        expected = doc_commands(files)
        self.assertEqual(fake.commands(), expected)
        self.assertEqual(expected[-14:], [
            'mmc read 0x13000000 0x760000 0x1000', 'mmc read 0x13000000 0x761000 0x388',
            'mmc read 0x13000000 0x2000 0x1', 'mmc dev 1 1', 'mmc read 0x13000000 0x2000 0x1',
            'mmc read 0x13000000 0x0 0x1000', 'mmc read 0x13000000 0x1000 0x1000',
            'mmc dev 1 0', 'mmc read 0x13000000 0x2000 0x1', 'mmc dev 1 2', 'mmc read 0x13000000 0x2000 0x1',
            'mmc read 0x13000000 0x0 0x1000', 'mmc read 0x13000000 0x1000 0x1000', 'mmc dev 1 0'])

    def test_every_ram_read_follows_its_own_mmc_read(self):
        fake, files = self.check_full(4096, END)
        reads = [i for i, entry in enumerate(fake.log) if entry[0] == 'bulk' and entry[1].startswith('mmc read')
                 and not entry[1].endswith(' 0x1')]      # the reads around the boot selects are not saved
        for index in reads:
            count = int(fake.log[index][1].split(' ')[4], 16)
            pieces = [('large', 0x13000000 + at, min(0x10000, count * 512 - at)) for at in range(0, count * 512, 0x10000)]
            self.assertEqual(fake.log[index + 1:index + 1 + len(pieces)], pieces)
        self.assertEqual(sum(length for what, _, length in (e for e in fake.log if e[0] != 'bulk')),
                         sum(sectors for _, _, _, sectors in files) * 512 + (2 + 2) * 512)
        self.assertFalse([entry for entry in fake.log if entry[0] == 'mem'])      # bulk is the default

    def test_realistic_contents_zeros_and_identical_boot_partitions(self):
        # Gaps and most of the first 36 MiB are zeros, as on a stock device (guess), and both boot
        # partitions hold the same image. Many reads then return what the buffer already held.
        zeros = [(0, 4097, 73728 - 4097), (0, 73728 + 20480, 131072 - 20480), (1, 2800, 8192 - 2800), (2, 2800, 8192 - 2800)]
        zeros += [(0, first, sectors) for name, first, sectors, _ in DOC_USER_FILES if name.startswith('gap')]
        zeros.append((0, END, 5000))
        emmc = FakeEmmc(END + 5000, 8192, zeros, same_boot=True)
        fake, files = self.check_full(8192, END + 5000, emmc)
        self.assertEqual(emmc.read(1, 0, 8192), emmc.read(2, 0, 8192))
        base = doc_commands(files)
        sent = fake.commands()
        self.assertGreater(len(sent), len(base))
        self.assertEqual([c for c in sent if not c.endswith(' 0x1')][:3], base[:3])
        self.assertEqual(sent[-1], 'mmc dev 1 0')


class WrongPartitionOrSize(Base):
    def test_select_that_answers_success_without_switching_stops(self):
        for hwpart in (1, 2):
            for only in (None, 'boot0.raw,boot1.raw'):
                with self.subTest(hwpart=hwpart, only=only):
                    self.setUp()
                    fake = FakeCarThing(FakeEmmc(END, 4096))
                    fake.add_fault('silent', f'mmc dev 1 {hwpart}', forever=True)
                    code = self.run_main(fake, *(['--only', only] if only else []))
                    self.assert_failed_safely(fake, code)
                    self.assertIn('WrongPartition', self.text())
                    self.assertIn('did not switch', self.text())
                    self.assertEqual(fake.commands()[-2], 'mmc read 0x13000000 0x1000 0x1')

    def test_boot_size_stated_too_small_stops(self):
        fake = FakeCarThing(FakeEmmc(END, 8192))
        code = self.run_main(fake, '--only', 'boot0.raw,boot1.raw', boot=4096)
        self.assert_failed_safely(fake, code)
        self.assertIn('--boot is wrong', self.text())
        self.assertEqual(fake.commands(), ['mmc dev 1 0', 'mmc read 0x13000000 0x1000 0x1',
                                           'mmc dev 1 1', 'mmc read 0x13000000 0x1000 0x1', 'mmc dev 1 0'])

    def test_boot_size_stated_too_large_stops(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        code = self.run_main(fake, '--only', 'boot0.raw,boot1.raw', boot=8192)
        self.assert_failed_safely(fake, code)
        self.assertEqual(fake.commands()[-2], 'mmc read 0x13000000 0x1000 0x1000')

    def test_the_refused_read_changes_nothing_in_the_fake(self):
        emmc = FakeEmmc(END, 4096)
        fake = FakeCarThing(emmc)
        fake.bulk_cmd('mmc dev 1 1')
        before = bytes(fake.ram)
        self.assertEqual(fake.bulk_cmd('mmc read 0x13000000 0x1000 0x1').rstrip(b'\0'), b'failed:')
        self.assertEqual((bytes(fake.ram), fake.selected, emmc.writes, fake.forbidden), (before, 1, [], []))


class Notes(Base):
    def write(self, name, data):
        with open(os.path.join(self._tmp.name, name), 'wb') as handle:
            handle.write(data)

    def test_boot_file_equal_to_the_user_area_start_is_pointed_out(self):
        image = os.urandom(4096 * 512)
        self.write('user-start.raw', image + bytes(512))
        self.write('boot0.raw', image)
        self.write('boot1.raw', image[:-1] + b'\x01')
        self.write('reserved.raw', b'MPT\x0001.00.00' + bytes(100))
        names = ('user-start.raw', 'boot0.raw', 'boot1.raw', 'reserved.raw')
        lines = rc.notes(self._tmp.name, {name: name for name in names}, 4096)
        self.assertEqual(len(lines), 1)
        self.assertIn('boot0.raw holds the same bytes as the start of user-start.raw', lines[0])
        self.assertIn('looks like a select that did not switch', lines[0])
        self.assertNotIn('expected', lines[0])
        self.write('reserved.raw', bytes(100))
        lines = rc.notes(self._tmp.name, {'reserved.raw': 'x', 'boot1.raw': 'x'}, 4096)
        self.assertEqual(len(lines), 1)
        self.assertIn('does not start with MPT', lines[0])
        self.assertEqual(len(rc.notes(self._tmp.name, {'reserved.raw': 'x', 'gone.raw': 'x'}, 4096)), 1)
        self.assertIn('could not look', rc.notes(os.path.join(self._tmp.name, 'no'), {'reserved.raw': 'x'}, 4096)[0])

    def test_identical_boot_files_are_pointed_out_and_never_called_expected(self):
        image = os.urandom(4096 * 512)
        self.write('boot0.raw', image)
        self.write('boot1.raw', image)
        lines = rc.notes(self._tmp.name, {'boot0.raw': 'same', 'boot1.raw': 'same'}, 4096)
        self.assertEqual(len(lines), 1)
        self.assertIn('boot0.raw and boot1.raw are identical', lines[0])
        self.assertIn('if method B shows them different, this capture is wrong', lines[0])
        self.assertNotIn('expected', lines[0])
        # boot files that differ, as on the one device read so far, get no note at all
        self.assertEqual(rc.notes(self._tmp.name, {'boot0.raw': 'one', 'boot1.raw': 'other'}, 4096), [])

    def test_notes_are_printed_and_do_not_stop_a_good_run(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        self.assertEqual(self.run_main(fake, '--only', 'reserved.raw'), 0)
        self.assertIn('NOTE: reserved.raw does not start with MPT', self.text())
        self.setUp()
        emmc = FakeEmmc(END, 4096)
        emmc.patches[(0, 73728)] = b'MPT\x0001.00.00' + bytes(500)
        self.assertEqual(self.run_main(FakeCarThing(emmc), '--only', 'reserved.raw'), 0)
        self.assertNotIn('NOTE', self.text())


class RealTransport(unittest.TestCase):
    """UsbTransport against the fake's USB requests (FakeSoc, FakeUsbDev): what goes on the wire."""

    def setUp(self):
        self.pause, rc.BULK_PAUSE_S = rc.BULK_PAUSE_S, 0
        self.addCleanup(setattr, rc, 'BULK_PAUSE_S', self.pause)
        self.thing = FakeCarThing(FakeEmmc(END, 4096))
        self.soc = FakeSoc(self.thing)
        self.usb = rc.UsbTransport(self.soc)

    def test_constants(self):
        self.assertEqual((self.pause, rc.BULK_REPLY_TIMEOUT_MS, rc.CONTROL_TIMEOUT_MS, rc.BULK_READ_TIMEOUT_MS),
                         (0.2, 5000, 5000, 10000))
        self.assertEqual((self.usb.mem_block, self.usb.large_block, rc.LARGE_PIECE_BYTES), (64, 0x10000, 0x4000))
        self.assertEqual(rc.READ_REQUESTS, ((0xc0, 0x02), (0x40, 0x12), (0xc0, 0x33)))
        self.assertEqual(rc.BULK_IN_ENDPOINT, 0x81)

    def test_bulk_command_goes_through_pyamlboot_with_a_timeout(self):
        reply = self.usb.bulk_cmd('mmc dev 1 0')
        self.assertEqual((type(reply), reply), (bytes, b'success' + bytes(505)))
        self.assertEqual(self.soc.dev.requests, [(0x40, 0x34, 0, 2, 'mmc dev 1 0\0', None)])
        self.assertEqual(self.soc.dev.reads, [(0x81, 512, 5000)])

    def test_control_read_is_request_2_with_a_timeout(self):
        self.thing.ram[0x40:0x80] = bytes(range(64))
        data = self.usb.read_mem(0x13000040, 64)
        self.assertEqual((type(data), data), (bytes, bytes(range(64))))
        self.assertEqual(self.usb.read_mem(0x131fffe0, 32), bytes(self.thing.ram[-32:]))
        self.assertEqual(self.soc.dev.requests, [(0xc0, 0x02, 0x1300, 0x0040, 64, 5000),
                                                 (0xc0, 0x02, 0x131f, 0xffe0, 32, 5000)])
        self.assertEqual(self.soc.dev.reads, [])
        for length in (0, 65, 512, -1):
            with self.assertRaises(rc.Refused):
                self.usb.read_mem(0x13000000, length)
        self.assertEqual(len(self.soc.dev.requests), 2)

    def test_bulk_read_is_request_0x12_and_reads_from_the_bulk_endpoint(self):
        self.thing.bulk_cmd('mmc dev 1 0')
        self.thing.bulk_cmd('mmc read 0x13000000 0x100 0x1000')
        data = self.usb.read_large(0x13008000, 0x10000)
        self.assertEqual((type(data), data), (bytes, self.thing.emmc.read(0, 0x100 + 64, 128)))
        self.assertEqual(self.soc.dev.requests, [
            (0x40, 0x12, 512, 128, struct.pack('<IIII', 0x13008000, 0x10000, 0, 0), 5000)])
        self.assertEqual(self.soc.dev.reads, [(0x81, 0x4000, 10000)] * 4)
        self.assertEqual(self.usb.read_large(0x131ffe00, 512), self.thing.emmc.read(0, 0x100 + 4095, 1))
        self.assertEqual(self.soc.dev.reads[-1], (0x81, 512, 10000))
        self.assertEqual(self.usb.read_large(0x13000000, 0x4200), self.thing.emmc.read(0, 0x100, 33))
        self.assertEqual(self.soc.dev.reads[-2:], [(0x81, 0x4000, 10000), (0x81, 512, 10000)])
        for length in (0, 1, 511, 513, 0x10200, -512):
            with self.assertRaises(rc.Refused):
                self.usb.read_large(0x13000000, length)
        self.assertEqual(len(self.soc.dev.requests), 3)
        self.assertEqual(self.thing.forbidden, [])

    def test_no_other_usb_request_can_be_sent(self):
        # Every request number the vendor program knows (usb_pcd.c), in both directions. Only the
        # two that read RAM get past _control() here; 0x11, write large memory, is the neighbour of
        # 0x12. The third, 0x33, has one form only, and this is not it (test_raw_capture_upload.py).
        known = (0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x11, 0x12, 0x20, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36,
                 0x50, 0x60)
        sent = []
        for request_type in (0x40, 0xc0, 0x41, 0x21, 0x00, 0x80):
            for request in known:
                try:
                    self.usb._control(request_type, request, 0x1300, 0,
                                      16 if request_type & 0x80 else struct.pack('<IIII', 0x13000000, 512, 0, 0))
                    sent.append((request_type, request))
                except rc.Refused:
                    pass
        self.assertEqual(sent, [(0x40, 0x12), (0xc0, 0x02)])
        self.assertEqual([r[:2] for r in self.soc.dev.requests], sent)
        self.assertEqual(self.thing.forbidden, [])

    def test_the_fake_would_notice_a_write_request(self):
        before = bytes(self.thing.ram)
        self.soc.dev.ctrl_transfer(0x40, 0x11, 512, 1, struct.pack('<IIII', 0x13000000, 512, 0, 0))
        self.soc.dev.write(0x02, b'X' * 512)
        self.soc.dev.ctrl_transfer(0x40, 0x01, 0x1300, 0x0200, b'Y' * 64)
        self.soc.dev.ctrl_transfer(0x40, 0x05, 0x1300, 0, b'')
        self.assertEqual(len(self.thing.forbidden), 4)
        self.assertEqual(bytes(self.thing.ram), b'X' * 512 + b'Y' * 64 + before[576:])

    def test_a_short_bulk_read_is_a_short_total_and_stops(self):
        link = rc.ReadOnlyLink(self.usb, 4096, END, 'bulk')
        self.soc.dev.short_at = 3
        with self.assertRaises(rc.DeviceError) as caught:
            link.read_ram(0x13000000, 0x20000)
        self.assertNotIsInstance(caught.exception, rc.UsbFailure)
        self.assertIn('short read of RAM at 0x13000000: 49151 bytes, not 65536', str(caught.exception))
        self.assertEqual(len(self.soc.dev.reads), 3)             # nothing more was asked for
        self.assertEqual(len(self.soc.dev.requests), 1)

    def test_a_timeout_ends_everything_and_nothing_is_sent_twice(self):
        for where in (('control', 2), ('read', 6)):
            with self.subTest(where=where):
                self.setUp()
                link = rc.ReadOnlyLink(self.usb, 4096, END, 'bulk')
                self.soc.dev.timeout_at = where
                with self.assertRaises(rc.UsbFailure):
                    link.read_ram(0x13000000, 0x20000)
                self.assertEqual((len(self.soc.dev.requests), len(self.soc.dev.reads)), (2, 4 if where[0] == 'control' else 6))
                with self.assertRaises(rc.UsbFailure):
                    link.send('mmc dev 1 0')                     # dead, as after the real timeout
                with self.assertRaises(rc.UsbFailure):
                    link.read_ram(0x13000000, 512)

    def test_a_timeout_in_a_control_read_too(self):
        link = rc.ReadOnlyLink(self.usb, 4096, END, 'control')
        self.soc.dev.timeout_at = ('control', 5)
        with self.assertRaises(rc.UsbFailure) as caught:
            link.read_ram(0x13000000, 512)
        self.assertIn('reading RAM at 0x13000100 failed on USB', str(caught.exception))
        self.assertEqual(len(self.soc.dev.requests), 5)

    def test_a_capture_through_the_real_transport_class(self):
        upload = {(0x40, 0x34), (0xc0, 0x33)}
        for ram_read, requests in (('bulk', {(0x40, 0x34), (0x40, 0x12)}), ('control', {(0x40, 0x34), (0xc0, 0x02)}),
                                   ('upload', upload), (None, upload)):
            with self.subTest(ram_read=ram_read), tempfile.TemporaryDirectory() as tmp:
                self.setUp()
                folder = os.path.join(tmp, 'capture')
                lines = []
                code = rc.main(['--boot', '4096', '--end', str(END), '--size', str(END),
                                *(['--ram-read', ram_read] if ram_read else []), '--only', 'boot0.raw,boot1.raw', folder],
                               open_device=lambda: self.usb, say=lines.append)
                self.assertEqual(code, 0, lines)
                for name, hwpart in (('boot0.raw', 1), ('boot1.raw', 2)):
                    with open(os.path.join(folder, name), 'rb') as handle:
                        self.assertEqual(handle.read(), self.thing.emmc.read(hwpart, 0, 4096))
                self.assertEqual({r[:2] for r in self.soc.dev.requests}, requests)
                self.assertEqual({r[0] for r in self.soc.dev.reads}, {0x81})
                self.assertEqual((self.thing.forbidden, self.thing.emmc.writes), ([], []))


class OnlyMode(Base):
    def test_read_back_set_after_a_restore(self):
        emmc = FakeEmmc(END, 4096)
        fake = FakeCarThing(emmc)
        only = 'user-start.raw,reserved.raw,env.raw,boot0.raw,boot1.raw'
        self.assertEqual(self.run_main(fake, '--only', only), 0, self.text())
        files = [('user-start.raw', 0, 0, 73728), ('reserved.raw', 0, 73728, 131072), ('env.raw', 0, 237568, 16384),
                 ('boot0.raw', 1, 0, 4096), ('boot1.raw', 2, 0, 4096)]
        self.assert_files_equal_emmc(emmc, files)
        self.assertEqual(fake.commands(), doc_commands(files))

    def test_boot_only_enters_from_the_user_area_and_sends_no_key(self):
        emmc = FakeEmmc(END, 8192)
        fake = FakeCarThing(emmc, mem_block=64)
        self.assertEqual(self.run_main(fake, '--only', 'boot1.raw', '--ram-read', 'control', boot=8192), 0, self.text())
        self.assert_files_equal_emmc(emmc, [('boot1.raw', 2, 0, 8192)])
        self.assertEqual(fake.commands(), ['mmc dev 1 0', 'mmc read 0x13000000 0x2000 0x1',
                                           'mmc dev 1 2', 'mmc read 0x13000000 0x2000 0x1',
                                           'mmc read 0x13000000 0x0 0x1000', 'mmc read 0x13000000 0x1000 0x1000',
                                           'mmc dev 1 0'])
        memory = [entry for entry in fake.log if entry[0] == 'mem']
        self.assertTrue(all(length <= 64 for _, _, length in memory))
        self.assertEqual(len(memory), 2 * 8 + 8 + 2 * 32768)       # two looks, the sector read in the user area, the file

    def test_no_key_command_when_nothing_chosen_touches_the_key_area(self):
        emmc = FakeEmmc(END, 4096)
        fake = FakeCarThing(emmc)
        self.assertEqual(self.run_main(fake, '--only', 'env.raw, gap-before-env.raw'), 0, self.text())
        files = [('gap-before-env.raw', 0, 204800, 32768), ('env.raw', 0, 237568, 16384)]
        self.assert_files_equal_emmc(emmc, files)
        self.assertNotIn('amlmmc key', fake.commands())
        self.assertEqual(fake.commands(), doc_commands(files))

    def test_bad_only_list_stops_before_usb(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        for only in ('nope', '', 'boot0.raw,boot0.raw', 'gap-tail.raw'):
            self.assertEqual(self.run_main(fake, '--only', only), 2)
        self.assertEqual((self.opened, fake.log, os.path.exists(self.folder)), (0, [], False))


class DryRunAndFolder(Base):
    def test_dry_run_sends_nothing_and_prints_the_exact_sequence(self):
        for boot, size, only in ((4096, END, None), (8192, END + 5000, None), (4096, END, 'env.raw,boot0.raw')):
            self.lines.clear()
            args = ['--dry-run'] + (['--only', only] if only else [])
            self.assertEqual(self.run_main(RuntimeError('USB was touched'), *args, boot=boot, size=size), 0)
            self.assertEqual(self.opened, 0)
            self.assertFalse(os.path.exists(self.folder))
            printed = [line.split('   ')[0] for line in self.lines if line.startswith(('mmc ', 'amlmmc '))]
            emmc = FakeEmmc(size, boot)
            fake = FakeCarThing(emmc)
            self.assertEqual(self.run_main(fake, *args[1:], boot=boot, size=size), 0)
            self.assertEqual(printed, fake.commands())
            self._tmp.cleanup()
            os.mkdir(self._tmp.name)

    def test_dry_run_default_opener_is_not_reached(self):
        code = rc.main(['--boot', '4096', '--end', str(END), '--size', str(END), '--dry-run', self.folder],
                       say=self.lines.append)
        self.assertEqual(code, 0)
        self.assertNotIn('windows_fix', sys.modules)
        self.assertNotIn('usb', sys.modules)

    def test_existing_folder_or_file_is_refused_before_usb(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        os.mkdir(self.folder)
        with open(os.path.join(self.folder, 'boot0.raw'), 'wb') as handle:
            handle.write(b'the first capture')
        for extra in ((), ('--dry-run',), ('--only', 'boot0.raw')):
            self.assertEqual(self.run_main(fake, *extra), 2)
        self.assertEqual((self.opened, fake.log), (0, []))
        self.assertEqual(os.listdir(self.folder), ['boot0.raw'])
        with open(os.path.join(self.folder, 'boot0.raw'), 'rb') as handle:
            self.assertEqual(handle.read(), b'the first capture')
        self.assertIn('already exists', self.text())
        self.folder = os.path.join(self.folder, 'boot0.raw')          # a file, not a folder
        self.assertEqual(self.run_main(fake), 2)
        self.folder = os.path.join(self._tmp.name, 'missing', 'raw')  # nowhere to make it
        self.assertEqual(self.run_main(fake), 2)
        self.assertEqual((self.opened, fake.log), (0, []))

    def test_folder_that_appears_while_the_device_starts_is_not_used(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        folder = self.folder

        def open_device():
            os.mkdir(folder)                      # someone else made it in the meantime
            with open(os.path.join(folder, 'boot0.raw'), 'wb') as handle:
                handle.write(b'not ours')
            return fake
        code = rc.main(['--boot', '4096', '--end', str(END), '--size', str(END), '--only', 'boot0.raw', folder],
                       open_device=open_device, say=self.lines.append)
        self.assertEqual(code, 1)
        self.assertEqual(os.listdir(folder), ['boot0.raw'])
        with open(os.path.join(folder, 'boot0.raw'), 'rb') as handle:
            self.assertEqual(handle.read(), b'not ours')
        self.assertEqual(fake.commands(), ['mmc dev 1 0'])

    def test_a_plan_the_allow_list_refuses_stops_before_usb(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        real_plan = rc.plan
        for bad in (('select', 3), ('read', rc.Area('x', 1, 0, 1), 4097, 1), ('end', 8192), ('read', rc.Area('x', 1, 0, 1), 4095, 2), ('read', rc.Area('x', 0, 0, 1), END, 1)):
            rc.plan = lambda areas, bad=bad: real_plan(areas)[:-1] + [bad, ('select', 0)]
            try:
                self.assertEqual(self.run_main(fake, '--only', 'boot0.raw'), 2)
                self.assertEqual(self.run_main(fake, '--only', 'boot0.raw', '--dry-run'), 2)
            finally:
                rc.plan = real_plan
            self.assertEqual((self.opened, fake.log, os.path.exists(self.folder)), (0, [], False))
            self.assertIn('STOPPED before anything was sent', self.text())

    def test_bad_numbers_stop_before_usb(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        for boot, end, size in ((2048, END, END), (4096, 1234, END), (4096, END, END - 1)):
            self.assertEqual(self.run_main(fake, boot=boot, end=end, size=size), 2)
        self.assertEqual((self.opened, fake.log, os.path.exists(self.folder)), (0, [], False))

    def test_numbers_are_required(self):
        with self.assertRaises(SystemExit) as stop:
            with open(os.devnull, 'w') as quiet:
                old, sys.stderr = sys.stderr, quiet
                try:
                    rc.main([self.folder], open_device=None, say=self.lines.append)
                finally:
                    sys.stderr = old
        self.assertNotEqual(stop.exception.code, 0)

    def test_no_device(self):
        code = self.run_main(rc.DeviceError('could not enter USB burn mode'))
        self.assertEqual(code, 1)
        self.assertFalse(os.path.exists(self.folder))
        self.assertFalse(os.path.exists(rc.ledger_path(self.folder)))
        self.assertIn('STOPPED', self.text())
        self.assertNotIn('TO GO ON', self.text())          # nothing was started, so there is nothing to go on with
        self.assertNotIn('--resume', self.text())


class StaleReads(Base):
    ONLY = 'gap-before-fip_a.raw,env.raw,boot0.raw,boot1.raw'

    def fake(self, zeros=(), same_boot=False, boot=4096):
        return FakeCarThing(FakeEmmc(END, boot, zeros, same_boot))

    def test_quiet_failure_of_any_read_is_caught(self):
        total = sum(c.endswith(' 0x1000') for c in doc_commands([
            ('env.raw', 0, 237568, 16384), ('gap-before-fip_a.raw', 0, 253952, 16384),
            ('boot0.raw', 1, 0, 4096), ('boot1.raw', 2, 0, 4096)]))
        self.assertEqual(total, 10)
        for nth in range(1, total + 1):
            for kind in ('silent', 'half', 'not-last'):
                with self.subTest(nth=nth, kind=kind):
                    self.setUp()
                    fake = self.fake()
                    fake.add_fault(kind, 'mmc read 0x13000000', nth=nth, ends_with=' 0x1000')
                    code = self.run_main(fake, '--only', self.ONLY)
                    self.assert_failed_safely(fake, code)
                    self.assertIn('StaleRead', self.text())

    def test_quiet_failure_between_identical_chunks_is_proven_or_caught(self):
        zeros = [(0, 237568, 16384), (0, 253952, 16384)]
        # Once: the repeat works, the bytes are right, the capture is good.
        fake = self.fake(zeros)
        fake.add_fault('silent', 'mmc read 0x13000000 0x3b000 0x1000')
        self.assertEqual(self.run_main(fake, '--only', self.ONLY), 0, self.text())
        self.assert_files_equal_emmc(fake.emmc, [('env.raw', 0, 237568, 16384),
                                                 ('gap-before-fip_a.raw', 0, 253952, 16384),
                                                 ('boot0.raw', 1, 0, 4096), ('boot1.raw', 2, 0, 4096)])
        # Every time: the read of that chunk never works, so it cannot be proven.
        self.setUp()
        fake = self.fake(zeros)
        fake.add_fault('silent', 'mmc read 0x13000000 0x3b000 0x1000', forever=True)
        self.assert_failed_safely(fake, self.run_main(fake, '--only', self.ONLY))
        self.assertIn('StaleRead', self.text())

    def test_identical_boot_partitions_do_not_hide_a_dead_read(self):
        fake = self.fake(same_boot=True)
        self.assertEqual(self.run_main(fake, '--only', 'boot0.raw,boot1.raw'), 0, self.text())
        self.assertEqual(fake.commands(), [
            'mmc dev 1 0', 'mmc read 0x13000000 0x1000 0x1', 'mmc dev 1 1', 'mmc read 0x13000000 0x1000 0x1',
            'mmc read 0x13000000 0x0 0x1000',
            'mmc dev 1 0', 'mmc read 0x13000000 0x1000 0x1', 'mmc dev 1 2', 'mmc read 0x13000000 0x1000 0x1',
            'mmc read 0x13000000 0x0 0x1000',
            'mmc read 0x131ffe00 0x1 0x1', 'mmc read 0x13000000 0x0 0x1000',     # the last sector had to be proven
            'mmc dev 1 0'])
        self.setUp()
        fake = self.fake(same_boot=True)
        fake.add_fault('silent', 'mmc read', nth=2, forever=True, ends_with=' 0x1000')   # boot1 reads do nothing
        self.assert_failed_safely(fake, self.run_main(fake, '--only', 'boot0.raw,boot1.raw'))
        self.assertIn('StaleRead', self.text())

    def test_proof_reads_that_fail_quietly_are_caught(self):
        for nth in (1, 2):
            with self.subTest(nth=nth):
                self.setUp()
                fake = self.fake(same_boot=True)
                fake.add_fault('silent', 'mmc read 0x13', nth=6 + nth, forever=True)
                self.assert_failed_safely(fake, self.run_main(fake, '--only', 'boot0.raw,boot1.raw'))

    def test_a_partition_of_one_repeated_sector_cannot_be_proven_and_stops(self):
        fake = self.fake([(0, 253952, 16384), (1, 0, 4096)])
        code = self.run_main(fake, '--only', 'gap-before-fip_a.raw,boot0.raw')
        self.assert_failed_safely(fake, code)
        self.assertIn('cannot prove', self.text())

    def test_first_read_is_compared_with_what_the_buffer_held_before(self):
        emmc = FakeEmmc(END, 4096)
        fake = FakeCarThing(emmc)
        fake.ram[:] = emmc.read(1, 0, 4096)        # the buffer happens to hold boot0 already
        self.assertEqual(self.run_main(fake, '--only', 'boot0.raw'), 0, self.text())
        self.assertGreater(len(fake.commands()), 3)          # so the read had to be proven
        self.setUp()
        fake = FakeCarThing(emmc)
        fake.ram[:] = emmc.read(1, 0, 4096)
        fake.add_fault('silent', 'mmc read', forever=True, ends_with=' 0x1000')
        self.assert_failed_safely(fake, self.run_main(fake, '--only', 'boot0.raw'))
        self.assertIn('StaleRead', self.text())

    def test_every_sector_on_the_proof_list_is_tried_before_giving_up(self):
        gap = [(0, 253952, 16384)]
        tried = {1: 'mmc read 0x13000000 0x1 0x1', 0: 'mmc read 0x13000000 0x0 0x1',
                 73728: 'mmc read 0x13000000 0x12000 0x1', 73729: 'mmc read 0x13000000 0x12001 0x1'}
        for zero_too, used in (((), 1), ((1,), 0), ((1, 0), 73728), ((1, 0, 73728), 73729)):
            with self.subTest(zero_too=zero_too):
                self.setUp()
                fake = self.fake(gap + [(0, lba, 1) for lba in zero_too])
                self.assertEqual(self.run_main(fake, '--only', 'gap-before-fip_a.raw'), 0, self.text())
                self.assert_files_equal_emmc(fake.emmc, [('gap-before-fip_a.raw', 0, 253952, 16384)])
                for lba, command in tried.items():
                    self.assertEqual(command in fake.commands(), lba in zero_too or lba == used, command)
        self.setUp()
        fake = self.fake(gap + [(0, lba, 1) for lba in tried])
        self.assert_failed_safely(fake, self.run_main(fake, '--only', 'gap-before-fip_a.raw'))
        self.assertIn('cannot prove', self.text())
        self.assertEqual(rc.PROOF_SECTORS, {0: (1, 0, 73728, 73729), 1: (1, 0, 129, 2), 2: (1, 0, 129, 2)})

    def test_a_part_of_the_buffer_never_seen_before_is_not_trusted(self):
        # A short first read ends at a sector of the buffer this run has not looked at yet. Whatever
        # is there counts as unknown, so the read has to be proven, and here it cannot be.
        fake = FakeCarThing(FakeEmmc(END + 100, 4096))
        fake.add_fault('not-last', 'mmc read 0x13000000 0x760000 0x64')
        code = self.run_main(fake, '--only', 'gap-tail.raw', size=END + 100)
        self.assert_failed_safely(fake, code)
        self.assertIn('StaleRead', self.text())
        self.setUp()
        fake = FakeCarThing(FakeEmmc(END + 100, 4096))
        self.assertEqual(self.run_main(fake, '--only', 'gap-tail.raw', size=END + 100), 0, self.text())
        self.assert_files_equal_emmc(fake.emmc, [('gap-tail.raw', 0, END, 100)])

    def test_known_limit_a_read_that_fills_only_first_and_last_sector_passes(self):
        # The protection looks at the first and the last sector of each read. A read that fills
        # those, skips the middle and still answers success is NOT caught. The README says so;
        # comparing with method B is what catches it.
        fake = self.fake()
        fake.add_fault('middle', 'mmc read 0x13000000 0x3b000 0x1000')
        self.assertEqual(self.run_main(fake, '--only', 'env.raw'), 0)
        with open(os.path.join(self.folder, 'env.raw'), 'rb') as handle:
            self.assertNotEqual(handle.read(), fake.emmc.read(0, 237568, 16384))


class FailClosed(Base):
    ONLY = 'reserved.raw,gap-before-env.raw,boot0.raw,boot1.raw'

    def test_a_failure_at_each_stage(self):
        stages = (
            ('mmc dev 1 0', 1), ('amlmmc key', 1), ('mmc read 0x13000000 0x12000', 1),
            ('mmc read 0x13000000 0x31000', 1), ('mmc read 0x13000000 0x32000', 1),
            ('mmc read 0x13000000 0x39000', 1), ('mmc dev 1 1', 1), ('mmc read 0x13000000 0x0 0x1000', 1),
            ('mmc dev 1 2', 1), ('mmc read 0x13000000 0x0 0x1000', 2), ('mmc dev 1 0', 2),
        )
        for starts_with, nth in stages:
            for kind in ('failed', 'garbage', 'empty', 'usb', 'interrupt'):
                with self.subTest(command=starts_with, nth=nth, kind=kind):
                    self.setUp()
                    fake = FakeCarThing(FakeEmmc(END, 4096))
                    fake.add_fault(kind, starts_with, nth=nth)
                    code = self.run_main(fake, '--only', self.ONLY)
                    self.assert_failed_safely(fake, code, alive=kind != 'usb', go_on=kind in ('usb', 'interrupt'))
                    self.assertFalse(os.path.exists(os.path.join(self.folder, 'SHA256SUMS')))
                    self.assertEqual(self.ledger().of('session-end')[0]['outcome'],
                                     {'usb': 'usb-lost', 'interrupt': 'interrupted'}.get(kind, 'stopped'))

    def test_memory_read_failures(self):
        for kind in ('short', 'usb', 'interrupt'):
            for nth in (1, 16, 17, 24, 25, 40000, 32 + 2 * 32768):   # looks at the buffer, data, and the very last
                with self.subTest(kind=kind, nth=nth):
                    self.setUp()
                    fake = FakeCarThing(FakeEmmc(END, 4096), mem_block=64)
                    fake.add_fault(kind, memory=True, nth=nth)
                    code = self.run_main(fake, '--only', 'boot0.raw,boot1.raw', '--ram-read', 'control')
                    self.assert_failed_safely(fake, code, alive=kind != 'usb', go_on=kind != 'short')
                    self.assertEqual(sum(1 for entry in fake.log if entry[0] == 'mem'), nth)

    def test_bulk_memory_read_failures(self):
        # 1 and 2 look at the buffer, 3 reads the sector the user area must have, 4 to 35 are boot0,
        # 37 to 68 boot1: a timeout, a short count and Ctrl+C at the first, a middle and the last piece.
        for kind in ('short', 'usb', 'interrupt'):
            for nth in (1, 2, 3, 4, 20, 35, 36, 37, 68):
                with self.subTest(kind=kind, nth=nth):
                    self.setUp()
                    fake = FakeCarThing(FakeEmmc(END, 4096))
                    fake.add_fault(kind, memory=True, nth=nth)
                    code = self.run_main(fake, '--only', 'boot0.raw,boot1.raw')
                    self.assert_failed_safely(fake, code, alive=kind != 'usb', go_on=kind != 'short')
                    memory = [entry for entry in fake.log if entry[0] != 'bulk']
                    self.assertEqual((len(memory), {entry[0] for entry in memory}), (nth, {'large'}))
                    self.assertEqual(sorted(os.listdir(self.folder)),
                                     [] if nth <= 3 else ['boot0.raw.partial'] if nth <= 35 else
                                     ['boot0.raw'] if nth == 36 else ['boot0.raw', 'boot1.raw.partial'])
                    if kind == 'usb':       # the device is dead: nothing was tried again but the last select
                        self.assertEqual(fake.log[-2][0], 'large')
                        self.assertIn('did not get through', self.text())

    def test_select_that_fails_is_never_followed_by_a_read(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        fake.add_fault('failed', 'mmc dev 1 1')
        self.assert_failed_safely(fake, self.run_main(fake, '--only', 'boot0.raw,boot1.raw'))
        self.assertEqual(fake.commands(), ['mmc dev 1 0', 'mmc read 0x13000000 0x1000 0x1', 'mmc dev 1 1', 'mmc dev 1 0'])

    def test_success_is_reported_only_after_the_final_select(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        fake.add_fault('failed', 'mmc dev 1 0', nth=2, forever=True)      # the first one starts the run
        code = self.run_main(fake, '--only', 'boot0.raw')
        self.assertEqual(code, 1)
        self.assertEqual(os.listdir(self.folder), ['boot0.raw'])      # read and recorded, and still no capture
        self.assertEqual([r['outcome'] for r in self.ledger().of('session-end')], ['stopped'])
        self.assertFalse(self.ledger().of('complete'))
        self.assertEqual(fake.commands()[-2:], ['mmc dev 1 0', 'mmc dev 1 0'])
        self.assertIn('did not get through', self.text())
        self.assertNotIn('ALL OK', self.text())

    def test_a_file_changed_on_disk_before_the_end_stops_the_run(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        real_send = rc.ReadOnlyLink.send
        folder = self.folder

        def send(link, text):
            if text == 'mmc dev 1 2':
                with open(os.path.join(folder, 'boot0.raw'), 'r+b') as handle:
                    handle.write(b'X')
            real_send(link, text)
        rc.ReadOnlyLink.send = send
        try:
            code = self.run_main(fake, '--only', 'boot0.raw,boot1.raw')
        finally:
            rc.ReadOnlyLink.send = real_send
        self.assert_failed_safely(fake, code, go_on=False, changed=('boot0.raw',))
        self.assertIn('different hash', self.text())

    def test_a_file_that_is_wrong_on_disk_when_it_is_finished_gets_no_name_and_no_ledger_line(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        real_fsync = os.fsync
        folder = self.folder
        calls = []

        def fsync(fd):
            real_fsync(fd)
            partial = os.path.join(folder, 'boot0.raw.partial')
            if os.path.exists(partial) and not calls:          # the disk gives back something else
                calls.append(1)
                with open(partial, 'r+b') as handle:
                    handle.seek(1000000)
                    handle.write(b'X')
        os.fsync = fsync
        try:
            code = self.run_main(fake, '--only', 'boot0.raw,boot1.raw')
        finally:
            os.fsync = real_fsync
        self.assert_failed_safely(fake, code, go_on=False)
        self.assertEqual(calls, [1])
        self.assertIn('boot0.raw reads back from disk with a different hash', self.text())
        self.assertEqual(os.listdir(self.folder), ['boot0.raw.partial'])
        self.assertEqual(self.ledger().of('file'), [])
        self.assertNotIn('mmc dev 1 2', fake.commands())

    def test_a_rename_that_fails_midway_is_reported_truthfully(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        real_rename = os.rename
        calls = []

        def rename(old, new):
            calls.append(new)
            if len(calls) == 2:
                raise PermissionError('the file is in use')
            real_rename(old, new)
        os.rename = rename
        try:
            code = self.run_main(fake, '--only', 'boot0.raw,boot1.raw')
        finally:
            os.rename = real_rename
        self.assertEqual(code, 1)
        self.assertEqual(sorted(os.listdir(self.folder)), ['boot0.raw', 'boot1.raw.partial'])
        self.assertEqual([r['name'] for r in self.ledger().of('file')], ['boot0.raw'])   # nothing claims boot1
        self.assertEqual(self.ledger().of('session-end')[0]['outcome'], 'pc-error')
        self.assertIn('is not a capture: it has no SHA256SUMS', self.text())
        self.assertIn('whatever its files are called', self.text())
        self.assertNotIn('ALL OK', self.text())
        self.assertNotIn('finished no file', self.text())

    def test_nothing_is_ever_sent_but_the_three_forms(self):
        import re
        allowed = re.compile(r'mmc dev 1 [012]|amlmmc key|mmc read 0x13[01][0-9a-f]{5} 0x[0-9a-f]+ 0x[0-9a-f]+')
        fake = FakeCarThing(FakeEmmc(END + 77, 8192, [(0, 253952, 16384), (0, END, 77)], same_boot=True))
        self.assertEqual(self.run_main(fake, boot=8192, size=END + 77), 0, self.text())
        for command in fake.commands():
            self.assertTrue(allowed.fullmatch(command), command)
        self.assertEqual(fake.forbidden, [])


if __name__ == '__main__':
    unittest.main()

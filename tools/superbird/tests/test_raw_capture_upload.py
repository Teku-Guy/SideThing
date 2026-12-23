"""Tests for the upload RAM read of raw_capture.py (--ram-read upload, the default): `upload mem`
and USB request 0x33, the requests of superbird-tool's partition dump pointed at the RAM buffer.

Against the fake device only. Whether a real Car Thing answers `upload mem` as the vendor source
reads is not known (guess).
"""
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
from test_raw_capture import END, Base, doc_commands, doc_files  # noqa: E402

ONLY = 'gap-before-fip_a.raw,boot0.raw,boot1.raw'
FILES = [('gap-before-fip_a.raw', 0, 253952, 16384), ('boot0.raw', 1, 0, 4096), ('boot1.raw', 2, 0, 4096)]
HEADER_64K = struct.pack('<II', 0xefe8, 0x10000) + bytes(8)


def without_uploads(commands):
    return [text for text in commands if not text.startswith('upload ')]


def upload_calls(address, length):
    """What one read_ram(address, length) puts in the fake's log."""
    calls = [('bulk', f'upload mem {hex(address)} normal {hex(length)}')]
    for at in range(0, length, 0x10000):
        calls += [('uphdr',), ('updata', min(0x10000, length - at))]
    return calls


class UploadBase(Base):
    def run_upload(self, fake, *args, **numbers):
        return self.run_main(fake, '--ram-read', 'upload', *args, **numbers)


class UploadAllowList(unittest.TestCase):
    def link(self, ram_read='upload'):
        self.fake = FakeCarThing(FakeEmmc(END, 4096))
        return rc.ReadOnlyLink(self.fake, 4096, END, ram_read)

    FORBIDDEN = (
        'upload store bootloader normal 0x200000', 'upload store 0x13000000 normal 0x200', 'upload mem',
        'upload mem 0x13000000', 'upload mem 0x13000000 normal', 'upload mem 0x13000000 normal 0x200 0x200',
        'upload mem 0x13000000 sparse 0x200', 'upload mem 0x13000000 bootloader 0x200', 'upload mem dtb normal 0x200',
        'upload mem bootloader normal 0x200', 'upload key 0x13000000 normal 0x200', 'upload nand 0x13000000 normal 0x200',
        'upload sdmmc 0x13000000 normal 0x200', 'download mem 0x13000000 normal 0x200', 'download mem dtb normal 0x200',
        'download store boot_a normal 0x200', 'download get_status', 'upload get_status', 'upload is_ready',
        'upload mem 0x13000000 normal 512', 'upload mem 318767104 normal 0x200', 'upload mem 13000000 normal 0x200',
        'upload mem 0X13000000 normal 0x200', 'upload mem 0x13000000 normal 0X200', 'upload mem 0x13000000 NORMAL 0x200',
        'Upload mem 0x13000000 normal 0x200', 'UPLOAD MEM 0x13000000 NORMAL 0x200', 'upload  mem 0x13000000 normal 0x200',
        'upload mem  0x13000000 normal 0x200', 'upload mem 0x13000000 normal 0x200 ', ' upload mem 0x13000000 normal 0x200',
        'upload mem 0x13000000 normal 0x200\n', 'upload mem 0x13000000 normal 0x200;reset',
        'upload mem 0x13000000 normal 0x200\nmmc write 0x13000000 0x0 0x1', 'upload mem 0x13000000 normal 0x200\0x',
        'upload mem 0x013000000 normal 0x200', 'upload mem 0x13000000 normal 0x0200', 'upload mem 0x13000000 normal 0x00000200',
        'upload mem 0x13000000 normal 0x', 'upload mem 0x normal 0x200', 'upload mem -0x13000000 normal 0x200',
        'upload mem 0x13000000 normal -0x200', 'upload mem 0x1300000g normal 0x200',
        # whole sectors only, inside the 2 MiB buffer
        'upload mem 0x13000000 normal 0x0', 'upload mem 0x13000000 normal 0x1', 'upload mem 0x13000000 normal 0x1ff',
        'upload mem 0x13000000 normal 0x201', 'upload mem 0x13000000 normal 0x64', 'upload mem 0x13000001 normal 0x200',
        'upload mem 0x130001ff normal 0x200', 'upload mem 0x13000100 normal 0x200', 'upload mem 0x12fffe00 normal 0x200',
        'upload mem 0x12fffe00 normal 0x400', 'upload mem 0x13200000 normal 0x200', 'upload mem 0x131ffe00 normal 0x400',
        'upload mem 0x13000000 normal 0x200200', 'upload mem 0x13000000 normal 0x400000', 'upload mem 0x0 normal 0x200',
        'upload mem 0x1000000 normal 0x200000', 'upload mem 0x1080000 normal 0x200', 'upload mem 0xfffa0000 normal 0x200',
        'upload mem 0x13000000 normal 0xffffffff', 'upload mem 0xfffffe00 normal 0x200', 'upload mem 0x73000000 normal 0x200',
    )

    def test_every_other_upload_or_download_is_refused_and_never_sent(self):
        for ram_read in rc.RAM_READS:
            for text in self.FORBIDDEN:
                link = self.link(ram_read)
                link.send('mmc dev 1 0')
                before = list(self.fake.log)
                for call in (link.send, link.pretend, link.expect_refusal, link.check):
                    with self.assertRaises(rc.Refused, msg=(ram_read, text, call.__name__)):
                        call(text)
                self.assertEqual(self.fake.log, before, f'{text!r} reached the device')
                self.assertEqual(self.fake.forbidden, [])

    def test_the_allowed_form(self):
        link = self.link()
        self.assertEqual(rc.cmd_upload(0x13000000, 0x200000), 'upload mem 0x13000000 normal 0x200000')
        self.assertEqual(link.check('upload mem 0x13000000 normal 0x200000'), ('upload', 0x13000000, 0x200000))
        self.assertEqual(link.check('upload mem 0x13000000 normal 0x200'), ('upload', 0x13000000, 0x200))
        self.assertEqual(link.check('upload mem 0x131ffe00 normal 0x200'), ('upload', 0x131ffe00, 0x200))
        self.assertEqual(link.check('upload mem 0x13000200 normal 0x1ffe00'), ('upload', 0x13000200, 0x1ffe00))
        self.assertEqual(self.fake.log, [])

    def test_only_read_ram_sends_it_and_only_with_the_upload_read(self):
        text = 'upload mem 0x13000000 normal 0x200'
        link = self.link()
        for call in (link.send, link.expect_refusal):
            with self.assertRaises(rc.Refused):
                call(text)
        link.pretend(text)                              # checked, tracked as nothing, not sent
        self.assertEqual((self.fake.log, link.selected, link.key_sent), ([], None, False))
        for ram_read in ('control', 'bulk'):
            link = self.link(ram_read)
            for call in (link.check, link.send, link.pretend, link.expect_refusal):
                with self.assertRaises(rc.Refused, msg=ram_read):
                    call(text)
            link.read_ram(0x13000000, 512)
            self.assertNotIn('bulk', [entry[0] for entry in self.fake.log])

    def test_ram_reads_are_whole_sectors_inside_the_buffer(self):
        link = self.link()
        for address, length in ((0x13000000, 0), (0x13000000, 1), (0x13000000, 64), (0x13000000, 511), (0x13000000, 513),
                                (0x13000001, 512), (0x130001ff, 512), (0x13000100, 512), (0x12fffe00, 512),
                                (0x13200000, 512), (0x131ffe00, 1024), (0x13000000, 0x200200), (0, 512),
                                (0xfffa0000, 512), (0x13000000, -512), (0x131fffff, 1)):
            with self.assertRaises(rc.Refused, msg=(hex(address), length)):
                link.read_ram(address, length)
        self.assertEqual(self.fake.log, [])

    def test_the_fake_would_notice_the_other_uploads_and_downloads(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        sent = ('upload store bootloader normal 0x200000', 'download mem 0x13000000 normal 0x200',
                'upload mem 0x12fffe00 normal 0x400', 'upload mem 0x13000000 normal 0x200200', 'upload mem 0x1000000 normal 512',
                'upload mem dtb normal 0x200', 'upload mem 0x13000000 sparse 0x200')
        for text in sent:
            self.assertEqual(fake.bulk_cmd(text).rstrip(b'\0'), b'failed:', text)
        self.assertEqual(len(fake.forbidden), len(sent))
        self.assertEqual(fake.upload, [0, 0, 0])


class UploadFakeModel(unittest.TestCase):
    """Pins the fake's upload to the vendor source (optimus_buffer_manager.c, usb_pcd.c at fd61b370)."""

    def setUp(self):
        self.fake = FakeCarThing(FakeEmmc(END, 4096))
        self.fake.bulk_cmd('mmc dev 1 0')
        self.fake.bulk_cmd('mmc read 0x13000000 0x100 0x1000')

    def header(self):
        return struct.unpack('<II', self.fake.upload_header()[:8])

    def test_pieces_of_64_kib_and_a_shorter_last_one(self):
        self.assertEqual(self.fake.bulk_cmd('upload mem 0x13000200 normal 0x28200').rstrip(b'\0'), b'success')
        got = b''
        for length in (0x10000, 0x10000, 0x8200):
            header = self.fake.upload_header()
            self.assertEqual(header, struct.pack('<II', 0xefe8, length) + bytes(8))     # the rest of "success" is zeros
            got += self.fake.upload_data(length)
        self.assertEqual(got, bytes(self.fake.ram[0x200:0x28400]))
        self.assertEqual(got, self.fake.emmc.read(0, 0x101, 0x141))
        self.assertEqual(self.header(), (0xefe8, 0))            # nothing left: 0 bytes are announced
        self.assertEqual(self.fake.upload_data(512), b'')       # and a packet of no bytes is sent
        self.assertEqual((self.fake.forbidden, self.fake.emmc.writes), ([], []))

    def test_no_upload_was_set_up(self):
        self.assertEqual(self.header(), (0xefe8, 0))
        fake = FakeCarThing(FakeEmmc(END, 4096))
        with self.assertRaises(OSError):                        # nothing waits on bulk IN: the PC times out
            fake.upload_data(512)
        self.assertTrue(fake.dead)

    def test_a_header_asked_again_offers_the_same_piece(self):
        self.fake.bulk_cmd('upload mem 0x13000000 normal 0x20000')
        self.assertEqual(self.header(), (0xefe8, 0x10000))
        self.assertEqual(self.fake.upload_data(0x4000), bytes(self.fake.ram[:0x4000]))
        self.assertEqual(self.header(), (0xefe8, 0x10000))      # the piece was not finished: it starts again
        self.assertEqual(self.fake.upload_data(0x10000), bytes(self.fake.ram[:0x10000]))
        self.assertEqual(self.header(), (0xefe8, 0x10000))
        self.assertEqual(self.fake.upload_data(0x10000), bytes(self.fake.ram[0x10000:0x20000]))

    def test_a_command_takes_away_what_waited_and_a_new_upload_starts_again(self):
        self.fake.bulk_cmd('upload mem 0x13000000 normal 0x20000')
        self.header()
        self.fake.bulk_cmd('mmc read 0x13000000 0x200 0x1')
        self.assertIsNone(self.fake.bulk_in)
        self.assertEqual(self.header(), (0xefe8, 0x10000))      # the old upload is still the one set up
        self.fake.bulk_cmd('upload mem 0x13000400 normal 0x200')
        self.assertEqual(self.header(), (0xefe8, 0x200))
        self.assertEqual(self.fake.upload_data(0x200), bytes(self.fake.ram[0x400:0x600]))

    def test_an_upload_of_no_bytes_is_refused_by_the_device(self):
        self.assertEqual(self.fake.bulk_cmd('upload mem 0x13000000 normal 0x0').rstrip(b'\0'), b'failed:')

    def test_nothing_changes_ram_or_emmc(self):
        before = bytes(self.fake.ram)
        self.fake.bulk_cmd('upload mem 0x13000000 normal 0x200000')
        for _ in range(32):
            self.header()
            self.fake.upload_data(0x10000)
        self.assertEqual(bytes(self.fake.ram), before)
        self.assertEqual((self.fake.forbidden, self.fake.emmc.writes), ([], []))


class UploadRead(unittest.TestCase):
    def setUp(self):
        self.fake = FakeCarThing(FakeEmmc(END, 4096))
        self.link = rc.ReadOnlyLink(self.fake, 4096, END)
        self.link.send('mmc dev 1 0')
        self.link.send('mmc read 0x13000000 0x100 0x1000')
        del self.fake.log[:]

    def test_it_is_the_default(self):
        self.assertEqual((rc.RAM_READS[0], self.link.ram_read), ('upload', 'upload'))

    def test_data_and_the_exact_calls(self):
        for address, length in ((0x13000000, 512), (0x131ffe00, 512), (0x13000200, 0x28000), (0x13000000, 0x10000),
                                (0x13000000, 0x10200), (0x13000000, 0xfe00), (0x13000000, 0x200000),
                                (0x13000400, 0x1ffc00)):
            with self.subTest(address=hex(address), length=length):
                del self.fake.log[:]
                data = self.link.read_ram(address, length)
                self.assertEqual((type(data), len(data)), (bytes, length))
                self.assertTrue(data == bytes(self.fake.ram[address - 0x13000000:address - 0x13000000 + length]))
                self.assertEqual(self.fake.log, upload_calls(address, length))
        self.assertEqual((self.fake.forbidden, self.fake.emmc.writes), ([], []))

    def test_a_reply_other_than_success_stops_before_any_request(self):
        for kind in ('failed', 'garbage', 'empty', 'failed-inside'):
            with self.subTest(kind=kind):
                self.setUp()
                self.fake.add_fault(kind, 'upload mem')
                with self.assertRaises(rc.DeviceError) as caught:
                    self.link.read_ram(0x13000000, 0x20000)
                self.assertNotIsInstance(caught.exception, rc.UsbFailure)
                self.assertEqual(self.fake.log, [('bulk', 'upload mem 0x13000000 normal 0x20000')])

    def test_an_upload_the_device_did_not_set_up_is_noticed_at_the_header(self):
        # `success` and nothing done: the device announces what is left of the upload before (here
        # none, 0 bytes), not the piece that is due. Nothing is read from the bulk endpoint.
        self.fake.add_fault('silent', 'upload mem')
        with self.assertRaises(rc.DeviceError) as caught:
            self.link.read_ram(0x13000000, 0x20000)
        self.assertNotIsInstance(caught.exception, rc.UsbFailure)
        self.assertIn('did not announce the 65536 bytes of RAM at 0x13000000', str(caught.exception))
        self.assertEqual(self.fake.log[1:], [('uphdr',)])

    def test_a_stale_upload_of_another_size_is_noticed(self):
        self.link.read_ram(0x13000000, 0x10000)                 # finished: 0 bytes are left of it
        self.fake.bulk_cmd('upload mem 0x13000000 normal 0x30000')     # as if an earlier one were still set up
        self.fake.upload_header()
        self.fake.upload_data(0x10000)
        del self.fake.log[:]
        self.fake.add_fault('silent', 'upload mem')
        with self.assertRaises(rc.DeviceError):                 # asks for 512 bytes, is offered 64 KiB of the old one
            self.link.read_ram(0x13000200, 512)
        self.assertEqual(self.fake.log[1:], [('uphdr',)])

    def test_a_wrong_header_stops_and_its_data_is_not_read(self):
        for kind in ('short', 'long', 'magic', 'less', 'more', 'zero'):
            for nth in (1, 2, 3):
                with self.subTest(kind=kind, nth=nth):
                    self.setUp()
                    self.fake.add_fault(kind, upload='header', nth=nth)
                    with self.assertRaises(rc.DeviceError) as caught:
                        self.link.read_ram(0x13000000, 0x28000)
                    self.assertNotIsInstance(caught.exception, rc.UsbFailure)
                    self.assertIn('did not announce', str(caught.exception))
                    self.assertEqual(self.fake.log, upload_calls(0x13000000, 0x28000)[:2 * nth])
                    self.assertFalse(self.fake.dead)

    def test_short_data_stops(self):
        for nth in (1, 2, 3):
            with self.subTest(nth=nth):
                self.setUp()
                self.fake.add_fault('short', upload='data', nth=nth)
                with self.assertRaises(rc.DeviceError) as caught:
                    self.link.read_ram(0x13000000, 0x28000)
                self.assertNotIsInstance(caught.exception, rc.UsbFailure)
                self.assertIn('short read of RAM at ' + hex(0x13000000 + (nth - 1) * 0x10000), str(caught.exception))
                self.assertEqual(self.fake.log, upload_calls(0x13000000, 0x28000)[:1 + 2 * nth])

    def test_a_usb_loss_at_each_step_ends_everything_and_nothing_is_sent_twice(self):
        steps = [({'starts_with': 'upload mem'}, 1)]
        steps += [({'upload': what, 'nth': nth}, 2 * nth + (what == 'data')) for what in ('header', 'data') for nth in (1, 2, 3)]
        for fault, calls in steps:
            with self.subTest(fault=fault):
                self.setUp()
                self.fake.add_fault('usb', **fault)
                with self.assertRaises(rc.UsbFailure):
                    self.link.read_ram(0x13000000, 0x28000)
                self.assertEqual(self.fake.log, upload_calls(0x13000000, 0x28000)[:calls])
                self.assertTrue(self.fake.dead)
                for again in (lambda: self.link.read_ram(0x13000000, 512), lambda: self.link.send('mmc dev 1 0')):
                    with self.assertRaises(rc.UsbFailure):
                        again()

    def test_ctrl_c_is_not_swallowed(self):
        for fault in ({'starts_with': 'upload mem'}, {'upload': 'header', 'nth': 2}, {'upload': 'data', 'nth': 2}):
            self.setUp()
            self.fake.add_fault('interrupt', **fault)
            with self.assertRaises(KeyboardInterrupt):
                self.link.read_ram(0x13000000, 0x28000)

    def test_a_transport_that_answers_other_things(self):
        class Answers:
            def __init__(self, header, data=b''):
                self.header, self.data, self.calls = header, data, []

            def bulk_cmd(self, text):
                self.calls.append(text)
                return b'success'

            def upload_header(self):
                self.calls.append('header')
                return self.header

            def upload_data(self, length):
                self.calls.append(length)
                return self.data

        good = struct.pack('<II', 0xefe8, 512)
        for header in (b'', good, good + bytes(7), good + bytes(9), bytes(16), b'success' + bytes(9),
                       struct.pack('<II', 0xefe8, 0x10000) + bytes(8), struct.pack('<II', 0xefe9, 512) + bytes(8),
                       struct.pack('<II', 512, 0xefe8) + bytes(8), struct.pack('>II', 0xefe8, 512) + bytes(8),
                       struct.pack('<II', 0xefe8, 0) + bytes(8), struct.pack('<II', 0x1efe8, 512) + bytes(8)):
            transport = Answers(header)
            with self.assertRaises(rc.DeviceError, msg=header):
                rc.ReadOnlyLink(transport, 4096, END).read_ram(0x13000000, 512)
            self.assertEqual(transport.calls, ['upload mem 0x13000000 normal 0x200', 'header'])
        for data in (b'', bytes(511), bytes(513), bytes(1024)):
            transport = Answers(good + b'whatever', data)
            with self.assertRaises(rc.DeviceError, msg=len(data)):
                rc.ReadOnlyLink(transport, 4096, END).read_ram(0x13000000, 512)
        transport = Answers(bytearray(good + b'\xff' * 8), bytearray(b'x' * 512))      # the last 8 bytes mean nothing
        self.assertEqual(rc.ReadOnlyLink(transport, 4096, END).read_ram(0x13000000, 512), b'x' * 512)


class UploadCapture(UploadBase):
    def test_a_full_capture_reads_every_file_right(self):
        for boot, size, flag in ((4096, END, True), (8192, END + 77, False)):
            with self.subTest(boot=boot):
                self.setUp()
                emmc = FakeEmmc(size, boot)
                fake = FakeCarThing(emmc)
                # no --ram-read at all the first time: upload is the default
                code = (rc.main(['--boot', str(boot), '--end', str(END), '--size', str(size), self.folder],
                                open_device=lambda: fake, say=self.lines.append)
                        if not flag else self.run_upload(fake, boot=boot, size=size))
                self.assertEqual(code, 0, self.text())
                files = doc_files(boot, END, size)
                self.assert_files_equal_emmc(emmc, files)
                self.assertEqual(without_uploads(fake.commands()), doc_commands(files))
                self.assertEqual((fake.forbidden, emmc.writes, fake.selected), ([], [], 0))
                self.assertEqual({entry[0] for entry in fake.log}, {'bulk', 'uphdr', 'updata'})
                self.assertEqual([r['ram_read'] for r in self.ledger().of('session')], ['upload'])
                self.assertIn(f'ALL OK: {len(files)} files', self.text())

    def test_every_mmc_read_is_followed_by_the_upload_of_what_it_read(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        self.assertEqual(self.run_upload(fake, '--only', ONLY), 0, self.text())
        reads = [i for i, entry in enumerate(fake.log) if entry[0] == 'bulk' and entry[1].startswith('mmc read')
                 and not entry[1].endswith(' 0x1')]
        self.assertEqual(len(reads), 4 + 1 + 1)
        for index in reads:
            count = int(fake.log[index][1].split(' ')[4], 16)
            calls = upload_calls(0x13000000, count * 512)
            self.assertEqual(fake.log[index + 1:index + 1 + len(calls)], calls)
        # Every upload is whole sectors of the buffer, and everything it announced was read.
        uploads = [entry[1].split(' ') for entry in fake.log if entry[0] == 'bulk' and entry[1].startswith('upload')]
        for _, media, address, kind, length in uploads:
            self.assertEqual((media, kind), ('mem', 'normal'))
            address, length = int(address, 16), int(length, 16)
            self.assertTrue(0x13000000 <= address and address + length <= 0x13200000 and length >= 512)
            self.assertEqual((address % 512, length % 512), (0, 0))
        self.assertEqual(sum(entry[1] for entry in fake.log if entry[0] == 'updata'),
                         sum(int(u[4], 16) for u in uploads))
        self.assertEqual(sum(1 for entry in fake.log if entry[0] == 'uphdr'),
                         sum(-(-int(u[4], 16) // 0x10000) for u in uploads))

    def test_stale_reads_are_still_caught(self):
        for kind in ('silent', 'half', 'not-last', 'middle'):
            with self.subTest(kind=kind):
                self.setUp()
                fake = FakeCarThing(FakeEmmc(END, 4096))
                fake.add_fault(kind, 'mmc read 0x13000000 0x3f000')
                code = self.run_upload(fake, '--only', ONLY)
                if kind == 'middle':            # the first and the last sector are right: only method B catches that
                    self.assertEqual(code, 0, self.text())
                    continue
                self.assert_failed_safely(fake, code, go_on=False)
                self.assertIn('StaleRead', self.text())

    def test_dry_run_names_the_upload_and_sends_nothing(self):
        self.assertEqual(self.run_upload(RuntimeError('USB was touched'), '--dry-run'), 0)
        self.assertEqual(self.opened, 0)
        self.assertIn('`upload mem <address> normal <bytes>`', self.text())
        self.lines.clear()
        self.assertEqual(self.run_main(RuntimeError('USB was touched'), '--dry-run', '--ram-read', 'control'), 0)
        self.assertNotIn('upload', self.text())


class UploadFailClosed(UploadBase):
    # In a capture of ONLY: uploads 1 and 2 look at the buffer after the first select, 3 to 6 are the
    # four chunks of the gap (32 pieces each), 7 is the sector the user area must have, 8 is boot0,
    # 9 the sector the user area must have once more, 10 is boot1.
    PIECES_BEFORE = {1: 0, 2: 1, 3: 2, 4: 34, 5: 66, 6: 98, 7: 130, 8: 131, 9: 163, 10: 164}
    FOLDER_AFTER = {1: [], 2: [], 7: ['gap-before-fip_a.raw'], 8: ['boot0.raw.partial', 'gap-before-fip_a.raw'],
                    9: ['boot0.raw', 'gap-before-fip_a.raw'], 10: ['boot0.raw', 'boot1.raw.partial', 'gap-before-fip_a.raw']}

    def test_a_usb_loss_or_ctrl_c_at_each_step(self):
        for kind in ('usb', 'interrupt'):
            for upload in sorted(self.PIECES_BEFORE):
                for step in ('command', 'header', 'data'):
                    with self.subTest(kind=kind, upload=upload, step=step):
                        self.setUp()
                        fake = FakeCarThing(FakeEmmc(END, 4096))
                        if step == 'command':
                            fake.add_fault(kind, 'upload mem', nth=upload)
                        else:
                            fake.add_fault(kind, upload=step, nth=self.PIECES_BEFORE[upload] + 1)
                        code = self.run_upload(fake, '--only', ONLY)
                        self.assert_failed_safely(fake, code, alive=kind != 'usb', go_on=True)
                        self.assertEqual(sum(1 for c in fake.commands() if c.startswith('upload')), upload)
                        self.assertEqual(sorted(os.listdir(self.folder)),
                                         self.FOLDER_AFTER.get(upload, ['gap-before-fip_a.raw.partial']))
                        self.assertEqual(self.ledger().of('session-end')[0]['outcome'],
                                         'usb-lost' if kind == 'usb' else 'interrupted')
                        if kind == 'usb':       # the device is dead: nothing was tried again but the last select
                            self.assertEqual(fake.log[-1], ('bulk', 'mmc dev 1 0'))
                            self.assertEqual(fake.log[-2][0], {'command': 'bulk', 'header': 'uphdr', 'data': 'updata'}[step])
                            self.assertEqual(sum(1 for e in fake.log if e[0] == 'uphdr'),
                                             self.PIECES_BEFORE[upload] + (step != 'command'))
                            self.assertIn('did not get through', self.text())

    def test_a_usb_loss_at_the_last_piece_of_a_file(self):
        fake = FakeCarThing(FakeEmmc(END, 4096))
        fake.add_fault('usb', upload='data', nth=2 + 4 * 32)
        code = self.run_upload(fake, '--only', ONLY)
        self.assert_failed_safely(fake, code, alive=False, go_on=True)
        self.assertEqual(os.listdir(self.folder), ['gap-before-fip_a.raw.partial'])
        self.assertEqual(self.ledger().of('file'), [])

    def test_what_the_device_gets_wrong_stops_the_capture_for_good(self):
        faults = [(kind, {'upload': 'header', 'nth': nth}) for kind in ('short', 'long', 'magic', 'less', 'more', 'zero')
                  for nth in (1, 3, 40, 2 + 4 * 32, 2 + 4 * 32 + 1)]
        faults += [('short', {'upload': 'data', 'nth': nth}) for nth in (1, 3, 40, 2 + 4 * 32, 2 + 4 * 32 + 4)]
        faults += [(kind, {'starts_with': 'upload mem', 'nth': nth}) for kind in ('failed', 'garbage', 'empty', 'silent')
                   for nth in (1, 3, 6, 7, 10)]
        for kind, fault in faults:
            with self.subTest(kind=kind, fault=fault):
                self.setUp()
                fake = FakeCarThing(FakeEmmc(END, 4096))
                fake.add_fault(kind, **fault)
                code = self.run_upload(fake, '--only', ONLY)
                self.assert_failed_safely(fake, code, go_on=False)
                self.assertEqual(self.ledger().of('session-end')[0]['outcome'], 'stopped')
                self.assertNotIn('SHA256SUMS', os.listdir(self.folder))

    def test_nothing_outside_the_allow_list_in_any_failed_run(self):
        # assert_failed_safely checks fake.forbidden and the eMMC's writes each time; this one counts.
        fake = FakeCarThing(FakeEmmc(END, 4096))
        fake.add_fault('usb', upload='header', nth=50)
        self.run_upload(fake, '--only', ONLY)
        for entry in fake.log:
            if entry[0] == 'bulk':
                self.assertRegex(entry[1], r'^(mmc dev 1 [012]|amlmmc key|mmc read 0x13[0-9a-f]{6} 0x[0-9a-f]+ 0x[0-9a-f]+|'
                                           r'upload mem 0x13[0-9a-f]{6} normal 0x[0-9a-f]+)$')
            else:
                self.assertIn(entry[0], ('uphdr', 'updata'))


class UploadResume(UploadBase):
    def setUp(self):
        super().setUp()
        self.emmc = FakeEmmc(END, 4096)

    def session(self, ram_read, *args, fault=None):
        self.lines = []
        fake = FakeCarThing(self.emmc)
        if fault:
            fake.add_fault('usb', **fault)
        code = self.run_main(fake, '--only', ONLY, *(['--ram-read', ram_read] if ram_read else ['--ram-read', 'upload']), *args)
        return fake, code

    def test_resume_across_the_three_ways_of_reading(self):
        lost = {'upload': {'upload': 'data', 'nth': 2 + 4 * 32 + 1 + 20},          # inside boot0
                'control': {'memory': True, 'nth': 2 + 4 + 1 + 1},                 # boot0, read in one call by this fake
                'bulk': {'memory': True, 'nth': 2 + 4 * 32 + 1 + 20}}
        for first in rc.RAM_READS:
            for second in rc.RAM_READS:
                with self.subTest(first=first, second=second):
                    self.setUp()
                    fake, code = self.session(first, fault=lost[first])
                    self.assert_failed_safely(fake, code, alive=False, go_on=True)
                    self.assertEqual(sorted(os.listdir(self.folder)), ['boot0.raw.partial', 'gap-before-fip_a.raw'])
                    fake, code = self.session(second, '--resume')
                    self.assertEqual(code, 0, self.text())
                    self.assert_files_equal_emmc(self.emmc, FILES)
                    self.assertEqual(without_uploads(fake.commands()), doc_commands(FILES[1:]))
                    self.assertEqual([(r['session'], r['ram_read']) for r in self.ledger().of('session')],
                                     [(1, first), (2, second)])
                    self.assertEqual([r['session'] for r in self.ledger().of('file')], [1, 2, 2])
                    self.assertEqual((fake.forbidden, self.emmc.writes), ([], []))
                    self.assertIn('boot0.raw.partial was left unfinished by an earlier session and is deleted', self.text())

    def test_the_timeout_of_the_second_real_run_then_resume_with_the_upload_read(self):
        # 2026-12-23: a full capture reading 64 bytes a request lost USB at 0x1319e0c0, inside the
        # fourth chunk of user-start.raw. Nothing was finished; --resume with the default starts again.
        fake = FakeCarThing(self.emmc, mem_block=64)
        fake.add_fault('usb', memory=True, nth=16 + 3 * 32768 + 0x19e0c0 // 64 + 1)
        code = self.run_main(fake, '--ram-read', 'control')
        self.assert_failed_safely(fake, code, alive=False, go_on=True)
        self.assertIn('UsbFailure: reading RAM at 0x1319e0c0 failed on USB', self.text())
        self.assertEqual(os.path.getsize(os.path.join(self.folder, 'user-start.raw.partial')), 3 * 0x200000)
        self.assertIn('the README says which --ram-read to try next', self.text())
        self.lines = []
        fake = FakeCarThing(self.emmc)
        code = rc.main(['--boot', '4096', '--end', str(END), '--size', str(END), '--resume', self.folder],
                       open_device=lambda: fake, say=self.lines.append)
        self.assertEqual(code, 0, self.text())
        self.assert_files_equal_emmc(self.emmc, doc_files(4096, END, END))
        self.assertEqual([r['ram_read'] for r in self.ledger().of('session')], ['control', 'upload'])
        self.assertEqual((fake.forbidden, self.emmc.writes), ([], []))

    def test_a_session_that_stopped_on_a_wrong_header_cannot_be_gone_on_with(self):
        fake = FakeCarThing(self.emmc)
        fake.add_fault('magic', upload='header', nth=2 + 4 * 32 + 5)
        code = self.run_upload(fake, '--only', ONLY)
        self.assert_failed_safely(fake, code, go_on=False)
        fake, code = self.session('upload', '--resume')
        self.assertEqual(code, 2, self.text())
        self.assertIn('stopped on something that was not a lost USB link', self.text())
        self.assertEqual((self.opened, fake.log), (0, []))


class UploadOnTheWire(unittest.TestCase):
    """UsbTransport against the fake's USB requests: what the upload read puts on the wire."""

    def setUp(self):
        self.pause, rc.BULK_PAUSE_S = rc.BULK_PAUSE_S, 0
        self.addCleanup(setattr, rc, 'BULK_PAUSE_S', self.pause)
        self.thing = FakeCarThing(FakeEmmc(END, 4096))
        self.soc = FakeSoc(self.thing)
        self.usb = rc.UsbTransport(self.soc)
        self.thing.bulk_cmd('mmc dev 1 0')
        self.thing.bulk_cmd('mmc read 0x13000000 0x100 0x1000')

    def test_constants_are_those_of_superbird_tools_dump(self):
        self.assertEqual((rc.REQ_UPLOAD, rc.UPLOAD_VALUE, rc.UPLOAD_INDEX, rc.UPLOAD_HEADER_BYTES, rc.UPLOAD_TIMEOUT_MS),
                         (0x33, 0x1000, 16, 16, 10000))
        self.assertEqual((rc.UPLOAD_MAGIC, rc.UPLOAD_PIECE_BYTES, rc.LARGE_PIECE_BYTES, rc.BULK_READ_TIMEOUT_MS),
                         (0xefe8, 0x10000, 0x4000, 10000))

    def test_one_read_is_one_command_then_a_header_and_four_bulk_reads_a_piece(self):
        link = rc.ReadOnlyLink(self.usb, 4096, END)
        data = link.read_ram(0x13008000, 0x18200)
        self.assertEqual(data, self.thing.emmc.read(0, 0x100 + 64, 0xc1))
        header = (0xc0, 0x33, 0x1000, 16, 16, 10000)
        self.assertEqual(self.soc.dev.requests, [(0x40, 0x34, 0, 2, 'upload mem 0x13008000 normal 0x18200\0', None),
                                                 header, header])
        self.assertEqual(self.soc.dev.reads, [(0x81, 512, 5000)] + [(0x81, 0x4000, 10000)] * 4
                         + [(0x81, 0x4000, 10000), (0x81, 0x4000, 10000), (0x81, 0x200, 10000)])
        self.assertEqual(self.thing.forbidden, [])

    def test_the_header_as_the_device_sends_it(self):
        self.usb.bulk_cmd('upload mem 0x13000000 normal 0x20000')
        header = self.usb.upload_header()
        self.assertEqual((type(header), header), (bytes, HEADER_64K))
        data = self.usb.upload_data(0x10000)
        self.assertEqual((type(data), data), (bytes, bytes(self.thing.ram[:0x10000])))

    def test_the_upload_request_has_one_form_only(self):
        good = (0xc0, 0x33, 0x1000, 16, 16)
        for bad in ((0x40, 0x33, 0x1000, 16, 16), (0xc0, 0x33, 0x1000, 16, 64), (0xc0, 0x33, 0x1000, 16, 8),
                    (0xc0, 0x33, 0, 16, 16), (0xc0, 0x33, 0x1000, 0, 16), (0xc0, 0x33, 0x1300, 0, 16),
                    (0xc0, 0x33, 0x1000, 16, bytes(16)), (0xc0, 0x33, 0x1000, 16, 0), (0xc0, 0x33, 0x1000, 16, 16.5),
                    (0x40, 0x33, 0x1000, 16, bytes(16)), (0xc0, 0x32, 0x1000, 16, 16), (0x40, 0x32, 0x1000, 16, bytes(32)),
                    (0xc1, 0x33, 0x1000, 16, 16), (0x80, 0x33, 0x1000, 16, 16), (0xc0, 0x34, 0x1000, 16, 16)):
            with self.assertRaises(rc.Refused, msg=bad):
                self.usb._control(*bad)
        self.assertEqual(self.soc.dev.requests, [])
        self.usb._control(*good)
        self.assertEqual(self.soc.dev.requests, [good + (10000,)])
        for length in (0, 1, 511, 513, 0x10200, -512):
            with self.assertRaises(rc.Refused):
                self.usb.upload_data(length)
        self.assertEqual(len(self.soc.dev.reads), 0)

    def test_the_fake_would_notice_a_download_or_a_write(self):
        self.soc.dev.ctrl_transfer(0x40, 0x32, 0x1000, 1, bytes(32))
        self.soc.dev.ctrl_transfer(0x40, 0x33, 0x1000, 16, bytes(16))
        self.soc.dev.write(0x02, b'OK!!')
        self.assertEqual(len(self.thing.forbidden), 3)

    def test_a_short_bulk_read_is_a_short_total_and_stops(self):
        link = rc.ReadOnlyLink(self.usb, 4096, END)
        self.soc.dev.short_at = 4                               # the reply to the command is read 1
        with self.assertRaises(rc.DeviceError) as caught:
            link.read_ram(0x13000000, 0x20000)
        self.assertNotIsInstance(caught.exception, rc.UsbFailure)
        self.assertIn('short read of RAM at 0x13000000: 49151 bytes, not 65536', str(caught.exception))
        self.assertEqual((len(self.soc.dev.requests), len(self.soc.dev.reads)), (2, 4))    # nothing more was asked for

    def test_a_timeout_ends_everything_and_nothing_is_sent_twice(self):
        # request 1 is the command, 2 and 3 the headers; read 1 is the command's reply, 2 to 5 and 6 to 9 the pieces
        for where, counts in ((('control', 1), (1, 0)), (('read', 1), (1, 1)), (('control', 2), (2, 1)),
                              (('read', 2), (2, 2)), (('read', 5), (2, 5)), (('control', 3), (3, 5)), (('read', 9), (3, 9))):
            with self.subTest(where=where):
                self.setUp()
                link = rc.ReadOnlyLink(self.usb, 4096, END)
                self.soc.dev.timeout_at = where
                with self.assertRaises(rc.UsbFailure):
                    link.read_ram(0x13000000, 0x20000)
                self.assertEqual((len(self.soc.dev.requests), len(self.soc.dev.reads)), counts)
                with self.assertRaises(rc.UsbFailure):
                    link.send('mmc dev 1 0')                    # dead, as after the real timeouts
                with self.assertRaises(rc.UsbFailure):
                    link.read_ram(0x13000000, 512)
                self.assertEqual(self.thing.forbidden, [])

    def test_a_capture_sends_two_kinds_of_request_and_writes_to_no_endpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = os.path.join(tmp, 'capture')
            lines = []
            code = rc.main(['--boot', '4096', '--end', str(END), '--size', str(END), '--only', ONLY, folder],
                           open_device=lambda: self.usb, say=lines.append)
            self.assertEqual(code, 0, lines)
            for name, hwpart, first, sectors in FILES:
                with open(os.path.join(folder, name), 'rb') as handle:
                    self.assertTrue(handle.read() == self.thing.emmc.read(hwpart, first, sectors))
        requests = self.soc.dev.requests
        self.assertEqual({r[:2] for r in requests}, {(0x40, 0x34), (0xc0, 0x33)})
        self.assertEqual({r for r in requests if r[1] == 0x33}, {(0xc0, 0x33, 0x1000, 16, 16, 10000)})
        commands = [r[4].rstrip('\0') for r in requests if r[1] == 0x34]
        self.assertEqual(without_uploads(commands), doc_commands(FILES))
        self.assertEqual({r[0] for r in self.soc.dev.reads}, {0x81})
        self.assertEqual({r[2] for r in self.soc.dev.reads}, {5000, 10000})
        self.assertEqual((self.thing.forbidden, self.thing.emmc.writes), ([], []))      # dev.write() would be in it


if __name__ == '__main__':
    unittest.main()

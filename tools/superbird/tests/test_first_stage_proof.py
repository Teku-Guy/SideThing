"""Tests for first_stage_proof.py against a fake device. No USB, pyusb or pyamlboot is needed.

Run from the repo root:  python -m unittest discover -s tools/superbird/tests
"""
import hashlib
import os
import random
import re
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

import first_stage_proof as fsp  # noqa: E402
from fake_device import ADDR_BL2, PROGRAM_PIECES, FakeUsbModeCarThing  # noqa: E402

RNG = random.Random('first-stage-proof')
STAGE = RNG.randbytes(65536)                 # made-up bytes, not a real first stage
OTHER_STAGE = RNG.randbytes(65536)
PROGRAM = RNG.randbytes(1306624)             # the length of superbird-tool's vendor program, made-up bytes
STAGE_SHA = hashlib.sha256(STAGE).hexdigest()
PROGRAM_SHA = hashlib.sha256(PROGRAM).hexdigest()

HANDSHAKE_CALLS = ('writeLargeMemory', 'run', 'getBootAMLC', 'writeAMLCData', 'find', 'product')
LOOKS = ('find', 'product')         # what --find_device does: no request of pyamlboot's, only USB descriptors


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.lines = []
        self.slept = []
        self.stage_file = self.write('stage.bin', STAGE)
        self.program_file = self.write('superbird.bootloader.img', PROGRAM)

    def write(self, name, data):
        path = os.path.join(self._tmp.name, name)
        with open(path, 'wb') as handle:
            handle.write(data)
        return path

    def fake(self, **kwargs):
        kwargs.setdefault('starts', [STAGE_SHA])
        return FakeUsbModeCarThing(PROGRAM, **kwargs)

    def run_main(self, fake, *args, program_sha256=PROGRAM_SHA, program_path=None):
        self.lines, self.slept = [], []
        return fsp.main(list(args), open_device=lambda: fake, say=self.lines.append, sleep=self.slept.append,
                        program_path=program_path or self.program_file, program_sha256=program_sha256)

    def run_default(self, fake, **kwargs):
        return self.run_main(fake, '--first-stage', self.stage_file, '--sha256', STAGE_SHA, **kwargs)

    def text(self):
        return '\n'.join(self.lines)

    def assert_nothing_sent(self, fake, code):
        self.assertEqual(code, 2, self.text())
        self.assertIn('STOPPED before anything was sent', self.text())
        self.assertEqual([c for c in fake.log if c[0] not in LOOKS], [])
        self.assertEqual(fake.forbidden, [])
        self.assertNotIn('BURN MODE REACHED', self.text())
        self.assertNotIn('unplug', self.text())       # nothing was sent, so nothing has to be cleared

    def assert_only_the_handshake(self, fake):
        """No bulk command, no memory read, nothing but the handshake's own requests."""
        self.assertEqual(fake.forbidden, [])
        self.assertTrue(all(call[0] in HANDSHAKE_CALLS for call in fake.log), fake.log)
        loads = [c for c in fake.log if c[0] == 'writeLargeMemory']
        self.assertLessEqual(len(loads), 1)
        for call in loads:
            self.assertEqual(call, ('writeLargeMemory', ADDR_BL2, STAGE_SHA, 65536, 4096, True))
        for call in fake.log:
            if call[0] == 'run':
                self.assertEqual(call, ('run', ADDR_BL2, True))
            if call[0] == 'writeAMLCData':
                _, seq, offset, length, digest = call
                self.assertEqual(digest, hashlib.sha256(PROGRAM[offset:offset + length]).hexdigest())

    def assert_not_proven(self, fake, code, *needles):
        self.assertEqual(code, 1, self.text())
        self.assertIn('NOT PROVEN', self.text())
        self.assertNotIn('BURN MODE REACHED', self.text())
        self.assertIn('Do not flash on the strength of this run.', self.text())
        self.assertIn('unplug the Car Thing for ten seconds', self.lines[-1])
        for needle in needles:
            self.assertIn(needle, self.text())
        self.assert_only_the_handshake(fake)


class GoodRun(Base):
    def test_burn_mode_is_reached_with_exactly_the_handshake(self):
        fake = self.fake()
        self.assertEqual(self.run_default(fake), 0, self.text())
        want = [('find',), ('product',), ('writeLargeMemory', ADDR_BL2, STAGE_SHA, 65536, 4096, True), ('run', ADDR_BL2, True)]
        for seq, (length, offset) in enumerate(PROGRAM_PIECES):
            want.append(('getBootAMLC',))
            want.append(('writeAMLCData', seq, offset, length, hashlib.sha256(PROGRAM[offset:offset + length]).hexdigest()))
        want += [('getBootAMLC',)] + [('find',)] * 3 + [('product',)]
        self.assertEqual(fake.log, want)
        self.assertEqual(fake.forbidden, [])
        self.assertEqual(fake.opened, 1)
        self.assertIn('BURN MODE REACHED', self.text())
        self.assertIn("USB product string: 'M8-CHIP' (it was 'GX-CHIP' before).", self.text())
        self.assertIn('They were NOT compared with a boot file (no --boot-bin).', self.text())
        self.assertIn('The first stage asked 7 times and was answered 6 times.', self.text())
        self.assertIn('This run does not show that the ROM finds these bytes on the eMMC', self.text())
        self.assertIn('unplug the Car Thing for ten seconds', self.lines[-1])
        self.assertNotIn('NOT PROVEN', self.text())
        # the waits of superbird-tool and windows_fix.py: 2 s after run, 0.1 s a request, 5 s at the end, 1 s a look
        self.assertEqual(self.slept, [2] + [0.1] * 6 + [5] + [1] * 3)

    def test_the_first_stage_is_taken_from_byte_512_of_a_boot_image(self):
        for size in (2097152, 4194304):
            image = self.write('superbird-boot.bin', b'\x07' * 8 + bytes(504) + STAGE + b'\x09' * (size - 512 - 65536))
            fake = self.fake()
            code = self.run_main(fake, '--from-image', image, '--sha256', STAGE_SHA)
            self.assertEqual(code, 0, self.text())
            self.assertIn(('writeLargeMemory', ADDR_BL2, STAGE_SHA, 65536, 4096, True), fake.log)
            self.assert_only_the_handshake(fake)

    def test_the_hash_may_be_upper_case_or_padded_with_spaces(self):
        fake = self.fake()
        self.assertEqual(self.run_main(fake, '--first-stage', self.stage_file, '--sha256', ' ' + STAGE_SHA.upper() + ' '), 0)

    def test_burn_mode_that_shows_up_at_the_last_look(self):
        fake = self.fake(burn_after_polls=11)
        self.assertEqual(self.run_default(fake), 0, self.text())
        self.assertEqual(fake.log.count(('find',)), 1 + 11)
        fake = self.fake(burn_after_polls=12)
        self.assert_not_proven(fake, self.run_default(fake), 'last seen: usb')
        self.assertEqual(fake.log.count(('find',)), 1 + 11)

    def test_show_hash_and_dry_run_touch_nothing(self):
        image = self.write('boot0.raw', bytes(512) + STAGE + bytes(2097152 - 512 - 65536))
        fake = self.fake()
        self.assertEqual(self.run_main(fake, '--show-hash', '--from-image', image), 0)
        self.assertEqual(self.lines[0], f'{STAGE_SHA}  first stage (65536 bytes) of {image}')
        self.assertIn('wrong for bootloader.dump', self.lines[1])
        self.assertEqual(self.run_main(fake, '--show-hash', '--first-stage', self.stage_file), 0)
        self.assertEqual(self.lines, [f'{STAGE_SHA}  first stage (65536 bytes) of {self.stage_file}'])
        self.assertEqual(self.run_main(fake, '--from-image', image, '--sha256', STAGE_SHA, '--dry-run'), 0)
        self.assertIn('Dry run: nothing is sent.', self.text())
        self.assertNotIn('BURN MODE REACHED', self.text())
        self.assertEqual((fake.log, fake.forbidden, fake.opened), ([], [], 0))
        self.assertEqual(self.run_main(fake, '--show-hash', '--from-image', image, '--sha256', STAGE_SHA), 2)
        self.assertEqual(self.run_main(fake, '--show-hash', '--from-image', image, '--dry-run'), 2)
        self.assertEqual((fake.log, fake.forbidden, fake.opened), ([], [], 0))


class RefusedBeforeAnythingIsSent(Base):
    def test_wrong_size(self):
        for data in (b'', STAGE[:-1], STAGE + b'\0', STAGE * 2, bytes(512) + STAGE):
            fake = self.fake(starts=[hashlib.sha256(data).hexdigest(), STAGE_SHA])
            path = self.write('wrong.bin', data)
            code = self.run_main(fake, '--first-stage', path, '--sha256', hashlib.sha256(data).hexdigest())
            self.assert_nothing_sent(fake, code)
            self.assertIn(f'is {len(data)} bytes. A first stage is exactly 65536.', self.text())
            self.assertEqual(fake.log, [])

    def test_a_boot_image_of_the_wrong_size(self):
        for size in (65536, 66048, 2097152 - 512, 2097152 + 512, 37748736 // 16):
            fake = self.fake()
            path = self.write('image.bin', (bytes(512) + STAGE + bytes(size))[:size])
            self.assert_nothing_sent(fake, self.run_main(fake, '--from-image', path, '--sha256', STAGE_SHA))
            self.assertIn('A boot image or boot partition copy is 2097152 or 4194304 bytes.', self.text())

    def test_a_boot_image_given_as_a_first_stage_and_the_other_way_round(self):
        image = self.write('image.bin', bytes(512) + STAGE + bytes(2097152 - 512 - 65536))
        fake = self.fake()
        self.assert_nothing_sent(fake, self.run_main(fake, '--first-stage', image, '--sha256', STAGE_SHA))
        self.assert_nothing_sent(fake, self.run_main(fake, '--from-image', self.stage_file, '--sha256', STAGE_SHA))
        # from an image, the bytes at 0 are not the first stage: the hash of the right bytes does not fit them
        shifted = self.write('shifted.bin', STAGE + bytes(2097152 - 65536))
        self.assert_nothing_sent(fake, self.run_main(fake, '--from-image', shifted, '--sha256', STAGE_SHA))

    def test_wrong_hash(self):
        other = hashlib.sha256(OTHER_STAGE).hexdigest()
        fake = self.fake(starts=[STAGE_SHA, other])
        self.assert_nothing_sent(fake, self.run_main(fake, '--first-stage', self.stage_file, '--sha256', other))
        self.assertIn('not the one given with --sha256', self.text())
        self.assertEqual(fake.log, [])
        flipped = bytearray(STAGE)
        flipped[40000] ^= 1
        path = self.write('flipped.bin', bytes(flipped))
        self.assert_nothing_sent(fake, self.run_main(fake, '--first-stage', path, '--sha256', STAGE_SHA))

    def test_a_hash_that_is_not_a_whole_sha256(self):
        for text in ('', STAGE_SHA[:63], STAGE_SHA[:12], STAGE_SHA + '0', 'g' + STAGE_SHA[1:], 'sha256:' + STAGE_SHA):
            fake = self.fake()
            self.assert_nothing_sent(fake, self.run_main(fake, '--first-stage', self.stage_file, '--sha256=' + text))
            self.assertIn('64 hex digits', self.text())
        fake = self.fake()
        self.assert_nothing_sent(fake, self.run_main(fake, '--first-stage', self.stage_file))     # no --sha256 at all

    def test_a_first_stage_of_one_repeated_byte(self):
        for value in (0, 0xFF):
            data = bytes([value]) * 65536
            fake = self.fake(starts=[hashlib.sha256(data).hexdigest()])
            path = self.write('blank.bin', data)
            code = self.run_main(fake, '--first-stage', path, '--sha256', hashlib.sha256(data).hexdigest())
            self.assert_nothing_sent(fake, code)
            self.assertIn('one repeated byte', self.text())

    def test_missing_files(self):
        fake = self.fake()
        missing = os.path.join(self._tmp.name, 'none')
        self.assert_nothing_sent(fake, self.run_main(fake, '--first-stage', missing, '--sha256', STAGE_SHA))
        self.assert_nothing_sent(fake, self.run_default(fake, program_path=missing))
        self.assertIn('cannot read the vendor program', self.text())

    def test_a_vendor_program_that_is_not_the_pinned_one(self):
        changed = bytearray(PROGRAM)
        changed[-1] ^= 1
        fake = self.fake()
        self.assert_nothing_sent(fake, self.run_default(fake, program_path=self.write('other.img', bytes(changed))))
        self.assertIn('is not the vendor program of superbird-tool', self.text())
        # and without the test's own hash, the made-up program is refused by the real pin
        self.lines = []
        code = fsp.main(['--first-stage', self.stage_file, '--sha256', STAGE_SHA], open_device=lambda: fake,
                        say=self.lines.append, sleep=self.slept.append, program_path=self.program_file)
        self.assert_nothing_sent(fake, code)
        self.assertEqual(fsp.VENDOR_PROGRAM_SHA256, '2635177c767228f3cf13ca0e286015b9eaf90c3263219cea4c155cd59cd8b75a')

    def test_a_device_that_is_not_in_usb_mode(self):
        for mode in ('usb-burn', 'normal', 'not-found'):
            fake = self.fake(mode=mode)
            self.assert_nothing_sent(fake, self.run_default(fake))
            self.assertIn(f"the device is not in the chip's ROM USB Mode (found: {mode}", self.text())
            self.assertIn('a pass would be false', self.text())
            self.assertEqual((fake.log, fake.opened), ([('find',)], 0))

    def test_a_device_whose_product_string_is_not_the_roms(self):
        # superbird-tool's find_device reports 'usb' only for GX-CHIP; this script checks the string itself too
        for product in ('M8-CHIP', None, 'gx-chip', ''):
            fake = self.fake(products={'usb': product})
            self.assert_nothing_sent(fake, self.run_default(fake))
            self.assertIn(f'USB product string {product!r}, needed \'GX-CHIP\'', self.text())
            self.assertEqual((fake.log, fake.opened), ([('find',), ('product',)], 0))

    def test_the_backups_bootloader_dump_is_refused_as_an_image(self):
        # bootloader.dump is 2 MiB too, and its first stage starts at byte 0, not at byte 512
        dump = self.write('bootloader.dump', STAGE + bytes(2097152 - 65536))
        wrong = hashlib.sha256((STAGE + bytes(512))[512:]).hexdigest()       # the hash --show-hash would have printed
        for args in (('--sha256', wrong), ('--sha256', STAGE_SHA), ('--show-hash',)):
            fake = self.fake(starts=[STAGE_SHA, wrong])
            self.lines = []
            code = self.run_main(fake, '--from-image', dump, *args)
            self.assertEqual(code, 2, self.text())
            self.assertIn("does not start like a boot image", self.text())
            self.assertIn("bootloader.dump, whose first stage starts at byte 0", self.text())
            self.assertEqual((fake.log, fake.opened), ([], 0))
        # the limit: a first sector with 256 zeros passes, one with 255 does not
        for zeros, code in ((256, 0), (255, 2)):
            image = self.write('edge.bin', b'\x01' * (512 - zeros) + bytes(zeros) + STAGE + bytes(2097152 - 512 - 65536))
            self.assertEqual(self.run_main(self.fake(), '--show-hash', '--from-image', image), code, zeros)

    def test_boot_bin_must_hold_the_same_bytes_at_512(self):
        good = self.write('superbird-boot.bin', bytes(512) + STAGE + b'\x02' * (2097152 - 512 - 65536))
        fake = self.fake()
        self.assertEqual(self.run_main(fake, '--first-stage', self.stage_file, '--sha256', STAGE_SHA, '--boot-bin', good), 0, self.text())
        self.assertIn(f'They are bytes 512 to 66047 of {good}.', self.text())
        for name, data in (('first byte', bytes(512) + b'\xff' + STAGE[1:] + bytes(2097152 - 512 - 65536)),
                           ('last byte', bytes(512) + STAGE[:-1] + b'\xff' + bytes(2097152 - 512 - 65536)),
                           ('at byte 0', STAGE + bytes(2097152 - 65536)),
                           ('too long', bytes(512) + STAGE + bytes(2097152 - 65536)),
                           ('too short', bytes(512) + STAGE)):
            fake = self.fake()
            path = self.write('other-boot.bin', data)
            code = self.run_main(fake, '--first-stage', self.stage_file, '--sha256', STAGE_SHA, '--boot-bin', path)
            self.assert_nothing_sent(fake, code)
            self.assertEqual(fake.log, [], name)
        fake = self.fake()
        missing = os.path.join(self._tmp.name, 'none.bin')
        self.assert_nothing_sent(fake, self.run_main(fake, '--first-stage', self.stage_file, '--sha256', STAGE_SHA, '--boot-bin', missing))
        self.assertEqual(self.run_main(fake, '--show-hash', '--first-stage', self.stage_file, '--boot-bin', good), 2)

    def test_superbird_tool_stopping_or_failing_while_it_looks(self):
        for error in (SystemExit(1), OSError('access denied'), ImportError('no module')):
            def open_device(error=error):
                raise error
            self.lines = []
            code = fsp.main(['--first-stage', self.stage_file, '--sha256', STAGE_SHA], open_device=open_device,
                            say=self.lines.append, sleep=self.slept.append, program_path=self.program_file,
                            program_sha256=PROGRAM_SHA)
            self.assertEqual(code, 2, self.text())
            self.assertIn('STOPPED before anything was sent', self.text())

    def test_one_source_and_only_one(self):
        fake = self.fake()
        for args in ((), ('--first-stage', self.stage_file, '--from-image', self.stage_file)):
            with self.assertRaises(SystemExit) as stop:
                with open(os.devnull, 'w') as null:
                    old, sys.stderr = sys.stderr, null
                    try:
                        self.run_main(fake, *args, '--sha256', STAGE_SHA)
                    finally:
                        sys.stderr = old
            self.assertEqual(stop.exception.code, 2)
        self.assertEqual(fake.log, [])


class NotProven(Base):
    def test_a_first_stage_the_device_does_not_start(self):
        fake = self.fake(starts=[])                        # the ROM takes the bytes and nothing runs
        self.assert_not_proven(fake, self.run_default(fake), 'was sent and never asked for the vendor program',
                               'no proof that it cannot start from the eMMC')
        self.assertEqual([c[0] for c in fake.log], ['find', 'product', 'writeLargeMemory', 'run', 'getBootAMLC'])

    def test_a_first_stage_that_runs_and_never_reaches_burn_mode(self):
        fake = self.fake(boots_program=[])
        self.assert_not_proven(fake, self.run_default(fake), 'the first stage started (it asked for the vendor program 7 times',
                               'did not reach burn mode (last seen: usb)', 'that says nothing about our own bundle')
        self.assertEqual(fake.log.count(('find',)), 1 + 11)
        self.assertEqual(self.slept[-11:], [1] * 11)

    def test_a_device_that_vanishes_after_the_handshake(self):
        fake = self.fake(boots_program=[])
        looks = []

        def find_mode():
            looks.append(1)
            return 'usb' if len(looks) == 1 else 'not-found'
        fake.find_mode = find_mode
        self.assert_not_proven(fake, self.run_default(fake), 'last seen: not-found')

    def test_burn_mode_without_the_vendor_programs_product_string_is_not_a_pass(self):
        for product in (None, 'GX-CHIP', ''):
            fake = self.fake(products={'usb-burn': product})
            self.assert_not_proven(fake, self.run_default(fake), 'superbird-tool would call this burn mode',
                                   f"the USB product string reads {product!r}, not 'M8-CHIP'", 'It was asked for 5 times.',
                                   'The first stage asked for the vendor program 7 times, so it appears to have started (guess).',
                                   'This is not a failure of the first stage: unplug the Car Thing for ten seconds and repeat')
            self.assertEqual(fake.log[-5:], [('product',)] * 5)           # string reads only, and five of them
            self.assertEqual(fake.log.count(('product',)), 1 + 5)
            self.assertEqual(self.slept[-4:], [1] * 4)                    # one second apart

    def test_a_product_string_that_can_be_read_at_a_later_try_is_a_pass(self):
        for unreadable in range(5):
            fake = self.fake(products={'usb-burn': [None] * unreadable + ['M8-CHIP']})
            self.assertEqual(self.run_default(fake), 0, self.text())
            self.assertIn('BURN MODE REACHED', self.text())
            self.assertEqual(fake.log.count(('product',)), 1 + unreadable + 1)
            self.assertEqual(self.slept, [2] + [0.1] * 6 + [5] + [1] * 3 + [1] * unreadable)
            self.assert_only_the_handshake(fake)
        fake = self.fake(products={'usb-burn': [None] * 5 + ['M8-CHIP']})   # readable only at a sixth try
        self.assert_not_proven(fake, self.run_default(fake), "reads None, not 'M8-CHIP'")

    def test_a_first_stage_that_never_stops_asking(self):
        fake = self.fake(endless=True)
        self.assert_not_proven(fake, self.run_default(fake), 'kept asking for pieces; stopped after 50')
        self.assertEqual(len([c for c in fake.log if c[0] == 'getBootAMLC']), 50)
        self.assertEqual(fake.log.count(('find',)), 1)     # no look for burn mode after that
        self.assertEqual(fake.log.count(('product',)), 1)

    def test_a_request_outside_the_vendor_program_is_not_answered(self):
        for piece in ((16384, len(PROGRAM) - 16383), (0, 0), (len(PROGRAM) + 1, 0), (512, len(PROGRAM))):
            fake = self.fake(pieces=[(16384, 65536), piece])
            self.assert_not_proven(fake, self.run_default(fake), 'No piece of the vendor program was sent for that request',
                                   'its OKAY acknowledgement had already gone out')
            self.assertEqual(len([c for c in fake.log if c[0] == 'writeAMLCData']), 1)

    def test_a_usb_error_at_each_step(self):
        expected = {'writeLargeMemory': ['writeLargeMemory'], 'run': ['writeLargeMemory', 'run'],
                    'getBootAMLC': ['writeLargeMemory', 'run', 'getBootAMLC'],
                    'writeAMLCData': ['writeLargeMemory', 'run', 'getBootAMLC', 'writeAMLCData']}
        for step, calls in expected.items():
            fake = self.fake(fail_at=step)
            self.assert_not_proven(fake, self.run_default(fake), 'STOPPED: OSError: timeout')
            self.assertEqual([c[0] for c in fake.log], ['find', 'product'] + calls)

    def test_ctrl_c_still_ends_with_the_unplug_line(self):
        fake = self.fake()

        def interrupt(*_args):
            raise KeyboardInterrupt()
        fake.writeAMLCData = interrupt
        self.assertEqual(self.run_default(fake), 1)
        self.assertIn('STOPPED: KeyboardInterrupt', self.text())
        self.assertIn('unplug the Car Thing for ten seconds', self.lines[-1])
        self.assertEqual(fake.forbidden, [])


class TheLink(Base):
    def link(self, fake=None):
        return fsp.HandshakeLink(fake or self.fake(), STAGE_SHA, PROGRAM)

    def test_only_the_verified_bytes_are_loaded_and_only_once(self):
        fake = self.fake(starts=[STAGE_SHA, hashlib.sha256(OTHER_STAGE).hexdigest()])
        link = self.link(fake)
        for wrong in (OTHER_STAGE, STAGE[:-1], STAGE + b'\0', bytearray(STAGE), None):
            with self.assertRaises(fsp.Refused):
                link.load_and_run(wrong)
        self.assertEqual(fake.log, [])
        link.load_and_run(STAGE)
        with self.assertRaises(fsp.Refused):
            link.load_and_run(STAGE)
        self.assertEqual([c[0] for c in fake.log], ['writeLargeMemory', 'run'])

    def test_nothing_is_asked_or_answered_out_of_turn(self):
        fake = self.fake()
        link = self.link(fake)
        with self.assertRaises(fsp.Refused):
            link.next_request()
        with self.assertRaises(fsp.Refused):
            link.answer(0, 16384, 65536)
        link.load_and_run(STAGE)
        with self.assertRaises(fsp.Refused):
            link.answer(0, 16384, 65536)
        self.assertEqual([c[0] for c in fake.log], ['writeLargeMemory', 'run'])
        self.assertEqual(link.next_request(), PROGRAM_PIECES[0])
        link.answer(0, *PROGRAM_PIECES[0])
        self.assertEqual((link.requests, link.answered), (1, 1))
        for length, offset in ((0, 0), (-1, 10), (10, -1), (1, len(PROGRAM)), (len(PROGRAM), 1)):
            with self.assertRaises(fsp.DeviceError):
                link.answer(1, length, offset)
        self.assertEqual(len([c for c in fake.log if c[0] == 'writeAMLCData']), 1)
        link.answer(1, len(PROGRAM), 0)                    # the whole program is the most it can send
        link.answer(2, 1, len(PROGRAM) - 1)

    def test_the_link_can_do_three_things(self):
        public = sorted(n for n in vars(fsp.HandshakeLink) if not n.startswith('_'))
        self.assertEqual(public, ['answer', 'load_and_run', 'next_request'])

    def test_the_script_names_no_command_and_no_other_usb_request(self):
        with open(fsp.__file__, encoding='utf-8') as handle:
            source = handle.read()
        code = re.sub(r'""".*?"""', '', source, flags=re.S)        # docstrings may talk about commands
        for word in ('bulkCmd', 'bulkcmd', 'writeMedia', 'readMedia', 'tplCommand', 'writeMemory', 'writeSimpleMemory',
                     'modifyMemory', 'writeReg', 'memcpy', 'amlmmc', 'mmc dev', 'mmc write', 'mmc erase', 'store ',
                     'fastboot', 'enter_burn_mode', 'bl2_boot'):
            self.assertNotIn(word, code, word)
        called = sorted(set(re.findall(r'_soc\.(\w+)', code)))
        self.assertEqual(called, ['getBootAMLC', 'run', 'writeAMLCData', 'writeLargeMemory'])
        self.assertEqual(code.count('_soc.'), 4)
        self.assertEqual((fsp.ADDR_BL2, fsp.LOAD_BLOCK, fsp.STAGE_BYTES, fsp.STAGE_OFFSET), (0xfffa0000, 4096, 65536, 512))


STUB_SUPERBIRD_DEVICE = """
ADDR = %s
PATCHED = False
CALLS = []


def find_device(silent=False):
    CALLS.append(('find_device', silent))
    return 'usb'


class SuperbirdDevice:
    ADDR_BL2 = ADDR

    def __init__(self):
        assert PATCHED, 'windows_fix was not imported before the device was opened'
        self.device = 'the-soc'
"""
STUB_WINDOWS_FIX = "import superbird_device\nsuperbird_device.PATCHED = True\n"
STUB_USB_CORE = """
class Found:
    product = 'GX-CHIP'


def find(idVendor=None, idProduct=None):
    return Found() if (idVendor, idProduct) == (0x1b8e, 0xc003) else None
"""


class OpenCarThing(unittest.TestCase):
    """open_car_thing() against stub modules: no pyusb, pyamlboot or superbird-tool is imported."""

    NAMES = ('windows_fix', 'superbird_device', 'usb', 'usb.core')

    def stubs(self, address='0xfffa0000', leave_out=()):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        files = {'superbird_device.py': STUB_SUPERBIRD_DEVICE % address, 'windows_fix.py': STUB_WINDOWS_FIX,
                 os.path.join('usb', '__init__.py'): '', os.path.join('usb', 'core.py'): STUB_USB_CORE}
        os.mkdir(os.path.join(tmp.name, 'usb'))
        for name, text in files.items():
            if name not in leave_out:
                with open(os.path.join(tmp.name, name), 'w') as handle:
                    handle.write(text)
        saved = {name: sys.modules.pop(name, None) for name in self.NAMES}
        sys.path.insert(0, tmp.name)

        def restore():
            sys.path.remove(tmp.name)
            for name in self.NAMES:
                sys.modules.pop(name, None)
                if saved[name] is not None:
                    sys.modules[name] = saved[name]
        self.addCleanup(restore)

    def test_it_imports_windows_fix_and_hands_out_the_three_things(self):
        self.stubs()
        device = fsp.open_car_thing()
        self.assertIn('windows_fix', sys.modules)
        self.assertTrue(sys.modules['superbird_device'].PATCHED)
        self.assertEqual(device.find_mode(), 'usb')
        self.assertEqual(sys.modules['superbird_device'].CALLS, [('find_device', True)])
        self.assertEqual(device.product(), 'GX-CHIP')
        self.assertEqual(device.open_soc(), 'the-soc')
        self.assertEqual(fsp.USB_ID, (0x1b8e, 0xc003))

    def test_no_device_on_usb_has_no_product_string(self):
        self.stubs()
        device = fsp.open_car_thing()
        sys.modules['usb.core'].find = lambda **_ids: None
        self.assertIsNone(device.product())

    def test_another_superbird_tool_is_refused(self):
        self.stubs(address='0xfffa1000')
        with self.assertRaises(fsp.UsageError) as stop:
            fsp.open_car_thing()
        self.assertIn('another address', str(stop.exception))

    def test_a_missing_module_is_refused(self):
        for missing in ('windows_fix.py', 'superbird_device.py'):
            self.stubs(leave_out=(missing,))
            with self.assertRaises(fsp.UsageError) as stop:
                fsp.open_car_thing()
            self.assertIn('run this from the superbird-tool folder', str(stop.exception))
            self.doCleanups()

    def test_main_refuses_through_it_before_anything_is_sent(self):
        self.stubs(address='0xfffa1000')
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        stage, program = os.path.join(tmp.name, 's'), os.path.join(tmp.name, 'p')
        for path, data in ((stage, STAGE), (program, PROGRAM)):
            with open(path, 'wb') as handle:
                handle.write(data)
        lines = []
        code = fsp.main(['--first-stage', stage, '--sha256', STAGE_SHA], say=lines.append, sleep=lambda _s: None,
                        program_path=program, program_sha256=PROGRAM_SHA)
        self.assertEqual(code, 2, lines)
        self.assertIn('STOPPED before anything was sent: this superbird-tool loads the first stage at another address', lines[-1])


class TheFake(unittest.TestCase):
    def test_anything_but_the_handshake_is_kept_as_forbidden(self):
        fake = FakeUsbModeCarThing(PROGRAM, starts=[STAGE_SHA])
        fake.bulkCmd('mmc dev 1 0')
        fake.readSimpleMemory(0x13000000, 64)
        self.assertEqual([entry[0] for entry in fake.forbidden], ['bulkCmd', 'readSimpleMemory'])

    def test_the_program_pieces_lie_inside_the_program(self):
        for length, offset in PROGRAM_PIECES:
            self.assertLessEqual(offset + length, len(PROGRAM))

    def test_a_wrong_piece_does_not_reach_burn_mode(self):
        fake = FakeUsbModeCarThing(PROGRAM, starts=[STAGE_SHA], burn_after_polls=1)
        fake.writeLargeMemory(ADDR_BL2, STAGE, 4096, True)
        fake.run(ADDR_BL2)
        for seq in range(len(PROGRAM_PIECES)):
            length, offset = fake.getBootAMLC()
            fake.writeAMLCData(seq, offset, PROGRAM[offset:offset + length] if seq else bytes(length))
        fake.getBootAMLC()
        self.assertEqual(fake.find_mode(), 'usb')


if __name__ == '__main__':
    unittest.main()

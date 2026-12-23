"""Tests for a capture that takes more than one burn-mode session: the ledger and --resume.

On the real device a USB timeout ends a session for good (the device answers nothing more until it
loses power), so every "session" here gets a new fake device over the same fake eMMC.

Run from the repo root:  python -m unittest discover -s tools/superbird/tests
"""
import hashlib
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

import raw_capture as rc  # noqa: E402
from fake_device import FakeCarThing, FakeEmmc  # noqa: E402
from test_raw_capture import END, Base, doc_commands  # noqa: E402

ONLY = 'gap-before-fip_a.raw,gap-before-fip_b.raw,boot0.raw,boot1.raw'
FILES = [('gap-before-fip_a.raw', 0, 253952, 16384), ('gap-before-fip_b.raw', 0, 278528, 16384),
         ('boot0.raw', 1, 0, 4096), ('boot1.raw', 2, 0, 4096)]


class ResumeBase(Base):
    def setUp(self):
        super().setUp()
        self.emmc = FakeEmmc(END, 4096)

    def session(self, *args, fault=None, only=ONLY, **numbers):
        """One run of main against a new fake device. `fault` is the arguments of add_fault."""
        self.lines = []
        fake = FakeCarThing(self.emmc)
        if fault:
            fake.add_fault(*fault[0], **fault[1])
        code = self.run_main(fake, *(['--only', only] if only else []), *args, **numbers)
        return fake, code

    def stopped_run(self, fault=(('usb', 'mmc read 0x13000000 0x45000'), {})):
        """A first session that loses USB inside the second file. Returns its fake."""
        fake, code = self.session(fault=fault)
        self.assert_failed_safely(fake, code, alive=False, go_on=True)
        return fake

    def snapshot(self):
        """Everything on disk that belongs to the capture: names, sizes, hashes, and the ledger's bytes."""
        state = {}
        for name in sorted(os.listdir(self.folder)):
            if os.path.isdir(os.path.join(self.folder, name)):
                state[name] = 'a folder'
                continue
            with open(os.path.join(self.folder, name), 'rb') as handle:
                state[name] = hashlib.sha256(handle.read()).hexdigest()
        with open(rc.ledger_path(self.folder), 'rb') as handle:
            state['<ledger>'] = handle.read()
        return state

    def rewrite_ledger(self, change):
        """Load the ledger's records, let `change` edit the list, and write it back."""
        path = rc.ledger_path(self.folder)
        with open(path, encoding='utf-8') as handle:
            records = [json.loads(line) for line in handle.read().splitlines()]
        change(records)
        with open(path, 'w', encoding='utf-8', newline='') as handle:
            handle.write(''.join(json.dumps(record, sort_keys=True) + '\n' for record in records))

    def assert_refused(self, *args, why, **numbers):
        before = self.snapshot()
        fake, code = self.session('--resume', *args, **numbers)
        self.assertEqual(code, 2, self.text())
        self.assertIn('STOPPED before anything was sent', self.text())
        self.assertIn(why, self.text())
        self.assertEqual((self.opened, fake.log), (0, []))
        self.assertEqual(self.snapshot(), before)          # nothing deleted, nothing written


class TimeoutThenResume(ResumeBase):
    # Where the first session loses USB: add_fault arguments, and the files it had finished by then.
    STAGES = (
        ((('usb', 'mmc dev 1 0'), {}), 0),
        ((('usb', 'mmc read 0x13000000 0x3e000'), {}), 0),
        ((('usb', 'mmc read 0x13000000 0x41000'), {}), 0),
        ((('usb',), {'memory': True, 'nth': 1}), 0),              # the look at the buffer after the select
        ((('usb',), {'memory': True, 'nth': 3}), 0),              # the first piece of the first chunk
        ((('usb',), {'memory': True, 'nth': 2 + 4 * 32}), 0),     # the last piece of the first file
        ((('usb', 'mmc read 0x13000000 0x44000'), {}), 1),
        ((('usb',), {'memory': True, 'nth': 2 + 4 * 32 + 40}), 1),
        ((('usb', 'mmc read 0x13000000 0x1000 0x1'), {}), 2),     # the sector the user area must have
        ((('usb', 'mmc dev 1 1'), {}), 2),
        ((('usb', 'mmc read 0x13000000 0x1000 0x1'), {'nth': 2}), 2),   # the read boot0 must refuse
        ((('usb', 'mmc read 0x13000000 0x0 0x1000'), {}), 2),
        ((('usb',), {'memory': True, 'nth': 2 + 8 * 32 + 1 + 32}), 2),  # the last piece of boot0
        ((('usb', 'mmc dev 1 0'), {'nth': 2}), 3),
        ((('usb', 'mmc dev 1 2'), {}), 3),
        ((('usb', 'mmc read 0x13000000 0x0 0x1000'), {'nth': 2}), 3),
        ((('interrupt', 'mmc read 0x13000000 0x45000'), {}), 1),  # Ctrl+C: the device is alive, the rest is the same
        ((('interrupt',), {'memory': True, 'nth': 50}), 0),
    )

    def test_a_timeout_at_each_stage_then_resume_gives_the_whole_capture(self):
        for fault, finished in self.STAGES:
            with self.subTest(fault=fault):
                self.setUp()
                first, code = self.session(fault=fault)
                usb = fault[0][0] == 'usb'
                self.assert_failed_safely(first, code, alive=not usb, go_on=True)
                self.assertEqual(first.dead, usb)
                self.assertEqual([r['name'] for r in self.ledger().of('file')], [f[0] for f in FILES[:finished]])
                self.assertEqual(sorted(n for n in os.listdir(self.folder) if not n.endswith('.partial')),
                                 sorted(f[0] for f in FILES[:finished]))
                self.assertIn('with --resume', self.text())
                kept = self.snapshot()

                second, code = self.session('--resume')
                self.assertEqual(code, 0, self.text())
                self.assert_files_equal_emmc(self.emmc, FILES)
                # Only the missing files were read, each from its first sector, with every select,
                # every probe around a boot partition, and the user area selected last.
                self.assertEqual(second.commands(), doc_commands(FILES[finished:]))
                self.assertEqual((second.forbidden, self.emmc.writes, second.selected), ([], [], 0))
                for name in (f[0] for f in FILES[:finished]):
                    self.assertEqual(self.snapshot()[name], kept[name])
                records = self.ledger().records
                self.assertEqual([r['session'] for r in records if r['record'] == 'file'],
                                 [1] * finished + [2] * (len(FILES) - finished))
                self.assertEqual([r['outcome'] for r in records if r['record'] == 'session-end'],
                                 ['usb-lost' if usb else 'interrupted', 'read-all'])
                self.assertEqual(records[-1], {'record': 'complete', 'session': 2})
                self.assertIn(f'{finished} of 4 files are finished and match the ledger, {4 - finished} to read',
                              self.text())
                self.assertIn('ALL OK: 4 files', self.text())
                if finished:
                    self.assertIn('Read in: session 1: ' + ', '.join(f[0] for f in FILES[:finished]) + '; session 2: ',
                                  self.text())
                    self.assertIn('more than one burn-mode session', self.text())

    def test_the_timeout_of_the_first_real_run(self):
        # A full capture reading 64 bytes a request, as on 2026-12-22: USB is lost inside the fifth
        # chunk of user-start.raw. Nothing was finished; --resume starts that file again.
        fake = FakeCarThing(self.emmc, mem_block=64)
        fake.add_fault('usb', memory=True, nth=16 + 4 * 32768 + 29090)
        self.lines = []
        code = self.run_main(fake, '--ram-read', 'control')
        self.assert_failed_safely(fake, code, alive=False, go_on=True)
        self.assertIn('UsbFailure: reading RAM at 0x131c6840 failed on USB', self.text())
        self.assertEqual(os.listdir(self.folder), ['user-start.raw.partial'])
        self.assertEqual(os.path.getsize(os.path.join(self.folder, 'user-start.raw.partial')), 8388608)
        self.assertEqual(fake.log[-1], ('bulk', 'mmc dev 1 0'))       # one try, and it did not get through
        self.assertEqual(sum(1 for e in fake.log if e == ('bulk', 'mmc read 0x13000000 0x4000 0x1000')), 1)
        second, code = self.session('--resume', '--ram-read', 'control', only=None)
        self.assertEqual(code, 0, self.text())
        self.assertIn('user-start.raw.partial was left unfinished by an earlier session and is deleted', self.text())
        self.assertEqual(second.commands()[:3], ['mmc dev 1 0', 'amlmmc key', 'mmc read 0x13000000 0x0 0x1000'])
        self.assertEqual([(r['session'], r['ram_read']) for r in self.ledger().of('session')],
                         [(1, 'control'), (2, 'control')])

    def test_nothing_is_retried_inside_a_session(self):
        for fault in ((('usb', 'mmc read 0x13000000 0x3f000'), {}), (('usb',), {'memory': True, 'nth': 40})):
            with self.subTest(fault=fault):
                self.setUp()
                fake, code = self.session(fault=fault)
                self.assertEqual(code, 1)
                self.assertTrue(fake.dead)
                self.assertEqual(fake.log[-1], ('bulk', 'mmc dev 1 0'))     # after the call that failed: only this
                if fault[1]:
                    self.assertEqual(sum(1 for entry in fake.log if entry[0] == 'large'), 40)
                else:
                    self.assertEqual(fake.log.count(fake.log[-2]), 1)       # and that command was sent once

    def test_three_sessions(self):
        self.stopped_run((('usb', 'mmc read 0x13000000 0x45000'), {}))
        second, code = self.session('--resume', fault=(('usb', 'mmc dev 1 2'), {}))
        self.assert_failed_safely(second, code, alive=False, go_on=True)
        self.assertEqual(second.commands()[0], 'mmc dev 1 0')
        third, code = self.session('--resume')
        self.assertEqual(code, 0, self.text())
        self.assert_files_equal_emmc(self.emmc, FILES)
        self.assertEqual(third.commands(), doc_commands(FILES[3:]))
        self.assertEqual([(r['name'], r['session']) for r in self.ledger().of('file')],
                         [('gap-before-fip_a.raw', 1), ('gap-before-fip_b.raw', 2), ('boot0.raw', 2), ('boot1.raw', 3)])
        self.assertIn('Read in: session 1: gap-before-fip_a.raw; session 2: gap-before-fip_b.raw, boot0.raw; '
                      'session 3: boot1.raw', self.text())

    def test_the_unfinished_file_is_deleted_and_read_again_from_its_start(self):
        self.stopped_run()
        partial = os.path.join(self.folder, 'gap-before-fip_b.raw.partial')
        self.assertEqual(os.path.getsize(partial), 0x200000)         # one chunk was in
        with open(partial, 'r+b') as handle:                         # whatever it holds is never used
            handle.write(b'not what the device holds')
        second, code = self.session('--resume')
        self.assertEqual(code, 0, self.text())
        self.assertIn('gap-before-fip_b.raw.partial was left unfinished by an earlier session and is deleted',
                      self.text())
        self.assertEqual(second.commands()[1], 'mmc read 0x13000000 0x44000 0x1000')
        self.assert_files_equal_emmc(self.emmc, FILES)

    def test_reserved_is_read_in_one_session_with_the_key_command(self):
        only = 'reserved.raw,gap-before-env.raw'
        first, code = self.session(only=only, fault=(('usb', 'mmc read 0x13000000 0x21000'), {}))
        self.assert_failed_safely(first, code, alive=False, go_on=True)
        self.assertEqual(self.ledger().of('file'), [])
        self.emmc.patches[(0, 73728 + 5)] = b'\x77' * 512        # the vendor program "repairs" something at its start
        second, code = self.session('--resume', only=only)
        self.assertEqual(code, 0, self.text())
        self.assertEqual(second.commands()[:3], ['mmc dev 1 0', 'amlmmc key', 'mmc read 0x13000000 0x12000 0x1000'])
        self.assert_files_equal_emmc(self.emmc, [('reserved.raw', 0, 73728, 131072),
                                                 ('gap-before-env.raw', 0, 204800, 32768)])

    def test_reserved_finished_in_an_earlier_session_shows_reserved_as_it_was_then(self):
        only = 'reserved.raw,gap-before-env.raw'
        before = self.emmc.read(0, 73728, 8)
        first, code = self.session(only=only, fault=(('usb', 'mmc read 0x13000000 0x33000'), {}))
        self.assert_failed_safely(first, code, alive=False, go_on=True)
        self.emmc.patches[(0, 73728 + 5)] = b'\x77' * 512
        second, code = self.session('--resume', only=only)
        self.assertEqual(code, 0, self.text())
        self.assertNotIn('amlmmc key', second.commands())          # nothing read now touches the key area
        with open(os.path.join(self.folder, 'reserved.raw'), 'rb') as handle:
            self.assertEqual(handle.read(8 * 512), before)
        self.assertNotEqual(self.emmc.read(0, 73728, 8), before)
        self.assertIn('reserved.raw shows `reserved` as it was in its own session', self.text())
        self.assertIn('Read in: session 1: reserved.raw; session 2: gap-before-env.raw', self.text())

    def test_everything_read_and_only_the_last_select_lost(self):
        first, code = self.session(fault=(('usb', 'mmc dev 1 0'), {'nth': 3}))
        self.assert_failed_safely(first, code, alive=False, go_on=True)
        self.assertEqual(len(self.ledger().of('file')), 4)
        self.assertNotIn('SHA256SUMS', os.listdir(self.folder))
        second, code = self.session('--resume')
        self.assertEqual(code, 0, self.text())
        self.assertEqual((self.opened, second.log), (0, []))        # burn mode is not entered for nothing
        self.assert_files_equal_emmc(self.emmc, FILES)
        self.assertIn('The device was not used this time', self.lines[-1])
        self.assertEqual(self.ledger().records[-1], {'record': 'complete', 'session': None})
        self.assert_refused(why='complete')

    def test_completing_without_the_device_still_checks_every_file(self):
        self.session(fault=(('usb', 'mmc dev 1 0'), {'nth': 3}))
        real = rc.check_resume
        folder = self.folder

        def check_then_change(*args):
            result = real(*args)
            with open(os.path.join(folder, 'boot1.raw'), 'r+b') as handle:      # changed after the first check
                handle.write(b'X')
            return result
        rc.check_resume = check_then_change
        try:
            _, code = self.session('--resume')
        finally:
            rc.check_resume = real
        self.assertEqual(code, 1, self.text())
        self.assertIn('could not be completed', self.text())
        self.assertIn('different hash', self.text())
        self.assertNotIn('SHA256SUMS', os.listdir(self.folder))
        self.assertFalse(self.ledger().of('complete'))

    def test_sha256sums_that_cannot_be_written_is_completed_later_without_the_device(self):
        real_rename = os.rename

        def rename(old, new):
            if new.endswith('SHA256SUMS'):
                raise PermissionError('the file is in use')
            real_rename(old, new)
        os.rename = rename
        try:
            first, code = self.session()
        finally:
            os.rename = real_rename
        self.assert_failed_safely(first, code, go_on=True)
        self.assertEqual(first.selected, 0)
        # The session had ended well before that, and the ledger keeps saying so: one end line.
        self.assertEqual([r['outcome'] for r in self.ledger().of('session-end')], ['read-all'])
        self.assertEqual(sorted(os.listdir(self.folder)), sorted([f[0] for f in FILES] + ['SHA256SUMS.partial']))
        second, code = self.session('--resume')
        self.assertEqual((code, self.opened, second.log), (0, 0, []), self.text())
        self.assert_files_equal_emmc(self.emmc, FILES)

    def test_a_dry_run_of_a_resume_sends_and_deletes_nothing(self):
        self.stopped_run()
        before = self.snapshot()
        fake, code = self.session('--resume', '--dry-run')
        self.assertEqual(code, 0, self.text())
        self.assertEqual((self.opened, fake.log, self.snapshot()), (0, [], before))
        self.assertIn('1 of 4 files are finished and match the ledger, 3 to read', self.text())
        self.assertEqual([line.split('   ')[0] for line in self.lines[2:-1]], doc_commands(FILES[1:]))

    def test_a_pc_error_can_be_gone_on_with_and_claims_nothing(self):
        real_rename = os.rename

        def rename(old, new):
            if new.endswith('boot0.raw'):
                raise PermissionError('the file is in use')
            real_rename(old, new)
        os.rename = rename
        try:
            first, code = self.session()
        finally:
            os.rename = real_rename
        self.assert_failed_safely(first, code, go_on=True)
        self.assertEqual(self.ledger().of('session-end')[0]['outcome'], 'pc-error')
        self.assertIn('boot0.raw.partial', os.listdir(self.folder))
        second, code = self.session('--resume')
        self.assertEqual(code, 0, self.text())
        self.assertEqual(second.commands(), doc_commands(FILES[2:]))
        self.assert_files_equal_emmc(self.emmc, FILES)

    def test_no_device_on_a_resume_leaves_the_folder_as_it_was(self):
        self.stopped_run()
        before = self.snapshot()
        self.lines = []
        code = self.run_main(rc.DeviceError('could not enter USB burn mode'), '--only', ONLY, '--resume')
        self.assertEqual(code, 1)
        self.assertEqual(self.snapshot(), before)
        self.assertIn('TO GO ON', self.text())
        self.assertEqual(len(self.ledger().of('session')), 1)
        _, code = self.session('--resume')
        self.assertEqual(code, 0, self.text())

    def test_a_session_that_was_cut_off_without_an_end_line_can_be_gone_on_with(self):
        # The PC lost power or the script was killed: the ledger has the session and its finished
        # file, and no line for how it ended. Twice in a row, then a session that finishes.
        self.stopped_run()
        self.rewrite_ledger(lambda records: records.pop())
        self.assertEqual([r['record'] for r in self.ledger().records], ['capture', 'session', 'file'])
        second, code = self.session('--resume', fault=(('usb', 'mmc dev 1 2'), {}))
        self.assertEqual(code, 1, self.text())
        self.rewrite_ledger(lambda records: records.pop())
        self.assertEqual([r['record'] for r in self.ledger().records],
                         ['capture', 'session', 'file', 'session', 'file', 'file'])
        third, code = self.session('--resume')
        self.assertEqual(code, 0, self.text())
        self.assertEqual(third.commands(), doc_commands(FILES[3:]))
        self.assert_files_equal_emmc(self.emmc, FILES)
        self.assertEqual([r['session'] for r in self.ledger().of('file')], [1, 2, 2, 3])
        self.assertEqual([r['session'] for r in self.ledger().of('session-end')], [3])

    def test_a_session_that_stops_on_anything_else_closes_the_folder(self):
        for kind, starts_with in (('failed', 'mmc read 0x13000000 0x45000'), ('garbage', 'mmc dev 1 1'),
                                  ('silent', 'mmc read 0x13000000 0x46000'), ('silent', 'mmc dev 1 2')):
            with self.subTest(kind=kind, starts_with=starts_with):
                self.setUp()
                first, code = self.session(fault=((kind, starts_with), {'forever': True}))
                self.assert_failed_safely(first, code, go_on=False)
                self.assertNotIn('--resume', self.text())
                self.assertIn('use a new folder for the next try', self.text())
                self.assert_refused(why='stopped on something that was not a lost USB link')
                self.assertIn('What it read is not trusted', self.text())

    def test_a_resumed_session_that_stops_on_anything_else_closes_the_folder_too(self):
        self.stopped_run()
        second, code = self.session('--resume', fault=(('silent', 'mmc dev 1 1'), {'forever': True}))
        self.assert_failed_safely(second, code, go_on=False)
        self.assertIn('WrongPartition', self.text())
        self.assert_refused(why='session 2 of this capture stopped')


class ResumeRefused(ResumeBase):
    def test_an_existing_folder_is_still_refused_without_the_flag(self):
        self.stopped_run()
        before = self.snapshot()
        fake, code = self.session()
        self.assertEqual((code, self.opened, fake.log), (2, 0, []))
        self.assertIn('already exists', self.text())
        self.assertIn('add --resume', self.text())
        self.assertEqual(self.snapshot(), before)

    def test_a_ledger_without_its_folder_is_refused_both_ways(self):
        self.stopped_run()
        os.rename(self.folder, self.folder + '-moved')
        for args in ((), ('--resume',)):
            fake, code = self.session(*args)
            self.assertEqual((code, self.opened, fake.log), (2, 0, []), self.text())
            self.assertFalse(os.path.exists(self.folder))

    def test_a_folder_without_its_ledger_is_refused(self):
        self.stopped_run()
        os.remove(rc.ledger_path(self.folder))
        fake, code = self.session('--resume')
        self.assertEqual((code, self.opened, fake.log), (2, 0, []), self.text())
        self.assertIn('needs the folder of a stopped run and its ledger', self.text())
        self.assertEqual(sorted(os.listdir(self.folder)), ['gap-before-fip_a.raw', 'gap-before-fip_b.raw.partial'])

    def test_a_folder_never_started_cannot_be_resumed(self):
        fake, code = self.session('--resume')
        self.assertEqual((code, self.opened, fake.log), (2, 0, []))
        self.assertFalse(os.path.exists(self.folder))
        os.mkdir(self.folder)                                         # an empty folder of the right name is no better
        fake, code = self.session('--resume')
        self.assertEqual((code, self.opened, os.listdir(self.folder)), (2, 0, []))

    def test_other_numbers_or_another_file_list_are_refused(self):
        self.stopped_run()
        self.assert_refused(why='started with --boot 4096 --end 7733248 --size 7733248', boot=8192)
        self.assert_refused(why='only gone on with under the same three numbers', size=END + 8)
        self.assert_refused(why='started with --boot', end=7634944, size=END)
        self.assert_refused(why='another list of files', only=ONLY + ',reserved.raw')
        self.assert_refused(why='another list of files', only='gap-before-fip_a.raw,boot0.raw,boot1.raw')
        self.assert_refused(why='another list of files', only=None)
        _, code = self.session('--resume')
        self.assertEqual(code, 0, self.text())

    def test_a_finished_file_that_changed_is_refused(self):
        name = 'gap-before-fip_a.raw'

        def flip(path):
            with open(path, 'r+b') as handle:
                handle.seek(4000000)
                byte = handle.read(1)
                handle.seek(4000000)
                handle.write(bytes([byte[0] ^ 1]))

        def truncate(path):
            os.truncate(path, 8388608 - 512)

        def grow(path):
            with open(path, 'ab') as handle:
                handle.write(bytes(512))

        def swap(path):                        # the right size, another file's bytes
            os.remove(path)
            with open(path, 'wb') as handle:
                handle.write(self.emmc.read(0, 278528, 16384))

        def to_folder(path):
            os.remove(path)
            os.mkdir(path)

        for change, why in ((flip, 'no longer has the hash'), (truncate, 'is 8388096 bytes, not the 8388608'),
                            (grow, 'is 8389120 bytes'), (swap, 'no longer has the hash'),
                            (os.remove, 'it is not a plain file'), (to_folder, 'it is not a plain file')):
            with self.subTest(change=change.__name__):
                self.setUp()
                self.stopped_run()
                change(os.path.join(self.folder, name))
                self.assert_refused(why=why)
                self.assertIn('Use a new folder', self.text())

    def test_a_folder_that_holds_something_else_is_refused(self):
        for entry in ('notes.txt', 'boot0.raw', 'gap-before-fip_a.raw.partial', 'gap-tail.raw.partial', 'other.partial'):
            with self.subTest(entry=entry):
                self.setUp()
                self.stopped_run()
                with open(os.path.join(self.folder, entry), 'wb') as handle:
                    handle.write(self.emmc.read(1, 0, 4096))
                self.assert_refused(why=f'holds {entry}, which the ledger does not explain')
        self.setUp()
        self.stopped_run()
        os.mkdir(os.path.join(self.folder, 'boot0.raw.partial'))
        self.assert_refused(why='holds boot0.raw.partial')

    def test_a_complete_capture_is_not_resumed(self):
        _, code = self.session()
        self.assertEqual(code, 0)
        self.assert_refused(why='the ledger says this capture is complete')
        self.rewrite_ledger(lambda records: records.pop())
        self.assert_refused(why='has a SHA256SUMS: it is a complete capture')

    def test_a_ledger_that_was_edited_is_refused(self):
        def set_field(index, key, value):
            return lambda records: records[index].__setitem__(key, value)

        def drop(index):
            return lambda records: records.pop(index)

        def add(index, record):
            return lambda records: records.insert(index, record)

        file_line = {'record': 'file', 'session': 1, 'name': 'boot0.raw', 'hwpart': 1, 'first': 0, 'sectors': 4096,
                     'bytes': 2097152, 'sha256': hashlib.sha256(self.emmc.read(1, 0, 4096)).hexdigest()}
        # The ledger of stopped_run(): 0 capture, 1 session, 2 file (gap-before-fip_a.raw), 3 session-end.
        changes = (
            ('hash', set_field(2, 'sha256', '0' * 64), 'no longer has the hash'),
            ('hash of another length', set_field(2, 'sha256', 'abc'), 'is not a SHA-256'),
            ('hash in capitals', set_field(2, 'sha256', 'A' * 64), 'is not a SHA-256'),
            ('first sector', set_field(2, 'first', 253953), 'sector range'),
            ('sectors', set_field(2, 'sectors', 16383), 'sector range'),
            ('bytes', set_field(2, 'bytes', 8388607), 'sector range'),
            ('hardware partition', set_field(2, 'hwpart', 1), 'sector range'),
            ('name', set_field(2, 'name', 'gap-tail.raw'), 'not expected'),
            ('name of another file', set_field(2, 'name', 'boot0.raw'), 'sector range'),
            ('file line dropped', drop(2), 'holds gap-before-fip_a.raw, which the ledger does not explain'),
            ('file line twice', lambda r: r.insert(3, dict(r[2])), 'is there twice'),
            ('file line for a file that is not there', add(3, file_line), 'it is not a plain file'),
            ('file line of another session', set_field(2, 'session', 2), 'out of place'),
            ('file line after the session ended', lambda r: r.append(dict(file_line)), 'out of place'),
            ('capture line dropped', drop(0), 'does not start with a capture record'),
            ('version', set_field(0, 'version', 2), 'does not start with a capture record'),
            ('files of the capture', set_field(0, 'files', []), 'another list of files'),
            ('boot of the capture', set_field(0, 'boot', 8192), 'started with --boot 8192'),
            ('session number', set_field(1, 'session', 2), 'out of place'),
            ('session line dropped', drop(1), 'out of place'),
            ('sessions numbered from 2', lambda r: [x.__setitem__('session', 2) for x in r[1:]], 'out of place'),
            ('session line twice', lambda r: r.insert(2, dict(r[1])), 'out of place'),
            ('file line of a session that a later one replaced', lambda r: r.extend([dict(r[1], session=2), file_line]),
             'out of place'),
            ('ram_read', set_field(1, 'ram_read', 'other'), 'out of place'),
            ('outcome', set_field(3, 'outcome', 'fine'), 'ended in an unknown way'),
            ('outcome stopped', set_field(3, 'outcome', 'stopped'), 'stopped on something that was not a lost USB link'),
            ('end of another session', set_field(3, 'session', 7), 'out of place'),
            ('end twice', lambda r: r.append(dict(r[3])), 'out of place'),
            ('unknown record', lambda r: r.append({'record': 'note'}), "'note' record is out of place"),
            ('complete', lambda r: r.append({'record': 'complete', 'session': 1}), 'says this capture is complete'),
            ('a missing field', lambda r: r[2].pop('sectors'), 'KeyError'),
            ('a record that is no object', lambda r: r.append(5), 'a line is not a record'),
            ('a record without a kind', lambda r: r.append({'session': 1}), 'a line is not a record'),
        )
        for label, change, why in changes:
            with self.subTest(label=label):
                self.setUp()
                self.stopped_run()
                self.rewrite_ledger(change)
                self.assert_refused(why=why)

    def test_a_ledger_that_is_cut_off_or_not_json_is_refused(self):
        def cut(data):
            return data[:-10]

        def no_newline(data):
            return data[:-1]

        def half(data):
            return data[:len(data) // 2]

        for label, change in (('cut', cut), ('no newline', no_newline), ('half', half), ('empty', lambda d: b''),
                              ('not json', lambda d: b'hello\n'), ('blank line', lambda d: d + b'\n'),
                              ('not utf-8', lambda d: d + b'\xff\xfe\n')):
            with self.subTest(label=label):
                self.setUp()
                self.stopped_run()
                path = rc.ledger_path(self.folder)
                with open(path, 'rb') as handle:
                    data = handle.read()
                with open(path, 'wb') as handle:
                    handle.write(change(data))
                self.assert_refused(why='cannot be read')
                self.assertIn('use a new folder', self.text())


class LedgerFile(ResumeBase):
    def test_what_a_one_session_capture_records(self):
        _, code = self.session()
        self.assertEqual(code, 0)
        path = rc.ledger_path(self.folder)
        self.assertEqual(path, self.folder + '.ledger.jsonl')
        self.assertEqual(os.path.dirname(path), os.path.dirname(self.folder))     # next to the folder, not in it
        records = self.ledger().records
        self.assertEqual(records[0], {'record': 'capture', 'version': 1, 'boot': 4096, 'end': END, 'size': END,
                                      'files': [list(f) for f in FILES]})
        self.assertEqual(sorted(records[1]), ['ram_read', 'record', 'session', 'started'])
        self.assertEqual((records[1]['session'], records[1]['ram_read']), (1, 'bulk'))
        self.assertRegex(records[1]['started'], r'^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$')
        for record, (name, hwpart, first, sectors) in zip(records[2:6], FILES):
            self.assertEqual(record, {'record': 'file', 'session': 1, 'name': name, 'hwpart': hwpart, 'first': first,
                                      'sectors': sectors, 'bytes': sectors * 512,
                                      'sha256': hashlib.sha256(self.emmc.read(hwpart, first, sectors)).hexdigest()})
        self.assertEqual(records[6:], [{'record': 'session-end', 'session': 1, 'outcome': 'read-all', 'reason': ''},
                                       {'record': 'complete', 'session': 1}])
        self.assertIn(f'the ledger is {path}', self.text())
        self.assertNotIn('Read in:', self.text())                  # one session: nothing to point out

    def test_a_file_is_recorded_only_when_it_is_whole_on_disk_under_its_name(self):
        seen = []
        real_append = rc.Ledger.append
        folder = self.folder

        def append(ledger, record, mode='a'):
            if record['record'] == 'file':
                seen.append((record['name'], sorted(os.listdir(folder)),
                             os.path.getsize(os.path.join(folder, record['name']))))
            real_append(ledger, record, mode)
        rc.Ledger.append = append
        try:
            _, code = self.session(only='boot0.raw,boot1.raw')
        finally:
            rc.Ledger.append = real_append
        self.assertEqual(code, 0)
        self.assertEqual(seen, [('boot0.raw', ['boot0.raw'], 2097152), ('boot1.raw', ['boot0.raw', 'boot1.raw'], 2097152)])

    def test_the_ledger_is_never_rewritten(self):
        self.stopped_run()
        with open(rc.ledger_path(self.folder), 'rb') as handle:
            first = handle.read()
        self.session('--resume')
        with open(rc.ledger_path(self.folder), 'rb') as handle:
            self.assertTrue(handle.read().startswith(first))

    def test_a_ledger_left_from_another_run_blocks_a_new_folder(self):
        with open(rc.ledger_path(self.folder), 'w') as handle:
            handle.write('{}\n')
        fake, code = self.session()
        self.assertEqual((code, self.opened, fake.log), (2, 0, []))
        self.assertIn('.ledger.jsonl already exists', self.text())
        self.assertFalse(os.path.exists(self.folder))

    def test_a_ledger_that_cannot_be_written_stops_the_session_before_any_read(self):
        real_append = rc.Ledger.append

        def append(ledger, record, mode='a'):
            if record['record'] == 'session':
                raise OSError('disk full')
            real_append(ledger, record, mode)
        rc.Ledger.append = append
        try:
            fake, code = self.session()
        finally:
            rc.Ledger.append = real_append
        self.assertEqual(code, 1)
        self.assertEqual(fake.commands(), ['mmc dev 1 0'])        # only the closing select
        self.assertEqual(os.listdir(self.folder), [])


if __name__ == '__main__':
    unittest.main()

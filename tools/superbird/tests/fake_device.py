"""A fake Car Thing in USB burn mode, for the tests of raw_capture.py.

It models what the vendor program does with the three commands the script may send, as read in
the vendor U-Boot source (spsgsb/uboot at fd61b370): common/cmd_mmc.c (do_mmc_read, do_mmc_dev),
drivers/mmc/mmc.c (mmc_bread, emmckey_is_access_range_legal, mmc_init) and common/cmd_aml_mmc.c
(do_amlmmc_key). Whether a real device behaves like that source is not known (guess).

Anything else it receives is kept in `forbidden`, and `mmc write` really changes the fake eMMC,
so a test can prove that nothing of the kind arrived.
"""
import struct

SECTOR = 512
RAM_BASE = 0x13000000
RAM_BYTES = 0x1000 * SECTOR
KEY_FIRST, KEY_LAST = 73760, 74271


class FakeEmmc:
    """Three hardware partitions. Every sector has its own bytes unless a range is set to zeros."""

    def __init__(self, user_sectors, boot_sectors, zero_ranges=(), same_boot=False):
        self.sectors = {0: user_sectors, 1: boot_sectors, 2: boot_sectors}
        self.zero_ranges = list(zero_ranges)     # (hwpart, first, sectors)
        self.same_boot = same_boot               # boot1 holds the same bytes as boot0
        self.patches = {}                        # (hwpart, lba) -> 512 bytes
        self.writes = []

    def read(self, hwpart, first, count):
        assert first >= 0 and count >= 0 and first + count <= self.sectors[hwpart]
        tag = 1 if (self.same_boot and hwpart == 2) else hwpart
        data = bytearray(b''.join(struct.pack('<4sIQ', b'SECT', tag, lba) * 32 for lba in range(first, first + count)))
        for part, zero_first, zero_count in self.zero_ranges:
            start, stop = max(first, zero_first), min(first + count, zero_first + zero_count)
            if part == hwpart and start < stop:
                data[(start - first) * SECTOR:(stop - first) * SECTOR] = bytes((stop - start) * SECTOR)
        for (part, lba), sector in self.patches.items():
            if part == hwpart and first <= lba < first + count:
                data[(lba - first) * SECTOR:(lba - first + 1) * SECTOR] = sector
        return bytes(data)


class Fault:
    """Make the `nth` call (from 1) that `match` accepts go wrong in the way `kind` says.

    Kinds for commands: 'failed' (answers failed, does nothing), 'silent' (answers success, does
    nothing), 'half' (a read fills only the first half, answers success), 'not-last' (a read fills
    all but the last sector, answers success), 'middle' (a read fills only its first and last
    sector, answers success), 'garbage', 'empty', 'usb' (raises, and the device stops answering),
    'interrupt' (raises KeyboardInterrupt). Kinds for memory reads: 'short', 'usb', 'interrupt'.
    With `forever`, every matching call from the nth on goes wrong.
    """

    def __init__(self, kind, match, nth=1, forever=False):
        self.kind, self.match, self.nth, self.forever = kind, match, nth, forever
        self.seen = 0

    def hits(self, *call):
        if not self.match(*call):
            return False
        self.seen += 1
        return self.seen >= self.nth if self.forever else self.seen == self.nth


class FakeCarThing:
    def __init__(self, emmc, mem_block=RAM_BYTES):
        self.emmc = emmc
        self.mem_block = mem_block
        self.ram = bytearray(b'\xa5\x5a\xc3\x3c' * (RAM_BYTES // 4))   # whatever was there before
        self.selected = 0
        self.key_flag = False
        self.dead = False
        self.log = []            # every call: ('bulk', text) or ('mem', address, length)
        self.forbidden = []      # every command that is not a select, the key command or a read
        self.faults = []

    def commands(self):
        return [entry[1] for entry in self.log if entry[0] == 'bulk']

    def add_fault(self, kind, starts_with=None, nth=1, forever=False, memory=False, ends_with=''):
        if memory:
            fault = Fault(kind, lambda what, *rest: what == 'mem', nth, forever)
        else:
            fault = Fault(kind, lambda what, text, *rest: what == 'bulk' and text.startswith(starts_with)
                          and text.endswith(ends_with), nth, forever)
        self.faults.append(fault)

    def _fault(self, *call):
        for fault in self.faults:
            if fault.hits(*call):
                return fault.kind
        return None

    @staticmethod
    def _reply(text):
        return text + bytes(512 - len(text))

    def bulk_cmd(self, text):
        self.log.append(('bulk', text))
        if self.dead:
            raise OSError('the device does not answer')
        kind = self._fault('bulk', text)
        if kind == 'usb':
            self.dead = True
            raise OSError('timeout')
        if kind == 'interrupt':
            raise KeyboardInterrupt()
        if kind == 'failed':
            return self._reply(b'failed:')
        if kind == 'garbage':
            return self._reply(b'\xff\xfe???')
        if kind == 'failed-inside':                 # the word, but not at the start of the reply
            return self._reply(b'xx failed')
        if kind == 'empty':
            return b''
        if kind == 'silent':
            return self._reply(b'success')
        argv = text.split(' ')
        if argv[:2] == ['mmc', 'dev'] and len(argv) == 4:
            dev, part = int(argv[2], 10), int(argv[3], 10)
            self.key_flag = False                 # mmc_init runs again and ends by clearing the flag
            if dev != 1 or part not in (0, 1, 2):
                self.forbidden.append(text)
                return self._reply(b'failed:')
            self.selected = part
            return self._reply(b'success')
        if argv == ['amlmmc', 'key']:
            self.key_flag = True
            return self._reply(b'success')
        if argv[:2] == ['mmc', 'read'] and len(argv) == 5:
            address, blk, cnt = (int(a, 16) for a in argv[2:])
            return self._reply(b'success' if self._mmc_read(address, blk, cnt, kind) else b'failed:')
        self.forbidden.append(text)
        if argv[:2] == ['mmc', 'write'] and len(argv) == 5:
            self.emmc.writes.append(text)
            return self._reply(b'success')
        return self._reply(b'failed:')

    def _mmc_read(self, address, blk, cnt, kind):
        if cnt == 0 or blk + cnt > self.emmc.sectors[self.selected]:
            return False                          # "block number exceeds max"
        if not self.key_flag and KEY_FIRST <= blk + cnt - 1 and KEY_LAST >= blk and cnt != blk:
            return False                          # "Emmckey: Access range is illegal!" (cnt != blk is the source's)
        offset = address - RAM_BASE
        if offset < 0 or offset + cnt * SECTOR > RAM_BYTES:
            self.forbidden.append(f'read into RAM outside the buffer: {hex(address)}')
            return False
        data = self.emmc.read(self.selected, blk, cnt)
        if kind == 'half':
            data = data[:len(data) // 2]
        elif kind == 'not-last':
            data = data[:-SECTOR]
        elif kind == 'middle':
            self.ram[offset:offset + SECTOR] = data[:SECTOR]
            self.ram[offset + len(data) - SECTOR:offset + len(data)] = data[-SECTOR:]
            return True
        self.ram[offset:offset + len(data)] = data
        return True

    def read_mem(self, address, length):
        self.log.append(('mem', address, length))
        if self.dead:
            raise OSError('the device does not answer')
        kind = self._fault('mem', address, length)
        if kind == 'usb':
            self.dead = True
            raise OSError('pipe error')
        if kind == 'interrupt':
            raise KeyboardInterrupt()
        offset = address - RAM_BASE
        assert 0 <= offset and offset + length <= RAM_BYTES and length <= self.mem_block, 'wild memory read'
        data = bytes(self.ram[offset:offset + length])
        return data[:-1] if kind == 'short' else data

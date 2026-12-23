"""A fake Car Thing in USB burn mode, for the tests of raw_capture.py, and (at the end) a fake
Car Thing in USB Mode, for the tests of first_stage_proof.py.

It models what the vendor program does with the four commands the script may send, as read in
the vendor U-Boot source (spsgsb/uboot at fd61b370): common/cmd_mmc.c (do_mmc_read, do_mmc_dev),
drivers/mmc/mmc.c (mmc_bread, emmckey_is_access_range_legal, mmc_init), common/cmd_aml_mmc.c
(do_amlmmc_key), and for `upload mem` drivers/usb/gadget/v2_burning/v2_common/optimus_download.c
(optimus_parse_download_cmd) and optimus_buffer_manager.c. Whether a real device behaves like that
source is not known (guess).

Anything else it receives is kept in `forbidden`, and `mmc write` really changes the fake eMMC,
so a test can prove that nothing of the kind arrived.

The upload, from that source:
  `upload mem <address> normal <bytes>`  notes the address and the length and answers success. With
        `mem` no partition is looked up and nothing is read from the eMMC (optimus_storage_read
        only compares two pointers). A length of 0 is refused ("write back size").
  request 0x33  writes 0xefe8 and the length of the next piece, at most 64 KiB, over the first 8
        bytes of the buffer that held the last command's answer, sends 16 bytes of it, and then
        puts that piece of RAM on the bulk IN endpoint (usb_pcd.c, do_vendor_in_complete). When the
        piece has been read the count of pieces goes up by one (do_bulk_complete). Asked again
        before that, it offers the same piece again. With nothing left it announces 0 bytes.
  The device expects no acknowledgement. Every other `upload` and every `download` is kept in
  `forbidden`: `upload store` would read a partition, and `download mem` would let request 0x32
  write RAM.

FakeUsbDev and FakeSoc put the same fake behind the USB requests themselves, as pyusb and pyamlboot
would show them: the vendor requests of drivers/usb/gadget/v2_burning/v2_usb_tool/usb_pcd.c
(do_vendor_request, do_vendor_out_complete) and the "no more IN data after a timeout" of
dwc_pcd_irq.c (handle_in_ep_timeout_intr). That is for the tests of raw_capture.UsbTransport.
"""
import array
import hashlib
import struct

SECTOR = 512
RAM_BASE = 0x13000000
RAM_BYTES = 0x1000 * SECTOR
UPLOAD_SLOT = 64 << 10      # OPTIMUS_DOWNLOAD_SLOT_SZ
UPLOAD_MAGIC = 0xefe8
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
    'interrupt' (raises KeyboardInterrupt). Kinds for memory reads, of either sort: 'short', 'usb',
    'interrupt'. Kinds for the header of an upload: 'usb', 'interrupt', 'short' (8 bytes), 'long'
    (64 bytes), 'magic', 'less' and 'more' (announces 512 bytes less or more than is due), 'zero'.
    Kinds for the data of an upload: 'short', 'usb', 'interrupt'.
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
    def __init__(self, emmc, mem_block=RAM_BYTES, large_block=0x10000):
        self.emmc = emmc
        self.mem_block = mem_block       # most bytes per read_mem (the real request: 64)
        self.large_block = large_block   # most bytes per read_large
        self.ram = bytearray(b'\xa5\x5a\xc3\x3c' * (RAM_BYTES // 4))   # whatever was there before
        self.selected = 0
        self.key_flag = False
        self.dead = False
        self.log = []            # every call: ('bulk', text), ('mem', address, length), ('large', address, length),
        #                          ('uphdr',) or ('updata', length)
        self.forbidden = []      # every command that is not a select, the key command, a read or `upload mem`
        self.faults = []
        self.upload = [0, 0, 0]  # RAM offset, bytes and finished pieces of the upload the last `upload mem` set up
        self.result = bytes(512)     # _resultInfo: the answer to the last command; request 0x33 sends its start
        self.bulk_in = None      # what waits on the bulk IN endpoint for an upload: None is nothing at all

    def commands(self):
        return [entry[1] for entry in self.log if entry[0] == 'bulk']

    def add_fault(self, kind, starts_with=None, nth=1, forever=False, memory=False, ends_with='', upload=None):
        if upload:                   # 'header' or 'data'
            fault = Fault(kind, lambda what, *rest: what == {'header': 'uphdr', 'data': 'updata'}[upload], nth, forever)
        elif memory:
            fault = Fault(kind, lambda what, *rest: what in ('mem', 'large'), nth, forever)
        else:
            fault = Fault(kind, lambda what, *rest: what == 'bulk' and rest[0].startswith(starts_with)
                          and rest[0].endswith(ends_with), nth, forever)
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
        self.bulk_in = None                       # the answer replaces whatever waited on bulk IN
        reply = self._bulk_cmd(text)
        self.result = bytes(reply).ljust(512, b'\0')
        return reply

    def _bulk_cmd(self, text):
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
        if argv[0] == 'upload' and len(argv) == 5 and argv[1] == 'mem' and argv[3] == 'normal':
            try:
                address, size = int(argv[2], 16), int(argv[4], 16)
            except ValueError:
                self.forbidden.append(text)
                return self._reply(b'failed:')
            offset = address - RAM_BASE
            if not argv[2].startswith('0x') or not argv[4].startswith('0x') or offset < 0 or offset + size > RAM_BYTES:
                self.forbidden.append(f'upload of RAM outside the buffer: {text}')
                return self._reply(b'failed:')
            if size == 0:
                return self._reply(b'failed:')    # "write back size 0 < align size"
            self.upload = [offset, size, 0]
            return self._reply(b'success')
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

    def upload_envelope(self):
        """What request 0x33 does: returns the 16 bytes it answers, and puts the piece on bulk IN."""
        offset, total, pieces = self.upload
        length = min(UPLOAD_SLOT, max(0, total - pieces * UPLOAD_SLOT))
        self.result = struct.pack('<II', UPLOAD_MAGIC, length) + self.result[8:]
        start = offset + pieces * UPLOAD_SLOT
        self.bulk_in = bytes(self.ram[start:start + length])     # empty: the device sends a packet of no bytes
        return self.result[:16]

    def upload_take(self, size):
        """`size` bytes of the piece that waits on bulk IN. The piece counts once all of it was read."""
        data, self.bulk_in = self.bulk_in[:size], self.bulk_in[size:]
        if not self.bulk_in:
            self.bulk_in = None
            self.upload[2] += 1
        return data

    def upload_header(self):
        """Request 0x33, AM_REQ_UPLOAD, as raw_capture.UsbTransport.upload_header gives it."""
        self.log.append(('uphdr',))
        if self.dead:
            raise OSError('the device does not answer')
        kind = self._fault('uphdr')
        if kind == 'usb':
            self.dead = True
            raise OSError('timeout')
        if kind == 'interrupt':
            raise KeyboardInterrupt()
        header = self.upload_envelope()
        length = struct.unpack('<I', header[4:8])[0]
        if kind == 'short':
            return header[:8]
        if kind == 'long':
            return header + bytes(48)
        if kind == 'magic':
            return b'\xe8\xef\x01\x00' + header[4:]
        if kind in ('less', 'more', 'zero'):
            return header[:4] + struct.pack('<I', {'less': length - 512, 'more': length + 512, 'zero': 0}[kind]) + header[8:]
        return header

    def upload_data(self, length):
        """The bulk reads that fetch the piece a header announced, as one call."""
        self.log.append(('updata', length))
        if self.dead:
            raise OSError('the device does not answer')
        kind = self._fault('updata', length)
        if kind == 'usb' or self.bulk_in is None:     # nothing waits: the device answers nothing until the PC gives up
            self.dead = True
            raise OSError('timeout')
        if kind == 'interrupt':
            raise KeyboardInterrupt()
        data = self.upload_take(length)
        return data[:-1] if kind == 'short' else data

    def read_mem(self, address, length):
        """Request 0x02, AM_REQ_READ_MEM: the bytes come back in the answer."""
        return self._read_ram('mem', address, length, self.mem_block)

    def read_large(self, address, length):
        """Request 0x12, AM_REQ_RD_LARGE_MEM, with the bulk reads that follow it, as one call."""
        return self._read_ram('large', address, length, self.large_block)

    def _read_ram(self, what, address, length, most):
        self.log.append((what, address, length))
        if self.dead:
            raise OSError('the device does not answer')
        kind = self._fault(what, address, length)
        if kind == 'usb':
            self.dead = True
            raise OSError('pipe error')
        if kind == 'interrupt':
            raise KeyboardInterrupt()
        offset = address - RAM_BASE
        assert 0 <= offset and offset + length <= RAM_BYTES and 0 < length <= most, 'wild memory read'
        data = bytes(self.ram[offset:offset + length])
        return data[:-1] if kind == 'short' else data


# --- burn mode as USB requests: what raw_capture.UsbTransport talks to -----------------------------

BULK_IN = 0x81
DEVICE_BLOCK = 8 * 512      # DWC_BLK_MAX_LEN at high speed: the most the device queues per transfer


class FakeUsbDev:
    """The pyusb device of a FakeCarThing in burn mode: ctrl_transfer, read and write.

    From usb_pcd.c at fd61b370 (guess that a device runs it):
      0xc0/0x02 READ_MEM      memcpy of wLength bytes from (wValue << 16) + wIndex, answered on the
                              control endpoint. Its buffer is 512 bytes and the control IN code
                              cannot continue a transfer ("FIX ME" in handle_ep0), so more than one
                              64-byte packet is not modelled: it is an assertion here.
      0x40/0x12 RD_LARGE_MEM  16 bytes of data: address, length, two unused words. The device then
                              sends `length` bytes from that address on bulk IN, in transfers of
                              at most 4096 bytes, and ignores wValue and wIndex.
      0x40/0x11 WR_LARGE_MEM  the same with the direction turned round: bulk OUT data is WRITTEN
                              to that address. Never expected: kept in `forbidden`, and it works.
      0x40/0x01 WRITE_MEM     the data is written to (wValue << 16) + wIndex. The same.
      0x40/0x34 BULKCMD       the text is run and 512 bytes of answer are sent on bulk IN.
      0xc0/0x33 UPLOAD        answers wLength bytes: 0xefe8, the length of the next piece of the
                              upload that `upload mem` set up, and what the answer buffer held
                              after them. That piece of RAM then waits on bulk IN. wValue and
                              wIndex are not looked at. Nothing is expected back from the PC.
      0x40/0x32 DOWNLOAD      bulk OUT data is written to where a `download` command said. Never
                              expected: kept in `forbidden`, like every request not listed here.
    A new request replaces whatever was still waiting on bulk IN.

    After a transfer the PC gave up on (`timeout_at`), every later request raises: that is what the
    owner saw on the real device. Which part of the source causes it is a (guess). This fake does not
    model the stall a source review expects for a bulk read longer than one 512-byte packet.
    """

    def __init__(self, thing):
        self.thing = thing
        self.waiting = b''          # bytes the device has ready on bulk IN
        self.uploading = False      # what waits is a piece of an upload (it may be a packet of no bytes)
        self.write_to = None        # RAM offset a WR_LARGE_MEM armed
        self.requests = []          # (bmRequestType, bRequest, wValue, wIndex, data or length, timeout)
        self.reads = []             # (endpoint, size, timeout)
        self.timeout_at = None      # ('control', n) or ('read', n): the nth such call (from 1) times out
        self.short_at = None        # n: the nth bulk read returns one byte less than was asked for

    def _dead_or_due(self, what, count):
        if self.thing.dead:
            raise OSError('timeout: the device answers nothing')
        if self.timeout_at == (what, count):
            self.thing.dead = True
            raise OSError('timeout')

    def ctrl_transfer(self, bmRequestType, bRequest, wValue=0, wIndex=0, data_or_wLength=None, timeout=None):
        self.requests.append((bmRequestType, bRequest, wValue, wIndex, data_or_wLength, timeout))
        self._dead_or_due('control', len(self.requests))
        pair = (bmRequestType, bRequest)
        self.uploading = False
        if pair == (0xc0, 0x33):
            self.thing.log.append(('uphdr',))
            self.thing.upload_envelope()
            self.waiting, self.uploading = self.thing.bulk_in, True
            return array.array('B', self.thing.result[:data_or_wLength])
        self.thing.bulk_in = None
        if pair == (0xc0, 0x02):
            assert 0 < data_or_wLength <= 64, 'a control read of more than one packet'
            offset = (wValue << 16) + wIndex - RAM_BASE
            assert 0 <= offset and offset + data_or_wLength <= RAM_BYTES, 'wild memory read'
            self.thing.log.append(('mem', offset + RAM_BASE, data_or_wLength))
            return array.array('B', self.thing.ram[offset:offset + data_or_wLength])
        if pair in ((0x40, 0x12), (0x40, 0x11)):
            address, length, _, _ = struct.unpack('<IIII', bytes(data_or_wLength))
            offset = address - RAM_BASE
            assert 0 <= offset and offset + length <= RAM_BYTES, 'wild memory transfer'
            if bRequest == 0x12:
                self.thing.log.append(('large', address, length))
                self.waiting = bytes(self.thing.ram[offset:offset + length])
            else:
                self.thing.forbidden.append('USB request 0x11: write large memory')
                self.write_to = offset
            return 16
        if pair == (0x40, 0x34):
            text = bytes(data_or_wLength if not isinstance(data_or_wLength, str) else data_or_wLength.encode())
            self.waiting = self.thing.bulk_cmd(text.rstrip(b'\0').decode())
            return len(text)
        self.thing.forbidden.append(f'USB request {hex(bmRequestType)}/{hex(bRequest)}')
        if pair == (0x40, 0x01):
            offset = (wValue << 16) + wIndex - RAM_BASE
            self.thing.ram[offset:offset + len(data_or_wLength)] = bytes(data_or_wLength)
        return 0

    def read(self, endpoint, size_or_buffer, timeout=None):
        self.reads.append((endpoint, size_or_buffer, timeout))
        assert endpoint == BULK_IN, 'a read from another endpoint'
        self._dead_or_due('read', len(self.reads))
        if not self.waiting and not self.uploading:     # nothing to send: the device NAKs until the PC gives up
            self.thing.dead = True
            raise OSError('timeout')
        size = size_or_buffer - 1 if self.short_at == len(self.reads) else size_or_buffer
        if self.uploading:
            data = self.thing.upload_take(size)
            self.waiting = self.thing.bulk_in or b''
            self.uploading = self.thing.bulk_in is not None
            return array.array('B', data)
        data, self.waiting = self.waiting[:size], self.waiting[size:]
        return array.array('B', data)

    def write(self, endpoint, data, timeout=None):
        self.thing.forbidden.append(f'bulk write to endpoint {hex(endpoint)}')
        if self.write_to is not None:
            self.thing.ram[self.write_to:self.write_to + len(data)] = bytes(data)
        return len(data)


class FakeSoc:
    """pyamlboot's AmlogicSoC as far as raw_capture uses it: `dev`, and bulkCmd as pyamlboot sends it
    (pyamlboot.py at d2857f43: request 0x34 with the text and a NUL, then 512 bytes from 0x81)."""

    def __init__(self, thing):
        self.dev = FakeUsbDev(thing)

    def bulkCmd(self, command, read_status=True, timeout=None):
        self.dev.ctrl_transfer(bmRequestType=0x40, bRequest=0x34, wValue=0, wIndex=2, data_or_wLength=command + '\0')
        return self.dev.read(BULK_IN, 512, timeout=timeout)

    def __getattr__(self, name):
        raise AssertionError(f'raw_capture used AmlogicSoC.{name}')


# --- USB Mode: the handshake that loads a first stage and the vendor program ---------------------

ADDR_BL2 = 0xfffa0000
PROGRAM_PIECES = ((16384, 65536), (49152, 81920), (16384, 393216), (49152, 229376), (16384, 409600), (65536, 524288))


class FakeUsbModeCarThing:
    """A Car Thing in USB Mode, as superbird-tool's bl2_boot and enter_burn_mode treat it (guess).

    It has the four pyamlboot methods the handshake uses: writeLargeMemory and run (the ROM),
    getBootAMLC and writeAMLCData (the first stage, once it runs). A first stage runs only if its
    SHA-256 is in `starts`. It then asks for PROGRAM_PIECES of the vendor program in turn and repeats
    the last request when it has them all; the device shows up in burn mode only if every piece
    it got was the right bytes and the SHA-256 of the first stage is also in `boots_program`.
    Whether a real ROM and first stage behave like this is not known (guess).

    Every call is kept in `log`. Any other method called on it, a bulk command above all, is kept
    in `forbidden` and answered with success, so a test can prove that none arrived.
    """

    def __init__(self, program, starts=(), boots_program=None, mode='usb', pieces=PROGRAM_PIECES,
                 burn_after_polls=3, fail_at=None, endless=False, products=None):
        self.program = program
        self.starts = set(starts)
        self.boots_program = set(starts if boots_program is None else boots_program)
        self.mode = mode                 # what --find_device would report
        self.products = {'usb': 'GX-CHIP', 'usb-burn': 'M8-CHIP'}     # the USB product string in each mode
        self.products.update(products or {})
        self.pieces = list(pieces)
        self.burn_after_polls = burn_after_polls
        self.fail_at = fail_at           # name of the call that raises a USB error
        self.endless = endless           # the first stage never stops asking
        self.ram = None
        self.running = None              # SHA-256 of the first stage that runs
        self.asked = 0
        self.got = []
        self.burn_pending = None
        self.log = []
        self.forbidden = []
        self.opened = 0

    # what first_stage_proof.CarThing needs
    def find_mode(self):
        self.log.append(('find',))
        if self.burn_pending is not None:
            self.burn_pending -= 1
            if self.burn_pending <= 0:
                self.mode, self.burn_pending = 'usb-burn', None
        return self.mode

    def product(self):
        self.log.append(('product',))
        answer = self.products.get(self.mode)
        if isinstance(answer, list):         # one answer per read; the last one stays
            return answer.pop(0) if len(answer) > 1 else answer[0]
        return answer

    def open_soc(self):
        self.opened += 1
        return self

    def _call(self, name, *shown):
        self.log.append((name,) + shown)
        if self.fail_at == name:
            raise OSError('timeout')

    # the ROM
    def writeLargeMemory(self, address, data, blockLength=64, appendZeros=False):
        self._call('writeLargeMemory', address, hashlib.sha256(bytes(data)).hexdigest(), len(data), blockLength, appendZeros)
        self.ram = (address, bytes(data))

    def run(self, address, keep_power=True):
        self._call('run', address, keep_power)
        if self.ram and self.ram[0] == address == ADDR_BL2 and hashlib.sha256(self.ram[1]).hexdigest() in self.starts:
            self.running = hashlib.sha256(self.ram[1]).hexdigest()

    # the first stage
    def getBootAMLC(self):
        self._call('getBootAMLC')
        if self.running is None:
            raise OSError('timeout')         # nothing answers: the ROM does not speak this request
        if self.endless:
            self.asked += 1
            return (512, 512 * self.asked)
        index = min(self.asked, len(self.pieces) - 1)
        if self.asked >= len(self.pieces) and self.got == [self.program[o:o + n] for n, o in self.pieces] \
                and self.running in self.boots_program:
            self.burn_pending = self.burn_after_polls
        self.asked += 1
        return self.pieces[index]

    def writeAMLCData(self, seq, amlcOffset, data):
        self._call('writeAMLCData', seq, amlcOffset, len(data), hashlib.sha256(bytes(data)).hexdigest())
        self.got.append(bytes(data))

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)

        def other(*args, **kwargs):
            self.forbidden.append((name, args, kwargs))
            return b'success' + bytes(505)
        return other

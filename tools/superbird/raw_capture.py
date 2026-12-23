"""Copy the raw eMMC areas that superbird-tool's backup skips, without sending a write command.

In USB burn mode the vendor program can read sectors into the Car Thing's RAM (`mmc read`), and
RAM can be read back over USB. This script does that for the start of the user area, `reserved`,
the gaps between the stock partitions, and both boot partitions, and saves each as a file in a
NEW folder. It is "method A" of docs/research/yocto-way-back.md, the cross-check for the copies
taken from the running system ("method B"); both produce the same file names and sizes.

READ-ONLY BY CONSTRUCTION: every device command goes through ReadOnlyLink.check(), which lets
through exactly four forms and refuses anything else:

    mmc dev 1 <0|1|2>                 select the user area, boot0 or boot1
    amlmmc key                        RAM flag that lets `mmc read` cross the key area
    mmc read <address> <lba> <count>  sectors into the RAM buffer, every number range-checked
                                      (and the one sector just past a boot partition's stated end,
                                      sent only to see the device refuse it)
    upload mem <address> normal <bytes>
                                      only with --ram-read upload: makes the vendor program ready to
                                      send that part of the RAM buffer; whole sectors, range-checked

and three USB requests that read RAM, all limited to that RAM buffer (UsbTransport._control()):

    0x33 "upload"             the default (--ram-read upload): after `upload mem`, each request
                              answers with a 16-byte header that announces up to 64 KiB, and those
                              bytes then come from the bulk endpoint. The requests and the timeouts
                              are the ones of superbird-tool's partition dump, which moved gigabytes
                              on the owner's PC; reading RAM this way was never run on a device (guess)
    0x02 "read memory"        with --ram-read control: 64 bytes a request (pyamlboot's
                              readSimpleMemory). Both real runs read this way and both lost the
                              device after about 20 seconds of it (README)
    0x12 "read large memory"  with --ram-read bulk: the address and length go out on the control
                              endpoint and the bytes come back on the bulk endpoint, 64 KiB a request.
                              Never seen working on a device, and a reading of the vendor source says
                              it stalls after the first 512 bytes (README)

None of them changes the eMMC, or any RAM but the vendor program's own book-keeping. Request 0x11
is the vendor program's "write large memory", 0x32 its "download", and `download mem` the command
that turns `upload mem` round: this script has no code that sends any of them, _control() refuses
every request that is not one of the three above, and nothing is ever written to an endpoint (the
vendor program wants no acknowledgement for an upload).

NO RETRIES: in the vendor source a transfer the PC gives up on leaves the vendor program refusing
every later read until the device loses power (README, "What a timeout does"). So a USB error ends
the session. The files that were finished stay, each recorded with its hash in the ledger next to
the folder, and `--resume` reads only the missing ones in a new session.

NOT STRICTLY READ-ONLY ALL THE SAME: none of these is a write command, but every `mmc dev` makes
the vendor program run its eMMC start-up code again. That sets the eMMC's volatile timing,
bus-width and partition-access registers, and, if its partition check did not pass when it
started, it can repeat its own repair of the partition table and test patterns in `reserved`.
That, the handshake that loads the vendor program, and what else this script cannot guarantee are
in tools/superbird/README.md. Read it before running this, and take method B first.

ONLY ON THE STOCK LAYOUT: once our own image is flashed, burn mode itself may write a partition
table or test pattern into that install. Run this before flashing, or after the restore folder
was written back, never in between.

RUN TWICE ON A DEVICE (2026-12-22 and 2026-12-23 UTC, Windows 11): the handshake, `mmc read` and
the 64-byte RAM reads worked and the bytes saved were correct; both times a RAM read timed out
after 8 to 10 MiB. The upload RAM read, the bulk RAM read and `--resume` were tested against a fake
device only (guess).

Copy this file and windows_fix.py into the superbird-tool folder and run it from there:

    python raw_capture.py --boot <4096|8192> --end <end> --size <size> <new folder>
    python raw_capture.py --boot ... --end ... --size ... --dry-run <new folder>
    python raw_capture.py --boot ... --end ... --size ... --only reserved.raw,env.raw <new folder>
    python raw_capture.py --boot ... --end ... --size ... --resume <the folder of a stopped run>

`--boot`, `--end` and `--size` are the three numbers recorded for method B: the boot partition
size in sectors, the sector where stock `data` ends, and the user-area size in sectors. They are
never guessed. Tested with Python 3.11; needs superbird-tool at da05fb49 and pyamlboot at d2857f43.

The partition table below is the one in flashthing's lib/src/partitions.rs
(https://github.com/JoeyEamigh/flashthing, commit 80146130); the numbers are facts about the stock
layout and no code was copied. Reading eMMC into RAM and then RAM over USB in 64-byte pieces
follows superbird-tool's legacy dump path (https://github.com/ThingLabsOSS/superbird-tool, whose
authors release it with no restrictions); no code was copied from it either. The "read large
memory" request is written from the vendor U-Boot source (spsgsb/uboot at fd61b370,
drivers/usb/gadget/v2_burning/v2_usb_tool/usb_pcd.c) and pyamlboot's _readLargeMemory. The upload
read is written from the same source (usb_pcd.c, v2_common/optimus_download.c and
optimus_buffer_manager.c); the request values and timeouts are the ones superbird-tool's
_fast_read_to_file sends, and no code was copied.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import struct
import sys
import time
from collections import namedtuple

SECTOR = 512
RAM_BUFFER = 0x13000000          # staging RAM, the address superbird-tool and fip-tools use
CHUNK_SECTORS = 0x1000           # at most 2 MiB per `mmc read`
CHUNK_BYTES = CHUNK_SECTORS * SECTOR
MEM_BLOCK = 64                   # pyamlboot's readSimpleMemory limit
EMMC_DEVICE = 1                  # `mmc dev 1 ...`: the eMMC
USER, BOOT0, BOOT1 = 0, 1, 2     # hardware partitions
BOOT_SIZES = (4096, 8192)        # sectors: 2 MiB (Kioxia) or 4 MiB (Samsung)
MAX_TAIL_SECTORS = 0x200000      # 1 GiB: a larger tail is taken as a typing mistake

# The stock partition table: name, first sector, sectors, alternative size.
# From flashthing lib/src/partitions.rs at 80146130. Every range below is derived from it.
STOCK_PARTITIONS = (
    ('bootloader', 0, 4096, None),
    ('reserved', 73728, 131072, None),
    ('cache', 221184, 0, None),
    ('env', 237568, 16384, None),
    ('fip_a', 270336, 8192, None),
    ('fip_b', 294912, 8192, None),
    ('logo', 319488, 16384, None),
    ('dtbo_a', 352256, 8192, None),
    ('dtbo_b', 376832, 8192, None),
    ('vbmeta_a', 401408, 2048, None),
    ('vbmeta_b', 419840, 2048, None),
    ('boot_a', 438272, 32768, None),
    ('boot_b', 487424, 32768, None),
    ('system_a', 536576, 1056856, None),
    ('system_b', 1609816, 1056856, None),
    ('misc', 2683056, 16384, None),
    ('settings', 2715824, 524288, None),
    ('data', 3256496, 4476752, 4378448),   # some devices have the smaller data partition
)
_PART = {name: (first, sectors, alt) for name, first, sectors, alt in STOCK_PARTITIONS}
RESERVED_FIRST, RESERVED_SECTORS, _ = _PART['reserved']
# The key area: 256 KiB, 16 KiB into `reserved`. The vendor program refuses a read that touches it
# until `amlmmc key` has been sent, and every `mmc dev` switches that refusal back on.
KEY_FIRST = RESERVED_FIRST + 16 * 1024 // SECTOR
KEY_LAST = KEY_FIRST + 256 * 1024 // SECTOR - 1
DATA_ENDS = tuple(_PART['data'][0] + n for n in _PART['data'][1:])

# Sectors tried, in this order, when a read has to be proven (see Capture._prove).
PROOF_SECTORS = {USER: (1, 0, RESERVED_FIRST, RESERVED_FIRST + 1), BOOT0: (1, 0, 129, 2), BOOT1: (1, 0, 129, 2)}

# `env` is not part of a full capture: method B does not take it (the backup has env.dump). It can
# be asked for with --only, for the read-back after a restore. It is called env.raw there, the name
# compare_captures.py --readback looks for; env.dump stays the name of the backup's own copy.
ONLY_ON_REQUEST = ('env.raw',)

BULK_REPLY_TIMEOUT_MS = 5000     # (guess) `mmc dev` restarts the eMMC before it answers
BULK_PAUSE_S = 0.2               # superbird-tool pauses this long after every command

# The three USB requests that read RAM. Numbers and directions from the vendor source (usb_pcd.c,
# do_vendor_request): AM_REQ_READ_MEM answers on the control endpoint, AM_REQ_RD_LARGE_MEM takes
# 16 bytes (address, length) and then sends `length` bytes on the bulk IN endpoint, AM_REQ_UPLOAD
# answers with 16 bytes (0xefe8, the length of the next piece, 8 bytes that mean nothing) and then
# sends that piece on the bulk IN endpoint.
VENDOR_IN, VENDOR_OUT = 0xc0, 0x40
REQ_READ_MEM = 0x02
REQ_RD_LARGE_MEM = 0x12
REQ_UPLOAD = 0x33
READ_REQUESTS = ((VENDOR_IN, REQ_READ_MEM), (VENDOR_OUT, REQ_RD_LARGE_MEM), (VENDOR_IN, REQ_UPLOAD))
BULK_IN_ENDPOINT = 0x81          # where bulk-command replies come from too (pyamlboot's bulkCmdStat)
LARGE_REQUEST_BYTES = 0x10000    # (guess) 64 KiB a request, the most the vendor's own tools move at once
LARGE_PIECE_BYTES = 0x4000       # each read from the bulk endpoint, as superbird-tool's fast dump does
# Without a timeout pyusb waits 1000 ms, which is what the first real run had for its RAM reads.
CONTROL_TIMEOUT_MS = 5000        # (guess) flashthing waits 2 s on Windows; this is not known to be enough
BULK_READ_TIMEOUT_MS = 10000     # superbird-tool's fast dump, which completed on the owner's PC, waits this long
# The upload read. The vendor program cuts an upload into pieces of 64 KiB (OPTIMUS_DOWNLOAD_SLOT_SZ)
# and ignores wValue and wIndex of the request; they, the header length and the timeout are the ones
# superbird-tool's fast dump sends.
UPLOAD_MAGIC = 0xefe8
UPLOAD_HEADER_BYTES = 16
UPLOAD_PIECE_BYTES = 0x10000
UPLOAD_VALUE, UPLOAD_INDEX = 0x1000, 16
UPLOAD_TIMEOUT_MS = 10000
RAM_READS = ('upload', 'control', 'bulk')    # --ram-read; the first is the default

LEDGER_SUFFIX = '.ledger.jsonl'  # next to the folder, not in it: the PC tools accept no extra file in a capture
LEDGER_VERSION = 1
SUMS_NAME = 'SHA256SUMS'
# How a session can end. All but the last leave a folder that --resume accepts.
READ_ALL, USB_LOST, INTERRUPTED, PC_ERROR, STOPPED = 'read-all', 'usb-lost', 'interrupted', 'pc-error', 'stopped'

Area = namedtuple('Area', 'name hwpart first sectors')


class UsageError(Exception):
    """The person's numbers, names or folder are not acceptable. Nothing was sent."""


class Refused(Exception):
    """This script was about to send something outside its allow-list. Nothing was sent."""


class DeviceError(Exception):
    """The device failed, answered something unexpected, or sent less than asked."""


class UsbFailure(DeviceError):
    """A USB transfer failed or timed out. The device answers nothing more until it loses power."""


class WrongPartition(DeviceError):
    """The selected hardware partition is not the size the person stated."""


class StaleRead(DeviceError):
    """A read could not be shown to have changed the RAM buffer."""


def check_numbers(boot, end, size):
    """Validate the three numbers the person recorded from Linux."""
    if boot not in BOOT_SIZES:
        raise UsageError(f'--boot must be one of {BOOT_SIZES} (sectors), not {boot}')
    if end not in DATA_ENDS:
        raise UsageError(f'--end must be one of {DATA_ENDS} (where stock data ends), not {end}')
    if size < end:
        raise UsageError(f'--size {size} is smaller than --end {end}: something is wrong, stop')
    if size - end > MAX_TAIL_SECTORS:
        raise UsageError(f'--size {size} leaves a tail of more than {MAX_TAIL_SECTORS} sectors: check the number')


def all_areas(boot, end, size):
    """Every area this script can copy, in the order it copies them."""
    check_numbers(boot, end, size)
    areas = [Area('user-start.raw', USER, 0, RESERVED_FIRST),
             Area('reserved.raw', USER, RESERVED_FIRST, RESERVED_SECTORS)]
    last_end = RESERVED_FIRST + RESERVED_SECTORS
    for name, first, sectors, _alt in STOCK_PARTITIONS:
        if first < last_end or sectors == 0:      # bootloader, reserved, and the empty `cache`
            continue
        if first > last_end:
            areas.append(Area(f'gap-before-{name}.raw', USER, last_end, first - last_end))
        if name == 'env':
            areas.append(Area('env.raw', USER, first, sectors))
        last_end = first + sectors
    if size > end:
        areas.append(Area('gap-tail.raw', USER, end, size - end))
    areas.append(Area('boot0.raw', BOOT0, 0, boot))
    areas.append(Area('boot1.raw', BOOT1, 0, boot))
    return areas


def choose_areas(boot, end, size, only=None):
    """The areas of a full capture, or only the named ones (kept in the usual order)."""
    areas = all_areas(boot, end, size)
    if only is None:
        return [a for a in areas if a.name not in ONLY_ON_REQUEST]
    known = [a.name for a in areas]
    wanted = [n for n in only if n]
    unknown = [n for n in wanted if n not in known]
    if unknown or not wanted:
        raise UsageError(f'--only takes names from this list: {", ".join(known)}. Not known: {unknown}')
    if len(set(wanted)) != len(wanted):
        raise UsageError('--only names a file twice')
    return [a for a in areas if a.name in wanted]


def touches_key_area(first, sectors):
    return first <= KEY_LAST and first + sectors - 1 >= KEY_FIRST


def cmd_select(hwpart):
    return f'mmc dev {EMMC_DEVICE} {hwpart}'


def cmd_key():
    return 'amlmmc key'


def cmd_read(address, lba, count):
    return f'mmc read {hex(address)} {hex(lba)} {hex(count)}'


def cmd_upload(address, length):
    return f'upload mem {hex(address)} normal {hex(length)}'


def plan(areas):
    """The steps of a capture: ('select', hwpart), ('key',), ('read', area, lba, count), and around
    every boot partition ('inside', sectors) and ('end', sectors).

    Both of those ask for the same single sector, the one just past the stated end of a boot
    partition. With the user area selected ('inside') the device must read it; after the select of
    the boot partition ('end') it must refuse it. So each boot partition is entered from the user
    area, and a select that answers success without switching, or a --boot that is too small, stops
    the run instead of saving the wrong bytes. The refusal comes from the size the vendor program
    believes the selected partition has, so a card that reports a switch it did not make is not
    caught here; only the comparison with method B settles that.
    """
    steps = []
    selected = None
    for area in areas:
        if area.hwpart != selected:
            if area.hwpart != USER:
                if selected != USER:
                    steps.append(('select', USER))
                steps.append(('inside', area.sectors))
            steps.append(('select', area.hwpart))
            selected = area.hwpart
            if selected == USER and any(a.hwpart == USER and touches_key_area(a.first, a.sectors) for a in areas):
                steps.append(('key',))
            if selected != USER:
                steps.append(('end', area.sectors))
        done = 0
        while done < area.sectors:
            count = min(CHUNK_SECTORS, area.sectors - done)
            steps.append(('read', area, area.first + done, count))
            done += count
    steps.append(('select', USER))        # always end on the user area
    return steps


def step_command(step):
    if step[0] == 'select':
        return cmd_select(step[1])
    if step[0] == 'key':
        return cmd_key()
    if step[0] in ('inside', 'end'):
        return cmd_read(RAM_BUFFER, step[1], 1)
    return cmd_read(RAM_BUFFER, step[2], step[3])


_SELECT = re.compile(r'mmc dev 1 ([012])')
_KEY = re.compile(r'amlmmc key')
_READ = re.compile(r'mmc read (0x[0-9a-f]{1,8}) (0x[0-9a-f]{1,8}) (0x[0-9a-f]{1,8})')
_UPLOAD = re.compile(r'upload mem (0x[0-9a-f]{1,8}) normal (0x[0-9a-f]{1,8})')


class ReadOnlyLink:
    """The only code that talks to the device. THE ALLOW-LIST IS check() AND read_ram(), nowhere else.

    `transport` needs bulk_cmd(text) -> the raw reply bytes, and for the way RAM is read:
    'upload':  upload_header() -> the 16 bytes that announce the next piece, and
               upload_data(length) -> that piece
    'bulk':    read_large(address, length) -> bytes, and large_block, the most it returns per call
    'control': read_mem(address, length) -> bytes, and mem_block, the most it returns per call

    Any exception from the transport is a UsbFailure. Nothing is ever sent a second time.
    """

    def __init__(self, transport, boot, size, ram_read=RAM_READS[0]):
        if boot not in BOOT_SIZES:
            raise UsageError(f'boot partition size {boot} is not one of {BOOT_SIZES}')
        if ram_read not in RAM_READS:
            raise UsageError(f'RAM is read with one of {RAM_READS}, not {ram_read!r}')
        self._transport = transport
        self.ram_read = ram_read
        self._limit = {USER: size, BOOT0: boot, BOOT1: boot}
        self.selected = None      # hardware partition, once the device confirmed a select
        self.key_sent = False     # `amlmmc key` confirmed since the last select

    def check(self, text):
        """Return what `text` is, or raise Refused. Everything not matched here is never sent."""
        if not isinstance(text, str):
            raise Refused(f'not a command string: {text!r}')
        match = _SELECT.fullmatch(text)
        if match:
            return ('select', int(match.group(1)))
        if _KEY.fullmatch(text):
            if self.selected != USER:
                raise Refused('`amlmmc key` is only sent with the user area selected')
            return ('key',)
        match = _READ.fullmatch(text)
        if match:
            address, lba, count = (int(g, 16) for g in match.groups())
            if self.selected is None:
                raise Refused(f'no hardware partition is selected yet: {text!r}')
            if not 1 <= count <= CHUNK_SECTORS:
                raise Refused(f'sector count out of range: {text!r}')
            if lba + count > self._limit[self.selected]:
                if self.selected != USER and (address, lba, count) == (RAM_BUFFER, self._limit[self.selected], 1):
                    return ('end', address, lba, count)    # only expect_refusal() sends this one
                raise Refused(f'read past the end of hardware partition {self.selected}: {text!r}')
            if address % SECTOR or address < RAM_BUFFER or address + count * SECTOR > RAM_BUFFER + CHUNK_BYTES:
                raise Refused(f'RAM address outside the buffer: {text!r}')
            if self.selected == USER and touches_key_area(lba, count) and not self.key_sent:
                raise Refused(f'this read crosses the key area and `amlmmc key` was not sent: {text!r}')
            return ('read', address, lba, count)
        match = _UPLOAD.fullmatch(text)
        if match:
            address, length = (int(g, 16) for g in match.groups())
            if self.ram_read != 'upload':
                raise Refused(f'`upload mem` is only sent with --ram-read upload: {text!r}')
            if text != cmd_upload(address, length):
                raise Refused(f'not written the way this script writes it: {text!r}')
            if address % SECTOR or length % SECTOR or length < SECTOR:
                raise Refused(f'an upload of RAM is whole sectors only: {text!r}')
            if address < RAM_BUFFER or address + length > RAM_BUFFER + CHUNK_BYTES:
                raise Refused(f'upload of RAM outside the buffer: {text!r}')
            return ('upload', address, length)    # only read_ram() sends this one
        raise Refused(f'not on the allow-list: {text!r}')

    def pretend(self, text):
        """Check a command and track it as if the device had accepted it. Sends nothing."""
        self._track(self.check(text))

    def send(self, text):
        """Send one allowed command. Anything but a clean `success` raises DeviceError."""
        parsed = self.check(text)
        if parsed[0] == 'end':
            raise Refused(f'a read past the end is only sent to see it refused: {text!r}')
        if parsed[0] == 'upload':
            raise Refused(f'`upload mem` is only sent by read_ram(), which reads what it announces: {text!r}')
        if parsed[0] == 'select':
            self.selected = None          # unknown until the device confirms
            self.key_sent = False
        shown = self._exchange(text)
        if not shown.startswith(b'success') or b'fail' in shown.lower():
            raise DeviceError(f'`{text}` was not answered with success but with {shown[:60]!r}')
        self._track(parsed)

    def expect_refusal(self, text):
        """Ask for the one sector just past the end of the selected boot partition. It must be refused.

        In the vendor source that read is turned down before anything is sent to the eMMC
        (mmc_bread, "block number exceeds max"), so it has no effect. `success` means the selected
        partition is larger than stated: the wrong --boot, or a select that did not switch.
        """
        if self.check(text)[0] != 'end':
            raise Refused(f'not the read just past the end of a boot partition: {text!r}')
        shown = self._exchange(text)
        if shown.startswith(b'success'):
            raise WrongPartition(f'`{text}` should have been refused, and was answered with success. Hardware '
                                 f'partition {self.selected} is larger than {self._limit[self.selected]} sectors: '
                                 f'--boot is wrong, or the device did not switch to the boot partition')
        if not shown.startswith(b'failed'):
            raise DeviceError(f'`{text}` was answered with neither failed nor success but with {shown[:60]!r}')

    def _exchange(self, text):
        try:
            reply = bytes(self._transport.bulk_cmd(text))
        except Exception as ex:
            raise UsbFailure(f'`{text}` failed on USB: {ex.__class__.__name__}: {ex}') from ex
        return reply.rstrip(b'\0')

    def _track(self, parsed):
        if parsed[0] == 'select':
            self.selected = parsed[1]
            self.key_sent = False
        elif parsed[0] == 'key':
            self.key_sent = True

    def read_ram(self, address, length):
        """Read `length` bytes of the RAM buffer. A short read raises DeviceError, a failed one UsbFailure.

        With 'upload' and 'bulk' only whole sectors are read: that is all a capture needs, and the
        vendor program then never has to end a transfer on a short packet.
        """
        if length < 1 or address < RAM_BUFFER or address + length > RAM_BUFFER + CHUNK_BYTES:
            raise Refused(f'RAM read outside the buffer: {hex(address)} + {length}')
        if self.ram_read == 'upload':
            return self._upload(address, length)
        if self.ram_read == 'bulk':
            if address % SECTOR or length % SECTOR:
                raise Refused(f'a bulk RAM read is whole sectors only: {hex(address)} + {length}')
            block = min(int(self._transport.large_block), LARGE_REQUEST_BYTES)
            if block < SECTOR or block % SECTOR:
                raise Refused('the transport reads no whole sectors of memory')
            read = self._transport.read_large
        else:
            block = min(int(self._transport.mem_block), CHUNK_BYTES)
            if block < 1:
                raise Refused('the transport reads no memory')
            read = self._transport.read_mem
        pieces = []
        done = 0
        while done < length:
            want = min(block, length - done)
            try:
                piece = bytes(read(address + done, want))
            except Exception as ex:
                raise UsbFailure(f'reading RAM at {hex(address + done)} failed on USB: '
                                 f'{ex.__class__.__name__}: {ex}') from ex
            if len(piece) != want:
                raise DeviceError(f'short read of RAM at {hex(address + done)}: {len(piece)} bytes, not {want}')
            pieces.append(piece)
            done += want
        return b''.join(pieces)


    def _upload(self, address, length):
        """One `upload mem`, then for every 64 KiB of it one header and the bytes it announces.

        In the vendor source (optimus_download.c, optimus_buffer_manager.c at fd61b370) `upload mem
        <address> normal <bytes>` only notes the address and the length: with `mem` nothing is read
        from the eMMC and nothing is copied. Each 0x33 request then answers 0xefe8 and the length
        of the next piece, at most 64 KiB, and puts that piece of RAM on the bulk IN endpoint. The
        device wants no acknowledgement. A header that does not announce exactly the piece that is
        due means the device is not where this script thinks it is, and ends the session.
        """
        text = cmd_upload(address, length)
        if self.check(text) != ('upload', address, length):
            raise Refused(f'not an upload of the RAM asked for: {text!r}')
        shown = self._exchange(text)
        if not shown.startswith(b'success') or b'fail' in shown.lower():
            raise DeviceError(f'`{text}` was not answered with success but with {shown[:60]!r}')
        pieces = []
        done = 0
        while done < length:
            want = min(UPLOAD_PIECE_BYTES, length - done)
            try:
                header = bytes(self._transport.upload_header())
            except Exception as ex:
                raise UsbFailure(f'asking for the RAM at {hex(address + done)} failed on USB: '
                                 f'{ex.__class__.__name__}: {ex}') from ex
            if len(header) != UPLOAD_HEADER_BYTES or struct.unpack('<II', header[:8]) != (UPLOAD_MAGIC, want):
                raise DeviceError(f'the device did not announce the {want} bytes of RAM at {hex(address + done)} '
                                  f'but answered {header[:16].hex()}')
            try:
                piece = bytes(self._transport.upload_data(want))
            except Exception as ex:
                raise UsbFailure(f'reading RAM at {hex(address + done)} failed on USB: '
                                 f'{ex.__class__.__name__}: {ex}') from ex
            if len(piece) != want:
                raise DeviceError(f'short read of RAM at {hex(address + done)}: {len(piece)} bytes, not {want}')
            pieces.append(piece)
            done += want
        return b''.join(pieces)


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as handle:
        for block in iter(lambda: handle.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def ledger_path(folder):
    return os.path.normpath(folder) + LEDGER_SUFFIX


class Ledger:
    """What a capture is, which session read which file, and how each session ended.

    One JSON object a line, only ever appended to and flushed to disk after every line. It is the
    only thing that makes a file "finished": a file with its final name and no line here is not.
    """

    def __init__(self, path, records):
        self.path = path
        self.records = records

    @classmethod
    def create(cls, path, boot, end, size, areas):
        ledger = cls(path, [])
        ledger.append({'record': 'capture', 'version': LEDGER_VERSION, 'boot': boot, 'end': end, 'size': size,
                       'files': [list(area) for area in areas]}, mode='x')
        return ledger

    @classmethod
    def load(cls, path):
        try:
            with open(path, encoding='utf-8', newline='') as handle:
                text = handle.read()
            if not text.endswith('\n'):
                raise ValueError('its last line is cut off')
            records = [json.loads(line) for line in text.split('\n')[:-1]]
            if not records or any(not isinstance(r, dict) or not isinstance(r.get('record'), str) for r in records):
                raise ValueError('a line is not a record')
        except (OSError, ValueError) as ex:
            raise UsageError(f'the ledger {path} cannot be read ({ex}). Without it nothing in the folder counts as '
                             f'finished: use a new folder.') from ex
        return cls(path, records)

    def append(self, record, mode='a'):
        with open(self.path, mode, encoding='utf-8', newline='') as handle:
            handle.write(json.dumps(record, sort_keys=True) + '\n')
            handle.flush()
            os.fsync(handle.fileno())
        self.records.append(record)

    def of(self, kind):
        return [r for r in self.records if r['record'] == kind]

    def start_session(self, ram_read):
        number = len(self.of('session')) + 1
        started = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        self.append({'record': 'session', 'session': number, 'started': started, 'ram_read': ram_read})
        return number

    def end_session(self, number, outcome, reason=''):
        self.append({'record': 'session-end', 'session': number, 'outcome': outcome, 'reason': reason})


def check_resume(folder, ledger, boot, end, size, areas):
    """Decide whether `folder` can be gone on with. Returns ({finished file: sha256}, [leftovers to delete]).

    Raises UsageError unless the ledger describes exactly this capture, no session stopped on
    anything but a lost USB link, Ctrl+C or a PC error, the folder holds nothing the ledger does not
    explain, and every finished file is still on disk with the size and hash the ledger has.
    """
    new_folder = 'Use a new folder.'
    try:
        head = ledger.records[0]
        if head['record'] != 'capture' or head['version'] != LEDGER_VERSION:
            raise ValueError('it does not start with a capture record of this version')
        if (head['boot'], head['end'], head['size']) != (boot, end, size):
            raise UsageError(f'this capture was started with --boot {head["boot"]} --end {head["end"]} --size '
                             f'{head["size"]}. It is only gone on with under the same three numbers.')
        if head['files'] != [list(area) for area in areas]:
            raise UsageError(f'this capture was started for another list of files ({len(head["files"])} of them): '
                             f'give the same --only, or none, as the first time.')
        by_name = {area.name: area for area in areas}
        done, sessions, open_session = {}, 0, None
        for record in ledger.records[1:]:
            kind = record['record']
            if kind == 'session' and record['session'] == sessions + 1 and record['ram_read'] in RAM_READS:
                # A session with no end line before this one was cut off (a crash, a power cut). Its
                # finished files were each checked before they were recorded, so they count.
                sessions = open_session = record['session']
            elif kind == 'session-end' and record['session'] == sessions and open_session is not None:
                open_session = None
                if record['outcome'] == STOPPED:
                    raise UsageError(f'session {sessions} of this capture stopped on something that was not a lost '
                                     f'USB link: {record["reason"]} What it read is not trusted. {new_folder}')
                if record['outcome'] not in (READ_ALL, USB_LOST, INTERRUPTED, PC_ERROR):
                    raise ValueError(f'session {sessions} ended in an unknown way')
            elif kind == 'file' and record['session'] == open_session:
                area = by_name.get(record['name'])
                if area is None or record['name'] in done:
                    raise ValueError(f'it lists {record["name"]!r}, which is not expected or is there twice')
                if [record['hwpart'], record['first'], record['sectors'], record['bytes']] != \
                        [area.hwpart, area.first, area.sectors, area.sectors * SECTOR]:
                    raise ValueError(f'its sector range for {area.name} is not the one this capture reads')
                if not re.fullmatch('[0-9a-f]{64}', record['sha256']):
                    raise ValueError(f'its hash for {area.name} is not a SHA-256')
                done[area.name] = record['sha256']
            elif kind == 'complete':
                raise UsageError(f'the ledger says this capture is complete. There is nothing to go on with.')
            else:
                raise ValueError(f'a {kind!r} record is out of place')
    except (KeyError, TypeError, ValueError, IndexError) as ex:
        raise UsageError(f'the ledger {ledger.path} is not what this script wrote ({ex.__class__.__name__}: {ex}). '
                         f'{new_folder}') from ex
    if os.path.lexists(os.path.join(folder, SUMS_NAME)):
        raise UsageError(f'{folder} has a {SUMS_NAME}: it is a complete capture. There is nothing to go on with.')
    leftovers = []
    for entry in sorted(os.listdir(folder)):
        base = entry[:-len('.partial')] if entry.endswith('.partial') else None
        if entry in done:
            continue
        if base is not None and base not in done and (base in by_name or base == SUMS_NAME) \
                and os.path.isfile(os.path.join(folder, entry)) and not os.path.islink(os.path.join(folder, entry)):
            leftovers.append(os.path.join(folder, entry))
            continue
        raise UsageError(f'{folder} holds {entry}, which the ledger does not explain. {new_folder}')
    for name, sha in done.items():
        path = os.path.join(folder, name)
        if not os.path.isfile(path) or os.path.islink(path):
            raise UsageError(f'the ledger has {name} as finished and it is not a plain file in {folder}. {new_folder}')
        if os.path.getsize(path) != by_name[name].sectors * SECTOR:
            raise UsageError(f'{name} is {os.path.getsize(path)} bytes, not the {by_name[name].sectors * SECTOR} '
                             f'the ledger has. {new_folder}')
        if sha256_file(path) != sha:
            raise UsageError(f'{name} no longer has the hash the ledger has for it. {new_folder}')
    return done, leftovers


def check_on_disk(folder, areas, hashes):
    """Every file of the capture, read from disk once more: there, the right size, the recorded hash."""
    for area in areas:
        path = os.path.join(folder, area.name)
        if not os.path.isfile(path) or os.path.getsize(path) != area.sectors * SECTOR:
            raise DeviceError(f'{area.name} is missing or has the wrong size on disk')
        if sha256_file(path) != hashes[area.name]:
            raise DeviceError(f'{area.name} reads back from disk with a different hash')


def seal(folder, hashes, ledger, session):
    """Write SHA256SUMS, last of all, and mark the ledger complete. check_on_disk() comes first."""
    sums = os.path.join(folder, SUMS_NAME)
    with open(sums + '.partial', 'x', newline='\n') as handle:
        for name in sorted(hashes):           # the format `sha256sum *.raw` writes
            handle.write(f'{hashes[name]}  {name}\n')
    os.rename(sums + '.partial', sums)
    ledger.append({'record': 'complete', 'session': session})


class Capture:
    """Runs a plan against a ReadOnlyLink and writes the files, each one whole and in this session."""

    def __init__(self, link, folder, ledger, session, say=print, tick=None):
        self.link = link
        self.folder = folder
        self.ledger = ledger
        self.session = session
        self.say = say
        self.tick = tick or (lambda: None)       # called once per 2 MiB read, to show progress
        self._shadow = bytearray(CHUNK_BYTES)        # what this script last saw in the RAM buffer
        self._known = bytearray(CHUNK_SECTORS)       # 1 where the shadow is known
        self.proofs = 0

    def run(self, areas):
        """Copy every area. Returns {name: sha256 hex}.

        A file is `<name>.partial` while it is read. When its last sector is in, it is read back
        from disk, gets its name, and is recorded in the ledger with its hash, its sector range and
        this session's number. The last step of the plan, selecting the user area again, is left
        to the caller, and so is seal(): SHA256SUMS is not written here.
        """
        hashes = {}
        handle = None
        try:
            for step in plan(areas)[:-1]:
                if step[0] == 'end':
                    self.link.expect_refusal(step_command(step))
                    continue
                if step[0] != 'read':
                    self.link.send(step_command(step))
                    if step[0] == 'select':
                        self._see_buffer()
                    elif step[0] == 'inside':      # that read put one sector at the start of the buffer
                        self._remember(0, self.link.read_ram(RAM_BUFFER, SECTOR))
                    continue
                _, area, lba, count = step
                if lba == area.first:
                    self.say(f'{area.name}: sectors {area.first} to {area.first + area.sectors - 1} '
                             f'of hardware partition {area.hwpart}')
                    handle = open(self._partial(area.name), 'xb')
                    digest = hashlib.sha256()
                    started = time.monotonic()
                data = self._read_chunk(area.hwpart, lba, count)
                handle.write(data)
                digest.update(data)
                self.tick()
                if lba + count == area.first + area.sectors:
                    handle.flush()
                    os.fsync(handle.fileno())
                    handle.close()
                    handle = None
                    hashes[area.name] = digest.hexdigest()
                    self._finish_file(area, hashes[area.name])
                    self.say(f'{area.name}: {area.sectors * SECTOR / 1048576:.1f} MiB in '
                             f'{time.monotonic() - started:.0f} s, finished and recorded')
        finally:
            if handle:
                handle.close()
        return hashes

    def _partial(self, name):
        return os.path.join(self.folder, name + '.partial')

    def _finish_file(self, area, sha):
        path = self._partial(area.name)
        if os.path.getsize(path) != area.sectors * SECTOR:
            raise DeviceError(f'{area.name} has the wrong size on disk')
        if sha256_file(path) != sha:
            raise DeviceError(f'{area.name} reads back from disk with a different hash')
        # The name first, the ledger line second: if the rename fails, nothing claims the file.
        os.rename(path, os.path.join(self.folder, area.name))
        self.ledger.append({'record': 'file', 'session': self.session, 'name': area.name, 'hwpart': area.hwpart,
                            'first': area.first, 'sectors': area.sectors, 'bytes': area.sectors * SECTOR,
                            'sha256': sha})

    def _see_buffer(self):
        """Note what the first and last sector of the buffer hold, to compare the next read with."""
        for pos in (0, CHUNK_SECTORS - 1):
            if not self._known[pos]:
                self._remember(pos, self.link.read_ram(RAM_BUFFER + pos * SECTOR, SECTOR))

    def _remember(self, pos, data):
        self._shadow[pos * SECTOR:pos * SECTOR + len(data)] = data
        sectors = len(data) // SECTOR
        self._known[pos:pos + sectors] = b'\x01' * sectors

    def _read_chunk(self, hwpart, lba, count):
        self.link.send(cmd_read(RAM_BUFFER, lba, count))
        data = self.link.read_ram(RAM_BUFFER, count * SECTOR)
        # If the read failed quietly, the buffer still holds what it held before. So the first and
        # the last sector must differ from what was there, or be proven another way.
        unproven = [pos for pos in sorted({0, count - 1})
                    if not self._known[pos] or data[pos * SECTOR:(pos + 1) * SECTOR] ==
                    bytes(self._shadow[pos * SECTOR:(pos + 1) * SECTOR])]
        if unproven:
            self._prove(hwpart, lba, count, data, unproven)
        self._remember(0, data)
        return data

    def _prove(self, hwpart, lba, count, data, positions):
        """Show that `mmc read lba count` really fills the buffer with `data`.

        For each position, read a different single sector over it until the RAM there changes; then
        repeat the real read and require the old bytes back. A read that does nothing fails one of
        the two.
        """
        self.proofs += 1
        for pos in positions:
            want = data[pos * SECTOR:(pos + 1) * SECTOR]
            address = RAM_BUFFER + pos * SECTOR
            for other in PROOF_SECTORS[hwpart]:
                self.link.send(cmd_read(address, other, 1))
                if self.link.read_ram(address, SECTOR) != want:
                    break
            else:
                raise StaleRead(f'cannot prove the read of sector {lba + pos}: the buffer held the same bytes '
                                f'before it, and so do sectors {PROOF_SECTORS[hwpart]} of this hardware partition')
        self.link.send(cmd_read(RAM_BUFFER, lba, count))
        for pos in positions:
            if self.link.read_ram(RAM_BUFFER + pos * SECTOR, SECTOR) != data[pos * SECTOR:(pos + 1) * SECTOR]:
                raise StaleRead(f'stale read: repeating the read of sectors {lba} to {lba + count - 1} did not '
                                f'bring back the bytes it gave the first time')


class UsbTransport:
    """The real device: pyamlboot's bulkCmd, and the three RAM-read requests sent through pyusb
    here, because pyamlboot gives readSimpleMemory no timeout, its _readLargeMemory one of 100 ms,
    and has no upload read that this vendor program answers.

    THE ALLOW-LIST FOR USB REQUESTS IS _control(): it sends READ_REQUESTS and refuses the rest. This
    class never writes to an endpoint. Nothing is retried.
    """
    mem_block = MEM_BLOCK
    large_block = LARGE_REQUEST_BYTES

    def __init__(self, soc):
        self._soc = soc

    def bulk_cmd(self, text):
        reply = self._soc.bulkCmd(text, timeout=BULK_REPLY_TIMEOUT_MS)
        time.sleep(BULK_PAUSE_S)
        return bytes(reply)

    def _control(self, request_type, request, value, index, data_or_length):
        if (request_type, request) not in READ_REQUESTS:
            raise Refused(f'USB request {hex(request_type)}/{hex(request)} is not one of the three that read RAM')
        timeout = CONTROL_TIMEOUT_MS
        if request == REQ_UPLOAD:       # one fixed request: it carries no address and no data
            if (value, index, data_or_length) != (UPLOAD_VALUE, UPLOAD_INDEX, UPLOAD_HEADER_BYTES):
                raise Refused('the upload request is sent in one form only')
            timeout = UPLOAD_TIMEOUT_MS
        return self._soc.dev.ctrl_transfer(bmRequestType=request_type, bRequest=request, wValue=value, wIndex=index,
                                           data_or_wLength=data_or_length, timeout=timeout)

    def _bulk_in(self, length):
        """Read `length` bytes from the bulk IN endpoint, 16 KiB at a time. A read that comes back
        short ends the loop, and the caller stops on the short total."""
        data = bytearray()
        while len(data) < length:
            want = min(LARGE_PIECE_BYTES, length - len(data))
            piece = self._soc.dev.read(BULK_IN_ENDPOINT, want, timeout=BULK_READ_TIMEOUT_MS)
            data += bytes(piece)
            if len(piece) != want:
                break
        return bytes(data)

    def upload_header(self):
        """Request 0x33: the 16 bytes that announce the next piece of the upload `upload mem` set up.
        The same bytes on the wire, and the same 10 s, as superbird-tool's fast dump."""
        return bytes(self._control(VENDOR_IN, REQ_UPLOAD, UPLOAD_VALUE, UPLOAD_INDEX, UPLOAD_HEADER_BYTES))

    def upload_data(self, length):
        """The piece a header announced, from the bulk IN endpoint."""
        if not 1 <= length <= UPLOAD_PIECE_BYTES or length % SECTOR:
            raise Refused(f'a piece of an upload is whole sectors up to {UPLOAD_PIECE_BYTES} bytes, not {length}')
        return self._bulk_in(length)

    def read_mem(self, address, length):
        """Request 0x02: up to 64 bytes of RAM in the answer itself. The same bytes on the wire as
        pyamlboot's readSimpleMemory."""
        if not 1 <= length <= MEM_BLOCK:
            raise Refused(f'a control RAM read is 1 to {MEM_BLOCK} bytes, not {length}')
        return bytes(self._control(VENDOR_IN, REQ_READ_MEM, address >> 16, address & 0xffff, length))

    def read_large(self, address, length):
        """Request 0x12: the device sends `length` bytes of RAM on its bulk IN endpoint.

        In the vendor source (usb_pcd.c, do_vendor_out_complete) the address and the length come
        from the 16 bytes sent with the request, and the block length and count in wValue and wIndex
        are replaced by its own, so they are only filled in the way pyamlboot does.
        """
        if not 1 <= length <= LARGE_REQUEST_BYTES or length % SECTOR:
            raise Refused(f'a bulk RAM read is whole sectors up to {LARGE_REQUEST_BYTES} bytes, not {length}')
        self._control(VENDOR_OUT, REQ_RD_LARGE_MEM, SECTOR, length // SECTOR, struct.pack('<IIII', address, length, 0, 0))
        return self._bulk_in(length)


def open_car_thing():
    """Enter burn mode with superbird-tool's own code and windows_fix.py's waits. Returns a transport."""
    try:
        import windows_fix  # noqa: F401  (importing it patches the waits into pyamlboot and superbird-tool)
        import superbird_device
    except ImportError as ex:
        raise DeviceError(f'run this from the superbird-tool folder, with windows_fix.py copied in, '
                          f'and the venv active ({ex})') from ex
    try:
        device = superbird_device.enter_burn_mode(superbird_device.SuperbirdDevice())
    except SystemExit as ex:
        raise DeviceError('superbird-tool stopped while looking for the device: see its message above') from ex
    if device is None:
        raise DeviceError('could not enter USB burn mode')
    return UsbTransport(device.device)


def notes(folder, hashes, boot):
    """Things worth a look in a finished capture. They do not stop it: see the README."""
    lines = []

    def head(name, length):
        with open(os.path.join(folder, name), 'rb') as handle:
            return handle.read(length)
    try:
        if 'reserved.raw' in hashes:
            start = head('reserved.raw', 16)
            if not (start.startswith(b'MPT') and b'01.00.00' in start):
                lines.append('NOTE: reserved.raw does not start with MPT and 01.00.00, as the stock partition '
                             'table does.')
        for name in ('boot0.raw', 'boot1.raw'):
            if name in hashes and 'user-start.raw' in hashes and \
                    head(name, boot * SECTOR) == head('user-start.raw', boot * SECTOR):
                lines.append(f'NOTE: {name} holds the same bytes as the start of user-start.raw, sector 0 included. '
                             f'On the one device read so far (from Linux, 2026-12-22) a boot partition starts with '
                             f'an info sector and the user area with a sector of zeros, so this looks like a select '
                             f'that did not switch. Only the comparison with method B settles it.')
        if 'boot0.raw' in hashes and hashes['boot0.raw'] == hashes.get('boot1.raw'):
            lines.append('NOTE: boot0.raw and boot1.raw are identical. That can be genuine. It is also what a device '
                         'that switched to boot0 twice would give, and on the one device read so far (from Linux, '
                         '2026-12-22) the two differ. Only the comparison with method B settles it: if method B '
                         'shows them different, this capture is wrong.')
    except OSError as ex:
        lines.append(f'NOTE: could not look into the finished files ({ex}).')
    return lines


AFTER = ('Now unplug the Car Thing for ten seconds before doing anything else with it, whatever was printed above: '
         'the key-area guard may still be off, a boot partition may still be selected, and only cutting power is '
         'certain to put everything back.')


_dots = [False]


def _say(line):
    if _dots[0]:
        print()
        _dots[0] = False
    print(line, flush=True)       # on Windows nothing shows until the end without the flush


def _dot():
    _dots[0] = True
    print('.', end='', flush=True)


GO_ON = ('TO GO ON: 1. Unplug the Car Thing and leave it unplugged for ten seconds. 2. Plug it in again in USB Mode '
         '(hold buttons 1 and 4 while plugging in), on the powered hub. 3. Run the same command again with --resume '
         'added. Finished files are kept and checked against the ledger first; a file that was being read is read '
         'again from its start. Nothing is retried inside a session, because the device answers nothing more. If this '
         'run stopped while reading RAM, keep this output first; the README says what to try next ("The second real run, '
         'and what changed").')


def _sessions_line(ledger):
    """Which session read which file, from the ledger."""
    read = {}
    for record in ledger.of('file'):
        read.setdefault(record['session'], []).append(record['name'])
    return 'Read in: ' + '; '.join(f'session {n}: {", ".join(names)}' for n, names in sorted(read.items()))


def _delete_leftovers(leftovers, say):
    """Remove the `.partial` files check_resume() found: unfinished, in no ledger line, never used."""
    for path in leftovers:
        os.remove(path)
        say(f'{os.path.basename(path)} was left unfinished by an earlier session and is deleted.')


def main(argv=None, open_device=open_car_thing, say=_say):
    parser = argparse.ArgumentParser(description='Copy raw eMMC areas of a Car Thing in USB burn mode. Read-only.')
    parser.add_argument('folder', help='a NEW folder for the files; an existing one is refused unless --resume is given')
    parser.add_argument('--boot', type=int, required=True, help='boot partition size in sectors: 4096 or 8192')
    parser.add_argument('--end', type=int, required=True, help='sector where stock data ends: 7733248 or 7634944')
    parser.add_argument('--size', type=int, required=True, help='user-area size in sectors, from Linux')
    parser.add_argument('--only', help='copy only these files, separated by commas (may include env.raw)')
    parser.add_argument('--dry-run', action='store_true', help='print the commands; do not touch USB or disk')
    parser.add_argument('--resume', action='store_true',
                        help='go on with the folder of a run that stopped on a USB error: same numbers, same --only')
    parser.add_argument('--ram-read', choices=RAM_READS, default=RAM_READS[0],
                        help='how RAM is read back: upload (default, 64 KiB a piece, the requests of superbird-tool\'s '
                             'dump), control (64 bytes a request, lost the device twice) or bulk (64 KiB a request, unproven)')
    args = parser.parse_args(argv)

    ledger, done, leftovers = None, {}, []
    try:
        only = None if args.only is None else [n.strip() for n in args.only.split(',')]
        areas = choose_areas(args.boot, args.end, args.size, only)
        ledger_file = ledger_path(args.folder)
        if args.resume:
            if not os.path.isdir(args.folder) or os.path.islink(args.folder) or not os.path.isfile(ledger_file):
                raise UsageError(f'--resume needs the folder of a stopped run and its ledger next to it '
                                 f'({ledger_file}). One of them is not there.')
            ledger = Ledger.load(ledger_file)
            done, leftovers = check_resume(args.folder, ledger, args.boot, args.end, args.size, areas)
        else:
            for path in (args.folder, ledger_file):
                if os.path.lexists(path):
                    raise UsageError(f'{path} already exists. Give a new folder: nothing is ever overwritten. (To go '
                                     f'on with a run that stopped on a USB error, add --resume.)')
            if not os.path.isdir(os.path.dirname(os.path.abspath(args.folder))):
                raise UsageError(f'the folder that should hold {args.folder} does not exist')
        todo = [area for area in areas if area.name not in done]
        steps = plan(todo) if todo else []
        rehearsal = ReadOnlyLink(None, args.boot, args.size, args.ram_read)
        for step in steps:
            rehearsal.pretend(step_command(step))    # the whole plan must pass the allow-list first
    except (UsageError, Refused) as ex:
        say(f'STOPPED before anything was sent: {ex}')
        return 2
    if args.resume:
        say(f'Going on with {args.folder}: {len(done)} of {len(areas)} files are finished and match the ledger, '
            f'{len(todo)} to read.')

    if args.dry_run:
        say('Dry run: nothing is sent. Commands, in order (every `mmc read` is followed by reading that RAM'
            + (', which starts with `upload mem <address> normal <bytes>`):' if args.ram_read == 'upload' else '):'))
        for step in steps:
            note = {'read': lambda: f'   -> {step[1].name}',
                    'inside': lambda: '   (the user area must have this sector)',
                    'end': lambda: '   (one sector past the end: the device must refuse it)'}.get(step[0], str)()
            say(f'{step_command(step)}{note}')
        say('A real run adds single-sector `mmc read`s where it has to prove a read (see the README).')
        return 0

    if not todo:
        # Every file was read and recorded by earlier sessions. Entering burn mode again would only
        # give the vendor program another chance to write, so this is finished without the device.
        try:
            _delete_leftovers(leftovers, say)
            check_on_disk(args.folder, areas, done)
            seal(args.folder, done, ledger, None)
        except (OSError, DeviceError) as ex:
            say(f'STOPPED: {args.folder} could not be completed. {ex.__class__.__name__}: {ex}')
            return 1
        return _report(args, areas, done, ledger, say, used_device=False)

    link = session = None
    ended = False
    try:
        link = ReadOnlyLink(open_device(), args.boot, args.size, args.ram_read)
        if ledger is None:
            os.mkdir(args.folder)
            ledger = Ledger.create(ledger_file, args.boot, args.end, args.size, areas)
        _delete_leftovers(leftovers, say)
        session = ledger.start_session(args.ram_read)
        capture = Capture(link, args.folder, ledger, session, say, _dot if say is _say else None)
        hashes = dict(done, **capture.run(todo))
        link.send(cmd_select(USER))
        check_on_disk(args.folder, areas, hashes)
        ledger.end_session(session, READ_ALL)
        ended = True
        seal(args.folder, hashes, ledger, session)
    except BaseException as ex:  # noqa: B902  (Ctrl+C must end on the user area too)
        outcome = (USB_LOST if isinstance(ex, UsbFailure) else INTERRUPTED if isinstance(ex, KeyboardInterrupt)
                   else PC_ERROR if isinstance(ex, OSError) else STOPPED)
        reason = f'{ex.__class__.__name__}: {ex}'
        say(f'STOPPED: this capture is not usable. {reason}')
        if session is not None and not ended:
            try:
                ledger.end_session(session, outcome, reason)
            except OSError as again:
                say(f'The ledger could not be written ({again}).')
        if link is not None:
            try:
                link.send(cmd_select(USER))
                say('`mmc dev 1 0` was sent once more and an answer of success came back. After an error that '
                    'answer may belong to an earlier command, so it does not show which area is selected.')
            except BaseException as again:  # noqa: B902
                say(f'`mmc dev 1 0` was sent once more and did not get through ({again}).')
        can_go_on = session is None or ended or outcome != STOPPED
        if os.path.isdir(args.folder) and ledger is not None:
            say(f'{args.folder} is not a capture: it has no SHA256SUMS. Without that file a folder is incomplete, '
                f'whatever its files are called.'
                + ('' if can_go_on else ' It cannot be gone on with either: use a new folder for the next try.'))
        if link is not None:
            say(AFTER)
        if ledger is not None and can_go_on:
            say(GO_ON)
        return 1
    return _report(args, areas, hashes, ledger, say, used_device=True)


def _report(args, areas, hashes, ledger, say, used_device):
    for name in sorted(hashes):
        say(f'{hashes[name]}  {name}')
    for line in notes(args.folder, hashes, args.boot):
        say(line)
    if len(ledger.of('session')) > 1:
        say(_sessions_line(ledger))
        say('NOTE: the files come from more than one burn-mode session. The vendor program can change `reserved` '
            'each time it starts, so reserved.raw shows `reserved` as it was in its own session. Only the comparison '
            'with method B settles whether anything changed.')
    say(f'ALL OK: {len(hashes)} files and SHA256SUMS in {args.folder}; the ledger is {ledger.path}')
    say(AFTER if used_device else 'The device was not used this time: every file had been read already.')
    return 0


if __name__ == '__main__':
    sys.exit(main())

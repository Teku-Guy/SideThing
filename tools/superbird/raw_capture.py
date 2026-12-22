"""Copy the raw eMMC areas that superbird-tool's backup skips, without sending a write command.

In USB burn mode the vendor program can read sectors into the Car Thing's RAM (`mmc read`), and
RAM can be read back over USB. This script does that for the start of the user area, `reserved`,
the gaps between the stock partitions, and both boot partitions, and saves each as a file in a
NEW folder. It is "method A" of docs/research/yocto-way-back.md, the cross-check for the copies
taken from the running system ("method B"); both produce the same file names and sizes.

READ-ONLY BY CONSTRUCTION: every device command goes through ReadOnlyLink.check(), which lets
through exactly three forms and refuses anything else:

    mmc dev 1 <0|1|2>                 select the user area, boot0 or boot1
    amlmmc key                        RAM flag that lets `mmc read` cross the key area
    mmc read <address> <lba> <count>  sectors into the RAM buffer, every number range-checked
                                      (and the one sector just past a boot partition's stated end,
                                      sent only to see the device refuse it)

and one USB request, "read memory" (pyamlboot's readSimpleMemory), limited to that RAM buffer.

NOT STRICTLY READ-ONLY ALL THE SAME: none of these is a write command, but every `mmc dev` makes
the vendor program run its eMMC start-up code again. That sets the eMMC's volatile timing,
bus-width and partition-access registers, and, if its partition check did not pass when it
started, it can repeat its own repair of the partition table and test patterns in `reserved`.
That, the handshake that loads the vendor program, and what else this script cannot guarantee are
in tools/superbird/README.md. Read it before running this, and take method B first.

ONLY ON THE STOCK LAYOUT: once our own image is flashed, burn mode itself may write a partition
table or test pattern into that install. Run this before flashing, or after the restore folder
was written back, never in between.

NEVER RUN ON A DEVICE YET (guess): everything here was tested against a fake device only.

Copy this file and windows_fix.py into the superbird-tool folder and run it from there:

    python raw_capture.py --boot <4096|8192> --end <end> --size <size> <new folder>
    python raw_capture.py --boot ... --end ... --size ... --dry-run <new folder>
    python raw_capture.py --boot ... --end ... --size ... --only reserved.raw,env.raw <new folder>

`--boot`, `--end` and `--size` are the three numbers recorded for method B: the boot partition
size in sectors, the sector where stock `data` ends, and the user-area size in sectors. They are
never guessed. Tested with Python 3.11; needs superbird-tool at da05fb49 and pyamlboot at d2857f43.

The partition table below is the one in flashthing's lib/src/partitions.rs
(https://github.com/JoeyEamigh/flashthing, commit 80146130); the numbers are facts about the stock
layout and no code was copied. Reading eMMC into RAM and then RAM over USB in 64-byte pieces
follows superbird-tool's legacy dump path (https://github.com/ThingLabsOSS/superbird-tool, whose
authors release it with no restrictions); no code was copied from it either.
"""
import argparse
import hashlib
import os
import re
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

Area = namedtuple('Area', 'name hwpart first sectors')


class UsageError(Exception):
    """The person's numbers, names or folder are not acceptable. Nothing was sent."""


class Refused(Exception):
    """This script was about to send something outside its allow-list. Nothing was sent."""


class DeviceError(Exception):
    """The device failed, answered something unexpected, or sent less than asked."""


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


class ReadOnlyLink:
    """The only code that talks to the device. THE ALLOW-LIST IS check() AND read_ram(), nowhere else.

    `transport` needs two methods and one attribute: bulk_cmd(text) -> the raw reply bytes,
    read_mem(address, length) -> bytes, and mem_block, the most read_mem returns per call.
    """

    def __init__(self, transport, boot, size):
        if boot not in BOOT_SIZES:
            raise UsageError(f'boot partition size {boot} is not one of {BOOT_SIZES}')
        self._transport = transport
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
        raise Refused(f'not on the allow-list: {text!r}')

    def pretend(self, text):
        """Check a command and track it as if the device had accepted it. Sends nothing."""
        self._track(self.check(text))

    def send(self, text):
        """Send one allowed command. Anything but a clean `success` raises DeviceError."""
        parsed = self.check(text)
        if parsed[0] == 'end':
            raise Refused(f'a read past the end is only sent to see it refused: {text!r}')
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
            raise DeviceError(f'`{text}` failed on USB: {ex.__class__.__name__}: {ex}') from ex
        return reply.rstrip(b'\0')

    def _track(self, parsed):
        if parsed[0] == 'select':
            self.selected = parsed[1]
            self.key_sent = False
        elif parsed[0] == 'key':
            self.key_sent = True

    def read_ram(self, address, length):
        """Read `length` bytes of the RAM buffer. A short or failed read raises DeviceError."""
        if length < 1 or address < RAM_BUFFER or address + length > RAM_BUFFER + CHUNK_BYTES:
            raise Refused(f'RAM read outside the buffer: {hex(address)} + {length}')
        block = min(int(self._transport.mem_block), CHUNK_BYTES)
        if block < 1:
            raise Refused('the transport reads no memory')
        pieces = []
        done = 0
        while done < length:
            want = min(block, length - done)
            try:
                piece = bytes(self._transport.read_mem(address + done, want))
            except Exception as ex:
                raise DeviceError(f'reading RAM at {hex(address + done)} failed on USB: '
                                  f'{ex.__class__.__name__}: {ex}') from ex
            if len(piece) != want:
                raise DeviceError(f'short read of RAM at {hex(address + done)}: {len(piece)} bytes, not {want}')
            pieces.append(piece)
            done += want
        return b''.join(pieces)


class Capture:
    """Runs a plan against a ReadOnlyLink and writes the files."""

    def __init__(self, link, folder, say=print, tick=None):
        self.link = link
        self.folder = folder
        self.say = say
        self.tick = tick or (lambda: None)       # called once per 2 MiB read, to show progress
        self._shadow = bytearray(CHUNK_BYTES)        # what this script last saw in the RAM buffer
        self._known = bytearray(CHUNK_SECTORS)       # 1 where the shadow is known
        self.proofs = 0

    def run(self, areas):
        """Copy every area into `<name>.partial` files. Returns {name: sha256 hex}.

        The last step of the plan, selecting the user area again, is left to the caller, and so is
        finish(): no file gets its real name before the device is back on the user area.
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
        finally:
            if handle:
                handle.close()
        return hashes

    def _partial(self, name):
        return os.path.join(self.folder, name + '.partial')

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

    def finish(self, areas, hashes):
        """Check every file on disk, then give the files their names and write SHA256SUMS last."""
        for area in areas:
            path = self._partial(area.name)
            if os.path.getsize(path) != area.sectors * SECTOR:
                raise DeviceError(f'{area.name} has the wrong size on disk')
            digest = hashlib.sha256()
            with open(path, 'rb') as handle:
                for block in iter(lambda: handle.read(1 << 20), b''):
                    digest.update(block)
            if digest.hexdigest() != hashes[area.name]:
                raise DeviceError(f'{area.name} reads back from disk with a different hash')
        for area in areas:
            os.rename(self._partial(area.name), os.path.join(self.folder, area.name))
        sums = os.path.join(self.folder, 'SHA256SUMS')
        with open(sums + '.partial', 'x', newline='\n') as handle:
            for name in sorted(hashes):           # the format `sha256sum *.raw` writes
                handle.write(f'{hashes[name]}  {name}\n')
        os.rename(sums + '.partial', sums)


class UsbTransport:
    """The real device: pyamlboot's bulkCmd and readSimpleMemory, nothing else."""
    mem_block = MEM_BLOCK

    def __init__(self, soc):
        self._soc = soc

    def bulk_cmd(self, text):
        reply = self._soc.bulkCmd(text, timeout=BULK_REPLY_TIMEOUT_MS)
        time.sleep(BULK_PAUSE_S)
        return bytes(reply)

    def read_mem(self, address, length):
        return bytes(self._soc.readSimpleMemory(address, length))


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


def main(argv=None, open_device=open_car_thing, say=_say):
    parser = argparse.ArgumentParser(description='Copy raw eMMC areas of a Car Thing in USB burn mode. Read-only.')
    parser.add_argument('folder', help='a NEW folder for the files; an existing one is refused')
    parser.add_argument('--boot', type=int, required=True, help='boot partition size in sectors: 4096 or 8192')
    parser.add_argument('--end', type=int, required=True, help='sector where stock data ends: 7733248 or 7634944')
    parser.add_argument('--size', type=int, required=True, help='user-area size in sectors, from Linux')
    parser.add_argument('--only', help='copy only these files, separated by commas (may include env.raw)')
    parser.add_argument('--dry-run', action='store_true', help='print the commands; do not touch USB or disk')
    args = parser.parse_args(argv)

    try:
        only = None if args.only is None else [n.strip() for n in args.only.split(',')]
        areas = choose_areas(args.boot, args.end, args.size, only)
        if os.path.lexists(args.folder):
            raise UsageError(f'{args.folder} already exists. Give a new folder: nothing is ever overwritten.')
        if not os.path.isdir(os.path.dirname(os.path.abspath(args.folder))):
            raise UsageError(f'the folder that should hold {args.folder} does not exist')
        steps = plan(areas)
        rehearsal = ReadOnlyLink(None, args.boot, args.size)
        for step in steps:
            rehearsal.pretend(step_command(step))    # the whole plan must pass the allow-list first
    except (UsageError, Refused) as ex:
        say(f'STOPPED before anything was sent: {ex}')
        return 2

    if args.dry_run:
        say('Dry run: nothing is sent. Commands, in order (every `mmc read` is followed by reading that RAM):')
        for step in steps:
            note = {'read': lambda: f'   -> {step[1].name}',
                    'inside': lambda: '   (the user area must have this sector)',
                    'end': lambda: '   (one sector past the end: the device must refuse it)'}.get(step[0], str)()
            say(f'{step_command(step)}{note}')
        say('A real run adds single-sector `mmc read`s where it has to prove a read (see the README).')
        return 0

    link = None
    try:
        link = ReadOnlyLink(open_device(), args.boot, args.size)
        os.mkdir(args.folder)
        capture = Capture(link, args.folder, say, _dot if say is _say else None)
        hashes = capture.run(areas)
        link.send(cmd_select(USER))
        capture.finish(areas, hashes)
    except BaseException as ex:  # noqa: B902  (Ctrl+C must end on the user area too)
        say(f'STOPPED: this capture is not usable. {ex.__class__.__name__}: {ex}')
        if link is not None:
            try:
                link.send(cmd_select(USER))
                say('`mmc dev 1 0` was sent once more and an answer of success came back. After an error that '
                    'answer may belong to an earlier command, so it does not show which area is selected.')
            except BaseException as again:  # noqa: B902
                say(f'`mmc dev 1 0` was sent once more and did not get through ({again}).')
        if os.path.isdir(args.folder):
            say(f'{args.folder} is not a capture: it has no SHA256SUMS. Without that file a folder is incomplete, '
                f'whatever its files are called. Use a new folder for the next try.')
        if link is not None:
            say(AFTER)
        return 1
    for name in sorted(hashes):
        say(f'{hashes[name]}  {name}')
    for line in notes(args.folder, hashes, args.boot):
        say(line)
    say(f'ALL OK: {len(hashes)} files and SHA256SUMS in {args.folder}')
    say(AFTER)
    return 0


if __name__ == '__main__':
    sys.exit(main())

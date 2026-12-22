"""Show that a first stage from a file starts this Car Thing from RAM, without writing anything.

superbird-tool enters USB burn mode in two steps: it puts a 64 KiB first stage into the chip's RAM
and runs it, then hands the vendor program to that first stage when it asks for it. This script
does the same handshake with ONE difference: the first stage is not superbird-tool's own file but
64 KiB that you name, for example the first stage inside our build's `superbird-boot.bin`. Then it
looks, the way `--find_device` does, whether the device shows up in burn mode, says so, and ends.

WHAT IT SENDS: the 64 KiB to RAM address 0xfffa0000, "run from that address", and the pieces of
superbird-tool's vendor program that the first stage asks for. Those pieces go out in pyamlboot's
own framing, as in superbird-tool: each request of the first stage is acknowledged with an OKAY
block as soon as it is read, and each piece is followed by an AMLS block that carries its checksum.
Nothing else. It sends no command to the vendor program at all: no eMMC command (not even the select or the listing that superbird-tool
sends), no read, no write. The class HandshakeLink below is the only code that talks to the device
and has no method that could.

WHAT IT CHECKS FIRST, before USB is touched: the first stage is exactly 65536 bytes and has the
SHA-256 you give with --sha256; the vendor program is superbird-tool's own file, by its SHA-256;
the device is in the chip's ROM USB Mode, by its USB product string (GX-CHIP). A device that is
already in burn mode is refused: superbird-tool would call that success, and here it would be a
false pass, because the usual first stage has already run. With --boot-bin, the 64 KiB are also
compared with bytes 512 to 66047 of that boot file.

WHAT A PASS SHOWS, AND WHAT IT DOES NOT, is in tools/superbird/README.md. In short: these exact
bytes start on this unit when they come over USB. It does not show that the ROM finds them on the
eMMC, or that they accept our own bundle.

NOT STRICTLY READ-ONLY ALL THE SAME: once the vendor program runs it can, by itself, repair the
partition table and test patterns in `reserved` and save its environment, as in every burn-mode
session (README, "What it cannot guarantee"). So: ONLY ON THE STOCK LAYOUT, and after method B.

NEVER RUN ON A DEVICE YET (guess): tested against a fake device only. A person runs it; a coding
agent never does.

Copy this file and windows_fix.py into the superbird-tool folder and run it from there:

    python first_stage_proof.py --show-hash --from-image <capture>\\boot0.raw
    python first_stage_proof.py --from-image <capture>\\boot0.raw --boot-bin <build>\\superbird-boot.bin --sha256 <that hash> --dry-run
    python first_stage_proof.py --from-image <capture>\\boot0.raw --boot-bin <build>\\superbird-boot.bin --sha256 <that hash>

Afterwards unplug the Car Thing for ten seconds, whatever was printed.

Exit status: 0 the device reached burn mode; 1 it did not, or something failed (not proven);
2 refused before anything was sent. Needs superbird-tool at da05fb49 and pyamlboot at d2857f43.

The handshake follows superbird-tool's `bl2_boot` and `enter_burn_mode`
(https://github.com/ThingLabsOSS/superbird-tool, whose authors release it with no restrictions),
with the waits of windows_fix.py; no code was copied.
"""
import argparse
import hashlib
import os
import sys
import time

STAGE_BYTES = 65536              # a first stage is 64 KiB
STAGE_OFFSET = 512               # where it starts inside a boot image or a boot partition
IMAGE_SIZES = (2097152, 4194304)     # superbird-boot.bin, boot0.raw, boot1.raw (NOT bootloader.dump, see --from-image)
ADDR_BL2 = 0xfffa0000            # superbird-tool's ADDR_BL2: where the ROM takes a first stage
LOAD_BLOCK = 4096                # superbird-tool sends the first stage in blocks of this size

# superbird-tool's images/superbird.bootloader.img at da05fb49. No other vendor program is sent.
VENDOR_PROGRAM = os.path.join('images', 'superbird.bootloader.img')
VENDOR_PROGRAM_SHA256 = '2635177c767228f3cf13ca0e286015b9eaf90c3263219cea4c155cd59cd8b75a'

MAX_REQUESTS = 50                # windows_fix.py's limit; the usual first stage asks 6 times
AFTER_RUN_S = 2                  # superbird-tool waits this long after "run"
REQUEST_PAUSE_S = 0.1            # and windows_fix.py this long between requests
SETTLE_S = 5                     # and this long while the device restarts into burn mode
BURN_MODE_POLLS = 10             # superbird-tool looks once a second for ten seconds
USB_ID = (0x1b8e, 0xc003)        # the chip in ROM USB Mode and in burn mode alike (superbird-tool)
ROM_PRODUCT = 'GX-CHIP'          # its USB product string in ROM USB Mode
BURN_PRODUCT = 'M8-CHIP'         # and once the vendor program runs
PRODUCT_READS = 5                # tries at the product string in burn mode, one second apart
MIN_ZEROS_IN_SECTOR_0 = 256      # a boot image starts with a sector that is mostly zeros; a first stage does not

EXIT_BURN_MODE, EXIT_NOT_PROVEN, EXIT_REFUSED = 0, 1, 2
EXIT_NOTHING_SENT_OK = 0         # --show-hash and --dry-run


class UsageError(Exception):
    """A file, a hash or the device's mode is not acceptable. Nothing was sent."""


class Refused(Exception):
    """This script was about to send something it must not. Nothing was sent."""


class DeviceError(Exception):
    """The device failed or asked for something unexpected."""


def sha256_hex(data):
    return hashlib.sha256(data).hexdigest()


def read_first_stage(path, from_image):
    """The 64 KiB to send: a whole file, or the bytes from 512 of a 2 MiB or 4 MiB boot image."""
    try:
        size = os.path.getsize(path)
        if from_image:
            if size not in IMAGE_SIZES:
                raise UsageError(f'{path} is {size} bytes. A boot image or boot partition copy is 2097152 or '
                                 f'4194304 bytes.')
            with open(path, 'rb') as handle:
                sector_0 = handle.read(STAGE_OFFSET)
                data = handle.read(STAGE_BYTES)
            if sector_0.count(0) < MIN_ZEROS_IN_SECTOR_0:
                raise UsageError(f'{path} does not start like a boot image: its first sector is not mostly zeros. '
                                 f'This looks like the backup\'s bootloader.dump, whose first stage starts at byte '
                                 f'0. Use a copy of a boot partition (boot0.raw), and name the boot file with '
                                 f'--boot-bin.')
        else:
            if size != STAGE_BYTES:
                raise UsageError(f'{path} is {size} bytes. A first stage is exactly {STAGE_BYTES}. For a boot '
                                 f'image use --from-image.')
            with open(path, 'rb') as handle:
                data = handle.read(STAGE_BYTES + 1)
    except OSError as ex:
        raise UsageError(f'cannot read {path}: {ex}') from ex
    if len(data) != STAGE_BYTES:
        raise UsageError(f'{len(data)} bytes were read from {path}, not {STAGE_BYTES}')
    if data.count(data[0]) == len(data):
        raise UsageError(f'the 64 KiB from {path} are one repeated byte: that is not a first stage')
    return data


def check_against_boot_file(stage, path):
    """The 64 KiB must be bytes 512 to 66047 of the named 2 MiB boot file."""
    try:
        if os.path.getsize(path) != IMAGE_SIZES[0]:
            raise UsageError(f'--boot-bin {path} is {os.path.getsize(path)} bytes, a boot file is {IMAGE_SIZES[0]}')
        with open(path, 'rb') as handle:
            handle.seek(STAGE_OFFSET)
            theirs = handle.read(STAGE_BYTES)
    except OSError as ex:
        raise UsageError(f'cannot read {path}: {ex}') from ex
    if theirs != stage:
        raise UsageError(f'the 65536 bytes are not bytes {STAGE_OFFSET} to {STAGE_OFFSET + STAGE_BYTES - 1} of '
                         f'{path} (those have SHA-256 {sha256_hex(theirs)})')


def check_hash_text(text):
    wanted = (text or '').strip().lower()
    if len(wanted) != 64 or any(c not in '0123456789abcdef' for c in wanted):
        raise UsageError('--sha256 must be a whole SHA-256: 64 hex digits')
    return wanted


def read_vendor_program(path, wanted_sha256):
    try:
        with open(path, 'rb') as handle:
            data = handle.read()
    except OSError as ex:
        raise UsageError(f'cannot read the vendor program {path}: {ex}. Run this from the superbird-tool '
                         f'folder.') from ex
    if sha256_hex(data) != wanted_sha256:
        raise UsageError(f'{path} is not the vendor program of superbird-tool at da05fb49 (its SHA-256 is '
                         f'{sha256_hex(data)}). Nothing else is sent.')
    return data


class HandshakeLink:
    """The only code that talks to the device. It can do three things and nothing else.

    `soc` is pyamlboot's AmlogicSoC (or the fake). Of its methods only writeLargeMemory, run,
    getBootAMLC and writeAMLCData are ever called, each with arguments fixed or checked here.
    """

    def __init__(self, soc, stage_sha256, program):
        self._soc = soc
        self._stage_sha256 = stage_sha256
        self._program = program
        self.loaded = False
        self.requests = 0        # requests the first stage made for a piece of the vendor program
        self.answered = 0

    def load_and_run(self, stage):
        """Put the verified 64 KiB at ADDR_BL2 and run them. Once."""
        if self.loaded:
            raise Refused('the first stage was already sent')
        if not isinstance(stage, bytes) or len(stage) != STAGE_BYTES or sha256_hex(stage) != self._stage_sha256:
            raise Refused('these are not the 64 KiB that were verified')
        self.loaded = True
        self._soc.writeLargeMemory(ADDR_BL2, stage, LOAD_BLOCK, True)
        self._soc.run(ADDR_BL2)

    def next_request(self):
        """Which piece of the vendor program the first stage asks for: (length, offset)."""
        if not self.loaded:
            raise Refused('no first stage was sent yet')
        length, offset = self._soc.getBootAMLC()
        self.requests += 1
        return int(length), int(offset)

    def answer(self, seq, length, offset):
        """Send exactly the piece that was asked for, and only if the vendor program has it."""
        if not self.loaded or self.requests == 0:
            raise Refused('the first stage has not asked for anything')
        if length < 1 or offset < 0 or offset + length > len(self._program):
            raise DeviceError(f'the first stage asked for {length} bytes at {offset}; the vendor program has '
                              f'{len(self._program)}. No piece of the vendor program was sent for that request '
                              f'(its OKAY acknowledgement had already gone out).')
        self._soc.writeAMLCData(seq, offset, self._program[offset:offset + length])
        self.answered += 1


def handshake(link, stage, say, sleep):
    """superbird-tool's bl2_boot with windows_fix.py's waits. Returns when the first stage stops asking."""
    link.load_and_run(stage)
    say('The first stage was sent to RAM and told to run.')
    sleep(AFTER_RUN_S)
    previous = None
    for seq in range(MAX_REQUESTS):
        request = link.next_request()
        if request == previous:          # the same request twice: the first stage has everything
            sleep(SETTLE_S)
            return
        previous = request
        length, offset = request
        say(f'The first stage asks for {length} bytes of the vendor program at {offset} (request {seq + 1}).')
        link.answer(seq, length, offset)
        sleep(REQUEST_PAUSE_S)
    raise DeviceError(f'the device kept asking for pieces; stopped after {MAX_REQUESTS}')


def wait_for_burn_mode(find_mode, sleep):
    """Look as `--find_device` does, once a second. Returns the last mode seen."""
    mode = None
    for _ in range(BURN_MODE_POLLS + 1):
        sleep(1)
        mode = find_mode()
        if mode == 'usb-burn':
            break
    return mode


def read_burn_product(read_product, sleep):
    """The product string once burn mode is reported. superbird-tool notes that it sometimes cannot be
    read then, so it is asked for up to PRODUCT_READS times, a second apart. Each try reads the USB
    string descriptor and nothing else. Returns the last answer."""
    product = None
    for attempt in range(PRODUCT_READS):
        if attempt:
            sleep(1)
        product = read_product()
        if product == BURN_PRODUCT:
            break
    return product


class CarThing:
    """What main() needs of the real device: the mode `--find_device` reports, the USB product string,
    and pyamlboot's object."""

    def __init__(self, find_mode, product, open_soc):
        self.find_mode = find_mode
        self.product = product
        self.open_soc = open_soc


def open_car_thing():
    try:
        import windows_fix  # noqa: F401  (importing it patches the waits into pyamlboot)
        import superbird_device
        import usb.core
    except ImportError as ex:
        raise UsageError(f'run this from the superbird-tool folder, with windows_fix.py copied in, and the '
                         f'venv active ({ex})') from ex
    if superbird_device.SuperbirdDevice.ADDR_BL2 != ADDR_BL2:
        raise UsageError('this superbird-tool loads the first stage at another address: not the version this '
                         'script was written for')

    def product():
        """The product string, read the way superbird-tool's find_device reads it. None if there is none."""
        found = usb.core.find(idVendor=USB_ID[0], idProduct=USB_ID[1])
        return None if found is None else found.product
    return CarThing(lambda: superbird_device.find_device(silent=True), product,
                    lambda: superbird_device.SuperbirdDevice().device)


AFTER = ('Now unplug the Car Thing for ten seconds before doing anything else with it, whatever was printed above: '
         'what was sent lives in RAM only, and cutting power is what clears it.')

NOT_SHOWN = ('This run does not show that the ROM finds these bytes on the eMMC, or that they accept our own '
             'bundle: see tools/superbird/README.md.')


def _say(line):
    print(line, flush=True)       # on Windows nothing shows until the end without the flush


def main(argv=None, open_device=open_car_thing, say=_say, sleep=time.sleep, program_path=None,
         program_sha256=VENDOR_PROGRAM_SHA256):
    parser = argparse.ArgumentParser(description='Show that a first stage from a file starts a Car Thing from RAM. '
                                                 'Sends no eMMC command and no write.')
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--first-stage', metavar='FILE', help='a file of exactly 65536 bytes')
    source.add_argument('--from-image', metavar='FILE', help='a 2 MiB or 4 MiB boot image or boot partition copy '
                        '(superbird-boot.bin, boot0.raw): its 65536 bytes from byte 512 are used. Not for the backup\'s '
                        'bootloader.dump, whose first stage starts at byte 0')
    parser.add_argument('--boot-bin', metavar='FILE', help='the build\'s 2 MiB superbird-boot.bin: the 65536 bytes '
                        'must also equal its bytes 512 to 66047')
    parser.add_argument('--sha256', help='the SHA-256 those 65536 bytes must have: 64 hex digits')
    parser.add_argument('--show-hash', action='store_true', help='print the SHA-256 of the 65536 bytes and stop; '
                        'does not touch USB')
    parser.add_argument('--dry-run', action='store_true', help='check the files and say what would be sent; does '
                        'not touch USB')
    args = parser.parse_args(argv)

    try:
        stage = read_first_stage(args.from_image or args.first_stage, bool(args.from_image))
        if args.show_hash:
            if args.sha256 or args.dry_run or args.boot_bin:
                raise UsageError('--show-hash goes alone with --first-stage or --from-image')
            say(f'{sha256_hex(stage)}  first stage (65536 bytes) of {args.from_image or args.first_stage}')
            if args.from_image:
                say('Taken from byte 512: right for superbird-boot.bin and for a copy of a boot partition, wrong '
                    'for bootloader.dump, whose first stage starts at byte 0.')
            return EXIT_NOTHING_SENT_OK
        wanted = check_hash_text(args.sha256)
        if sha256_hex(stage) != wanted:
            raise UsageError(f'the 65536 bytes have SHA-256 {sha256_hex(stage)}, not the one given with --sha256')
        if args.boot_bin:
            check_against_boot_file(stage, args.boot_bin)
        if program_path is None:
            program_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), VENDOR_PROGRAM)
        program = read_vendor_program(program_path, program_sha256)
        say(f'First stage: 65536 bytes, SHA-256 {wanted}: as given.')
        say(f'They are bytes 512 to 66047 of {args.boot_bin}.' if args.boot_bin else
            'They were NOT compared with a boot file (no --boot-bin).')
        say(f'Vendor program: {len(program)} bytes, SHA-256 {program_sha256}: superbird-tool\'s own.')
        if args.dry_run:
            say(f'Dry run: nothing is sent. A real run sends the first stage to RAM at {hex(ADDR_BL2)}, runs it, '
                f'answers its requests for pieces of the vendor program, and looks for burn mode. No command is '
                f'sent to the vendor program.')
            return EXIT_NOTHING_SENT_OK
        device = open_device()
        mode = device.find_mode()
        product = device.product() if mode == 'usb' else None
        if mode != 'usb' or product != ROM_PRODUCT:
            raise UsageError(f'the device is not in the chip\'s ROM USB Mode (found: {mode}, USB product string '
                             f'{product!r}, needed {ROM_PRODUCT!r}). Unplug it, hold buttons 1 and 4, plug it in, and '
                             f'start again. From burn mode this test cannot be made: the usual first stage has '
                             f'already run, and a pass would be false.')
        link = HandshakeLink(device.open_soc(), wanted, program)
    except (UsageError, Refused) as ex:
        say(f'STOPPED before anything was sent: {ex}')
        return EXIT_REFUSED
    except SystemExit:
        say('STOPPED before anything was sent: superbird-tool stopped while looking for the device, see its '
            'message above.')
        return EXIT_REFUSED
    except Exception as ex:  # noqa: B902  (USB errors while the device is only being looked for)
        say(f'STOPPED before anything was sent: {ex.__class__.__name__}: {ex}')
        return EXIT_REFUSED

    mode = product = None
    try:
        handshake(link, stage, say, sleep)
        say(f'The first stage asked {link.requests} times and was answered {link.answered} times. Looking for '
            f'burn mode.')
        mode = wait_for_burn_mode(device.find_mode, sleep)
        if mode == 'usb-burn':
            product = read_burn_product(device.product, sleep)
    except BaseException as ex:  # noqa: B902  (Ctrl+C must reach the unplug line too)
        say(f'STOPPED: {ex.__class__.__name__}: {ex}')
    if mode == 'usb-burn' and product == BURN_PRODUCT:
        say(f'USB product string: {product!r} (it was {ROM_PRODUCT!r} before).')
        say('BURN MODE REACHED: this first stage was taken by the ROM over USB, ran from RAM on this unit, and '
            'started the vendor program. (guess: that "burn mode" as --find_device reports it means the vendor '
            'program runs; no command was sent to it to make sure.)')
        say(NOT_SHOWN)
        say(AFTER)
        return EXIT_BURN_MODE
    if mode == 'usb-burn':
        say(f'NOT PROVEN: superbird-tool would call this burn mode, but the USB product string reads {product!r}, '
            f'not {BURN_PRODUCT!r}. Its find_device counts a string that cannot be read as burn mode; this script '
            f'does not. It was asked for {PRODUCT_READS} times.')
        say(f'The first stage asked for the vendor program {link.requests} times, so it appears to have started '
            f'(guess). This is not a failure of the first stage: unplug the Car Thing for ten seconds and repeat '
            f'the run.')
    elif not link.loaded:
        say('NOT PROVEN: nothing was sent.')
    elif link.requests == 0:
        say('NOT PROVEN: the first stage was sent and never asked for the vendor program. It did not start, or '
            'the ROM did not take it. That is no proof that it cannot start from the eMMC.')
    else:
        say(f'NOT PROVEN: the first stage started (it asked for the vendor program {link.requests} times: '
            f'(guess) those requests come from the first stage itself), and the device did not reach burn mode '
            f'(last seen: {mode}). It may not accept superbird-tool\'s vendor program; that says nothing about '
            f'our own bundle.')
    say('Nothing was written to storage by this script. Do not flash on the strength of this run.')
    say(AFTER)
    return EXIT_NOT_PROVEN


if __name__ == '__main__':
    sys.exit(main())

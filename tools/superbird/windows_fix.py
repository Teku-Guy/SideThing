"""Make superbird-tool's USB handshake survive Windows, the way flashthing (Terbium's engine) does it.

Loading the helper program (BL2) into the Car Thing's RAM is timing-sensitive. pyamlboot waits 100 ms
for the device; on Windows the device answers more slowly. flashthing waits up to 2 s, pauses between
blocks and gives the device time to restart. This module patches the same waits in at runtime. The
bytes sent, their order and the USB requests are the same as pyamlboot's: only the waits change.

READ-ONLY: it runs only the commands listed in READ_ONLY_COMMANDS. Anything that writes to the device
(restore, burn, env changes) must use superbird_tool.py itself, because this patch was never tested
for writes.

Copy this file into the superbird-tool folder and run it from there:
    python windows_fix.py --dump_device <folder>
Steps and context: docs/setup-device.md. Tested on Windows 11 with superbird-tool at da05fb49 and
pyamlboot at d2857f43.

The waits follow flashthing (https://github.com/JoeyEamigh/flashthing); no code was copied from it.
bl2_boot adapts superbird-tool's own (its authors release it with no restrictions). The other functions
adapt pyamlboot's (https://github.com/superna9999/pyamlboot), Copyright 2018 BayLibre SAS, used here
under the MIT option of its "Apache-2.0 OR MIT" license, whose notice follows:

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

It patches pyamlboot and superbird-tool as soon as it is imported: it is meant to be run. The one exception is
raw_capture.py, which imports it for the same waits and sends only its own read commands.

There are no retries: after any USB error the device stops answering until it loses power, so the
only recovery is to unplug it and start again (see the guide).
"""
import sys
import time
from struct import pack, unpack

import usb.util

import pyamlboot.pyamlboot as aml
import superbird_device as sd

# Commands this wrapper allows. All of them only read from the device.
READ_ONLY_COMMANDS = {'--find_device', '--dump_device', '--dump_partition', '--help', '-h'}

# Waits, from flashthing.
BULK_TIMEOUT_MS = 2000      # every bulk read or write (pyamlboot: 100 to 1000 ms)
AMLC_CHUNK_TIMEOUT_MS = 1000
AMLC_CHUNK_PAUSE_S = 0.01   # between 16 KB chunks of one AMLC block
AMLC_BLOCK_PAUSE_S = 0.05   # between 64 KB AMLC transfers
AMLC_REQUEST_PAUSE_S = 0.1  # between the device's requests for the next block
BL2_SETTLE_S = 5            # after the last block, while the device restarts into burn mode
MAX_AMLC_REQUESTS = 50      # the stock bootloader needs 6; stop instead of looping forever


def _endpoints(dev):
    intf = dev.get_active_configuration()[(0, 0)]
    out = usb.util.find_descriptor(
        intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_OUT)
    inp = usb.util.find_descriptor(
        intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_IN)
    return out, inp


def write_large_memory_block(self, address, data, blockLength=64, appendZeros=False):
    """pyamlboot's _writeLargeMemory, padding included, with a 2 s wait per block."""
    if appendZeros:
        data = data + pack('b', 0) * (len(data) % blockLength)  # as pyamlboot does it
    elif len(data) % blockLength != 0:
        raise ValueError('Large Data must be a multiple of block length')
    block_count = -(-len(data) // blockLength)
    out, _ = _endpoints(self.dev)
    self.dev.ctrl_transfer(bmRequestType=0x40, bRequest=aml.REQ_WR_LARGE_MEM,
                           wValue=blockLength, wIndex=block_count,
                           data_or_wLength=pack('<IIII', address, len(data), 0, 0))
    for offset in range(0, block_count * blockLength, blockLength):
        out.write(data[offset:offset + blockLength], BULK_TIMEOUT_MS)


def get_boot_amlc(self):
    """pyamlboot's getBootAMLC, with a 2 s wait for the device's request."""
    out, inp = _endpoints(self.dev)
    self.dev.ctrl_transfer(bmRequestType=0x40, bRequest=aml.REQ_GET_AMLC,
                           wValue=aml.AMLC_AMLS_BLOCK_LENGTH, wIndex=0, data_or_wLength=None)
    data = inp.read(aml.AMLC_AMLS_BLOCK_LENGTH, BULK_TIMEOUT_MS)
    tag, length, offset = unpack('<4s4xII', data[0:16])
    if tag != b'AMLC':
        raise ValueError(f'Invalid AMLC request {bytes(data[0:16])!r}')
    out.write(pack('<4sIII', b'OKAY', 0, 0, 0), BULK_TIMEOUT_MS)
    return length, offset


def write_amlc_block(self, offset, data):
    """pyamlboot's _writeAMLCData, with a short pause between 16 KB chunks."""
    out, inp = _endpoints(self.dev)
    self.dev.ctrl_transfer(bmRequestType=0x40, bRequest=aml.REQ_WRITE_AMLC,
                           wValue=int(offset / aml.AMLC_AMLS_BLOCK_LENGTH), wIndex=len(data) - 1,
                           data_or_wLength=None)
    for start in range(0, len(data), aml.AMLC_MAX_BLOCK_LENGTH):
        out.write(data[start:start + aml.AMLC_MAX_BLOCK_LENGTH], AMLC_CHUNK_TIMEOUT_MS)
        time.sleep(AMLC_CHUNK_PAUSE_S)
    ack = inp.read(16, AMLC_CHUNK_TIMEOUT_MS)
    if bytes(ack[0:4]) != b'OKAY':
        raise ValueError(f'Invalid AMLC data write ack {bytes(ack)!r}')


def write_amlc_data(self, seq, amlc_offset, data):
    """pyamlboot's writeAMLCData, with a short pause between 64 KB transfers."""
    for start in range(0, len(data), aml.AMLC_MAX_TRANSFERT_LENGTH):
        self._writeAMLCData(start, data[start:start + aml.AMLC_MAX_TRANSFERT_LENGTH])
        time.sleep(AMLC_BLOCK_PAUSE_S)
    checksum = self._amlsChecksum(data)
    amls = pack('<4sBBBBII', b'AMLS', seq, 0, 0, 0, checksum, 0) + data[16:512]
    self._writeAMLCData(amlc_offset, amls)


def bl2_boot(self, bl2_file, bootloader_file):
    """superbird-tool's bl2_boot, with pauses between requests and a settle at the end."""
    self.send_file(bl2_file, self.ADDR_BL2, chunk_size=4096, append_zeros=True)
    self.device.run(self.ADDR_BL2)
    with open(bootloader_file, 'rb') as blf:
        data = blf.read()
    time.sleep(2)
    prev = None
    for seq in range(MAX_AMLC_REQUESTS):
        length, offset = self.device.getBootAMLC()
        if (length, offset) == prev:
            self.print('[BL2 END]')
            time.sleep(BL2_SETTLE_S)
            return
        prev = (length, offset)
        self.print(f'AMLC dataSize={length}, offset={offset}, seq={seq}')
        self.device.writeAMLCData(seq, offset, data[offset:offset + length])
        self.print('[DONE]')
        time.sleep(AMLC_REQUEST_PAUSE_S)
    raise RuntimeError(f'the device kept asking for blocks; stopped after {MAX_AMLC_REQUESTS}')


aml.AmlogicSoC._writeLargeMemory = write_large_memory_block
aml.AmlogicSoC.getBootAMLC = get_boot_amlc
aml.AmlogicSoC._writeAMLCData = write_amlc_block
aml.AmlogicSoC.writeAMLCData = write_amlc_data
sd.SuperbirdDevice.bl2_boot = bl2_boot

if __name__ == '__main__':
    asked = {a for a in sys.argv[1:] if a.startswith('-')}
    if not asked or not asked <= READ_ONLY_COMMANDS:
        sys.exit(f'windows_fix.py only runs read-only commands: {", ".join(sorted(READ_ONLY_COMMANDS))}. '
                 'Use superbird_tool.py for anything else.')
    import runpy
    sys.argv[0] = 'superbird_tool.py'
    runpy.run_path('superbird_tool.py', run_name='__main__')

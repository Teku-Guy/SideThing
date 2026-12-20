"""Make superbird-tool's USB handshake survive Windows, the way flashthing (Terbium's engine) does it.

Loading the helper program (BL2) is timing-sensitive. pyamlboot waits 100 ms for the device and never
retries; on Windows the device answers more slowly and a transfer sometimes stalls. flashthing waits up
to 2 s, pauses between blocks, retries a stalled transfer, and gives the device time to restart. This
module patches the same behaviour in at runtime. It changes how data is sent, not what is sent: the
bytes and their order are the same.

Use it in place of superbird_tool.py. Copy this file into the superbird-tool folder and run it from there:
    python windows_fix.py --dump_device <folder>
Steps and context: docs/setup-device.md.

Tested on Windows 11 with superbird-tool at da05fb49 and pyamlboot 1.0.0, for backups only. The timings
follow flashthing (https://github.com/JoeyEamigh/flashthing); no code was copied from it. bl2_boot
adapts superbird-tool's own (which its authors release with no restrictions), and the other functions
replace pyamlboot's (Apache-2.0 or MIT).
"""
import sys
import time
from struct import pack, unpack

import usb.core
import usb.util

import pyamlboot.pyamlboot as aml
import superbird_device as sd

RETRIES = 3


def _endpoints(dev):
    intf = dev.get_active_configuration()[(0, 0)]
    out = usb.util.find_descriptor(
        intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_OUT)
    inp = usb.util.find_descriptor(
        intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_IN)
    return out, inp


def _again(endpoint, error):
    """After a stalled transfer, clear the stall so the next try can go through."""
    if getattr(error, 'errno', None) == 32 or 'Pipe' in str(error):
        try:
            endpoint.clear_halt()
        except usb.core.USBError:
            pass


def _write(endpoint, data, timeout):
    for attempt in range(RETRIES):
        try:
            written = endpoint.write(data, timeout)
            if written == len(data):
                return
            error = usb.core.USBError(f'short write {written} of {len(data)}')
        except usb.core.USBError as e:
            error = e
            _again(endpoint, e)
        time.sleep(0.1)
    raise error


def _read(endpoint, length, timeout):
    for attempt in range(RETRIES):
        try:
            return endpoint.read(length, timeout)
        except usb.core.USBError as e:
            error = e
            _again(endpoint, e)
        time.sleep(0.1)
    raise error


def write_large_memory_block(self, address, data, blockLength=64, appendZeros=False):
    """pyamlboot's version, with correct zero padding, 2 s waits and a full retry after a stall."""
    if len(data) % blockLength:
        if not appendZeros:
            raise ValueError('Large Data must be a multiple of block length')
        data = data + bytes(blockLength - len(data) % blockLength)
    control = pack('<IIII', address, len(data), 0, 0)
    for attempt in range(RETRIES):
        try:
            out, _ = _endpoints(self.dev)
            self.dev.ctrl_transfer(bmRequestType=0x40, bRequest=aml.REQ_WR_LARGE_MEM,
                                   wValue=blockLength, wIndex=len(data) // blockLength,
                                   data_or_wLength=control)
            for offset in range(0, len(data), blockLength):
                out.write(data[offset:offset + blockLength], 2000)
            return
        except usb.core.USBError as e:
            if attempt == RETRIES - 1:
                raise
            print(f'  sending to memory at {hex(address)} failed ({e}), trying again')
            _again(out, e)
            time.sleep(0.5)


def get_boot_amlc(self):
    for attempt in range(RETRIES):
        try:
            out, inp = _endpoints(self.dev)
            self.dev.ctrl_transfer(bmRequestType=0x40, bRequest=aml.REQ_GET_AMLC,
                                   wValue=aml.AMLC_AMLS_BLOCK_LENGTH, wIndex=0, data_or_wLength=None)
            data = inp.read(aml.AMLC_AMLS_BLOCK_LENGTH, 2000)
            tag, length, offset = unpack('<4s4xII', data[0:16])
            if tag != b'AMLC':
                raise ValueError(f'Invalid AMLC request {bytes(data[0:16])!r}')
            _write(out, pack('<4sIII', b'OKAY', 0, 0, 0), 2000)
            return length, offset
        except (usb.core.USBError, ValueError) as e:
            if attempt == RETRIES - 1:
                raise
            print(f'  asking for the next block failed ({e}), trying again')
            time.sleep(0.5)


def write_amlc_block(self, offset, data):
    out, inp = _endpoints(self.dev)
    self.dev.ctrl_transfer(bmRequestType=0x40, bRequest=aml.REQ_WRITE_AMLC,
                           wValue=int(offset / aml.AMLC_AMLS_BLOCK_LENGTH), wIndex=len(data) - 1,
                           data_or_wLength=None)
    sent = 0
    while sent < len(data):
        chunk = data[sent:sent + aml.AMLC_MAX_BLOCK_LENGTH]
        _write(out, chunk, 1000)
        sent += len(chunk)
        time.sleep(0.01)
    ack = _read(inp, 16, 1000)
    if bytes(ack[0:4]) != b'OKAY':
        raise ValueError(f'Invalid AMLC data write ack {bytes(ack)!r}')


def write_amlc_data(self, seq, amlc_offset, data):
    offset = 0
    while offset < len(data):
        length = min(aml.AMLC_MAX_TRANSFERT_LENGTH, len(data) - offset)
        self._writeAMLCData(offset, data[offset:offset + length])
        offset += length
        time.sleep(0.05)
    checksum = self._amlsChecksum(data)
    amls = pack('<4sBBBBII', b'AMLS', seq, 0, 0, 0, checksum, 0) + data[16:512]
    self._writeAMLCData(amlc_offset, amls)


def bl2_boot(self, bl2_file, bootloader_file):
    self.send_file(bl2_file, self.ADDR_BL2, chunk_size=4096, append_zeros=True)
    self.device.run(self.ADDR_BL2)
    with open(bootloader_file, 'rb') as blf:
        data = blf.read()
    time.sleep(2)
    prev, seq = None, 0
    for _ in range(50):
        length, offset = self.device.getBootAMLC()
        if (length, offset) == prev:
            self.print('[BL2 END]')
            time.sleep(5)  # the device restarts into burn mode; give it time, as flashthing does
            return
        prev = (length, offset)
        self.print(f'AMLC dataSize={length}, offset={offset}, seq={seq}')
        self.device.writeAMLCData(seq, offset, data[offset:offset + length])
        self.print('[DONE]')
        seq += 1
        time.sleep(0.1)
    raise RuntimeError('the device kept asking for blocks; stopped after 50')


aml.AmlogicSoC._writeLargeMemory = write_large_memory_block
aml.AmlogicSoC.getBootAMLC = get_boot_amlc
aml.AmlogicSoC._writeAMLCData = write_amlc_block
aml.AmlogicSoC.writeAMLCData = write_amlc_data
sd.SuperbirdDevice.bl2_boot = bl2_boot

if __name__ == '__main__':
    import runpy
    sys.argv[0] = 'superbird_tool.py'
    runpy.run_path('superbird_tool.py', run_name='__main__')

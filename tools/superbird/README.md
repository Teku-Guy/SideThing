# tools/superbird

Helpers for running [superbird-tool](https://github.com/ThingLabsOSS/superbird-tool) on Windows. How to use them is in
[docs/setup-device.md](../../docs/setup-device.md), Part 1.

## windows_fix.py

- **Owns:** the waits superbird-tool needs on Windows while it loads its helper program into the Car Thing's RAM.
- **Must not:** write to the device. It refuses every command that is not in `READ_ONLY_COMMANDS`. It must also not
  change which USB requests or bytes are sent: only the waits.
- **Runs inside** a superbird-tool checkout at `da05fb49`, with pyamlboot at `d2857f43`. It replaces private pyamlboot
  methods, so a different version of either needs a new test.
- **Test:** with the Car Thing in USB Mode, read `env`, `logo` and `boot_a` with `--dump_partition` and compare their
  hashes with a backup made earlier. There is no automated test, because it needs the device.

## Dependencies

- `libusb` (PyPI, pinned in the guide): ships `libusb-1.0.dll`. pyusb needs that DLL for its libusb-1.0 backend, the one
  that worked with WinUSB; Windows does not include it.
- pyusb and pyamlboot are superbird-tool's own dependencies.

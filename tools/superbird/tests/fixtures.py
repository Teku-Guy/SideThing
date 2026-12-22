"""Synthetic captures for the tests. Nothing here is real device data.

The tests shrink `superbird_layout.SECTOR_BYTES` from 512 to 64, so every file is an
eighth of its real size while every sector number stays the real one. One test in
test_real_sizes.py runs at 512 to prove the size arithmetic.
"""

import atexit
import contextlib
import io
import os
import random
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import superbird_layout as layout  # noqa: E402

TEST_SECTOR_BYTES = 64
STOCK_END = 7733248
SMALL_END = 7634944

_templates = {}
_template_root = None


def _root():
    global _template_root
    if _template_root is None:
        _template_root = tempfile.mkdtemp(prefix="superbird-fixtures-")
        atexit.register(shutil.rmtree, _template_root, True)
    return _template_root


def manifest_names(folder):
    return sorted(n for n in os.listdir(folder) if n != layout.MANIFEST_NAME and os.path.isfile(os.path.join(folder, n)))


def rehash(folder, binary=False):
    """Write SHA256SUMS again for whatever files the folder holds now."""
    path = os.path.join(folder, layout.MANIFEST_NAME)
    if os.path.exists(path):
        os.remove(path)
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        for name in manifest_names(folder):
            handle.write("%s %s%s\n" % (layout.sha256_file(os.path.join(folder, name)), "*" if binary else " ", name))


def rewrite(path, data):
    """Replace a file with new bytes without touching any hard link it shares."""
    os.remove(path)
    with open(path, "wb") as handle:
        handle.write(data)


def read(path):
    with open(path, "rb") as handle:
        return handle.read()


def poke(path, offset, length=1):
    """Flip `length` bytes at `offset`."""
    data = bytearray(read(path))
    assert 0 <= offset and offset + length <= len(data), (path, offset, len(data))
    for index in range(offset, offset + length):
        data[index] ^= 0xFF
    rewrite(path, bytes(data))


def put(path, offset, new):
    data = bytearray(read(path))
    data[offset : offset + len(new)] = new
    rewrite(path, bytes(data))


class World:
    """One imaginary unit: its capture files, its backup's dumps and a build's boot file.

    `shape` is "twin" (boot0 and boot1 hold the same image, random bytes everywhere else) or
    "read": shaped like the one device read so far (2026-12-22), with made-up bytes. There the
    user area holds the bootloader at sector 1 and zeros after it; boot0 holds an info sector
    and the same bootloader; boot1 holds the same info sector, another first stage and another,
    longer bundle; the key area, the gaps and the unnamed parts of `reserved` are zeros; and
    data ends where the device ends, so there is no gap-tail.raw.
    """

    def __init__(self, boot=4096, tail=0, end=STOCK_END, shape="twin"):
        assert shape in ("twin", "read") and not (shape == "read" and tail)
        self.spec = layout.CaptureSpec(boot, end + tail, end)
        self.shape = shape
        sector = layout.SECTOR_BYTES
        rng = random.Random("unit-%d-%d-%d-%s" % (boot, tail, end, shape))
        self.files = {}
        # The backup's bootloader.dump: the first stage, then the rest of 2 MiB.
        self.dump = rng.randbytes(layout.BOOT_IMAGE_SECTORS * sector)
        if shape == "read":  # a bundle that ends well before the 2 MiB do
            self.dump = self.dump[: 2551 * sector] + b"\0" * (len(self.dump) - 2551 * sector)
        stage = self.dump[: layout.FIRST_STAGE_SECTORS * sector]
        info = b"\0" * sector if shape == "twin" else rng.randbytes(8) + b"\0" * (sector - 8)
        other = rng.randbytes(2559 * sector)  # boot1's own first stage and bundle, 8 sectors longer
        for spec in self.spec.expected_files():
            data = rng.randbytes(spec.sectors * sector) if shape == "twin" else b"\0" * (spec.sectors * sector)
            if spec.name == "user-start.raw":
                data = data[:sector] + self.dump + data[sector + len(self.dump) :]
            elif spec.name == "reserved.raw":
                if shape == "read":  # the named areas that hold something on that device
                    data = bytearray(data)
                    for first, sectors in ((6144, 256), (8192, 1024), (12288, 256), (14336, 256)):
                        data[first * sector : (first + sectors) * sector] = rng.randbytes(sectors * sector)
                    data = bytes(data)
                table = layout.build_mpt(layout.stock_mpt_entries(end))
                data = table + data[len(table) :]
            elif spec.area in ("boot0", "boot1"):
                image = other if (shape == "read" and spec.area == "boot1") else self.dump
                fill = b"\xee" if shape == "twin" else b"\0"
                data = (info + image + fill * len(data))[: len(data)]
            self.files[spec.name] = data
        self.env = rng.randbytes(layout.partition("env").size * sector)
        other = rng.randbytes(layout.BOOT_IMAGE_SECTORS * sector)
        self.boot_bin = other[:sector] + stage + other[sector + len(stage) :]
        # Two separate copies on disk: the tools refuse two captures that share a file.
        self.folders = []
        for twin in "ab":
            folder = os.path.join(_root(), "t-%d-%d-%d-%d-%s-%s" % (boot, tail, end, sector, shape, twin))
            os.mkdir(folder)
            for name, data in self.files.items():
                with open(os.path.join(folder, name), "wb") as handle:
                    handle.write(data)
            rehash(folder)
            self.folders.append(folder)
        self.folder = self.folders[0]

    def size_args(self):
        return [
            "--boot-sectors", str(self.spec.boot_sectors),
            "--user-sectors", str(self.spec.user_sectors),
            "--end-sectors", str(self.spec.end_sectors),
        ]  # fmt: skip


def world(boot=4096, tail=0, end=STOCK_END, shape="twin"):
    key = (boot, tail, end, layout.SECTOR_BYTES, shape)
    if key not in _templates:
        _templates[key] = World(boot, tail, end, shape)
    return _templates[key]


def read_world():
    """The unit shaped like the one device read so far: see World."""
    return world(shape="read")


def run(module, argv):
    """Run a tool's main(). Returns (exit status, everything it printed)."""
    out = io.StringIO()
    try:
        with contextlib.redirect_stderr(out):
            status = module.main([str(a) for a in argv], out)
    except SystemExit as stop:  # argparse
        status = stop.code
    return status, out.getvalue()


class ToolTestCase(unittest.TestCase):
    """Small sectors, and a temporary folder that is removed afterwards."""

    sector_bytes = TEST_SECTOR_BYTES

    def setUp(self):
        self._real_sector_bytes = layout.SECTOR_BYTES
        layout.SECTOR_BYTES = self.sector_bytes
        self.addCleanup(setattr, layout, "SECTOR_BYTES", self._real_sector_bytes)
        self.tmp = tempfile.mkdtemp(prefix="superbird-test-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def path(self, *parts):
        return os.path.join(self.tmp, *parts)

    def capture(self, name, source=None, binary=False):
        """A capture folder: hard links to the template's files, and its own SHA256SUMS."""
        source = source or world()
        template = source.folders[1 if name.endswith("-b") else 0]
        folder = self.path(name)
        shutil.rmtree(folder, ignore_errors=True)  # a test may build the same pair again
        os.mkdir(folder)
        for file_name in source.files:
            try:
                os.link(os.path.join(template, file_name), os.path.join(folder, file_name))
            except OSError:
                shutil.copyfile(os.path.join(template, file_name), os.path.join(folder, file_name))
        if binary:
            rehash(folder, binary=True)
        else:
            shutil.copyfile(os.path.join(template, layout.MANIFEST_NAME), os.path.join(folder, layout.MANIFEST_NAME))
        return folder

    def pair(self, source=None):
        return self.capture("raw-method-a", source), self.capture("raw-method-b", source)

    def write(self, name, data):
        path = self.path(name)
        with open(path, "wb") as handle:
            handle.write(data)
        return path

    def change(self, folders, name, offset, length=1):
        """Flip bytes of one file in each folder given, and bring the manifests up to date."""
        for folder in folders if isinstance(folders, (list, tuple)) else [folders]:
            poke(os.path.join(folder, name), offset, length)
            rehash(folder)

    def assertStop(self, result, *needles):
        status, out = result
        self.assertEqual(status, 1, out)
        self.assertNotIn("OK", out)
        self.assertNotIn("CHECK PASSED", out)
        for needle in needles:
            self.assertIn(needle, out)

    def assertDecision(self, result, *needles):
        status, out = result
        self.assertEqual(status, 3, out)
        self.assertNotIn("OK", out)
        self.assertIn("NOT A PASS", out)
        for needle in needles:
            self.assertIn(needle, out)


def B(sectors):
    """Bytes of that many sectors at the size the tests run with."""
    return sectors * layout.SECTOR_BYTES

"""Runs the document's shell blocks against a fake device, and checks what they may send.

The blocks are taken from the document as they are; only the placeholders on the EDIT
line are filled in, as the owner would. No device, no network, no real ssh."""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import wayback as w
from shellwords import commands

NEEDED = ("bash", "cmp", "sha256sum", "wc", "cut", "mkdir")
if sys.platform != "linux":
    MISSING = "the shell blocks are run on Linux only (on Windows: use WSL)"
else:
    MISSING = ", ".join(t for t in NEEDED if not shutil.which(t))
    MISSING = f"missing tools: {MISSING}" if MISSING else ""
if MISSING and os.environ.get("REQUIRE_SHELL_TESTS"):
    raise RuntimeError(MISSING)  # CI must not go green by skipping these

STOPPED = "STOPPED: this capture is not usable"
EDIT = {"boot": "<4096 or 8192>", "end": "<end>", "size": "<size>"}


def fill(body, **values):
    """Fill in placeholders; one that is not in the block is an error."""
    for name, value in values.items():
        old = f"{name}={EDIT[name]}"
        if body.count(old) != 1:
            raise AssertionError(f"{old} is not in the block exactly once")
        body = body.replace(old, f"{name}={value}")
    return body


def stamp(path, start, count, label):
    """Fill sectors with a text that names them, so that a wrong skip gives wrong bytes."""
    with open(path, "r+b") as f:
        for i in sorted(set(range(0, count, 64)) | set(range(min(16, count))) | set(range(max(0, count - 16), count))):
            f.seek((start + i) * 512)
            f.write(f"{label} sector {start + i};".encode().ljust(512, b"."))


def change(path, offset):
    """Replace a file by a copy with one byte changed (the original may be hard-linked)."""
    data = bytearray(path.read_bytes())
    data[offset] ^= 1
    path.unlink()
    path.write_bytes(data)


def link_tree(source, target):
    target.mkdir()
    for item in source.iterdir():
        os.link(item, target / item.name)


def make_device(folder, boot, end, size):
    """A device as two boot partitions and a user area, all sparse files."""
    folder.mkdir()
    for name, sectors in (("mmcblk0", size), ("mmcblk0boot0", boot), ("mmcblk0boot1", boot)):
        with open(folder / name, "wb") as f:
            f.truncate(sectors * 512)
    # Marks everywhere near the edges, partitions too: reading one sector too many or in
    # the wrong place must give different bytes.
    for name, start, count in w.STOCK:
        count = min(count, end - start)
        for first in {start, max(start, start + count - 16)}:
            stamp(folder / "mmcblk0", first, min(16, count), "user")
    for start, count in w.expected_ranges().values():
        stamp(folder / "mmcblk0", start, count, "user")
    if size > end:
        stamp(folder / "mmcblk0", end, size - end, "user")
    for name in ("mmcblk0boot0", "mmcblk0boot1"):
        stamp(folder / name, 0, boot, name)  # not the same bytes, so a swap shows
    return folder


@unittest.skipIf(MISSING, MISSING)
class Shell(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory(prefix="wayback-")
        cls.addClassCleanup(temp.cleanup)
        cls.root = Path(temp.name)
        tools = cls.root / "bin"
        tools.mkdir()
        fake = f'#!/bin/sh\nexec "{sys.executable}" "{w.TESTS / "fake_ssh.py"}" "$@"\n'
        (tools / "ssh").write_text(fake)
        (tools / "ssh-copy-id").write_text('#!/bin/sh\necho "$@" > "$FAKE_DEV/copy-id"\n')
        # Nothing the blocks may use, so a call to one of these must be loud.
        for name in ("sudo", "dd", "flashthing-cli", "fastboot", "scp"):
            (tools / name).write_text(f'#!/bin/sh\necho "{name} was run on the PC" >&2\nexit 98\n')
        for tool in tools.iterdir():
            tool.chmod(0o755)
        cls.path = f"{tools}{os.pathsep}{os.environ['PATH']}"

    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="case-", dir=self.root)
        self.addCleanup(temp.cleanup)
        self.cwd = Path(temp.name)

    def paste(self, body, device=None, fault=None, setup="port=2222; dev=user@device\n"):
        """Feed the text to bash on its standard input, the way a paste arrives."""
        env = {k: v for k, v in os.environ.items() if k not in ("port", "dev")}
        env.update(PATH=self.path, LC_ALL="C", FAKE_DEV=str(device or self.cwd), FAKE_FAULT=json.dumps(fault or {}))
        done = subprocess.run(["bash", "--noprofile", "--norc"], input=(setup + body).encode(), cwd=self.cwd,
                              env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
        done.text = done.stdout.decode(errors="replace")
        done.lines = done.text.splitlines()
        return done

    def sent(self, device):
        log = device / "log"
        return [json.loads(x) for x in log.read_text().splitlines()] if log.exists() else []


class SmallDevice(Shell):
    """One device shared by the tests that stop early: 2 MiB boot partitions, no tail."""
    boot, end, size = 4096, w.END_LARGE, w.END_LARGE

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.device = make_device(cls.root / "device", cls.boot, cls.end, cls.size)

    def setUp(self):
        super().setUp()
        (self.device / "log").unlink(missing_ok=True)

    def capture(self, fault=None, **values):
        body = fill(w.block("capture"), **{**dict(boot=self.boot, end=self.end, size=self.size), **values})
        return self.paste(body, self.device, fault)

    def assertStopped(self, done, *extra):
        self.assertNotEqual(done.returncode, 0, done.text)
        self.assertEqual(done.lines[-1], STOPPED, done.text)
        self.assertNotIn("ALL OK", done.text)
        for text in extra:
            self.assertIn(text, done.lines)


class Capture(SmallDevice):
    def test_good_run(self):
        """Also with 4 MiB boot partitions, the smaller `data` and a tail."""
        other = make_device(self.root / "other", 8192, w.END_SMALL, w.END_SMALL + 6144)
        for device, boot, end, size in ((self.device, self.boot, self.end, self.size),
                                        (other, 8192, w.END_SMALL, w.END_SMALL + 6144)):
            with self.subTest(boot=boot):
                done = self.paste(fill(w.block("capture"), boot=boot, end=end, size=size), device)
                self.assertEqual((done.returncode, done.lines[-1]), (0, "ALL OK"), done.text)
                want = {n: ("mmcblk0", f, c) for n, (f, c) in w.expected_ranges().items()}
                if size > end:
                    want["gap-tail.raw"] = ("mmcblk0", end, size - end)
                want.update({f"boot{i}.raw": (f"mmcblk0boot{i}", 0, boot) for i in (0, 1)})
                folder = self.cwd / "raw-method-b"
                self.assertEqual({p.name for p in folder.iterdir()}, set(want) | {"SHA256SUMS"})
                for name, (source, first, count) in want.items():
                    with open(device / source, "rb") as f:
                        f.seek(first * 512)
                        real = f.read(count * 512)
                    self.assertEqual(len(real), count * 512)
                    self.assertTrue((folder / name).read_bytes() == real, f"{name} holds the wrong bytes")
                check = subprocess.run(["sha256sum", "-c", "--quiet", "SHA256SUMS"], cwd=folder)
                self.assertEqual(check.returncode, 0)
                listed = {x.split()[1] for x in (folder / "SHA256SUMS").read_text().splitlines()}
                self.assertEqual(listed, set(want))
                self.assertTrue(all(call["batch"] for call in self.sent(device)))
                shutil.rmtree(folder)

    def test_existing_folder_is_left_alone(self):
        folder = self.cwd / "raw-method-b"
        folder.mkdir()
        (folder / "reserved.raw").write_text("the only copy")
        self.assertStopped(self.capture())
        self.assertEqual([p.name for p in folder.iterdir()], ["reserved.raw"])
        self.assertEqual((folder / "reserved.raw").read_text(), "the only copy")
        self.assertEqual(self.sent(self.device), [])

    def test_bad_reads_stop_at_that_file(self):
        first = {"device": "mmcblk0", "skip": 0}
        reserved = {"device": "mmcblk0", "skip": 73728, "offset": 20000}  # in the key area
        cases = [
            ({**first, "read": "first", "kind": "fail"}, None),
            ({**first, "read": "first", "kind": "drop"}, None),
            ({**first, "read": "second", "kind": "drop"}, None),
            ({**first, "read": "second", "kind": "fail"}, "user-start.raw BAD"),
            ({**first, "read": "first", "kind": "short"}, "user-start.raw BAD"),
            ({**first, "read": "both", "kind": "short"}, "user-start.raw BAD"),
            ({**reserved, "read": "second", "kind": "flip"}, "reserved.raw BAD"),
            ({**reserved, "read": "first", "kind": "flip"}, "reserved.raw BAD"),
        ]
        for fault, message in cases:
            with self.subTest(fault):
                done = self.capture(fault)
                self.assertStopped(done, *([message] if message else []))
                if fault["skip"]:
                    self.assertIn("user-start.raw OK", done.lines)
                last = self.sent(self.device)[-1]["command"]
                self.assertIn(f" skip={fault['skip']} ", last, "it went on after the failure")
                self.assertFalse((self.cwd / "raw-method-b/SHA256SUMS").exists())
                shutil.rmtree(self.cwd / "raw-method-b")

    def test_device_smaller_than_stated(self):
        """Boot partitions of 2 MiB with 8192 typed in: dd succeeds and returns too little."""
        done = self.capture(boot=8192)
        self.assertStopped(done, "boot0.raw BAD")

    def test_impossible_numbers_stop_before_anything_is_read(self):
        for values in ({"boot": 2048}, {"size": self.end - 1}):
            with self.subTest(values):
                self.assertStopped(self.capture(**values))
                self.assertEqual(self.sent(self.device), [])
                self.assertEqual(list(self.cwd.iterdir()), [])

    def test_placeholder_left_in(self):
        good = dict(boot=self.boot, end=self.end, size=self.size)
        for left in ([], *[[k] for k in good]):
            values = {k: v for k, v in good.items() if k not in left} if left else {}
            with self.subTest(left or "all"):
                done = self.paste(fill(w.block("capture"), **values), self.device)
                self.assertNotEqual(done.returncode, 0)
                self.assertIn("syntax error", done.text)
                self.assertEqual(self.sent(self.device), [])
                self.assertEqual(list(self.cwd.iterdir()), [])

    def test_new_window_without_port_and_dev(self):
        body = fill(w.block("capture"), boot=self.boot, end=self.end, size=self.size)
        for setup in ("", "port=2222\n", "port=; dev=\n"):
            with self.subTest(setup):
                self.assertStopped(self.paste(body, self.device, setup=setup))
                self.assertEqual(self.sent(self.device), [])
                self.assertEqual(list(self.cwd.iterdir()), [], "a folder left behind blocks the retry")


class SmallBlocks(SmallDevice):
    def test_login(self):
        body = w.block("login").replace("<port>", "2222").replace("<user>@<device>", "user@device")
        self.assertNotIn("<", body)
        done = self.paste(body, self.device, setup="")
        self.assertEqual(done.lines, ["login OK"])
        self.assertEqual((self.device / "copy-id").read_text().split(), ["-p", "2222", "user@device"])
        done = self.paste(body, self.device, {"kind": "login"}, setup="")
        self.assertNotIn("login OK", done.text)

    def test_login_placeholders(self):
        done = self.paste(w.block("login"), self.device, setup="")
        self.assertIn("syntax error", done.text)
        self.assertNotIn("login OK", done.text)

    def test_sizes(self):
        done = self.paste(w.block("sizes"), self.device)
        self.assertEqual(done.returncode, 0, done.text)
        self.assertEqual(done.lines[-4:], [str(self.boot), str(self.boot), str(self.size), "FAKE01"])

    def test_boot_selection_byte(self):
        """The fake answer has 10 at byte 179 and other digits everywhere else."""
        done = self.paste(w.block("ext_csd"), self.device)
        self.assertEqual(done.lines, ["10"])


class Compare(Shell):
    """The block that decides whether the two captures agree."""
    boot, end, size = 8192, w.END_SMALL, w.END_SMALL + 2048

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        device = make_device(cls.root / "device", cls.boot, cls.end, cls.size)
        cls.good = cls.root / "good"
        cls.good.mkdir()
        parts = {n: ("mmcblk0", f, c) for n, (f, c) in w.expected_ranges().items()}
        parts["gap-tail.raw"] = ("mmcblk0", cls.end, cls.size - cls.end)
        parts.update({f"boot{i}.raw": (f"mmcblk0boot{i}", 0, cls.boot) for i in (0, 1)})
        for name, (source, first, count) in parts.items():
            with open(device / source, "rb") as f:
                f.seek(first * 512)
                (cls.good / name).write_bytes(f.read(count * 512))
        sums = subprocess.run(["sha256sum", *sorted(parts)], cwd=cls.good, stdout=subprocess.PIPE, check=True)
        cls.sums = sums.stdout

    def setUp(self):
        super().setUp()
        self.a, self.b = self.cwd / "raw-method-a", self.cwd / "raw-method-b"
        link_tree(self.good, self.a)
        link_tree(self.good, self.b)
        (self.b / "SHA256SUMS").write_bytes(self.sums)

    def compare(self, **values):
        return self.paste(fill(w.block("compare"), **{**dict(boot=self.boot, end=self.end, size=self.size), **values}))

    def assertStopped(self, done, *extra):
        self.assertNotEqual(done.returncode, 0, done.text)
        self.assertEqual(done.lines[-1], "STOP: do not flash", done.text)
        self.assertNotIn("AGREE", done.text)
        for text in extra:
            self.assertIn(text, done.lines)

    def restore(self, *names):
        for folder in (self.a, self.b):
            for name in names:
                (folder / name).unlink(missing_ok=True)
                os.link(self.good / name, folder / name)

    def test_good_run(self):
        done = self.compare()
        self.assertEqual((done.returncode, done.lines[-1]), (0, "BOTH CAPTURES AGREE"), done.text)
        self.assertIn("reserved: key area same", done.lines)
        self.assertNotIn("NOTE", done.text)

    def test_differences_inside_reserved(self):
        """One changed byte at each edge: only the three test patterns are let through."""
        end = w.COUNT["reserved"] * 512
        key, key_end = w.KEY_AREA[0], sum(w.KEY_AREA)
        stops = [0, key - 1, key, key_end - 1, key_end, end - 1]
        for p in w.PATTERNS:
            stops += [p - 1, p + w.PATTERN_LENGTH]
        for offset in stops:
            with self.subTest(offset):
                change(self.a / "reserved.raw", offset)
                done = self.compare()
                self.assertStopped(done)
                self.assertEqual("reserved: partition table same" in done.lines, offset >= key)
                self.assertEqual("reserved: key area same" in done.lines, offset >= key_end)
                self.restore("reserved.raw")
        for p in w.PATTERNS:
            for offset in (p, p + w.PATTERN_LENGTH - 1):
                change(self.a / "reserved.raw", offset)
                done = self.compare()
                self.assertEqual((done.returncode, done.lines[-1]), (0, "BOTH CAPTURES AGREE"), done.text)
                self.assertIn(f"NOTE: test pattern at {p} differs", done.lines)
                self.restore("reserved.raw")

    def test_any_other_difference_stops(self):
        for name in ("user-start.raw", "gap-before-data.raw", "gap-tail.raw", "boot0.raw", "boot1.raw"):
            with self.subTest(name):
                change(self.a / name, -1)
                self.assertStopped(self.compare())
                self.restore(name)

    def test_method_b_changed_since_the_capture(self):
        change(self.b / "gap-before-env.raw", 5)
        change(self.a / "gap-before-env.raw", 5)
        self.assertStopped(self.compare())

    def test_missing_file(self):
        for name in ("reserved.raw", "gap-before-logo.raw", "gap-tail.raw", "boot1.raw"):
            for folders in ((self.a,), (self.b,), (self.a, self.b)):
                with self.subTest(name=name, folders=len(folders)):
                    for folder in folders:
                        (folder / name).unlink()
                    self.assertStopped(self.compare())
                    self.restore(name)

    def test_wrong_size(self):
        short = (self.good / "boot1.raw").read_bytes()[:-512]
        (self.a / "boot1.raw").unlink()
        (self.a / "boot1.raw").write_bytes(short)
        self.assertStopped(self.compare(), "raw-method-a/boot1.raw has the wrong size")

    def test_unexpected_file(self):
        (self.a / "extra.raw").write_bytes(b"x")
        self.assertStopped(self.compare(), "raw-method-a holds unexpected files")
        (self.a / "extra.raw").unlink()
        # A tail that the typed numbers say does not exist.
        self.assertStopped(self.compare(size=self.end), "raw-method-a holds unexpected files")

    def test_placeholder_left_in(self):
        done = self.paste(w.block("compare"))
        self.assertNotEqual(done.returncode, 0)
        self.assertIn("syntax error", done.text)
        self.assertNotIn("AGREE", done.text)


class FirstStage(Shell):
    """The block that settles which area bootloader.dump is a copy of."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.device = make_device(cls.root / "device", 8192, w.END_LARGE, w.END_LARGE)

    def prepare(self, boot, dump_from, same=False):
        folder = self.cwd / "raw-method-b"
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir()
        image = (self.device / "mmcblk0boot1").read_bytes()[:boot * 512]
        # The user area carries the same first stage and different bytes after it.
        start = bytearray(image[:2 << 20] + bytes(1 << 20))
        if not same:
            start[100000] ^= 1
        (folder / "boot0.raw").write_bytes(image)
        (folder / "boot1.raw").write_bytes(image)
        (folder / "user-start.raw").write_bytes(start)
        source = {"boot1": image, "user": bytes(start)}[dump_from]
        self.dump, self.ours = self.cwd / "bootloader.dump", self.cwd / "superbird-boot.bin"
        self.dump.write_bytes(source[512:512 + (2 << 20)])
        self.ours.write_bytes(image[:512 + 65536] + b"our bundle".ljust((2 << 20) - 66048, b"\0"))
        self.boot0, self.user = folder / "boot0.raw", folder / "user-start.raw"

    def check(self, boot):
        body = fill(w.block("first_stage"), boot=boot)
        for old, new in (("<backup>/bootloader.dump", self.dump), ("<our folder>/superbird-boot.bin", self.ours)):
            self.assertEqual(body.count(old), 1)
            body = body.replace(old, str(new))
        return self.paste(body)

    def assertStopped(self, done):
        self.assertNotEqual(done.returncode, 0, done.text)
        self.assertEqual(done.lines[-1], "STOP: do not flash", done.text)
        self.assertNotIn("FIRST STAGE CHECKED", done.text)

    def test_good_runs(self):
        for boot, source, line in ((8192, "boot1", "dump matches boot1"),
                                   (4096, "user", "dump matches the user area")):
            with self.subTest(boot):
                self.prepare(boot, source)
                self.assertEqual((self.dump.stat().st_size, self.ours.stat().st_size), (2097152, 2097152))
                done = self.check(boot)
                self.assertEqual(done.returncode, 0, done.text)
                self.assertTrue(done.lines[-1].startswith("FIRST STAGE CHECKED"), done.text)
                self.assertEqual([x for x in done.lines if x.startswith("dump matches")], [line])
                self.assertIn("first stage in boot0: the same", done.lines)

    def test_all_copies_alike(self):
        """On a 2 MiB part boot1.raw is 512 bytes shorter than the dump needs; still a match."""
        self.prepare(4096, "user", same=True)
        done = self.check(4096)
        self.assertEqual(done.returncode, 0, done.text)
        self.assertEqual([x for x in done.lines if x.startswith("dump matches")],
                         ["dump matches boot1", "dump matches the user area"])

    def test_another_first_stage_stops(self):
        for name in ("dump", "ours"):
            for offset in (0, 65535):
                with self.subTest(name=name, offset=offset):
                    self.prepare(8192, "boot1")
                    change(getattr(self, name), offset + (512 if name == "ours" else 0))
                    self.assertStopped(self.check(8192))

    def test_boot0_differs(self):
        self.prepare(8192, "boot1")
        change(self.boot0, 512)
        done = self.check(8192)
        self.assertEqual(done.returncode, 0, done.text)
        self.assertIn("first stage in boot0: DIFFERENT. Go on only if the boot selection was read as boot1", done.lines)

    def test_boot0_first_stage_edges(self):
        """All 65,536 bytes count, and nothing after them."""
        for offset, same in ((511, True), (512, False), (512 + 65535, False), (512 + 65536, True)):
            with self.subTest(offset):
                self.prepare(8192, "boot1")
                change(self.boot0, offset)
                done = self.check(8192)
                self.assertEqual(done.returncode, 0, done.text)
                self.assertEqual("first stage in boot0: the same" in done.lines, same)

    def test_dump_that_matches_no_area_stops(self):
        for boot, source in ((8192, "boot1"), (4096, "user")):
            for offset in (65536, -1):
                with self.subTest(boot=boot, offset=offset):
                    self.prepare(boot, source)
                    change(self.dump, offset)
                    self.assertStopped(self.check(boot))

    def test_user_area_with_another_first_stage_stops(self):
        """2 MiB part: the dump is the user area, but boot1 differs in the last byte."""
        self.prepare(4096, "user")
        change(self.user, 512 + 65535)
        change(self.dump, 65535)
        self.assertEqual(self.user.read_bytes()[512:512 + (2 << 20)], self.dump.read_bytes())
        self.assertStopped(self.check(4096))

    def test_short_files(self):
        def cut(path, length):
            path.write_bytes(path.read_bytes()[:length])  # prepare() made it, nothing is linked

        for boot, source, name, length in (
            (8192, "boot1", "dump", (2 << 20) - 1), (4096, "user", "dump", (2 << 20) - 1),
            (8192, "boot1", "dump", 65535), (8192, "boot1", "ours", 512 + 65535),
            (4096, "user", "user", 512 + (2 << 20) - 1),
        ):
            with self.subTest(name=name, boot=boot, length=length):
                self.prepare(boot, source)
                cut(getattr(self, name), length)
                self.assertStopped(self.check(boot))
        self.prepare(8192, "boot1")
        cut(self.boot0, 512 + 65535)
        self.assertIn("first stage in boot0: DIFFERENT", self.check(8192).text)

    def test_dump_of_another_length_stops(self):
        """Also when every byte it does have is right, on both part sizes."""
        for boot in w.BOOT_SIZES:
            self.prepare(boot, "user", same=True)
            good = self.dump.read_bytes()
            self.assertEqual(self.check(boot).returncode, 0)
            for data in (b"", good[:-512], good[:-1], good + b"\0", good + good):
                with self.subTest(boot=boot, length=len(data)):
                    self.dump.write_bytes(data)
                    done = self.check(boot)
                    self.assertStopped(done)
                    self.assertEqual(done.lines[0], f"bootloader.dump has the wrong size: {len(data)} bytes, not 2097152")

    def test_missing_files_and_placeholders(self):
        self.prepare(8192, "boot1")
        self.dump.unlink()
        self.assertStopped(self.check(8192))
        self.assertIn("syntax error", self.paste(w.block("first_stage")).text)
        self.assertStopped(self.paste(fill(w.block("first_stage"), boot=8192)))


class Static(unittest.TestCase):
    """What the blocks could do to the device, read without running them."""

    # Every command that may be sent to the device. Anything else fails, whatever it is.
    REMOTE = {
        "login": ["true"],
        "sizes": ['"ls -l /dev/mmcblk*"', '"cat /sys/block/mmcblk0boot0/size"', '"cat /sys/block/mmcblk0boot1/size"',
                  '"cat /sys/block/mmcblk0/size"', '"cat /sys/block/mmcblk0/device/name"'],
        "capture": ['"$1"'],  # inside run(); what run() gets is RUN
        "ext_csd": ["\"sudo -n sh -c 'cat /sys/kernel/debug/mmc*/mmc*/ext_csd'\""],
        "compare": [],
        "first_stage": [],
    }
    RUN = ['"sudo -n dd if=/dev/$2 bs=512 skip=$3 count=$4"',
           '"sudo -n dd if=/dev/$2 bs=512 skip=$3 count=$4 | sha256sum"']
    # Every command word on the PC side, whether its branch is ever taken or not.
    LOCAL = {
        "login": {"ssh-copy-id", "ssh", "echo"},
        "sizes": {"export", "ssh"},
        "capture": {"set", "trap", "[", "echo", ":", "mkdir", "cd", "ssh", "run", "sha256sum", "wc", "exit", "grab"},
        "ext_csd": {"ssh", "cut"},
        "compare": {"set", "trap", "[", "echo", "for", "wc", "exit", "sizes", "cmp", "cd", "sha256sum", "piece", "check"},
        "first_stage": {"set", "trap", "[", "echo", "wc", "exit", "cmp"},
    }
    # Names a block may set. PATH, for one, would change what every word above means.
    NAMES = {
        "login": {"port", "dev"},
        "sizes": set(),
        "capture": {"boot", "end", "size", "there", "here", "bytes"},
        "ext_csd": set(),
        "compare": {"boot", "end", "size", "A", "B", "n", "bytes"},
        "first_stage": {"boot", "dump", "ours", "bytes", "n", "found"},
    }
    # Commands that make, enter or set something: the whole command is fixed.
    WHOLE = {
        "login": {'ssh-copy-id -p "$port" "$dev"'},
        "sizes": {"export MSYS_NO_PATHCONV=1"},
        "capture": {"set -euC -o pipefail", "mkdir raw-method-b", "cd raw-method-b",
                    """trap '[ $? -eq 0 ] || echo "STOPPED: this capture is not usable"' EXIT"""},
        "ext_csd": set(),
        "compare": {"set -eu -o pipefail", 'cd "$B"', 'set -- "$d"/*.raw',
                    """trap '[ $? -eq 0 ] || echo "STOP: do not flash"' EXIT"""},
        "first_stage": {"set -eu", """trap '[ $? -eq 0 ] || echo "STOP: do not flash"' EXIT"""},
    }

    @staticmethod
    def parsed(name):
        body = w.block(name)
        for placeholder in ("<port>", "<user>@<device>", *EDIT.values(), "<backup>", "<our folder>"):
            body = body.replace(placeholder, "1")
        return commands(body)

    def test_the_reader_sees_hidden_commands(self):
        """The checks below are worth what shellwords.py finds, so try it on hard cases."""
        for text, want in (
            ("if false; then rsync a b; fi", ["false", "rsync"]),
            ('x=$(wipefs a) y="$(sgdisk b)"', ["wipefs", "sgdisk"]),
            ('[ 1 ] || (cd a && $s "$dev" b)', ["[", "cd", "$s"]),
            ('f() { "sftp" a; }; f  # cp a b', ['"sftp"', "f"]),
            ("a | cp b c", ["a", "cp"]),
            ("X=1 cp b c", ["cp"]),
            ("while ! cp a b; do c; done", ["cp", "c"]),
        ):
            with self.subTest(text):
                self.assertEqual([c.words[0] for c in commands(text) if c.words], want)
        for text in ("`cp a b`", "cat <<E", "cp a b &", "a >(cp b)", "a 2>b", "c\\p a b"):
            with self.subTest(text), self.assertRaises(ValueError):
                commands(text)

    def test_only_known_commands_on_the_pc(self):
        for name in w.SHELL:
            with self.subTest(name):
                found = self.parsed(name)
                self.assertEqual({c.words[0] for c in found if c.words}, self.LOCAL[name])
                self.assertEqual({a.split("=")[0] for c in found for a in c.assigned}, self.NAMES[name])
                whole = {" ".join(c.words) for c in found
                         if c.words and c.words[0] in ("set", "trap", "mkdir", "cd", "export", "ssh-copy-id")}
                self.assertEqual(whole, self.WHOLE[name])

    def test_only_known_reads_reach_the_device(self):
        for name in w.SHELL:
            with self.subTest(name):
                found = self.parsed(name)
                sent = []
                for command in found:
                    if command.words[:1] == ("ssh",):
                        words = " ".join(command.words[:-1])
                        self.assertRegex(words, r'^ssh -n (-o BatchMode=yes )?-p "\$port" "\$dev"$')
                        sent.append(command.words[-1])
                self.assertEqual(sent, self.REMOTE[name])
                run = [c.words[1:] for c in found if c.words[:1] == ("run",)]
                self.assertEqual(run, [(x,) for x in self.RUN] if name == "capture" else [])

    def test_redirects(self):
        """The one file each copy goes to and the manifest; no device, no other file."""
        got = {name: [r for c in self.parsed(name) for r in c.redirects] for name in w.SHELL}
        want = {name: [] for name in w.SHELL}
        want["capture"] = [(">", '"$1"'), ("<", '"$1"'), (">", "SHA256SUMS")]
        want["compare"] = [("<", '"$d/$1"')]
        want["first_stage"] = [("<", '"$dump"')]
        self.assertEqual(got, want)

    def test_every_dd_reads(self):
        found = [line for _, body in w.fenced_blocks() for line in body.splitlines() if re.search(r"\bdd\b", line)]
        self.assertEqual(len(found), 2)
        for line in found:
            self.assertRegex(line, r"\bdd if=/dev/\S+ bs=512 skip=\S+ count=\S+")
            self.assertNotIn("of=", line)

    def test_stop_switches_are_on(self):
        self.assertIn("\nset -euC -o pipefail\n", w.block("capture"))
        self.assertIn("\nset -eu -o pipefail\n", w.block("compare"))
        self.assertIn("\nset -eu\n", w.block("first_stage"))
        for name in ("capture", "compare", "first_stage"):
            body = w.block(name)
            self.assertTrue(body.startswith("(\n") and body.endswith("\n)\n"), "the brackets protect the window")


if __name__ == "__main__":
    unittest.main()

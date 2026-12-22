"""A small fake root filesystem that looks like the release image's."""
import contextlib
import shutil
import tempfile
import unittest
from pathlib import Path

UNITS = "usr/lib/systemd/system"
ETC_UNITS = "etc/systemd/system"

WANTS = f"{ETC_UNITS}/multi-user.target.wants"
# The USB link needs these three; the release image must mask the others.
LINK_UNITS = ("sidething-usb-ncm.service", "superbird-usb-gadget.service", "systemd-networkd.service")
MASKED_UNITS = ("superbird-usb-role.service", "swupdate.service", "swupdate.socket", "debug-shell.service")

# These two as in the built image, without what does not matter here.
GETTY = """\
[Service]
ExecStart=-/usr/sbin/agetty --noreset --noclear --issue-file=/etc/issue:/run/issue.d --keep-baud 115200,9600 - ${TERM}
ImportCredential=agetty.*
ImportCredential=login.*
"""

EMERGENCY = """\
[Service]
Environment=HOME=/root
ExecStart=-/usr/lib/systemd/systemd-sulogin-shell emergency
"""


class FakeRootfs(unittest.TestCase):
    """A test case with a root filesystem, self.root, that passes the check."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.write("etc/passwd", "root:x:0:0:root:/root:/bin/sh\ndaemon:x:1:1::/:/bin/false\n")
        self.write("etc/shadow", "root:*:15069:0:99999:7:::\ndaemon:*:15069:0:99999:7:::\n")
        self.write("usr/sbin/agetty", "")
        self.write("usr/libexec/sidething-usb-ncm", "#!/bin/sh\n", mode=0o755)
        self.write(f"{UNITS}/serial-getty@.service", GETTY)
        self.write(f"{UNITS}/emergency.service", EMERGENCY)
        for unit in LINK_UNITS:
            self.write(f"{UNITS}/{unit}", "[Service]\n")
            self.link(f"{WANTS}/{unit}", f"/{UNITS}/{unit}")
        for store in ("etc/credstore", "etc/credstore.encrypted", "usr/lib/credstore"):
            (self.root / store).mkdir()
        for unit in MASKED_UNITS:
            self.link(f"{ETC_UNITS}/{unit}", "/dev/null")

    # Tools for changing the tree. Paths are relative to its root.

    def write(self, path, text, mode=0o644):
        """text may also be bytes."""
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(text if isinstance(text, bytes) else text.encode())
        file.chmod(mode)

    def link(self, path, target):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.symlink_to(target)

    def remove(self, path):
        (self.root / path).unlink()

    @contextlib.contextmanager
    def changed(self, path):
        """Take a path out for a while; whatever the test puts there goes again."""
        file, kept = self.root / path, self.root / "kept"
        had_it = file.exists() or file.is_symlink()
        if had_it:
            file.rename(kept)
        try:
            yield
        finally:
            if file.is_dir() and not file.is_symlink():
                shutil.rmtree(file)
            elif file.exists() or file.is_symlink():
                file.unlink()
            if had_it:
                kept.rename(file)

    def add_line(self, path, line):
        with open(self.root / path, "a") as file:
            file.write(line + "\n")

    def getty(self, command):
        self.write(f"{UNITS}/serial-getty@.service", f"[Service]\nExecStart=-{command}\n")

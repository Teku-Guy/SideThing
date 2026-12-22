#!/usr/bin/env python3
"""Smoke test for the images a Yocto build just made. Run it after a build:

    python3 image/tests/check_built_images.py

It checks the table in image/README.md ("Logins"), runs the lock-down check on
files copied out of each .ext4, and looks at the kernel command line and the
contents of the flash zips. It only reads files in the build's deploy folder,
using debugfs (package e2fsprogs) without write access. It never talks to a
device. Give another deploy folder as the only argument if the build is elsewhere.

A pass does not mean "flash the zip as it is": superbird.wic, which is what gets
flashed, is not opened, and "sparse": true is expected because the board layer
builds it that way. See "A known problem with the full zip" in image/README.md.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from layer import DIRS, LOCK_CHECK

DEPLOY = Path(__file__).resolve().parent.parent / "build/tmp/deploy/images/superbird"
UNITS = "/usr/lib/systemd/system"
ETC_UNITS = "/etc/systemd/system"
WANTS = f"{ETC_UNITS}/multi-user.target.wants"

STEPS = [
    {"type": "bulkcmd", "value": "amlmmc key"},
    {"type": "writeBootPartition", "value": {"hwpart": 1, "data": {"filePath": "superbird-boot.bin"}}},
    {"type": "writeBootPartition", "value": {"hwpart": 2, "data": {"filePath": "superbird-boot.bin"}}},
    # README, "A known problem with the full zip as built", is about "sparse".
    {"type": "writeUserArea", "value": {"lba": 0, "data": {"filePath": "superbird.wic"}, "sparse": True}},
]


# Any of these on the kernel command line gives a shell or changes what boots.
# The command line is in the board layer's extlinux.conf, not in our layer.
OPEN_CMDLINE = re.compile(
    r"\b(systemd\.debug_shell|(rd\.)?systemd\.break|(rd\.)?systemd\.unit|systemd\.set_credential\w*"
    r"|systemd\.mask|SYSTEMD_SULOGIN_FORCE)\b|\binit=(?!/sbin/superbird-preinit\s)"
    r"|\s(single|emergency|rescue|[1sS]|-b)(\s|$)")


class RootFs:
    """Read files in an .ext4 without mounting it."""

    def __init__(self, path):
        self.path = path

    def debugfs(self, command):
        result = subprocess.run(["debugfs", "-R", command, str(self.path)],
                                capture_output=True, text=True, errors="replace")
        # debugfs exits 0 whatever happens; its first error line is its version.
        errors = [line for line in result.stderr.splitlines() if not line.startswith("debugfs 1.")]
        return result.stdout, "\n".join(errors)

    def stat(self, path):
        """None if there is no such file, else (type, mode, link target)."""
        out, errors = self.debugfs(f'stat "{path}"')
        if "File not found by ext2_lookup" in errors:
            return None
        match = re.search(r"Type: (\w+)\s+Mode:\s+(\d+)", out)
        if not match:
            sys.exit(f"debugfs cannot read {path} in {self.path}: {errors or out}")
        target = re.search(r'Fast link dest: "(.*)"', out)
        return match.group(1), int(match.group(2), 8), target and target.group(1)

    def exists(self, path):
        return self.stat(path) is not None

    def runs(self, path):
        stat = self.stat(path)
        return stat is not None and stat[0] == "regular" and stat[1] & 0o111 == 0o111

    def links_to(self, path, target):
        stat = self.stat(path)
        return stat is not None and stat[2] == target

    def read(self, path):
        out, errors = self.debugfs(f'cat "{path}"')
        if errors:
            sys.exit(f"debugfs cannot read {path} in {self.path}: {errors}")
        return out

    def lock_check(self):
        """Run the recipe's lock-down check on a copy of the folders it reads."""
        with tempfile.TemporaryDirectory() as temp:
            for path in ("/etc", "/usr/bin", "/usr/sbin", "/usr/libexec", UNITS,
                         "/usr/lib/credstore", "/usr/lib/credstore.encrypted"):
                parent = Path(temp + path).parent
                parent.mkdir(parents=True, exist_ok=True)
                if self.exists(path):
                    # debugfs complains that only root may set owners; not needed.
                    self.debugfs(f'rdump "{path}" "{parent}"')
                    if not Path(temp + path).is_dir():
                        sys.exit(f"debugfs could not copy {path} out of {self.path}")
            return subprocess.run(["sh", str(LOCK_CHECK), temp], env={**os.environ, **DIRS},
                                  capture_output=True, text=True)


def both_images(fs):
    """What the two images have in common."""
    yield "sidething-usb-ncm is enabled", fs.links_to(
        f"{WANTS}/sidething-usb-ncm.service", f"{UNITS}/sidething-usb-ncm.service")
    yield "sidething-usb-ncm unit is there and not replaced", (
        fs.exists(f"{UNITS}/sidething-usb-ncm.service")
        and not fs.exists(f"{ETC_UNITS}/sidething-usb-ncm.service"))
    yield "sidething-usb-ncm script is executable", fs.runs("/usr/libexec/sidething-usb-ncm")
    yield "no update tools (superbird-ota, swupdate-client)", not any(
        fs.exists(f"{folder}/{tool}") for folder in ("/usr/bin", "/usr/sbin")
        for tool in ("superbird-ota", "swupdate-client"))


def release_image(fs, manifest):
    result = fs.lock_check()
    yield f"the lock-down check passes {result.stderr.strip()}".rstrip(), result.returncode == 0
    yield "root is locked", fs.read("/etc/shadow").startswith("root:*:")
    yield "no sshd", not fs.exists("/usr/sbin/sshd")
    yield "no openssh package", "openssh" not in manifest
    yield "no adbd", not fs.exists("/usr/bin/adbd")
    yield "ADB is not switched on", not fs.exists("/etc/usb-debugging-enabled")
    yield "adbd is not started at boot", not fs.exists(f"{WANTS}/android-tools-adbd.service")
    for unit in ("superbird-usb-role.service", "swupdate.service", "swupdate.socket", "debug-shell.service"):
        yield f"{unit} is masked", fs.links_to(f"{ETC_UNITS}/{unit}", "/dev/null")
    yield "serial console asks for a login", "--autologin" not in fs.read(f"{UNITS}/serial-getty@.service")
    yield "no SSH or web advert", not any(
        fs.exists(f"/etc/avahi/services/{name}.service") for name in ("ssh", "http"))
    yield "no SWUpdate socket drop-in", not fs.exists(f"{UNITS}/swupdate.socket.d/10-sidething-root-only.conf")


def dev_image(fs, manifest):
    # Also shows that the check sees the copied files.
    yield "the lock-down check stops this image", (
        "accounts with an empty password: root" in fs.lock_check().stderr)
    yield "root has no password", fs.read("/etc/shadow").startswith("root::")
    yield "sshd is there", fs.runs("/usr/sbin/sshd")
    yield "openssh package", "openssh" in manifest
    yield "adbd is there", fs.runs("/usr/bin/adbd")
    yield "ADB is switched on", fs.exists("/etc/usb-debugging-enabled")
    yield "superbird-usb-role.service is not masked", not fs.exists(f"{ETC_UNITS}/superbird-usb-role.service")
    yield "serial console logs root in", "--autologin root" in fs.read(f"{UNITS}/serial-getty@.service")
    yield "SSH and web adverts", all(
        fs.exists(f"/etc/avahi/services/{name}.service") for name in ("ssh", "http"))
    drop_in = f"{UNITS}/swupdate.socket.d/10-sidething-root-only.conf"
    yield "SWUpdate sockets are for root only", (
        fs.exists(drop_in) and "SocketMode=0600" in fs.read(drop_in))


def flash_zip(path):
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        yield "zip holds exactly the three files", sorted(names) == [
            "meta.json", "superbird-boot.bin", "superbird.wic"]
        steps = json.loads(archive.read("meta.json")).get("steps") if "meta.json" in names else None
    yield "meta.json has exactly the four steps (sparse: true, see README before flashing)", steps == STEPS


def kernel_command_line(path):
    lines = [line for line in path.read_text().splitlines() if line.split()[:1] == ["APPEND"]]
    yield "kernel command line opens no shell", bool(lines) and not any(map(OPEN_CMDLINE.search, lines))


def main():
    deploy = Path(sys.argv[1]) if len(sys.argv) > 1 else DEPLOY
    images = ("sidething-image", "sidething-dev-image")
    needed = [deploy / "extlinux.conf"] + [
        deploy / f"{image}-superbird{end}" for image in images
        for end in (".ext4", ".manifest", "-flashthing.zip")]
    missing = [str(path) for path in needed if not path.exists()]
    if missing:
        sys.exit("missing, build both images first (image/README.md, Build):\n  " + "\n  ".join(missing))
    if not shutil.which("debugfs"):
        sys.exit("debugfs is not installed (package e2fsprogs)")

    failed = 0
    for image, checks in (("sidething-image", release_image), ("sidething-dev-image", dev_image)):
        ext4 = deploy / f"{image}-superbird.ext4"
        fs = RootFs(ext4)
        manifest = (deploy / f"{image}-superbird.manifest").read_text()
        print(f"{image} ({ext4.resolve().name})")
        for part in (checks(fs, manifest), both_images(fs),
                     kernel_command_line(deploy / "extlinux.conf"),
                     flash_zip(deploy / f"{image}-superbird-flashthing.zip")):
            for name, passed in part:
                print(f"  {'ok  ' if passed else 'FAIL'} {name}")
                failed += not passed
    print(f"{failed} failed: do not flash" if failed else
          "all passed. superbird.wic was not opened. Before flashing read image/README.md, Flashing")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

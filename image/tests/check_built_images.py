#!/usr/bin/env python3
"""Smoke test for the images a Yocto build just made. Run it after a build:

    python3 image/tests/check_built_images.py

It checks the table in image/README.md ("Logins") and the contents of the
flash zips. It only reads files in the build's deploy folder, using debugfs
(package e2fsprogs) without write access. It never talks to a device.
Give another deploy folder as the only argument if the build is elsewhere.
"""
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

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
            raise RuntimeError(f"debugfs cannot read {path} in {self.path}: {errors or out}")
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
            raise RuntimeError(f"debugfs cannot read {path} in {self.path}: {errors}")
        return out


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
    yield "root is locked", fs.read("/etc/shadow").startswith("root:*:")
    yield "no sshd", not fs.exists("/usr/sbin/sshd")
    yield "no openssh package", "openssh" not in manifest
    yield "no adbd", not fs.exists("/usr/bin/adbd")
    yield "ADB is not switched on", not fs.exists("/etc/usb-debugging-enabled")
    yield "adbd is not started at boot", not fs.exists(f"{WANTS}/android-tools-adbd.service")
    for unit in ("superbird-usb-role.service", "swupdate.service", "swupdate.socket"):
        yield f"{unit} is masked", fs.links_to(f"{ETC_UNITS}/{unit}", "/dev/null")
    yield "serial console asks for a login", "--autologin" not in fs.read(f"{UNITS}/serial-getty@.service")
    yield "no SSH or web advert", not any(
        fs.exists(f"/etc/avahi/services/{name}.service") for name in ("ssh", "http"))
    yield "no SWUpdate socket drop-in", not fs.exists(f"{UNITS}/swupdate.socket.d/10-sidething-root-only.conf")


def dev_image(fs, manifest):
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
        yield "zip holds exactly the three files", sorted(archive.namelist()) == [
            "meta.json", "superbird-boot.bin", "superbird.wic"]
        meta = json.loads(archive.read("meta.json"))
    yield "meta.json has exactly the four steps", meta["steps"] == STEPS


def main():
    deploy = Path(sys.argv[1]) if len(sys.argv) > 1 else DEPLOY
    failed = 0
    for image, checks in (("sidething-image", release_image), ("sidething-dev-image", dev_image)):
        ext4 = deploy / f"{image}-superbird.ext4"
        if not ext4.exists():
            sys.exit(f"{ext4} is missing: build the images first (image/README.md, Build)")
        fs = RootFs(ext4)
        manifest = (deploy / f"{image}-superbird.manifest").read_text()
        print(f"{image} ({ext4.resolve().name})")
        for part in (checks(fs, manifest), both_images(fs),
                     flash_zip(deploy / f"{image}-superbird-flashthing.zip")):
            for name, passed in part:
                print(f"  {'ok  ' if passed else 'FAIL'} {name}")
                failed += not passed
    print(f"{failed} failed" if failed else "all passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

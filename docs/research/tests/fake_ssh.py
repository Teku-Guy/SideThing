"""Stands in for `ssh` in the tests. Never opens a connection.

Answers only the exact read commands the document uses, from files in $FAKE_DEV. Anything
else is logged and refused with status 99, so a changed command cannot pass unnoticed.

$FAKE_FAULT (JSON) breaks one read: "device" and "skip" pick it, "read" is "first" (the
copy), "second" (the hash) or "both", "kind" is:
  fail   dd dies halfway on the device
  drop   the connection is lost halfway
  short  one sector too few, and dd still reports success
  flip   one byte differs, at "offset"
"""

import hashlib
import json
import os
import re
import sys
from pathlib import Path

DEV = Path(os.environ["FAKE_DEV"])
FAULT = json.loads(os.environ.get("FAKE_FAULT", "{}"))


def refuse(why):
    sys.stderr.write(f"fake ssh: {why}\n")
    sys.exit(99)


args = sys.argv[1:]
no_stdin = batch = False
port = None
while args and args[0].startswith("-"):
    option = args.pop(0)
    if option == "-n":
        no_stdin = True
    elif option == "-p":
        port = args.pop(0)
    elif option == "-o" and args[0] == "BatchMode=yes":
        batch = bool(args.pop(0))
    else:
        refuse(f"unexpected option {option}")
if len(args) != 2:
    refuse(f"expected a target and one command, got {args}")
target, command = args
with open(DEV / "log", "a") as log:
    log.write(json.dumps({"command": command, "batch": batch}) + "\n")
if not no_stdin:
    sys.stdin.read()  # what the real one does: it swallows the rest of the paste
if (port, target) != ("2222", "user@device"):
    refuse(f"wrong port or target: {port} {target}")

ANSWERS = {
    "true": "",
    "ls -l /dev/mmcblk*": "/dev/mmcblk0\n/dev/mmcblk0boot0\n/dev/mmcblk0boot1\n",
    "cat /sys/block/mmcblk0/device/name": "FAKE01\n",
    # As read on the owner's unit: byte 179 is 00. Other digits everywhere else.
    "sudo -n cat /sys/kernel/debug/emmc/emmc:0001/ext_csd": "ab" * 179 + "00" + "cd" * 332 + "\n",
}
for name in ("mmcblk0", "mmcblk0boot0", "mmcblk0boot1"):
    if command == f"cat /sys/block/{name}/size":
        print((DEV / name).stat().st_size // 512)
        sys.exit(0)
if command in ANSWERS:
    if FAULT.get("kind") == "login":
        sys.exit(255)
    sys.stdout.write(ANSWERS[command])
    sys.exit(0)

dd = re.fullmatch(r"sudo -n dd if=/dev/(mmcblk0(?:boot[01])?) bs=512 skip=(\d+) count=(\d+)( \| sha256sum)?", command)
if not dd:
    refuse(f"not a command the document may send: {command}")
device, skip, count, hashing = dd[1], int(dd[2]), int(dd[3]), bool(dd[4])
with open(DEV / device, "rb") as source:
    source.seek(skip * 512)
    data = source.read(count * 512)  # past the end this comes back short, like dd

status = 0
if (FAULT.get("device"), FAULT.get("skip")) == (device, skip) and \
        FAULT["read"] in ("both", "second" if hashing else "first"):
    kind = FAULT["kind"]
    if kind == "short":
        data = data[:-512]
    elif kind == "flip":
        at = FAULT["offset"]
        data = data[:at] + bytes([data[at] ^ 1]) + data[at + 1:]
    elif kind == "drop":
        if not hashing:
            sys.stdout.buffer.write(data[:len(data) // 2])
        sys.stdout.flush()
        sys.exit(255)
    elif kind == "fail":
        data, status = data[:len(data) // 2], 1
if hashing:
    # The device's shell reports the status of sha256sum, not of dd.
    print(hashlib.sha256(data).hexdigest() + "  -")
else:
    sys.stdout.buffer.write(data)
    sys.stdout.flush()
    sys.exit(status)

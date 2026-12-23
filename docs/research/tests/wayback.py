"""Shared by the tests: the stock layout, and ways to take pieces out of the document."""

import re
from pathlib import Path

TESTS = Path(__file__).resolve().parent
DOC = TESTS.parent / "yocto-way-back.md"
TEXT = DOC.read_text(encoding="utf-8")
SECTOR = 512

# The stock partition table: name, first sector, number of sectors. Typed from
#   https://github.com/JoeyEamigh/flashthing
#   commit 80146130826532482d703d8f351fb2aede0bf54a, lib/src/partitions.rs, lines 21-111
# (that file says "offset in bytes", but its values are sectors: `mmc read` counts in
# sectors, and `reserved` is at 36 MiB = 73728 * 512). test_links.py compares this list
# with that file when CHECK_LINKS=1. Never edit it to make a test pass.
STOCK = [
    ("bootloader", 0, 4096),
    ("reserved", 73728, 131072),
    ("cache", 221184, 0),
    ("env", 237568, 16384),
    ("fip_a", 270336, 8192),
    ("fip_b", 294912, 8192),
    ("logo", 319488, 16384),
    ("dtbo_a", 352256, 8192),
    ("dtbo_b", 376832, 8192),
    ("vbmeta_a", 401408, 2048),
    ("vbmeta_b", 419840, 2048),
    ("boot_a", 438272, 32768),
    ("boot_b", 487424, 32768),
    ("system_a", 536576, 1056856),
    ("system_b", 1609816, 1056856),
    ("misc", 2683056, 16384),
    ("settings", 2715824, 524288),
    ("data", 3256496, 4476752),
]
DATA_SMALL = 4378448  # `size_alt`: some devices have a smaller data partition
START = {name: start for name, start, _ in STOCK}
COUNT = {name: count for name, _, count in STOCK}
END_LARGE = START["data"] + COUNT["data"]
END_SMALL = START["data"] + DATA_SMALL
BOOT_SIZES = (4096, 8192)

# Inside `reserved`, in bytes (the document's own claims, section 1).
KEY_AREA = (16384, 262144)  # offset, length
PATTERNS = (3 << 20, 6 << 20, 7 << 20)
PATTERN_LENGTH = 128 << 10


def expected_ranges():
    """{file: (first sector, sectors)} for every raw user-area file of fixed size.

    Worked out from STOCK only: the stretch before `reserved`, `reserved`, and every hole
    between two partitions. `bootloader` lies inside the first stretch. `cache` has size
    0, so it does not split the hole it sits in."""
    ranges = {
        "user-start.raw": (0, START["reserved"]),
        "reserved.raw": (START["reserved"], COUNT["reserved"]),
    }
    end = START["reserved"] + COUNT["reserved"]
    for name, start, count in STOCK:
        if start < end or count == 0:
            continue
        if start > end:
            ranges[f"gap-before-{name}.raw"] = (end, start - end)
        end = start + count
    return ranges


def number(text):
    text = text.strip().strip("`")
    return int(text, 16) if text.startswith("0x") else int(text.replace(",", ""))


def fenced_blocks(text=TEXT):
    """[(language, body)] with the fence's own indent taken off, as a reader copies it."""
    found, fence = [], None
    for line in text.splitlines():
        match = re.match(r"^( *)(`{3,}|~{3,})\s*(\S*)\s*$", line)
        if fence is None and match:
            fence, body = match.groups(), []
        elif fence is not None and match and match[2] == fence[1] and not match[3]:
            found.append((fence[2], "\n".join(body) + "\n"))
            fence = None
        elif fence is not None:
            indent = len(fence[0])
            if line[:indent].strip():
                raise AssertionError(f"line sticks out of an indented code block: {line!r}")
            body.append(line[indent:])
    if fence is not None:
        raise AssertionError("a code block is never closed")
    return found


def without_fences(text=TEXT):
    return re.sub(r"(?ms)^( *)(`{3,}|~{3,}).*?^\1\2 *$", "", text)


# Each code block is known by a line only it has. A block that matches none, or two, fails
# test_rules.py: a new block has to be listed here and get its own tests.
MARKERS = {
    "login": "ssh-copy-id -p",
    "sizes": "cat /sys/block/mmcblk0/size",
    "capture": "mkdir raw-method-b",
    "ext_csd": "/sys/kernel/debug/",
    "method_a": "mmc read 0x13000000",
    "compare": 'echo "BOTH CAPTURES AGREE"',
    "first_stage": 'echo "FIRST STAGE CHECKED',
    "ramboot": "fip-tool ramboot",
    "restore": '"steps"',
}
SHELL = ("login", "sizes", "capture", "ext_csd", "compare", "first_stage")


def block(name):
    hits = [body for _, body in fenced_blocks() if MARKERS[name] in body]
    if len(hits) != 1:
        raise AssertionError(f"expected one {name!r} code block, found {len(hits)}")
    return hits[0]


def table(*header):
    """The rows of the one table that has exactly this header."""
    lines = TEXT.splitlines()
    want = "| " + " | ".join(header) + " |"
    hits = [i for i, line in enumerate(lines) if line.strip() == want]
    if len(hits) != 1:
        raise AssertionError(f"expected one table {want!r}, found {len(hits)}")
    rows = []
    for line in lines[hits[0] + 2:]:
        if not line.strip().startswith("|"):
            break
        rows.append([cell.strip() for cell in line.strip().strip("|").split("|")])
    return rows


def grab_lines():
    """[(file, device, first sector, sectors)] of the capture block, as written."""
    return re.findall(r"(?m)^(?:if .*; then )?grab (\S+) (\S+) (\S+) (\$\(\(.*?\)\)|\S+?)(?:; fi)?$",
                      block("capture"))


def flat(text=TEXT):
    """One line, so that a claim can be found wherever the text wraps."""
    return re.sub(r"\s+", " ", text)

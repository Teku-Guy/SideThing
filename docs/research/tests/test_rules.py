"""Rules that hold for the whole document."""

import re
import unittest
from collections import Counter

import wayback as w

PROSE = w.without_fences()


def paragraphs():
    """(paragraph, its code spans). A list item or a table row counts as its own paragraph."""
    for piece in re.split(r"\n\s*\n|\n(?=\s*(?:[-*]|\d+\.) )|\n(?=\|)", PROSE):
        piece = w.flat(piece).strip()
        yield piece, re.findall(r"`([^`]+)`", piece)


def bare():
    """The prose with code spans and link targets taken out."""
    return re.sub(r"\]\([^)]*\)|`[^`]*`", " ", w.flat(PROSE))


# Words that write, erase, copy over or send, wherever they stand in a span.
RISKY = re.compile(
    r"\b(?:dd|of=|tee|cp|mv|rm|truncate|shred|rsync|scp|sftp|wipefs|sgdisk|sfdisk|fdisk|parted|blkdiscard|mkfs\w*|"
    r"mmc (?:write|erase|read/write|rpmb|bootbus|partconf)|amlmmc (?!key$)\S+|\w*erase|store|fw_\w+|\w*setenv|"
    r"saveenv|env save|efuse\w*|write_protect|ext_csd|sudo|eval|sh -c|bash -c)(?![\w-])|/dev/")
# How often each such span may stand in the prose. One more, or one less, needs a look:
# is the text still only describing it, or telling the reader to run it?
RISKY_SPANS = {
    "&efuse": 1,
    "/dev/mmcblk*": 1,
    "amlmmc ext_csd 1 179": 1,
    "amlmmc ext_csd <dev> <byte> <value>": 1,
    "amlmmc part 1": 2,
    "amlmmc write_protect ... permanent": 1,
    "dd": 3,
    "efuse": 1,
    "efuse write": 1,
    "env save": 1,
    "ext_csd": 1,
    'flashthing-cli --bulkcmd "amlmmc part 1"': 1,
    "head -c <bytes> /dev/zero > zero-data.bin": 1,
    "mmc erase": 5,
    "mmc read/write": 1,
    "mmc write": 4,
    "mv raw-method-b raw-method-b-failed": 1,
    "of=": 1,
    "sgdisk -e": 1,
    "sm efusewrite": 2,
    "store": 1,
    "sudo": 2,
    "sudo -n": 1,
    "upload store bootloader normal 0x200000": 1,
}
FLAG = re.compile(r"(?<![\w-])(?:--(?:unbrick|fastboot|console|stock|sparse|bulkcmd)(?![\w-])|-[fs](?!\w))")
# The paragraphs that may name a flag of flashthing-cli, and which. All warn or describe.
FLAGS = [
    ("7. **`flashthing-cli` gives weak signals.**", ["-f", "--unbrick"]),
    ("13. A person flashes, with the full path to the checked folder and no flags: never `--unbrick`,",
     ["--unbrick", "-f", "--fastboot", "--console", "-s", "--stock", "--sparse"]),
    ("- `flashthing` refuses `reserved` too", ["--bulkcmd"]),
    ("| `flashthing-cli --stock <dump folder>` in burn mode |", ["--stock"]),
    ("| `flashthing-cli --unbrick` in burn mode |", ["--unbrick"]),
    ("- **Why the name-based routes fail first.** `--stock`", ["--stock"]),
    ("- **Transport.** `flashthing-cli <path>` with no flags uses burn mode.", ["-f", "--fastboot", "--console"]),
    ("- **Wrong target.**", ["-s", "-f"]),
    ("- **Exit status.**", ["--bulkcmd"]),
    ("- **`--unbrick` overrides everything.**", ["--unbrick", "--bulkcmd", "--fastboot"]),
    ("- Send it nothing. Before plugging in, close every program", ["--fastboot", "--console"]),
    ("| D | Does `flashthing-cli` work", ["--bulkcmd"]),
    ("| J | Does the burn-mode program see a partition table", ["--bulkcmd"]),
]


class Rules(unittest.TestCase):
    def test_every_code_block_is_known(self):
        bodies = [body for _, body in w.fenced_blocks()]
        for body in bodies:
            hits = [n for n, marker in w.MARKERS.items() if marker in body]
            self.assertEqual(len(hits), 1, f"list this block in wayback.MARKERS and test it:\n{body}")
        self.assertEqual(len(bodies), len(w.MARKERS))

    def test_no_code_block_flashes(self):
        for _, body in w.fenced_blocks():
            self.assertNotRegex(body, r"(?i)fastboot|flashthing|--unbrick|--console|(?<!\S)-f\b")

    def test_no_code_hides_from_these_tests(self):
        """Markdown has other ways to write code than fences and single backticks."""
        self.assertNotRegex(PROSE, r"``|~~~", "a fence or double backtick that was not understood")
        self.assertNotRegex(PROSE, r"(?i)<(?:pre|code|kbd|samp|tt|script)\b")
        self.assertNotIn("\t", w.TEXT)
        before = ""
        for line in w.TEXT.splitlines():
            if not before.strip() or re.match(r" {0,3}(?:#|```|\|)", before):
                self.assertNotRegex(line, r"^ {4,}\S", "an indented code block: use a fence")
            before = line
        for text, _ in paragraphs():
            self.assertEqual(text.count("`") % 2, 0, f"a backtick has no partner: {text}")

    def test_risky_commands_in_the_text(self):
        found = Counter(s for _, spans in paragraphs() for s in spans if RISKY.search(s))
        self.assertEqual(dict(found), RISKY_SPANS)
        self.assertNotRegex(bare(), r"\bof=|/dev/|\bmmc (?:write|erase)|\bdd if=")

    def test_fastboot_commands_only_in_warnings(self):
        """AGENTS.md rule 3. The two commands the text has to name, each beside its warning."""
        warning = re.compile(r"rule 3|bricked|devices in the original report|`fastboot flashing unlock` warning")
        seen = 0
        for text, spans in paragraphs():
            for span in spans:
                if re.search(r"(?i)(?<!--)fastboot", span):
                    seen += 1
                    self.assertIn(span, ("fastboot flashing unlock", "fastboot 0"))
                    self.assertRegex(text, warning)
        self.assertEqual(seen, 5)
        self.assertNotRegex(bare(), r"(?i)\bfastboot (?:\d|flash|erase|boot\b|oem|reboot|getvar|set|continue|-)")

    def test_flashthing_examples(self):
        """A command to follow is `flashthing-cli <full path to ...>`, with no flags."""
        described = {
            # Names, not commands.
            "flashthing-cli": "",
            "flashthing-cli-windows-x86_64.exe": "SHA-256",
            "cargo install flashthing-cli": "Prefer one of two pinned routes",
            # Routes of other people, in the comparison table of section 2.
            "flashthing-cli --stock <dump folder>": "| `flashthing-cli --stock <dump folder>` in burn mode |",
            "flashthing-cli --unbrick": "but **not for us**",
            # Checks D and J: one device command, no archive, no storage write.
            'flashthing-cli --bulkcmd "echo check-d"': "| D |",
            'flashthing-cli --bulkcmd "amlmmc part 1"': "| J |",
            # How the tool behaves, section 4.
            "flashthing-cli <path>": "with no flags uses burn mode",
        }
        good, seen = [], set()
        for text, spans in paragraphs():
            for span in spans:
                if "flashthing-cli" not in span.lower():
                    continue
                if span.startswith("flashthing-cli <full path"):
                    good.append(span)
                    continue
                self.assertIn(span, described)
                self.assertIn(described[span], text)
                seen.add(span)
        self.assertEqual(good, [f"flashthing-cli <full path to the {x}>"
                                for x in ("extracted folder", "restore folder", "archive copy")])
        self.assertEqual(seen, set(described), "drop the entries the document no longer has")

    def test_flags_are_named_only_where_known(self):
        """Also catches a flag in backticks of its own, away from the command."""
        found = [(text, [f for s in spans for f in FLAG.findall(s)]) for text, spans in paragraphs()]
        found = [(text, flags) for text, flags in found if flags]
        self.assertEqual(len(found), len(FLAGS), [text[:80] for text, _ in found])
        for (text, flags), (start, want) in zip(found, FLAGS):
            self.assertTrue(text.startswith(start), text[:120])
            self.assertEqual(list(dict.fromkeys(flags)), want)
        self.assertNotRegex(bare(), r"(?<![\w-])(?:--[a-z]|-[a-z](?![\w-]))")

    def test_round_trip_legs_use_no_flags(self):
        for row in w.table("Leg", "Route", "Tool", "Files and where they come from", "Status"):
            self.assertNotRegex(row[1], r"flashthing-cli[^`]* -")
            self.assertNotRegex(row[1], r"--(?:unbrick|fastboot|console|stock|sparse|bulkcmd)(?![\w-])")

    def test_relative_links_resolve(self):
        links = [x for x in re.findall(r"\]\(([^)\s]+)\)", PROSE) if not re.match(r"[a-z]+:", x)]
        self.assertGreater(len(links), 0)
        headings = {re.sub(r"[^\w\- ]", "", h.lower()).replace(" ", "-")
                    for h in re.findall(r"(?m)^#+ (.+)$", PROSE)}
        for link in links:
            path, _, anchor = link.partition("#")
            with self.subTest(link):
                if path:
                    self.assertTrue((w.DOC.parent / path).exists())
                elif anchor:
                    self.assertIn(anchor, headings)

    def test_nothing_private(self):
        private = {
            "email address": r"[\w.+-]+@[\w-]+\.\w+",
            "Windows user folder": r"(?i)[a-z]:[\\/]+users\b",
            "home folder": r"/(?:home|Users)/\w+|/c/Users",
            "IPv4 address": r"(?<![\w.])\d{1,3}(?:\.\d{1,3}){3}(?![\w.])",
            "MAC address": r"(?i)\b[\da-f]{2}(?::[\da-f]{2}){5}\b",
        }
        for path in [w.DOC, *w.TESTS.glob("*.md")]:
            text = path.read_text(encoding="utf-8")
            for what, pattern in private.items():
                with self.subTest(what, file=path.name):
                    self.assertEqual(re.findall(pattern, text), [])


if __name__ == "__main__":
    unittest.main()

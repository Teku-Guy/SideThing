"""Rules that hold for the whole document."""

import re
import unittest

import wayback as w

PROSE = w.without_fences()


def paragraphs():
    """(paragraph, its code spans). A table row counts as a paragraph of its own."""
    for part in re.split(r"\n\s*\n", PROSE):
        for piece in (part.splitlines() if part.lstrip().startswith("|") else [part]):
            piece = w.flat(piece)
            yield piece, re.findall(r"`([^`]+)`", piece)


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

    def test_fastboot_commands_only_in_warnings(self):
        """AGENTS.md rule 3. The two commands the text has to name, each beside its warning."""
        warning = re.compile(r"rule 3|bricked|devices in the original report|`fastboot flashing unlock` warning")
        seen = 0
        for text, spans in paragraphs():
            for span in spans:
                if re.match(r"fastboot\b", span):
                    seen += 1
                    self.assertIn(span, ("fastboot flashing unlock", "fastboot 0"))
                    self.assertRegex(text, warning)
        self.assertGreater(seen, 0)

    def test_flashthing_examples(self):
        """A command to follow is `flashthing-cli <full path to ...>`, with no flags."""
        described = {
            # Routes of other people, in the comparison table of section 2.
            "flashthing-cli --stock <dump folder>": "| `flashthing-cli --stock <dump folder>` in burn mode |",
            "flashthing-cli --unbrick": "but **not for us**",
            # Checks D and J: one device command, no archive, no storage write.
            'flashthing-cli --bulkcmd "echo check-d"': "| D |",
            'flashthing-cli --bulkcmd "amlmmc part 1"': "| J |",
            # How the tool behaves, section 4.
            "flashthing-cli <path>": "with no flags uses burn mode",
        }
        good, seen = 0, set()
        for text, spans in paragraphs():
            for span in spans:
                if not span.startswith("flashthing-cli "):
                    continue
                if re.fullmatch(r"flashthing-cli <full path to [^<>]+>", span):
                    good += 1
                    continue
                self.assertIn(span, described)
                self.assertIn(described[span], text)
                seen.add(span)
        self.assertGreaterEqual(good, 3)
        self.assertEqual(seen, set(described), "drop the entries the document no longer has")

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

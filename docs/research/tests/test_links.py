"""Links into other repositories, checked online. Off unless CHECK_LINKS=1.

Needs the network and a signed-in `gh` (or GH_TOKEN):

    CHECK_LINKS=1 python3 -m unittest discover -s docs/research/tests -p test_links.py
"""

import os
import re
import subprocess
import unittest
import urllib.parse

import wayback as w

BLOB = re.compile(r"https://github\.com/([^/]+/[^/]+)/blob/([0-9a-f]{40})/([^#]+)(?:#L(\d+)(?:-L(\d+))?)?")
FLASHTHING = "80146130826532482d703d8f351fb2aede0bf54a"


def fetch(repo, commit, path):
    """The file's bytes, or None if GitHub has no such file."""
    url = f"repos/{repo}/contents/{urllib.parse.quote(path)}?ref={commit}"
    done = subprocess.run(["gh", "api", url, "-H", "Accept: application/vnd.github.raw"],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if done.returncode == 0:
        return done.stdout
    if b"404" in done.stderr:
        return None
    raise RuntimeError(f"gh api {url}: {done.stderr.decode(errors='replace')}")


class Pinned(unittest.TestCase):
    def test_file_links_name_a_full_commit(self):
        """Offline: a branch or a short commit can change under the text."""
        links = re.findall(r"https://github\.com/[^/\s]+/[^/\s]+/(?:blob|tree|raw)/[^\s)]+", w.TEXT)
        self.assertGreater(len(links), 0)
        self.assertEqual([x for x in links if not BLOB.fullmatch(x)], [])


@unittest.skipUnless(os.environ.get("CHECK_LINKS") == "1", "set CHECK_LINKS=1 to check links online")
class Online(unittest.TestCase):
    def test_every_linked_line_exists(self):
        files, bad = {}, []
        for link in sorted(set(re.findall(r"https://github\.com/[^\s)]+/blob/[^\s)]+", w.TEXT))):
            repo, commit, path, first, last = BLOB.fullmatch(link).groups()
            key = (repo, commit, urllib.parse.unquote(path))
            if key not in files:
                files[key] = fetch(*key)
            if files[key] is None:
                bad.append(f"no such file: {link}")
            elif int(last or first or 0) > len(files[key].splitlines()) or int(first or 1) > int(last or first or 1):
                bad.append(f"no such lines: {link}")
        self.assertEqual(bad, [])

    def test_stock_table_is_flashthings(self):
        source = fetch("JoeyEamigh/flashthing", FLASHTHING, "lib/src/partitions.rs").decode()
        rows = re.findall(r'insert\("(\w+)", PartitionInfo \{\s*offset: (\d+),\s*size: (\d+),\s*size_alt: (\w+)(?:\((\d+)\))?', source)
        self.assertEqual([(n, int(o), int(s)) for n, o, s, _, _ in rows], w.STOCK)
        self.assertEqual([(n, int(a)) for n, _, _, _, a in rows if a], [("data", w.DATA_SMALL)])


if __name__ == "__main__":
    unittest.main()

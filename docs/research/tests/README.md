# Tests for yocto-way-back.md

They check [the document](../yocto-way-back.md): its sectors, counts and sizes against the
stock partition table, the restore folder's `meta.json`, the shell blocks (run against a
fake device), and which commands the text may name at all. They never touch a device: `ssh` is replaced by
`fake_ssh.py`, which answers only the exact read commands the document uses. Python's
standard library and the usual Linux tools are enough.

From the repo root:

```
python3 -m unittest discover -s docs/research/tests
```

It takes under half a minute. On Windows the shell blocks are skipped; run it in WSL to
include them. CI sets `REQUIRE_SHELL_TESTS=1`, which turns a missing tool into a failure.

The online check fetches every linked file at its commit, and compares the stock partition
table (`STOCK` in `wayback.py`) with flashthing's own source. Without it, that table is only
as right as it was typed. It needs the network and a signed-in `gh`, so it
runs only when asked, and never in CI:

```
CHECK_LINKS=1 python3 -m unittest discover -s docs/research/tests -p test_links.py
```

If a test fails after an edit, go back to the source the document cites before changing
either side. A new code block has to be added to `MARKERS` in `wayback.py`; a new large
number has to follow from the stock layout or be listed, with its reason, in
`test_no_big_number_is_unexplained`.

## What they do not cover

A green run does not mean the way back works. Not tested:

- the real device, the kiosk's kernel, `ssh`, `sudo` and `dd` on it, and pasting by hand
  into a terminal;
- the owner's real capture: one test builds a device in the shape read from the owner's unit
  (2 MiB boot partitions, no tail, a key area and gaps of zeros, another bootloader in
  `boot1`, byte 179 at `00`) and runs every block on it, but no test reads the real files;
- where the chip's ROM reads the first stage from: the tests fix what the document says
  about it, word for word, and cannot know whether it is true;
- flashthing itself: field names were read in its source, but nothing here parses or
  flashes the folder with it;
- the method A script (it does not exist yet), and a gaps folder (the document describes it
  in words, so its `meta.json` would be written by hand);
- whether a linked line says what the text claims; the online check only sees that it exists;
- claims about the hardware or the vendor program, and everything marked `(guess)`;
- small numbers in the running text, such as dates, step numbers, timings and most
  "64 KiB" mentions. Only the sentences quoted in the tests are fixed word for word.

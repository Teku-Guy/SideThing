# Tests for yocto-way-back.md

They check the numbers, the restore folder's `meta.json` and the shell blocks of
[the document](../yocto-way-back.md). They never touch a device: `ssh` is replaced by
`fake_ssh.py`, which answers only the exact read commands the document uses. Python's
standard library and the usual Linux tools are enough.

From the repo root:

```
python3 -m unittest discover -s docs/research/tests
```

It takes under half a minute. On Windows the shell blocks are skipped; run it in WSL to
include them. CI sets `REQUIRE_SHELL_TESTS=1`, which turns a missing tool into a failure.

The link check fetches every linked file at its commit, and compares the stock partition
table in `wayback.py` with flashthing's. It needs the network and a signed-in `gh`, so it
runs only when asked, and never in CI:

```
CHECK_LINKS=1 python3 -m unittest discover -s docs/research/tests -p test_links.py
```

If a test fails after an edit, go back to the source the document cites before changing
either side. A new code block has to be added to `MARKERS` in `wayback.py`; a new large
number has to follow from the stock layout or be listed, with its reason, in
`test_no_big_number_is_unexplained`.

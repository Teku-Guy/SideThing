"""The parts of check_built_images.py that need no built image."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from check_built_images import OPEN_CMDLINE

SCRIPT = Path(__file__).parent / "check_built_images.py"


class CheckBuiltImagesTest(unittest.TestCase):
    def test_missing_files_are_named(self):
        with tempfile.TemporaryDirectory() as deploy:
            (Path(deploy) / "sidething-image-superbird.ext4").touch()
            result = subprocess.run([sys.executable, str(SCRIPT), deploy], capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn("sidething-image-superbird.manifest", result.stderr)
        self.assertIn("sidething-dev-image-superbird.ext4", result.stderr)
        self.assertNotIn("sidething-image-superbird.ext4", result.stderr)
        self.assertNotIn("Traceback", result.stderr)

    def test_kernel_command_line(self):
        good = "APPEND root=PARTLABEL=root_a ro rootwait init=/sbin/superbird-preinit console=ttyAML0,115200n8"
        self.assertIsNone(OPEN_CMDLINE.search(good))
        for word in ("systemd.debug_shell", "systemd.debug_shell=1", "systemd.break=pre-mount", "single",
                     "emergency", "systemd.unit=rescue.target", "init=/bin/sh",
                     "systemd.set_credential=agetty.autologin:root"):
            with self.subTest(word):
                self.assertIsNotNone(OPEN_CMDLINE.search(f"{good} {word}"))


if __name__ == "__main__":
    unittest.main()

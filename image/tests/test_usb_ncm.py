"""sidething-usb-ncm, run against a fake gadget in a temp directory.

setUp builds what the board layer leaves at boot with ADB off: a gadget with
both functions linked in, not bound to the USB controller, and one controller.
The kernel's own behaviour is not tested here, only what the script does.
"""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from layer import render

CONTROLLER = "ff400000.usb"

# Stand-ins for commands that would need root or a real kernel, put first in
# PATH. Each one adds a line to the file "calls".
SHIMS = {
    # "mounted" exists while the fake FunctionFS counts as mounted.
    "mountpoint": '[ -e "$SIDETHING_USB_NCM_ROOT/mounted" ]',
    # "busy" makes unmounting fail.
    "umount": '[ ! -e "$SIDETHING_USB_NCM_ROOT/busy" ] && rm "$SIDETHING_USB_NCM_ROOT/mounted"',
    # A function that is mounted or still linked into a config cannot be removed.
    "rmdir": '[ ! -e "$SIDETHING_USB_NCM_ROOT/mounted" ] && '
             '[ ! -L "$SIDETHING_USB_NCM_ROOT/$GADGET/configs/c.1/ffs.adb" ] && exec /bin/rmdir "$@"',
}
GADGET = "sys/kernel/config/usb_gadget/sidething"


class UsbNcmTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "root"
        self.shims = Path(temp.name) / "shims"
        self.script = Path(temp.name) / "sidething-usb-ncm"
        self.script.write_text(render("sidething-usb-ncm.sh.in"))

        self.shims.mkdir()
        for name, body in SHIMS.items():
            shim = self.shims / name
            shim.write_text(f'#!/bin/sh\necho "{name} $*" >> "$SIDETHING_USB_NCM_ROOT/calls"\n{body}\n')
            shim.chmod(0o755)

        self.gadget = self.root / GADGET
        self.udc = self.gadget / "UDC"
        self.adb_function = self.gadget / "functions/ffs.adb"
        self.adb_link = self.gadget / "configs/c.1/ffs.adb"
        self.ncm_link = self.gadget / "configs/c.1/ncm.usb0"
        self.controllers = self.root / "sys/class/udc"

        self.adb_function.mkdir(parents=True)
        (self.gadget / "functions/ncm.usb0").mkdir()
        self.adb_link.parent.mkdir(parents=True)
        self.adb_link.symlink_to(self.adb_function)
        self.ncm_link.symlink_to(self.gadget / "functions/ncm.usb0")
        self.udc.write_text("\n")  # what configfs shows for "not bound"
        (self.controllers / CONTROLLER).mkdir(parents=True)
        (self.root / "mounted").touch()

    def run_script(self):
        return subprocess.run(
            ["sh", str(self.script)], capture_output=True, text=True,
            env={**os.environ, "PATH": f"{self.shims}:{os.environ['PATH']}",
                 "GADGET": GADGET, "SIDETHING_USB_NCM_ROOT": str(self.root)})

    def calls(self):
        log = self.root / "calls"
        return log.read_text().splitlines() if log.exists() else []

    def assert_bound_without_adb(self, result):
        self.assertEqual((result.returncode, result.stderr), (0, ""))
        self.assertIn(f"bound {CONTROLLER} with the network function only", result.stdout)
        self.assertEqual(self.udc.read_text(), CONTROLLER)
        self.assertFalse(self.adb_link.is_symlink())
        self.assertFalse(self.adb_function.exists())
        self.assertTrue(self.ncm_link.is_symlink())

    def test_takes_adb_out_and_binds(self):
        self.assert_bound_without_adb(self.run_script())
        self.assertIn(f"umount {self.root}/dev/usb-ffs/adb", self.calls())

    def test_does_not_unmount_what_is_not_mounted(self):
        (self.root / "mounted").unlink()
        self.assert_bound_without_adb(self.run_script())
        self.assertFalse([call for call in self.calls() if call.startswith("umount")])

    def test_already_bound_without_adb(self):
        self.adb_link.unlink()
        self.adb_function.rmdir()
        self.udc.write_text(CONTROLLER + "\n")
        result = self.run_script()
        self.assertEqual(result.returncode, 0)
        self.assertIn(f"already bound to {CONTROLLER}", result.stdout)
        self.assertEqual(self.udc.read_text(), CONTROLLER + "\n")
        self.assertEqual(self.calls(), [])

    def test_bound_with_adb_is_left_alone(self):
        self.udc.write_text(CONTROLLER + "\n")
        result = self.run_script()
        self.assertEqual(result.returncode, 1)
        self.assertIn("with the ADB function still in it", result.stderr)
        self.assertEqual(self.udc.read_text(), CONTROLLER + "\n")
        self.assertTrue(self.adb_link.is_symlink())
        self.assertTrue(self.adb_function.is_dir())
        self.assertEqual(self.calls(), [])

    def test_no_gadget(self):
        self.gadget.rename(self.root / "gone")
        result = self.run_script()
        self.assertEqual(result.returncode, 1)
        self.assertIn("no gadget at", result.stderr)

    def test_no_controller(self):
        (self.controllers / CONTROLLER).rmdir()
        result = self.run_script()
        self.assertEqual(result.returncode, 1)
        self.assertIn("no USB device controller", result.stderr)
        self.assertEqual(self.udc.read_text(), "\n")

    def test_failed_unmount_stops_the_script(self):
        (self.root / "busy").touch()
        result = self.run_script()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.udc.read_text(), "\n")
        self.assertTrue(self.adb_link.is_symlink())

    @unittest.skipIf(os.geteuid() == 0, "root can write to a read-only file")
    def test_failed_bind(self):
        self.udc.chmod(0o444)
        result = self.run_script()
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("bound", result.stdout)
        self.udc.chmod(0o644)
        self.assert_bound_without_adb(self.run_script())

    def test_second_run_after_a_failed_first_one(self):
        # The controller shows up late: the first run takes ADB out and fails.
        (self.controllers / CONTROLLER).rmdir()
        self.assertEqual(self.run_script().returncode, 1)
        self.assertFalse(self.adb_link.is_symlink())
        (self.controllers / CONTROLLER).mkdir()
        self.assert_bound_without_adb(self.run_script())

    def test_second_run_after_only_the_link_was_removed(self):
        self.adb_link.unlink()
        self.assert_bound_without_adb(self.run_script())

    def test_paths_on_the_device(self):
        # With the test's variable unset the script must use the real paths.
        # "No gadget" stops it before it changes anything.
        if Path("/" + GADGET).exists():
            self.skipTest("this machine has a real gadget of that name")
        env = {k: v for k, v in os.environ.items() if k != "SIDETHING_USB_NCM_ROOT"}
        result = subprocess.run(["sh", str(self.script)], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 1)
        self.assertIn(f"no gadget at /{GADGET}\n", result.stderr)


class UsbNcmUnitTest(unittest.TestCase):
    def test_the_lines_the_link_depends_on(self):
        section, lines = "", set()
        for line in render("sidething-usb-ncm.service.in").splitlines():
            if line.startswith("["):
                section = line
            elif not line.startswith("#"):
                lines.add(section + line)
        for wanted in ("[Unit]Wants=superbird-usb-gadget.service",
                       "[Unit]After=superbird-usb-gadget.service",
                       # The dev image has this file: there adbd binds the gadget.
                       "[Unit]ConditionPathExists=!/etc/usb-debugging-enabled",
                       "[Unit]StartLimitIntervalSec=60",
                       "[Unit]StartLimitBurst=5",
                       "[Service]Type=oneshot",
                       "[Service]RemainAfterExit=yes",
                       "[Service]ExecStart=/usr/libexec/sidething-usb-ncm",
                       "[Service]Restart=on-failure",
                       "[Service]RestartSec=2s",
                       "[Install]WantedBy=multi-user.target"):
            with self.subTest(wanted):
                self.assertIn(wanted, lines)


if __name__ == "__main__":
    unittest.main()

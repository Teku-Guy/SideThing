"""The release image's lock-down check, run on small fake root filesystems.

setUp builds a tree that passes. Each test makes one change and says what the
check must answer. To add a case, copy a test, change the tree, change the text.
"""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from layer import DIRS, LOCK_CHECK

UNITS = "usr/lib/systemd/system"
ETC_UNITS = "etc/systemd/system"
CONSOLE = "a console logs in without a password"

GETTY = """\
[Service]
ExecStart=-/usr/sbin/agetty --noreset --noclear --issue-file=/etc/issue:/run/issue.d --keep-baud 115200,9600 - ${TERM}
ImportCredential=agetty.*
"""


class LockedDownTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.write("etc/passwd", "root:x:0:0:root:/root:/bin/sh\ndaemon:x:1:1::/:/bin/false\n")
        self.write("etc/shadow", "root:*:15069:0:99999:7:::\ndaemon:*:15069:0:99999:7:::\n")
        self.write("usr/sbin/agetty", "")
        self.write("usr/libexec/sidething-usb-ncm", "#!/bin/sh\n", mode=0o755)
        self.write(f"{UNITS}/sidething-usb-ncm.service", "[Service]\n")
        self.write(f"{UNITS}/serial-getty@.service", GETTY)
        self.link(f"{ETC_UNITS}/multi-user.target.wants/sidething-usb-ncm.service",
                  f"/{UNITS}/sidething-usb-ncm.service")
        for unit in ("superbird-usb-role.service", "swupdate.service", "swupdate.socket"):
            self.link(f"{ETC_UNITS}/{unit}", "/dev/null")

    # Tools for changing the tree. Paths are relative to its root.

    def write(self, path, text, mode=0o644):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text)
        file.chmod(mode)

    def link(self, path, target):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.symlink_to(target)

    def remove(self, path):
        (self.root / path).unlink()

    def add_line(self, path, line):
        with open(self.root / path, "a") as file:
            file.write(line + "\n")

    def getty(self, command):
        self.write(f"{UNITS}/serial-getty@.service", f"[Service]\nExecStart=-{command}\n")

    # What the check must say.

    def check(self):
        return subprocess.run(["sh", str(LOCK_CHECK), str(self.root)],
                              env={**os.environ, **DIRS}, capture_output=True, text=True)

    def assert_passes(self):
        result = self.check()
        self.assertEqual((result.returncode, result.stderr), (0, ""))

    def assert_fails(self, message):
        result = self.check()
        self.assertIn(f"sidething-image: {message}", result.stderr)
        self.assertEqual(result.returncode, 1)

    # Trees that must pass.

    def test_good_tree(self):
        self.assert_passes()

    def test_locked_accounts(self):
        self.add_line("etc/shadow", "sshd:!:15069::::::")
        self.add_line("etc/shadow", "old:!$6$salt$hash:15069::::::")
        self.add_line("etc/passwd", "sshd:x:2:2::/:/bin/false")
        self.assert_passes()

    def test_star_in_passwd(self):
        self.add_line("etc/passwd", "nobody:*:65534:65534::/:/bin/false")
        self.assert_passes()

    def test_commented_autologin(self):
        self.write(f"{UNITS}/console-getty.service",
                   "# ExecStart=-/usr/sbin/agetty --autologin root\n"
                   "  ; ExecStart=-/usr/sbin/agetty -a root\n" + GETTY)
        self.assert_passes()

    def test_agetty_with_other_options(self):
        self.getty("/usr/sbin/agetty -8 -L -J --noclear --nohostname -o '-p -- \\\\u' %I $TERM")
        self.assert_passes()

    def test_dash_a_outside_a_getty_line(self):
        self.write(f"{UNITS}/other.service", "[Service]\nExecStart=/usr/bin/mount -a\n")
        self.assert_passes()

    # Accounts.

    def test_no_shadow_file(self):
        self.remove("etc/shadow")
        self.assert_fails("no passwd or shadow file to check")

    def test_empty_password_in_shadow(self):
        self.write("etc/shadow", "root::15069:0:99999:7:::\n")
        self.assert_fails("accounts with an empty password: root")

    def test_empty_password_in_passwd(self):
        self.add_line("etc/passwd", "guest::1000:1000::/:/bin/sh")
        self.assert_fails("accounts with an empty password: guest")

    def test_hash_in_shadow(self):
        self.write("etc/shadow", "root:$6$salt$hash:15069:0:99999:7:::\n")
        self.assert_fails("accounts with a password that works: root")

    def test_hash_in_passwd(self):
        self.write("etc/passwd", "root:$6$salt$hash:0:0:root:/root:/bin/sh\n")
        self.assert_fails("accounts with a password in passwd: root")

    # Servers that give a shell.

    def test_sshd(self):
        self.write("usr/sbin/sshd", "", mode=0o755)
        self.assert_fails("SSH server sshd is installed")

    def test_dropbear(self):
        self.write("usr/sbin/dropbear", "", mode=0o755)
        self.assert_fails("SSH server dropbear is installed")

    def test_sshd_as_an_absolute_link(self):
        # Such a link points nowhere on the build PC but works on the device.
        self.link("usr/sbin/sshd", "/usr/sbin/sshd.only-in-this-tree")
        self.assert_fails("SSH server sshd is installed")

    def test_adbd(self):
        self.write("usr/bin/adbd", "", mode=0o755)
        self.assert_fails("adbd is installed or switched on")

    def test_adbd_as_an_absolute_link(self):
        self.link("usr/bin/adbd", "/usr/bin/adbd.only-in-this-tree")
        self.assert_fails("adbd is installed or switched on")

    def test_usb_debugging_enabled(self):
        self.write("etc/usb-debugging-enabled", "")
        self.assert_fails("adbd is installed or switched on")

    # The USB link, the only way in.

    def test_usb_ncm_unit_missing(self):
        self.remove(f"{UNITS}/sidething-usb-ncm.service")
        self.assert_fails("nothing would bind the USB gadget without adbd")

    def test_usb_ncm_not_enabled(self):
        self.remove(f"{ETC_UNITS}/multi-user.target.wants/sidething-usb-ncm.service")
        self.assert_fails("sidething-usb-ncm.service is not enabled")

    def test_usb_ncm_masked(self):
        self.link(f"{ETC_UNITS}/sidething-usb-ncm.service", "/dev/null")
        self.assert_fails("sidething-usb-ncm.service is masked or replaced")

    def test_usb_ncm_replaced_by_an_empty_file(self):
        self.write(f"{ETC_UNITS}/sidething-usb-ncm.service", "")
        self.assert_fails("sidething-usb-ncm.service is masked or replaced")

    def test_usb_ncm_script_missing(self):
        self.remove("usr/libexec/sidething-usb-ncm")
        self.assert_fails("/usr/libexec/sidething-usb-ncm is missing or not executable")

    def test_usb_ncm_script_not_executable(self):
        (self.root / "usr/libexec/sidething-usb-ncm").chmod(0o644)
        self.assert_fails("/usr/libexec/sidething-usb-ncm is missing or not executable")

    # Units that must be masked.

    def test_usb_role_not_masked(self):
        self.remove(f"{ETC_UNITS}/superbird-usb-role.service")
        self.assert_fails("a saved USB host role could still be applied at boot")

    def test_swupdate_service_not_masked(self):
        self.remove(f"{ETC_UNITS}/swupdate.service")
        self.assert_fails("swupdate.service is not masked")

    def test_swupdate_socket_not_masked(self):
        self.remove(f"{ETC_UNITS}/swupdate.socket")
        self.assert_fails("swupdate.socket is not masked")

    # Consoles that log in by themselves.

    def test_autologin_long_option(self):
        self.getty("/usr/sbin/agetty --autologin root --noclear - ${TERM}")
        self.assert_fails(CONSOLE)

    def test_autologin_shortened_long_option(self):
        self.getty("/usr/sbin/agetty --noclear --auto root - ${TERM}")
        self.assert_fails(CONSOLE)

    def test_autologin_dash_a(self):
        self.getty("/usr/sbin/agetty -a root - ${TERM}")
        self.assert_fails(CONSOLE)

    def test_autologin_dash_a_joined(self):
        self.getty("/usr/sbin/agetty -aroot - ${TERM}")
        self.assert_fails(CONSOLE)

    def test_autologin_dash_a_behind_a_flag(self):
        self.getty("/usr/sbin/agetty -Jaroot - ${TERM}")
        self.assert_fails(CONSOLE)

    def test_autologin_on_a_continued_line(self):
        self.getty("/usr/sbin/agetty --noclear \\\n    --autologin root - ${TERM}")
        self.assert_fails(CONSOLE)

    def test_autologin_after_a_comment_inside_a_continued_line(self):
        # systemd skips the comment and goes on with the command.
        self.getty("/usr/sbin/agetty --noclear \\\n# a comment\n    --autologin root - ${TERM}")
        self.assert_fails(CONSOLE)

    def test_autologin_after_a_comment_ending_in_a_backslash(self):
        # A comment never continues, so the next line counts.
        self.write(f"{UNITS}/serial-getty@.service",
                   "[Service]\n# a comment \\\nExecStart=-/usr/sbin/agetty --autologin root\n")
        self.assert_fails(CONSOLE)

    def test_autologin_in_a_drop_in(self):
        self.write(f"{ETC_UNITS}/serial-getty@.service.d/autologin.conf",
                   "[Service]\nExecStart=\nExecStart=-/usr/sbin/agetty -a root - ${TERM}\n")
        self.assert_fails(CONSOLE)

    def test_autologin_credential(self):
        self.write(f"{ETC_UNITS}/serial-getty@.service.d/credential.conf",
                   "[Service]\nSetCredential=agetty.autologin:root\n")
        self.assert_fails(CONSOLE)


if __name__ == "__main__":
    unittest.main()

"""The release image's lock-down check, run on small fake root filesystems.

FakeRootfs builds a tree that passes. Each test makes one change and says what
the check must answer. To add a case, copy a test, change the tree, change the text.
"""
import os
import subprocess
import unittest

from fake_rootfs import ETC_UNITS, GETTY, LINK_UNITS, UNITS, WANTS, FakeRootfs
from layer import DIRS, LOCK_CHECK

CONSOLE = "a console logs in without a password"
SULOGIN = "emergency or rescue mode gives a shell without a password"


class LockedDownTest(FakeRootfs):
    # What the check must say.

    def check(self):
        # In a UTF-8 locale, as on a build PC: the check must not depend on it.
        return subprocess.run(["sh", str(LOCK_CHECK), str(self.root)], capture_output=True, text=True,
                              env={**os.environ, **DIRS, "LC_ALL": "C.UTF-8"})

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

    def test_login_options_without_f(self):
        self.getty("/usr/sbin/agetty -o '-p -- \\\\u' -f /etc/issue --login-pause --show-issue - ${TERM}")
        self.assert_passes()

    def test_harmless_uses_of_login(self):
        self.write(f"{UNITS}/other.service", "[Unit]\nDescription=Show the login prompt -f\n"
                   "[Service]\nExecStart=/usr/lib/systemd/systemd-logind -f\nExecStop=/usr/bin/login -p\n")
        self.assert_passes()

    def test_harmless_drop_in(self):
        self.write(f"{ETC_UNITS}/avahi-daemon.service.d/x.conf", "[Service]\nNice=1\n")
        self.write(f"{ETC_UNITS}/systemd-timedated.service.d/x.conf", "[Service]\nNice=1\n")
        self.assert_passes()

    # Accounts.

    def test_no_shadow_file(self):
        self.remove("etc/shadow")
        self.assert_fails("no passwd or shadow file to check")

    def test_no_passwd_file(self):
        self.remove("etc/passwd")
        self.assert_fails("no passwd or shadow file to check")

    def test_x_in_shadow(self):
        # Not a lock: only * and ! are.
        self.write("etc/shadow", "root:x:15069:0:99999:7:::\n")
        self.assert_fails("accounts with a password that works: root")

    def test_hash_with_a_star_inside(self):
        self.write("etc/shadow", "root:$6$a*b!c$hash:15069:0:99999:7:::\n")
        self.assert_fails("accounts with a password that works: root")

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

    def test_link_unit_missing(self):
        for unit in LINK_UNITS:
            with self.subTest(unit), self.changed(f"{UNITS}/{unit}"):
                self.assert_fails(f"{unit} is missing, so there would be no USB link")

    def test_link_unit_empty(self):
        for unit in LINK_UNITS:
            with self.subTest(unit), self.changed(f"{UNITS}/{unit}"):
                self.write(f"{UNITS}/{unit}", "")
                self.assert_fails(f"{unit} is missing, so there would be no USB link")

    def test_link_unit_not_enabled(self):
        for unit in LINK_UNITS:
            with self.subTest(unit), self.changed(f"{WANTS}/{unit}"):
                self.assert_fails(f"{unit} is not enabled")

    def test_link_unit_enabled_by_a_file_instead_of_a_link(self):
        for unit in LINK_UNITS:
            with self.subTest(unit), self.changed(f"{WANTS}/{unit}"):
                self.write(f"{WANTS}/{unit}", "[Service]\n")
                self.assert_fails(f"{unit} is not enabled")

    def test_link_unit_masked(self):
        for unit in LINK_UNITS:
            with self.subTest(unit), self.changed(f"{ETC_UNITS}/{unit}"):
                self.link(f"{ETC_UNITS}/{unit}", "/dev/null")
                self.assert_fails(f"{unit} is masked or replaced")

    def test_link_unit_replaced_by_an_empty_file(self):
        for unit in LINK_UNITS:
            with self.subTest(unit), self.changed(f"{ETC_UNITS}/{unit}"):
                self.write(f"{ETC_UNITS}/{unit}", "")
                self.assert_fails(f"{unit} is masked or replaced")

    def test_link_unit_changed_by_a_drop_in(self):
        for folder in ("sidething-usb-ncm.service.d", "sidething-usb-.service.d", "sidething-.service.d",
                       "service.d", "superbird-usb-gadget.service.d", "systemd-networkd.service.d"):
            for tree in (UNITS, ETC_UNITS):
                with self.subTest(folder=folder, tree=tree), self.changed(f"{tree}/{folder}"):
                    self.write(f"{tree}/{folder}/off.conf", "[Unit]\nConditionPathExists=/no\n")
                    self.assert_fails("")
                    self.assertIn(f"is changed by a drop-in in {folder}", self.check().stderr)

    def test_usb_ncm_script_missing(self):
        self.remove("usr/libexec/sidething-usb-ncm")
        self.assert_fails("/usr/libexec/sidething-usb-ncm is missing or not executable")

    def test_usb_ncm_script_not_executable(self):
        (self.root / "usr/libexec/sidething-usb-ncm").chmod(0o644)
        self.assert_fails("/usr/libexec/sidething-usb-ncm is missing or not executable")

    def test_usb_ncm_script_is_a_folder(self):
        self.remove("usr/libexec/sidething-usb-ncm")
        (self.root / "usr/libexec/sidething-usb-ncm").mkdir()
        self.assert_fails("/usr/libexec/sidething-usb-ncm is missing or not executable")

    # Units that must be masked.

    def assert_must_be_masked(self, unit, message):
        path = f"{ETC_UNITS}/{unit}"
        with self.changed(path):
            self.assert_fails(message)
        with self.changed(path):
            self.link(path, f"/{UNITS}/{unit}")
            self.assert_fails(message)

    def test_usb_role_not_masked(self):
        self.assert_must_be_masked("superbird-usb-role.service",
                                   "a saved USB host role could still be applied at boot")

    def test_swupdate_service_not_masked(self):
        self.assert_must_be_masked("swupdate.service", "swupdate.service is not masked")

    def test_swupdate_socket_not_masked(self):
        self.assert_must_be_masked("swupdate.socket", "swupdate.socket is not masked")

    def test_debug_shell_not_masked(self):
        self.assert_must_be_masked("debug-shell.service", "debug-shell.service is not masked")

    # Credentials: files systemd hands to the units that import them.

    def test_credential_files(self):
        for path in ("etc/credstore/agetty.autologin", "etc/credstore.encrypted/tty.serial.ttyAML0.agetty.autologin",
                     "usr/lib/credstore/login.noauth", "usr/lib/credstore.encrypted/agetty.autologin"):
            with self.subTest(path), self.changed(path):
                self.write(path, "root")
                self.assert_fails(f"a credential is installed: /{path}")

    def test_credential_link(self):
        self.link("etc/credstore/agetty.autologin", "/etc/somewhere")
        self.assert_fails("a credential is installed: /etc/credstore/agetty.autologin")

    def test_credential_store_is_a_link(self):
        self.link("usr/lib/credstore.encrypted", "/etc/somewhere")
        self.assert_fails("a credential store is a link: /usr/lib/credstore.encrypted")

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

    def test_autologin_dash_a_behind_every_flag(self):
        # All of agetty's one-letter options that take no value.
        for flag in "8cEhiJmnNpRsUw":
            with self.subTest(flag):
                self.getty(f"/usr/sbin/agetty -{flag}a root - ${{TERM}}")
                self.assert_fails(CONSOLE)

    def test_no_password_options(self):
        for options in ('"-a" root', "'--autologin' root", "-n", "-Jn", "--skip-login", "--skip",
                        "-l /bin/sh", "-Jl /bin/sh", "-l/bin/sh", "--login-program /bin/sh", "--login-prog=/bin/sh",
                        "-o '-f root'", "-o '-p -f root'", '-o "-pf root"', "-o -f", "-Jo '-f root'",
                        "--login-options '-f root'", "--login-options='-p -- -f root'"):
            with self.subTest(options):
                self.getty(f"/usr/sbin/agetty --noclear {options} - ${{TERM}}")
                self.assert_fails(CONSOLE)

    def test_login_without_a_password(self):
        for command in ("/bin/login -f root", "/usr/bin/login.shadow -p -f root", "/bin/login -pf root",
                        "/bin/sh -c 'exec login -f root'", '"/bin/login" -f root', "/bin/login -froot"):
            with self.subTest(command):
                self.getty(command)
                self.assert_fails(CONSOLE)

    def test_login_credential(self):
        self.write(f"{ETC_UNITS}/serial-getty@.service.d/credential.conf",
                   "[Service]\nSetCredential=login.noauth:yes\n")
        self.assert_fails(CONSOLE)

    def test_sulogin_forced(self):
        for line in ("Environment=SYSTEMD_SULOGIN_FORCE=1", 'Environment="SYSTEMD_SULOGIN_FORCE=yes"',
                     "ExecStart=-/sbin/sulogin --force", "ExecStart=-/usr/sbin/sulogin.util-linux -e"):
            for unit in ("emergency", "rescue"):
                with self.subTest(line=line, unit=unit), self.changed(f"{ETC_UNITS}/{unit}.service.d"):
                    self.write(f"{ETC_UNITS}/{unit}.service.d/x.conf", f"[Service]\n{line}\n")
                    self.assert_fails(SULOGIN)

    def test_odd_bytes_do_not_hide_a_line(self):
        # A zero byte makes grep treat the file as binary; 0xff is not UTF-8.
        for name, line in (("zero", b"# \0\nExecStart=-/sbin/agetty -a root"),
                           ("not UTF-8", b"ExecStart=-/sbin/agetty -o '-h \xff -f root'"),
                           ("zero in the line", b"ExecStart=-/sbin/agetty \0 -a root")):
            with self.subTest(name):
                self.write(f"{UNITS}/serial-getty@.service", b"[Service]\n" + line + b"\n")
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

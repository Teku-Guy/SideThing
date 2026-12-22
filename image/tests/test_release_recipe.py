"""sidething-image.bb's own shell functions, run the way BitBake runs them.

test_locked_down.py tests the check script; this tests that the recipe really
runs it and stops the build, and that the recipe's other steps close what the
board layer leaves open.
"""
import re
import subprocess

from fake_rootfs import ETC_UNITS, MASKED_UNITS, UNITS, WANTS, FakeRootfs
from layer import LAYER, expand, logical_lines, shell_functions, variables

RECIPE = LAYER / "recipes-core/images/sidething-image.bb"

# BitBake runs shell functions with "set -e". bbfatal stops the build, bbwarn does not.
BITBAKE = """\
set -e
bbfatal() { echo "FATAL: $*"; exit 1; }
bbwarn() { echo "WARNING: $*"; }
bberror() { echo "ERROR: $*"; }
bbnote() { :; }
"""


class ReleaseRecipeTest(FakeRootfs):
    def run_functions(self, names):
        functions = shell_functions(RECIPE)
        script = BITBAKE
        for name in names:
            script += f"{name}() {{\n{functions[name]}}}\n"
        script = script.replace("${IMAGE_ROOTFS}", str(self.root)) + "\n".join(names)
        return subprocess.run(["sh"], input=script, capture_output=True, text=True)

    def steps(self):
        """What the recipe runs on the root filesystem, in order."""
        [line] = [line for line in logical_lines(RECIPE.read_text())
                  if line.startswith("ROOTFS_POSTPROCESS_COMMAND:append")]
        return re.findall(r"sidething_\w+", line)

    def test_check_lets_a_good_tree_pass(self):
        result = self.run_functions(["sidething_check_locked_down"])
        self.assertEqual((result.returncode, result.stdout, result.stderr), (0, "", ""))

    def test_check_stops_the_build_on_a_bad_tree(self):
        self.write("usr/sbin/sshd", "", mode=0o755)
        result = self.run_functions(["sidething_check_locked_down"])
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, "FATAL: sidething-image: SSH server sshd is installed\n")

    def test_steps_close_what_the_board_layer_leaves_open(self):
        self.write("usr/bin/adbd", "", mode=0o755)
        self.write("etc/usb-debugging-enabled", "")
        self.link(f"{WANTS}/android-tools-adbd.service", f"/{UNITS}/android-tools-adbd.service")
        for name in ("ssh", "http"):
            self.write(f"etc/avahi/services/{name}.service", "")
        for unit in MASKED_UNITS:  # as the board layer has them: enabled
            self.remove(f"{ETC_UNITS}/{unit}")
            self.write(f"{UNITS}/{unit}", "[Service]\n")
            self.link(f"{ETC_UNITS}/some.target.wants/{unit}", f"/{UNITS}/{unit}")
        result = self.run_functions(self.steps())
        self.assertEqual((result.returncode, result.stdout, result.stderr), (0, "", ""))
        for path in (f"{WANTS}/android-tools-adbd.service", "etc/avahi/services/ssh.service",
                     "etc/avahi/services/http.service"):
            self.assertFalse((self.root / path).is_symlink() or (self.root / path).exists(), path)
        self.assertEqual(list((self.root / f"{ETC_UNITS}/some.target.wants").iterdir()), [])

    def test_the_login_features_are_removed(self):
        lines = logical_lines(RECIPE.read_text())
        self.assertIn('IMAGE_FEATURES:remove = "${SIDETHING_OPEN_LOGIN_FEATURES}"', lines)
        removed = expand("${SIDETHING_OPEN_LOGIN_FEATURES}", variables(RECIPE)).split()
        self.assertEqual(set(removed), {
            "ssh-server-openssh", "ssh-server-dropbear", "allow-empty-password",
            "allow-root-login", "empty-root-password", "serial-autologin-root"})

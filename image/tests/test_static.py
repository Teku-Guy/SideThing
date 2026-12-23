"""Checks on the image's source files that need no build.

Most tests loop over every file of a kind, so a new recipe, unit or script is
covered as soon as it exists.
"""
import ipaddress
import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from layer import (DISTRO_CONF, IMAGE, LAYER, LOCK_CHECK, TOKEN, expand, logical_lines,
                   need_tool, read_recipe, recipes, render, template, tracked_files, variables)

KAS_FILES = sorted((IMAGE / "kas").glob("*.yml"))
TEMPLATES = sorted(path.name for path in LAYER.glob("recipes-*/*/files/*.in"))
READMES = [IMAGE / "README.md", LAYER / "README.md"]


def load_yaml(path):
    """Parse YAML with PyYAML or yq, whichever is there; GitHub's runner has yq."""
    try:
        import yaml
    except ImportError:
        need_tool("yq")
        return json.loads(subprocess.run(["yq", "-o=json", ".", str(path)], check=True,
                                         capture_output=True, text=True).stdout)
    return yaml.safe_load(path.read_text())


class KasTest(unittest.TestCase):
    def test_files_parse(self):
        self.assertTrue(KAS_FILES)
        for path in KAS_FILES:
            with self.subTest(path.name):
                self.assertIn("header", load_yaml(path))

    def test_upstream_repos_are_pinned_to_a_full_commit(self):
        repos = [(path.name, name, repo) for path in KAS_FILES
                 for name, repo in load_yaml(path).get("repos", {}).items() if "url" in repo]
        self.assertTrue(repos)
        for path, name, repo in repos:
            with self.subTest(f"{path}: {name}"):
                self.assertRegex(str(repo.get("commit")), r"\A[0-9a-f]{40}\Z")

    def test_every_target_has_an_image_recipe(self):
        targets = load_yaml(IMAGE / "kas/sidething.yml")["target"]
        self.assertTrue(targets)
        for target in targets:
            with self.subTest(target):
                self.assertTrue((LAYER / f"recipes-core/images/{target}.bb").is_file())


class RecipeTest(unittest.TestCase):
    def test_src_uri_files_exist(self):
        for recipe in recipes():
            for line in logical_lines(read_recipe(recipe)):
                if not line.startswith("SRC_URI"):
                    continue
                for name in re.findall(r'file://([^\s;"]+)', line):
                    with self.subTest(recipe=recipe.name, file=name):
                        self.assertTrue((recipe.parent / "files" / name).is_file())

    def test_our_packages_in_the_packagegroups_have_a_recipe(self):
        names = {recipe.stem for recipe in recipes()}
        for group in LAYER.glob("recipes-core/packagegroups/*.bb"):
            text = "\n".join(line for line in logical_lines(group.read_text())
                             if line.startswith("RDEPENDS"))
            for package in re.findall(r'(?<![\w-])sidething-[\w-]+', text):
                with self.subTest(group=group.name, package=package):
                    self.assertIn(package, names)

    def test_every_recipe_has_a_license(self):
        for recipe in recipes():
            with self.subTest(recipe.name):
                self.assertRegex(read_recipe(recipe), r'(?m)^LICENSE = "[^"]+"$')

    def test_recipes_that_make_a_package_have_a_license_checksum(self):
        for recipe in recipes():
            text = read_recipe(recipe)
            if "do_install()" in text or "inherit packagegroup" in text:
                with self.subTest(recipe.name):
                    self.assertRegex(text, r'(?m)^LIC_FILES_CHKSUM = "file://[^"]+;md5=[0-9a-f]{32}"$')

    def test_every_placeholder_is_filled_in(self):
        self.assertTrue(TEMPLATES)
        for name in TEMPLATES:
            with self.subTest(name):
                text = render(name)
                self.assertEqual(TOKEN.findall(text), [])
                _, recipe = template(name)
                # A value like ${TYPO} would end up in the file as an empty string.
                left = [line for line in logical_lines(recipe.read_text()) if f"/{name}" in line]
                values = re.findall(r"s\|@\w+@\|([^|]*)\|g", " ".join(left))
                for value in values:
                    self.assertNotIn("${", expand(value, variables(recipe)))

    def test_gadget_name_has_no_spaces(self):
        # The board layer's scripts use it unquoted, as a directory name.
        text = DISTRO_CONF.read_text()
        [name] = re.findall(r'(?m)^SUPERBIRD_USB_GADGET_NAME = "(.*)"$', text)
        self.assertRegex(name, r"\A[A-Za-z0-9_-]+\Z")


class ReleaseImageTest(unittest.TestCase):
    """The recipe has to really use the script test_locked_down.py tests."""

    def setUp(self):
        self.recipe = LAYER / "recipes-core/images/sidething-image.bb"
        self.lines = logical_lines(self.recipe.read_text())

    def test_the_lock_check_runs_last(self):
        [commands] = [line for line in self.lines if line.startswith("ROOTFS_POSTPROCESS_COMMAND")]
        names = re.findall(r"sidething_\w+", commands)
        self.assertEqual(names[-1], "sidething_check_locked_down")

    def test_every_step_is_tracked(self):
        # Otherwise an edit to a step does not rebuild the root filesystem.
        [commands] = [line for line in self.lines if line.startswith("ROOTFS_POSTPROCESS_COMMAND")]
        [tracked] = [line for line in self.lines if line.startswith("do_rootfs[vardeps]")]
        self.assertEqual(set(re.findall(r"sidething_\w+", commands)),
                         set(re.findall(r"sidething_\w+", tracked)))

    def test_the_lock_check_script_is_tracked(self):
        self.assertIn('do_rootfs[file-checksums] += "${SIDETHING_LOCK_CHECK}:True"', self.lines)
        path = variables(self.recipe)["SIDETHING_LOCK_CHECK"]
        self.assertEqual(Path(path.replace("${THISDIR}", str(self.recipe.parent))), LOCK_CHECK)
        self.assertTrue(LOCK_CHECK.is_file())


class ShellTest(unittest.TestCase):
    def shell_scripts(self):
        """Every shell script, by name, as it runs (templates filled in)."""
        found = {}
        for path in tracked_files():
            if path.name.endswith((".sh", ".sh.in")) or path.read_bytes()[:9] == b"#!/bin/sh":
                found[path.name] = render(path.name) if path.suffix == ".in" else path.read_text()
        self.assertGreaterEqual(len(found), 2)
        return found

    def test_syntax(self):
        for name, text in self.shell_scripts().items():
            with self.subTest(name):
                result = subprocess.run(["sh", "-n"], input=text, capture_output=True, text=True)
                self.assertEqual((result.returncode, result.stderr), (0, ""))

    def test_shellcheck(self):
        need_tool("shellcheck")
        for name, text in self.shell_scripts().items():
            with self.subTest(name):
                result = subprocess.run(["shellcheck", "--shell=sh", "-"], input=text,
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class UnitTest(unittest.TestCase):
    """Our systemd units, read by systemd itself."""

    def setUp(self):
        need_tool("systemd-analyze")
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)

    def complaints(self, unit):
        """What systemd says about our files. It also reports problems of the
        machine the test runs on and board units we only name; those lines do
        not mention our directory or our unit, or say "not found"."""
        result = subprocess.run(["systemd-analyze", "verify", str(self.dir / unit)],
                                capture_output=True, text=True)
        return [line for line in result.stderr.splitlines()
                if (str(self.dir) in line or line.startswith(unit)) and "not found" not in line]

    def test_units(self):
        script = self.dir / "sidething-usb-ncm"
        script.write_text(render("sidething-usb-ncm.sh.in"))
        script.chmod(0o755)
        units = [name for name in TEMPLATES if name.endswith(".service.in")]
        self.assertTrue(units)
        for name in units:
            with self.subTest(name):
                unit = name[:-len(".in")]
                # Commands must exist where the test runs.
                (self.dir / unit).write_text(render(name, libexecdir=str(self.dir)))
                self.assertEqual(self.complaints(unit), [])

    def test_swupdate_socket_drop_in(self):
        (self.dir / "swupdate.service").write_text("[Service]\nExecStart=/bin/true\n")
        (self.dir / "swupdate.socket").write_text("[Socket]\nListenStream=/tmp/sockinstctrl\n")
        (self.dir / "swupdate.socket.d").mkdir()
        # Not copy(): under /mnt/c every file has mode 777, which systemd reports.
        drop_in = self.dir / "swupdate.socket.d/root-only.conf"
        shutil.copyfile(LAYER / "recipes-sidething/sidething-swupdate-socket/files/root-only.conf", drop_in)
        drop_in.chmod(0o644)
        self.assertEqual(self.complaints("swupdate.socket"), [])

    def test_a_wrong_unit_is_noticed(self):
        # The filter in complaints() must not hide real mistakes.
        (self.dir / "bad.service").write_text("[Service]\nRestrat=no\nExecStart=/bin/true\n")
        self.assertTrue(self.complaints("bad.service"))
        (self.dir / "gone.service").write_text("[Service]\nExecStart=/no/such/command\n")
        self.assertTrue(self.complaints("gone.service"))


class ReadmeTest(unittest.TestCase):
    def test_relative_links_resolve(self):
        for readme in READMES:
            links = re.findall(r"\]\(([^)\s]+)\)", readme.read_text())
            relative = [link for link in links if not re.match(r"[a-z]+:|#", link)]
            self.assertTrue(relative)
            for link in relative:
                with self.subTest(readme=readme.name, link=link):
                    self.assertTrue((readme.parent / link.split("#")[0]).exists())


class PrivateDetailsTest(unittest.TestCase):
    """This repo is public: see "Keep private details out" in CLAUDE.md."""

    EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
    # Not email: systemd unit instances and the device's own mDNS name.
    NOT_EMAIL = re.compile(r"\.(service|socket|mount|conf)$|^root@sidething\.local$")
    HOME = re.compile(r"[A-Za-z]:\\+Users\b|/[a-z]/Users/\w|/home/\w", re.I)
    MAC = re.compile(r"\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b", re.I)
    IPV4 = re.compile(r"(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?!\w|\.\d)")
    ALLOWED_NETWORKS = [ipaddress.ip_network(net) for net in (
        "0.0.0.0/32", "127.0.0.0/8", "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24")]

    def private_strings(self, text):
        found = [m for m in self.EMAIL.findall(text) if not self.NOT_EMAIL.search(m)]
        found += self.HOME.findall(text)
        found += [m for m in self.MAC.findall(text) if m != "00:00:00:00:00:00"]
        for match in self.IPV4.findall(text):
            try:
                address = ipaddress.ip_address(match)
            except ValueError:
                continue  # a number above 255: not an address
            if not any(address in network for network in self.ALLOWED_NETWORKS):
                found.append(match)
        return found

    def test_no_private_details_in_the_image_folder(self):
        for path in tracked_files():
            with self.subTest(str(path.relative_to(IMAGE))):
                self.assertEqual(self.private_strings(path.read_text(errors="replace")), [])

    def test_the_patterns_work(self):
        # Put together here so that this file does not contain them itself.
        for parts in (("someone", "@", "example.com"), ("C:", "\\Users", "\\x"), ("/ho", "me/x/"),
                      ("10.", "1.2.3"), ("a1:b2:c3", ":d4:e5:f6")):
            with self.subTest("".join(parts)):
                self.assertTrue(self.private_strings("see " + "".join(parts) + " for more"))
        for text in ("127.0.0.1", "192.0.2.7", "version 1.2.3", "fsck@data.service", "/home/<name>/"):
            with self.subTest(text):
                self.assertEqual(self.private_strings(f"see {text}."), [])


if __name__ == "__main__":
    unittest.main()

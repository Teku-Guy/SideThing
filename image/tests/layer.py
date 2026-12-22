"""What the image tests share: where things are, and how to read our recipes.

This is not a BitBake parser. It reads the simple `NAME = "value"` lines and
`sed -e 's|@X@|value|g'` calls that our own recipes use.
"""
import os
import re
import shutil
import subprocess
import unittest
from pathlib import Path

IMAGE = Path(__file__).resolve().parent.parent
LAYER = IMAGE / "meta-sidething"
DISTRO_CONF = LAYER / "conf/distro/sidething.conf"
LOCK_CHECK = LAYER / "recipes-core/images/files/sidething-check-locked-down.sh"

# BitBake's values for the directory variables our recipes use.
DIRS = {
    "bindir": "/usr/bin",
    "sbindir": "/usr/sbin",
    "sysconfdir": "/etc",
    "datadir": "/usr/share",
    "libexecdir": "/usr/libexec",
    "localstatedir": "/var",
    "systemd_system_unitdir": "/usr/lib/systemd/system",
}

TOKEN = re.compile(r"@[A-Z_]+@")
ASSIGNMENT = re.compile(r'^([\w:${}]+)\s*(\?\?=|\?=|\+=|=)\s*"(.*)"$')


def need_tool(name):
    """Skip the test if a tool is missing, except in CI, where that is a failure."""
    if shutil.which(name):
        return
    message = f"{name} is not installed"
    if os.environ.get("IMAGE_TESTS_REQUIRE_TOOLS"):
        raise AssertionError(f"{message}, and IMAGE_TESTS_REQUIRE_TOOLS is set")
    raise unittest.SkipTest(f"{message}: CI runs this check")


def tracked_files():
    """Every file under image/ that git knows or would add; no build output."""
    names = subprocess.run(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        cwd=IMAGE, check=True, capture_output=True, text=True).stdout
    return [IMAGE / name for name in names.split("\0") if name and (IMAGE / name).is_file()]


def recipes():
    return sorted(LAYER.glob("recipes-*/*/*.bb"))


def read_recipe(path):
    """A recipe's text with its `require`d files put in place."""
    def include(match):
        return read_recipe(path.parent / match.group(1))
    return re.sub(r"^require (\S+\.inc)$", include, path.read_text(), flags=re.M)


def logical_lines(text):
    """Lines without comments, with backslash continuations joined."""
    text = re.sub(r"^\s*#.*\n", "", text, flags=re.M)
    return re.sub(r"\\\n", " ", text).splitlines()


def variables(recipe):
    """The variables of the distro and one recipe, as unexpanded strings."""
    values = dict(DIRS)
    for text in (DISTRO_CONF.read_text(), read_recipe(recipe)):
        for line in logical_lines(text):
            match = ASSIGNMENT.match(line)
            if not match:
                continue
            name, operator, value = match.groups()
            if operator == "+=":
                values[name] = values.get(name, "") + " " + value
            elif operator == "=" or name not in values:
                values[name] = value
    return values


def expand(text, values):
    """Put the known ${NAME}s in; leave the unknown ones as they are."""
    while True:
        new = re.sub(r"\$\{(\w+)\}", lambda m: values.get(m.group(1), m.group(0)), text)
        if new == text:
            return text
        text = new


def shell_functions(recipe):
    """The shell functions of a recipe, {name: body}, with BitBake's variables in place."""
    found = re.findall(r"^(\w+)\(\) \{\n(.*?)^\}$", recipe.read_text(), flags=re.M | re.S)
    return {name: expand(body, {**variables(recipe), "THISDIR": str(recipe.parent)})
            for name, body in found}


def template(name):
    """Find one of our .in files and the recipe that installs it."""
    [path] = LAYER.glob(f"recipes-*/*/files/{name}")
    [recipe] = path.parent.parent.glob("*.bb")
    return path, recipe


def render(name, **overrides):
    """An .in file as its recipe installs it. An override replaces a DIRS value."""
    path, recipe = template(name)
    values = {**variables(recipe), **overrides}
    commands = [line for line in logical_lines(recipe.read_text())
                if line.split()[:1] == ["sed"] and f"/{name}" in line]
    text = path.read_text()
    for command in commands:
        for token, value in re.findall(r"s\|(@\w+@)\|([^|]*)\|g", command):
            text = text.replace(token, expand(value, values))
    return text

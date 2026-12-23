"""make_restore_folder.py: the folder it builds, every refusal, and what --check rejects."""

import json
import os
import re
import shutil
import unittest

import fixtures
from fixtures import B, ToolTestCase, run, world

import make_restore_folder as tool
import superbird_layout as layout
from test_layout import SPEC_PATH, SPEC_TABLE

# Copied character for character from docs/research/yocto-way-back.md, section 6,
# "The restore folder for (e1)". The tool must write exactly this, plus one line end.
SPEC_E1_META = """{
  "metadataVersion": 2,
  "name": "restore-owner-raw-areas",
  "version": "1",
  "description": "Put back the start of the user area, reserved, env, boot0 and boot1 from the owner's copies",
  "steps": [
    { "type": "writeUserArea", "value": { "lba": 0, "data": { "filePath": "user-start.raw" } } },
    { "type": "writeUserArea", "value": { "lba": 73728, "data": { "filePath": "reserved.raw" } } },
    { "type": "writeUserArea", "value": { "lba": 237568, "data": { "filePath": "env.dump" } } },
    { "type": "writeBootPartition", "value": { "hwpart": 1, "data": { "filePath": "boot0.raw" } } },
    { "type": "writeBootPartition", "value": { "hwpart": 2, "data": { "filePath": "boot1.raw" } } }
  ]
}
"""

E1_FILES = ["user-start.raw", "reserved.raw", "env.dump", "boot0.raw", "boot1.raw"]


class MakeCase(ToolTestCase):
    source_args = {}

    def setUp(self):
        super().setUp()
        self.source = world(**self.source_args)
        self.a, self.b = self.pair(self.source)
        self.env = self.write("env.dump", self.source.env)
        self.out = self.path("restore")

    def build_args(self, **change):
        args = {
            "capture": self.b, "out": self.out, "--cross-check": self.a, "--env-dump": self.env,
            "--env-dump-sha256": layout.sha256_file(self.env),
            "--boot-sectors": self.source.spec.boot_sectors, "--user-sectors": self.source.spec.user_sectors,
            "--end-sectors": self.source.spec.end_sectors,
        }  # fmt: skip
        args.update(change)
        argv = [args.pop("capture"), args.pop("out")]
        for key, value in args.items():
            if value is not None:
                argv += [key, value] if not isinstance(value, list) else [x for v in value for x in (key, v)]
        return [a for a in argv if a is not None]

    def build(self, **change):
        return run(tool, self.build_args(**change))

    def assertBuilt(self, result):
        status, out = result
        self.assertEqual(status, 0, out)
        self.assertIn("Built.", out)
        return out

    def assertRefused(self, result, *needles):
        status, out = result
        self.assertEqual(status, 1, out)
        self.assertIn("REFUSED: nothing was built", out)
        self.assertNotIn("Built.", out)
        self.assertFalse(os.path.lexists(self.out), "a refusal must leave nothing behind")
        for needle in needles:
            self.assertIn(needle, out)

    def check(self, boot=None, extra=()):
        return run(tool, ["--check", self.out, "--boot-sectors", boot or self.source.spec.boot_sectors] + list(extra))

    def assertCheckFails(self, result, *needles):
        self.assertStop(result, "STOP: do not use this folder", *needles)
        self.assertNotIn(" -> ", result[1])  # no summary of steps for a folder that failed

    def meta(self):
        return json.loads(fixtures.read(os.path.join(self.out, "meta.json")).decode())

    def set_meta(self, meta, rehash=True):
        text = meta if isinstance(meta, str) else json.dumps(meta, indent=2) + "\n"
        fixtures.rewrite(os.path.join(self.out, "meta.json"), text.encode())
        if rehash:
            fixtures.rehash(self.out)


class BuildTest(MakeCase):
    def test_meta_json_is_the_specification_text_byte_for_byte(self):
        self.assertBuilt(self.build())
        self.assertEqual(fixtures.read(os.path.join(self.out, "meta.json")), SPEC_E1_META.encode("utf-8"))

    def test_folder_holds_the_five_files_meta_and_manifest_and_nothing_else(self):
        self.assertBuilt(self.build())
        self.assertEqual(sorted(os.listdir(self.out)), sorted(E1_FILES + ["meta.json", "SHA256SUMS"]))
        for name in E1_FILES:
            want = self.source.env if name == "env.dump" else self.source.files[name]
            self.assertEqual(fixtures.read(os.path.join(self.out, name)), want, name)
        manifest = layout.read_manifest(self.out)
        self.assertEqual(sorted(manifest), sorted(E1_FILES + ["meta.json"]))
        for name, digest in manifest.items():
            self.assertEqual(digest, layout.sha256_file(os.path.join(self.out, name)))

    def test_files_are_copies_not_links(self):
        self.assertBuilt(self.build())
        fixtures_before = fixtures.read(os.path.join(self.b, "boot1.raw"))
        with open(os.path.join(self.out, "boot1.raw"), "r+b") as handle:
            handle.write(b"\x55")
        self.assertEqual(fixtures.read(os.path.join(self.b, "boot1.raw")), fixtures_before)

    def test_a_copy_that_differs_from_its_source_is_refused(self):
        real = tool.shutil.copyfile

        def bad_copy(source, target):
            real(source, target)
            if target.endswith("reserved.raw"):
                with open(target, "r+b") as handle:
                    handle.write(b"\x55")

        tool.shutil.copyfile = bad_copy
        self.addCleanup(setattr, tool.shutil, "copyfile", real)
        status, out = self.build()
        self.assertEqual(status, 1, out)
        self.assertIn("reserved.raw changed while it was copied", out)
        self.assertFalse(os.path.exists(self.out))

    def test_build_says_the_first_stage_check_is_a_separate_step(self):
        out = self.assertBuilt(self.build())
        self.assertIn("The first-stage check", out)
        self.assertIn("is a separate step and was NOT run here", out)

    def test_build_prints_what_each_step_writes(self):
        out = self.assertBuilt(self.build())
        self.assertIn("step 1: writeUserArea user-start.raw -> user area, sectors 0 to 73727 (73728 sectors, 36.00 MiB)", out)
        self.assertIn("step 5: writeBootPartition boot1.raw -> boot1 (hwpart 2), sectors 0 to 4095 (4096 sectors, 2.00 MiB)", out)

    def test_the_first_capture_is_the_one_copied(self):
        self.change(self.a, "reserved.raw", B(6144))  # a test pattern: the two captures now differ
        self.assertBuilt(self.build(**{"--accept": "test-pattern"}))
        self.assertEqual(fixtures.read(os.path.join(self.out, "reserved.raw")), self.source.files["reserved.raw"])
        self.assertEqual(self.check(extra=["--capture", self.b])[0], 0)
        self.assertCheckFails(self.check(extra=["--capture", self.a]), "reserved.raw does not have the hash recorded for it")


class FourMibTest(MakeCase):
    source_args = {"boot": 8192, "tail": 24}

    def test_four_mib_boot_files(self):
        out = self.assertBuilt(self.build())
        self.assertEqual(fixtures.read(os.path.join(self.out, "meta.json")), SPEC_E1_META.encode("utf-8"))
        self.assertEqual(os.path.getsize(os.path.join(self.out, "boot0.raw")), B(8192))
        self.assertIn("boot0.raw -> boot0 (hwpart 1), sectors 0 to 8191 (8192 sectors, 4.00 MiB)", out)
        self.assertEqual(self.check()[0], 0)
        self.assertCheckFails(self.check(boot=4096), "boot0.raw is %d bytes, expected %d" % (B(8192), B(4096)))


class DeviceShapedTest(MakeCase):
    """A unit shaped like the one device read so far: boot1 holds another bootloader than boot0,
    the key area is zeros, and there is no tail gap. See fixtures.World, shape "read"."""

    source_args = {"shape": "read"}
    accept = {"--accept": "blank-key-area"}

    def swap(self, folder):
        boot0, boot1 = os.path.join(folder, "boot0.raw"), os.path.join(folder, "boot1.raw")
        os.rename(boot0, boot0 + ".x")
        os.rename(boot1, boot0)
        os.rename(boot0 + ".x", boot1)

    def test_the_empty_key_area_is_the_only_thing_to_accept(self):
        self.assertRefused(self.build(), "not accepted (--accept blank-key-area was not given)")
        out = self.assertBuilt(self.build(**self.accept))
        self.assertIn("RECORDED: %s: boot0 and boot1 DIFFER" % self.b, out)

    def test_each_boot_file_goes_back_to_its_own_partition_unchanged(self):
        self.assertNotEqual(self.source.files["boot0.raw"], self.source.files["boot1.raw"])
        out = self.assertBuilt(self.build(**self.accept))
        self.assertEqual(fixtures.read(os.path.join(self.out, "meta.json")), SPEC_E1_META.encode("utf-8"))
        for name in E1_FILES:
            want = self.source.env if name == "env.dump" else self.source.files[name]
            self.assertEqual(fixtures.read(os.path.join(self.out, name)), want, name)
        steps = {s["value"]["data"]["filePath"]: s["value"].get("hwpart") for s in self.meta()["steps"]}
        self.assertEqual((steps["boot0.raw"], steps["boot1.raw"]), (1, 2))
        hashes = layout.read_manifest(self.out)
        self.assertIn("writeBootPartition boot0.raw -> boot0 (hwpart 1), sectors 0 to 4095 (4096 sectors, 2.00 MiB), sha256 " + hashes["boot0.raw"], out)
        self.assertIn("writeBootPartition boot1.raw -> boot1 (hwpart 2), sectors 0 to 4095 (4096 sectors, 2.00 MiB), sha256 " + hashes["boot1.raw"], out)
        self.assertEqual(hashes["boot0.raw"], layout.sha256_file(os.path.join(self.b, "boot0.raw")))
        self.assertEqual(hashes["boot1.raw"], layout.sha256_file(os.path.join(self.b, "boot1.raw")))
        status, out = self.check(extra=["--capture", self.b, "--env-dump-sha256", layout.sha256_file(self.env)])
        self.assertEqual(status, 0, out)
        self.assertIn("boot0.raw and boot1.raw hold DIFFERENT bytes: each goes back to its own partition and to no other.", out)
        self.assertIn("the raw files carry the hashes recorded in", out)
        self.assertNotIn("WARNING", out)

    def test_a_blank_boot1_needs_the_owners_word(self):
        for folder in (self.a, self.b):
            fixtures.put(os.path.join(folder, "boot1.raw"), B(1), b"\0" * B(4095))
            fixtures.rehash(folder)
        self.assertRefused(self.build(**self.accept), "not accepted (--accept boot1-suspect was not given)", "one repeated byte")
        self.assertBuilt(self.build(**{"--accept": ["blank-key-area", "boot1-suspect"]}))

    def test_a_boot1_with_another_info_sector_needs_the_owners_word(self):
        for folder in (self.a, self.b):
            fixtures.poke(os.path.join(folder, "boot1.raw"), 3)
            fixtures.rehash(folder)
        self.assertRefused(self.build(**self.accept), "not accepted (--accept boot1-suspect was not given)", "the info sector) differs")
        self.assertBuilt(self.build(**{"--accept": ["blank-key-area", "boot1-suspect"]}))

    def test_boot_files_swapped_in_the_restore_folder(self):
        self.assertBuilt(self.build(**self.accept))
        self.swap(self.out)
        self.assertCheckFails(self.check(), "boot0.raw does not match its hash", "boot1.raw does not match its hash")
        # with the manifest rewritten to match, only the capture's recorded hashes can tell
        fixtures.rehash(self.out)
        status, out = self.check()
        self.assertEqual(status, 0, out)
        self.assertIn("WARNING: without --capture this check CANNOT tell whether boot0.raw and boot1.raw were swapped.", out)
        self.assertIn("were NOT compared with the hashes recorded in a capture", out)
        self.assertCheckFails(
            self.check(extra=["--capture", self.b]),
            "boot0.raw does not have the hash recorded for it",
            "boot1.raw does not have the hash recorded for it",
        )

    def test_boot_steps_swapped_in_meta_json(self):
        self.assertBuilt(self.build(**self.accept))
        swapped = SPEC_E1_META.replace('"hwpart": 1', '"hwpart": 9').replace('"hwpart": 2', '"hwpart": 1').replace('"hwpart": 9', '"hwpart": 2')
        self.set_meta(swapped)
        self.assertCheckFails(self.check(), "step 4: boot0.raw hwpart is 2, it must be 1", "step 5: boot1.raw hwpart is 1, it must be 2")
        renamed = SPEC_E1_META.replace("boot0.raw", "bootX.raw").replace("boot1.raw", "boot0.raw").replace("bootX.raw", "boot1.raw")
        self.set_meta(renamed)
        self.assertCheckFails(self.check(), "(steps reordered or changed)")

    def test_boot_files_swapped_in_one_capture_are_refused_at_build(self):
        self.swap(self.b)
        self.assertRefused(self.build(**self.accept), "boot0.raw does not match its hash", "boot1.raw does not match its hash")
        fixtures.rehash(self.b)
        self.assertRefused(self.build(**self.accept), "boot0.raw: first stage (64 KiB):", "boot1.raw: signed bundle and the rest:")

    def test_one_boot_file_copied_over_the_other_is_refused(self):
        self.assertBuilt(self.build(**self.accept))
        shutil.copyfile(os.path.join(self.out, "boot0.raw"), os.path.join(self.out, "boot1.raw"))
        fixtures.rehash(self.out)
        status, out = self.check()
        self.assertIn("boot0.raw and boot1.raw hold the same bytes", out)
        self.assertCheckFails(self.check(extra=["--capture", self.b]), "boot1.raw does not have the hash recorded for it")

    def test_no_tail_gap_in_the_summary_or_the_gaps_folder(self):
        gaps = self.path("restore-gaps")
        out = self.assertBuilt(self.build(**dict(self.accept, **{"--gaps-out": gaps})))
        self.assertNotIn("gap-tail", out)
        self.assertIn("step 15: writeUserArea gap-before-data.raw -> user area, sectors 3240112 to 3256495 (16384 sectors, 8.00 MiB)", out)
        self.assertNotIn("step 16", out)
        self.assertEqual(len([n for n in os.listdir(gaps) if n.startswith("gap-")]), 15)
        sizes = ["--user-sectors", self.source.spec.user_sectors, "--end-sectors", self.source.spec.end_sectors]
        status, out = run(tool, ["--check-gaps", gaps] + sizes)
        self.assertEqual(status, 0, out)
        self.assertEqual(out.count(" -> user area"), 15)
        self.assertNotIn("gap-tail", out)
        # the same folder is not the gaps folder of a device with a tail
        status, out = run(tool, ["--check-gaps", gaps, "--user-sectors", self.source.spec.user_sectors + 8, "--end-sectors", self.source.spec.end_sectors])
        self.assertEqual(status, 1, out)
        self.assertIn("gap-tail.raw is missing", out)


class RefusalTest(MakeCase):
    def test_output_path_that_exists(self):
        os.mkdir(self.out)
        status, out = self.build()
        self.assertEqual(status, 1, out)
        self.assertIn("exists already", out)
        self.assertEqual(os.listdir(self.out), [])
        os.rmdir(self.out)
        self.write("restore", b"")
        self.assertEqual(self.build()[0], 1)

    def test_output_path_with_no_parent(self):
        self.assertRefused(self.build(out=self.path("no", "restore")), "does not exist")

    def test_output_inside_a_capture(self):
        for folder in (self.a, self.b):
            self.assertRefused(self.build(out=os.path.join(folder, "restore")), "inside the capture folder")

    def test_incomplete_capture(self):
        os.remove(os.path.join(self.b, "gap-before-misc.raw"))
        self.assertRefused(self.build(), "gap-before-misc.raw is missing")

    def test_capture_without_a_manifest(self):
        os.remove(os.path.join(self.b, "SHA256SUMS"))
        self.assertRefused(self.build(), "cannot be verified")

    def test_capture_that_does_not_match_its_hashes(self):
        for folder in (self.a, self.b):
            fixtures.poke(os.path.join(folder, "boot1.raw"), 9)
        fixtures.rehash(self.a)
        self.assertRefused(self.build(), "boot1.raw does not match its hash")

    def test_capture_with_a_wrong_size(self):
        path = os.path.join(self.b, "reserved.raw")
        fixtures.rewrite(path, fixtures.read(path) + b"\0")
        fixtures.rehash(self.b)
        self.assertRefused(self.build(), "reserved.raw is %d bytes" % (B(131072) + 1))

    def test_boot_files_that_do_not_match_the_recorded_partition_size(self):
        self.assertRefused(self.build(**{"--boot-sectors": 8192}), "boot0.raw is %d bytes, expected %d" % (B(4096), B(8192)))

    def test_numbers_that_cannot_be_right(self):
        self.assertRefused(self.build(**{"--boot-sectors": 4000}), "must be 4096 or 8192")
        self.assertRefused(self.build(**{"--user-sectors": 100}), "ends before data does")

    def test_no_second_capture(self):
        status, out = self.build(**{"--cross-check": None})
        self.assertEqual(status, 2, out)
        self.assertFalse(os.path.exists(self.out))
        self.assertRefused(self.build(**{"--cross-check": self.b}), "same folder")

    def test_captures_that_disagree(self):
        self.change(self.a, "reserved.raw", B(32))
        self.assertRefused(self.build(), "key area")

    def test_explained_differences_need_the_owners_word(self):
        self.change(self.a, "reserved.raw", B(6144))
        self.assertRefused(self.build(), "not accepted (--accept test-pattern was not given)")
        self.assertRefused(self.build(**{"--accept": "blank-key-area"}), "not accepted (--accept test-pattern")
        self.assertBuilt(self.build(**{"--accept": "test-pattern"}))

    def test_one_acceptance_does_not_cover_another_finding(self):
        self.change(self.a, "reserved.raw", B(6144))
        for folder in (self.a, self.b):
            fixtures.put(os.path.join(folder, "reserved.raw"), B(32), b"\0" * B(512))
            fixtures.rehash(folder)
        self.assertRefused(self.build(**{"--accept": "test-pattern"}), "--accept blank-key-area was not given")
        self.assertBuilt(self.build(**{"--accept": ["test-pattern", "blank-key-area"]}))

    def test_boot_partitions_that_differ_need_no_acceptance(self):
        self.change([self.a, self.b], "boot1.raw", B(500))
        result = self.build()
        self.assertBuilt(result)
        self.assertIn("RECORDED: %s: boot0 and boot1 DIFFER" % self.b, result[1])
        status, out = self.build(**{"--accept": "boot-copies-differ"})
        self.assertEqual(status, 2, out)

    def test_env_dump_of_the_wrong_size(self):
        self.write("env.dump", self.source.env[:-1])
        self.assertRefused(self.build(**{"--env-dump-sha256": layout.sha256_file(self.env)}), "env.dump is %d bytes, the env partition is %d" % (B(16384) - 1, B(16384)))

    def test_env_dump_with_the_wrong_hash(self):
        self.assertRefused(self.build(**{"--env-dump-sha256": "0" * 64}), "does not have the hash given")

    def test_env_dump_that_is_missing(self):
        self.assertRefused(self.build(**{"--env-dump": self.path("none")}), "is not a file")

    def test_env_hash_may_be_upper_case(self):
        self.assertBuilt(self.build(**{"--env-dump-sha256": layout.sha256_file(self.env).upper()}))

    def test_command_line_mistakes_exit_2(self):
        for drop in ("--env-dump", "--env-dump-sha256", "--boot-sectors", "--user-sectors", "--end-sectors"):
            status, out = self.build(**{drop: None})
            self.assertEqual(status, 2, out)
        self.assertEqual(self.build(out=None)[0], 2)
        self.assertEqual(run(tool, self.build_args() + ["--check", self.out])[0], 2)
        self.assertEqual(run(tool, self.build_args() + ["--capture", self.b])[0], 2)
        self.assertEqual(run(tool, ["--check", self.out])[0], 2)
        self.assertEqual(run(tool, ["--check-gaps", self.out, "--user-sectors", 1])[0], 2)
        self.assertEqual(run(tool, ["--check-gaps", self.out, "--capture", self.b, "--user-sectors", 1, "--end-sectors", 1])[0], 2)
        self.assertEqual(run(tool, ["--check", self.out, "--check-gaps", self.out, "--boot-sectors", 4096])[0], 2)
        self.assertFalse(os.path.exists(self.out))


class GapsTest(MakeCase):
    source_args = {"tail": 24}

    def setUp(self):
        super().setUp()
        self.gaps = self.path("restore-gaps")
        self.sizes = ["--user-sectors", self.source.spec.user_sectors, "--end-sectors", self.source.spec.end_sectors]

    def check_gaps(self):
        return run(tool, ["--check-gaps", self.gaps] + self.sizes)

    def test_gaps_folder(self):
        out = self.assertBuilt(self.build(**{"--gaps-out": self.gaps}))
        meta = json.loads(fixtures.read(os.path.join(self.gaps, "meta.json")).decode())
        self.assertEqual(sorted(meta), ["description", "metadataVersion", "name", "steps", "version"])
        self.assertEqual((meta["metadataVersion"], meta["name"], meta["version"]), (2, "restore-owner-gaps", "1"))
        want = [(name, first) for name, first, _ in SPEC_TABLE[2:]] + [("gap-tail.raw", fixtures.STOCK_END)]
        got = [(s["value"]["data"]["filePath"], s["value"]["lba"]) for s in meta["steps"]]
        self.assertEqual(got, want)
        for step in meta["steps"]:
            self.assertEqual(step["type"], "writeUserArea")
            self.assertEqual(sorted(step["value"]), ["data", "lba"])
        names = [name for name, _ in want]
        self.assertEqual(sorted(os.listdir(self.gaps)), sorted(names + ["meta.json", "SHA256SUMS"]))
        for name in names:
            self.assertEqual(fixtures.read(os.path.join(self.gaps, name)), self.source.files[name])
        self.assertIn("step 16: writeUserArea gap-tail.raw -> user area, sectors 7733248 to 7733271 (24 sectors, 0.01 MiB)", out)
        self.assertIn("step 1: writeUserArea gap-before-env.raw -> user area, sectors 204800 to 237567 (32768 sectors, 16.00 MiB)", out)
        self.assertEqual(sorted(os.listdir(self.out)), sorted(E1_FILES + ["meta.json", "SHA256SUMS"]))
        status, out = self.check_gaps()
        self.assertEqual(status, 0, out)
        self.assertIn("CHECK PASSED", out)

    def test_gaps_path_refusals(self):
        os.mkdir(self.gaps)
        self.assertRefused(self.build(**{"--gaps-out": self.gaps}), "exists already")
        self.assertRefused(self.build(**{"--gaps-out": self.out}), "two different paths")

    def test_check_gaps_rejects_tampering(self):
        self.assertBuilt(self.build(**{"--gaps-out": self.gaps}))
        meta_path = os.path.join(self.gaps, "meta.json")
        original = fixtures.read(meta_path)
        for old, new, needle in (
            (b'"lba": 253952', b'"lba": 253953', "gap-before-fip_a.raw lba is 253953, it must be 253952"),
            (b'"lba": 7733248', b'"lba": 7733249', "gap-tail.raw lba is 7733249"),
            (b"writeUserArea", b"writeBootPartition", "value must hold exactly hwpart and data"),
        ):
            fixtures.rewrite(meta_path, original.replace(old, new, 1))
            fixtures.rehash(self.gaps)
            self.assertStop(self.check_gaps(), needle)
        fixtures.rewrite(meta_path, original)
        fixtures.rehash(self.gaps)
        self.assertEqual(self.check_gaps()[0], 0)
        # without the tail, the folder holds one file and one step too many
        result = run(tool, ["--check-gaps", self.gaps, "--user-sectors", fixtures.STOCK_END, "--end-sectors", fixtures.STOCK_END])
        self.assertStop(result, "unexpected entry gap-tail.raw", "meta.json has 16 steps, it must have exactly 15")
        self.assertStop(run(tool, ["--check-gaps", self.gaps, "--user-sectors", 5, "--end-sectors", fixtures.STOCK_END]), "ends before data does")
        # an (e1) folder is not a gaps folder, nor the other way round
        self.assertStop(run(tool, ["--check-gaps", self.out] + self.sizes), "unexpected entry boot0.raw")
        self.assertStop(run(tool, ["--check", self.gaps, "--boot-sectors", 4096]), "user-start.raw is missing")

    def test_a_failed_gaps_build_leaves_no_restore_folder_behind(self):
        real = tool.gap_steps
        tool.gap_steps = lambda spec: list(reversed(real(spec)))
        self.addCleanup(setattr, tool, "gap_steps", real)
        status, out = self.build(**{"--gaps-out": self.gaps})
        self.assertEqual(status, 1, out)
        self.assertIn("overlapping or out of order", out)
        self.assertFalse(os.path.exists(self.out))
        self.assertFalse(os.path.exists(self.gaps))


class CheckTest(MakeCase):
    def setUp(self):
        super().setUp()
        self.assertBuilt(self.build())

    def test_check_passes_and_prints_every_step(self):
        status, out = self.check()
        self.assertEqual(status, 0, out)
        digest = layout.sha256_file(os.path.join(self.out, "env.dump"))
        for line in (
            "step 1: writeUserArea user-start.raw -> user area, sectors 0 to 73727 (73728 sectors, 36.00 MiB), sha256 ",
            "step 2: writeUserArea reserved.raw -> user area, sectors 73728 to 204799 (131072 sectors, 64.00 MiB), sha256 ",
            "step 3: writeUserArea env.dump -> user area, sectors 237568 to 253951 (16384 sectors, 8.00 MiB), sha256 " + digest,
            "step 4: writeBootPartition boot0.raw -> boot0 (hwpart 1), sectors 0 to 4095 (4096 sectors, 2.00 MiB), sha256 ",
            "step 5: writeBootPartition boot1.raw -> boot1 (hwpart 2), sectors 0 to 4095 (4096 sectors, 2.00 MiB), sha256 ",
            "CHECK PASSED",
            "It does not say a restore works.",
        ):
            self.assertIn(line, out)
        self.assertNotIn("STOP", out)
        self.assertNotIn("step 6", out)

    def test_check_against_the_capture(self):
        status, out = self.check(extra=["--capture", self.b])
        self.assertEqual(status, 0, out)
        self.assertIn("the raw files carry the hashes recorded in", out)
        self.assertCheckFails(self.check(extra=["--capture", self.path("nowhere")]))
        self.assertIn("were NOT compared with the hashes recorded in a capture", self.check()[1])

    def test_check_against_a_capture_whose_manifest_lacks_a_file(self):
        path = os.path.join(self.b, "SHA256SUMS")
        lines = [line for line in fixtures.read(path).decode().splitlines() if "boot1.raw" not in line]
        fixtures.rewrite(path, ("\n".join(lines) + "\n").encode())
        result = self.check(extra=["--capture", self.b])
        self.assertCheckFails(result, "boot1.raw does not have the hash recorded for it")
        self.assertNotIn("boot0.raw does not", result[1])

    def test_check_env_dump_against_the_recorded_hash(self):
        digest = layout.sha256_file(self.env)
        status, out = self.check(extra=["--env-dump-sha256", digest.upper()])
        self.assertEqual(status, 0, out)
        self.assertIn("env.dump carries the hash given with --env-dump-sha256", out)
        self.assertIn("env.dump was NOT compared", self.check()[1])
        self.assertCheckFails(self.check(extra=["--env-dump-sha256", "1" * 64]), "env.dump does not have the hash given")
        # replaced together with its line in the folder's own manifest: only the recorded hash tells
        fixtures.poke(os.path.join(self.out, "env.dump"), B(9000))
        fixtures.rehash(self.out)
        self.assertEqual(self.check()[0], 0)
        self.assertCheckFails(self.check(extra=["--capture", self.b, "--env-dump-sha256", digest]), "env.dump does not have the hash given")

    def test_meta_nested_too_deeply_is_refused_without_a_crash(self):
        self.set_meta("[" * 200000 + "]" * 200000)
        self.assertCheckFails(self.check(), "meta.json cannot be read: it is nested too deeply")

    def test_an_lba_changed(self):
        for old, new, needle in (
            ('"lba": 73728', '"lba": 73729', "step 2: reserved.raw lba is 73729, it must be 73728"),
            ('"lba": 0', '"lba": 1', "step 1: user-start.raw lba is 1, it must be 0"),
            ('"lba": 237568', '"lba": 237567', "step 3: env.dump lba is 237567, it must be 237568"),
            ('"lba": 237568', '"lba": 221184', "step 3: env.dump lba is 221184"),
            ('"lba": 0', '"lba": 0.0', "step 1: lba must be a whole number"),
            ('"lba": 0', '"lba": "0"', "step 1: lba must be a whole number"),
            ('"lba": 0', '"lba": false', "step 1: lba must be a whole number"),
        ):
            with self.subTest(new=new):
                self.set_meta(SPEC_E1_META.replace(old, new))
                self.assertCheckFails(self.check(), needle)
                self.set_meta(SPEC_E1_META.replace(old, new), rehash=False)
                self.assertCheckFails(self.check())

    def test_hwpart_changed(self):
        swapped = SPEC_E1_META.replace('"hwpart": 1', '"hwpart": 9').replace('"hwpart": 2', '"hwpart": 1').replace('"hwpart": 9', '"hwpart": 2')
        self.set_meta(swapped)
        self.assertCheckFails(self.check(), "step 4: boot0.raw hwpart is 2, it must be 1", "step 5: boot1.raw hwpart is 1, it must be 2")
        self.set_meta(SPEC_E1_META.replace('"hwpart": 1', '"hwpart": 0'))
        self.assertCheckFails(self.check(), "step 4: boot0.raw hwpart is 0, it must be 1")

    def test_steps_reordered(self):
        lines = SPEC_E1_META.split("\n")
        for i, j in ((0, 1), (3, 4), (2, 3), (0, 4)):
            with self.subTest(swap=(i, j)):
                steps = [line.rstrip(",") for line in lines[6:11]]
                steps[i], steps[j] = steps[j], steps[i]
                text = "\n".join(lines[:6] + [",\n".join(steps)] + lines[11:])
                self.assertEqual(len(json.loads(text)["steps"]), 5)
                self.set_meta(text)
                self.assertCheckFails(self.check(), "(steps reordered or changed)")

    def test_a_file_swapped(self):
        boot0, boot1 = os.path.join(self.out, "boot0.raw"), os.path.join(self.out, "boot1.raw")
        fixtures.poke(boot0, B(3000))  # make the two differ, in the folder and in its manifest
        fixtures.rehash(self.out)
        self.assertEqual(self.check()[0], 0)
        os.rename(boot0, boot0 + ".x")
        os.rename(boot1, boot0)
        os.rename(boot0 + ".x", boot1)
        self.assertCheckFails(self.check(), "boot0.raw does not match its hash", "boot1.raw does not match its hash")

    def test_a_file_swapped_and_the_manifest_rewritten_needs_the_capture_to_catch(self):
        shutil.copyfile(os.path.join(self.out, "user-start.raw"), self.path("x"))
        fixtures.poke(os.path.join(self.out, "user-start.raw"), 0)
        fixtures.rehash(self.out)
        self.assertEqual(self.check()[0], 0)
        self.assertCheckFails(self.check(extra=["--capture", self.b]), "user-start.raw does not have the hash recorded for it")

    def test_a_file_named_in_a_step_replaced_by_another(self):
        self.set_meta(SPEC_E1_META.replace("boot0.raw", "boot1.raw"))
        self.assertCheckFails(self.check(), "step 4: is writeBootPartition of \"boot1.raw\"; it must be writeBootPartition of boot0.raw")
        self.set_meta(SPEC_E1_META.replace("user-start.raw", "sub/user-start.raw"))
        self.assertCheckFails(self.check(), "step 1")

    def test_an_extra_file(self):
        self.write(os.path.join("restore", "bootloader.dump"), b"x")
        self.assertCheckFails(self.check(), "unexpected entry bootloader.dump")
        fixtures.rehash(self.out)
        self.assertCheckFails(self.check(), "unexpected entry bootloader.dump", "lists bootloader.dump, which is not expected")

    def test_an_extra_folder(self):
        os.mkdir(os.path.join(self.out, "more"))
        self.assertCheckFails(self.check(), "unexpected entry more")

    def test_a_bulkcmd_step(self):
        meta = self.meta()
        meta["steps"].insert(0, {"type": "bulkcmd", "value": "amlmmc key"})
        self.set_meta(meta)
        self.assertCheckFails(self.check(), 'step 1: step type "bulkcmd" is not allowed', "it must have exactly 5")
        meta = self.meta()
        meta["steps"] = meta["steps"][1:] + [{"type": "bulkcmd", "value": "amlmmc erase 1"}]
        self.set_meta(meta)
        self.assertCheckFails(self.check(), 'step 6: step type "bulkcmd" is not allowed')

    def test_any_other_step_type(self):
        for kind in ("writeEnv", "restorePartition", "writeLargeMemory", "run", "log", "wait", "WriteUserArea", None, 5):
            with self.subTest(kind=kind):
                meta = json.loads(SPEC_E1_META)
                meta["steps"][2]["type"] = kind
                self.set_meta(meta)
                self.assertCheckFails(self.check(), "step 3: step type %s is not allowed" % json.dumps(kind))

    def test_sparse(self):
        for value in (True, False, None):
            with self.subTest(sparse=value):
                meta = json.loads(SPEC_E1_META)
                meta["steps"][1]["value"]["sparse"] = value
                self.set_meta(meta)
                self.assertCheckFails(self.check(), "step 2: sparse is %s; it must not be there at all" % json.dumps(value))

    def test_step_count(self):
        meta = json.loads(SPEC_E1_META)
        meta["steps"].append(dict(meta["steps"][0]))
        self.set_meta(meta)
        self.assertCheckFails(self.check(), "meta.json has 6 steps, it must have exactly 5", "step 6: there must be no such step")
        meta["steps"] = meta["steps"][:4]
        self.set_meta(meta)
        self.assertCheckFails(self.check(), "meta.json has 4 steps")
        meta["steps"] = []
        self.set_meta(meta)
        self.assertCheckFails(self.check(), "meta.json has 0 steps")

    def test_unexpected_fields(self):
        for path, key, needle in (
            ((), "variables", "unexpected field variables"),
            (("steps", 0), "variable", "step 1: unexpected field beside type and value"),
            (("steps", 0, "value"), "blockLength", "step 1: value must hold exactly lba and data"),
            (("steps", 3, "value"), "lba", "step 4: value must hold exactly hwpart and data"),
            (("steps", 0, "value", "data"), "encoding", "step 1: lba must be a whole number and data a filePath"),
        ):
            with self.subTest(key=key):
                meta = json.loads(SPEC_E1_META)
                target = meta
                for part in path:
                    target = target[part]
                target[key] = 0
                self.set_meta(meta)
                self.assertCheckFails(self.check(), needle)

    def test_header_fields(self):
        for key, value in (("metadataVersion", 1), ("metadataVersion", 2.0), ("metadataVersion", True), ("name", "other"), ("version", "2"), ("version", 1), ("description", "")):
            with self.subTest(key=key, value=value):
                meta = json.loads(SPEC_E1_META)
                meta[key] = value
                self.set_meta(meta)
                self.assertCheckFails(self.check(), "meta.json: %s must be" % key)

    def test_text_that_is_valid_but_not_the_specification_text(self):
        self.set_meta(json.dumps(json.loads(SPEC_E1_META), indent=2) + "\n")
        self.assertCheckFails(self.check(), "not byte for byte")
        self.set_meta(SPEC_E1_META.replace("\n", "\r\n"))
        self.assertCheckFails(self.check(), "not byte for byte")
        self.set_meta(SPEC_E1_META)
        self.assertEqual(self.check()[0], 0)

    def test_meta_that_cannot_be_read(self):
        for text, needle in (
            ("not json", "meta.json cannot be read"),
            ("[]", "no list of steps"),
            ('{"steps": 5}', "no list of steps"),
            (SPEC_E1_META.replace('"lba": 0,', '"lba": 5, "lba": 0,'), "a key appears twice"),
            (SPEC_E1_META.replace('{ "type": "writeUserArea", "value": { "lba": 0, "data": { "filePath": "user-start.raw" } } }', "7"), "step 1: not a step"),
        ):
            with self.subTest(text=text[:20]):
                self.set_meta(text)
                self.assertCheckFails(self.check(), needle)
        fixtures.rewrite(os.path.join(self.out, "meta.json"), b"\xff\xfe")
        fixtures.rehash(self.out)
        self.assertCheckFails(self.check(), "not UTF-8")

    def test_missing_pieces(self):
        os.remove(os.path.join(self.out, "meta.json"))
        self.assertCheckFails(self.check(), "meta.json is missing")
        shutil.rmtree(self.out)
        self.assertBuilt(self.build())
        os.remove(os.path.join(self.out, "SHA256SUMS"))
        self.assertCheckFails(self.check(), "cannot be verified")
        shutil.rmtree(self.out)
        self.assertBuilt(self.build())
        os.remove(os.path.join(self.out, "env.dump"))
        self.assertCheckFails(self.check(), "env.dump is missing")
        shutil.rmtree(self.out)
        self.assertCheckFails(self.check(), "is not a folder")

    def test_file_sizes_and_hashes(self):
        path = os.path.join(self.out, "env.dump")
        original = fixtures.read(path)
        fixtures.rewrite(path, original[:-1])
        fixtures.rehash(self.out)
        self.assertCheckFails(self.check(), "env.dump is %d bytes, expected %d" % (B(16384) - 1, B(16384)))
        fixtures.rewrite(path, original[:-1] + bytes([original[-1] ^ 1]))
        self.assertCheckFails(self.check(), "env.dump does not match its hash")
        fixtures.rewrite(os.path.join(self.out, "meta.json"), SPEC_E1_META.encode() + b"\n")
        self.assertCheckFails(self.check(), "meta.json does not match its hash")

    def test_boot_size(self):
        self.assertCheckFails(self.check(boot=8192), "boot0.raw is %d bytes, expected %d" % (B(4096), B(8192)))
        self.assertCheckFails(self.check(boot=5000), "must be 4096 or 8192")


class PlanTest(unittest.TestCase):
    """validate_plan: overlapping or out-of-order ranges never reach a folder."""

    def user(self, name, first, sectors):
        return tool.Step(tool.USER_STEP, first, layout.FileSpec(name, "user", first, sectors))

    def boot(self, name, hwpart, sectors=4096):
        return tool.Step(tool.BOOT_STEP, hwpart, layout.FileSpec(name, "boot%d" % (hwpart - 1), 0, sectors))

    def refused(self, steps, needle, boot=4096):
        with self.assertRaises(tool.PlanError) as caught:
            tool.validate_plan(steps, boot)
        self.assertIn(needle, str(caught.exception))

    def test_the_real_plans_pass(self):
        tool.validate_plan(tool.e1_steps(4096), 4096)
        tool.validate_plan(tool.e1_steps(8192), 8192)
        tool.validate_plan(tool.gap_steps(layout.CaptureSpec(4096, fixtures.STOCK_END + 9, fixtures.STOCK_END)))

    def test_e1_steps_are_derived_from_the_stock_table(self):
        got = [(s.type, s.number, s.spec.name, s.spec.sectors) for s in tool.e1_steps(8192)]
        self.assertEqual(got, [
            ("writeUserArea", 0, "user-start.raw", 73728),
            ("writeUserArea", 73728, "reserved.raw", 131072),
            ("writeUserArea", 237568, "env.dump", 16384),
            ("writeBootPartition", 1, "boot0.raw", 8192),
            ("writeBootPartition", 2, "boot1.raw", 8192),
        ])  # fmt: skip

    def test_adjacent_ranges_pass_and_one_sector_of_overlap_does_not(self):
        tool.validate_plan([self.user("a", 0, 100), self.user("b", 100, 5)])
        self.refused([self.user("a", 0, 100), self.user("b", 99, 5)], "overlapping or out of order")
        self.refused([self.user("a", 0, 101), self.user("b", 100, 5)], "overlapping or out of order")

    def test_out_of_order(self):
        self.refused([self.user("b", 100, 5), self.user("a", 0, 100)], "overlapping or out of order")
        e1 = tool.e1_steps(4096)
        self.refused([e1[1], e1[0]] + e1[2:], "step 2: starts at sector 0, before sector 204800")

    def test_boot_steps_come_last_and_boot1_after_boot0(self):
        e1 = tool.e1_steps(4096)
        self.refused(e1[:2] + [e1[3], e1[2], e1[4]], "a user-area write comes after a boot partition write")
        self.refused(e1[:3] + [e1[4], e1[3]], "boot1 must be written last")
        self.refused(e1[:3] + [e1[3], self.boot("again", 1)], "boot1 must be written last")
        self.refused([self.boot("x", 3)], "hwpart 3 is not 1 (boot0) or 2 (boot1)")
        self.refused([self.boot("x", 0)], "hwpart 0")

    def test_boot_file_size(self):
        self.refused(tool.e1_steps(8192), "boot0.raw is 8192 sectors, the boot partition is 4096")
        self.refused(tool.e1_steps(4096), "the boot partition is 8192", boot=8192)

    def test_twice_empty_and_unknown(self):
        self.refused([self.user("a", 0, 5), self.user("a", 10, 5)], "written twice")
        self.refused([self.user("a", 0, 0)], "nothing to write")
        self.refused([tool.Step("bulkcmd", 0, layout.FileSpec("a", "user", 0, 1))], "step type 'bulkcmd' is not allowed")

    def test_render_meta_has_no_optional_field(self):
        text = tool.render_meta(tool.E1_NAME, tool.E1_DESCRIPTION, tool.e1_steps(4096))
        self.assertEqual(text, SPEC_E1_META)
        for word in ("sparse", "bulkcmd", "variables", "encoding"):
            self.assertNotIn(word, text)


@unittest.skipUnless(os.path.isfile(SPEC_PATH), "the specification is not in this checkout yet")
class SpecificationFileTest(unittest.TestCase):
    def test_meta_json_in_the_specification(self):
        with open(SPEC_PATH, encoding="utf-8") as handle:
            text = handle.read()
        blocks = re.findall(r"```json\n(.*?)```", text, re.S)
        self.assertIn(SPEC_E1_META, blocks)


if __name__ == "__main__":
    unittest.main()

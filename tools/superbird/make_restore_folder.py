#!/usr/bin/env python3
"""Build, or check, the restore folder for leg (e1) of the way back.

PC only. This program never talks to a device or to USB, and never runs a flashing
tool: it copies files, writes `meta.json` and `SHA256SUMS`, and prints.

  make_restore_folder.py raw-method-b <new restore folder> --cross-check raw-method-a
      --env-dump <backup>/env.dump --env-dump-sha256 <hash recorded for the backup>
      --boot-sectors 4096 --user-sectors N --end-sectors N [--gaps-out <new folder>]

  make_restore_folder.py --check <restore folder> --boot-sectors 4096 [--capture raw-method-b]
      [--env-dump-sha256 <hash recorded for the backup>]
  make_restore_folder.py --check-gaps <gaps folder> --user-sectors N --end-sectors N

The folder is read by flashthing (JoeyEamigh/flashthing at
80146130826532482d703d8f351fb2aede0bf54a, "F:" below). Field names come from there:
- F: lib/src/config.rs#L11-L27    top level, camelCase: name, version, description,
                                  steps, metadataVersion (variables is optional)
- F: lib/src/config.rs#L158-L161  a step is { "type": <camelCase name>, "value": ... }
- F: lib/src/config.rs#L235-L244  the two step types used here: writeBootPartition,
                                  writeUserArea
- F: lib/src/config.rs#L322-L339  their values: { hwpart, data } (1 = boot0, 2 = boot1)
                                  and { lba, data, sparse? } (sector size 512)
- F: lib/src/config.rs#L124-L143  data is { "filePath": <name> }
- F: lib/src/flash.rs#L77-L104    steps run in the order they are listed;
                                  #L99-L100 dispatch these two types
Exit status: 0 if the folder was built, or checked and found right; 1 if refused;
2 for a mistake on the command line.
"""

import argparse
import json
import os
import shutil
import sys
from collections import namedtuple

import compare_captures
import superbird_layout as layout

META_NAME = "meta.json"
USER_STEP = "writeUserArea"
BOOT_STEP = "writeBootPartition"

E1_NAME = "restore-owner-raw-areas"
E1_DESCRIPTION = (
    "Put back the start of the user area, reserved, env, boot0 and boot1 from the owner's copies"
)
GAPS_NAME = "restore-owner-gaps"
GAPS_DESCRIPTION = "Put back the gaps between partitions from the owner's copies"

# One step: its type, the lba (user area) or hwpart (boot partition) and the file.
Step = namedtuple("Step", "type number spec")

ACCEPT_KINDS = (
    compare_captures.DECISION_PATTERN,
    compare_captures.DECISION_BLANK_KEY,
    compare_captures.DECISION_EQUAL_FILES,
    compare_captures.DECISION_BOOT1,
)


class PlanError(ValueError):
    """A list of steps that must never be written to a device."""


def e1_steps(boot_sectors):
    """user-start, reserved, env.dump at the stock env start, boot0, boot1 last."""
    user = [layout.user_start_spec(), layout.reserved_spec(), layout.env_spec()]
    steps = [Step(USER_STEP, spec.first, spec) for spec in user]
    steps += [Step(BOOT_STEP, layout.BOOT_HWPART[spec.name], spec) for spec in layout.boot_specs(boot_sectors)]
    return steps


def gap_steps(spec):
    """One user-area step per gap file, at its first sector."""
    return [Step(USER_STEP, gap.first, gap) for gap in spec.all_gap_specs()]


def validate_plan(steps, boot_sectors=None):
    """Refuse overlapping or out-of-order ranges, and boot steps in the wrong place."""
    end = 0
    boot_seen = []
    names = set()
    for index, step in enumerate(steps, 1):
        if step.spec.name in names:
            raise PlanError("step %d: %s is written twice" % (index, step.spec.name))
        names.add(step.spec.name)
        if step.spec.sectors <= 0:
            raise PlanError("step %d: nothing to write" % index)
        if step.type == USER_STEP:
            if boot_seen:
                raise PlanError("step %d: a user-area write comes after a boot partition write" % index)
            if step.number < end:
                raise PlanError(
                    "step %d: starts at sector %d, before sector %d where the step before it ends"
                    " (overlapping or out of order)" % (index, step.number, end)
                )
            end = step.number + step.spec.sectors
        elif step.type == BOOT_STEP:
            if step.number not in (1, 2):
                raise PlanError("step %d: hwpart %r is not 1 (boot0) or 2 (boot1)" % (index, step.number))
            if boot_seen and step.number <= boot_seen[-1]:
                raise PlanError("step %d: boot partitions out of order; boot1 must be written last" % index)
            if boot_sectors is not None and step.spec.sectors != boot_sectors:
                raise PlanError(
                    "step %d: %s is %d sectors, the boot partition is %d"
                    % (index, step.spec.name, step.spec.sectors, boot_sectors)
                )
            boot_seen.append(step.number)
        else:
            raise PlanError("step %d: step type %r is not allowed" % (index, step.type))


def render_meta(name, description, steps):
    """The exact text of meta.json. No `sparse`, no `bulkcmd`, nothing optional."""
    lines = []
    for step in steps:
        key = "lba" if step.type == USER_STEP else "hwpart"
        lines.append(
            '    { "type": %s, "value": { "%s": %d, "data": { "filePath": %s } } }'
            % (json.dumps(step.type), key, step.number, json.dumps(step.spec.name))
        )
    return (
        "{\n"
        '  "metadataVersion": 2,\n'
        '  "name": %s,\n'
        '  "version": "1",\n'
        '  "description": %s,\n'
        '  "steps": [\n'
        "%s\n"
        "  ]\n"
        "}\n"
    ) % (json.dumps(name), json.dumps(description), ",\n".join(lines))


def _no_duplicates(pairs):
    keys = [key for key, _ in pairs]
    if len(keys) != len(set(keys)):
        raise ValueError("a key appears twice")
    return dict(pairs)


def _check_meta(text, name, description, expected):
    """Compare a meta.json with the steps it must hold. Returns a list of problems."""
    try:
        meta = json.loads(text, object_pairs_hook=_no_duplicates)
    except RecursionError:
        return ["meta.json cannot be read: it is nested too deeply"]
    except ValueError as error:
        return ["meta.json cannot be read: %s" % error]
    if not isinstance(meta, dict) or not isinstance(meta.get("steps"), list):
        return ["meta.json has no list of steps"]
    problems = []
    for key in sorted(set(meta) - {"metadataVersion", "name", "version", "description", "steps"}):
        problems.append("meta.json has an unexpected field %s" % key)
    for key, want in (("metadataVersion", 2), ("name", name), ("version", "1"), ("description", description)):
        if meta.get(key) != want or type(meta.get(key)) is not type(want):
            problems.append("meta.json: %s must be %s" % (key, json.dumps(want)))
    steps = meta["steps"]
    if len(steps) != len(expected):
        problems.append("meta.json has %d steps, it must have exactly %d" % (len(steps), len(expected)))
    for index, step in enumerate(steps, 1):
        want = expected[index - 1] if index <= len(expected) else None
        if not isinstance(step, dict):
            problems.append("step %d: not a step with a type and a value" % index)
            continue
        kind, value = step.get("type"), step.get("value")
        if kind not in (USER_STEP, BOOT_STEP):
            problems.append("step %d: step type %s is not allowed, only %s and %s" % (index, json.dumps(kind), USER_STEP, BOOT_STEP))
            continue
        if not isinstance(value, dict):
            problems.append("step %d: not a step with a type and a value" % index)
            continue
        if set(step) != {"type", "value"}:
            problems.append("step %d: unexpected field beside type and value" % index)
        if "sparse" in value:
            problems.append("step %d: sparse is %s; it must not be there at all" % (index, json.dumps(value["sparse"])))
        number_key = "lba" if kind == USER_STEP else "hwpart"
        if set(value) - {"sparse"} != {number_key, "data"}:
            problems.append("step %d: value must hold exactly %s and data" % (index, number_key))
            continue
        number, data = value[number_key], value["data"]
        if type(number) is not int or not isinstance(data, dict) or set(data) != {"filePath"}:
            problems.append("step %d: %s must be a whole number and data a filePath" % (index, number_key))
            continue
        if want is None:
            problems.append("step %d: there must be no such step" % index)
            continue
        if kind != want.type or data["filePath"] != want.spec.name:
            problems.append(
                "step %d: is %s of %s; it must be %s of %s (steps reordered or changed)"
                % (index, kind, json.dumps(data["filePath"]), want.type, want.spec.name)
            )
        elif number != want.number:
            problems.append(
                "step %d: %s %s is %d, it must be %d" % (index, want.spec.name, number_key, number, want.number)
            )
    return problems


def describe_steps(steps, hashes):
    """Plain lines saying what each step writes where, in sectors and MiB."""
    lines = []
    for index, step in enumerate(steps, 1):
        spec = step.spec
        if step.type == USER_STEP:
            target = "user area, sectors %d to %d" % (step.number, step.number + spec.sectors - 1)
        else:
            target = "%s (hwpart %d), sectors 0 to %d" % (spec.area, step.number, spec.sectors - 1)
        lines.append(
            "step %d: %s %s -> %s (%d sectors, %s), sha256 %s"
            % (index, step.type, spec.name, target, spec.sectors, layout.mib(spec.sectors), hashes.get(spec.name, "?"))
        )
    return lines


def _check_folder(folder, name, description, steps, boot_sectors=None):
    """Validate a folder against the steps it must hold. Returns (problems, summary lines)."""
    try:
        validate_plan(steps, boot_sectors)
    except PlanError as error:
        return (["the expected steps are themselves wrong: %s" % error], [])
    sizes = {step.spec.name: step.spec.sectors * layout.SECTOR_BYTES for step in steps}
    sizes[META_NAME] = None
    problems, hashes = layout.verify_folder(folder, sizes)
    meta_path = os.path.join(folder, META_NAME)
    if os.path.isfile(meta_path):
        with open(meta_path, "rb") as handle:
            raw = handle.read()
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            text = None
            problems.append("meta.json is not UTF-8 text")
        if text is not None:
            found = _check_meta(text, name, description, steps)
            problems.extend(found)
            if not found and raw != render_meta(name, description, steps).encode("utf-8"):
                problems.append("meta.json is not byte for byte the text the specification gives; build the folder again")
    if problems:
        return (problems, [])
    return ([], describe_steps(steps, hashes))


def check_restore_folder(folder, boot_sectors, capture=None, env_sha256=None):
    """Check the (e1) restore folder. Returns (problems, summary lines).

    With `capture`, the four raw files must also carry the hashes in that capture's
    SHA256SUMS, and with `env_sha256` env.dump must carry that hash; without them the
    files are checked only against the folder's own SHA256SUMS.
    """
    if boot_sectors not in layout.BOOT_SECTOR_CHOICES:
        return (["boot partition size must be 4096 or 8192 sectors"], [])
    steps = e1_steps(boot_sectors)
    problems, summary = _check_folder(folder, E1_NAME, E1_DESCRIPTION, steps, boot_sectors)
    if problems:
        return (problems, [])
    ours = layout.read_manifest(folder)
    env_name = layout.env_spec().name
    boot0, boot1 = (spec.name for spec in layout.boot_specs(boot_sectors))
    if ours[boot0] == ours[boot1]:
        summary.append("%s and %s hold the same bytes" % (boot0, boot1))
    else:
        summary.append(
            "%s and %s hold DIFFERENT bytes: each goes back to its own partition and to no other." % (boot0, boot1)
        )
        if capture is None:
            summary.append(
                "WARNING: without --capture this check CANNOT tell whether %s and %s were swapped."
                " Run it again with --capture before any use." % (boot0, boot1)
            )
    if env_sha256 is None:
        summary.append("env.dump was NOT compared with the hash recorded for the backup (no --env-dump-sha256)")
    elif ours[env_name] != env_sha256.strip().lower():
        problems.append("env.dump does not have the hash given with --env-dump-sha256")
    else:
        summary.append("env.dump carries the hash given with --env-dump-sha256")
    if capture is None:
        summary.append("the raw files were NOT compared with the hashes recorded in a capture (no --capture)")
    else:
        try:
            recorded = layout.read_manifest(capture)
        except (OSError, ValueError) as error:
            return (["%s: %s" % (capture, error)], [])
        for step in steps:
            name = step.spec.name
            if name != env_name and recorded.get(name) != ours[name]:
                problems.append("%s does not have the hash recorded for it in %s" % (name, capture))
        summary.append("the raw files carry the hashes recorded in %s" % capture)
    if problems:
        return (problems, [])
    return ([], summary)


def check_gaps_folder(folder, spec):
    """Check the optional gaps folder. Returns (problems, summary lines)."""
    return _check_folder(folder, GAPS_NAME, GAPS_DESCRIPTION, gap_steps(spec))


def _write_folder(out, name, description, steps, sources, want_hashes):
    """Create `out` and fill it. sources: {file name: path to copy from}."""
    os.mkdir(out)  # fails if it exists: an existing folder is never reused
    try:
        for step in steps:
            target = os.path.join(out, step.spec.name)
            shutil.copyfile(sources[step.spec.name], target)
            if layout.sha256_file(target) != want_hashes[step.spec.name]:
                raise PlanError("%s changed while it was copied" % step.spec.name)
        with open(os.path.join(out, META_NAME), "x", encoding="utf-8", newline="\n") as handle:
            handle.write(render_meta(name, description, steps))
        layout.write_manifest(out, [META_NAME] + [step.spec.name for step in steps])
    except BaseException:
        shutil.rmtree(out, ignore_errors=True)
        raise


def _refuse_output(path, inputs, report):
    """An output path must not exist, and must not land inside a capture folder."""
    if os.path.lexists(path):
        report.stop("%s exists already; give a path that does not exist" % path)
        return
    parent = os.path.dirname(os.path.abspath(path))
    if not os.path.isdir(parent):
        report.stop("%s: the folder it would be created in does not exist" % path)
    for folder in inputs:
        if os.path.realpath(parent) == os.path.realpath(folder):
            report.stop("%s would be created inside the capture folder %s" % (path, folder))


def build(capture, cross_check, env_dump, env_sha256, out, gaps_out, spec, accepted, report):
    """Build the restore folder (and the gaps folder). Refusals go to the report as stops."""
    for path in (out, gaps_out):
        if path is not None:
            _refuse_output(path, (capture, cross_check), report)
    if gaps_out is not None and os.path.abspath(out) == os.path.abspath(gaps_out):
        report.stop("the restore folder and the gaps folder must be two different paths")
    if report.stops:
        return

    # The capture counts as verified only if it is complete, matches its own hashes and
    # agrees with the second capture.
    compare_captures.compare_capture_folders(capture, cross_check, spec, report)
    for kind, text in zip(report.decision_kinds, report.decisions):
        if kind not in accepted:
            report.stop("not accepted (--accept %s was not given): %s" % (kind, text))
    if report.stops:
        return

    env = layout.env_spec()
    if not os.path.isfile(env_dump):
        report.stop("%s is not a file" % env_dump)
        return
    if os.path.getsize(env_dump) != env.sectors * layout.SECTOR_BYTES:
        report.stop(
            "env.dump is %d bytes, the env partition is %d"
            % (os.path.getsize(env_dump), env.sectors * layout.SECTOR_BYTES)
        )
        return
    env_hash = layout.sha256_file(env_dump)
    if env_hash != env_sha256.strip().lower():
        report.stop("env.dump does not have the hash given with --env-dump-sha256 (it is %s)" % env_hash)
        return

    capture_hashes = layout.read_manifest(capture)
    steps = e1_steps(spec.boot_sectors)
    plans = [(out, E1_NAME, E1_DESCRIPTION, steps, spec.boot_sectors)]
    if gaps_out is not None:
        plans.append((gaps_out, GAPS_NAME, GAPS_DESCRIPTION, gap_steps(spec), None))
    built = []
    for path, name, description, plan, boot_sectors in plans:
        problems = []
        try:
            validate_plan(plan, boot_sectors)
            sources = {s.spec.name: os.path.join(capture, s.spec.name) for s in plan}
            hashes = {s.spec.name: capture_hashes.get(s.spec.name) for s in plan}
            if env.name in sources:
                sources[env.name], hashes[env.name] = env_dump, env_hash
            _write_folder(path, name, description, plan, sources, hashes)
            built.append(path)
            problems, summary = _check_folder(path, name, description, plan, boot_sectors)
        except (PlanError, OSError) as error:
            report.stop("%s was not built: %s" % (path, error))
        for problem in problems:
            report.stop("%s did not pass its own check: %s" % (path, problem))
        if report.stops:
            for made in built:  # only folders this run created
                shutil.rmtree(made, ignore_errors=True)
            return
        report.say("%s built:" % path)
        for line in summary:
            report.say("  " + line)


def build_parser():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("capture", nargs="?", help="the capture to restore from (method B's: the older state)")
    parser.add_argument("out", nargs="?", help="restore folder to create; must not exist")
    parser.add_argument("--check", metavar="FOLDER", help="check an existing (e1) restore folder and print its steps")
    parser.add_argument("--check-gaps", metavar="FOLDER", help="check an existing gaps folder and print its steps")
    parser.add_argument("--capture", dest="capture_for_check", metavar="FOLDER", help="with --check: the capture whose recorded hashes the files must carry")
    parser.add_argument("--cross-check", metavar="FOLDER", help="the other method's capture; the two must agree")
    parser.add_argument("--env-dump", help="the backup's env.dump")
    parser.add_argument("--env-dump-sha256", help="the hash recorded for env.dump when the backup was checked")
    parser.add_argument("--gaps-out", metavar="FOLDER", help="also create the optional gaps folder; must not exist")
    parser.add_argument("--boot-sectors", type=int, help="boot partition size: 4096 or 8192")
    parser.add_argument("--user-sectors", type=int, help="user-area sectors, from /sys/block/mmcblk0/size")
    parser.add_argument("--end-sectors", type=int, help="where stock data ends")
    parser.add_argument(
        "--accept",
        action="append",
        default=[],
        choices=ACCEPT_KINDS,
        help="a finding of compare_captures.py the owner has decided to accept; may be repeated",
    )
    return parser


def _print_check(problems, summary, report):
    for problem in problems:
        report.stop(problem)
    for line in summary:
        report.say(line)
    if report.stops:
        report.say("STOP: do not use this folder. %d problem(s) above." % len(report.stops))
    else:
        report.say(
            "CHECK PASSED: nothing else is in the folder. This says the folder is the one the"
            " specification describes. It does not say a restore works."
        )


def main(argv=None, out=None):
    out = out or sys.stdout
    parser = build_parser()
    args = parser.parse_args(argv)
    report = compare_captures.Report(out)
    build_args = (args.capture, args.out, args.cross_check, args.env_dump, args.gaps_out)

    if args.check or args.check_gaps:
        if (args.check and args.check_gaps) or any(build_args) or args.accept or (args.check_gaps and args.env_dump_sha256):
            parser.error("--check and --check-gaps take only the folder and the sizes")
        if args.capture_for_check and not args.check:
            parser.error("--capture goes with --check")
        if args.check:
            if args.boot_sectors is None:
                parser.error("--check needs --boot-sectors")
            problems, summary = check_restore_folder(
                args.check, args.boot_sectors, args.capture_for_check, args.env_dump_sha256
            )
        else:
            if args.user_sectors is None or args.end_sectors is None:
                parser.error("--check-gaps needs --user-sectors and --end-sectors")
            try:
                spec = layout.CaptureSpec(layout.BOOT_SECTOR_CHOICES[0], args.user_sectors, args.end_sectors)
            except layout.LayoutError as error:
                problems, summary = [str(error)], []
            else:
                problems, summary = check_gaps_folder(args.check_gaps, spec)
        _print_check(problems, summary, report)
        return report.status()

    if args.capture_for_check:
        parser.error("--capture goes with --check")
    required = (args.capture, args.out, args.cross_check, args.env_dump, args.env_dump_sha256)
    if not all(required) or None in (args.boot_sectors, args.user_sectors, args.end_sectors):
        parser.error(
            "to build: CAPTURE OUT --cross-check --env-dump --env-dump-sha256 --boot-sectors --user-sectors --end-sectors"
        )
    try:
        spec = layout.CaptureSpec(args.boot_sectors, args.user_sectors, args.end_sectors)
    except layout.LayoutError as error:
        report.stop(str(error))
    else:
        build(
            args.capture, args.cross_check, args.env_dump, args.env_dump_sha256, args.out, args.gaps_out, spec,
            set(args.accept), report,
        )
    if report.stops:
        report.say("REFUSED: nothing was built. %d reason(s) above." % len(report.stops))
        return compare_captures.EXIT_STOP
    report.say(
        "The first-stage check (what the ROM starts, against bootloader.dump and the boot file) is a separate"
        " step and was NOT run here: run compare_captures.py with --bootloader-dump and --boot-bin."
    )
    report.say("Built. Read the steps above against the specification, then run --check before any use.")
    return compare_captures.EXIT_MATCH


if __name__ == "__main__":
    sys.exit(main())

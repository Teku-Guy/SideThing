# Emit a second flashthing zip that rewrites only the system: both boot slots
# and both root slots, as one span of the eMMC user area.
#
#   <image>-flashthing-system-only.zip
#     system.img   boot_a + root_a + boot_b + root_b, cut out of the wic
#     meta.json    one writeUserArea step at boot_a's first block
#
# It does not touch boot0/boot1, the partition table, env, bandaid or data, so
# what is on the data partition (config, pairing token) survives it. The full
# zip from the board layer's mainline-flashthing class does not have that
# property: see image/README.md.
#
# Only valid on a device that already carries this image's partition table.
# The write goes to fixed block numbers; on any other layout it lands in the
# wrong place.
#
# Inherit after core-image in an image recipe whose IMAGE_FSTYPES has wic.

SIDETHING_SYSTEM_PARTS = "boot_a root_a boot_b root_b"

do_sidething_system_zip[depends] += " \
    zip-native:do_populate_sysroot \
    util-linux-native:do_populate_sysroot \
"
do_sidething_system_zip[vardepsexclude] = "DATETIME"

python do_sidething_system_zip () {
    import json
    import os
    import shutil
    import subprocess

    deploy = d.getVar('DEPLOY_DIR_IMAGE')
    image_name = d.getVar('IMAGE_NAME')
    link_name = d.getVar('IMAGE_LINK_NAME')
    wanted = d.getVar('SIDETHING_SYSTEM_PARTS').split()
    sector = 512

    wic = os.path.join(deploy, link_name + ".wic")
    if not os.path.isfile(wic):
        bb.fatal("system-only zip: no wic at %s" % wic)

    table = json.loads(subprocess.run(
        ["sfdisk", "--json", wic], check=True, capture_output=True, text=True,
    ).stdout)["partitiontable"]["partitions"]
    by_name = {p.get("name"): p for p in table}

    # The parts must sit back to back and in this order, or one span cannot
    # cover them without also covering something else.
    cursor = None
    for name in wanted:
        if name not in by_name:
            bb.fatal("system-only zip: wic has no '%s' partition" % name)
        start = int(by_name[name]["start"])
        if cursor is not None and start != cursor:
            bb.fatal("system-only zip: '%s' does not follow the previous partition" % name)
        cursor = start + int(by_name[name]["size"])
    first_lba = int(by_name[wanted[0]]["start"])
    end_lba = cursor

    stage = os.path.join(d.getVar('WORKDIR'), "sidething-system-stage")
    if os.path.isdir(stage):
        shutil.rmtree(stage)
    os.makedirs(stage)

    # Copy the span, leaving holes where the wic is all zeroes so the staged
    # file stays small on disk. The zip stores the zeroes compressed.
    chunk = 4 * 1024 * 1024
    remaining = (end_lba - first_lba) * sector
    system_img = os.path.join(stage, "system.img")
    with open(wic, "rb") as src, open(system_img, "wb") as dst:
        src.seek(first_lba * sector)
        while remaining > 0:
            buf = src.read(min(chunk, remaining))
            if not buf:
                bb.fatal("system-only zip: wic ended before block %d" % end_lba)
            if buf.count(0) == len(buf):
                dst.seek(len(buf), os.SEEK_CUR)
            else:
                dst.write(buf)
            remaining -= len(buf)
        dst.truncate((end_lba - first_lba) * sector)

    meta = {
        "metadataVersion": 2,
        "name": d.getVar('IMAGE_BASENAME') + "-system-only",
        "version": d.getVar('DISTRO_VERSION'),
        "description": "System-only reflash: " + ", ".join(wanted)
                       + ". Keeps the partition table, env, bandaid and data. "
                       + "Only for a device that already runs this image's layout.",
        "steps": [
            {"type": "writeUserArea",
             "value": {"lba": first_lba, "data": {"filePath": "system.img"}, "sparse": True}},
        ],
    }
    with open(os.path.join(stage, "meta.json"), "w") as f:
        json.dump(meta, f, indent=2)

    out_zip = os.path.join(deploy, image_name + "-flashthing-system-only.zip")
    stable = os.path.join(deploy, link_name + "-flashthing-system-only.zip")
    for path in (out_zip, stable):
        if os.path.lexists(path):
            os.unlink(path)
    subprocess.run(["zip", "-q", "-X", out_zip, "system.img", "meta.json"], cwd=stage, check=True)
    os.symlink(os.path.basename(out_zip), stable)
    shutil.rmtree(stage)

    bb.note("system-only zip: %s, blocks %d to %d" % (stable, first_lba, end_lba - 1))
}

addtask sidething_system_zip after do_image_complete before do_build

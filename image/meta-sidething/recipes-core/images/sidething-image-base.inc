# Shared by every Side Thing image. The board layer does the heavy lifting
# through its classes:
#   superbird-image           stamps build identity into the root filesystem
#   superbird-headroom-check  fails the build if the partition sizes leave no
#                             room for an A/B update
#   mainline-flashthing       packs the full flashthing zip

LICENSE = "GPL-3.0-only"

inherit core-image
inherit superbird-headroom-check superbird-image mainline-flashthing

IMAGE_INSTALL = " \
    packagegroup-core-boot \
    packagegroup-sidething-core \
"

IMAGE_FEATURES += "post-install-logging"

# Recommended-only packages the device has no use for (no Wi-Fi, kernel
# modules are built in or picked by the board layer, Weston gets its unit from
# superbird-weston-init instead of weston-init).
BAD_RECOMMENDATIONS += " \
    kernel-modules \
    udev-hwdb \
    wpa-supplicant \
    wireless-regdb \
    wireless-regdb-static \
    weston-init \
"

# Root is a read-only ext4. It is built twice from the same files: wic builds
# it into both A/B slots of the disk image, and the plain .ext4 is deployed
# on its own so the built root can be inspected (and, one day, carried by an
# update; see image/README.md).
IMAGE_FSTYPES = "wic ext4"
WKS_FILE = "superbird-mainline.wks.in"

# A filesystem that is never written needs no journal and no blocks held back
# for root, and 16 KiB per inode still leaves about four times the inodes the
# image uses. That gives roughly 24 MiB of the fixed slot back to files.
# Nocturne (GPL-3.0, like this folder) builds its root with the same three
# options, in its own copy of the partition layout file
# (image/meta-nocturne/files/wic/nocturne-mainline.wks.in); credit to it.
SIDETHING_ROOT_MKFS_OPTS = "-i 16384 -m 0 -O ^has_journal"
EXTRA_IMAGECMD:ext4 = "${SIDETHING_ROOT_MKFS_OPTS}"

# The board layer's partition layout puts this variable straight after
# "--fstype=" on the two root lines and has no setting for mkfs options, so
# the options ride in behind the type. wic passes them to mkfs.ext4 in place
# of its own defaults, which is why -F is repeated here. If the board layer
# ever uses the variable anywhere else, this needs our own layout file.
SUPERBIRD_WKS_ROOTFS_FSTYPE = "ext4 --mkfs-extraopts='-F ${SIDETHING_ROOT_MKFS_OPTS}'"

# The plain .ext4 is exactly one slot big, the same size of filesystem a full
# flash lays down, and the build stops if the files no longer fit. (wic makes
# the same check for the disk image.)
SIDETHING_ROOT_SLOT_KIB = "${@int(d.getVar('SUPERBIRD_ROOT_PART_SIZE')) * 1024}"
IMAGE_OVERHEAD_FACTOR = "1.0"
IMAGE_ROOTFS_EXTRA_SPACE = "0"
IMAGE_ROOTFS_SIZE = "${SIDETHING_ROOT_SLOT_KIB}"
IMAGE_ROOTFS_MAXSIZE = "${SIDETHING_ROOT_SLOT_KIB}"

# The partition layout pulls these in from the deploy folder.
do_image_wic[depends] += " \
    virtual/kernel:do_deploy \
    superbird-uenv:do_deploy \
    superbird-extlinux:do_deploy \
    superbird-logo:do_deploy \
"

# Goes to boot0 and boot1 in the full zip; it is not inside the wic.
EXTRA_IMAGEDEPENDS += "superbird-uboot"

# Print the root filesystem size against the slot, so every build log has it.
sidething_report_rootfs_size() {
    used_kib=$(du -sk ${IMAGE_ROOTFS} | cut -f1)
    slot_kib=$(expr ${SUPERBIRD_ROOT_PART_SIZE} \* 1024)
    bbnote "sidething: root filesystem ${used_kib} KiB of ${slot_kib} KiB slot"
}
ROOTFS_POSTPROCESS_COMMAND:append = " sidething_report_rootfs_size; "
do_rootfs[vardeps] += " sidething_report_rootfs_size "

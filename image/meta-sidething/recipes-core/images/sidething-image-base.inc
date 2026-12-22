# Shared by every Side Thing image. The board layer does the heavy lifting
# through its classes:
#   superbird-image           stamps build identity into the root filesystem
#   superbird-headroom-check  fails the build if the partition sizes leave no
#                             room for an A/B update
#   mainline-flashthing       packs the full flashthing zip
# and ours adds a second zip that leaves the data partition alone.

LICENSE = "GPL-3.0-only"

inherit core-image
inherit superbird-headroom-check superbird-image mainline-flashthing
inherit sidething-system-flashthing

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

# Root is a read-only ext4 that wic builds straight into both A/B slots.
# The slot size is fixed, so wic fails the build if the root filesystem
# outgrows SUPERBIRD_ROOT_PART_SIZE.
IMAGE_FSTYPES = "wic"
WKS_FILE = "superbird-mainline.wks.in"
IMAGE_OVERHEAD_FACTOR = "1.0"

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

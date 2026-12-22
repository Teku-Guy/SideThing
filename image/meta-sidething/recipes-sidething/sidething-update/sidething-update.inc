# An A/B update bundle (.swu) for one Side Thing image.
#
# All of the work is the board layer's: its superbird-bsp-update.inc stages
# the kernel partition image (boot.vfat) and our root filesystem, fills in
# its own sw-description and packs them with meta-swupdate's swupdate class.
# On the device, superbird-ota hands the bundle to SWUpdate, which writes the
# two partitions of the slot that is not running and then makes that slot the
# one to boot. The data partition is not touched. See image/README.md.
#
# The bundle is not signed: the board layer builds SWUpdate without signature
# checking and leaves SWUPDATE_SIGNING empty. Whoever can run superbird-ota as
# root on the device can install any bundle.
#
# The recipe that includes this file names the image in SIDETHING_UPDATE_IMAGE.

SIDETHING_UPDATE_IMAGE ??= ""
SUPERBIRD_OTA_SOURCE_IMAGE = "${SIDETHING_UPDATE_IMAGE}"

# The slot-sized .ext4 from sidething-image-base.inc, under the name the board
# layer's sw-description expects.
SUPERBIRD_OTA_SYSTEM_ARTIFACT = "${SUPERBIRD_OTA_SOURCE_LINKNAME}.ext4"
SUPERBIRD_OTA_SYSTEM_CPIO_NAME = "system.img"

require recipes-core/superbird-bsp-update/superbird-bsp-update.inc

SUMMARY = "Side Thing runtime"
DESCRIPTION = "What every Side Thing image carries: the board runtime, the \
Wayland compositor, the Chromium kiosk, the page it opens and our state \
directory. device-core joins this group with #28."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

inherit packagegroup

PACKAGES = "${PN}"

# Board runtime (USB gadget, data partition, clock, A/B slots and so on).
RDEPENDS:${PN} = "packagegroup-superbird-runtime"

# Graphics: Mesa (Panfrost), Weston in its kiosk configuration with no
# pointer, and the board layer's early framebuffer painter.
RDEPENDS:${PN} += " \
    mesa \
    weston \
    superbird-weston-init-kiosk \
    blank-cursor \
    cursor-suppress \
    superbird-fbpaint \
"

# Kiosk: the board layer's Chromium build and its launcher service.
RDEPENDS:${PN} += " \
    chromium-ozone-wayland \
    chromium-kiosk \
"

# Updates: the board layer's script that installs a .swu into the slot that
# is not running. It brings in swupdate-client. The runtime group above
# already carries SWUpdate itself; our drop-in closes its sockets to
# everyone but root.
RDEPENDS:${PN} += " \
    superbird-ota \
    sidething-swupdate-socket \
"

# Ours.
RDEPENDS:${PN} += " \
    sidething-placeholder-ui \
    sidething-state-dirs \
"

SUMMARY = "Side Thing runtime"
DESCRIPTION = "What every Side Thing image carries: the board runtime, the \
Wayland compositor, the Chromium kiosk, the page it opens, our state \
directory and the USB link without ADB. device-core joins this group with #28."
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

# SWUpdate comes with the runtime group above. v1 ships no update path
# (image/README.md, "Updates that keep data"), but the daemon is there, so
# our drop-in keeps its control sockets to root.
RDEPENDS:${PN} += "sidething-swupdate-socket"

# Ours.
RDEPENDS:${PN} += " \
    sidething-placeholder-ui \
    sidething-state-dirs \
    sidething-usb-ncm \
"

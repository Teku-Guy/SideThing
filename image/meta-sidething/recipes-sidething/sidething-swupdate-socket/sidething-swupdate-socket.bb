SUMMARY = "Keep SWUpdate's control sockets to root"
DESCRIPTION = "The board layer's runtime packagegroup installs SWUpdate, \
which accepts unsigned bundles. meta-swupdate's socket unit sets no mode, so \
systemd creates both sockets world-writable, and any local process could \
install a root filesystem. This drop-in makes the sockets root-only. Side \
Thing ships no update path yet; this only closes the door the board layer \
leaves open."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

SRC_URI = "file://root-only.conf"
S = "${UNPACKDIR}"

# Not allarch: it depends at run time on swupdate, which is built for the
# target, so the package takes the target's architecture as well.

do_install() {
    install -d ${D}${systemd_system_unitdir}/swupdate.socket.d
    install -m 0644 ${S}/root-only.conf \
        ${D}${systemd_system_unitdir}/swupdate.socket.d/10-sidething-root-only.conf
}

FILES:${PN} = "${systemd_system_unitdir}/swupdate.socket.d/10-sidething-root-only.conf"

RDEPENDS:${PN} = "swupdate"

SUMMARY = "Keep SWUpdate's control sockets to root"
DESCRIPTION = "meta-swupdate's socket unit sets no mode, so systemd creates \
both sockets world-writable, and the board layer's SWUpdate accepts unsigned \
bundles. Any local process could then install a root filesystem. This \
drop-in makes the sockets root-only; superbird-ota runs as root and is not \
affected."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

SRC_URI = "file://root-only.conf"
S = "${UNPACKDIR}"

inherit allarch

do_install() {
    install -d ${D}${systemd_system_unitdir}/swupdate.socket.d
    install -m 0644 ${S}/root-only.conf \
        ${D}${systemd_system_unitdir}/swupdate.socket.d/10-sidething-root-only.conf
}

FILES:${PN} = "${systemd_system_unitdir}/swupdate.socket.d/10-sidething-root-only.conf"

RDEPENDS:${PN} = "swupdate"

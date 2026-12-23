SUMMARY = "Side Thing writable state directory"
DESCRIPTION = "Creates the directory on the data partition where device-core \
keeps its config and the pairing token. A unit ordered after the data mount \
makes it at every boot if it is missing, so it also comes back after the \
partition is wiped."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

SRC_URI = " \
    file://sidething-state.tmpfiles.in \
    file://sidething-state-dirs.service.in \
"
S = "${UNPACKDIR}"

inherit allarch systemd

SYSTEMD_SERVICE:${PN} = "sidething-state-dirs.service"
SYSTEMD_AUTO_ENABLE = "enable"

# The sidething distro sets this; the default keeps the recipe valid elsewhere.
SIDETHING_STATE_DIR ??= "${localstatedir}/lib/sidething"

# Kept out of tmpfiles.d on purpose: systemd-tmpfiles-setup is not ordered
# after the data mount. Only our unit applies this file.
SIDETHING_STATE_TMPFILES = "${datadir}/sidething/state.tmpfiles"

do_install() {
    install -d ${D}${datadir}/sidething ${D}${systemd_system_unitdir}
    sed -e 's|@STATE_DIR@|${SIDETHING_STATE_DIR}|g' \
        ${S}/sidething-state.tmpfiles.in > ${D}${SIDETHING_STATE_TMPFILES}
    chmod 0644 ${D}${SIDETHING_STATE_TMPFILES}
    sed -e 's|@STATE_DIR@|${SIDETHING_STATE_DIR}|g' \
        -e 's|@BINDIR@|${bindir}|g' \
        -e 's|@CONF@|${SIDETHING_STATE_TMPFILES}|g' \
        ${S}/sidething-state-dirs.service.in \
        > ${D}${systemd_system_unitdir}/sidething-state-dirs.service
    chmod 0644 ${D}${systemd_system_unitdir}/sidething-state-dirs.service
}

FILES:${PN} = " \
    ${SIDETHING_STATE_TMPFILES} \
    ${systemd_system_unitdir}/sidething-state-dirs.service \
"

SUMMARY = "Side Thing writable state directory"
DESCRIPTION = "Creates the directory on the data partition where device-core \
keeps its config and the pairing token. systemd-tmpfiles makes it at every \
boot if it is missing, so it also comes back after the partition is wiped."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

SRC_URI = "file://sidething-state.conf.in"
S = "${UNPACKDIR}"

inherit allarch

# The sidething distro sets this; the default keeps the recipe valid elsewhere.
SIDETHING_STATE_DIR ??= "${localstatedir}/lib/sidething"

do_install() {
    install -d ${D}${nonarch_libdir}/tmpfiles.d
    sed -e 's|@STATE_DIR@|${SIDETHING_STATE_DIR}|g' \
        ${S}/sidething-state.conf.in \
        > ${D}${nonarch_libdir}/tmpfiles.d/sidething-state.conf
    chmod 0644 ${D}${nonarch_libdir}/tmpfiles.d/sidething-state.conf
}

FILES:${PN} = "${nonarch_libdir}/tmpfiles.d/sidething-state.conf"

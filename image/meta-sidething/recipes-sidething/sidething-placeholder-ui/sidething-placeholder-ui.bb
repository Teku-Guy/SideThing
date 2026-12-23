SUMMARY = "Side Thing placeholder page"
DESCRIPTION = "A single static page the kiosk opens until device-core serves \
the real UI (#28). It shows that the screen, touch and JavaScript work."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

SRC_URI = "file://index.html"
S = "${UNPACKDIR}"

inherit allarch

# The sidething distro sets this; the default keeps the recipe valid elsewhere.
SIDETHING_PLACEHOLDER_DIR ??= "${datadir}/sidething/placeholder"

do_install() {
    install -d ${D}${SIDETHING_PLACEHOLDER_DIR}
    install -m 0644 ${S}/index.html ${D}${SIDETHING_PLACEHOLDER_DIR}/index.html
}

FILES:${PN} = "${SIDETHING_PLACEHOLDER_DIR}"

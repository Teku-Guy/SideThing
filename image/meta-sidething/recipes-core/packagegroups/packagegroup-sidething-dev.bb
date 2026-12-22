SUMMARY = "Side Thing development extras"
DESCRIPTION = "Tools for working on a device over SSH. Only in sidething-dev-image."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

inherit packagegroup

PACKAGES = "${PN}"

# rsync: push UI and core builds without reflashing (the dev sync mode of #26).
# evtest: read the dial, buttons and touch events (#3).
# htop, strace, iproute2: memory budgets and debugging.
RDEPENDS:${PN} = " \
    rsync \
    evtest \
    htop \
    strace \
    iproute2 \
"

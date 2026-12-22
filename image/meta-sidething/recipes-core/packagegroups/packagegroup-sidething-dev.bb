SUMMARY = "Side Thing development extras"
DESCRIPTION = "Tools for working on a device over SSH, and \
root-only sockets for the SWUpdate daemon that runs there. Only in sidething-dev-image."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

inherit packagegroup

PACKAGES = "${PN}"

# rsync: for the dev sync mode of #26, which is not written yet.
# evtest: read the dial, buttons and touch events (#3).
# htop, strace, iproute2: memory budgets and debugging.
RDEPENDS:${PN} = " \
    rsync \
    evtest \
    htop \
    strace \
    iproute2 \
"

# SWUpdate comes with the board layer's runtime group and runs in the dev
# image, so our drop-in keeps its control sockets to root. sidething-image
# masks SWUpdate instead and does not need this. v1 ships no update path
# (image/README.md, "Updates that keep data").
RDEPENDS:${PN} += "sidething-swupdate-socket"

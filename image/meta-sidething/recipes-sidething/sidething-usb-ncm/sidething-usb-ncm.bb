SUMMARY = "Bring the USB network link up when ADB is switched off"
DESCRIPTION = "The board layer's USB gadget has two functions, the CDC-NCM \
network link and ADB, and it leaves the last step (binding the gadget to the \
USB controller) to adbd's unit. With ADB switched off there would be no USB \
link at all. This unit takes the ADB function out of the gadget and does the \
bind itself. It is in both images and does nothing while \
/etc/usb-debugging-enabled exists, so the dev image as built still binds \
through adbd; on the dev image it can be rehearsed (see image/README.md)."
LICENSE = "GPL-3.0-only"
LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/GPL-3.0-only;md5=c79ff39f19dfec6d293b95dea7b07891"

SRC_URI = " \
    file://sidething-usb-ncm.sh.in \
    file://sidething-usb-ncm.service.in \
"
S = "${UNPACKDIR}"

inherit systemd

SYSTEMD_SERVICE:${PN} = "sidething-usb-ncm.service"
SYSTEMD_AUTO_ENABLE = "enable"

# The gadget's configfs directory is named after this. The sidething distro
# sets it; the default is the board layer's.
SUPERBIRD_USB_GADGET_NAME ??= "Superbird"

do_install() {
    install -d ${D}${libexecdir} ${D}${systemd_system_unitdir}
    sed -e 's|@GADGET@|${SUPERBIRD_USB_GADGET_NAME}|g' \
        ${S}/sidething-usb-ncm.sh.in > ${D}${libexecdir}/sidething-usb-ncm
    chmod 0755 ${D}${libexecdir}/sidething-usb-ncm
    sed -e 's|@LIBEXECDIR@|${libexecdir}|g' \
        ${S}/sidething-usb-ncm.service.in \
        > ${D}${systemd_system_unitdir}/sidething-usb-ncm.service
    chmod 0644 ${D}${systemd_system_unitdir}/sidething-usb-ncm.service
}

FILES:${PN} = " \
    ${libexecdir}/sidething-usb-ncm \
    ${systemd_system_unitdir}/sidething-usb-ncm.service \
"

# The gadget this finishes. mountpoint and umount are already in every image
# (the board layer's own gadget script uses them).
RDEPENDS:${PN} = "superbird-usb-gadget"

SUMMARY = "Side Thing image"
DESCRIPTION = "Boots into the Chromium kiosk on the Car Thing's screen. \
Read-only root, writable state on the data partition. No SSH server, no \
ADB and no password login."

require sidething-image-base.inc

# The board layer's kas file gives every image an SSH server, an empty root
# password and a root shell on the serial console through
# EXTRA_IMAGE_FEATURES. This image takes all of that back out. :remove is
# applied last, so it wins wherever the feature was added (local.conf, a kas
# file, a class), and sidething-dev-image is not affected.
SIDETHING_OPEN_LOGIN_FEATURES = " \
    ssh-server-openssh \
    ssh-server-dropbear \
    allow-empty-password \
    allow-root-login \
    empty-root-password \
    serial-autologin-root \
"
IMAGE_FEATURES:remove = "${SIDETHING_OPEN_LOGIN_FEATURES}"

# ADB is the other open door: the board layer's USB gadget package depends on
# adbd, which gives a root shell over the cable to anyone, with no key or
# password. The package cannot be left out without changing the board layer's
# recipe, so take the daemon, the file that switches it on and its place in
# the boot out of this image. sidething-usb-ncm then brings the USB network
# link up, which adbd's unit would otherwise have done.
IMAGE_INSTALL:append = " sidething-usb-ncm"

sidething_drop_adbd() {
    rm -f ${IMAGE_ROOTFS}${bindir}/adbd
    rm -f ${IMAGE_ROOTFS}${sysconfdir}/usb-debugging-enabled
    find ${IMAGE_ROOTFS}${sysconfdir}/systemd/system -name android-tools-adbd.service -delete
}

# Nothing listens for SSH here, so mDNS must not announce it.
sidething_drop_ssh_advert() {
    rm -f ${IMAGE_ROOTFS}${sysconfdir}/avahi/services/ssh.service
}

# Fail the build if an open login comes back, whatever brought it in.
sidething_check_locked_down() {
    shadow=${IMAGE_ROOTFS}${sysconfdir}/shadow
    passwd=${IMAGE_ROOTFS}${sysconfdir}/passwd
    if [ ! -f "$shadow" ] || [ ! -f "$passwd" ]; then
        bbfatal "sidething-image: no passwd or shadow file to check"
    fi
    open=$(awk -F: '$2 == "" { print $1 }' "$shadow" "$passwd" | sort -u | tr '\n' ' ')
    if [ -n "$open" ]; then
        bbfatal "sidething-image: accounts with an empty password: $open"
    fi
    for server in sshd dropbear; do
        if [ -e ${IMAGE_ROOTFS}${sbindir}/$server ]; then
            bbfatal "sidething-image: SSH server $server is installed"
        fi
    done
    if [ -e ${IMAGE_ROOTFS}${bindir}/adbd ] || [ -e ${IMAGE_ROOTFS}${sysconfdir}/usb-debugging-enabled ]; then
        bbfatal "sidething-image: adbd is installed or switched on"
    fi
    if [ ! -e ${IMAGE_ROOTFS}${systemd_system_unitdir}/sidething-usb-ncm.service ]; then
        bbfatal "sidething-image: nothing would bind the USB gadget without adbd"
    fi
    if grep -rqs -e '--autologin' \
        ${IMAGE_ROOTFS}${systemd_system_unitdir}/serial-getty@.service \
        ${IMAGE_ROOTFS}${systemd_system_unitdir}/getty@.service; then
        bbfatal "sidething-image: a console logs in without a password"
    fi
}

ROOTFS_POSTPROCESS_COMMAND:append = " sidething_drop_adbd; sidething_drop_ssh_advert; sidething_check_locked_down; "

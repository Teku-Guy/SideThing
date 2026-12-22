SUMMARY = "Side Thing image"
DESCRIPTION = "Boots into the Chromium kiosk on the Car Thing's screen. \
Read-only root, writable state on the data partition. No SSH server and no \
password login."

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
    if grep -rqs -e '--autologin' \
        ${IMAGE_ROOTFS}${systemd_system_unitdir}/serial-getty@.service \
        ${IMAGE_ROOTFS}${systemd_system_unitdir}/getty@.service; then
        bbfatal "sidething-image: a console logs in without a password"
    fi
}

ROOTFS_POSTPROCESS_COMMAND:append = " sidething_drop_ssh_advert; sidething_check_locked_down; "

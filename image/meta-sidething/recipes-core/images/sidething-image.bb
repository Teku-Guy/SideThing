SUMMARY = "Side Thing image"
DESCRIPTION = "Boots into the Chromium kiosk on the Car Thing's screen. \
Read-only root, writable state on the data partition. No SSH server, no \
ADB and no password login. Flash sidething-dev-image first: see \
image/README.md."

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

# ADB is the other open door: adbd gives a root shell over the cable to
# anyone, with no key or password. The board layer's USB gadget package has a
# hard runtime dependency on it, so the package cannot be kept out:
# PACKAGE_EXCLUDE would stop the root filesystem build, and a bbappend would
# change the package for sidething-dev-image too, which must keep ADB. So
# the files are deleted here, in this image's own root filesystem step, and
# the dev image is built exactly as before. The package manifest still lists
# android-tools-adbd; the build check below proves the files are gone.
# Without /etc/usb-debugging-enabled, sidething-usb-ncm (in both images)
# brings the USB network link up in adbd's place.
sidething_drop_adbd() {
    rm -f ${IMAGE_ROOTFS}${bindir}/adbd
    rm -f ${IMAGE_ROOTFS}${sysconfdir}/usb-debugging-enabled
    find ${IMAGE_ROOTFS}${sysconfdir}/systemd/system -name android-tools-adbd.service -delete
}

# The board layer can save "host" as the USB port's role on the data
# partition and apply it at every boot (superbird-usb-role.service). In host
# role there is no gadget, so this image would have no USB link and no way to
# change the role back. Mask the unit so this image always boots in device
# role. The role can still be switched by hand at run time, but this image
# has no shell to do it from.
sidething_mask_usb_role() {
    find ${IMAGE_ROOTFS}${sysconfdir}/systemd/system -name superbird-usb-role.service -delete
    ln -s /dev/null ${IMAGE_ROOTFS}${sysconfdir}/systemd/system/superbird-usb-role.service
}

# SWUpdate comes with the board layer's runtime group and accepts unsigned
# updates. We ship no update path yet, and if its socket unit failed the
# daemon would open world-writable sockets by itself, so mask both units.
sidething_mask_swupdate() {
    for unit in swupdate.service swupdate.socket; do
        find ${IMAGE_ROOTFS}${sysconfdir}/systemd/system -name $unit -delete
        ln -s /dev/null ${IMAGE_ROOTFS}${sysconfdir}/systemd/system/$unit
    done
}

# mDNS adverts for services that do not run in this image: SSH (no server)
# and the board layer's web advert (nothing listens on its port; device-core
# will add its own advert with #28).
sidething_drop_adverts() {
    rm -f ${IMAGE_ROOTFS}${sysconfdir}/avahi/services/ssh.service
    rm -f ${IMAGE_ROOTFS}${sysconfdir}/avahi/services/http.service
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
    # Nor may any account have a working password: only locked entries, which
    # start with * or !, are allowed.
    usable=$(awk -F: '$2 !~ /^[*!]/ { print $1 }' "$shadow" | tr '\n' ' ')
    if [ -n "$usable" ]; then
        bbfatal "sidething-image: accounts with a password that works: $usable"
    fi
    # A hash also works from passwd itself: login only looks in shadow when
    # the field there is x.
    usable=$(awk -F: '$2 != "x" && $2 !~ /^[*!]/ { print $1 }' "$passwd" | tr '\n' ' ')
    if [ -n "$usable" ]; then
        bbfatal "sidething-image: accounts with a password in passwd: $usable"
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
    # Being installed is not enough: with the unit switched off or its script
    # gone, the device would boot with no USB link and no way in.
    if [ ! -L ${IMAGE_ROOTFS}${sysconfdir}/systemd/system/multi-user.target.wants/sidething-usb-ncm.service ]; then
        bbfatal "sidething-image: sidething-usb-ncm.service is not enabled"
    fi
    # Anything of that name under /etc replaces the unit: a link to /dev/null
    # or an empty file masks it.
    if [ -e ${IMAGE_ROOTFS}${sysconfdir}/systemd/system/sidething-usb-ncm.service ] || [ -L ${IMAGE_ROOTFS}${sysconfdir}/systemd/system/sidething-usb-ncm.service ]; then
        bbfatal "sidething-image: sidething-usb-ncm.service is masked or replaced"
    fi
    if [ ! -f ${IMAGE_ROOTFS}${libexecdir}/sidething-usb-ncm ] || [ ! -x ${IMAGE_ROOTFS}${libexecdir}/sidething-usb-ncm ]; then
        bbfatal "sidething-image: ${libexecdir}/sidething-usb-ncm is missing or not executable"
    fi
    if [ "$(readlink ${IMAGE_ROOTFS}${sysconfdir}/systemd/system/superbird-usb-role.service)" != /dev/null ]; then
        bbfatal "sidething-image: a saved USB host role could still be applied at boot"
    fi
    for unit in swupdate.service swupdate.socket; do
        if [ "$(readlink ${IMAGE_ROOTFS}${sysconfdir}/systemd/system/$unit)" != /dev/null ]; then
            bbfatal "sidething-image: $unit is not masked"
        fi
    done
    # Every getty line in both unit trees, drop-ins included, comments left
    # out. agetty takes the user name after --autologin (or a shortened form:
    # no other long option starts with "a"), after -a with or without a space,
    # after -a behind other one-letter flags (-Ja), or as the credential
    # agetty.autologin.
    # systemd joins a line ending in a backslash with the next one, so do the
    # same before looking: the option may sit on a continuation line.
    if find ${IMAGE_ROOTFS}${systemd_system_unitdir} ${IMAGE_ROOTFS}${sysconfdir}/systemd/system \
            -type f -exec sed -e ':a' -e '/\\$/N' -e 's/\\\n/ /' -e 'ta' '{}' + 2>/dev/null \
        | grep -e 'getty' \
        | grep -vE -e '^[[:space:]]*[#;]' \
        | grep -qE -e "autologin|[[:space:]\"'](--a|-[8cEhiJmnNpRsUw]*a)"; then
        bbfatal "sidething-image: a console logs in without a password"
    fi
}

ROOTFS_POSTPROCESS_COMMAND:append = " sidething_drop_adbd; sidething_mask_usb_role; sidething_mask_swupdate; sidething_drop_adverts; sidething_check_locked_down; "

# BitBake does not look inside the functions a command list names, so without
# this an edit to one of them would not rebuild the root filesystem and the
# check would silently keep its old form.
do_rootfs[vardeps] += " \
    sidething_drop_adbd \
    sidething_mask_usb_role \
    sidething_mask_swupdate \
    sidething_drop_adverts \
    sidething_check_locked_down \
"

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

# systemd's debug-shell.service is a root shell on /dev/tty9 with no password.
# It is installed but not enabled; masked, nothing can start it either, not
# even systemd.debug_shell on the kernel command line. (That command line is in
# the board layer's extlinux.conf; image/tests/check_built_images.py reads it.)
sidething_mask_debug_shell() {
    find ${IMAGE_ROOTFS}${sysconfdir}/systemd/system -name debug-shell.service -delete
    ln -s /dev/null ${IMAGE_ROOTFS}${sysconfdir}/systemd/system/debug-shell.service
}

# mDNS adverts for services that do not run in this image: SSH (no server)
# and the board layer's web advert (nothing listens on its port; device-core
# will add its own advert with #28).
sidething_drop_adverts() {
    rm -f ${IMAGE_ROOTFS}${sysconfdir}/avahi/services/ssh.service
    rm -f ${IMAGE_ROOTFS}${sysconfdir}/avahi/services/http.service
}

# Fail the build if an open login comes back, whatever brought it in. The rules
# are in a script of their own so that image/tests can run them without a build.
SIDETHING_LOCK_CHECK = "${THISDIR}/files/sidething-check-locked-down.sh"
sidething_check_locked_down() {
    if ! problem=$(bindir="${bindir}" sbindir="${sbindir}" sysconfdir="${sysconfdir}" \
            libexecdir="${libexecdir}" systemd_system_unitdir="${systemd_system_unitdir}" \
            sh "${SIDETHING_LOCK_CHECK}" "${IMAGE_ROOTFS}" 2>&1); then
        bbfatal "$problem"
    fi
}

ROOTFS_POSTPROCESS_COMMAND:append = " sidething_drop_adbd; sidething_mask_usb_role; sidething_mask_swupdate; sidething_mask_debug_shell; sidething_drop_adverts; sidething_check_locked_down; "

# BitBake does not look inside the functions a command list names, so without
# this an edit to one of them would not rebuild the root filesystem and the
# check would silently keep its old form.
do_rootfs[vardeps] += " \
    sidething_drop_adbd \
    sidething_mask_usb_role \
    sidething_mask_swupdate \
    sidething_mask_debug_shell \
    sidething_drop_adverts \
    sidething_check_locked_down \
"
# Nor does it look inside a script a function runs: this makes an edit to the
# script count too.
do_rootfs[file-checksums] += "${SIDETHING_LOCK_CHECK}:True"

#!/bin/sh
# Check that a built root filesystem has no open login and that its USB link
# would come up. Prints the first problem and exits 1, or exits 0.
#
#   sidething-check-locked-down.sh ROOTFS
#
# The directory names come from the environment, under BitBake's names:
# bindir, sbindir, sysconfdir, libexecdir, systemd_system_unitdir.
#
# sidething-image.bb runs this at the end of its root filesystem build. The
# tests are in image/tests/test_locked_down.py: add a case there first when
# teaching this about a new door.
set -eu
# Byte by byte, so an odd character in a unit cannot hide the rest of it.
export LC_ALL=C

rootfs=${1:?usage: sidething-check-locked-down.sh ROOTFS}
bin=$rootfs${bindir:?}
sbin=$rootfs${sbindir:?}
etc=$rootfs${sysconfdir:?}
units=$rootfs${systemd_system_unitdir:?}
ncm_script=${libexecdir:?}/sidething-usb-ncm
etc_units=$etc/systemd/system

fail() {
    echo "sidething-image: $*" >&2
    exit 1
}

# True for a link too, even if it points nowhere: an absolute link in this tree
# is read against the build PC's root here, but works on the device.
present() {
    [ -e "$1" ] || [ -L "$1" ]
}

shadow=$etc/shadow
passwd=$etc/passwd
if [ ! -f "$shadow" ] || [ ! -f "$passwd" ]; then
    fail "no passwd or shadow file to check"
fi
open=$(awk -F: '$2 == "" { print $1 }' "$shadow" "$passwd" | sort -u | tr '\n' ' ')
if [ -n "$open" ]; then
    fail "accounts with an empty password: $open"
fi
# Nor may any account have a working password: only locked entries, which
# start with * or !, are allowed.
usable=$(awk -F: '$2 !~ /^[*!]/ { print $1 }' "$shadow" | tr '\n' ' ')
if [ -n "$usable" ]; then
    fail "accounts with a password that works: $usable"
fi
# A hash also works from passwd itself: login only looks in shadow when
# the field there is x.
usable=$(awk -F: '$2 != "x" && $2 !~ /^[*!]/ { print $1 }' "$passwd" | tr '\n' ' ')
if [ -n "$usable" ]; then
    fail "accounts with a password in passwd: $usable"
fi

for server in sshd dropbear; do
    if present "$sbin/$server"; then
        fail "SSH server $server is installed"
    fi
done
if present "$bin/adbd" || present "$etc/usb-debugging-enabled"; then
    fail "adbd is installed or switched on"
fi

if [ ! -e "$units/sidething-usb-ncm.service" ]; then
    fail "nothing would bind the USB gadget without adbd"
fi
# Being installed is not enough: with the unit switched off or its script
# gone, the device would boot with no USB link and no way in.
if [ ! -L "$etc_units/multi-user.target.wants/sidething-usb-ncm.service" ]; then
    fail "sidething-usb-ncm.service is not enabled"
fi
# Anything of that name under /etc replaces the unit: a link to /dev/null
# or an empty file masks it.
if present "$etc_units/sidething-usb-ncm.service"; then
    fail "sidething-usb-ncm.service is masked or replaced"
fi
if [ ! -f "$rootfs$ncm_script" ] || [ ! -x "$rootfs$ncm_script" ]; then
    fail "$ncm_script is missing or not executable"
fi

if [ "$(readlink "$etc_units/superbird-usb-role.service")" != /dev/null ]; then
    fail "a saved USB host role could still be applied at boot"
fi
for unit in swupdate.service swupdate.socket; do
    if [ "$(readlink "$etc_units/$unit")" != /dev/null ]; then
        fail "$unit is not masked"
    fi
done

# Every getty line in both unit trees, drop-ins included, comments left
# out. agetty takes the user name after --autologin (or a shortened form:
# no other long option starts with "a"), after -a with or without a space,
# after -a behind other one-letter flags (-Ja), or as the credential
# agetty.autologin.
# systemd drops comment lines first, also between the parts of a continued
# line, and then joins a line ending in a backslash with the next one. Do the
# same, in that order: the option may sit on a continuation line.
if find "$units" "$etc_units" -type f -exec grep -ahvE -e '^[[:space:]]*[#;]' '{}' + \
    | sed -e ':a' -e '/\\$/N' -e 's/\\\n/ /' -e 'ta' \
    | grep -a -e 'getty' \
    | grep -aqE -e "autologin|[[:space:]\"'](--a|-[8cEhiJmnNpRsUw]*a)"; then
    fail "a console logs in without a password"
fi

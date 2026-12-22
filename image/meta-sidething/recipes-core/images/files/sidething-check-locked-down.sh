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

# The USB link needs three units: one builds the gadget, one binds it, one
# configures the network on it. If any does not run, the device boots with no
# USB link and no way in.
for unit in sidething-usb-ncm superbird-usb-gadget systemd-networkd; do
    if [ ! -f "$units/$unit.service" ] || [ ! -s "$units/$unit.service" ]; then
        fail "$unit.service is missing, so there would be no USB link"
    fi
    if [ ! -L "$etc_units/multi-user.target.wants/$unit.service" ]; then
        fail "$unit.service is not enabled"
    fi
    # Anything of that name under /etc replaces the unit: a link to /dev/null
    # or an empty file masks it.
    if present "$etc_units/$unit.service"; then
        fail "$unit.service is masked or replaced"
    fi
    # A drop-in can switch a unit off too. systemd reads them from NAME.service.d,
    # from the shorter names that end in a dash (sidething-.service.d), and from
    # service.d for every service. We ship none of these.
    for tree in "$units" "$etc_units"; do
        name=$unit
        drop_ins="service.d $unit.service.d"
        while [ "$name" != "${name%-*}" ]; do
            name=${name%-*}
            drop_ins="$drop_ins $name-.service.d"
        done
        for drop_in in $drop_ins; do
            if present "$tree/$drop_in"; then
                fail "$unit.service is changed by a drop-in in $drop_in"
            fi
        done
    done
done
if [ ! -f "$rootfs$ncm_script" ] || [ ! -x "$rootfs$ncm_script" ]; then
    fail "$ncm_script is missing or not executable"
fi

if [ "$(readlink "$etc_units/superbird-usb-role.service")" != /dev/null ]; then
    fail "a saved USB host role could still be applied at boot"
fi
for unit in swupdate.service swupdate.socket debug-shell.service; do
    if [ "$(readlink "$etc_units/$unit")" != /dev/null ]; then
        fail "$unit is not masked"
    fi
done

# The getty units import every credential named agetty.* or login.*, and
# systemd-sysusers can take a password from one. We ship none, so any file in
# the folders systemd searches for them is a mistake.
for store in "$etc/credstore" "$etc/credstore.encrypted" \
        "${units%/systemd/system}/credstore" "${units%/systemd/system}/credstore.encrypted"; do
    if [ -L "$store" ]; then
        fail "a credential store is a link: ${store#"$rootfs"}"
    fi
    if [ -d "$store" ]; then
        found=$(find "$store" ! -type d)
        if [ -n "$found" ]; then
            fail "a credential is installed: ${found#"$rootfs"}"
        fi
    fi
done

# Every line of every unit, drop-ins included. systemd drops comment lines
# first, also between the parts of a continued line, and then joins a line
# ending in a backslash with the next one. Do the same, in that order: an
# option may sit on a continuation line.
unit_lines() {
    find "$units" "$etc_units" -type f -exec grep -ahvE -e '^[[:space:]]*[#;]' '{}' + \
        | sed -e ':a' -e '/\\$/N' -e 's/\\\n/ /' -e 'ta'
}

# agetty: --autologin (-a), --skip-login (-n) and --login-program (-l), each
# also in its shortest unique long form, with or without quotes, and behind
# other one-letter flags (-Ja). "autologin" alone also finds the credential
# agetty.autologin.
flags='[8cEhiJmnNpRsUw]*'
if unit_lines | grep -a -e 'getty' \
    | grep -aqE -e "autologin|[[:space:]\"'](--a|--sk|--login-pr|-${flags}[anl])"; then
    fail "a console logs in without a password"
fi
# agetty -o hands its value to login, where -f means "already logged in".
if unit_lines | grep -a -e 'getty' \
    | grep -aqE -e "[[:space:]\"'](--login-o[a-z-]*|-${flags}o)[=[:space:]]*[\"']?[^\"']*-[pH]*f"; then
    fail "a console logs in without a password"
fi
# The same -f where a unit runs login itself, and the credential for it.
if unit_lines | grep -aqE \
    -e "^[[:space:]]*Exec.*[^[:alnum:]_]login(\.[[:alnum:]-]+)?[\"']?[[:space:]].*-[pH]*f" \
    -e 'login\.noauth'; then
    fail "a console logs in without a password"
fi
# Emergency and rescue mode ask for root's password. With root locked they
# give no shell, unless sulogin is told to do it anyway.
if unit_lines | grep -aqE -e 'SYSTEMD_SULOGIN_FORCE' \
    -e "sulogin(\.[[:alnum:]-]+)?[\"']?[[:space:]].*(--f|-p?e)"; then
    fail "emergency or rescue mode gives a shell without a password"
fi

SUMMARY = "Side Thing development image"
DESCRIPTION = "sidething-image plus SSH with a passwordless root login over \
the USB link and a few tools. Never for a device that leaves the desk."

require sidething-image-base.inc

# Stated here, not left to the board layer's kas file, so the open login is
# this image's own choice. sidething-image removes the same features.
IMAGE_FEATURES += " \
    ssh-server-openssh \
    allow-empty-password \
    allow-root-login \
    empty-root-password \
    serial-autologin-root \
"

IMAGE_INSTALL:append = " packagegroup-sidething-dev"

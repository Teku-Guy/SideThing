SUMMARY = "Side Thing development image"
DESCRIPTION = "sidething-image plus SSH with a passwordless root login over \
the USB link and a few tools. Never for a device that leaves the desk."

require sidething-image-base.inc

# Stated here so the dev image keeps SSH after the release image is locked down.
IMAGE_FEATURES += " \
    ssh-server-openssh \
    allow-empty-password \
    allow-root-login \
    empty-root-password \
    serial-autologin-root \
"

IMAGE_INSTALL:append = " packagegroup-sidething-dev"

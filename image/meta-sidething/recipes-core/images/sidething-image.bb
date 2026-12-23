SUMMARY = "Side Thing image"
DESCRIPTION = "Boots into the Chromium kiosk on the Car Thing's screen. \
Read-only root, writable state on the data partition."

require sidething-image-base.inc

# Bring-up note: the board layer's kas file adds an SSH server and an empty
# root password to every image through EXTRA_IMAGE_FEATURES, so this image has
# them too for now. #26 must override that before a release.

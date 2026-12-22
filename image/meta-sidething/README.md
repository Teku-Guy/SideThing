# meta-sidething

Side Thing's Yocto layer. It sits on top of `meta-superbird` (the Car Thing board layer from
[yocto-superbird](https://github.com/JoeyEamigh/yocto-superbird)) and holds only what makes
the image ours. GPL-3.0, like the rest of `image/`. We inherit the board layer's classes and install its packages. No file was copied
from yocto-superbird or Nocturne, but an image recipe on this board layer has to name the
same classes, packages and variables as the board layer's own images, so
`sidething-image-base.inc` and the packagegroups look like theirs in places.

How to build and flash, and what survives a flash: [../README.md](../README.md).

## What is in it

| Path | What it does |
| --- | --- |
| `conf/distro/sidething.conf` | The `sidething` distro: `superbird.conf` plus our hostname, USB names, kiosk URL and state directory |
| `recipes-core/images/sidething-image-base.inc` | Shared image settings: package list, read-only ext4 root, partition layout, the flashthing zip |
| `recipes-core/images/sidething-image.bb` | The image that boots into the kiosk |
| `recipes-core/images/sidething-dev-image.bb` | The same plus SSH root login and `packagegroup-sidething-dev` |
| `recipes-core/packagegroups/packagegroup-sidething-core.bb` | Board runtime, Weston, Chromium kiosk, our page and state directory |
| `recipes-core/packagegroups/packagegroup-sidething-dev.bb` | `rsync`, `evtest`, `htop`, `strace`, `iproute2`. Why each: `rsync` for the coming dev sync mode, `evtest` to read dial, button and touch events (#3), the rest to measure memory and debug |
| `recipes-sidething/sidething-placeholder-ui/` | The static 800x480 page the kiosk opens until `device-core` serves the real UI (#28) |
| `recipes-sidething/sidething-state-dirs/` | A `tmpfiles.d` entry that creates `/var/lib/sidething` (mode 0700) on the data partition |

## Settings

Set in `conf/distro/sidething.conf`:

| Variable | Value | Used by |
| --- | --- | --- |
| `SUPERBIRD_HOSTNAME` | `sidething` | `/etc/hostname`, mDNS name |
| `SUPERBIRD_USB_GADGET_NAME` | `sidething` | a directory name under configfs; **no spaces**, the board layer's scripts use it unquoted |
| `SUPERBIRD_USB_GADGET_MANUFACTURER`, `SUPERBIRD_USB_GADGET_PRODUCT`, `SUPERBIRD_MDNS_SERVICE_NAME` | `Side Thing` | what the PC shows for the USB device and the mDNS service |
| `CHROMIUM_KIOSK_URL` | `file:///usr/share/sidething/placeholder/index.html` | baked into `/etc/default/chromium-kiosk` by the board layer's `chromium-kiosk` recipe |
| `SIDETHING_PLACEHOLDER_DIR` | `/usr/share/sidething/placeholder` | `sidething-placeholder-ui` |
| `SIDETHING_STATE_DIR` | `/var/lib/sidething` | `sidething-state-dirs`; `device-core` will read its config and token here |

Everything else (partition sizes, Chromium build options, boot policy) is inherited from
`superbird.conf` unchanged, which is also what lets the build reuse the board layer's
prebuilt shared state instead of compiling Chromium.

## Adding to it

- A new recipe goes under `recipes-sidething/<name>/`. Add its package to
  `packagegroup-sidething-core` (or `-dev`), not to the image recipes.
- `device-core` (#28) will be a Rust recipe here plus a systemd unit; the kiosk URL then
  changes from the placeholder file to its local address.
- If a file is ever adapted from Nocturne's `meta-nocturne`, keep its `COPYING.MIT` notice
  next to it. Never copy from yocto-superbird: it has no licence file
  ([flash-licences.md](../../docs/research/flash-licences.md)).

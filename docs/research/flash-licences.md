# Licences for anything #25 would reuse (research for #29)

Split out from [nocturne-flash.md](nocturne-flash.md); the source repos and commit-pinned
link prefixes (`N:`, `B:`, `F:`, `T:`, `S:`) are defined there. No licence text was copied
into this file and no repo was cloned — the claims come from listing the trees at the pinned
commits.

Anything copied from Nocturne goes under our `image/`, which is GPL-3.0. flashthing is MIT,
so it need not live under `image/`; we would not copy it anyway, only run `flashthing-cli`.

| Path upstream | Licence | Where that licence comes from |
| --- | --- | --- |
| `usenocturne/nocturne` : `image/kas/*.yml`, `image/Justfile`, `image/scripts/*` | GPL-3.0 | folder licence file [N: image/LICENSE](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/LICENSE) and [N: image/README.md#L181-L183](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/README.md#L181-L183) |
| `usenocturne/nocturne` : `image/meta-nocturne/**` (distro conf, image recipes, `.wks.in`) | upstream says MIT for the layer, and the layer ships an MIT file, but the same files sit inside `image/`, whose licence file says GPL-3.0. If we copy any, keep upstream's `COPYING.MIT` and its notices with them | [N: image/meta-nocturne/README.md#L88-L90](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/README.md#L88-L90), [N: image/meta-nocturne/COPYING.MIT](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/COPYING.MIT), [N: image/LICENSE](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/LICENSE) |
| `usenocturne/nocturne` : whole repo | GPL-3.0 claimed in the README; **no licence file at the repo root** | [N: README.md#L206-L208](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/README.md#L206-L208). Listing the tree at this commit, the licence blobs are `image/LICENSE`, `image/meta-nocturne/COPYING.MIT`, `packages/ui/LICENSE` and vendored third-party files |
| `JoeyEamigh/yocto-superbird` : `meta-superbird/**` (classes, distro conf, wks, recipes) | **no licence file for the layer**; README says MIT | [B: README.md#L139-L142](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/README.md#L139-L142). The only licence blob in the whole tree at this commit is a vendored `meta-bridgething/recipes-devtools/bun-native/files/LICENSE.md` |
| `JoeyEamigh/yocto-superbird` : `meta-superbird/recipes-bsp/superbird-stock-firmware/files/*.dump` (4 MiB each, vendored in git) | `CLOSED` | [B: meta-superbird/recipes-bsp/superbird-stock-firmware/superbird-stock-firmware.bb#L1-L9](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-stock-firmware/superbird-stock-firmware.bb#L1-L9) |
| `JoeyEamigh/flashthing` : `lib/`, `cli/`, `docs/` | MIT | [F: LICENSE](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/LICENSE) |
| `ThingLabsOSS/superbird-fip-tools` (fetched by the build; the repo also carries `stock.bootloader.bin` and `keys/aml-user-key.sig`) | MIT; recipe declares MIT for the tool | [FIP: LICENSE](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/LICENSE), [B: meta-superbird/recipes-bsp/superbird-fip-tools/superbird-fip-tools-native_git.bb#L3-L7](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-fip-tools/superbird-fip-tools-native_git.bb#L3-L7), install of the blob at [#L36-L38](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-fip-tools/superbird-fip-tools-native_git.bb#L36-L38) |
| `ThingLabsOSS/superbird-uboot` (fetched, not copied) | not checked | [B: meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L10](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L10) |
| `addidotlol/terbium` : whole repo | **no licence file**, so do not copy its code. Cite it | Listing the tree at this commit with a case-insensitive name search finds no `LICENSE`, `LICENSE.md`, `COPYING` or similar ([T: tree at `419da73`](https://github.com/addidotlol/terbium/tree/419da73c8f6f9103e52fa64bf64db7408522c183)). Its own manifest index carries `"license": null` ([T: static/manifests/default.json#L11](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/static/manifests/default.json#L11)) |

One licence fact that matters for #25. `superbird-boot.bin`, the file written to `boot0`
and `boot1`, is **not** blob-free. The build signs mainline U-Boot into a FIP and then
combines it with a stock Amlogic bootloader image: `fip-tool sign ... && fip-tool flash ours
--stock-bootloader .../stock.bootloader.bin --signed-fip ...`
([B: meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L20-L31](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L20-L31)).
So "mainline U-Boot" means mainline as BL33; the first stages are still vendor firmware,
and the board layer also keeps the stock `bootloader.dump` and `fip_a/b.dump` under
`LICENSE = "CLOSED"`. Do not commit any of those into this repo.

Practical rule: copy Nocturne files only under `image/`, each with its upstream licence notice.
Our GPL-3.0 licence on that folder covers our own work and does not replace an MIT notice. Do not copy
files out of `meta-superbird`, because that repo has no licence file, so nothing grants us
the copy; reference it the way Nocturne does, as an external layer pinned by commit
([N: image/kas/nocturne.yml#L32-L38](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/kas/nocturne.yml#L32-L38)).

Not verified: no licence claim here was confirmed with upstream. The two repo-wide claims
(`usenocturne/nocturne` GPL-3.0, `JoeyEamigh/yocto-superbird` MIT) rest on README text, not
on a licence file for the whole repo.

# Car Thing hardware

| Part | Spec |
| --- | --- |
| SoC | Amlogic S905D2, quad Cortex-A53, arm64 |
| RAM | 512 MB |
| Storage | 4 GB eMMC, A/B boot partitions |
| Display | 4" 800x480 touchscreen (native portrait 480x800) |
| Inputs | Rotary dial with push, 4 preset buttons (1-4 from left), settings/back button |
| Audio | Mic array + DSP, no speaker |
| Radios | Bluetooth works; Wi-Fi disabled by stock bootloader/kernel |
| Port | USB-C (power + data, USB gadget mode) |

Boot modes on the Debian kiosk image: no button = Debian; hold 1 = utility mode; hold 4 = USB burn mode; hold 1+4 while plugging in = Amlogic USB mode.

Never run `update bulkcmd fastboot` followed by `fastboot flashing unlock`: it bricked every device it was tried on.

Sources: superbird-debian-kiosk, superbird-bulkcmd, Wikipedia (Car Thing).

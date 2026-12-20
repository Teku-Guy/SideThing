# Companion sprites

One clip per mood from `companion.mood`. Sprite sheet (PNG, frames in a row) or animated WebP, about 200x200 px, 10-15 fps, preloaded once. No GPU acceleration on the device, so keep clips short and only play one at a time.

| State | When | Clip |
| --- | --- | --- |
| idle | nothing happening | `idle.webp` |
| working | a model is generating | `working.webp` |
| hot | a GPU is above its temp threshold | `hot.webp` |
| sleeping | everything idle for 10 min | `sleeping.webp` |
| cheer | a Pomodoro block ends | `cheer.webp` |
| alert | a notification arrives | `alert.webp` |

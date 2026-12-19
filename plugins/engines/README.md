# Engine plugins

Each engine implements `agent/src/engines::Engine` and reports `engine.status`.

| Engine | Rig | Endpoint | What to read |
| --- | --- | --- | --- |
| llama.cpp | any | `/health`, `/metrics` (needs `--metrics`), `/props` or `/v1/models` for the model (guess) | `llamacpp:predicted_tokens_seconds`, `llamacpp:tokens_predicted_total`, `llamacpp:prompt_tokens_total` |
| Basalt | Desktop | `http://127.0.0.1:<basalt-port>/metrics?format=prometheus` | ~43 `basalt_` metrics; pick tokens/s, loaded model, queue |
| Strata | Laptop | TBD | TBD: does it expose metrics? |

Models change often: never cache the model name, read it on every poll.

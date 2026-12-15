# llama.cpp setup findings

What the setup guide in `src/pages/settings/LlamacppGuide.tsx` relies on, checked September 2026.

- llama.app is the official llama.cpp site. `irm https://llama.app/install.ps1 | iex` (Windows) and
  `curl -LsSf https://llama.app/install.sh | sh` (Linux, macOS, FreeBSD) install a single `llama` launcher.
- The Windows script probes CUDA, then Vulkan, then CPU with small probe executables and puts `llama.exe` in
  `%LOCALAPPDATA%\Microsoft\WindowsApps`, which is already on PATH. No ROCm detection, so AMD gets Vulkan.
- The Linux script probes CUDA, ROCm, Vulkan, then CPU and installs to `~/.local/bin/llama`.
- Neither script downloads a model or starts a server.
- `llama serve -hf repo:quant` downloads into the Hugging Face cache and listens on `127.0.0.1:8080`. Without a model it
  runs the router mode that `src/llm/llamacpp.ts` already parses. Memory fitting is on by default, so no `--fit` flag.
- `winget install llama.cpp` exists too but ships the Vulkan build only.
- `--ctx-size` defaults to 0, meaning the model's training context (128k for E2B/E4B, 256k for the rest), so the tiers
  set it explicitly. `--fit` only adjusts arguments that were not set. `--jinja` is on by default.
- `-ngl` defaults to auto, which sometimes leaves layers on the CPU, so the commands force `-ngl 999`. The tiers set the
  context explicitly anyway, so nothing is left for `--fit` to decide.
- The commands use port 9931, which llama.cpp warns will become its default, rather than the crowded 8080.
- `--cors-origins` is in the commands with the app's own origin, `app://renderer` when packaged and Vite's
  `http://localhost:5173` from sources. From b12977 (v1.1.1) the server checks the `Origin` header itself and answers
  403 "Cross-origin request not allowed" before main gets to rewrite any CORS headers:
  - `localhost` used to allow any localhost origin and now means the server's own UI only, so the app gets 403.
  - A list of origins allows exactly those, compared as whole strings.
  - Without the flag the default `*` allows everything and the server warns at startup that "no API key is set and
    CORS allows all origins".
  - Requests without an `Origin` header, like curl's, always pass.
- `--jinja` is left out since it is the default.
- Sampling flags are pointless in the serve command: the app sends the model profile's temperature and sampling
  parameters with every request, and toggles thinking through `chat_template_kwargs`.

## Model tier sizing (September 2026)

Unsloth Gemma 4 dynamic quants, GGUF sizes from the Hugging Face file listings. The QAT repos are deliberately skipped.

| Model | UD-Q3_K_XL | UD-Q4_K_XL | UD-Q6_K_XL | mmproj F16 | mtp draft |
|---|---|---|---|---|---|
| E2B | 2.7 | 3.0 | 4.4 | 0.9 | 0.09 |
| E4B | 4.3 | 4.8 | 6.9 | 0.9 | 0.09 |
| 12B | 5.6 | 6.9 | 10.0 | 0.16 | 0.43 |
| 26B-A4B (MoE, 3.8B active) | 12.0 | 15.8 | 21.7 | 1.1 | 0.43 |
| 31B | 14.3 | 17.5 | 25.6 | 1.1 | 0.48 |

Measured: 31B UD-Q4_K_XL, 32k context, q8_0 KV cache, mmproj on CPU, mtp draft, flash attention, one slot: 23.7 GB used
on an RTX 4090 (`nvidia-smi`). Weights 17.5 + draft 0.5 leave about 5.7 GB for KV cache and compute buffers, so roughly
3.5 GB of q8 KV at 32k plus 1 to 2 GB of buffers. The 12B has fewer and narrower layers, estimated at under half of that.

Without `--parallel 1` the server picks 4 slots (b11203, `n_slots = 4` in the log). With the same settings otherwise
the server process then took 22.0 GB dedicated plus 0.56 GB shared memory instead of 21.05 plus 0.19, and ran at
1.4 tokens per second instead of 59. Windows moves what does not fit into shared system memory without an error, and
the startup log only warns that it "failed to measure the memory of the extra model, fitting without it".

Unsloth's own table (4-bit, including some context): E2B 4 GB, E4B 5.5 to 6 GB, 12B 7 to 8 GB, 26B-A4B 16 to 18 GB,
31B 17 to 20 GB. Recommended sampling for all: temperature 1.0, top_p 0.95, top_k 64.

The 26B-A4B is skipped: at 4 bits it only fits a 24 GB card, where the dense 31B is the better roleplayer, and at 3 bits on
16 GB it is unproven against the 12B at 6 bits. Worth measuring if generation speed on 16 GB cards turns out to matter.

No CPU-only tier: a 4B model generates at usable speed on a desktop CPU, but prompt processing runs at maybe 50 to 150
tokens per second there, so a roleplay turn with 10k tokens of history takes a minute or more whenever the cache misses.

Least certain tiers: 8 GB (12B at UD-Q3_K_XL with 16k q8 context, estimated 7.5 GB) and 6 GB (E4B with 16k, estimated
5.5 GB). Both need a run on real hardware.

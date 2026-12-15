# Installing llama.cpp and audio.cpp from the app

What the downloads look like, checked September 2026. Sizes are for the download itself.

## llama.cpp

- GitHub releases on `ggml-org/llama.cpp` are all marked prerelease, tagged `b<build>`, several a day.
  `releases/latest` returns an unrelated `v0.5.0` with no binaries, so look up a build by tag.
- Asset names: `llama-b<build>-bin-<os>-<backend>-<arch>.<zip|tar.gz>`. Windows x64: `cpu` 18 MB, `vulkan` 32 MB,
  `cuda-12.4` 251 MB, `cuda-13.4` 145 MB, `rocm-10.0` 245 MB, `sycl` 115 MB. Linux (`ubuntu`): `x64` (CPU) 17 MB,
  `vulkan-x64` 30 MB, `cuda-12.8-x64` 163 MB, `cuda-13.4-x64` 145 MB, `rocm-10.0-x64` 230 MB. macOS: `macos-arm64`
  11 MB (Metal).
- CUDA builds need a matching runtime archive: `cudart-llama-bin-win-cuda-<ver>-x64.zip` (no build number in the name,
  373 MB for 12.4, 404 MB for 13.4) or `cudart-llama-b<build>-bin-ubuntu-cuda-<ver>-x64.tar.gz`.
- The llama.app installer (`install.ps1`, `install.sh`) downloads from the Hugging Face bucket `ggml-org/install.sh`
  instead: `resolve/latest` gives the build (e.g. `b11200`), then small probe executables pick
  `<arch>/<os>/<backend>/<config>/llama-app[.exe].zst`, one zstd-compressed `llama` executable. Order is CUDA, ROCm,
  Vulkan, CPU on Windows and Linux, Metal on macOS.
- The llama.app CUDA probe exits with code 5 and prints "the CUDA Toolkit is not installed" when there is an NVIDIA GPU
  but no toolkit, then falls through to Vulkan. So a typical gaming PC gets the Vulkan build from llama.app, while the
  GitHub CUDA build plus its cudart archive runs with just the driver.
- The release zips hold both `llama.exe` (the launcher with `llama serve`) and `llama-server.exe`, going by the Scoop
  manifest's `bin` list.
- Scoop has no llama.cpp in Main, only one package per backend in the Versions bucket: `llama.cpp-cu13`, `-cu124`,
  `-vulkan`, `-cpu`, `-sycl`, `-opencl` and so on. They unpack the GitHub release zip without the cudart archive and put
  shims for every exe, `llama-server.exe` included, in `~/scoop/shims`, which is on PATH.
- `-hf` download location, first variable set wins (`common/hf-cache.cpp`): `LLAMA_CACHE`, `HF_HUB_CACHE`,
  `HF_HOME/hub`, `XDG_CACHE_HOME/huggingface/hub`, then the default cache.
- Archive layout: the Windows zips have every file at the top, the Linux and macOS tarballs put them in a
  `llama-b<build>/` folder, and the Linux cudart tarball in `cudart-llama-b<build>-bin-ubuntu-cuda-<ver>-x64/`. So
  `tar --strip-components=1` for tarballs lands everything next to `llama-server`. Windows' own
  `System32\tar.exe` (bsdtar) unpacks zips; a GNU tar from Git for Windows on the PATH does not.
- `llama-server --list-devices` prints lines like `  Vulkan0: Intel(R) Iris(R) Xe Graphics (16188 MiB, 15420 MiB
  free)`. An integrated GPU reports the shared system memory.
- With its output going to a pipe rather than a terminal, `llama-server -hf` prints no download progress at all.
  The files being downloaded sit in the cache as `<sha256>.downloadInProgress`, several at once (model and mmproj).
  Windows only updates their size in a folder listing when they are closed, so they have to be opened to measure.
- A download interrupted by stopping the server continues where it left off on the next start.

### Installs the user made

- Scoop (`llama.cpp-cu133` and friends) puts `llama-server.exe` and `llama.exe` shims in `~/scoop/shims`
  (`$env:SCOOP/shims`, global installs in `$env:SCOOP_GLOBAL` or `C:\ProgramData\scoop`). Each shim has a `.shim` file
  next to it with `path = "C:\Users\...\scoop\apps\llama.cpp-cu133\current\llama-server.exe"`. `current` is a junction
  Scoop moves on update, so keep that path rather than resolving it to the versioned folder. The same goes for Homebrew's
  and winget's links, which point into folders named after the version.
- llama.app's installer puts a single `llama.exe` in `%LOCALAPPDATA%\Microsoft\WindowsApps` (on the PATH by default),
  or `~/.local/bin/llama` on Linux and macOS. The `llama` launcher serves with `llama serve <llama-server args>`, and
  `llama serve --version` and `llama serve --list-devices` answer like llama-server does. Scoop ships the same launcher.
- `--version` prints `version: 0.4.1-dev (build 10970, commit bfdc32183)`, on stderr. Meta's unrelated `llama` CLI from
  pip answers differently, so an install without `build <n>` in its version is not llama.cpp.
- Scoop's b10970 CUDA 13.3 build takes the app's serve arguments and runs the 31B at 62 tokens per second, same as b11203.
- Without `LLAMA_CACHE` set by the app, llama.cpp keeps -hf models where `common/hf-cache.cpp` says: `LLAMA_CACHE`,
  `HF_HUB_CACHE`, `HUGGINGFACE_HUB_CACHE`, `HF_HOME/hub`, `XDG_CACHE_HOME/huggingface/hub`, then
  `~/.cache/huggingface/hub`. The app leaves a user's install with its own environment, so it finds the models it has.

### The Llama tray app (checked October 2026)

- llama.app now leads with "Llama", a tray app for Windows 11 (`ggml-org/Llama-Windows`, MSIX, also on winget) and a
  menu bar app for macOS (`ggml-org/Llama-macOS`, `brew install --cask llama-app`). Linux still gets `install.sh` only.
- It downloads no llama.cpp of its own: Windows runs `install.ps1` and then looks for `llama.exe` on the PATH, so it
  ends up in `%LOCALAPPDATA%\Microsoft\WindowsApps` as before. macOS fetches from the same Hugging Face bucket into
  `~/.llama-app/llama` with a `~/.local/bin/llama` symlink, then falls back to `/opt/homebrew/bin` and `/usr/local/bin`.
  `install.ps1` still wants the CUDA Toolkit for CUDA and gives NVIDIA cards without it the Vulkan build.
- It runs `llama serve --port 9931 --jinja` in router mode, plus `--sleep-idle-seconds` and a `--models-preset` INI
  that only sets `ctx-size` per model. Models are listed as `org/repo:QUANT` and load on request.
- The Windows app probes `GET /health` on its port every second while its server is not up and adopts whatever
  answers there as its own server. So any other server on 9931 gets taken over, and if the tray app is up first, the
  port is taken.
- The GitHub releases did not change: `b<build>` prereleases with the same asset names (b11430), and a `v0.6.0`
  release with only `nightly-tag.txt`, like `v0.5.0` before it. b11430 adds `win-vulkan-arm64`, which b11203 lacks.
- `nightly-tag.txt` names the build of the same commit, `b11429` for v0.6.0, which is what the app pins. Its
  `--version` prints `version: 0.6.0-dev (build 11429, commit d81235049)`. The 24 GB tier's serve arguments run the 31B
  at 62 tokens per second on an RTX 4090 with one slot, same as b11203.

### v1.1.1 (checked December 2026)

- `v1.1.1` is a normal release, not a prerelease, still with only `nightly-tag.txt`, which names `b12977`. Both tags
  point at the same commit. `--version` prints `version: 1.1.1-dev (build 12977, commit 1579b0254)`.
- The CUDA 13 builds moved from 13.4 to 13.5, in the asset names of both the build and its cudart archive. CUDA 12 is
  still 12.4 on Windows and 12.8 on Linux, and the Windows 12.4 cudart archive is the same file as before.
- The archives grew: Windows CUDA 13 from 153 to 235 MB, Windows CUDA 12 from 264 to 376 MB, Vulkan from 33 to 39 MB.
  The layout inside is unchanged.
- The 24 GB tier's serve arguments run the 31B at 63 tokens per second on an RTX 4090 with driver 621, same as b11429.
  Not tried on a 580 driver, the oldest the app gives CUDA 13.
- The server listens on `127.0.0.1` only. PowerShell's `Invoke-RestMethod` to `localhost` tries IPv6 first and takes
  over 2 seconds per request, so test scripts should use `127.0.0.1`.

## audio.cpp

- GitHub releases on `0xShug0/audio.cpp`, tagged like `v0.8.2`, occasionally with hotfix tags like
  `v0.8.2-audio8-perf-hotfix`.
- Asset names: `audio-<tag>-bin-<os>-x64-<backend>.<zip|tar.gz>`. Windows: `cpu` 24 MB, `vulkan` 57 MB, `cuda12.4`
  424 MB, `cuda13.3` 260 MB. Linux: `cpu`, `vulkan` 72 MB, `cuda12.8-colab`. macOS: `arm64-metal` 27 MB,
  `x64-metal`. The Windows CUDA builds also need `audio-<tag>-cudart-windows-x64-cuda<ver>.zip` (549 to 579 MB).
- Models come from the Hugging Face model repo `audio-cpp/audio.cpp-gguf`, one folder per model:
  `OmniVoice-GGUF/omnivoice-q8_0.gguf` 1.3 GB, `Parakeet-TDT-0.6B-v3-GGUF/parakeet-tdt-0.6b-v3-q8_0.gguf` 0.9 GB.
  The server config points at the folder, see audiocpp-notes.md.

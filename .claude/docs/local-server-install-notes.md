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

## audio.cpp

- GitHub releases on `0xShug0/audio.cpp`, tagged like `v0.8.2`, occasionally with hotfix tags like
  `v0.8.2-audio8-perf-hotfix`.
- Asset names: `audio-<tag>-bin-<os>-x64-<backend>.<zip|tar.gz>`. Windows: `cpu` 24 MB, `vulkan` 57 MB, `cuda12.4`
  424 MB, `cuda13.3` 260 MB. Linux: `cpu`, `vulkan` 72 MB, `cuda12.8-colab`. macOS: `arm64-metal` 27 MB,
  `x64-metal`. The Windows CUDA builds also need `audio-<tag>-cudart-windows-x64-cuda<ver>.zip` (549 to 579 MB).
- Models come from the Hugging Face model repo `audio-cpp/audio.cpp-gguf`, one folder per model:
  `OmniVoice-GGUF/omnivoice-q8_0.gguf` 1.3 GB, `Parakeet-TDT-0.6B-v3-GGUF/parakeet-tdt-0.6b-v3-q8_0.gguf` 0.9 GB.
  The server config points at the folder, see audiocpp-notes.md.

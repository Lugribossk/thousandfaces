# audio.cpp server notes

What the text-to-speech provider in `src/llm/tts/audiocpp.ts` relies on, verified against audio.cpp 0.8.1 (CUDA, Windows)
serving OmniVoice for speech and Parakeet-TDT 0.6B for transcription.

## Server

- Started with `audiocpp_server --config server.json`; the config lists models with `id`, `family`, `task` (`tts` or
  `asr`) and `path` to the model *directory*, not the `.gguf`. `lazy_load` and `idle_unload_ms` keep VRAM free until a
  request comes; the first request after a load takes about 2.5 s extra.
- `GET /health` answers `{"status":"ok", ...}`, `GET /v1/models` lists every configured model with `task`, `mode` and
  `loaded`. An entry with `"mode": "streaming"` only serves streaming requests, which the app does not make, so the probe
  leaves those out.
- OmniVoice needs about 2 GB of VRAM, Parakeet about 2.2 GB. On CPU OmniVoice runs at about a third of real time, so
  the feature is GPU only.
- Requests to the same model are serialized by the server. The app asks for one sentence at a time anyway.
- The CUDA release comes as two archives, the build and `audiocpp-windows-cuda-runtime.zip`. Without the runtime the
  executables exit at once with code `-1073741515` and print nothing.
- The bundled model manager is a Python script that only downloads files. OmniVoice is one GGUF,
  `audio-cpp/audio.cpp-gguf/omnivoice-q8_0.gguf` on Hugging Face, placed in a folder named `OmniVoice-GGUF`.

## Speech: `POST /v1/audio/speech`

JSON body with `model`, `input`, optional `language` (ISO code, send it every time since auto-detect gives different
output), `seed`, `guidance_scale`, `num_inference_steps`, `voice_ref`, `reference_text` and `instructions`.

- The answer is always 16-bit mono WAV at 24 kHz. `response_format` is ignored.
- Cloning: `voice_ref` as `{"type": "base64", "data": "<standard base64 of the WAV>"}` for a client that cannot see the
  server's disk, capped around 5 MiB. A `data:` URI does not work. `reference_text` is required with it; the server
  refuses to clone without a transcript, and an approximate transcript degrades the clone. WAV only: MP3, FLAC and OGG
  are rejected, so the app converts clips itself in `wav.ts`.
- Voice design: `instructions` is a comma list from a fixed vocabulary (gender, age, pitch, `whisper`, a set of
  accents), see `voiceDesign.ts`. Anything else is rejected with `unsupported OmniVoice instruct items`. A top-level
  `instruct` field is silently ignored. The `voice` field is silently ignored too.
- Markdown is read as literal characters, so the app strips it in `spokenText.ts`. Square-bracket tags like
  `[laughter]` and ARPAbet in brackets work inline.
- Long input is split by the server at sentence boundaries of about 200 characters and prosody resets at each chunk,
  which is why the app sends a sentence at a time instead of the whole message.

## Transcription: `POST /v1/audio/transcriptions`

Multipart form with `file` (WAV only, any sample rate) and `model`. Answers `{"text": "...", "timing": {...}}` with
punctuation and capitalization. Proper nouns come out wrong often enough that the user has to be able to correct it.

## Errors

Almost every error is HTTP 500 with `{"error": {"message": "...", "type": "server_error"}}`, including client mistakes
like a missing field or an unknown model. Do not branch on the status code; `responseError` in `ResolvedTts.ts` reads
the message out of the body.

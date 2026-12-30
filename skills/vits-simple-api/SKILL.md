---
name: vits-simple-api
description: >-
  Use local vits-simple-api MCP tools to inspect loaded speakers/models, synthesize
  speech (VITS, W2V2-VITS, Bert-VITS2, GPT-SoVITS), SSML multi-voice audio,
  dialogue/narration reading, voice conversion, and toggle automatic reply voice
  read-aloud (开启/关闭回复语音朗读开关, 自动朗读回复). Trigger whenever the user asks
  to generate TTS audio with local VITS, list VITS speakers, convert voice audio,
  check their local vits-simple-api service, or enable/disable/configure automatic
  voice read-aloud on replies.
---

# VITS Simple API

This plugin connects Antigravity to a locally running
[vits-simple-api](https://github.com/Artrajz/vits-simple-api) HTTP server
(default `http://127.0.0.1:23456`) via the `vits-simple-api` MCP server and an
optional `Stop` hook for automatic reply read-aloud.

## Auto Read-Aloud Toggle (回复语音朗读开关)

When the user asks to turn reply read-aloud on/off, toggle it, change the voice
used for replies, or stop playback:

- Use `vits_auto_read_config`:
  - `action: "enable"` — turn auto read-aloud ON (you may also pass `model_type`,
    `id`, `speaker`, `lang`, `preset`, `length`, `speed`, `max_chars`, etc.)
  - `action: "disable"` — turn auto read-aloud OFF and stop any active playback
  - `action: "toggle"` — flip the current switch state
  - `action: "get"` — inspect the current switch status and voice settings
  - `action: "update"` — update voice/text cleaning parameters without changing `enabled`
  - `action: "stop_playback"` — immediately stop currently playing reply audio
- Before enabling with a specific character, call `vits_get_speakers` first if
  the speaker ID is unknown, and verify the chosen `model_type` / `id`.
- The `Stop` hook (`hooks.json` -> `scripts/stop-read-hook.mjs`) runs
  automatically after each finished reply (`NO_TOOL_CALL`), reads `auto-read.json`,
  strips markdown/links/code blocks, synthesizes via local `vits-simple-api`,
  and plays the audio locally in the background.

## Synthesis & Conversion Workflow

1. **Discover available models and speakers first.**
   Call `vits_get_speakers` (optionally with `query` or `model_type`) before guessing
   speaker IDs. Only the model families with non-empty arrays in the response are
   currently loaded on the user's server:
   - `VITS` -> use `vits_synthesize` with `model_type: "vits"`
   - `W2V2-VITS` -> use `vits_synthesize` with `model_type: "w2v2-vits"`
   - `BERT-VITS2` -> use `vits_synthesize` with `model_type: "bert-vits2"`
   - `GPT-SOVITS` -> use `vits_synthesize` with `model_type: "gpt-sovits"`
   - `HUBERT-VITS` -> use `vits_voice_conversion` with `mode: "hubert-vits"`

2. **Check defaults & presets when needed.**
   Call `vits_get_default_params` to inspect configured defaults (`id`, `format`,
   `length`, `noise`, `noisew`, `sdp_ratio`, and `gpt_sovits_config.presets`).
   You can omit optional synthesis parameters to let the server's `config.yaml`
   defaults apply.

3. **Synthesize, convert, or play audio.**
   - **Single-speaker TTS**: `vits_synthesize` (pass `play: true` to also play aloud)
   - **Multi-voice / timed pauses**: `vits_synthesize_ssml` with `<speak>`,
     `<voice id="..." model_type="...">...</voice>`, and `<break time="500ms"/>`
     (or `strength`: `x-weak`, `weak`, `medium`, `strong`, `x-strong`).
   - **Novel / dialogue vs. narration**: `vits_reading` separates quoted dialogue
     (`in_model_type`, `in_id`, `in_preset`) from narration (`nr_model_type`,
     `nr_id`, `nr_preset`).
   - **Voice conversion**: `vits_voice_conversion` (`mode: "vits"` requires
     `original_id` and `target_id`; `mode: "hubert-vits"` takes `id`).
   - **Play or stop local audio**: `vits_play_audio`.

4. **Handle output file paths.**
   - If the user asks to save the audio to a specific location (for example inside
     their workspace), pass `output_path`.
   - Otherwise omit `output_path` so the MCP server saves to `VITS_OUTPUT_DIR`
     (or `<temp>/vits-simple-api-output/`) and returns `saved_path`. Always share
     the returned file path as a clickable link.

## Model & Parameter Notes

- **`length`**: Speech duration scale for VITS / W2V2-VITS / Bert-VITS2 — larger
  values produce **slower** speech (`1.0` is normal). For GPT-SoVITS, use `speed`
  instead.
- **`lang="mix"`** (VITS / W2V2-VITS): Wrap text segments with explicit tags like
  `[ZH]你好[ZH][JA]こんにちは[JA]`.
- **GPT-SoVITS**: Requires either a configured `preset` (from `config.yaml`,
  default `"default"`) or `reference_audio_path` + `prompt_text` (+ optional
  `prompt_lang`). Each speaker `id` corresponds to a loaded model; voice timbre
  comes from the reference audio.
- **Bert-VITS2**: Supports `speaker` name in addition to `id`, `sdp_ratio`,
  `emotion` (0–9 in v2.1), `reference_audio_path` (v2.1), `text_prompt` (v2.2),
  or `style_text` + `style_weight` (v2.3).
- **Supported formats**: `wav`, `mp3`, `ogg`, `silk`, `flac`.

## Troubleshooting

- **Connection refused (`ECONNREFUSED`)**: The local `vits-simple-api` server is
  not running or listens on a different address/port. Ask the user to start
  `vits-simple-api` (`python app.py` or `start.bat`) or update `VITS_API_URL` in
  the plugin's `mcp_config.json` (or pass `base_url` explicitly).
- **`HTTP 401: Invalid API Key`**: The server has `api_key_enabled: true` in
  `config.yaml`. Ask the user to set `VITS_API_KEY` in `mcp_config.json` (or
  pass `api_key`).
- **Speaker or model errors (`id does not exist` / `not loaded`)**: Call
  `vits_get_speakers` or `vits_check_speaker` to see which model types and IDs
  are actually loaded.

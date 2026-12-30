# VITS Simple API Plugin

English | [简体中文](README_zh.md)

An Antigravity plugin and zero-dependency Node.js stdio MCP server for connecting to a local [vits-simple-api](https://github.com/Artrajz/vits-simple-api) instance. Supports VITS, W2V2-VITS, Bert-VITS2, and GPT-SoVITS speech synthesis, SSML multi-voice orchestration, dialogue/narration reading, voice conversion, and a **toggleable automatic reply read-aloud switch**.

## Prerequisites

1. A running local `vits-simple-api` server (default: `http://127.0.0.1:23456`).
2. `node` (Node.js 18+) available on `PATH`.

## Auto Read-Aloud Toggle

The plugin includes a `Stop` lifecycle hook (`hooks.json` -> `scripts/stop-read-hook.mjs`), **disabled by default** (`"enabled": false` in `auto-read.json`). When enabled, each completed assistant reply is automatically cleaned (code blocks, Markdown markers, and URLs stripped), synthesized via your local `vits-simple-api` server, and played through your system speakers.

You can toggle or configure it in three ways:

1. **In chat** (via the `vits_auto_read_config` MCP tool):
   - "Enable automatic voice read-aloud for replies"
   - "Use Bert-VITS2 speaker ID 0 to read replies"
   - "Disable voice read-aloud" / "Stop current playback"
2. **Via CLI**:
   ```powershell
   node scripts/toggle-auto-read.mjs on      # Enable
   node scripts/toggle-auto-read.mjs off     # Disable and stop playback
   node scripts/toggle-auto-read.mjs toggle  # Toggle switch
   node scripts/toggle-auto-read.mjs status  # Show current config
   ```
3. **By editing `auto-read.json` directly** (`enabled`, `model_type`, `id`, `speaker`, `format`, `lang`, `preset`, `length`, `speed`, `max_chars`, `skip_code_blocks`, etc.).

## Configuration

Edit `env` in `mcp_config.json` (the `Stop` hook also reads `VITS_API_URL` and `VITS_API_KEY` from here):

```json
{
  "mcpServers": {
    "vits-simple-api": {
      "command": "node",
      "args": ["${PLUGIN_ROOT}/scripts/vits-mcp-server.mjs"],
      "env": {
        "VITS_API_URL": "http://127.0.0.1:23456",
        "VITS_API_KEY": "",
        "VITS_OUTPUT_DIR": ""
      }
    }
  }
}
```

- `VITS_API_URL`: Base URL of your `vits-simple-api` server (default `http://127.0.0.1:23456`).
- `VITS_API_KEY`: API key sent via the `X-API-KEY` header when `api_key_enabled: true` is set in `config.yaml`.
- `VITS_OUTPUT_DIR`: Default directory for saved audio files when `output_path` is omitted (defaults to `<os-temp>/vits-simple-api-output/`).

## Available MCP Tools

- `vits_auto_read_config`: Get, enable, disable, toggle, or update the automatic reply read-aloud config, or stop active playback.
- `vits_play_audio`: Play a local audio file or stop current playback.
- `vits_get_speakers`: List loaded models and speakers (`/voice/speakers`) with optional `model_type` and `query` filtering.
- `vits_get_default_params`: Inspect server defaults and GPT-SoVITS presets (`/voice/default_parameter`).
- `vits_check_speaker`: Validate a `model_type` and speaker `id` (`/voice/check`).
- `vits_synthesize`: Synthesize speech using `vits`, `w2v2-vits`, `bert-vits2`, or `gpt-sovits` and save locally (with optional `play: true`).
- `vits_synthesize_ssml`: Synthesize multi-voice / paused speech from SSML (`/voice/ssml`).
- `vits_reading`: Synthesize dialogue vs. narration with separate speakers (`/voice/reading`).
- `vits_voice_conversion`: Convert voice timbre using `vits` (`/voice/conversion`) or `hubert-vits` (`/voice/hubert-vits`).
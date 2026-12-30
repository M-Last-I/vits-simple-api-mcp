import * as readline from 'node:readline';
import {
  CONVERSION_ENDPOINTS,
  STATE_FILE,
  appendDefinedFields,
  attachAudioFile,
  autoDetectSpeaker,
  buildHeaders,
  loadAutoReadConfig,
  parseErrorResponse,
  playAudioFile,
  requestApi,
  resolveBaseUrl,
  saveAudioResponse,
  saveAutoReadConfig,
  stopCurrentPlayback,
  synthesizeSpeech,
} from './vits-shared.mjs';

const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2025-03-26', '2024-11-05']);

function filterSpeakers(rawSpeakers, { model_type, query, limit = 50 }) {
  const summary = {};
  for (const [type, list] of Object.entries(rawSpeakers)) {
    summary[type] = Array.isArray(list) ? list.length : 0;
  }

  const targetType = model_type ? model_type.toUpperCase() : null;
  const q = query ? query.trim().toLowerCase() : null;
  const maxItems = typeof limit === 'number' && limit >= 0 ? limit : 50;

  const filtered = {};
  for (const [type, list] of Object.entries(rawSpeakers)) {
    if (!Array.isArray(list)) continue;
    if (targetType && type.toUpperCase() !== targetType) continue;

    let items = list;
    if (q) {
      items = items.filter((spk) => {
        const name = String(spk?.name ?? '').toLowerCase();
        const id = String(spk?.id ?? '');
        const langs = Array.isArray(spk?.lang) ? spk.lang.join(',').toLowerCase() : '';
        return name.includes(q) || id === q || langs.includes(q);
      });
    }

    if (items.length === 0 && !targetType && q) continue;
    filtered[type] = maxItems === 0 ? items : items.slice(0, maxItems);
  }

  return {
    counts_by_model: summary,
    returned_limit_per_model: maxItems === 0 ? 'all' : maxItems,
    speakers: filtered,
  };
}

const TOOLS = [
  {
    name: 'vits_get_speakers',
    description:
      'List loaded models and speaker IDs from the local vits-simple-api server (/voice/speakers). ' +
      'Supports filtering by model_type or keyword query so large speaker lists stay concise.',
    inputSchema: {
      type: 'object',
      properties: {
        model_type: {
          type: 'string',
          enum: ['VITS', 'HUBERT-VITS', 'W2V2-VITS', 'BERT-VITS2', 'GPT-SOVITS'],
          description: 'Optional model type filter.',
        },
        query: {
          type: 'string',
          description: 'Optional case-insensitive filter matching speaker name, id, or language.',
        },
        limit: {
          type: 'integer',
          description: 'Max speakers returned per model type (default 50; pass 0 for all).',
        },
        base_url: {
          type: 'string',
          description: 'Optional override for VITS_API_URL (default http://127.0.0.1:23456).',
        },
      },
    },
  },
  {
    name: 'vits_get_default_params',
    description:
      'Get current default synthesis parameters and GPT-SoVITS presets from the local vits-simple-api server (/voice/default_parameter).',
    inputSchema: {
      type: 'object',
      properties: {
        base_url: { type: 'string', description: 'Optional override for VITS_API_URL.' },
      },
    },
  },
  {
    name: 'vits_check_speaker',
    description:
      'Validate whether a speaker ID is loaded for a given model type and inspect its name and supported languages (/voice/check).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'integer', description: 'Speaker ID to check.' },
        model_type: {
          type: 'string',
          enum: ['VITS', 'HUBERT-VITS', 'W2V2-VITS', 'BERT-VITS2', 'GPT-SOVITS'],
          description: 'Model type (defaults to VITS).',
        },
        base_url: { type: 'string', description: 'Optional override for VITS_API_URL.' },
        api_key: { type: 'string', description: 'Optional override for VITS_API_KEY.' },
      },
    },
  },
  {
    name: 'vits_synthesize',
    description:
      'Synthesize speech via local vits-simple-api using VITS, W2V2-VITS, Bert-VITS2, or GPT-SoVITS, save the audio file locally, and optionally play it aloud.',
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        model_type: {
          type: 'string',
          enum: ['vits', 'w2v2-vits', 'bert-vits2', 'gpt-sovits'],
          description: 'Target TTS endpoint/model family (default: "vits").',
        },
        text: {
          type: 'string',
          description:
            'Text to synthesize. For VITS/W2V2-VITS with lang="mix", wrap segments like "[ZH]你好[ZH][JA]こんにちは[JA]".',
        },
        id: { type: 'integer', description: 'Speaker ID (defaults to server config.yaml).' },
        speaker: {
          type: 'string',
          description: 'Speaker name (optional, Bert-VITS2 only).',
        },
        format: {
          type: 'string',
          enum: ['wav', 'mp3', 'ogg', 'silk', 'flac'],
          description: 'Output audio format.',
        },
        lang: {
          type: 'string',
          description: 'Language code: auto, zh, ja, en, mix, etc.',
        },
        length: {
          type: 'number',
          description: 'Speech duration scale (larger = slower; VITS / W2V2-VITS / Bert-VITS2).',
        },
        noise: {
          type: 'number',
          description: 'Sample noise (VITS / W2V2-VITS / Bert-VITS2).',
        },
        noisew: {
          type: 'number',
          description: 'SDP duration predictor noise (VITS / W2V2-VITS / Bert-VITS2).',
        },
        segment_size: {
          type: 'integer',
          description: 'Punctuation split threshold (<=0 disables splitting).',
        },
        emotion: {
          type: 'integer',
          description: 'Emotion index (W2V2-VITS: npy index; Bert-VITS2 v2.1: 0-9).',
        },
        emotion_reference: {
          type: 'string',
          description: 'Emotion reference identifier (W2V2-VITS only).',
        },
        sdp_ratio: {
          type: 'number',
          description: 'SDP/DP ratio (Bert-VITS2 only).',
        },
        text_prompt: {
          type: 'string',
          description: 'Emotion text prompt (Bert-VITS2 v2.2 only).',
        },
        style_text: {
          type: 'string',
          description: 'Style text prompt (Bert-VITS2 v2.3 only).',
        },
        style_weight: {
          type: 'number',
          description: 'Style prompt weight (Bert-VITS2 v2.3 only).',
        },
        reference_audio_path: {
          type: 'string',
          description: 'Local reference audio file path (Bert-VITS2 v2.1 or GPT-SoVITS).',
        },
        preset: {
          type: 'string',
          description: 'Configured reference preset name in config.yaml (GPT-SoVITS only).',
        },
        prompt_text: {
          type: 'string',
          description: 'Transcript matching reference_audio_path (GPT-SoVITS only).',
        },
        prompt_lang: {
          type: 'string',
          description: 'Language of prompt_text: auto, zh, ja, en (GPT-SoVITS only).',
        },
        top_k: { type: 'integer', description: 'Sampling top_k (GPT-SoVITS only).' },
        top_p: { type: 'number', description: 'Sampling top_p (GPT-SoVITS only).' },
        temperature: { type: 'number', description: 'Sampling temperature (GPT-SoVITS only).' },
        batch_size: { type: 'integer', description: 'Inference batch_size (GPT-SoVITS only).' },
        speed: { type: 'number', description: 'Speed factor (GPT-SoVITS only).' },
        seed: { type: 'integer', description: 'Random seed (GPT-SoVITS only).' },
        output_path: {
          type: 'string',
          description: 'Optional local file path to save the synthesized audio.',
        },
        play: {
          type: 'boolean',
          description: 'If true, play the generated audio immediately through local speakers.',
        },
        base_url: { type: 'string', description: 'Optional override for VITS_API_URL.' },
        api_key: { type: 'string', description: 'Optional override for VITS_API_KEY.' },
      },
    },
  },
  {
    name: 'vits_synthesize_ssml',
    description:
      'Synthesize multi-voice / paused speech from SSML markup (<speak>, <voice>, <break>) via /voice/ssml and save the audio file locally.',
    inputSchema: {
      type: 'object',
      required: ['ssml'],
      properties: {
        ssml: {
          type: 'string',
          description: 'SSML XML string starting with <speak>...</speak>.',
        },
        output_path: {
          type: 'string',
          description: 'Optional local file path to save the synthesized audio.',
        },
        play: {
          type: 'boolean',
          description: 'If true, play the generated audio immediately through local speakers.',
        },
        base_url: { type: 'string', description: 'Optional override for VITS_API_URL.' },
        api_key: { type: 'string', description: 'Optional override for VITS_API_KEY.' },
      },
    },
  },
  {
    name: 'vits_reading',
    description:
      'Synthesize novel/dialogue text using separate interlocutor (quoted dialogue) and narrator voices via /voice/reading.',
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        text: { type: 'string', description: 'Text containing narration and quoted dialogue.' },
        in_model_type: {
          type: 'string',
          enum: ['VITS', 'W2V2-VITS', 'BERT-VITS2', 'GPT-SOVITS'],
          description: 'Model type for quoted dialogue.',
        },
        in_id: { type: 'integer', description: 'Speaker ID for quoted dialogue.' },
        in_preset: { type: 'string', description: 'GPT-SoVITS preset for quoted dialogue.' },
        nr_model_type: {
          type: 'string',
          enum: ['VITS', 'W2V2-VITS', 'BERT-VITS2', 'GPT-SOVITS'],
          description: 'Model type for narrator.',
        },
        nr_id: { type: 'integer', description: 'Speaker ID for narrator.' },
        nr_preset: { type: 'string', description: 'GPT-SoVITS preset for narrator.' },
        format: {
          type: 'string',
          enum: ['wav', 'mp3', 'ogg', 'silk', 'flac'],
          description: 'Output audio format.',
        },
        lang: { type: 'string', description: 'Text language (default auto).' },
        output_path: {
          type: 'string',
          description: 'Optional local file path to save the synthesized audio.',
        },
        play: {
          type: 'boolean',
          description: 'If true, play the generated audio immediately through local speakers.',
        },
        base_url: { type: 'string', description: 'Optional override for VITS_API_URL.' },
        api_key: { type: 'string', description: 'Optional override for VITS_API_KEY.' },
      },
    },
  },
  {
    name: 'vits_voice_conversion',
    description:
      'Convert an existing local audio file to another speaker timbre using VITS (/voice/conversion) or HuBert-VITS (/voice/hubert-vits).',
    inputSchema: {
      type: 'object',
      required: ['input_audio_path'],
      properties: {
        mode: {
          type: 'string',
          enum: ['vits', 'hubert-vits'],
          description: 'Voice conversion backend (default: "vits").',
        },
        input_audio_path: {
          type: 'string',
          description: 'Local path to source audio file (wav or ogg).',
        },
        original_id: {
          type: 'integer',
          description: 'Source speaker ID (required for mode="vits").',
        },
        target_id: {
          type: 'integer',
          description: 'Target speaker ID (for mode="vits").',
        },
        id: {
          type: 'integer',
          description: 'Target speaker ID (for mode="hubert-vits"; falls back to target_id if omitted).',
        },
        format: {
          type: 'string',
          enum: ['wav', 'mp3', 'ogg', 'silk', 'flac'],
          description: 'Output audio format.',
        },
        length: { type: 'number', description: 'Speech duration scale (hubert-vits only).' },
        noise: { type: 'number', description: 'Sample noise (hubert-vits only).' },
        noisew: { type: 'number', description: 'SDP noise (hubert-vits only).' },
        output_path: {
          type: 'string',
          description: 'Optional local file path to save the converted audio.',
        },
        play: {
          type: 'boolean',
          description: 'If true, play the converted audio immediately through local speakers.',
        },
        base_url: { type: 'string', description: 'Optional override for VITS_API_URL.' },
        api_key: { type: 'string', description: 'Optional override for VITS_API_KEY.' },
      },
    },
  },
  {
    name: 'vits_auto_read_config',
    description:
      'Get, enable, disable, toggle, or update the automatic reply read-aloud switch (executed by the Stop hook after each assistant reply), or stop current audio playback.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['get', 'enable', 'disable', 'toggle', 'update', 'stop_playback'],
          description: 'Operation to perform (default: "get").',
        },
        model_type: {
          type: 'string',
          enum: ['vits', 'w2v2-vits', 'bert-vits2', 'gpt-sovits'],
          description: 'Model type used for automatic reply read-aloud.',
        },
        id: { type: ['integer', 'null'], description: 'Speaker ID for auto read-aloud.' },
        speaker: { type: ['string', 'null'], description: 'Speaker name (Bert-VITS2 only).' },
        format: {
          type: 'string',
          enum: ['wav', 'mp3'],
          description: 'Audio format for auto read-aloud (wav recommended for instant Windows playback).',
        },
        lang: { type: 'string', description: 'Language for auto read-aloud (e.g. auto, zh, ja, en).' },
        preset: { type: ['string', 'null'], description: 'GPT-SoVITS preset name.' },
        length: { type: ['number', 'null'], description: 'Speech duration scale (larger = slower).' },
        sdp_ratio: { type: ['number', 'null'], description: 'SDP/DP ratio (Bert-VITS2).' },
        speed: { type: ['number', 'null'], description: 'Speed factor (GPT-SoVITS).' },
        emotion: { type: ['integer', 'null'], description: 'Emotion index.' },
        max_chars: {
          type: 'integer',
          description: 'Maximum cleaned characters to read aloud per reply (0 for unlimited; default 800).',
        },
        skip_code_blocks: {
          type: 'boolean',
          description: 'Whether to skip fenced code blocks when reading replies aloud (default true).',
        },
        play_audio: {
          type: 'boolean',
          description: 'Whether the Stop hook should play synthesized audio aloud (default true).',
        },
        base_url: { type: ['string', 'null'], description: 'Optional override for VITS_API_URL.' },
        api_key: { type: ['string', 'null'], description: 'Optional override for VITS_API_KEY.' },
      },
    },
  },
  {
    name: 'vits_play_audio',
    description:
      'Play a local audio file (.wav, .mp3, etc.) through the system speakers, or stop current playback.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Local path of the audio file to play.' },
        stop: { type: 'boolean', description: 'If true, stop current audio playback instead of playing.' },
      },
    },
  },
];

async function handleToolCall(name, args = {}) {
  const baseUrl = resolveBaseUrl(args.base_url);
  const headers = buildHeaders(args.api_key);

  switch (name) {
    case 'vits_get_speakers': {
      const res = await requestApi(`${baseUrl}/voice/speakers`, { method: 'GET', headers }, 15_000);
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const raw = await res.json();
      return filterSpeakers(raw, {
        model_type: args.model_type,
        query: args.query,
        limit: args.limit,
      });
    }

    case 'vits_get_default_params': {
      const res = await requestApi(`${baseUrl}/voice/default_parameter`, { method: 'GET', headers }, 15_000);
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      return await res.json();
    }

    case 'vits_check_speaker': {
      const modelType = args.model_type || 'VITS';
      const params = new URLSearchParams({
        model_type: modelType,
        id: String(args.id),
      });
      const res = await requestApi(`${baseUrl}/voice/check?${params.toString()}`, { method: 'GET', headers }, 15_000);
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      return await res.json();
    }

    case 'vits_synthesize': {
      const result = await synthesizeSpeech(args);
      if (args.play && result.saved_path) {
        result.playback = await playAudioFile(result.saved_path, { detached: true });
      }
      return result;
    }

    case 'vits_synthesize_ssml': {
      const form = new FormData();
      appendDefinedFields(form, { ssml: args.ssml });

      const res = await requestApi(`${baseUrl}/voice/ssml`, {
        method: 'POST',
        headers,
        body: form,
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));

      const saved = await saveAudioResponse(res, args.output_path, 'wav');
      const result = {
        endpoint: '/voice/ssml',
        ...saved,
      };
      if (args.play && result.saved_path) {
        result.playback = await playAudioFile(result.saved_path, { detached: true });
      }
      return result;
    }

    case 'vits_reading': {
      const form = new FormData();
      appendDefinedFields(form, {
        text: args.text,
        in_model_type: args.in_model_type,
        in_id: args.in_id,
        in_preset: args.in_preset,
        nr_model_type: args.nr_model_type,
        nr_id: args.nr_id,
        nr_preset: args.nr_preset,
        format: args.format,
        lang: args.lang,
      });

      const res = await requestApi(`${baseUrl}/voice/reading`, {
        method: 'POST',
        headers,
        body: form,
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));

      const saved = await saveAudioResponse(res, args.output_path, args.format || 'wav');
      const result = {
        endpoint: '/voice/reading',
        ...saved,
      };
      if (args.play && result.saved_path) {
        result.playback = await playAudioFile(result.saved_path, { detached: true });
      }
      return result;
    }

    case 'vits_voice_conversion': {
      const mode = (args.mode || 'vits').toLowerCase();
      const endpoint = CONVERSION_ENDPOINTS[mode];
      if (!endpoint) {
        throw new Error(`Unsupported conversion mode "${args.mode}". Expected: vits or hubert-vits.`);
      }

      const form = new FormData();
      await attachAudioFile(form, 'upload', args.input_audio_path);

      if (mode === 'vits') {
        appendDefinedFields(form, {
          original_id: args.original_id ?? 0,
          target_id: args.target_id ?? 0,
          format: args.format,
        });
      } else {
        appendDefinedFields(form, {
          id: args.id ?? args.target_id ?? 0,
          format: args.format,
          length: args.length,
          noise: args.noise,
          noisew: args.noisew,
        });
      }

      const res = await requestApi(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers,
        body: form,
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));

      const saved = await saveAudioResponse(res, args.output_path, args.format || 'wav');
      const result = {
        mode,
        endpoint,
        ...saved,
      };
      if (args.play && result.saved_path) {
        result.playback = await playAudioFile(result.saved_path, { detached: true });
      }
      return result;
    }

    case 'vits_auto_read_config': {
      const action = args.action || 'get';
      if (action === 'stop_playback') {
        const stopRes = await stopCurrentPlayback();
        return { action, ...stopRes };
      }

      const current = await loadAutoReadConfig();
      if (action === 'get') {
        return { state_file: STATE_FILE, config: current };
      }

      const patch = { ...args };
      delete patch.action;

      if (action === 'enable') {
        patch.enabled = true;
        if (!patch.model_type && current.id === null && patch.id === undefined) {
          const detected = await autoDetectSpeaker({ base_url: patch.base_url ?? current.base_url, api_key: patch.api_key ?? current.api_key }).catch(() => null);
          if (detected) {
            patch.model_type = detected.model_type;
            patch.id = detected.id;
          }
        }
      } else if (action === 'disable') {
        patch.enabled = false;
        await stopCurrentPlayback();
      } else if (action === 'toggle') {
        patch.enabled = !current.enabled;
        if (!patch.enabled) {
          await stopCurrentPlayback();
        }
      }

      const updated = await saveAutoReadConfig(patch);
      return {
        action,
        state_file: STATE_FILE,
        config: updated,
      };
    }

    case 'vits_play_audio': {
      if (args.stop) {
        return await stopCurrentPlayback();
      }
      if (!args.file_path) {
        throw new Error('Either file_path or stop=true must be provided.');
      }
      return await playAudioFile(args.file_path, { detached: true });
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function sendResponse(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function sendResult(id, result) {
  sendResponse({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message) {
  sendResponse({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;

  if (id === undefined || id === null) {
    return;
  }

  try {
    switch (method) {
      case 'initialize': {
        const requested = params?.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requested) ? requested : '2024-11-05';
        sendResult(id, {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'vits-simple-api',
            version: '1.1.0',
          },
        });
        break;
      }

      case 'ping':
        sendResult(id, {});
        break;

      case 'tools/list':
        sendResult(id, { tools: TOOLS });
        break;

      case 'tools/call': {
        const toolName = params?.name;
        const toolArgs = params?.arguments || {};
        try {
          const data = await handleToolCall(toolName, toolArgs);
          sendResult(id, {
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          });
        } catch (err) {
          sendResult(id, {
            content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
            isError: true,
          });
        }
        break;
      }

      default:
        sendError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    sendError(id, -32603, err instanceof Error ? err.message : String(err));
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    sendError(null, -32700, `Parse error: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  void handleMessage(parsed);
});

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  autoDetectSpeaker,
  cleanTextForTts,
  loadAutoReadConfig,
  playAudioFile,
  saveAutoReadConfig,
  synthesizeSpeech,
} from './vits-shared.mjs';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function resolveFullStep(transcriptPath, targetStepIndex) {
  const fullPath = path.join(path.dirname(transcriptPath), 'transcript_full.jsonl');
  try {
    const raw = await fs.readFile(fullPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line) continue;
      try {
        const entry = JSON.parse(line);
        if (entry.step_index === targetStepIndex && typeof entry.content === 'string') {
          return entry.content;
        }
      } catch {
        // Ignore malformed lines
      }
    }
  } catch {
    // Full transcript may not exist
  }
  return null;
}

export async function extractLastAssistantReply(transcriptPath) {
  if (!transcriptPath) return '';
  let raw;
  try {
    raw = await fs.readFile(transcriptPath, 'utf8');
  } catch {
    return '';
  }

  const lines = raw.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }

    // Stop scanning once we cross back into the user's input for this turn.
    if (entry.type === 'USER_INPUT' || entry.source === 'USER_EXPLICIT') {
      break;
    }

    if (
      entry.source === 'MODEL' &&
      entry.type === 'PLANNER_RESPONSE' &&
      typeof entry.content === 'string' &&
      entry.content.trim().length > 0
    ) {
      if (
        Array.isArray(entry.truncated_fields) &&
        entry.truncated_fields.includes('content') &&
        entry.step_index !== undefined
      ) {
        const fullContent = await resolveFullStep(transcriptPath, entry.step_index);
        if (fullContent) return fullContent;
      }
      return entry.content;
    }
  }

  return '';
}

async function main() {
  const rawInput = await readStdin();
  if (!rawInput.trim()) {
    process.stdout.write('{"decision":"stop"}\n');
    return;
  }

  let payload;
  try {
    payload = JSON.parse(rawInput);
  } catch {
    process.stdout.write('{"decision":"stop"}\n');
    return;
  }

  // Only read aloud on normal turn completion.
  if (payload.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') {
    process.stdout.write('{"decision":"stop"}\n');
    return;
  }

  const cfg = await loadAutoReadConfig();
  if (!cfg.enabled) {
    process.stdout.write('{"decision":"stop"}\n');
    return;
  }

  const rawReply = await extractLastAssistantReply(payload.transcriptPath);
  const textToSpeak = cleanTextForTts(rawReply, {
    skipCodeBlocks: cfg.skip_code_blocks,
    maxChars: cfg.max_chars,
  });

  if (!textToSpeak) {
    process.stdout.write('{"decision":"stop"}\n');
    return;
  }

  const synthArgs = {
    model_type: cfg.model_type || 'vits',
    text: textToSpeak,
    id: cfg.id,
    speaker: cfg.speaker,
    format: cfg.format || 'wav',
    lang: cfg.lang || 'auto',
    preset: cfg.preset,
    length: cfg.length,
    noise: cfg.noise,
    noisew: cfg.noisew,
    segment_size: cfg.segment_size,
    sdp_ratio: cfg.sdp_ratio,
    speed: cfg.speed,
    emotion: cfg.emotion,
    base_url: cfg.base_url,
    api_key: cfg.api_key,
  };

  let result;
  try {
    result = await synthesizeSpeech(synthArgs, 22_000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('HTTP 400')) {
      const detected = await autoDetectSpeaker({ base_url: cfg.base_url, api_key: cfg.api_key }).catch(() => null);
      if (detected && (detected.model_type !== synthArgs.model_type || detected.id !== synthArgs.id)) {
        await saveAutoReadConfig({ model_type: detected.model_type, id: detected.id });
        result = await synthesizeSpeech({ ...synthArgs, model_type: detected.model_type, id: detected.id }, 22_000);
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  if (cfg.play_audio !== false && result.saved_path) {
    await playAudioFile(result.saved_path, { detached: false });
  }

  process.stdout.write('{"decision":"stop"}\n');
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) {
  main().catch((err) => {
    console.error(`[vits-auto-read-hook] ${err instanceof Error ? err.message : String(err)}`);
    process.stdout.write('{"decision":"stop"}\n');
  });
}

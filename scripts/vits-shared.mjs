import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as fsSync from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PLUGIN_ROOT = path.resolve(__dirname, '..');
export const STATE_FILE = path.join(PLUGIN_ROOT, 'auto-read.json');
export const MCP_CONFIG_FILE = path.join(PLUGIN_ROOT, 'mcp_config.json');
export const PLAYER_PID_FILE = path.join(PLUGIN_ROOT, '.player.pid');
export const DEFAULT_BASE_URL = 'http://127.0.0.1:23456';

export const SYNTHESIS_ENDPOINTS = {
  'vits': '/voice/vits',
  'w2v2-vits': '/voice/w2v2-vits',
  'bert-vits2': '/voice/bert-vits2',
  'gpt-sovits': '/voice/gpt-sovits',
};

export const CONVERSION_ENDPOINTS = {
  'vits': '/voice/conversion',
  'hubert-vits': '/voice/hubert-vits',
};

export const DEFAULT_AUTO_READ_CONFIG = {
  enabled: false,
  model_type: 'vits',
  id: null,
  speaker: null,
  format: 'wav',
  lang: 'auto',
  preset: null,
  length: null,
  noise: null,
  noisew: null,
  segment_size: null,
  sdp_ratio: null,
  speed: null,
  emotion: null,
  max_chars: 800,
  skip_code_blocks: true,
  play_audio: true,
  base_url: null,
  api_key: null,
};

export function loadMcpEnvDefaults() {
  try {
    const raw = fsSync.readFileSync(MCP_CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed?.mcpServers?.['vits-simple-api']?.env || {};
  } catch {
    return {};
  }
}

export function resolveBaseUrl(override) {
  const mcpEnv = loadMcpEnvDefaults();
  const raw = (override || process.env.VITS_API_URL || mcpEnv.VITS_API_URL || DEFAULT_BASE_URL).trim();
  return raw.replace(/\/+$/, '');
}

export function resolveApiKey(override) {
  const mcpEnv = loadMcpEnvDefaults();
  const key = (override ?? process.env.VITS_API_KEY ?? mcpEnv.VITS_API_KEY ?? '').trim();
  return key || null;
}

export function resolveOutputDir() {
  const mcpEnv = loadMcpEnvDefaults();
  const configured = (process.env.VITS_OUTPUT_DIR || mcpEnv.VITS_OUTPUT_DIR || '').trim();
  return configured || path.join(os.tmpdir(), 'vits-simple-api-output');
}

export function buildHeaders(apiKeyOverride) {
  const headers = {};
  const apiKey = resolveApiKey(apiKeyOverride);
  if (apiKey) {
    headers['X-API-KEY'] = apiKey;
  }
  return headers;
}

export async function loadAutoReadConfig() {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_AUTO_READ_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_AUTO_READ_CONFIG };
  }
}

export async function saveAutoReadConfig(patch) {
  const current = await loadAutoReadConfig();
  const next = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined && k in DEFAULT_AUTO_READ_CONFIG) {
      next[k] = v;
    }
  }
  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true });
  await fs.writeFile(STATE_FILE, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

export async function requestApi(url, options = {}, timeoutMs = 120_000) {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    return await fetch(url, { ...options, signal });
  } catch (err) {
    const code = err?.cause?.code || err?.code || '';
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new Error(`Request to ${url} timed out after ${timeoutMs}ms.`);
    }
    if (code === 'ECONNREFUSED' || String(err?.message).includes('fetch failed')) {
      throw new Error(
        `Cannot reach local vits-simple-api server at ${url} (${code || err.message}). ` +
        `Make sure vits-simple-api is running (e.g. "python app.py" or "start.bat") ` +
        `and VITS_API_URL matches its host/port.`
      );
    }
    throw err;
  }
}

export async function parseErrorResponse(res) {
  const text = await res.text();
  try {
    const json = JSON.parse(text);
    const msg = json.message || json.error || text;
    return `HTTP ${res.status}: ${msg}`;
  } catch {
    return `HTTP ${res.status}: ${text || res.statusText}`;
  }
}

export function appendDefinedFields(form, fields) {
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    form.append(key, String(value));
  }
}

export async function attachAudioFile(form, fieldName, filePath) {
  const resolved = path.resolve(filePath);
  const data = await fs.readFile(resolved);
  let filename = path.basename(resolved);
  if (!filename.includes('.')) {
    filename = `${filename}.wav`;
  }
  form.append(fieldName, new Blob([data]), filename);
}

function inferExtension(res, fallbackFormat = 'wav') {
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename="?([^";\r\n]+)"?/i.exec(disposition);
  if (match) {
    const ext = path.extname(match[1]).replace(/^\./, '').toLowerCase();
    if (ext) return ext;
  }
  const contentType = res.headers.get('content-type') || '';
  if (contentType.startsWith('audio/')) {
    const ext = contentType.slice('audio/'.length).split(';')[0].trim().toLowerCase();
    if (ext === 'mpeg') return 'mp3';
    if (ext) return ext;
  }
  return fallbackFormat;
}

export async function saveAudioResponse(res, outputPath, fallbackFormat = 'wav') {
  const ext = inferExtension(res, fallbackFormat);
  let targetPath;
  if (outputPath) {
    targetPath = path.resolve(outputPath);
  } else {
    const dir = resolveOutputDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    targetPath = path.join(dir, `vits_${stamp}_${randomUUID().slice(0, 8)}.${ext}`);
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  const buffer = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(targetPath, buffer);

  return {
    saved_path: targetPath,
    bytes: buffer.length,
    content_type: res.headers.get('content-type') || `audio/${ext}`,
  };
}

export async function autoDetectSpeaker({ base_url, api_key } = {}) {
  const baseUrl = resolveBaseUrl(base_url);
  const headers = buildHeaders(api_key);
  const res = await requestApi(`${baseUrl}/voice/speakers`, { method: 'GET', headers }, 5_000);
  if (!res.ok) return null;
  const speakers = await res.json();
  const order = [
    ['BERT-VITS2', 'bert-vits2'],
    ['GPT-SOVITS', 'gpt-sovits'],
    ['VITS', 'vits'],
    ['W2V2-VITS', 'w2v2-vits'],
  ];
  for (const [key, modelType] of order) {
    const list = speakers?.[key];
    if (Array.isArray(list) && list.length > 0) {
      return {
        model_type: modelType,
        id: list[0].id ?? 0,
        speaker: list[0].name ?? null,
      };
    }
  }
  return null;
}

export async function synthesizeSpeech(args, timeoutMs = 120_000) {
  const baseUrl = resolveBaseUrl(args.base_url);
  const headers = buildHeaders(args.api_key);
  const modelKey = (args.model_type || 'vits').toLowerCase();
  const endpoint = SYNTHESIS_ENDPOINTS[modelKey];
  if (!endpoint) {
    throw new Error(
      `Unsupported model_type "${args.model_type}". Expected one of: ${Object.keys(SYNTHESIS_ENDPOINTS).join(', ')}`
    );
  }

  const form = new FormData();
  appendDefinedFields(form, {
    text: args.text,
    id: args.id,
    speaker: args.speaker,
    format: args.format,
    lang: args.lang,
    length: args.length,
    noise: args.noise,
    noisew: args.noisew,
    segment_size: args.segment_size,
    emotion: args.emotion,
    emotion_reference: args.emotion_reference,
    sdp_ratio: args.sdp_ratio,
    text_prompt: args.text_prompt,
    style_text: args.style_text,
    style_weight: args.style_weight,
    preset: args.preset,
    prompt_text: args.prompt_text,
    prompt_lang: args.prompt_lang,
    top_k: args.top_k,
    top_p: args.top_p,
    temperature: args.temperature,
    batch_size: args.batch_size,
    speed: args.speed,
    seed: args.seed,
  });

  if (args.reference_audio_path) {
    await attachAudioFile(form, 'reference_audio', args.reference_audio_path);
  }

  const res = await requestApi(
    `${baseUrl}${endpoint}`,
    {
      method: 'POST',
      headers,
      body: form,
    },
    timeoutMs
  );
  if (!res.ok) throw new Error(await parseErrorResponse(res));

  const saved = await saveAudioResponse(res, args.output_path, args.format || 'wav');
  return {
    model_type: modelKey,
    endpoint,
    ...saved,
  };
}

export async function stopCurrentPlayback() {
  try {
    const raw = await fs.readFile(PLAYER_PID_FILE, 'utf8');
    const pid = Number.parseInt(raw.trim(), 10);
    if (Number.isInteger(pid) && pid > 0) {
      try {
        process.kill(pid);
      } catch {
        // Process already exited.
      }
    }
    await fs.rm(PLAYER_PID_FILE, { force: true });
    return { stopped: true, pid };
  } catch {
    return { stopped: false };
  }
}

export async function playAudioFile(filePath, { detached = true } = {}) {
  const resolved = path.resolve(filePath);
  await fs.access(resolved);
  await stopCurrentPlayback();

  const ext = path.extname(resolved).toLowerCase();
  let cmd;
  let args;

  if (process.platform === 'win32') {
    const escaped = resolved.replace(/'/g, "''");
    let psScript;
    if (ext === '.wav') {
      psScript = `$sp = New-Object System.Media.SoundPlayer('${escaped}'); try { $sp.PlaySync() } finally { $sp.Dispose() }`;
    } else {
      // PresentationCore MediaPlayer supports mp3/wav/wma on Windows without external codecs.
      psScript = [
        'Add-Type -AssemblyName PresentationCore;',
        `$mp = New-Object System.Windows.Media.MediaPlayer;`,
        `$mp.Open([uri]'${escaped}');`,
        `$mp.Play();`,
        `for ($i = 0; $i -lt 50 -and -not $mp.NaturalDuration.HasTimeSpan; $i++) { Start-Sleep -Milliseconds 100 };`,
        `if ($mp.NaturalDuration.HasTimeSpan) {`,
        `  $ms = [int]$mp.NaturalDuration.TimeSpan.TotalMilliseconds + 250;`,
        `  Start-Sleep -Milliseconds $ms;`,
        `} else { Start-Sleep -Seconds 5 };`,
        `$mp.Close()`,
      ].join(' ');
    }
    cmd = 'powershell.exe';
    args = ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript];
  } else if (process.platform === 'darwin') {
    cmd = 'afplay';
    args = [resolved];
  } else {
    cmd = 'ffplay';
    args = ['-nodisp', '-autoexit', '-loglevel', 'quiet', resolved];
  }

  const child = spawn(cmd, args, {
    detached,
    stdio: 'ignore',
    windowsHide: true,
  });

  if (child.pid) {
    await fs.writeFile(PLAYER_PID_FILE, String(child.pid), 'utf8');
  }

  if (detached) {
    child.unref();
    return { started: true, pid: child.pid || null, file_path: resolved };
  }

  await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0 || code === null) resolve();
      else reject(new Error(`Audio player exited with code ${code}`));
    });
  });
  return { played: true, file_path: resolved };
}

export function cleanTextForTts(markdown, { skipCodeBlocks = true, maxChars = 800 } = {}) {
  if (!markdown || typeof markdown !== 'string') return '';
  let text = markdown;

  if (skipCodeBlocks) {
    text = text.replace(/```[\s\S]*?```/g, '（代码片段略）');
  } else {
    text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, '$1');
  }

  // Replace markdown links [label](url) -> label, and strip bare file/http URLs
  text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  text = text.replace(/\b(?:https?|file):\/\/[^\s)>\]"']+/g, '');

  // Strip inline code, formatting markers, headings, blockquotes, list markers, table pipes
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/\*([^*]+)\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/^>\s?/gm, '');
  text = text.replace(/^\s*[-*+]\s+/gm, '');
  text = text.replace(/^\s*\d+\.\s+/gm, '');
  text = text.replace(/^\|?[-:\s|]+\|?$/gm, '');
  text = text.replace(/\|/g, '，');

  // Normalize whitespace
  text = text.replace(/\r\n/g, '\n').replace(/\n{2,}/g, '。\n').replace(/[ \t]+/g, ' ').trim();

  if (typeof maxChars === 'number' && maxChars > 0 && text.length > maxChars) {
    const slice = text.slice(0, maxChars);
    const lastStop = Math.max(
      slice.lastIndexOf('。'),
      slice.lastIndexOf('！'),
      slice.lastIndexOf('？'),
      slice.lastIndexOf('.'),
      slice.lastIndexOf('\n')
    );
    text = (lastStop > maxChars * 0.4 ? slice.slice(0, lastStop + 1) : slice).trim();
  }

  return text;
}

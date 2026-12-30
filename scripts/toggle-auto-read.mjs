import {
  DEFAULT_AUTO_READ_CONFIG,
  STATE_FILE,
  loadAutoReadConfig,
  saveAutoReadConfig,
  stopCurrentPlayback,
} from './vits-shared.mjs';

const cmd = (process.argv[2] || 'status').toLowerCase();

const current = await loadAutoReadConfig();
if (cmd === 'on' || cmd === 'enable') {
  const next = await saveAutoReadConfig({ enabled: true });
  console.log(`Auto-read enabled (${STATE_FILE}):`, JSON.stringify(next, null, 2));
} else if (cmd === 'off' || cmd === 'disable') {
  await stopCurrentPlayback();
  const next = await saveAutoReadConfig({ enabled: false });
  console.log(`Auto-read disabled (${STATE_FILE}):`, JSON.stringify(next, null, 2));
} else if (cmd === 'toggle') {
  const nextEnabled = !current.enabled;
  if (!nextEnabled) await stopCurrentPlayback();
  const next = await saveAutoReadConfig({ enabled: nextEnabled });
  console.log(`Auto-read ${next.enabled ? 'enabled' : 'disabled'} (${STATE_FILE}):`, JSON.stringify(next, null, 2));
} else if (cmd === 'init') {
  const next = await saveAutoReadConfig(DEFAULT_AUTO_READ_CONFIG);
  console.log(`Initialized (${STATE_FILE}):`, JSON.stringify(next, null, 2));
} else {
  console.log(`Auto-read is ${current.enabled ? 'ENABLED' : 'DISABLED'} (${STATE_FILE}):`, JSON.stringify(current, null, 2));
}

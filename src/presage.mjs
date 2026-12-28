import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export function loadEnv(dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  try {
    for (const line of fs.readFileSync(path.join(dir, '.env'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
}
export function extractBreathing(metrics) {
  const arr = metrics?.breathing?.rate;
  if (!Array.isArray(arr)) return [];
  return arr.map(s => ({ rate: Number(s?.value), t: Number(s?.timestamp ?? 0) }))
    .filter(s => Number.isFinite(s.rate) && s.rate > 0);
}
export async function measureFile(filePath, { onRate = () => {}, onStatus = () => {}, timeoutMs = 180000 } = {}) {
  loadEnv();
  const key = process.env.SMARTSPECTRA_API_KEY;
  if (!key) throw new Error('SMARTSPECTRA_API_KEY missing - free key (no card): physiology.presagetech.com/auth/register');
  if (!filePath || !fs.existsSync(filePath)) throw new Error('face clip not found: ' + (filePath ?? '(none)') + ' - set FACE_CLIP to a 30-60s consented face clip');
  const { SmartSpectraSDK, ProcessingStatus, breathingMetrics } = await import('@smartspectra/node-sdk');
  const { decodeMetrics } = await import('@smartspectra/node-sdk/messages');
  const sdk = new SmartSpectraSDK({ apiKey: key, enableTelemetry: false, requestedMetrics: [...breathingMetrics] });
  const samples = [];
  return await new Promise((resolve, reject) => {
    let started = false, done = false;
    const finish = async (err) => {
      if (done) return; done = true; clearTimeout(timer);
      try { await sdk.destroy(); } catch {}
      if (err) reject(err);
      else if (!samples.length) reject(new Error('SDK produced no breathing readings - clip too short/dark or face not framed'));
      else resolve({ samples });
    };
    const timer = setTimeout(() => finish(new Error('measurement timed out after ' + timeoutMs + 'ms')), timeoutMs);
    sdk.on('metrics', buf => { for (const s of extractBreathing(decodeMetrics(buf))) { samples.push(s); onRate(s); } });
    sdk.on('error', (code, message) => finish(new Error('SmartSpectra error ' + code + ': ' + message)));
    sdk.on('processingStatus', status => {
      onStatus(String(status));
      if (status === ProcessingStatus.kRunning) started = true;
      if (started && (status === ProcessingStatus.kIdle || status === ProcessingStatus.kError)) finish();
    });
    sdk.useFile(filePath);
    sdk.start();
  });
}

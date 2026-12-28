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

// ValidationCode values from @smartspectra/node-sdk 3.5.0 (index.d.ts).
export const VALIDATION_NAMES = {
  0: 'kOk', 1: 'kNoFaceFound', 2: 'kMultipleFacesFound', 3: 'kFaceNotCentered',
  4: 'kFaceSizeOutOfRange', 5: 'kTooDark', 6: 'kTooBright', 7: 'kChestNotVisible',
  10: 'kCameraTuning', 11: 'kFrameRateTooLow', 12: 'kExcessiveMotion',
  13: 'kFaceTooClose', 14: 'kFaceTooFar', 15: 'kFaceTooHigh', 16: 'kFaceTooLow',
  17: 'kFaceNotForward',
};
export function validationName(code) {
  return VALIDATION_NAMES[code] ?? `unknown(${code})`;
}

function rateSamples(arr, kind, unit) {
  if (!Array.isArray(arr)) return [];
  return arr.map(s => {
    const sample = { kind, rate: Number(s?.value), t: Number(s?.timestamp ?? 0), unit };
    if (s?.confidence != null && Number.isFinite(Number(s.confidence))) sample.confidence = Number(s.confidence);
    if (typeof s?.stable === 'boolean') sample.stable = s.stable;
    return sample;
  }).filter(s => Number.isFinite(s.rate) && s.rate > 0);
}

// Every sample is labelled with the signal it actually came from: a pulse
// reading is never presented as breathing, or vice versa.
export function extractBreathing(metrics) {
  return rateSamples(metrics?.breathing?.rate, 'breathing', 'breaths/min');
}
export function extractPulse(metrics) {
  return rateSamples(metrics?.cardio?.pulseRate, 'pulse', 'bpm');
}
export function extractSamples(metrics) {
  return [...extractBreathing(metrics), ...extractPulse(metrics)]
    .sort((a, b) => a.t - b.t || a.kind.localeCompare(b.kind));
}

// { 'breathing.rate': 3, 'cardio.pulseRate': 2, 'face.expression': 0, ... }
// Lengths only — never dumps landmark/trace payloads into logs.
export function metricKeySummary(metrics) {
  const summary = {};
  if (!metrics || typeof metrics !== 'object' || Buffer.isBuffer(metrics)) return summary;
  for (const [group, value] of Object.entries(metrics)) {
    if (!value || typeof value !== 'object') continue;
    for (const [key, field] of Object.entries(value)) {
      if (Array.isArray(field)) summary[`${group}.${key}`] = field.length;
    }
  }
  return summary;
}

const METRIC_NOT_AUTHORIZED = 13; // SmartSpectraErrorCode.kMetricNotAuthorized

async function measureOnce(filePath, bundles, { onRate, onStatus, onValidation, onLog, timeoutMs }) {
  const { SmartSpectraSDK, ProcessingStatus, breathingMetrics, cardioMetrics, faceMetrics } =
    await import('@smartspectra/node-sdk');
  const { decodeMetrics } = await import('@smartspectra/node-sdk/messages');
  const bundleMap = { breathing: breathingMetrics, cardio: cardioMetrics, face: faceMetrics };
  const requestedMetrics = [...new Set(bundles.flatMap(b => [...bundleMap[b]]))];
  const sdk = new SmartSpectraSDK({
    apiKey: process.env.SMARTSPECTRA_API_KEY,
    enableTelemetry: false,
    enableAccumulatedOutput: true,
    requestedMetrics,
  });
  onLog(`SmartSpectra requestedMetrics bundles=${bundles.join('+')} codes=${requestedMetrics.join(',')}`);

  const samples = [];
  const seen = new Set();
  const diagnostics = {
    bundles, packets: 0, accumulatedPackets: 0,
    validationCounts: {}, metricKeysMax: {},
  };
  let lastValidation = null;
  let lastKeySignature = '';

  const ingest = (buf, accumulated) => {
    const metrics = decodeMetrics(buf);
    if (Buffer.isBuffer(metrics)) {
      onLog('metrics packet did not decode to an object (raw Buffer) — check decodeMetrics import');
      return;
    }
    if (accumulated) diagnostics.accumulatedPackets++; else diagnostics.packets++;
    const summary = metricKeySummary(metrics);
    for (const [k, n] of Object.entries(summary)) {
      diagnostics.metricKeysMax[k] = Math.max(diagnostics.metricKeysMax[k] ?? 0, n);
    }
    const nonEmpty = Object.entries(summary).filter(([, n]) => n > 0);
    const signature = nonEmpty.map(([k]) => k).join(' ');
    if (signature !== lastKeySignature) {
      lastKeySignature = signature;
      onLog(`metric keys${accumulated ? ' (accumulated)' : ''}: ` +
        (nonEmpty.length ? nonEmpty.map(([k, n]) => `${k}=${n}`).join(' ') : '(all empty)'));
    }
    // Accumulated packet repeats streamed samples; dedupe on kind+t+rate.
    for (const s of extractSamples(metrics)) {
      const id = `${s.kind}|${s.t}|${s.rate}`;
      if (seen.has(id)) continue;
      seen.add(id);
      samples.push(s);
      onRate(s);
    }
  };

  return await new Promise((resolve, reject) => {
    let started = false, done = false, graceTimer = null;
    const finish = async (err) => {
      if (done) return; done = true;
      clearTimeout(timer); clearTimeout(graceTimer);
      try { await sdk.destroy(); } catch {}
      samples.sort((a, b) => a.t - b.t || a.kind.localeCompare(b.kind));
      const breathing = samples.filter(s => s.kind === 'breathing');
      const pulse = samples.filter(s => s.kind === 'pulse');
      onLog(`SmartSpectra done bundles=${bundles.join('+')} packets=${diagnostics.packets} ` +
        `accumulated=${diagnostics.accumulatedPackets} breathingSamples=${breathing.length} ` +
        `pulseSamples=${pulse.length}`);
      onLog('validationStatus counts: ' + JSON.stringify(diagnostics.validationCounts));
      onLog('metric keys (max lengths): ' + JSON.stringify(diagnostics.metricKeysMax));
      if (err) { err.diagnostics = diagnostics; reject(err); }
      else if (!samples.length) {
        const e = new Error('SDK produced no breathing or pulse readings — see validationStatus/metric-key log above');
        e.diagnostics = diagnostics;
        reject(e);
      } else resolve({ samples, breathing, pulse, diagnostics });
    };
    // Terminal status can precede the accumulated packet; give it a grace
    // window so enableAccumulatedOutput actually gets ingested.
    const finishSoon = (err) => {
      if (done || graceTimer) return;
      graceTimer = setTimeout(() => finish(err), 2500);
    };
    const timer = setTimeout(
      () => finish(new Error('measurement timed out after ' + timeoutMs + 'ms')), timeoutMs);

    sdk.on('metrics', buf => ingest(buf, false));
    sdk.on('accumulatedMetrics', buf => ingest(buf, true));
    sdk.on('validationStatus', (code, timestampUs, hint) => {
      const name = validationName(code);
      diagnostics.validationCounts[name] = (diagnostics.validationCounts[name] ?? 0) + 1;
      if (code !== lastValidation) {
        lastValidation = code;
        onLog(`validationStatus ${name} (${code})${hint ? ' — ' + hint : ''}`);
      }
      onValidation(code, timestampUs, hint);
    });
    sdk.on('error', (code, message) => {
      onLog(`SmartSpectra error ${code}: ${message} (samples so far: ${samples.length})`);
      if (samples.length) { finishSoon(); return; }
      const err = new Error('SmartSpectra error ' + code + ': ' + message);
      err.code = code;
      finish(err);
    });
    sdk.on('processingStatus', status => {
      onStatus(String(status));
      onLog('processingStatus ' + status);
      if (status === ProcessingStatus.kRunning) started = true;
      if (status === ProcessingStatus.kError) finishSoon();
      else if (started && status === ProcessingStatus.kIdle) finishSoon();
    });
    try {
      // Real-time pacing: flooding the pipeline as-fast-as-possible drops
      // frames and can starve the measurement windows. Frame timestamps
      // still come from the file's playback position.
      sdk.useFile(filePath, { interframeDelayMs: 33 });
      sdk.start();
    } catch (e) { finish(e); }
  });
}

export async function measureFile(filePath, {
  onRate = () => {}, onStatus = () => {}, onValidation = () => {},
  onLog = (...args) => console.log(...args), timeoutMs = 600000,
} = {}) {
  loadEnv();
  if (!process.env.SMARTSPECTRA_API_KEY) {
    throw new Error('SMARTSPECTRA_API_KEY missing - free key (no card): physiology.presagetech.com/auth/register');
  }
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('face clip not found: ' + (filePath ?? '(none)') + ' - set FACE_CLIP to a consented face+chest clip');
  }
  const opts = { onRate, onStatus, onValidation, onLog, timeoutMs };
  // Breathing + cardio (pulse/HRV) + face (landmarks/blink/talk/expression).
  // If the key is not provisioned for a bundle, step down instead of failing
  // the whole measurement; whatever signal arrives stays honestly labelled.
  const ladder = [['breathing', 'cardio', 'face'], ['breathing', 'cardio'], ['breathing']];
  let lastErr;
  for (const bundles of ladder) {
    try {
      return await measureOnce(filePath, bundles, opts);
    } catch (e) {
      lastErr = e;
      if (e.code !== METRIC_NOT_AUTHORIZED) throw e;
      onLog(`metric bundle not authorized for this key (${bundles.join('+')}); retrying with fewer bundles`);
    }
  }
  throw lastErr;
}

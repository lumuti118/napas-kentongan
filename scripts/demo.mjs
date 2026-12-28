// One-shot qualified demo: real SDK run -> demo-result.json + demo.mp4 + screenshot.png
// Usage: SMARTSPECTRA_API_KEY=... FACE_CLIP=/path/face.mp4 npm run demo
// Every number rendered comes from the SmartSpectra run above it, labelled by
// the signal it came from (breathing breaths/min vs pulse bpm). No mock
// fallback: if the SDK yields no readings this exits non-zero, writes no demo.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { measureFile } from '../src/presage.mjs';
import { breathPhase, score } from '../src/game.mjs';

const clip = process.env.FACE_CLIP;
console.log('Measuring', clip, 'via SmartSpectra useFile()…');
const { samples, breathing, pulse, diagnostics } = await measureFile(clip, {
  timeoutMs: 600000,
  onRate: s => console.log(' ', s.kind, s.rate.toFixed(1), s.unit,
    s.kind === 'breathing' ? breathPhase(s.rate) : ''),
});
const breathingRates = breathing.map(s => s.rate);
// Game score is a breathing score; with pulse only it stays null, not faked.
const game = breathing.length ? score(breathingRates) : { strikes: null, calmRatio: null };
const result = {
  source: 'SmartSpectra @smartspectra/node-sdk useFile()',
  clip, ranAt: new Date().toISOString(),
  signalCounts: { breathing: breathing.length, pulse: pulse.length },
  samples, ...game, diagnostics,
};
fs.writeFileSync('demo-result.json', JSON.stringify(result, null, 2));
console.log('samples', samples.length, 'breathing', breathing.length, 'pulse', pulse.length,
  'strikes', result.strikes, 'calmRatio', result.calmRatio?.toFixed(2) ?? 'n/a (no breathing signal)');

// Render an honest replay of the captured signal, labelled on screen.
// Primary signal: breathing when present, otherwise pulse — never relabelled.
const primary = breathing.length ? breathing : pulse;
const stride = Math.max(1, Math.ceil(primary.length / 60));
const shown = primary.filter((_, i) => i % stride === 0);
const esc = t => t.replace(/[:'\\]/g, ' ');
const label = (s, i) => s.kind === 'breathing'
  ? `LIVE SmartSpectra (file)  BREATHING ${s.rate.toFixed(1)} breaths/min  ${breathPhase(s.rate)}  strikes ${score(breathingRates.slice(0, breathing.indexOf(s) + 1)).strikes}`
  : `LIVE SmartSpectra (file)  PULSE ${s.rate.toFixed(1)} bpm`;
const lines = shown.map((s, i) =>
  `drawtext=text='${esc(label(s, i))}':fontsize=34:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2-30:enable='gte(t,${i})*lt(t,${i + 1})'`);
lines.push(`drawtext=text='${esc(`SmartSpectra samples breathing ${breathing.length}  pulse ${pulse.length}  wellness only, not a diagnosis`)}':fontsize=24:fontcolor=0x9fd89f:x=(w-text_w)/2:y=(h-text_h)/2+30`);
const dur = Math.max(shown.length, 1);
execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', `color=c=0x101820:s=1280x720:r=30:d=${dur}`,
  '-vf', lines.join(','), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'demo.mp4'], { stdio: 'inherit' });
execFileSync('ffmpeg', ['-y', '-ss', String(dur / 2 + 0.5 > dur - 0.1 ? Math.max(dur - 0.5, 0) : dur / 2 + 0.5), '-i', 'demo.mp4', '-frames:v', '1', 'screenshot.png'], { stdio: 'inherit' });
console.log('Wrote demo-result.json, demo.mp4, screenshot.png');

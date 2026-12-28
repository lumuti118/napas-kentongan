// One-shot qualified demo: real SDK run -> demo-result.json + demo.mp4 + screenshot.png
// Usage: SMARTSPECTRA_API_KEY=... FACE_CLIP=/path/face.mp4 npm run demo
// Every number rendered comes from the SmartSpectra run above it. No mock fallback:
// if the SDK yields no readings this exits non-zero and writes no demo.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { measureFile } from '../src/presage.mjs';
import { breathPhase, score } from '../src/game.mjs';

const clip = process.env.FACE_CLIP;
console.log('Measuring', clip, 'via SmartSpectra useFile()…');
const { samples } = await measureFile(clip, {
  onRate: s => console.log('  breathing', s.rate.toFixed(1), '/min', breathPhase(s.rate)),
});
const rates = samples.map(s => s.rate);
const result = { source: 'SmartSpectra @smartspectra/node-sdk useFile()', clip,
  ranAt: new Date().toISOString(), samples, ...score(rates) };
fs.writeFileSync('demo-result.json', JSON.stringify(result, null, 2));
console.log('samples', samples.length, 'strikes', result.strikes, 'calmRatio', result.calmRatio.toFixed(2));

// Render an honest replay video of the captured signal (labelled on screen).
const esc = t => t.replace(/[:'\\]/g, ' ');
const lines = samples.map((s, i) =>
  `drawtext=text='${esc(`LIVE SmartSpectra (file)  ${s.rate.toFixed(1)} breaths/min  ${breathPhase(s.rate)}  strikes ${score(rates.slice(0, i + 1)).strikes}`)}':fontsize=34:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t,${i},${i + 1})'`);
const dur = Math.max(samples.length, 1);
execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', `color=c=0x101820:s=1280x720:r=30:d=${dur}`,
  '-vf', lines.join(','), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'demo.mp4'], { stdio: 'inherit' });
execFileSync('ffmpeg', ['-y', '-ss', String(Math.floor(dur / 2)), '-i', 'demo.mp4', '-frames:v', '1', 'screenshot.png'], { stdio: 'inherit' });
console.log('Wrote demo-result.json, demo.mp4, screenshot.png');

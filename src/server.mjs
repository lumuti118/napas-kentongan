import http from 'node:http';
import { measureFile, loadEnv } from './presage.mjs';
import { breathPhase, score } from './game.mjs';

loadEnv();
const state = { status: 'idle', rates: [], error: null, startedAt: null };
const snapshot = () => {
  const breathing = state.rates.filter(s => s.kind === 'breathing');
  const pulse = state.rates.filter(s => s.kind === 'pulse');
  const rates = breathing.map(s => s.rate);
  const last = rates.at(-1) ?? null;
  return { status: state.status, error: state.error, last, lastPulse: pulse.at(-1)?.rate ?? null,
           phase: last ? breathPhase(last) : 'waiting',
           samples: state.rates, signalCounts: { breathing: breathing.length, pulse: pulse.length },
           ...score(rates), hasKey: !!process.env.SMARTSPECTRA_API_KEY,
           hasClip: !!process.env.FACE_CLIP };
};

async function run() {
  if (state.status === 'running') return;
  state.status = 'running'; state.rates = []; state.error = null; state.startedAt = Date.now();
  try {
    await measureFile(process.env.FACE_CLIP, { onRate: s => state.rates.push(s) });
    state.status = 'done';
  } catch (e) { state.status = 'error'; state.error = String(e.message ?? e); }
}

const page = `<!doctype html><meta charset=utf-8><title>NapasKentongan</title>
<style>body{font-family:system-ui;background:#101820;color:#e8f0e8;text-align:center;padding:2rem}
#drum{font-size:7rem;transition:transform .3s}.calm{color:#7fe07f}.fast{color:#ff9a7f}
button{font-size:1.1rem;padding:.6rem 1.2rem;border-radius:.6rem}</style>
<h1>🪘 NapasKentongan</h1>
<p><b>LIVE — SmartSpectra (file)</b> · your breath strikes the kentongan</p>
<div id=drum>🪘</div><h2 id=rate>waiting…</h2><p id=meta></p>
<canvas id=chart width=640 height=160 style="background:#182430;border-radius:.6rem"></canvas>
<p>Consent: measurement runs only after you press start, on the clip you chose.
Nothing is stored. Wellness game, not a medical device.</p>
<button id=go>I consent — start measuring</button>
<script>
go.onclick=async()=>{go.disabled=true;await fetch('/api/measure',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({consent:true})});poll()};
async function poll(){const s=await(await fetch('/api/state')).json();
 rate.textContent=s.last? 'BREATHING '+s.last.toFixed(1)+' breaths/min · '+s.phase
   : s.lastPulse? 'PULSE '+s.lastPulse.toFixed(1)+' bpm' : (s.error||s.status);
 rate.className=s.phase==='fast'?'fast':'calm';
 drum.style.transform='scale('+(s.phase==='calm'?1.15:1)+')';
 meta.textContent='strikes '+s.strikes+' · calm ratio '+Math.round(s.calmRatio*100)+'% · breathing samples '+s.signalCounts.breathing+' · pulse samples '+s.signalCounts.pulse+' · '+s.status;
 const chartSamples=s.samples.filter(p=>p.kind==='breathing');
 const c=chart.getContext('2d');c.clearRect(0,0,640,160);c.strokeStyle='#7fe07f';c.lineWidth=3;c.beginPath();
 chartSamples.forEach((p,i)=>{const x=i/Math.max(1,chartSamples.length-1)*620+10,y=150-Math.min(30,p.rate)/30*140;i?c.lineTo(x,y):c.moveTo(x,y)});c.stroke();
 if(s.status==='running')setTimeout(poll,500); else go.disabled=false;}
poll();
</script>`;

http.createServer(async (q, r) => {
  const send = (code, type, body) => { r.writeHead(code, { 'content-type': type }); r.end(body); };
  if (q.url === '/') return send(200, 'text/html', page);
  if (q.url === '/api/state') return send(200, 'application/json', JSON.stringify(snapshot()));
  if (q.url === '/api/measure' && q.method === 'POST') {
    let body = ''; for await (const c of q) body += c;
    let consent = false; try { consent = JSON.parse(body).consent === true; } catch {}
    if (!consent) return send(400, 'application/json', JSON.stringify({ error: 'explicit consent required' }));
    run(); // async; UI polls /api/state
    return send(202, 'application/json', JSON.stringify({ status: 'running' }));
  }
  send(404, 'text/plain', 'not found');
}).listen(process.env.PORT || 4180, () => console.log('NapasKentongan http://localhost:' + (process.env.PORT || 4180)));

/* Pengelola ffmpeg.wasm (worker.js). Dimuat hanya saat dibutuhkan (±32 MB pertama kali).
   ffmpeg.wasm tidak bersih total antar-proses, jadi worker disegarkan setelah proses berat. */
const listeners = new Set();
let w = null, ready = null, seq = 0, pend = {}, uses = 0, current = null, lock = Promise.resolve();

function start() {
  w = new Worker('worker.js');
  uses = 0;
  w.onmessage = e => {
    const m = e.data;
    if (m.type === 'log' || m.type === 'step') { if (current) current(m.type, m.type === 'log' ? m.msg : m.i); listeners.forEach(f => f(m)); return; }
    const p = pend[m.id];
    if (!p) return;
    delete pend[m.id];
    m.type === 'error' ? p.rej(new Error(m.msg)) : p.res(m);
  };
  w.onerror = e => { if (e.preventDefault) e.preventDefault(); fail(new Error(e.message || 'Worker FFmpeg berhenti')); };
  ready = call({ cmd: 'load' });
  ready.catch(() => { });
  return ready;
}
function call(msg) { return new Promise((res, rej) => { msg.id = ++seq; pend[msg.id] = { res, rej }; w.postMessage(msg); }); }
function fail(err) { const p = pend; pend = {}; Object.values(p).forEach(x => x.rej(err)); }
export function restart(reason) { if (w) w.terminate(); fail(new Error(reason || 'Dibatalkan')); return start(); }
export function cancel() { if (w) restart('Dibatalkan'); }
export function isLoaded() { return !!w; }

/* o: {inputs:[{name,file}], steps:[[args]], output, texts, ignoreError, onLog, onStep, weight} */
export function job(o) {
  const run = lock.then(() => (w ? ready : start())).then(() => {
    const logs = [];
    current = (type, v) => {
      if (type === 'log') { logs.push(v); if (logs.length > 400) logs.shift(); o.onLog && o.onLog(v); }
      else o.onStep && o.onStep(v);
    };
    return call({ cmd: 'job', inputs: o.inputs || [], steps: o.steps, output: o.output, texts: o.texts, ignoreError: o.ignoreError })
      .then(r => {
        current = null; r.logs = logs;
        uses += o.weight == null ? 12 : o.weight;
        if (uses >= 12) restart('segar');
        return r;
      }, err => { current = null; err.logs = logs; if (err.message !== 'Dibatalkan') restart('ulang'); throw err; });
  });
  lock = run.catch(() => { });
  return run;
}

/* Jalankan dengan progres berdasarkan "time=" log. total = durasi keluaran (detik). */
export async function run(o, total, onProg) {
  const stepDur = o.stepDur || [total || 1];
  const all = stepDur.reduce((a, b) => a + b, 0) || 1;
  let cur = 0;
  o.onStep = i => { cur = i; };
  o.onLog = line => {
    const m = /time=\s*(-?\d+):(\d+):([\d.]+)/.exec(line);
    if (!m || !onProg) return;
    const t = Math.max(0, +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]));
    const before = stepDur.slice(0, cur).reduce((a, b) => a + b, 0);
    onProg(Math.min(.99, (before + Math.min(t, stepDur[cur] || t)) / all));
  };
  const r = await job(o);
  if (r.ret !== 0 || (o.output && (!r.data || !r.data.byteLength))) {
    const e = new Error('FFmpeg gagal memproses (kode ' + r.ret + ').');
    e.logs = r.logs; throw e;
  }
  return r;
}

export function atempo(x) {
  const f = [];
  while (x > 2) { f.push(2); x /= 2; }
  while (x < .5) { f.push(.5); x /= .5; }
  f.push(x);
  return f.map(v => 'atempo=' + (+v.toFixed(5))).join(',');
}
export const num = t => (Math.round(t * 1000) / 1000).toFixed(3);

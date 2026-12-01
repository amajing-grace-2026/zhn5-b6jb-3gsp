/* Media: impor video/foto/audio, cek bisa diputar, konversi proxy via ffmpeg,
   thumbnail timeline, gelombang suara. Decoding memakai mediabunny (WebCodecs). */
import { S, emit } from './project.js';
import { uid, ext, toast, progress } from './util.js';
import * as FF from './ffmpeg.js';

let MBp = null;
export const MB = () => MBp || (MBp = import('../vendor/mediabunny.min.mjs'));

const IMG_EXT = /^(jpe?g|png|webp|gif|bmp|avif|heic)$/;
const AUD_EXT = /^(mp3|wav|m4a|aac|ogg|oga|opus|flac|wma|amr)$/;

export function kindOf(file) {
  const t = file.type || '', e = ext(file.name);
  if (t.startsWith('image/') || IMG_EXT.test(e)) return 'image';
  if (t.startsWith('audio/') || AUD_EXT.test(e)) return 'audio';
  return 'video';
}

/* Muat metadata lewat elemen HTML (cek browser bisa memutar). */
function elMeta(url, tag) {
  return new Promise(res => {
    const v = document.createElement(tag);
    v.preload = 'metadata'; v.muted = true;
    const done = ok => { clearTimeout(to); res(ok ? { dur: v.duration, w: v.videoWidth || 0, h: v.videoHeight || 0 } : null); v.removeAttribute('src'); v.load(); };
    const to = setTimeout(() => done(false), 15000);
    v.onloadedmetadata = () => done(isFinite(v.duration) && (tag === 'audio' || v.videoWidth > 0));
    v.onerror = () => done(false);
    v.src = url;
  });
}

async function mbProbe(blob) {
  try {
    const M = await MB();
    const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
    const vt = await input.getPrimaryVideoTrack(), at = await input.getPrimaryAudioTrack();
    const r = {
      dur: await input.computeDuration(),
      video: !!vt, audio: !!at,
      vOk: vt ? await vt.canDecode() : true, aOk: at ? await at.canDecode() : true,
      w: vt ? vt.displayWidth : 0, h: vt ? vt.displayHeight : 0
    };
    input.dispose && input.dispose();
    return r;
  } catch (e) { return null; }
}

/* Konversi file yang tidak didukung browser ke MP4 H.264/AAC (proxy). */
async function transcode(file, kind) {
  const e = ext(file.name) || 'bin', name = 'src.' + e;
  const prog = progress('Mengonversi ' + file.name + ' agar bisa diedit…', () => FF.cancel());
  try {
    prog.set(-1, 'Menyiapkan mesin konversi (pertama kali ±32 MB)…');
    const probe = await FF.job({ inputs: [{ name, file }], steps: [['-hide_banner', '-i', '/in/' + name]], ignoreError: true, weight: 1 });
    const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(probe.logs.join('\n'));
    const dur = d ? +d[1] * 3600 + +d[2] * 60 + parseFloat(d[3]) : 0;
    const out = kind === 'audio' ? 'out.m4a' : 'out.mp4';
    const args = kind === 'audio'
      ? ['-i', '/in/' + name, '-vn', '-c:a', 'aac', '-b:a', '192k', '/out/' + out]
      : ['-i', '/in/' + name, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='min(1920,iw)':-2,format=yuv420p", '-c:v', 'libx264', '-preset', 'veryfast',
        '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '/out/' + out];
    const r = await FF.run({ inputs: [{ name, file }], steps: [args], output: out }, dur, p => prog.set(p));
    return new File([r.data], file.name.replace(/\.[^.]+$/, '') + (kind === 'audio' ? '.m4a' : '.mp4'), { type: kind === 'audio' ? 'audio/mp4' : 'video/mp4' });
  } finally { prog.close(); }
}

/* Daftarkan media dari blob (dipakai saat impor dan saat memuat draft). */
export async function register(rec) {
  const m = Object.assign({ thumbs: [], peaks: null }, rec);
  m.url = URL.createObjectURL(m.blob);
  if (m.kind === 'image') {
    try { m.bitmap = await createImageBitmap(m.blob); } catch (e) {
      const img = new Image(); img.src = m.url; await img.decode(); m.bitmap = img;
    }
    m.w = m.bitmap.width; m.h = m.bitmap.height; m.dur = m.dur || 3600;
    const c = document.createElement('canvas'), th = 72;
    c.height = th; c.width = Math.max(8, Math.round(th * m.w / m.h));
    c.getContext('2d').drawImage(m.bitmap, 0, 0, c.width, c.height);
    m.thumbs = [{ t: 0, c }];
  }
  S.media[m.id] = m;
  if (m.kind === 'video') makeThumbs(m);
  if (m.kind === 'audio' || m.hasAudio) setTimeout(() => peaks(m), 50);
  return m;
}

export async function importFile(file) {
  const kind = kindOf(file);
  let blob = file, name = file.name;
  if (kind === 'image') return register({ id: uid('m'), kind, blob, name, dur: 3600 });
  const url = URL.createObjectURL(file);
  let meta = await elMeta(url, kind === 'audio' ? 'audio' : 'video');
  URL.revokeObjectURL(url);
  let pr = kind === 'video' ? await mbProbe(file) : null;
  const okVideo = kind === 'video' && meta && pr && pr.vOk && pr.aOk;
  const okAudio = kind === 'audio' && meta;
  if (!okVideo && !okAudio) {
    try { blob = await transcode(file, kind); } catch (e) {
      if (e.message === 'Dibatalkan') return null;
      toast('Gagal membuka ' + file.name + ': ' + e.message, 5000);
      return null;
    }
    name = blob.name;
    const u2 = URL.createObjectURL(blob);
    meta = await elMeta(u2, kind === 'audio' ? 'audio' : 'video');
    URL.revokeObjectURL(u2);
    if (kind === 'video') pr = await mbProbe(blob);
    if (!meta) { toast('File ' + file.name + ' tidak bisa dibaca.', 5000); return null; }
  }
  return register({
    id: uid('m'), kind, blob, name, dur: meta.dur, w: meta.w || (pr && pr.w) || 0, h: meta.h || (pr && pr.h) || 0,
    hasAudio: kind === 'audio' ? true : !!(pr && pr.audio), proxy: blob !== file
  });
}

/* ---------- thumbnail ---------- */
async function makeThumbs(m) {
  const th = 72, n = Math.max(1, Math.min(90, Math.ceil(m.dur)));
  const times = Array.from({ length: n }, (_, i) => Math.min(m.dur - .05, (i + .5) * m.dur / n));
  const tw = Math.max(8, Math.round(th * (m.w || 16) / (m.h || 9)));
  try {
    const M = await MB();
    const input = new M.Input({ source: new M.BlobSource(m.blob), formats: M.ALL_FORMATS });
    const vt = await input.getPrimaryVideoTrack();
    const sink = new M.CanvasSink(vt, { width: tw, height: th, fit: 'cover', poolSize: 0 });
    let i = 0;
    for await (const r of sink.canvasesAtTimestamps(times)) {
      if (r) { const c = document.createElement('canvas'); c.width = tw; c.height = th; c.getContext('2d').drawImage(r.canvas, 0, 0); m.thumbs.push({ t: times[i], c }); }
      i++;
      if (i % 10 === 0) emit('thumbs', m.id);
    }
  } catch (e) {
    await thumbsByElement(m, times, tw, th);
  }
  emit('thumbs', m.id);
}
async function thumbsByElement(m, times, tw, th) {
  const v = document.createElement('video');
  v.muted = true; v.src = m.url; v.preload = 'auto';
  await new Promise(r => { v.onloadeddata = r; v.onerror = r; });
  for (const t of times.slice(0, 30)) {
    await new Promise(r => { v.onseeked = r; v.currentTime = t; setTimeout(r, 1500); });
    const c = document.createElement('canvas'); c.width = tw; c.height = th;
    c.getContext('2d').drawImage(v, 0, 0, tw, th);
    m.thumbs.push({ t, c });
  }
  v.removeAttribute('src'); v.load();
}
export function thumbAt(m, t) {
  const a = m.thumbs;
  if (!a.length) return null;
  let best = a[0];
  for (const x of a) if (Math.abs(x.t - t) < Math.abs(best.t - t)) best = x;
  return best.c;
}

/* ---------- gelombang suara (20 titik per detik) ---------- */
export async function peaks(m) {
  if (m.peaks || m._peaking) return;
  m._peaking = true;
  try {
    const M = await MB();
    const input = new M.Input({ source: new M.BlobSource(m.blob), formats: M.ALL_FORMATS });
    const at = await input.getPrimaryAudioTrack();
    if (!at || !(await at.canDecode())) throw new Error('no audio');
    const rate = 20, out = new Float32Array(Math.ceil(m.dur * rate) + 1);
    const sink = new M.AudioBufferSink(at);
    for await (const { buffer, timestamp } of sink.buffers()) {
      const d = buffer.getChannelData(0), sr = buffer.sampleRate, step = sr / rate;
      for (let i = 0; i < d.length; i += 64) {
        const k = Math.floor((timestamp + i / sr) * rate);
        const v = Math.abs(d[i]);
        if (k >= 0 && k < out.length && v > out[k]) out[k] = v;
      }
      void step;
    }
    let mx = 0; out.forEach(v => { if (v > mx) mx = v; });
    if (mx > 0) for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] / mx);
    m.peaks = out;
  } catch (e) { m.peaks = new Float32Array(0); }
  m._peaking = false;
  emit('thumbs', m.id);
}

/* Ambil potongan audio sebagai AudioBuffer (untuk ekspor). */
export async function audioSegment(m, a, b, speed, pitch) {
  if (speed !== 1) return ffAudio(m, a, b, speed, pitch);
  try {
    const M = await MB();
    const input = new M.Input({ source: new M.BlobSource(m.blob), formats: M.ALL_FORMATS });
    const at = await input.getPrimaryAudioTrack();
    if (!at || !(await at.canDecode())) throw new Error('decode');
    const sink = new M.AudioBufferSink(at);
    const parts = [];
    let sr = 48000, ch = 2;
    for await (const { buffer, timestamp } of sink.buffers(a, b)) { parts.push({ buffer, timestamp }); sr = buffer.sampleRate; ch = buffer.numberOfChannels; }
    const len = Math.max(1, Math.round((b - a) * sr));
    const outB = new AudioBuffer({ length: len, numberOfChannels: Math.min(2, ch), sampleRate: sr });
    for (const { buffer, timestamp } of parts) {
      const off = Math.round((timestamp - a) * sr);
      for (let c = 0; c < outB.numberOfChannels; c++) {
        const src = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)), dst = outB.getChannelData(c);
        for (let i = Math.max(0, -off); i < src.length && off + i < len; i++) dst[off + i] = src[i];
      }
    }
    return outB;
  } catch (e) { return ffAudio(m, a, b, 1, true); }
}
async function ffAudio(m, a, b, speed, pitch) {
  const name = 'a.' + (ext(m.name) || 'mp4');
  const af = pitch ? FF.atempo(speed) : 'aresample=48000,asetrate=' + Math.round(48000 * speed) + ',aresample=48000';
  const r = await FF.run({
    inputs: [{ name, file: m.blob }], weight: 3,
    steps: [['-ss', FF.num(a), '-t', FF.num(b - a), '-i', '/in/' + name, '-vn', '-ac', '2', '-ar', '48000', '-af', af, '-f', 'wav', '/out/o.wav']], output: 'o.wav'
  }, (b - a) / speed);
  const ctx = new OfflineAudioContext(2, 1, 48000);
  return ctx.decodeAudioData(r.data.buffer);
}

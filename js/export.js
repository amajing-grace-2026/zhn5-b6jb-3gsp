/* Ekspor: render frame-per-frame dengan kompositor yang sama, encode via WebCodecs (mediabunny).
   Audio dicampur dengan OfflineAudioContext. Format tambahan lewat ffmpeg.wasm. */
import { S, total, canvasSize, isMediaItem } from './project.js';
import { renderFrame, textFont } from './render.js';
import { MB, audioSegment } from './media.js';
import * as FF from './ffmpeg.js';
import { pause } from './preview.js';
import { el, $, progress, toast, download, size, baseName, fmtDur } from './util.js';

export const FORMATS = [
  ['mp4', 'MP4', 'Paling umum (WA, IG, TikTok, YouTube)'], ['webm', 'WebM', 'Untuk web'], ['mov', 'MOV', 'Apple / editor lain'],
  ['mkv', 'MKV', 'Arsip'], ['gif', 'GIF', 'Animasi tanpa suara'], ['avi', 'AVI', 'Pemutar lama'],
  ['mp3', 'MP3', 'Audio saja'], ['m4a', 'M4A', 'Audio saja (AAC)'], ['wav', 'WAV', 'Audio saja (tanpa kompresi)']
];
const RES = [[360, '360p'], [480, '480p'], [720, '720p'], [1080, '1080p (Full HD)'], [1440, '2K'], [2160, '4K']];
const QUAL = [['lo', 'Hemat', .045], ['mid', 'Standar', .075], ['hi', 'Tinggi', .12], ['max', 'Maksimal', .2]];
const MIME = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', gif: 'image/gif', avi: 'video/x-msvideo', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' };

const opt = { fmt: 'mp4', res: 1080, fps: 30, q: 'mid', name: '' };

export function openExport() {
  pause();
  if (total() <= 0) return toast('Timeline masih kosong.');
  opt.name = opt.name || S.project.name;
  const box = el('div', { class: 'modal' });
  const est = el('p', { class: 'hint' });
  const body = el('div', { class: 'mbody' });
  const draw = () => {
    body.innerHTML = '';
    const audioOnly = /^(mp3|m4a|wav)$/.test(opt.fmt), gif = opt.fmt === 'gif';
    body.append(el('label', { class: 'fl', text: 'Nama file' }), el('input', { value: opt.name, oninput: e => { opt.name = e.target.value; } }));
    body.append(el('label', { class: 'fl', text: 'Format' }), el('div', { class: 'chips fmt' }, FORMATS.map(([v, n, d]) => el('button', { class: opt.fmt === v ? 'on' : '', title: d, text: n, onclick: () => { opt.fmt = v; if (v === 'gif' && opt.res > 480) opt.res = 480; draw(); } }))));
    if (!audioOnly) {
      const { W, H } = canvasSize(opt.res);
      body.append(el('label', { class: 'fl', text: 'Resolusi' }), el('div', { class: 'chips' }, RES.filter(r => !gif || r[0] <= 720).map(([v, n]) => el('button', { class: opt.res === v ? 'on' : '', text: n, onclick: () => { opt.res = v; draw(); } }))));
      body.append(el('p', { class: 'hint', text: 'Ukuran keluaran: ' + W + ' × ' + H + ' px' }));
      const fpsList = gif ? [8, 10, 12, 15] : [24, 25, 30, 50, 60];
      if (!fpsList.includes(opt.fps)) opt.fps = gif ? 12 : 30;
      body.append(el('label', { class: 'fl', text: 'Frame per detik' }), el('div', { class: 'chips' }, fpsList.map(v => el('button', { class: opt.fps === v ? 'on' : '', text: v + ' fps', onclick: () => { opt.fps = v; draw(); } }))));
      if (!gif) body.append(el('label', { class: 'fl', text: 'Kualitas' }), el('div', { class: 'chips' }, QUAL.map(([v, n]) => el('button', { class: opt.q === v ? 'on' : '', text: n, onclick: () => { opt.q = v; draw(); } }))));
    }
    const T = total();
    let bytes;
    if (audioOnly) bytes = opt.fmt === 'wav' ? T * 48000 * 4 : T * 192000 / 8;
    else if (gif) { const { W, H } = canvasSize(opt.res); bytes = W * H * opt.fps * T * .12; }
    else { const { W, H } = canvasSize(opt.res); bytes = (W * H * opt.fps * QUAL.find(q => q[0] === opt.q)[2] + 192000) * T / 8; }
    est.textContent = 'Durasi ' + fmtDur(T) + ' · perkiraan ukuran ±' + size(bytes);
    body.append(est);
    if (/^(gif|avi|mp3)$/.test(opt.fmt)) body.append(el('p', { class: 'hint', text: 'Format ini memakai mesin konversi tambahan (±32 MB diunduh sekali) dan lebih lama.' }));
  };
  draw();
  box.append(el('div', { class: 'mbox' }, [
    el('div', { class: 'mhd' }, [el('b', { text: '⬆️ Ekspor video' }), el('button', { class: 'sheet-x', text: '✕', onclick: () => box.remove() })]),
    body,
    el('div', { class: 'mft' }, [el('button', { class: 'btn pri big', text: 'Ekspor sekarang', onclick: () => { box.remove(); runExport(); } })])
  ]));
  document.body.append(box);
}

async function runExport() {
  let cancelled = false;
  let output = null;
  const prog = progress('Mengekspor…', () => { cancelled = true; try { output && output.cancel(); } catch (e) { } FF.cancel(); });
  const t0 = Date.now();
  try {
    const f = opt.fmt, name = (opt.name || 'video').replace(/[\\/:*?"<>|]+/g, '_');
    let blob;
    if (/^(mp3|m4a|wav)$/.test(f)) {
      prog.set(-1, 'Mencampur audio…');
      const buf = await mixAudio(total(), () => cancelled);
      if (!buf) throw new Error('Tidak ada suara di proyek ini.');
      blob = await encodeAudioOnly(buf, f, prog);
    } else {
      blob = await renderVideo(f, prog, () => cancelled, o => { output = o; });
    }
    if (cancelled) return;
    prog.close();
    showDone(blob, name + '.' + f, (Date.now() - t0) / 1000);
  } catch (e) {
    prog.close();
    if (cancelled || e.message === 'Dibatalkan' || /cancel/i.test(e.name || '')) { toast('Ekspor dibatalkan.'); return; }
    console.error(e);
    alert('Ekspor gagal: ' + e.message + (/memory|alloc/i.test(e.message) ? '\n\nCoba resolusi lebih rendah atau video lebih pendek.' : ''));
  }
}

function showDone(blob, name, secs) {
  const url = URL.createObjectURL(blob);
  const kind = /^audio/.test(blob.type) ? 'audio' : blob.type === 'image/gif' ? 'img' : 'video';
  const media = kind === 'audio' ? el('audio', { controls: true, src: url }) : kind === 'img' ? el('img', { src: url }) : el('video', { controls: true, playsinline: true, src: url });
  const file = new File([blob], name, { type: blob.type });
  let share = false;
  try { share = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { }
  const box = el('div', { class: 'modal' }, el('div', { class: 'mbox' }, [
    el('div', { class: 'mhd' }, [el('b', { text: '✅ Selesai dalam ' + fmtDur(secs) }), el('button', { class: 'sheet-x', text: '✕', onclick: () => { box.remove(); URL.revokeObjectURL(url); } })]),
    el('div', { class: 'mbody done' }, [media, el('p', { html: '<b>' + name + '</b> · ' + size(blob.size) })]),
    el('div', { class: 'mft' }, [
      el('button', { class: 'btn pri big', text: '⬇️ Unduh', onclick: () => download(blob, name) }),
      share ? el('button', { class: 'btn big', text: '📤 Bagikan', onclick: () => navigator.share({ files: [file], title: name }).catch(() => { }) }) : null
    ])
  ]));
  document.body.append(box);
}

/* ---------------- video ---------------- */
async function renderVideo(f, prog, isCancelled, setOutput) {
  const M = await MB();
  const gif = f === 'gif', viaFF = gif || f === 'avi';
  const fps = opt.fps, { W, H } = canvasSize(opt.res);
  const T = total(), N = Math.max(1, Math.ceil(T * fps - 1e-6));
  const container = viaFF ? 'mp4' : f;
  const vCodecs = container === 'webm' ? ['vp9', 'vp8', 'av1'] : container === 'mkv' ? ['avc', 'vp9', 'hevc'] : ['avc', 'hevc'];
  const bpp = gif ? .2 : QUAL.find(q => q[0] === opt.q)[2];
  const bitrate = Math.round(W * H * fps * bpp);
  let vCodec = null;
  for (const c of vCodecs) if (await M.canEncodeVideo(c, { width: W, height: H, bitrate })) { vCodec = c; break; }
  if (!vCodec) throw new Error('Browser ini tidak bisa meng-encode video ' + W + '×' + H + '. Pakai Chrome/Edge terbaru, atau pilih resolusi lebih rendah.');

  // audio
  let mixed = null, aCodec = null, audioViaFF = false;
  if (!gif) {
    prog.set(-1, 'Mencampur audio…');
    mixed = await mixAudio(T, isCancelled);
    if (mixed) {
      const want = container === 'webm' ? ['opus', 'vorbis'] : container === 'mkv' ? ['opus', 'aac'] : ['aac'];
      for (const c of want) if (await M.canEncodeAudio(c, { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 })) { aCodec = c; break; }
      if (!aCodec) audioViaFF = true;
    }
  }
  if (isCancelled()) throw new Error('Dibatalkan');

  // font teks harus termuat
  await Promise.all(S.project.items.filter(i => i.type === 'text' || i.type === 'sticker').map(i => document.fonts.load(textFont(i, 40), i.text).catch(() => { })));

  const fmtObj = container === 'webm' ? new M.WebMOutputFormat() : container === 'mkv' ? new M.MkvOutputFormat() : container === 'mov' ? new M.MovOutputFormat({ fastStart: 'in-memory' }) : new M.Mp4OutputFormat({ fastStart: 'in-memory' });
  const target = new M.BufferTarget();
  const output = new M.Output({ format: fmtObj, target });
  setOutput(output);
  const cv = el('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const vs = new M.CanvasSource(cv, { codec: vCodec, bitrate, keyFrameInterval: 2, latencyMode: 'quality' });
  output.addVideoTrack(vs, { frameRate: fps });
  let as = null;
  if (mixed && aCodec) { as = new M.AudioBufferSource({ codec: aCodec, bitrate: 192000 }); output.addAudioTrack(as); }
  await output.start();
  if (as) { await as.add(mixed); as.close(); }

  // sumber frame per item video
  const plans = [];
  for (const it of S.project.items) {
    if (!(it.type === 'clip' || it.type === 'overlay')) continue;
    const m = S.media[it.mediaId];
    if (!m || m.kind !== 'video') continue;
    const times = [];
    for (let i = 0; i < N; i++) { const t = i / fps; if (t >= it.start && t < it.start + it.dur) times.push(Math.min(m.dur - .001, Math.max(0, it.in + (t - it.start) * it.speed))); }
    if (!times.length) continue;
    const input = new M.Input({ source: new M.BlobSource(m.blob), formats: M.ALL_FORMATS });
    const vt = await input.getPrimaryVideoTrack();
    const k = Math.min(1, Math.max(W, H) / Math.max(vt.displayWidth, vt.displayHeight));
    const sink = new M.CanvasSink(vt, { width: Math.max(2, Math.round(vt.displayWidth * k)), height: Math.max(2, Math.round(vt.displayHeight * k)), fit: 'fill', poolSize: 3 });
    plans.push({ it, iter: sink.canvasesAtTimestamps(times)[Symbol.asyncIterator](), input, last: null });
  }
  const cache = new Map();
  const P = { frame: it => { const m = S.media[it.mediaId]; if (!m) return null; if (m.kind === 'image') return m.bitmap; return cache.get(it.id) || null; } };

  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    if (isCancelled()) throw new Error('Dibatalkan');
    const t = i / fps;
    for (const p of plans) {
      if (t >= p.it.start && t < p.it.start + p.it.dur) {
        const r = await p.iter.next();
        if (!r.done && r.value) p.last = r.value.canvas;
        cache.set(p.it.id, p.last);
      }
    }
    renderFrame(ctx, t, P, null);
    await vs.add(t, 1 / fps);
    if (i % 5 === 0) prog.set(i / N * (viaFF || audioViaFF ? .8 : .98), 'frame ' + i + '/' + N + ' · ' + (i / ((performance.now() - t0) / 1000 + .001)).toFixed(0) + ' fps');
  }
  vs.close();
  await output.finalize();
  plans.forEach(p => { try { p.input.dispose && p.input.dispose(); } catch (e) { } });
  let blob = new Blob([target.buffer], { type: MIME[container] });

  if (audioViaFF && mixed) {
    prog.set(.85, 'Menambahkan audio (AAC)…');
    const wav = encodeWav(mixed);
    const r = await FF.run({ inputs: [{ name: 'v.' + container, file: blob }, { name: 'a.wav', file: wav }], steps: [['-i', '/in/v.' + container, '-i', '/in/a.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', '/out/o.' + container]], output: 'o.' + container }, T, p => prog.set(.85 + p * .1));
    blob = new Blob([r.data], { type: MIME[container] });
  }
  if (gif) {
    prog.set(.82, 'Membuat GIF…');
    const r = await FF.run({ inputs: [{ name: 'v.mp4', file: blob }], steps: [['-i', '/in/v.mp4', '-filter_complex', '[0:v]split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', '-loop', '0', '/out/o.gif']], output: 'o.gif' }, T, p => prog.set(.82 + p * .17));
    blob = new Blob([r.data], { type: 'image/gif' });
  }
  if (f === 'avi') {
    prog.set(.82, 'Mengubah ke AVI…');
    const inputs = [{ name: 'v.mp4', file: blob }];
    const args = ['-i', '/in/v.mp4'];
    if (mixed) { inputs.push({ name: 'a.wav', file: encodeWav(mixed) }); args.push('-i', '/in/a.wav', '-map', '0:v', '-map', '1:a', '-c:a', 'libmp3lame', '-b:a', '192k'); }
    args.push('-c:v', 'mpeg4', '-q:v', opt.q === 'lo' ? '8' : opt.q === 'mid' ? '5' : '3', '/out/o.avi');
    const r = await FF.run({ inputs, steps: [args], output: 'o.avi' }, T, p => prog.set(.82 + p * .17));
    blob = new Blob([r.data], { type: MIME.avi });
  }
  return blob;
}

/* ---------------- audio ---------------- */
export async function mixAudio(T, isCancelled) {
  const audible = S.project.items.filter(it => {
    if (!isMediaItem(it) || it.mute || it.volume <= 0) return false;
    const m = S.media[it.mediaId];
    return m && (it.type === 'audio' || (m.kind === 'video' && m.hasAudio));
  });
  if (!audible.length) return null;
  const sr = 48000;
  const off = new OfflineAudioContext(2, Math.max(1, Math.ceil(T * sr)), sr);
  for (const it of audible) {
    if (isCancelled && isCancelled()) throw new Error('Dibatalkan');
    let buf;
    try { buf = await audioSegment(S.media[it.mediaId], it.in, it.out, it.speed || 1, it.pitch !== false); }
    catch (e) { console.warn('audio gagal', it, e); continue; }
    const s = off.createBufferSource(); s.buffer = buf;
    const g = off.createGain();
    const v = it.volume, st = it.start, en = it.start + it.dur;
    g.gain.setValueAtTime(it.fadeIn > 0 ? 0 : v, st);
    if (it.fadeIn > 0) g.gain.linearRampToValueAtTime(v, st + Math.min(it.fadeIn, it.dur));
    if (it.fadeOut > 0) { g.gain.setValueAtTime(v, Math.max(st, en - it.fadeOut)); g.gain.linearRampToValueAtTime(0, en); }
    s.connect(g).connect(off.destination);
    s.start(st, 0, it.dur);
  }
  return off.startRendering();
}

export function encodeWav(b) {
  const ch = b.numberOfChannels, len = b.length, sr = b.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, sr, true);
  out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, len * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => b.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, data[c][i])); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return new Blob([out.buffer], { type: 'audio/wav' });
}

async function encodeAudioOnly(buf, f, prog) {
  const wav = encodeWav(buf);
  if (f === 'wav') return wav;
  if (f === 'm4a') {
    const M = await MB();
    if (await M.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 })) {
      const target = new M.BufferTarget();
      const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
      const as = new M.AudioBufferSource({ codec: 'aac', bitrate: 192000 });
      output.addAudioTrack(as);
      await output.start(); await as.add(buf); as.close(); await output.finalize();
      return new Blob([target.buffer], { type: MIME.m4a });
    }
  }
  prog.set(-1, 'Meng-encode ' + f.toUpperCase() + '…');
  const args = f === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '192k'] : ['-c:a', 'aac', '-b:a', '192k'];
  const r = await FF.run({ inputs: [{ name: 'a.wav', file: wav }], steps: [['-i', '/in/a.wav'].concat(args, ['/out/o.' + f])], output: 'o.' + f }, buf.duration, p => prog.set(p));
  return new Blob([r.data], { type: MIME[f] });
}

/* Simpan frame saat ini sebagai foto PNG resolusi penuh. */
export async function saveFrame(snapshot) {
  const { W, H } = canvasSize(1080);
  const c = snapshot(W, H);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  download(blob, baseName(S.project.name) + '-frame.png');
}
export { $ };

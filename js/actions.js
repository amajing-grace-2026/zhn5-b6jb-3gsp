/* Aksi edit tingkat tinggi yang dipakai toolbar, panel, dan pintasan keyboard. */
import { S, emit, commit, clips, byId, selected, addItem, removeItem, duplicate, splitAtPlayhead, splitItem, itemsAt, layout,
  makeMediaItem, makeText, select, total } from './project.js';
import { importFile, register, kindOf } from './media.js';
import * as FF from './ffmpeg.js';
import { pause, play, waitSeek, clipFrame, seek } from './preview.js';
import { dims, TEXT_PRESETS } from './render.js';
import { el, uid, toast, progress } from './util.js';
import { saveMedia } from './store.js';

const ACCEPT = 'video/*,image/*,audio/*,.mkv,.avi,.mov,.flv,.wmv,.3gp,.ts,.m4v,.mts,.heic';

export function pickFiles(accept = ACCEPT, multiple = true) {
  return new Promise(res => {
    const i = el('input', { type: 'file', accept, multiple });
    i.onchange = () => res(Array.from(i.files || []));
    i.click();
  });
}

/* Impor file ke pustaka; jika `place` diisi, langsung ditaruh di timeline. */
export async function importAndPlace(files, place) {
  const added = [];
  const wasEmpty = !S.project.items.length;
  let after = null;
  for (const f of files) {
    if (files.length > 1) toast('Membuka ' + f.name + '…', 1500);
    const m = await importFile(f);
    if (!m) continue;
    await persist(m);
    added.push(m);
    emit('media');
    if (place) {
      const it = placeMedia(m, place === 'auto' ? (m.kind === 'audio' ? 'audio' : 'clip') : place, false, after);
      if (it.type === 'clip') after = it;
    }
  }
  if (place && added.length) { commit('impor'); emit('select'); if (wasEmpty) emit('fit'); }
  return added;
}
export async function persist(m) {
  try { await saveMedia({ id: m.id, projectId: S.project.id, blob: m.blob, name: m.name, kind: m.kind, dur: m.dur, w: m.w, h: m.h, hasAudio: m.hasAudio }); }
  catch (e) { console.warn('simpan media gagal', e); }
}

export function placeMedia(m, type, doCommit = true, after = null) {
  if (m.kind === 'audio') type = 'audio';
  if (type === 'clip') {
    // sisipkan di sambungan terdekat dari playhead (atau setelah klip `after`)
    const it = makeMediaItem('clip', m, 0);
    layout();
    const cs = clips();
    let pos;
    if (after && S.project.items.includes(after)) pos = S.project.items.indexOf(after) + 1;
    else {
      const nxt = cs.find(c => S.t < c.start + c.dur / 2);
      pos = nxt ? S.project.items.indexOf(nxt) : (cs.length ? S.project.items.indexOf(cs[cs.length - 1]) + 1 : 0);
    }
    S.project.items.splice(pos, 0, it);
    S.sel = it.id;
    if (doCommit) { commit('tambah'); emit('select'); }
    return it;
  }
  const it = makeMediaItem(type, m, S.t);
  S.project.items.push(it);
  S.sel = it.id;
  if (doCommit) { commit('tambah'); emit('select'); }
  return it;
}

export function addTextPreset(i) {
  const p = TEXT_PRESETS[i] ? JSON.parse(JSON.stringify(TEXT_PRESETS[i].p)) : {};
  addItem(makeText(S.t, p));
  emit('panel', 'edit');
  emit('focusText');
}

export function deleteSelected() {
  if (!S.sel) return toast('Pilih item dulu di timeline.');
  removeItem(S.sel);
}
export function dupSelected() { if (!S.sel) return toast('Pilih item dulu.'); duplicate(S.sel); }
export function split() { pause(); if (!splitAtPlayhead()) toast('Taruh garis waktu di tengah klip yang mau dipotong.'); }

/* Hapus bagian kiri / kanan dari playhead pada item terpilih (atau klip di playhead). */
export function trimSide(side) {
  pause();
  const t = S.t, sel = selected();
  const it = sel && t > sel.start && t < sel.start + sel.dur ? sel : itemsAt(t, x => x.type === 'clip')[0];
  if (!it) return toast('Taruh garis waktu di tengah klip.');
  const b = splitItem(it, t);
  if (!b) return;
  if (side === 'left') { removeItem(it.id); S.sel = b.id; } else { removeItem(b.id); S.sel = it.id; }
  if (side === 'left' && b.type === 'clip') seek(b.start);
  commit('trim'); emit('select');
}

/* Bekukan frame: sisipkan foto diam 3 detik di posisi playhead. */
export async function freezeFrame() {
  pause();
  const sel = selected();
  const c = sel && (sel.type === 'clip' || sel.type === 'overlay') && S.t >= sel.start && S.t < sel.start + sel.dur ? sel : itemsAt(S.t, x => x.type === 'clip')[0];
  if (!c) return toast('Taruh garis waktu di atas klip video.');
  const m = S.media[c.mediaId];
  if (m.kind !== 'video') return toast('Bekukan frame hanya untuk video.');
  await waitSeek();
  const src = clipFrame(c);
  const [w, h] = dims(src);
  if (!w) return toast('Frame belum siap, coba lagi.');
  const cv = el('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(src, 0, 0, w, h);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .95));
  const nm = await register({ id: uid('m'), kind: 'image', blob, name: 'Frame beku.jpg', dur: 3600 });
  await persist(nm); emit('media');
  const t = S.t;
  const b = splitItem(c, t);
  const fr = JSON.parse(JSON.stringify(c));
  Object.assign(fr, { id: uid('c'), mediaId: nm.id, in: 0, out: 3, speed: 1, fadeIn: 0, fadeOut: 0 });
  if (fr.anim) fr.anim = { in: { t: 'none', d: .5 }, out: { t: 'none', d: .5 }, loop: 'none' };
  if (c.type === 'clip') { fr.trans = { t: 'none', d: .5 }; S.project.items.splice(S.project.items.indexOf(c) + 1, 0, fr); }
  else {
    fr.start = t;
    S.project.items.push(fr);
    if (b) b.start = t + 3;
  }
  S.sel = fr.id;
  commit('bekukan'); emit('select');
  toast('Frame dibekukan 3 detik.');
}

/* Balik (reverse) klip memakai ffmpeg, per potongan 2 detik agar hemat memori. */
export async function reverseClip() {
  const c = selected();
  if (!c || !(c.type === 'clip' || c.type === 'overlay')) return toast('Pilih klip video dulu.');
  const m = S.media[c.mediaId];
  if (m.kind !== 'video') return toast('Hanya video yang bisa dibalik.');
  const len = c.out - c.in;
  if (len > 90 && !confirm('Klip ' + Math.round(len) + ' detik. Membalik video panjang bisa lama. Lanjut?')) return;
  pause();
  const prog = progress('Membalik video…', () => FF.cancel());
  try {
    prog.set(-1, 'Menyiapkan mesin (pertama kali ±32 MB)…');
    const name = 'src.' + (m.name.split('.').pop() || 'mp4');
    const long = Math.max(m.w, m.h), sc = long > 1920 ? (m.w >= m.h ? 'scale=1920:-2,' : 'scale=-2:1920,') : '';
    const chunk = 2, steps = [], list = [], durs = [];
    for (let a = c.in, k = 0; a < c.out - .01; a += chunk, k++) {
      const d = Math.min(chunk, c.out - a);
      const args = ['-ss', FF.num(a), '-t', FF.num(d), '-i', '/in/' + name, '-vf', sc + 'reverse,format=yuv420p'];
      if (m.hasAudio) args.push('-af', 'areverse', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2'); else args.push('-an');
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-r', '30', '/out/r' + k + '.mp4');
      steps.push(args); list.unshift("file '/out/r" + k + ".mp4'"); durs.push(d);
    }
    steps.push(['-f', 'concat', '-safe', '0', '-i', '/out/list.txt', '-c', 'copy', '-movflags', '+faststart', '/out/out.mp4']);
    durs.push(len);
    const r = await FF.run({ inputs: [{ name, file: m.blob }], texts: [{ name: 'list.txt', data: list.join('\n') }], steps, output: 'out.mp4', stepDur: durs }, len, p => prog.set(p));
    const blob = new File([r.data], m.name.replace(/\.[^.]+$/, '') + ' (terbalik).mp4', { type: 'video/mp4' });
    const nm = await register({ id: uid('m'), kind: 'video', blob, name: blob.name, dur: len, w: m.w, h: m.h, hasAudio: m.hasAudio });
    await persist(nm); emit('media');
    c.mediaId = nm.id; c.in = 0; c.out = len;
    commit('balik'); emit('select');
    toast('Klip berhasil dibalik.');
  } catch (e) {
    if (e.message !== 'Dibatalkan') toast('Gagal membalik: ' + e.message, 5000);
  } finally { prog.close(); }
}

export function extractAudio() {
  const c = selected();
  if (!c || !(c.type === 'clip' || c.type === 'overlay')) return toast('Pilih klip video dulu.');
  const m = S.media[c.mediaId];
  if (!m.hasAudio) return toast('Klip ini tidak punya suara.');
  const a = { id: uid('a'), type: 'audio', mediaId: c.mediaId, start: c.start, in: c.in, out: c.out, dur: c.dur, speed: c.speed, pitch: c.pitch, volume: c.volume, fadeIn: c.fadeIn, fadeOut: c.fadeOut, mute: false };
  S.project.items.push(a);
  c.mute = true;
  S.sel = a.id;
  commit('ekstrak audio'); emit('select');
  toast('Audio dipisah ke lajur audio; suara klip dibisukan.');
}

export function toggleLayer() {
  const c = selected();
  if (!c || !(c.type === 'clip' || c.type === 'overlay')) return;
  const i = S.project.items.indexOf(c);
  S.project.items.splice(i, 1);
  if (c.type === 'clip') {
    c.type = 'overlay'; c.start = S.t; if (c.tf.s === 1) c.tf.s = .5; delete c.trans;
    S.project.items.push(c);
  } else {
    c.type = 'clip'; c.trans = { t: 'none', d: .5 }; c.tf = Object.assign(c.tf, { x: .5, y: .5, s: 1 });
    addItem(c, true); return;
  }
  commit('lapisan'); emit('select');
}

export function applyTransition(id, d, all) {
  const cs = clips();
  let targets = [];
  if (all) targets = cs.slice(0, -1);
  else {
    let c = selected();
    if (!c || c.type !== 'clip' || cs.indexOf(c) === cs.length - 1) {
      // sambungan terdekat dari playhead
      let best = null, bd = 1e9;
      cs.slice(0, -1).forEach(x => { const dd = Math.abs(x.start + x.dur - S.t); if (dd < bd) { bd = dd; best = x; } });
      c = best;
    }
    if (!c) return toast('Butuh minimal 2 klip di video utama untuk transisi.');
    targets = [c];
    S.sel = c.id;
  }
  targets.forEach(c => { c.trans = { t: id, d: d || (c.trans && c.trans.d) || .6 }; });
  commit('transisi'); emit('select');
  if (targets[0]) seek(Math.max(0, targets[0].start + targets[0].dur - (targets[0]._tr || .6) - .4));
}

/* Rekam suara (voice over) sambil memutar video. */
let rec = null;
export async function toggleRecord(onState) {
  if (rec) { rec.stop(); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { return toast('Mikrofon tidak bisa dipakai: ' + e.message, 4000); }
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(x => window.MediaRecorder && MediaRecorder.isTypeSupported(x)) || '';
  const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [], start = S.t, t0 = performance.now();
  r.ondataavailable = e => e.data.size && chunks.push(e.data);
  r.onstop = async () => {
    stream.getTracks().forEach(t => t.stop());
    rec = null; pause(); onState && onState(false);
    const dur = (performance.now() - t0) / 1000;
    if (dur < .3) return;
    const type = r.mimeType || 'audio/webm';
    const blob = new File(chunks, 'Rekaman suara.' + (type.includes('mp4') ? 'm4a' : 'webm'), { type });
    const m = await register({ id: uid('m'), kind: 'audio', blob, name: 'Rekaman ' + new Date().toLocaleTimeString('id-ID'), dur, hasAudio: true });
    await persist(m); emit('media');
    const it = makeMediaItem('audio', m, start);
    S.project.items.push(it); S.sel = it.id;
    commit('rekam'); emit('select');
    toast('Rekaman suara ditambahkan.');
  };
  rec = r;
  r.start(250);
  onState && onState(true);
  if (total() > S.t + .1) play();
}
export const isRecording = () => !!rec;

/* Impor subtitle .srt jadi item teks. */
export async function importSrt() {
  const [f] = await pickFiles('.srt,.vtt,text/plain', false);
  if (!f) return;
  const txt = (await f.text()).replace(/\r/g, '');
  const tc = s => { const m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(s) || /(\d+):(\d+)[,.](\d+)/.exec(s); if (!m) return NaN; return m.length === 5 ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : +m[1] * 60 + +m[2] + +m[3] / 1000; };
  const preset = TEXT_PRESETS.find(p => p.n === 'Subtitle').p;
  let n = 0;
  txt.split(/\n\s*\n/).forEach(b => {
    const lines = b.trim().split('\n');
    const li = lines.findIndex(l => l.includes('-->'));
    if (li < 0) return;
    const [a, z] = lines[li].split('-->').map(tc);
    const text = lines.slice(li + 1).join('\n').replace(/<[^>]+>/g, '').trim();
    if (!text || !(z > a)) return;
    const it = makeText(a, JSON.parse(JSON.stringify(preset)));
    it.dur = z - a; it.text = text; it.anim = { in: { t: 'none', d: .3 }, out: { t: 'none', d: .3 }, loop: 'none' };
    S.project.items.push(it); n++;
  });
  if (!n) return toast('Tidak ada subtitle yang terbaca di file itu.');
  commit('subtitle'); emit('select');
  toast(n + ' baris subtitle ditambahkan.');
}

export async function importStickerImage() {
  const files = await pickFiles('image/*', true);
  if (files.length) importAndPlace(files, 'overlay');
}
export { kindOf, byId, select };

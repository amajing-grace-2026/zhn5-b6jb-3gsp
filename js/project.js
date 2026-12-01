/* Model proyek: item timeline, tata letak, riwayat undo/redo, operasi edit. */
import { uid, clamp } from './util.js';

export const RATIOS = [
  ['orig', 'Asli'], ['9:16', '9:16'], ['16:9', '16:9'], ['1:1', '1:1'], ['4:5', '4:5'],
  ['3:4', '3:4'], ['4:3', '4:3'], ['21:9', '21:9'], ['2:1', '2:1']
];

export const S = {
  project: null,      // data tersimpan
  media: {},          // registri media runtime (lihat media.js)
  sel: null,          // id item terpilih
  t: 0,               // posisi playhead (detik)
  playing: false
};

const bus = {};
export function on(ev, fn) { (bus[ev] = bus[ev] || []).push(fn); }
export function emit(ev, a) { (bus[ev] || []).forEach(f => f(a)); }

export function newProject(name) {
  return {
    id: uid('p'), name: name || 'Proyek ' + new Date().toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    created: Date.now(), updated: Date.now(),
    ratio: 'orig', bg: { type: 'blur', color: '#000000' }, items: [], ver: 1
  };
}

/* ---------- ukuran kanvas ---------- */
export function canvasSize(short = 1080) {
  const p = S.project;
  let rw = 9, rh = 16;
  if (p.ratio === 'orig') {
    const c = clips()[0], m = c && S.media[c.mediaId];
    if (m && m.w && m.h) { rw = m.w; rh = m.h; }
  } else { const a = p.ratio.split(':'); rw = +a[0]; rh = +a[1]; }
  let W, H;
  if (rw >= rh) { H = short; W = short * rw / rh; } else { W = short; H = short * rh / rw; }
  return { W: Math.round(W / 2) * 2, H: Math.round(H / 2) * 2 };
}

/* ---------- akses item ---------- */
export const items = () => S.project.items;
export const clips = () => S.project.items.filter(i => i.type === 'clip');
export const byId = id => S.project.items.find(i => i.id === id);
export const selected = () => S.sel ? byId(S.sel) : null;
export const isMediaItem = it => it.type === 'clip' || it.type === 'overlay' || it.type === 'audio';
export const isVisual = it => it.type === 'clip' || it.type === 'overlay';

export function srcTime(it, t) { return it.in + (t - it.start) * (it.speed || 1); }

export function mediaLen(it) { return (it.out - it.in) / (it.speed || 1); }

/* Hitung start/dur item utama (magnetis + transisi) dan lajur item lain. */
export function layout() {
  const cs = clips();
  let t = 0;
  cs.forEach((c, i) => {
    c.start = t;
    c.dur = mediaLen(c);
    const nx = cs[i + 1];
    let tr = 0;
    if (nx && c.trans && c.trans.t !== 'none') tr = Math.min(c.trans.d, c.dur / 2, mediaLen(nx) / 2);
    c._tr = Math.max(0, tr);
    t += c.dur - c._tr;
  });
  S.project.items.forEach(it => { if (it.type !== 'clip' && isMediaItem(it)) it.dur = mediaLen(it); });
  const groups = { overlay: [], text: [], audio: [], effect: [] };
  S.project.items.forEach(it => {
    if (it.type === 'clip') return;
    const g = it.type === 'sticker' ? 'text' : it.type;
    groups[g].push(it);
  });
  for (const g in groups) {
    const lanes = [];
    groups[g].slice().sort((a, b) => a.start - b.start).forEach(it => {
      let l = lanes.findIndex(end => end <= it.start + 1e-3);
      if (l < 0) { l = lanes.length; lanes.push(0); }
      lanes[l] = it.start + it.dur;
      it._lane = l;
    });
    groups[g]._lanes = Math.max(1, lanes.length);
  }
  S.lanes = { overlay: groups.overlay._lanes, text: groups.text._lanes, audio: groups.audio._lanes, effect: groups.effect._lanes };
}

export function total() {
  let e = 0;
  S.project.items.forEach(it => { e = Math.max(e, it.start + it.dur); });
  return e;
}

/* ---------- riwayat ---------- */
const hist = { past: [], future: [] };
let lastSnap = null;
export function resetHistory() { hist.past = []; hist.future = []; lastSnap = JSON.stringify(S.project.items); }
/* Panggil setelah perubahan selesai (bukan tiap gerakan slider). */
export function commit(label) {
  const snap = JSON.stringify(S.project.items);
  if (snap === lastSnap) { changed(); return; }
  if (lastSnap != null) hist.past.push(lastSnap);
  if (hist.past.length > 80) hist.past.shift();
  hist.future = [];
  lastSnap = snap;
  S.project.updated = Date.now();
  changed();
  emit('commit', label);
}
export function changed() { layout(); emit('change'); }
export function undo() {
  if (!hist.past.length) return false;
  hist.future.push(lastSnap);
  lastSnap = hist.past.pop();
  S.project.items = JSON.parse(lastSnap);
  if (S.sel && !byId(S.sel)) S.sel = null;
  changed(); emit('commit', 'undo'); emit('select');
  return true;
}
export function redo() {
  if (!hist.future.length) return false;
  hist.past.push(lastSnap);
  lastSnap = hist.future.pop();
  S.project.items = JSON.parse(lastSnap);
  if (S.sel && !byId(S.sel)) S.sel = null;
  changed(); emit('commit', 'redo'); emit('select');
  return true;
}
export const canUndo = () => hist.past.length > 0;
export const canRedo = () => hist.future.length > 0;

export function select(id) { S.sel = id; emit('select'); }

/* ---------- pembuat item ---------- */
const baseVisual = () => ({
  tf: { x: .5, y: .5, s: 1, r: 0, fx: false, fy: false }, opacity: 1,
  crop: { l: 0, t: 0, r: 0, b: 0 },
  adj: { bri: 0, con: 0, sat: 0, tmp: 0, hue: 0, blur: 0, vig: 0, sharp: 0 },
  filter: { id: 'none', k: 1 },
  anim: { in: { t: 'none', d: .5 }, out: { t: 'none', d: .5 }, loop: 'none' },
  blend: 'source-over', chroma: { on: false, color: '#00ff00', sim: .35, smooth: .1 },
  mask: { t: 'none', s: .8, f: 0, inv: false }
});

export function makeMediaItem(type, m, start) {
  const dur = m.kind === 'image' ? 3 : m.dur;
  const it = {
    id: uid(type[0]), type, mediaId: m.id, start: start || 0, in: 0, out: dur, dur,
    speed: 1, pitch: true, volume: 1, fadeIn: 0, fadeOut: 0, mute: false
  };
  if (type !== 'audio') Object.assign(it, baseVisual());
  if (type === 'clip') it.trans = { t: 'none', d: .5 };
  if (type === 'overlay') it.tf.s = .5;
  return it;
}

export function makeText(start, preset) {
  return Object.assign({
    id: uid('t'), type: 'text', start, dur: 3, text: 'Ketik teks di sini',
    font: 'Poppins', size: .055, color: '#ffffff', bold: true, italic: false, align: 'center', spacing: 0, lineH: 1.2,
    stroke: false, strokeColor: '#000000', strokeW: .5, shadow: true, shadowColor: '#000000',
    bgOn: false, bgColor: '#000000', bgAlpha: .6, radius: .3,
    tf: { x: .5, y: .72, s: 1, r: 0 }, opacity: 1,
    anim: { in: { t: 'fade', d: .4 }, out: { t: 'fade', d: .3 }, loop: 'none' }
  }, preset || {});
}
export function makeSticker(start, emoji) {
  return {
    id: uid('s'), type: 'sticker', start, dur: 3, text: emoji, size: .14,
    tf: { x: .5, y: .4, s: 1, r: 0 }, opacity: 1,
    anim: { in: { t: 'pop', d: .4 }, out: { t: 'none', d: .3 }, loop: 'none' }
  };
}
export function makeEffect(start, fx) { return { id: uid('e'), type: 'effect', start, dur: 2, fx, k: 1 }; }

/* ---------- operasi ---------- */
export function addItem(it, sel = true) {
  if (it.type === 'clip') {
    // sisipkan klip utama di posisi playhead (setelah klip yang sedang dilewati)
    const cs = clips();
    let idx = cs.findIndex(c => S.t < c.start + c.dur / 2);
    if (idx < 0) idx = cs.length;
    const before = cs[idx];
    const pos = before ? S.project.items.indexOf(before) : S.project.items.length;
    S.project.items.splice(pos, 0, it);
  } else S.project.items.push(it);
  if (sel) S.sel = it.id;
  commit('tambah');
  emit('select');
  return it;
}

export function removeItem(id) {
  const i = S.project.items.findIndex(x => x.id === id);
  if (i < 0) return;
  S.project.items.splice(i, 1);
  if (S.sel === id) S.sel = null;
  commit('hapus'); emit('select');
}

export function duplicate(id) {
  const it = byId(id);
  if (!it) return;
  const c = JSON.parse(JSON.stringify(it));
  c.id = uid(it.type[0]);
  if (it.type === 'clip') S.project.items.splice(S.project.items.indexOf(it) + 1, 0, c);
  else { c.start = it.start + it.dur; S.project.items.push(c); }
  S.sel = c.id;
  commit('duplikat'); emit('select');
  return c;
}

/* Item yang aktif di waktu t (untuk split). */
export function itemsAt(t, filter) {
  return S.project.items.filter(it => t > it.start + 1e-3 && t < it.start + it.dur - 1e-3 && (!filter || filter(it)));
}

export function splitItem(it, t) {
  if (!(t > it.start + .05 && t < it.start + it.dur - .05)) return null;
  const b = JSON.parse(JSON.stringify(it));
  b.id = uid(it.type[0]);
  if (isMediaItem(it)) {
    const st = srcTime(it, t);
    const m = S.media[it.mediaId];
    b.in = st; it.out = st;
    if (m && m.kind === 'image') { b.in = 0; b.out = (b.start + b.dur) - t; it.in = 0; it.out = t - it.start; }
    it.fadeOut = 0; b.fadeIn = 0;
    if (it.anim) { b.anim.in = { t: 'none', d: .5 }; it.anim.out = { t: 'none', d: .5 }; }
  } else {
    b.start = t; b.dur = it.start + it.dur - t; it.dur = t - it.start;
    if (it.anim) { b.anim.in = { t: 'none', d: .5 }; it.anim.out = { t: 'none', d: .5 }; }
  }
  if (it.type === 'clip') { b.trans = it.trans; it.trans = { t: 'none', d: .5 }; S.project.items.splice(S.project.items.indexOf(it) + 1, 0, b); }
  else { if (isMediaItem(it)) b.start = t; S.project.items.push(b); }
  return b;
}

/* Split di playhead: item terpilih jika dilewati playhead, selain itu klip utama. */
export function splitAtPlayhead() {
  const t = S.t, sel = selected();
  let target = sel && t > sel.start && t < sel.start + sel.dur ? sel : itemsAt(t, x => x.type === 'clip')[0];
  if (!target) return false;
  const b = splitItem(target, t);
  if (!b) return false;
  commit('split');
  return true;
}

export function moveClip(id, newIndex) {
  const cs = clips(), it = byId(id), from = cs.indexOf(it);
  if (from < 0) return;
  const without = cs.filter(c => c !== it);
  newIndex = clamp(newIndex, 0, without.length);
  // susun ulang klip utama, biarkan item lain tetap
  const others = S.project.items.filter(x => x.type !== 'clip');
  without.splice(newIndex, 0, it);
  S.project.items = without.concat(others);
}

/* Rentang waktu sumber maksimum untuk trim. */
export function maxOut(it) {
  const m = S.media[it.mediaId];
  return m && m.kind !== 'image' ? m.dur : 3600;
}

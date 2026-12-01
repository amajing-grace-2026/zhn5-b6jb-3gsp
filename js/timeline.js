/* Timeline multi-lajur: efek, teks/stiker, overlay, video utama, audio. */
import { S, on, emit, clips, byId, commit, changed, select, total, moveClip, maxOut, isMediaItem } from './project.js';
import { thumbAt } from './media.js';
import { EFFECTS, TRANSITIONS } from './render.js';
import { el, clamp, fmt, esc } from './util.js';
import { seek, pause } from './preview.js';

const GUT = 44;                 // lebar kolom label kiri
const ROW = { clip: 62, overlay: 40, text: 32, effect: 30, audio: 40 };
let root, scroller, inner, ruler, rowsBox, head, pps = 60, dragging = null;
export const getPps = () => pps;

const xOf = t => GUT + t * pps;
const tOf = x => (x - GUT) / pps;

export function initTimeline(box) {
  root = box;
  scroller = el('div', { class: 'tl-scroll' });
  inner = el('div', { class: 'tl-inner' });
  ruler = el('div', { class: 'tl-ruler' });
  rowsBox = el('div', { class: 'tl-rows' });
  head = el('div', { class: 'tl-head' }, el('i'));
  inner.append(ruler, rowsBox, head);
  scroller.append(inner);
  root.append(scroller);
  on('change', render);
  on('select', render);
  on('thumbs', render);
  on('time', moveHead);
  let te = 0;
  on('textEdit', () => { clearTimeout(te); te = setTimeout(render, 250); });
  // klik/scrub di penggaris
  ruler.addEventListener('pointerdown', e => {
    pause();
    const go = ev => { const r = inner.getBoundingClientRect(); seek(tOf(ev.clientX - r.left)); };
    go(e);
    ruler.setPointerCapture(e.pointerId);
    ruler.onpointermove = go;
    ruler.onpointerup = () => { ruler.onpointermove = null; };
  });
  rowsBox.addEventListener('pointerdown', e => {
    if (e.target.closest('.ti, .tr-mark, .add-tile')) return;
    const r = inner.getBoundingClientRect();
    seek(tOf(e.clientX - r.left));
    if (S.sel) select(null);
  });
  scroller.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(pps * (e.deltaY < 0 ? 1.15 : .87), e.clientX); }
    else if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && scroller.scrollHeight <= scroller.clientHeight + 2) { scroller.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });
  // cubit untuk zoom di layar sentuh
  let pinch = null;
  scroller.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = { d: Math.abs(e.touches[0].clientX - e.touches[1].clientX), p: pps }; }, { passive: true });
  scroller.addEventListener('touchmove', e => {
    if (e.touches.length === 2 && pinch) { e.preventDefault(); const d = Math.abs(e.touches[0].clientX - e.touches[1].clientX); zoom(pinch.p * d / Math.max(20, pinch.d), (e.touches[0].clientX + e.touches[1].clientX) / 2); }
  }, { passive: false });
  scroller.addEventListener('touchend', () => { pinch = null; });
  render();
}

export function zoom(v, anchorX) {
  const old = pps;
  pps = clamp(v, 4, 400);
  const r = scroller.getBoundingClientRect();
  const ax = anchorX == null ? (xOf(S.t) - scroller.scrollLeft) : anchorX - r.left;
  const tAt = (scroller.scrollLeft + ax - GUT) / old;
  render();
  scroller.scrollLeft = tAt * pps + GUT - ax;
  emit('zoom', pps);
}
export function fit() { const T = Math.max(1, total()); zoom((scroller.clientWidth - GUT - 30) / T); scroller.scrollLeft = 0; }

function moveHead() {
  head.style.left = xOf(S.t) + 'px';
  if (S.playing && !dragging) {
    const x = xOf(S.t), l = scroller.scrollLeft, w = scroller.clientWidth;
    if (x > l + w - 40 || x < l) scroller.scrollLeft = x - w * .3;
  }
}

/* ---------------- render ---------------- */
function rulerMarks(T) {
  ruler.innerHTML = '';
  const steps = [.1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  const major = steps.find(s => s * pps >= 70) || 600;
  const minor = major / 5;
  const end = T + 30;
  for (let t = 0; t <= end; t += minor) {
    const isMaj = Math.abs(t / major - Math.round(t / major)) < 1e-6;
    ruler.append(el('i', { class: isMaj ? 'maj' : '', style: { left: xOf(t) + 'px' } }));
    if (isMaj) ruler.append(el('span', { text: major < 1 ? fmt(t) : fmt(t, false), style: { left: xOf(t) + 'px' } }));
  }
}

function rowsSpec() {
  const L = S.lanes || {}, rows = [];
  const has = type => S.project.items.some(i => i.type === type || (type === 'text' && i.type === 'sticker'));
  if (has('effect')) for (let l = L.effect - 1; l >= 0; l--) rows.push({ kind: 'effect', lane: l, icon: '✨' });
  if (has('text')) for (let l = L.text - 1; l >= 0; l--) rows.push({ kind: 'text', lane: l, icon: 'T' });
  if (has('overlay')) for (let l = L.overlay - 1; l >= 0; l--) rows.push({ kind: 'overlay', lane: l, icon: '🖼️' });
  rows.push({ kind: 'clip', lane: 0, icon: '🎬' });
  if (has('audio')) for (let l = 0; l < L.audio; l++) rows.push({ kind: 'audio', lane: l, icon: '🎵' });
  return rows;
}
const kindOfItem = it => it.type === 'sticker' ? 'text' : it.type;

export function render() {
  if (!root) return;
  const T = total();
  const W = xOf(T + Math.max(10, scroller.clientWidth / pps)) + 40;
  inner.style.width = W + 'px';
  rulerMarks(Math.max(T, scroller.clientWidth / pps));
  rowsBox.innerHTML = '';
  const rows = rowsSpec();
  rows.forEach(r => {
    const row = el('div', { class: 'row row-' + r.kind, style: { height: ROW[r.kind] + 'px' } }, el('b', { class: 'lab', text: r.icon }));
    rowsBox.append(row);
    const list = r.kind === 'clip' ? clips() : S.project.items.filter(i => kindOfItem(i) === r.kind && i._lane === r.lane);
    list.forEach(it => row.append(itemEl(it, ROW[r.kind])));
    if (r.kind === 'clip') {
      const cs = clips();
      cs.forEach((c, i) => {
        if (!cs[i + 1]) return;
        const cut = c.start + c.dur - c._tr / 2;
        const tr = c.trans && c.trans.t !== 'none';
        row.append(el('button', {
          class: 'tr-mark' + (tr ? ' on' : ''), title: tr ? 'Transisi: ' + TRANSITIONS.find(x => x.id === c.trans.t).n : 'Tambah transisi',
          style: { left: xOf(cut) + 'px' }, text: tr ? '⧓' : '+',
          onclick: e => { e.stopPropagation(); select(c.id); emit('panel', 'trans'); }
        }));
      });
      const endX = cs.length ? xOf(cs[cs.length - 1].start + cs[cs.length - 1].dur) + 6 : GUT + 6;
      row.append(el('button', { class: 'add-tile', style: { left: endX + 'px' }, title: 'Tambah media', text: cs.length ? '+' : '+ Tambah video / foto', onclick: () => emit('import', 'clip') }));
    }
  });
  moveHead();
}

function itemEl(it, h) {
  const m = S.media[it.mediaId];
  const w = Math.max(4, it.dur * pps);
  const d = el('div', {
    class: 'ti ti-' + it.type + (it.id === S.sel ? ' sel' : '') + (m && m.kind === 'image' ? ' img' : ''),
    style: { left: xOf(it.start) + 'px', width: w + 'px', height: (h - 4) + 'px' }, 'data-id': it.id
  });
  if ((it.type === 'clip' || it.type === 'overlay') && m) d.append(thumbs(it, m, w, h - 4));
  if (it.type === 'audio' && m) d.append(wave(it, m, w, h - 4));
  let label = '';
  if (it.type === 'text') label = 'T  ' + it.text.replace(/\n/g, ' ');
  else if (it.type === 'sticker') label = it.text;
  else if (it.type === 'effect') { const f = EFFECTS.find(x => x.id === it.fx); label = (f ? f.i + ' ' + f.n : it.fx); }
  else if (m) label = m.name;
  const badges = [];
  if (it.speed && it.speed !== 1) badges.push(it.speed + '×');
  if (isMediaItem(it) && (it.mute || it.volume === 0)) badges.push('🔇');
  if (it.filter && it.filter.id !== 'none') badges.push('🎨');
  d.append(el('span', { class: 'nm', html: esc(label) + (badges.length ? ' <em>' + badges.join(' ') + '</em>' : '') }));
  if (it.type === 'clip' || it.type === 'overlay') d.append(el('span', { class: 'du', text: fmt(it.dur) }));
  d.append(el('i', { class: 'h-l' }), el('i', { class: 'h-r' }));
  d.addEventListener('pointerdown', e => startDrag(e, it, d));
  d.addEventListener('dblclick', () => emit('panel', 'edit'));
  return d;
}

function thumbs(it, m, w, h) {
  const c = el('canvas', { class: 'th' });
  const cw = Math.min(Math.ceil(w), 6000);
  c.width = cw; c.height = h;
  c.style.width = w + 'px';
  const g = c.getContext('2d');
  const tw = Math.max(16, h * (m.w || 16) / (m.h || 9)) * (cw / w);
  for (let x = 0; x < cw; x += tw) {
    const st = m.kind === 'image' ? 0 : it.in + ((x + tw / 2) * (w / cw) / pps) * (it.speed || 1);
    const im = thumbAt(m, st);
    if (im) g.drawImage(im, x, 0, tw, h);
  }
  return c;
}
function wave(it, m, w, h) {
  const c = el('canvas', { class: 'wv' });
  const cw = Math.min(Math.ceil(w), 6000);
  c.width = cw; c.height = h; c.style.width = w + 'px';
  const g = c.getContext('2d'), pk = m.peaks;
  g.fillStyle = 'rgba(255,255,255,.55)';
  if (pk && pk.length) {
    for (let x = 0; x < cw; x += 2) {
      const st = it.in + (x * (w / cw) / pps) * (it.speed || 1);
      const v = pk[Math.floor(st * 20)] || 0;
      const bh = Math.max(1, v * (h - 6) * (it.mute ? .3 : Math.min(1.4, it.volume)));
      g.fillRect(x, (h - bh) / 2, 1.5, bh);
    }
  }
  return c;
}

/* ---------------- geser & trim ---------------- */
function snapPoints(self) {
  const pts = [0, S.t];
  S.project.items.forEach(i => { if (i.id !== self.id) pts.push(i.start, i.start + i.dur); });
  return pts;
}
function snap(t, pts) {
  const th = 8 / pps;
  let best = t, bd = th;
  pts.forEach(p => { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p; } });
  return best;
}

function startDrag(e, it, d) {
  if (e.button > 0) return;
  e.stopPropagation();
  pause();
  const isTouch = e.pointerType === 'touch';
  const handle = e.target.classList.contains('h-l') ? 'l' : e.target.classList.contains('h-r') ? 'r' : null;
  const wasSel = S.sel === it.id;
  // Di layar sentuh: item yang belum dipilih → geser = scroll timeline, ketuk = pilih.
  if (isTouch && !wasSel && !handle) {
    const ux = e.clientX, uy = e.clientY;
    const tu = ev => { window.removeEventListener('pointerup', tu); if (Math.hypot(ev.clientX - ux, ev.clientY - uy) < 10) select(it.id); };
    window.addEventListener('pointerup', tu);
    return;
  }
  if (!wasSel) { S.sel = it.id; emit('select'); }
  const x0 = e.clientX, y0 = e.clientY;
  const st = { start: it.start, dur: it.dur, in: it.in, out: it.out };
  const pts = snapPoints(it);
  const sp = it.speed || 1;
  const m = S.media[it.mediaId];
  const isImg = m && m.kind === 'image';
  let mode = handle ? 'trim' : 'pending', ghost = null, moved = false;
  const cur = () => rowsBox.querySelector('[data-id="' + it.id + '"]');
  const target = window;
  void d;

  function beginMove() {
    dragging = true;
    if (it.type === 'clip') {
      ghost = el('div', { class: 'ghost' });
      rowsBox.querySelector('.row-clip').append(ghost);
    }
  }
  function mv(ev) {
    const dx = ev.clientX - x0;
    if (mode === 'pending') { if (Math.abs(dx) > 4 || Math.abs(ev.clientY - y0) > 4) { mode = 'move'; beginMove(); } else return; }
    dragging = true; moved = true;
    const dt = dx / pps;
    if (mode === 'move') {
      if (it.type === 'clip') {
        const r = inner.getBoundingClientRect(), t = tOf(ev.clientX - r.left);
        const d = cur(); if (d) d.style.transform = `translateX(${dx}px)`; if (d) { d.style.zIndex = 5; d.style.opacity = .85; }
        const cs = clips().filter(c => c !== it);
        let idx = cs.findIndex(c => t < c.start + c.dur / 2); if (idx < 0) idx = cs.length;
        const gx = idx < cs.length ? cs[idx].start : (cs.length ? cs[cs.length - 1].start + cs[cs.length - 1].dur : 0);
        ghost.style.left = xOf(gx) - 2 + 'px';
        ghost.dataset.idx = idx;
      } else {
        let s = Math.max(0, st.start + dt);
        const s2 = snap(s, pts), e2 = snap(s + it.dur, pts);
        if (s2 !== s) s = s2; else if (e2 !== s + it.dur) s = e2 - it.dur;
        it.start = Math.max(0, s);
        const d = cur(); if (d) d.style.left = xOf(it.start) + 'px';
        emit('live');
      }
      return;
    }
    if (mode === 'trim') {
      if (handle === 'r') {
        let endT = snap(st.start + st.dur + dt, pts);
        let nd = Math.max(.1, endT - st.start);
        if (isMediaItem(it)) {
          if (isImg) it.out = it.in + nd * sp;
          else it.out = clamp(st.in + nd * sp, st.in + .1, maxOut(it));
        } else it.dur = nd;
      } else {
        let s = it.type === 'clip' ? st.start + dt : snap(st.start + dt, pts);
        let delta = s - st.start;
        if (isMediaItem(it)) {
          if (isImg) { delta = Math.min(delta, st.dur - .1); it.out = st.out - delta * sp; }
          else { const ni = clamp(st.in + delta * sp, 0, st.out - .1); delta = (ni - st.in) / sp; it.in = ni; }
          if (it.type !== 'clip') it.start = Math.max(0, st.start + delta);
        } else {
          delta = clamp(delta, -st.start, st.dur - .1);
          it.start = st.start + delta; it.dur = st.dur - delta;
        }
      }
      changed();
      emit('live');
    }
  }
  function up() {
    target.removeEventListener('pointermove', mv);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', up);
    dragging = null;
    if (mode === 'move' && it.type === 'clip' && ghost) {
      const idx = +ghost.dataset.idx;
      ghost.remove();
      if (!isNaN(idx)) moveClip(it.id, idx);
    }
    if (moved) commit(mode === 'trim' ? 'trim' : 'pindah');
    else { render(); if (!handle && wasSel) emit('panel', 'edit'); }
  }
  target.addEventListener('pointermove', mv);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', up);
}

export function scrollToTime(t) { scroller.scrollLeft = Math.max(0, xOf(t) - scroller.clientWidth * .3); }
export { byId };

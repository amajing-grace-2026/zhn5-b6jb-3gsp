/* Pratinjau: memutar timeline (elemen video/audio tersinkron), menggambar kanvas,
   dan interaksi langsung di layar (pilih, geser, skala, putar, cubit dua jari). */
import { S, emit, on, total, byId, commit, canvasSize, isMediaItem, select } from './project.js';
import { renderFrame, RS } from './render.js';
import { clamp } from './util.js';

let cv, ctx, wrap, dirty = true, t0 = 0, w0 = 0, lastHits = [], guides = null;
const els = new Map();
const idle = [];

export const requestRender = () => { dirty = true; };
const src = (it, t) => it.in + (t - it.start) * (it.speed || 1);

export function volumeAt(it, t) {
  let v = it.mute ? 0 : (it.volume == null ? 1 : it.volume);
  const rel = t - it.start;
  if (it.fadeIn > 0 && rel < it.fadeIn) v *= clamp(rel / it.fadeIn, 0, 1);
  if (it.fadeOut > 0 && it.dur - rel < it.fadeOut) v *= clamp((it.dur - rel) / it.fadeOut, 0, 1);
  return v;
}

function elFor(it) {
  const m = S.media[it.mediaId];
  let e = els.get(it.id);
  if (e && e.mediaId !== it.mediaId) { release(it.id); e = null; }
  if (!e) {
    const el = document.createElement(m.kind === 'audio' || it.type === 'audio' ? 'audio' : 'video');
    el.preload = 'auto'; el.playsInline = true; el.setAttribute('playsinline', '');
    el.src = m.url;
    el.addEventListener('seeked', requestRender);
    el.addEventListener('loadeddata', requestRender);
    e = { el, mediaId: it.mediaId };
    els.set(it.id, e);
  }
  const i = idle.indexOf(it.id);
  if (i >= 0) idle.splice(i, 1);
  return e;
}
function release(id) {
  const e = els.get(id);
  if (!e) return;
  e.el.pause(); e.el.removeAttribute('src'); e.el.load();
  els.delete(id);
}

function sync(t, playing) {
  const want = new Set();
  for (const it of S.project.items) {
    if (!isMediaItem(it)) continue;
    const m = S.media[it.mediaId];
    if (!m || m.kind === 'image') continue;
    const active = t >= it.start && t < it.start + it.dur;
    const soon = !active && it.start > t && it.start - t < (playing ? 1.5 : .01);
    if (!active && !soon) continue;
    want.add(it.id);
    const el = elFor(it).el, target = src(it, t);
    if (active) {
      const vol = it.type === 'audio' || m.hasAudio ? volumeAt(it, t) : 0;
      el.muted = vol <= .001;
      el.volume = clamp(vol, 0, 1);
      if (el.playbackRate !== it.speed) el.playbackRate = it.speed;
      el.preservesPitch = it.pitch !== false;
      if (playing) {
        if (el.paused) {
          if (Math.abs(el.currentTime - target) > .05) el.currentTime = target;
          const p = el.play(); if (p && p.catch) p.catch(() => { });
        } else if (Math.abs(el.currentTime - target) > .3) el.currentTime = target;
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - target) > .02 && !el.seeking) el.currentTime = target;
      }
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - it.in) > .1 && !el.seeking) el.currentTime = it.in;
    }
  }
  for (const [id, e] of els) {
    if (want.has(id)) continue;
    if (!e.el.paused) e.el.pause();
    if (!byId(id)) { release(id); continue; }
    if (!idle.includes(id)) idle.push(id);
  }
  while (idle.length > 6) release(idle.shift());
}

const P = {
  frame(it) {
    const m = S.media[it.mediaId];
    if (!m) return null;
    if (m.kind === 'image') return m.bitmap;
    const e = els.get(it.id);
    return e && e.el.readyState >= 2 ? e.el : null;
  }
};

function draw() {
  lastHits = [];
  RS.still = !S.playing && S.sel ? S.sel : null;
  renderFrame(ctx, S.t, P, lastHits);
  RS.still = null;
  const it = !S.playing && S.sel && byId(S.sel);
  const h = it && lastHits.filter(x => x.id === it.id).pop();
  if (h) drawHandles(h);
  if (guides) {
    ctx.save(); ctx.strokeStyle = '#ff4fd8'; ctx.lineWidth = Math.max(1, cv.width / 400); ctx.setLineDash([6, 6]);
    if (guides.x) { ctx.beginPath(); ctx.moveTo(cv.width / 2, 0); ctx.lineTo(cv.width / 2, cv.height); ctx.stroke(); }
    if (guides.y) { ctx.beginPath(); ctx.moveTo(0, cv.height / 2); ctx.lineTo(cv.width, cv.height / 2); ctx.stroke(); }
    ctx.restore();
  }
}
const HR = () => Math.max(9, cv.width * .022);
function corners(h) {
  const c = Math.cos(h.rot), s = Math.sin(h.rot);
  const pt = (x, y) => [h.cx + x * c - y * s, h.cy + x * s + y * c];
  return { br: pt(h.w / 2, h.h / 2), rot: pt(0, -h.h / 2 - HR() * 3.2), top: pt(0, -h.h / 2), pt };
}
function drawHandles(h) {
  const k = corners(h), r = HR();
  ctx.save();
  ctx.translate(h.cx, h.cy); ctx.rotate(h.rot);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, cv.width / 360);
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4;
  ctx.strokeRect(-h.w / 2, -h.h / 2, h.w, h.h);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, cv.width / 360);
  ctx.beginPath(); ctx.moveTo(...k.top); ctx.lineTo(...k.rot); ctx.stroke();
  [[k.br, '⤡'], [k.rot, '⟳']].forEach(([p, g]) => {
    ctx.fillStyle = '#7c5cff'; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${r * 1.2}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(g, p[0], p[1] + 1);
  });
  ctx.restore();
}

function loop(now) {
  if (S.playing) {
    S.t = t0 + (now - w0) / 1000;
    const T = total();
    if (S.t >= T) { S.t = T; pause(); }
    emit('time');
  }
  if (S.playing || dirty) { sync(S.t, S.playing); draw(); dirty = false; }
  requestAnimationFrame(loop);
}

export function play() {
  if (S.playing) return;
  const T = total();
  if (T <= 0) return;
  if (S.t >= T - .05) S.t = 0;
  S.playing = true; t0 = S.t; w0 = performance.now();
  emit('play');
}
export function pause() {
  if (!S.playing) return;
  S.playing = false;
  for (const e of els.values()) e.el.pause();
  dirty = true; emit('play'); emit('time');
}
export const toggle = () => (S.playing ? pause() : play());
export function seek(t) {
  S.t = clamp(t, 0, Math.max(0, total()));
  if (S.playing) { t0 = S.t; w0 = performance.now(); for (const e of els.values()) e.el.pause(); }
  dirty = true; emit('time');
}

/* Ukuran kanvas pratinjau (sisi panjang ±960 px). */
export function resize() {
  const { W, H } = canvasSize(1080);
  const k = Math.min(1, 960 / Math.max(W, H));
  const w = Math.round(W * k / 2) * 2, h = Math.round(H * k / 2) * 2;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const bw = Math.max(40, wrap.clientWidth - 20), bh = Math.max(40, wrap.clientHeight - 20);
  const s = Math.min(bw / w, bh / h);
  cv.style.width = Math.floor(w * s) + 'px'; cv.style.height = Math.floor(h * s) + 'px';
  dirty = true;
}

/* Gambar frame saat ini pada resolusi tertentu (untuk "simpan foto"). */
export function snapshot(W, H) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  renderFrame(c.getContext('2d'), S.t, P, null);
  return c;
}
/* Frame asli dari elemen video sebuah klip (untuk bekukan frame). */
export function clipFrame(it) {
  const m = S.media[it.mediaId];
  if (m.kind === 'image') return m.bitmap;
  const e = els.get(it.id);
  return e ? e.el : null;
}
export function waitSeek() {
  return new Promise(r => {
    sync(S.t, false);
    const pend = [...els.values()].filter(e => e.el.seeking || e.el.readyState < 2);
    if (!pend.length) return r();
    let n = pend.length; const done = () => { if (--n <= 0) r(); };
    pend.forEach(e => { const f = () => { e.el.removeEventListener('seeked', f); e.el.removeEventListener('loadeddata', f); done(); }; e.el.addEventListener('seeked', f); e.el.addEventListener('loadeddata', f); });
    setTimeout(r, 3000);
  });
}

/* ================= interaksi kanvas ================= */
function inBox(h, x, y) {
  const c = Math.cos(-h.rot), s = Math.sin(-h.rot), dx = x - h.cx, dy = y - h.cy;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return Math.abs(lx) <= h.w / 2 && Math.abs(ly) <= h.h / 2;
}
function setupInteract() {
  const ptrs = new Map();
  let drag = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener('pointerdown', e => {
    if (S.playing) pause();
    const p = pos(e);
    ptrs.set(e.pointerId, p);
    try { cv.setPointerCapture(e.pointerId); } catch (er) { }
    const it = S.sel && byId(S.sel);
    if (ptrs.size === 2 && it && it.tf) {
      const [a, b] = [...ptrs.values()];
      drag = { mode: 'pinch', it, d0: Math.hypot(b[0] - a[0], b[1] - a[1]), a0: Math.atan2(b[1] - a[1], b[0] - a[0]), s0: it.tf.s, r0: it.tf.r };
      return;
    }
    const h = it && lastHits.filter(x => x.id === it.id).pop();
    if (h) {
      const k = corners(h), r = HR() * 1.6;
      if (Math.hypot(p[0] - k.br[0], p[1] - k.br[1]) < r) { drag = { mode: 'scale', it, h, s0: it.tf.s, d0: Math.hypot(p[0] - h.cx, p[1] - h.cy) }; return; }
      if (Math.hypot(p[0] - k.rot[0], p[1] - k.rot[1]) < r) { drag = { mode: 'rot', it, h, r0: it.tf.r, a0: Math.atan2(p[1] - h.cy, p[0] - h.cx) }; return; }
    }
    let hit = null;
    for (let i = lastHits.length - 1; i >= 0; i--) if (inBox(lastHits[i], p[0], p[1])) { hit = lastHits[i]; break; }
    if (it && h && inBox(h, p[0], p[1])) hit = h;   // utamakan yang sedang dipilih
    if (!hit) { if (S.sel) select(null); dirty = true; return; }
    const wasSel = hit.id === S.sel;
    if (!wasSel) select(hit.id);
    const t = byId(hit.id);
    drag = { mode: 'move', it: t, p0: p, x0: t.tf.x, y0: t.tf.y, moved: false, wasSel };
    dirty = true;
  });
  cv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const p = pos(e);
    ptrs.set(e.pointerId, p);
    if (!drag) return;
    const it = drag.it, W = cv.width, H = cv.height;
    if (drag.mode === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      it.tf.s = clamp(drag.s0 * Math.hypot(b[0] - a[0], b[1] - a[1]) / drag.d0, .05, 10);
      it.tf.r = Math.round(drag.r0 + (Math.atan2(b[1] - a[1], b[0] - a[0]) - drag.a0) * 180 / Math.PI);
    } else if (drag.mode === 'move') {
      let x = drag.x0 + (p[0] - drag.p0[0]) / W, y = drag.y0 + (p[1] - drag.p0[1]) / H;
      guides = { x: Math.abs(x - .5) < .015, y: Math.abs(y - .5) < .015 };
      if (guides.x) x = .5; if (guides.y) y = .5;
      it.tf.x = x; it.tf.y = y; drag.moved = true;
    } else if (drag.mode === 'scale') {
      it.tf.s = clamp(drag.s0 * Math.hypot(p[0] - drag.h.cx, p[1] - drag.h.cy) / drag.d0, .05, 10);
    } else if (drag.mode === 'rot') {
      let r = drag.r0 + (Math.atan2(p[1] - drag.h.cy, p[0] - drag.h.cx) - drag.a0) * 180 / Math.PI;
      for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(r - s) < 4) r = s;
      it.tf.r = Math.round(r);
    }
    dirty = true; emit('live');
  });
  const end = e => {
    ptrs.delete(e.pointerId);
    if (drag && ptrs.size === 0) {
      if (drag.mode === 'move' && !drag.moved && drag.wasSel && drag.it.type === 'text') { emit('panel', 'edit'); emit('focusText'); }
      if (drag.mode !== 'move' || drag.moved) commit('ubah posisi'); drag = null; guides = null; dirty = true; }
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => {
    const it = S.sel && byId(S.sel);
    if (!it || !it.tf || !e.ctrlKey && !e.altKey) return;
    e.preventDefault();
    it.tf.s = clamp(it.tf.s * (e.deltaY < 0 ? 1.05 : .95), .05, 10);
    dirty = true; emit('live'); commitSoon();
  }, { passive: false });
}
let cs = 0;
function commitSoon() { clearTimeout(cs); cs = setTimeout(() => commit('skala'), 400); }

export function initPreview(canvas, container) {
  cv = canvas; wrap = container; ctx = cv.getContext('2d');
  setupInteract();
  new ResizeObserver(() => resize()).observe(wrap);
  on('change', () => { resize(); dirty = true; });
  on('select', () => { dirty = true; });
  requestAnimationFrame(loop);
}
export function releaseAll() { for (const id of [...els.keys()]) release(id); idle.length = 0; }

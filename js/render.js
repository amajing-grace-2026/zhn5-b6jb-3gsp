/* Kompositor frame: dipakai pratinjau (elemen video) dan ekspor (frame mediabunny).
   Semua posisi relatif terhadap ukuran kanvas, jadi hasil sama di resolusi apa pun. */
import { S, clips } from './project.js';
import { clamp, lerp, rad, ease } from './util.js';

/* ================= katalog ================= */
export const FILTERS = [
  { id: 'none', n: 'Asli', f: [] },
  { id: 'cerah', n: 'Cerah', f: [['brightness', 1.08], ['saturate', 1.3], ['contrast', 1.06]] },
  { id: 'hangat', n: 'Hangat', f: [['sepia', .22], ['saturate', 1.2]], tint: [255, 150, 60, .12] },
  { id: 'sejuk', n: 'Sejuk', f: [['saturate', .95], ['hue-rotate', -8]], tint: [60, 140, 255, .14] },
  { id: 'senja', n: 'Senja', f: [['sepia', .3], ['saturate', 1.45], ['hue-rotate', -12]], tint: [255, 90, 120, .1] },
  { id: 'alam', n: 'Alam', f: [['saturate', 1.35], ['hue-rotate', 8], ['contrast', 1.05]] },
  { id: 'kontras', n: 'Tajam', f: [['contrast', 1.35], ['saturate', 1.1]] },
  { id: 'pudar', n: 'Pudar', f: [['contrast', .82], ['saturate', .7], ['brightness', 1.1]] },
  { id: 'retro', n: 'Retro', f: [['sepia', .55], ['contrast', 1.1], ['saturate', .85]], vig: .45 },
  { id: 'sinema', n: 'Sinema', f: [['contrast', 1.18], ['saturate', .8]], tint: [0, 140, 150, .12], vig: .35 },
  { id: 'pink', n: 'Merah muda', f: [['saturate', 1.15], ['brightness', 1.04]], tint: [255, 105, 180, .14] },
  { id: 'emas', n: 'Emas', f: [['sepia', .4], ['saturate', 1.6], ['brightness', 1.05]] },
  { id: 'bw', n: 'Hitam putih', f: [['grayscale', 1], ['contrast', 1.1]] },
  { id: 'noir', n: 'Noir', f: [['grayscale', 1], ['contrast', 1.55], ['brightness', .9]], vig: .5 },
  { id: 'malam', n: 'Malam', f: [['brightness', .8], ['saturate', .7], ['hue-rotate', 15]], tint: [40, 60, 200, .18] },
  { id: 'negatif', n: 'Negatif', f: [['invert', 1]] }
];
const NEUTRAL = { brightness: 1, contrast: 1, saturate: 1, sepia: 0, grayscale: 0, invert: 0, 'hue-rotate': 0 };

export const ANIMS = [
  { id: 'none', in: 'Tanpa', out: 'Tanpa' }, { id: 'fade', in: 'Muncul pelan', out: 'Hilang pelan' },
  { id: 'zoomin', in: 'Membesar', out: 'Mengecil' }, { id: 'zoomout', in: 'Mengecil masuk', out: 'Membesar keluar' },
  { id: 'left', in: 'Dari kiri', out: 'Ke kiri' }, { id: 'right', in: 'Dari kanan', out: 'Ke kanan' },
  { id: 'up', in: 'Dari bawah', out: 'Ke bawah' }, { id: 'down', in: 'Dari atas', out: 'Ke atas' },
  { id: 'spin', in: 'Putar masuk', out: 'Putar keluar' }, { id: 'pop', in: 'Meletup', out: 'Mengempis' },
  { id: 'blur', in: 'Dari kabur', out: 'Jadi kabur' }, { id: 'drop', in: 'Jatuh memantul', out: 'Naik keluar' },
  { id: 'type', in: 'Mesin tik', out: 'Hapus huruf', textOnly: true }
];
export const LOOPS = [
  ['none', 'Tanpa'], ['kenburns', 'Zoom perlahan masuk'], ['kenout', 'Zoom perlahan keluar'], ['pulse', 'Berdenyut'],
  ['sway', 'Bergoyang'], ['float', 'Mengambang'], ['shake', 'Bergetar'], ['blink', 'Berkedip']
];

export const TRANSITIONS = [
  { id: 'none', n: 'Tanpa' }, { id: 'fade', n: 'Larut' }, { id: 'black', n: 'Lewat hitam' }, { id: 'white', n: 'Kilat putih' },
  { id: 'slideL', n: 'Dorong kiri' }, { id: 'slideR', n: 'Dorong kanan' }, { id: 'slideU', n: 'Dorong atas' }, { id: 'slideD', n: 'Dorong bawah' },
  { id: 'wipeL', n: 'Sapu kiri' }, { id: 'wipeR', n: 'Sapu kanan' }, { id: 'wipeU', n: 'Sapu atas' }, { id: 'wipeD', n: 'Sapu bawah' },
  { id: 'zoom', n: 'Zoom masuk' }, { id: 'zoomOut', n: 'Zoom keluar' }, { id: 'circle', n: 'Lingkaran' }, { id: 'clock', n: 'Jarum jam' },
  { id: 'blur', n: 'Kabur' }, { id: 'spin', n: 'Putar' }, { id: 'glitch', n: 'Glitch' }
];

export const EFFECTS = [
  { id: 'shake', n: 'Getar', i: '📳' }, { id: 'pulse', n: 'Denyut zoom', i: '💓' }, { id: 'dolly', n: 'Zoom maju', i: '🔍' },
  { id: 'flash', n: 'Kilat', i: '⚡' }, { id: 'glitch', n: 'Glitch', i: '📺' }, { id: 'rgb', n: 'Pecah warna', i: '🌈' },
  { id: 'vhs', n: 'Kaset VHS', i: '📼' }, { id: 'grain', n: 'Bintik film', i: '🎞️' }, { id: 'bw', n: 'Hitam putih', i: '⚫' },
  { id: 'blur', n: 'Kabur', i: '🌫️' }, { id: 'vig', n: 'Vinyet', i: '🔦' }, { id: 'bars', n: 'Bingkai sinema', i: '🎬' },
  { id: 'mirror', n: 'Cermin', i: '🪞' }, { id: 'split3', n: 'Bagi tiga', i: '🔳' }, { id: 'invert', n: 'Negatif', i: '🔄' },
  { id: 'sparkle', n: 'Kilau', i: '✨' }, { id: 'fadein', n: 'Muncul dari gelap', i: '🌅' }, { id: 'fadeout', n: 'Tenggelam ke gelap', i: '🌇' }
];

export const BLENDS = [
  ['source-over', 'Normal'], ['screen', 'Layar (terangkan)'], ['multiply', 'Kalikan (gelapkan)'], ['overlay', 'Overlay'],
  ['soft-light', 'Cahaya lembut'], ['hard-light', 'Cahaya keras'], ['lighten', 'Terangkan'], ['darken', 'Gelapkan'],
  ['color-dodge', 'Dodge'], ['difference', 'Selisih'], ['luminosity', 'Luminositas']
];
export const MASKS = [['none', 'Tanpa'], ['circle', 'Lingkaran'], ['rect', 'Persegi'], ['heart', 'Hati'], ['star', 'Bintang'], ['line', 'Garis (atas)'], ['mirror', 'Pita tengah']];

export const FONTS = ['Poppins', 'Montserrat', 'Bebas Neue', 'Anton', 'Oswald', 'Roboto Slab', 'Righteous', 'Fredoka',
  'Pacifico', 'Lobster', 'Dancing Script', 'Caveat', 'Permanent Marker', 'Bangers', 'Playfair Display', 'Comfortaa',
  'Arial', 'Georgia', 'Impact', 'Courier New'];
export const EMOJI_FONT = '"Noto Color Emoji","Segoe UI Emoji","Apple Color Emoji",sans-serif';

export const TEXT_PRESETS = [
  { n: 'Klasik', p: { font: 'Poppins', color: '#ffffff', shadow: true } },
  { n: 'Kuning tebal', p: { font: 'Montserrat', color: '#ffd400', stroke: true, strokeColor: '#000000', strokeW: .7, shadow: false } },
  { n: 'Kotak hitam', p: { font: 'Poppins', color: '#ffffff', bgOn: true, bgColor: '#000000', bgAlpha: .75, shadow: false } },
  { n: 'Kotak putih', p: { font: 'Poppins', color: '#111111', bgOn: true, bgColor: '#ffffff', bgAlpha: 1, shadow: false } },
  { n: 'Neon', p: { font: 'Righteous', color: '#5dfdcb', shadow: true, shadowColor: '#5dfdcb', glow: true } },
  { n: 'Judul besar', p: { font: 'Bebas Neue', size: .11, color: '#ffffff', shadow: true, bold: false } },
  { n: 'Tulisan tangan', p: { font: 'Pacifico', color: '#ffffff', shadow: true, bold: false } },
  { n: 'Komik', p: { font: 'Bangers', color: '#ffe14d', stroke: true, strokeColor: '#1b1b1b', strokeW: .9, shadow: true, bold: false, spacing: 1 } },
  { n: 'Elegan', p: { font: 'Playfair Display', color: '#f6e7c1', italic: true, shadow: true } },
  { n: 'Merah putih', p: { font: 'Anton', color: '#e8262c', stroke: true, strokeColor: '#ffffff', strokeW: .8, shadow: false, bold: false } },
  { n: 'Label pink', p: { font: 'Fredoka', color: '#ffffff', bgOn: true, bgColor: '#ff4f9a', bgAlpha: 1, radius: .6, shadow: false } },
  { n: 'Subtitle', p: { font: 'Poppins', size: .04, color: '#ffffff', bgOn: true, bgColor: '#000000', bgAlpha: .55, shadow: false, bold: false, tf: { x: .5, y: .86, s: 1, r: 0 } } }
];

export const EMOJIS = {
  'Wajah': '😀 😂 🤣 😍 🥰 😎 🤩 😭 😱 🤔 😴 😡 🥳 😇 🤯 🙄 😏 🤗 😬 🥺 😋 🤪 😤 🫣',
  'Tangan': '👍 👎 👏 🙌 🙏 💪 👉 👈 👆 👇 ✌️ 🤞 👌 🤙 ✋ 🫶 👋 ☝️',
  'Hati': '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💖 💘 💔 💯 💕 💞',
  'Simbol': '🔥 ⭐ 🌟 ✨ ⚡ 💥 💫 🎉 🎊 ✅ ❌ ❗ ❓ ⚠️ 🔔 💡 📌 🏆 🎯 💰 🆕 🔝 ▶️ ⏩',
  'Alam': '☀️ 🌙 🌈 ☁️ 🌧️ ❄️ 🌸 🌹 🌻 🍀 🌴 🌊 🐱 🐶 🦋 🐣',
  'Makanan': '🍔 🍕 🍟 🍜 🍣 🍩 🍰 🧋 ☕ 🍓 🍉 🥑 🌶️ 🍗',
  'Benda': '📱 💻 🎧 📷 🎬 🎵 🎶 🎁 🛒 🚗 ✈️ 🏠 ⏰ 📍 💎 👑'
};

/* ================= util gambar ================= */
const pool = {};
function buf(name, W, H) {
  let c = pool[name];
  if (!c) c = pool[name] = document.createElement('canvas');
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  return c;
}
export function dims(d) {
  if (!d) return [0, 0];
  if (d.videoWidth !== undefined) return [d.videoWidth, d.videoHeight];
  return [d.width || d.naturalWidth || 0, d.height || d.naturalHeight || 0];
}
let noiseC = null;
function noise() {
  if (noiseC) return noiseC;
  noiseC = document.createElement('canvas'); noiseC.width = noiseC.height = 256;
  const x = noiseC.getContext('2d'), d = x.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  return noiseC;
}
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgba = (h, a) => { const c = hexRgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
function hash(n) { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); }

/* ================= animasi ================= */
function applyAnim(r, type, raw) {
  const q = ease.out(clamp(raw, 0, 1));
  switch (type) {
    case 'fade': r.alpha *= q; break;
    case 'zoomin': r.s *= lerp(.4, 1, q); r.alpha *= q; break;
    case 'zoomout': r.s *= lerp(1.7, 1, q); r.alpha *= q; break;
    case 'left': r.dx += -.7 * (1 - q); break;
    case 'right': r.dx += .7 * (1 - q); break;
    case 'up': r.dy += .5 * (1 - q); r.alpha *= Math.min(1, raw * 2); break;
    case 'down': r.dy += -.5 * (1 - q); r.alpha *= Math.min(1, raw * 2); break;
    case 'spin': r.r += -200 * (1 - q); r.s *= lerp(.2, 1, q); r.alpha *= q; break;
    case 'pop': r.s *= Math.max(0, ease.back(clamp(raw, 0, 1))); r.alpha *= Math.min(1, raw * 3); break;
    case 'blur': r.blur += 50 * (1 - q); r.alpha *= q; break;
    case 'drop': r.dy += -.35 * (1 - ease.bounce(clamp(raw, 0, 1))); r.alpha *= Math.min(1, raw * 4); break;
    case 'type': r.reveal = Math.min(r.reveal, clamp(raw, 0, 1)); break;
  }
}
/* RS.still: id item yang sedang diedit (pratinjau dijeda) — tampil penuh tanpa animasi. */
export const RS = { still: null };
export function animState(it, t) {
  const r = { alpha: 1, dx: 0, dy: 0, s: 1, r: 0, blur: 0, reveal: 1 };
  const a = it.anim;
  if (!a || RS.still === it.id) return r;
  const rel = t - it.start, dur = it.dur;
  const inD = Math.min(a.in.d, dur * .5), outD = Math.min(a.out.d, dur * .5);
  if (a.in.t !== 'none' && rel < inD) applyAnim(r, a.in.t, rel / inD);
  if (a.out.t !== 'none' && rel > dur - outD) applyAnim(r, a.out.t, (dur - rel) / outD);
  switch (a.loop) {
    case 'kenburns': r.s *= 1 + .16 * clamp(rel / dur, 0, 1); break;
    case 'kenout': r.s *= 1.16 - .16 * clamp(rel / dur, 0, 1); break;
    case 'pulse': r.s *= 1 + .045 * Math.sin(rel * Math.PI * 2.4); break;
    case 'sway': r.r += 5 * Math.sin(rel * Math.PI * 1.6); break;
    case 'float': r.dy += .012 * Math.sin(rel * Math.PI * 1.4); break;
    case 'shake': r.dx += .006 * Math.sin(rel * 53); r.dy += .006 * Math.sin(rel * 41); break;
    case 'blink': r.alpha *= .55 + .45 * Math.cos(rel * Math.PI * 3); break;
  }
  return r;
}

/* ================= filter warna ================= */
function cssFilter(it, extraBlur, H) {
  const parts = [], a = it.adj || {}, f = FILTERS.find(x => x.id === (it.filter && it.filter.id));
  const k = it.filter ? it.filter.k : 1;
  if (f) f.f.forEach(([n, v]) => {
    const val = lerp(NEUTRAL[n], v, k);
    parts.push(n + '(' + (n === 'hue-rotate' ? val.toFixed(1) + 'deg' : val.toFixed(3)) + ')');
  });
  if (a.bri) parts.push('brightness(' + Math.max(0, 1 + a.bri / 100 * .6).toFixed(3) + ')');
  if (a.con) parts.push('contrast(' + Math.max(.1, 1 + a.con / 100 * .8).toFixed(3) + ')');
  if (a.sat) parts.push('saturate(' + Math.max(0, 1 + a.sat / 100).toFixed(3) + ')');
  if (a.hue) parts.push('hue-rotate(' + (a.hue * 1.8).toFixed(1) + 'deg)');
  const bl = (a.blur || 0) / 100 * H * .025 + (extraBlur || 0) * H / 1000;
  if (bl > .3) parts.push('blur(' + bl.toFixed(1) + 'px)');
  return parts.length ? parts.join(' ') : 'none';
}
function tintsOf(it) {
  const out = [], a = it.adj || {}, f = FILTERS.find(x => x.id === (it.filter && it.filter.id)), k = it.filter ? it.filter.k : 1;
  if (a.tmp > 0) out.push(`rgba(255,150,40,${(a.tmp / 100 * .28).toFixed(3)})`);
  if (a.tmp < 0) out.push(`rgba(40,120,255,${(-a.tmp / 100 * .28).toFixed(3)})`);
  if (f && f.tint) out.push(`rgba(${f.tint[0]},${f.tint[1]},${f.tint[2]},${(f.tint[3] * k).toFixed(3)})`);
  const vig = (a.vig || 0) / 100 + (f && f.vig ? f.vig * k : 0);
  return { tints: out, vig: clamp(vig, 0, 1) };
}

/* ================= chroma key & mask ================= */
function chroma(c, x0, y0, w, h, ck) {
  if (w < 1 || h < 1) return;
  const g = c.getContext('2d', { willReadFrequently: true });
  const id = g.getImageData(x0, y0, w, h), d = id.data;
  const [kr, kg, kb] = hexRgb(ck.color);
  const kcb = -.1687 * kr - .3313 * kg + .5 * kb, kcr = .5 * kr - .4187 * kg - .0813 * kb;
  const sim = ck.sim * 160, sm = Math.max(1, ck.smooth * 160);
  const gKey = kg > kr && kg > kb, bKey = kb > kr && kb > kg;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const cb = -.1687 * r - .3313 * gg + .5 * b, cr = .5 * r - .4187 * gg - .0813 * b;
    const dist = Math.hypot(cb - kcb, cr - kcr);
    const al = clamp((dist - sim) / sm, 0, 1);
    if (al < 1) {
      d[i + 3] = d[i + 3] * al;
      if (gKey) d[i + 1] = Math.min(gg, Math.max(r, b));
      if (bKey) d[i + 2] = Math.min(b, Math.max(r, gg));
    }
  }
  g.putImageData(id, x0, y0);
}
function maskPath(g, t, w, h, s) {
  const r = Math.min(w, h) / 2 * s;
  g.beginPath();
  switch (t) {
    case 'circle': g.ellipse(0, 0, r, r, 0, 0, Math.PI * 2); break;
    case 'rect': g.roundRect(-w * s / 2, -h * s / 2, w * s, h * s, Math.min(w, h) * s * .08); break;
    case 'heart': {
      const k = r * 1.1;
      g.moveTo(0, k * .75);
      g.bezierCurveTo(-k * 1.3, -k * .1, -k * .65, -k * 1.05, 0, -k * .45);
      g.bezierCurveTo(k * .65, -k * 1.05, k * 1.3, -k * .1, 0, k * .75);
      break;
    }
    case 'star': for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r * 1.1; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } break;
    case 'line': g.rect(-w, -h, w * 2, h * s); break;
    case 'mirror': g.rect(-w, -h * s / 2, w * 2, h * s); break;
  }
  g.closePath();
}

/* ================= gambar item visual ================= */
function drawVisual(ctx, it, t, img, x, hits) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const [iw, ih] = dims(img);
  if (!iw || !ih) return;
  const cr = it.crop || { l: 0, t: 0, r: 0, b: 0 };
  const sx = iw * cr.l, sy = ih * cr.t, sw = Math.max(1, iw * (1 - cr.l - cr.r)), sh = Math.max(1, ih * (1 - cr.t - cr.b));
  const A = animState(it, t);
  const fit = Math.min(W / sw, H / sh);
  const sc = fit * it.tf.s * A.s * (x.s || 1);
  const dw = sw * sc, dh = sh * sc;
  const cx = W * (it.tf.x + A.dx + (x.dx || 0)), cy = H * (it.tf.y + A.dy + (x.dy || 0));
  const rot = rad(it.tf.r + A.r + (x.r || 0));
  if (hits) hits.push({ id: it.id, cx, cy, w: dw, h: dh, rot });
  const alpha = (it.opacity == null ? 1 : it.opacity) * A.alpha * (x.alpha == null ? 1 : x.alpha);
  if (alpha <= .002) return;
  const filt = cssFilter(it, A.blur + (x.blur || 0), H);
  const { tints, vig } = tintsOf(it);
  const mask = it.mask && it.mask.t !== 'none' ? it.mask : null;
  const ck = it.chroma && it.chroma.on ? it.chroma : null;
  const needLayer = tints.length || vig > 0 || mask || ck;
  const L = needLayer ? buf('layer', W, H) : null;
  const g = needLayer ? L.getContext('2d', ck ? { willReadFrequently: true } : undefined) : ctx;
  if (needLayer) g.clearRect(0, 0, W, H);
  g.save();
  if (!needLayer) {
    g.globalAlpha = alpha;
    g.globalCompositeOperation = it.blend || 'source-over';
    if (x.clip) { x.clip(g, W, H); g.clip(); }
  }
  g.translate(cx, cy); g.rotate(rot);
  g.scale(it.tf.fx ? -1 : 1, it.tf.fy ? -1 : 1);
  g.filter = filt;
  g.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  g.filter = 'none';
  g.restore();
  if (!needLayer) return;
  if (ck) {
    const ext = Math.hypot(dw, dh) / 2;
    const x0 = Math.max(0, Math.floor(cx - ext)), y0 = Math.max(0, Math.floor(cy - ext));
    chroma(L, x0, y0, Math.min(W, Math.ceil(cx + ext)) - x0, Math.min(H, Math.ceil(cy + ext)) - y0, ck);
  }
  g.save();
  g.globalCompositeOperation = 'source-atop';
  tints.forEach(c => { g.fillStyle = c; g.fillRect(0, 0, W, H); });
  if (vig > 0) {
    const R = Math.hypot(dw, dh) / 2;
    const gr = g.createRadialGradient(cx, cy, R * .35, cx, cy, R);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${(vig * .9).toFixed(3)})`);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  g.restore();
  if (mask) {
    g.save();
    g.globalCompositeOperation = mask.inv ? 'destination-out' : 'destination-in';
    g.translate(cx, cy); g.rotate(rot);
    if (mask.f > 0) g.filter = 'blur(' + (mask.f * Math.min(dw, dh) * .08).toFixed(1) + 'px)';
    maskPath(g, mask.t, dw, dh, mask.s);
    g.fillStyle = '#000'; g.fill();
    g.restore();
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = it.blend || 'source-over';
  if (x.clip) { x.clip(ctx, W, H); ctx.clip(); }
  ctx.drawImage(L, 0, 0);
  ctx.restore();
}

/* ================= transisi ================= */
function transPlan(type, p) {
  const A = {}, B = {};
  let first = 'A', over = null, only = null;
  switch (type) {
    case 'fade': B.alpha = p; break;
    case 'black': case 'white':
      only = p < .5 ? 'A' : 'B';
      over = { color: type === 'black' ? '0,0,0' : '255,255,255', a: 1 - Math.abs(2 * p - 1) }; break;
    case 'slideL': A.dx = -p; B.dx = 1 - p; break;
    case 'slideR': A.dx = p; B.dx = -(1 - p); break;
    case 'slideU': A.dy = -p; B.dy = 1 - p; break;
    case 'slideD': A.dy = p; B.dy = -(1 - p); break;
    case 'wipeL': B.clip = (g, W, H) => { g.beginPath(); g.rect(W * (1 - p), 0, W * p, H); }; break;
    case 'wipeR': B.clip = (g, W, H) => { g.beginPath(); g.rect(0, 0, W * p, H); }; break;
    case 'wipeU': B.clip = (g, W, H) => { g.beginPath(); g.rect(0, H * (1 - p), W, H * p); }; break;
    case 'wipeD': B.clip = (g, W, H) => { g.beginPath(); g.rect(0, 0, W, H * p); }; break;
    case 'zoom': A.s = 1 + p * .7; A.alpha = 1 - p; B.alpha = p; break;
    case 'zoomOut': A.alpha = 1 - p; B.s = 1.6 - .6 * p; B.alpha = p; first = 'A'; break;
    case 'circle': B.clip = (g, W, H) => { g.beginPath(); g.arc(W / 2, H / 2, p * Math.hypot(W, H) / 2, 0, Math.PI * 2); }; break;
    case 'clock': B.clip = (g, W, H) => { const R = Math.hypot(W, H); g.beginPath(); g.moveTo(W / 2, H / 2); g.arc(W / 2, H / 2, R, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); g.closePath(); }; break;
    case 'blur': A.blur = p * 60; A.alpha = 1 - p * .5; B.blur = (1 - p) * 60; B.alpha = p; break;
    case 'spin': A.r = p * 120; A.s = 1 - p * .6; A.alpha = 1 - p; B.r = -(1 - p) * 120; B.s = .4 + .6 * p; B.alpha = p; break;
    case 'glitch': {
      only = p < .5 ? 'A' : 'B';
      const j = (hash(Math.floor(p * 30)) - .5) * .08;
      (only === 'A' ? A : B).dx = j;
      over = { glitch: Math.sin(p * Math.PI) };
      break;
    }
    default: B.alpha = p;
  }
  return { A, B, first, over, only };
}

/* ================= efek seluruh layar ================= */
function rgbSplit(ctx, src, W, H, off, offY = 0) {
  const ch = [['#ff0000', -off, -offY], ['#00ff00', 0, 0], ['#0000ff', off, offY]];
  const parts = ch.map((c, i) => {
    const b = buf('ch' + i, W, H), g = b.getContext('2d');
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = c[0]; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-over';
    return b;
  });
  ctx.save(); ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  parts.forEach((b, i) => ctx.drawImage(b, ch[i][1], ch[i][2]));
  ctx.restore();
}
function applyEffect(ctx, e, t) {
  const W = ctx.canvas.width, H = ctx.canvas.height, k = e.k == null ? 1 : e.k;
  const rel = t - e.start, u = clamp(rel / e.dur, 0, 1);
  const B = buf('fx', W, H), bg = B.getContext('2d');
  const snap = () => { bg.clearRect(0, 0, W, H); bg.drawImage(ctx.canvas, 0, 0); };
  const redraw = (fn) => { snap(); ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); fn(); ctx.restore(); };
  switch (e.fx) {
    case 'shake': {
      const f = Math.floor(t * 24), m = .025 * k;
      redraw(() => { ctx.translate(W / 2 + (hash(f) - .5) * W * m, H / 2 + (hash(f + 7) - .5) * H * m); ctx.scale(1 + m * 1.5, 1 + m * 1.5); ctx.drawImage(B, -W / 2, -H / 2); });
      break;
    }
    case 'pulse': { const s = 1 + .09 * k * Math.abs(Math.sin(rel * Math.PI * 2)); redraw(() => { ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.drawImage(B, -W / 2, -H / 2); }); break; }
    case 'dolly': { const s = 1 + .25 * k * ease.inOut(u); redraw(() => { ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.drawImage(B, -W / 2, -H / 2); }); break; }
    case 'flash': { const ph = (rel % .7) / .7; ctx.save(); ctx.fillStyle = `rgba(255,255,255,${(Math.max(0, 1 - ph * 3) * .85 * k).toFixed(3)})`; ctx.fillRect(0, 0, W, H); ctx.restore(); break; }
    case 'rgb': snap(); rgbSplit(ctx, B, W, H, W * .012 * k); break;
    case 'glitch': {
      const f = Math.floor(t * 12);
      snap();
      if (hash(f) < .55) {
        rgbSplit(ctx, B, W, H, W * .02 * k * hash(f + 3), H * .004);
        ctx.save();
        for (let i = 0; i < 6; i++) {
          const y = hash(f * 9 + i) * H, h = H * (.01 + hash(f + i * 3) * .05), dx = (hash(f + i * 5) - .5) * W * .12 * k;
          ctx.drawImage(B, 0, y, W, h, dx, y, W, h);
        }
        ctx.restore();
      }
      break;
    }
    case 'vhs': {
      snap(); rgbSplit(ctx, B, W, H, W * .006 * k);
      ctx.save(); ctx.globalAlpha = .18 * k; ctx.fillStyle = '#000';
      const step = Math.max(2, Math.round(H / 240));
      for (let y = 0; y < H; y += step * 2) ctx.fillRect(0, y, W, step);
      ctx.globalAlpha = .12 * k; ctx.globalCompositeOperation = 'overlay';
      const n = noise(); ctx.drawImage(n, hash(Math.floor(t * 24)) * -200, 0, W + 256, H);
      const by = ((t * .25) % 1) * H; ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = .1 * k; ctx.fillStyle = '#fff'; ctx.fillRect(0, by, W, H * .03);
      ctx.restore(); break;
    }
    case 'grain': {
      ctx.save(); ctx.globalAlpha = .22 * k; ctx.globalCompositeOperation = 'overlay';
      const n = noise(), f = Math.floor(t * 24), sz = Math.max(256, W / 2);
      ctx.fillStyle = ctx.createPattern(n, 'repeat');
      ctx.translate(-hash(f) * 256, -hash(f + 1) * 256); ctx.scale(sz / 256 * .5, sz / 256 * .5);
      ctx.fillRect(0, 0, W * 4, H * 4); ctx.restore(); break;
    }
    case 'bw': redraw(() => { ctx.filter = `grayscale(${k}) contrast(${1 + .15 * k})`; ctx.drawImage(B, 0, 0); }); break;
    case 'invert': redraw(() => { ctx.filter = `invert(${k})`; ctx.drawImage(B, 0, 0); }); break;
    case 'blur': redraw(() => { ctx.filter = `blur(${(H * .012 * k).toFixed(1)}px)`; ctx.drawImage(B, 0, 0); }); break;
    case 'vig': {
      const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .25, W / 2, H / 2, Math.hypot(W, H) / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${(.85 * k).toFixed(3)})`);
      ctx.save(); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore(); break;
    }
    case 'bars': {
      const h = H * .11 * k * ease.out(clamp(rel / .5, 0, 1)) * ease.out(clamp((e.dur - rel) / .5, 0, 1));
      ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h); ctx.restore(); break;
    }
    case 'mirror': { snap(); ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1); ctx.drawImage(B, 0, 0, W / 2, H, 0, 0, W / 2, H); ctx.restore(); break; }
    case 'split3': redraw(() => {
      if (H >= W) for (let i = 0; i < 3; i++) ctx.drawImage(B, 0, H / 3, W, H / 3, 0, i * H / 3, W, H / 3);
      else for (let i = 0; i < 3; i++) ctx.drawImage(B, W / 3, 0, W / 3, H, i * W / 3, 0, W / 3, H);
    }); break;
    case 'sparkle': {
      ctx.save(); ctx.fillStyle = '#fff';
      for (let i = 0; i < 40 * k; i++) {
        const px = hash(i * 3.1) * W, py = hash(i * 7.7) * H, tw = Math.max(0, Math.sin(t * 4 + i * 1.7)), r = Math.min(W, H) * .012 * tw;
        if (r < .5) continue;
        ctx.globalAlpha = tw;
        ctx.beginPath(); ctx.moveTo(px, py - r * 2); ctx.lineTo(px + r * .4, py - r * .4); ctx.lineTo(px + r * 2, py); ctx.lineTo(px + r * .4, py + r * .4);
        ctx.lineTo(px, py + r * 2); ctx.lineTo(px - r * .4, py + r * .4); ctx.lineTo(px - r * 2, py); ctx.lineTo(px - r * .4, py - r * .4); ctx.fill();
      }
      ctx.restore(); break;
    }
    case 'fadein': ctx.save(); ctx.fillStyle = `rgba(0,0,0,${((1 - u) * k).toFixed(3)})`; ctx.fillRect(0, 0, W, H); ctx.restore(); break;
    case 'fadeout': ctx.save(); ctx.fillStyle = `rgba(0,0,0,${(u * k).toFixed(3)})`; ctx.fillRect(0, 0, W, H); ctx.restore(); break;
  }
}

/* ================= teks & stiker ================= */
export function textFont(it, px) {
  if (it.type === 'sticker') return px + 'px ' + EMOJI_FONT;
  return (it.italic ? 'italic ' : '') + (it.bold ? '700 ' : '400 ') + px + 'px "' + it.font + '", ' + EMOJI_FONT;
}
function drawText(ctx, it, t, hits) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const A = animState(it, t), st = it.type === 'sticker';
  const px = Math.max(1, it.size * H * it.tf.s * A.s);
  const cx = W * (it.tf.x + A.dx), cy = H * (it.tf.y + A.dy), rot = rad(it.tf.r + A.r);
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.font = textFont(it, px);
  if ('letterSpacing' in ctx) ctx.letterSpacing = st ? '0px' : ((it.spacing || 0) * px * .1).toFixed(1) + 'px';
  const full = String(it.text || '').split('\n');
  const lh = px * (st ? 1.1 : (it.lineH || 1.2));
  const widths = full.map(l => ctx.measureText(l || ' ').width);
  const maxW = Math.max(1, ...widths), totH = lh * full.length;
  const pad = st ? 0 : px * .35;
  if (hits) hits.push({ id: it.id, cx, cy, w: maxW + pad * 2 + 4, h: totH + pad + 4, rot });
  ctx.globalAlpha = (it.opacity == null ? 1 : it.opacity) * A.alpha;
  if (A.blur > .5) ctx.filter = 'blur(' + (A.blur * H / 1000).toFixed(1) + 'px)';
  if (!st && it.bgOn) {
    ctx.save();
    ctx.globalAlpha *= it.bgAlpha;
    ctx.fillStyle = it.bgColor;
    ctx.beginPath(); ctx.roundRect(-maxW / 2 - pad, -totH / 2 - pad * .55, maxW + pad * 2, totH + pad * 1.1, px * (it.radius || 0)); ctx.fill();
    ctx.restore();
  }
  let reveal = A.reveal < 1 ? Math.round(String(it.text).replace(/\n/g, '').length * A.reveal) : Infinity;
  ctx.textBaseline = 'middle';
  ctx.textAlign = st ? 'center' : it.align;
  const xOf = st || it.align === 'center' ? 0 : it.align === 'left' ? -maxW / 2 : maxW / 2;
  full.forEach((line, i) => {
    let s = line;
    if (reveal !== Infinity) { s = line.slice(0, Math.max(0, reveal)); reveal -= line.length; }
    if (!s) return;
    const y = -totH / 2 + lh * (i + .5);
    if (!st && it.shadow) {
      ctx.shadowColor = it.glow ? it.shadowColor : rgba(it.shadowColor || '#000000', .65);
      ctx.shadowBlur = px * (it.glow ? .5 : .14); ctx.shadowOffsetY = it.glow ? 0 : px * .05;
    }
    if (!st && it.stroke) {
      ctx.lineJoin = 'round'; ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(1, it.strokeW * px * .28); ctx.strokeStyle = it.strokeColor;
      ctx.strokeText(s, xOf, y);
      ctx.shadowColor = 'transparent';
    }
    ctx.fillStyle = st ? '#000' : it.color;
    ctx.fillText(s, xOf, y);
    if (it.glow && !st) { ctx.shadowBlur = px * .9; ctx.fillText(s, xOf, y); }
    ctx.shadowColor = 'transparent';
  });
  ctx.restore();
}

/* ================= frame utama ================= */
/* P.frame(item, srcTime) → gambar (video/canvas/bitmap) atau null. */
export function activeMain(t) {
  const cs = clips();
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (t >= c.start && t < c.start + c.dur) {
      const n = cs[i + 1];
      if (n && c._tr > 0 && t >= n.start) return { A: c, B: n, p: (t - n.start) / c._tr };
      return { A: c };
    }
  }
  return null;
}
const src = (it, t) => it.in + (t - it.start) * (it.speed || 1);

export function renderFrame(ctx, t, P, hits) {
  const W = ctx.canvas.width, H = ctx.canvas.height, pj = S.project;
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.fillStyle = pj.bg.type === 'color' ? pj.bg.color : '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  const am = activeMain(t);
  if (am) {
    const imgA = P.frame(am.A, src(am.A, t));
    if (pj.bg.type === 'blur' && imgA) {
      const [iw, ih] = dims(imgA);
      if (iw) {
        const s = Math.max(W / iw, H / ih) * 1.12;
        ctx.save(); ctx.filter = `blur(${(H * .035).toFixed(0)}px) brightness(.75)`;
        ctx.drawImage(imgA, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s); ctx.restore();
      }
    }
    if (am.B) {
      const imgB = P.frame(am.B, src(am.B, t));
      const pl = transPlan(am.A.trans.t, clamp(am.p, 0, 1));
      const drawA = () => imgA && drawVisual(ctx, am.A, t, imgA, pl.A, hits);
      const drawB = () => imgB && drawVisual(ctx, am.B, t, imgB, pl.B, hits);
      if (pl.only === 'A') drawA(); else if (pl.only === 'B') drawB(); else { drawA(); drawB(); }
      if (pl.over && pl.over.color) { ctx.save(); ctx.fillStyle = `rgba(${pl.over.color},${pl.over.a.toFixed(3)})`; ctx.fillRect(0, 0, W, H); ctx.restore(); }
      if (pl.over && pl.over.glitch > .2) { const B = buf('fx', W, H); const g = B.getContext('2d'); g.clearRect(0, 0, W, H); g.drawImage(ctx.canvas, 0, 0); rgbSplit(ctx, B, W, H, W * .03 * pl.over.glitch); }
    } else if (imgA) drawVisual(ctx, am.A, t, imgA, {}, hits);
  }
  const act = it => t >= it.start && t < it.start + it.dur;
  pj.items.filter(it => it.type === 'overlay' && act(it)).sort((a, b) => a._lane - b._lane).forEach(it => {
    const img = P.frame(it, src(it, t));
    if (img) drawVisual(ctx, it, t, img, {}, hits);
  });
  pj.items.filter(it => it.type === 'effect' && act(it)).sort((a, b) => a._lane - b._lane).forEach(e => applyEffect(ctx, e, t));
  pj.items.filter(it => (it.type === 'text' || it.type === 'sticker') && act(it)).sort((a, b) => a._lane - b._lane).forEach(it => drawText(ctx, it, t, hits));
}

/* Thumbnail kecil untuk kartu filter. */
export function filterThumb(img, id, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const [iw, ih] = dims(img);
  const fake = { filter: { id, k: 1 }, adj: {} };
  g.filter = cssFilter(fake, 0, h);
  if (iw) { const s = Math.max(w / iw, h / ih); g.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s); }
  else { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f6a35c'); gr.addColorStop(.5, '#5ca8f6'); gr.addColorStop(1, '#4caf50'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  g.filter = 'none';
  const { tints, vig } = tintsOf(fake);
  tints.forEach(t => { g.fillStyle = t; g.fillRect(0, 0, w, h); });
  if (vig) { const gr = g.createRadialGradient(w / 2, h / 2, w * .2, w / 2, h / 2, w * .75); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${vig})`); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  return c;
}

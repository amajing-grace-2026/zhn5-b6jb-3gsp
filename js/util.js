/* Utilitas umum: DOM, waktu, easing, toast, overlay progres. */
export const $ = (s, r) => (r || document).querySelector(s);
export const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

export function el(tag, attrs, kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  if (kids != null) (Array.isArray(kids) ? kids : [kids]).forEach(c => { if (c != null && c !== false) e.append(c.nodeType ? c : String(c)); });
  return e;
}

let idc = 0;
export const uid = (p = 'i') => p + Date.now().toString(36) + (idc++).toString(36) + Math.random().toString(36).slice(2, 5);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const rad = d => d * Math.PI / 180;
const pad = n => (n < 10 ? '0' : '') + n;

export function fmt(t, tenth = true) {
  if (!isFinite(t)) return '–';
  const d = Math.round(Math.max(0, t) * 10), S = Math.floor(d / 10);
  const h = Math.floor(S / 3600), m = Math.floor(S % 3600 / 60), s = S % 60;
  return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s) + (tenth ? '.' + (d % 10) : '');
}
export function fmtDur(sec) {
  if (sec < 1) return '< 1 detik';
  sec = Math.round(sec);
  return sec < 60 ? sec + ' detik' : Math.floor(sec / 60) + ' mnt ' + pad(sec % 60) + ' dtk';
}
export function size(b) {
  return b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
}
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ext = n => { const m = /\.([a-z0-9]{1,5})$/i.exec(n || ''); return m ? m[1].toLowerCase() : ''; };
export const baseName = n => String(n || 'video').replace(/\.[^.]+$/, '') || 'video';

export const ease = {
  linear: q => q,
  out: q => 1 - Math.pow(1 - q, 3),
  inOut: q => q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2,
  back: q => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(q - 1, 3) + c1 * Math.pow(q - 1, 2); },
  bounce: q => {
    const n = 7.5625, d = 2.75;
    if (q < 1 / d) return n * q * q;
    if (q < 2 / d) return n * (q -= 1.5 / d) * q + .75;
    if (q < 2.5 / d) return n * (q -= 2.25 / d) * q + .9375;
    return n * (q -= 2.625 / d) * q + .984375;
  }
};

export function debounce(fn, ms) {
  let t = 0;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function toast(msg, ms = 2600) {
  let box = $('#toasts');
  if (!box) { box = el('div', { id: 'toasts' }); document.body.append(box); }
  const t = el('div', { class: 'toast', text: msg });
  box.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, ms);
}

/* Overlay progres modal. Kembalikan {set(p,info), close()}. p<0 = tak tentu. */
export function progress(title, onCancel) {
  const bar = el('i'), info = el('div', { class: 'muted small', text: 'Memulai…' });
  const box = el('div', { class: 'busy' }, el('div', { class: 'busy-box' }, [
    el('b', { text: title }), el('div', { class: 'bar ind' }, bar), info,
    onCancel ? el('button', { class: 'btn ghost', text: 'Batal', onclick: () => onCancel() }) : null
  ]));
  document.body.append(box);
  const t0 = Date.now();
  let wake = null;
  try { navigator.wakeLock && navigator.wakeLock.request('screen').then(w => wake = w, () => { }); } catch (e) { }
  return {
    set(p, extra) {
      if (p < 0) { bar.parentNode.classList.add('ind'); info.textContent = extra || ''; return; }
      bar.parentNode.classList.remove('ind');
      bar.style.width = Math.round(p * 100) + '%';
      const elp = (Date.now() - t0) / 1000;
      let s = Math.round(p * 100) + '% · ' + fmtDur(elp);
      if (p > .03 && p < 1) s += ' · sisa ±' + fmtDur(elp * (1 - p) / p);
      info.textContent = s + (extra ? ' · ' + extra : '');
    },
    close() { box.remove(); try { wake && wake.release(); } catch (e) { } }
  };
}

export function confirmBox(msg) { return Promise.resolve(window.confirm(msg)); }

/* Unduh blob sebagai file. */
export function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

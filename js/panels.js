/* Panel aset (kiri / lembar bawah di HP) dan panel properti item terpilih. */
import { S, on, emit, commit, changed, clips, selected, select, makeSticker, makeEffect, addItem, RATIOS, maxOut } from './project.js';
import { FILTERS, ANIMS, LOOPS, TRANSITIONS, EFFECTS, BLENDS, MASKS, FONTS, TEXT_PRESETS, EMOJIS, filterThumb, dims } from './render.js';
import { requestRender, clipFrame, pause } from './preview.js';
import * as A from './actions.js';
import { el, $, $$, clamp, fmt, esc, toast } from './util.js';
import { deleteMedia } from './store.js';

export const ASSET_TABS = [
  ['media', '📁', 'Media'], ['audio', '🎵', 'Audio'], ['text', '🔤', 'Teks'], ['sticker', '😊', 'Stiker'],
  ['effect', '✨', 'Efek'], ['trans', '⧓', 'Transisi'], ['filter', '🎨', 'Filter'], ['canvas', '🖼️', 'Kanvas']
];
let assetBox, assetBody, propBox, curTab = 'media';
const propTab = {};

/* ================= pembangun kontrol ================= */
function live(layout) { if (layout) changed(); else { requestRender(); emit('live'); } }
const row = (label, ctrl, val) => el('div', { class: 'pr' }, [el('label', { text: label }), ctrl, val || null]);
function slider(label, get, set, o = {}) {
  const v = el('span', { class: 'pv' });
  const r = el('input', { type: 'range', min: o.min, max: o.max, step: o.step || 1, value: get() });
  const show = () => { v.textContent = o.fmt ? o.fmt(+r.value) : r.value; };
  r.oninput = () => { set(+r.value); show(); live(o.layout); };
  r.onchange = () => commit(label);
  r.ondblclick = () => { if (o.def == null) return; r.value = o.def; set(o.def); show(); live(o.layout); commit(label); };
  show();
  return row(label, r, v);
}
function select_(label, opts, get, set, layout) {
  const s = el('select', {}, opts.map(([v, n]) => el('option', { value: v, text: n, selected: String(get()) === String(v) })));
  s.onchange = () => { set(s.value); live(layout); commit(label); };
  return row(label, s);
}
function color(label, get, set) {
  const c = el('input', { type: 'color', value: get() });
  c.oninput = () => { set(c.value); live(); };
  c.onchange = () => commit(label);
  return row(label, c);
}
function toggle(label, get, set, after) {
  const c = el('input', { type: 'checkbox', checked: !!get() });
  c.onchange = () => { set(c.checked); live(); commit(label); if (after) after(); };
  return el('label', { class: 'tg' }, [c, el('span', { text: label })]);
}
function numIn(label, get, set, o = {}) {
  const n = el('input', { type: 'number', min: o.min, max: o.max, step: o.step || .1, value: +get().toFixed(2) });
  n.onchange = () => { const v = clamp(+n.value || 0, o.min ?? -1e9, o.max ?? 1e9); set(v); live(o.layout); commit(label); };
  return row(label, n, o.unit ? el('span', { class: 'pv', text: o.unit }) : null);
}
const btn = (text, fn, cls) => el('button', { class: 'pbtn ' + (cls || ''), html: text, onclick: fn });
const sec = (title, kids) => el('section', { class: 'ps' }, [title ? el('h4', { text: title }) : null].concat(kids));
const pct = v => Math.round(v) + '%';

function cards(list, cur, onPick, render) {
  return el('div', { class: 'cards' }, list.map(x => {
    const b = el('button', { class: 'card' + (x.id === cur ? ' on' : ''), onclick: () => { onPick(x); } });
    render(b, x);
    return b;
  }));
}

/* ================= panel aset ================= */
export function initPanels(aBox, pBox) {
  assetBox = aBox; propBox = pBox;
  assetBox.append(
    el('nav', { class: 'lp-tabs' }, ASSET_TABS.map(([id, ic, n]) => el('button', { 'data-tab': id, html: '<i>' + ic + '</i><span>' + n + '</span>', onclick: () => showAsset(id) }))),
    assetBody = el('div', { class: 'lp-body' })
  );
  on('media', () => { if (curTab === 'media' || curTab === 'audio') renderAsset(); });
  on('thumbs', () => { if (curTab === 'media') renderAssetSoon(); });
  on('select', () => { renderProps(); if (curTab === 'filter' || curTab === 'trans') renderAsset(); });
  on('commit', () => renderPropsSoon());
  on('focusText', () => setTimeout(() => {
    const it = selected();
    if (!it || it.type !== 'text') return;
    if (propTab.text !== 'text') { propTab.text = 'text'; renderProps(); }
    const ta = propBox.querySelector('textarea');
    if (ta) { ta.focus({ preventScroll: true }); ta.select(); }
  }, 60));
  showAsset('media');
  renderProps();
}
let ra = 0; function renderAssetSoon() { clearTimeout(ra); ra = setTimeout(renderAsset, 300); }
let rp = 0; function renderPropsSoon() { clearTimeout(rp); rp = setTimeout(() => { if (!document.activeElement || !propBox.contains(document.activeElement) || document.activeElement.type === 'range' || document.activeElement.tagName === 'BUTTON') renderProps(); }, 60); }

export function showAsset(id) {
  curTab = id;
  $$('.lp-tabs button', assetBox).forEach(b => b.classList.toggle('on', b.dataset.tab === id));
  renderAsset();
  emit('assetTab', id);
}
export const currentAsset = () => curTab;

function renderAsset() {
  const b = assetBody;
  b.innerHTML = '';
  const title = ASSET_TABS.find(t => t[0] === curTab)[2];
  b.append(el('h3', { class: 'ph', text: title }));
  ({ media: mediaTab, audio: audioTab, text: textTab, sticker: stickerTab, effect: effectTab, trans: transTab, filter: filterTab, canvas: canvasTab })[curTab](b);
}

function mediaCard(m) {
  const used = S.project.items.some(i => i.mediaId === m.id);
  const th = el('div', { class: 'mth' });
  const t0 = m.thumbs && m.thumbs[0];
  if (t0) { const c = el('canvas'); c.width = t0.c.width; c.height = t0.c.height; c.getContext('2d').drawImage(t0.c, 0, 0); th.append(c); }
  else th.append(el('span', { class: 'mic', text: m.kind === 'audio' ? '🎵' : m.kind === 'image' ? '🖼️' : '🎬' }));
  if (m.kind !== 'image') th.append(el('em', { text: fmt(m.dur, false) }));
  if (used) th.append(el('b', { class: 'used', text: '✓', title: 'Dipakai di timeline' }));
  const acts = m.kind === 'audio'
    ? [btn('＋ Audio', () => A.placeMedia(m, 'audio'), 'pri')]
    : [btn('＋ Utama', () => A.placeMedia(m, 'clip'), 'pri'), btn('＋ Overlay', () => A.placeMedia(m, 'overlay'))];
  if (!used) acts.push(btn('✕', async () => { delete S.media[m.id]; await deleteMedia(m.id); renderAsset(); }, 'x'));
  return el('div', { class: 'mcard' }, [th, el('div', { class: 'mnm', text: m.name, title: m.name }), el('div', { class: 'macts' }, acts)]);
}
function mediaTab(b) {
  b.append(btn('＋ Impor video / foto / audio', async () => A.importAndPlace(await A.pickFiles(), null), 'big pri'));
  const ms = Object.values(S.media).filter(m => m.kind !== 'audio');
  if (!ms.length) b.append(el('p', { class: 'hint', text: 'Belum ada media. Impor video atau foto, lalu tekan "＋ Utama" untuk menaruhnya di timeline (atau "＋ Overlay" untuk gambar-di-atas-gambar).' }));
  b.append(el('div', { class: 'mgrid' }, ms.map(mediaCard)));
}
function audioTab(b) {
  const recBtn = btn(A.isRecording() ? '⏹ Berhenti merekam' : '🎙️ Rekam suara (voice over)', () => A.toggleRecord(st => { recBtn.innerHTML = st ? '⏹ Berhenti merekam' : '🎙️ Rekam suara (voice over)'; recBtn.classList.toggle('rec', st); }), 'big');
  b.append(
    btn('＋ Impor musik / audio', async () => A.importAndPlace(await A.pickFiles('audio/*,video/*', true), 'audio'), 'big pri'),
    recBtn,
    btn('🔊 Pisahkan audio dari klip terpilih', () => A.extractAudio(), 'big'),
    el('p', { class: 'hint', text: 'Rekaman dimulai di posisi garis waktu dan video ikut diputar. Gunakan musik milikmu sendiri atau yang bebas hak cipta.' })
  );
  const ms = Object.values(S.media).filter(m => m.kind === 'audio');
  b.append(el('div', { class: 'mgrid' }, ms.map(mediaCard)));
}
function textTab(b) {
  b.append(btn('＋ Tambah teks', () => A.addTextPreset(0), 'big pri'));
  b.append(el('h4', { class: 'sub', text: 'Gaya siap pakai' }));
  b.append(el('div', { class: 'tpre' }, TEXT_PRESETS.map((p, i) => {
    const s = p.p;
    const st = { fontFamily: `"${s.font || 'Poppins'}"`, color: s.color || '#fff', fontWeight: s.bold === false ? 400 : 700, fontStyle: s.italic ? 'italic' : 'normal' };
    if (s.bgOn) { st.background = s.bgColor; st.borderRadius = (s.radius || .3) * 10 + 'px'; st.padding = '0 6px'; }
    if (s.stroke) st.webkitTextStroke = '1.2px ' + s.strokeColor;
    if (s.glow) st.textShadow = '0 0 8px ' + s.shadowColor;
    return el('button', { class: 'tp', title: p.n, onclick: () => A.addTextPreset(i) }, [el('span', { style: st, text: 'Aa' }), el('small', { text: p.n })]);
  })));
  b.append(btn('📄 Impor subtitle (.srt)', () => A.importSrt(), 'big'));
  b.append(el('p', { class: 'hint', text: 'Takarir otomatis (suara → teks) butuh AI; belum tersedia di versi ini. Kamu bisa impor file .srt.' }));
}
function stickerTab(b) {
  for (const cat in EMOJIS) {
    b.append(el('h4', { class: 'sub', text: cat }));
    b.append(el('div', { class: 'emo' }, EMOJIS[cat].split(' ').map(e => el('button', { text: e, onclick: () => { addItem(makeSticker(S.t, e)); } }))));
  }
  b.append(btn('🖼️ Stiker dari gambar sendiri (PNG)', () => A.importStickerImage(), 'big'));
}
function effectTab(b) {
  b.append(el('p', { class: 'hint', text: 'Ketuk efek untuk menaruhnya di posisi garis waktu (2 detik). Tarik tepinya di timeline untuk mengubah durasi.' }));
  b.append(cards(EFFECTS, null, f => { const e = makeEffect(S.t, f.id); addItem(e); }, (c, f) => { c.append(el('i', { text: f.i }), el('span', { text: f.n })); }));
}
let trDur = .6;
function transTab(b) {
  const s = selected();
  const cur = s && s.type === 'clip' && s.trans ? s.trans.t : null;
  b.append(el('p', { class: 'hint', text: clips().length < 2 ? 'Butuh minimal 2 klip di video utama.' : 'Ketuk transisi untuk sambungan klip terpilih (atau sambungan terdekat dari garis waktu).' }));
  b.append(slider('Durasi', () => trDur * 10, v => { trDur = v / 10; }, { min: 1, max: 30, fmt: v => (v / 10).toFixed(1) + ' dtk' }));
  b.append(cards(TRANSITIONS, cur, x => A.applyTransition(x.id, trDur), (c, x) => { c.append(el('i', { class: 'trg tr-' + x.id }), el('span', { text: x.n })); }));
  b.append(btn('Terapkan transisi terpilih ke semua sambungan', () => { const t = (selected() && selected().trans && selected().trans.t) || 'fade'; A.applyTransition(t, trDur, true); }, 'big'));
}
function frameForThumb() {
  const s = selected();
  const it = s && (s.type === 'clip' || s.type === 'overlay') ? s : clips().find(c => S.t >= c.start && S.t < c.start + c.dur) || clips()[0];
  if (!it) return null;
  const f = clipFrame(it);
  if (f && dims(f)[0]) return f;
  const m = S.media[it.mediaId];
  return m && m.thumbs[0] ? m.thumbs[0].c : null;
}
function filterTab(b) {
  const s = selected();
  const tgt = s && (s.type === 'clip' || s.type === 'overlay') ? s : null;
  b.append(el('p', { class: 'hint', text: tgt ? 'Filter untuk klip terpilih. Atur kekuatannya di panel Edit → Warna.' : 'Pilih klip di timeline dulu, lalu ketuk filter.' }));
  const img = frameForThumb();
  b.append(cards(FILTERS, tgt ? tgt.filter.id : null, f => {
    if (!tgt) return toast('Pilih klip di timeline dulu.');
    tgt.filter.id = f.id; commit('filter'); renderAsset();
  }, (c, f) => { c.classList.add('fcard'); c.append(filterThumb(img, f.id, 72, 72), el('span', { text: f.n })); }));
  if (tgt) b.append(btn('Terapkan filter ini ke semua klip', () => { clips().forEach(c => { c.filter = Object.assign({}, tgt.filter); }); commit('filter semua'); toast('Filter diterapkan ke semua klip.'); }, 'big'));
}
function canvasTab(b) {
  const p = S.project;
  b.append(el('h4', { class: 'sub', text: 'Rasio' }));
  b.append(el('div', { class: 'ratios' }, RATIOS.map(([v, n]) => {
    const [w, h] = v === 'orig' ? [3, 4] : v.split(':').map(Number);
    const k = 26 / Math.max(w, h);
    return el('button', { class: p.ratio === v ? 'on' : '', onclick: () => { p.ratio = v; commit('rasio'); renderAsset(); } },
      [el('i', { style: { width: w * k + 'px', height: h * k + 'px' }, class: v === 'orig' ? 'orig' : '' }), el('span', { text: n })]);
  })));
  b.append(el('h4', { class: 'sub', text: 'Latar belakang' }));
  const sw = ['#000000', '#ffffff', '#1f1b2e', '#7c5cff', '#ff4f9a', '#ffd400', '#2ecc71', '#1e90ff', '#ff7a00', '#8b5a2b'];
  b.append(el('div', { class: 'bgs' }, [
    el('button', { class: 'bgblur' + (p.bg.type === 'blur' ? ' on' : ''), text: 'Blur', onclick: () => { p.bg.type = 'blur'; commit('latar'); renderAsset(); } })
  ].concat(sw.map(c => el('button', { class: p.bg.type === 'color' && p.bg.color === c ? 'on' : '', style: { background: c }, onclick: () => { p.bg = { type: 'color', color: c }; commit('latar'); renderAsset(); } })))));
  b.append(color('Warna lain', () => p.bg.color, v => { p.bg = { type: 'color', color: v }; }));
  b.append(el('p', { class: 'hint', text: '"Asli" mengikuti ukuran klip pertama. Latar terlihat bila video tidak memenuhi layar.' }));
}

/* ================= panel properti ================= */
const TYPE_NAME = { clip: 'Klip utama', overlay: 'Overlay', text: 'Teks', sticker: 'Stiker', audio: 'Audio', effect: 'Efek' };

export function renderProps() {
  if (!propBox) return;
  const it = selected();
  propBox.innerHTML = '';
  const close = el('button', { class: 'sheet-x', text: '✕', title: 'Tutup', onclick: () => emit('closeSheet') });
  if (!it) {
    propBox.append(el('div', { class: 'phd' }, [el('b', { text: 'Edit' }), close]),
      el('div', { class: 'pbody' }, el('p', { class: 'hint', text: 'Pilih klip, teks, stiker, audio, atau efek di timeline (atau ketuk di layar pratinjau) untuk mengeditnya.' })));
    return;
  }
  const m = S.media[it.mediaId];
  const tabs = tabsFor(it, m);
  let cur = propTab[it.type];
  if (!tabs.find(t => t[0] === cur)) cur = tabs[0][0];
  const body = el('div', { class: 'pbody' });
  const tabBar = el('div', { class: 'ptabs' }, tabs.map(([id, n]) => el('button', {
    class: id === cur ? 'on' : '', text: n,
    onclick: () => { propTab[it.type] = id; renderProps(); }
  })));
  propBox.append(el('div', { class: 'phd' }, [el('b', { text: TYPE_NAME[it.type] + (m ? ' · ' + m.name : '') }), close]), quickActs(it, m), tabBar, body);
  tabs.find(t => t[0] === cur)[2](body, it, m);
}

function quickActs(it, m) {
  const vis = it.type === 'clip' || it.type === 'overlay';
  const list = [
    btn('✂️ Split', () => A.split()), btn('⧉ Duplikat', () => A.dupSelected()), btn('🗑️ Hapus', () => A.deleteSelected(), 'del')
  ];
  if (vis && m && m.kind === 'video') list.push(btn('❄️ Bekukan', () => A.freezeFrame()), btn('⏪ Balik', () => A.reverseClip()));
  if (vis && m && m.hasAudio) list.push(btn('🔊 Pisah audio', () => A.extractAudio()));
  if (vis) list.push(btn(it.type === 'clip' ? '⬆️ Jadi overlay' : '⬇️ Jadi utama', () => A.toggleLayer()));
  return el('div', { class: 'qacts' }, list);
}

function tabsFor(it, m) {
  if (it.type === 'clip' || it.type === 'overlay') {
    const t = [['basic', 'Dasar', basicTab]];
    if (m && m.kind === 'video') t.push(['speed', 'Kecepatan', speedTab]);
    if (m && m.kind === 'video' && m.hasAudio) t.push(['audio', 'Suara', audioPropTab]);
    t.push(['color', 'Warna', colorTab], ['anim', 'Animasi', animTab]);
    if (it.type === 'clip') t.push(['trans', 'Transisi', transPropTab]);
    t.push(['more', 'Lanjutan', moreTab]);
    return t;
  }
  if (it.type === 'text') return [['text', 'Teks', textPropTab], ['style', 'Gaya', stylePropTab], ['pos', 'Posisi', posTab], ['anim', 'Animasi', animTab]];
  if (it.type === 'sticker') return [['stk', 'Stiker', stickerPropTab], ['pos', 'Posisi', posTab], ['anim', 'Animasi', animTab]];
  if (it.type === 'audio') return [['audio', 'Suara', audioPropTab], ['speed', 'Kecepatan', speedTab]];
  return [['fx', 'Efek', effectPropTab]];
}

function basicTab(b, it, m) {
  const fitCover = () => {
    const iw = m.w * (1 - it.crop.l - it.crop.r), ih = m.h * (1 - it.crop.t - it.crop.b);
    const cv = document.querySelector('#preview canvas');
    const W = cv.width, H = cv.height;
    return Math.max(W / iw, H / ih) / Math.min(W / iw, H / ih);
  };
  b.append(el('div', { class: 'brow' }, [
    btn('Pas layar', () => { Object.assign(it.tf, { s: 1, x: .5, y: .5 }); commit('pas'); }),
    btn('Isi layar', () => { Object.assign(it.tf, { s: fitCover(), x: .5, y: .5 }); commit('isi'); }),
    btn('↔ Cermin', () => { it.tf.fx = !it.tf.fx; commit('cermin'); }),
    btn('↕ Balik atas', () => { it.tf.fy = !it.tf.fy; commit('flip'); }),
    btn('⟳ 90°', () => { it.tf.r = ((it.tf.r + 90 + 180) % 360) - 180; commit('putar'); })
  ]));
  b.append(sec('', [
    slider('Skala', () => it.tf.s * 100, v => { it.tf.s = v / 100; }, { min: 5, max: 400, fmt: pct, def: 100 }),
    slider('Posisi X', () => Math.round(it.tf.x * 100), v => { it.tf.x = v / 100; }, { min: -50, max: 150, def: 50 }),
    slider('Posisi Y', () => Math.round(it.tf.y * 100), v => { it.tf.y = v / 100; }, { min: -50, max: 150, def: 50 }),
    slider('Rotasi', () => it.tf.r, v => { it.tf.r = v; }, { min: -180, max: 180, fmt: v => v + '°', def: 0 }),
    slider('Opasitas', () => it.opacity * 100, v => { it.opacity = v / 100; }, { min: 0, max: 100, fmt: pct, def: 100 })
  ]));
  if (m && m.kind === 'image') b.append(numIn('Durasi', () => it.out - it.in, v => { it.out = it.in + Math.max(.1, v); }, { min: .1, max: 3600, unit: 'dtk', layout: true }));
  b.append(el('p', { class: 'hint', text: 'Tip: geser objek langsung di layar pratinjau; tarik bulatan ⤡ untuk ukuran, ⟳ untuk memutar, atau cubit dengan dua jari.' }));
}
function speedTab(b, it) {
  const info = el('p', { class: 'hint' });
  const upd = () => { info.textContent = 'Durasi jadi ' + fmt((it.out - it.in) / it.speed) + ' (asli ' + fmt(it.out - it.in) + ')'; };
  const toPos = s => Math.round(Math.log(s) / Math.log(10) * 100), fromPos = v => +Math.pow(10, v / 100).toFixed(2);
  b.append(el('div', { class: 'chips' }, [.25, .5, .75, 1, 1.5, 2, 3, 5, 10].map(s => el('button', {
    class: Math.abs(it.speed - s) < .01 ? 'on' : '', text: s + '×', onclick: () => { it.speed = s; commit('kecepatan'); }
  }))));
  b.append(slider('Kecepatan', () => toPos(it.speed), v => { it.speed = clamp(fromPos(v), .1, 10); upd(); }, { min: -100, max: 100, fmt: v => fromPos(v) + '×', layout: true, def: 0 }));
  b.append(toggle('Pertahankan nada suara (tidak cempreng / berat)', () => it.pitch !== false, v => { it.pitch = v; }));
  b.append(info); upd();
}
function audioPropTab(b, it) {
  b.append(sec('', [
    slider('Volume', () => Math.round(it.volume * 100), v => { it.volume = v / 100; }, { min: 0, max: 200, fmt: pct, def: 100 }),
    slider('Muncul pelan', () => it.fadeIn * 10, v => { it.fadeIn = v / 10; }, { min: 0, max: 100, fmt: v => (v / 10).toFixed(1) + ' dtk', def: 0 }),
    slider('Hilang pelan', () => it.fadeOut * 10, v => { it.fadeOut = v / 10; }, { min: 0, max: 100, fmt: v => (v / 10).toFixed(1) + ' dtk', def: 0 }),
    toggle('Bisukan', () => it.mute, v => { it.mute = v; })
  ]));
  b.append(el('p', { class: 'hint', text: 'Volume di atas 100% terdengar penuh saat diekspor (pratinjau maksimal 100%).' }));
}
function colorTab(b, it) {
  const img = clipFrame(it);
  const fsel = el('div', { class: 'cards small' }, FILTERS.map(f => {
    const c = el('button', { class: 'card fcard' + (it.filter.id === f.id ? ' on' : ''), onclick: () => { it.filter.id = f.id; commit('filter'); } });
    c.append(filterThumb(img && dims(img)[0] ? img : null, f.id, 56, 56), el('span', { text: f.n }));
    return c;
  }));
  b.append(el('h4', { class: 'sub', text: 'Filter' }), fsel);
  if (it.filter.id !== 'none') b.append(slider('Kekuatan filter', () => Math.round(it.filter.k * 100), v => { it.filter.k = v / 100; }, { min: 0, max: 100, fmt: pct, def: 100 }));
  const a = it.adj;
  const adj = (lab, k, min = -100, max = 100) => slider(lab, () => a[k] || 0, v => { a[k] = v; }, { min, max, def: 0 });
  b.append(sec('Penyesuaian', [adj('Kecerahan', 'bri'), adj('Kontras', 'con'), adj('Saturasi', 'sat'), adj('Suhu warna', 'tmp'), adj('Rona', 'hue'), adj('Blur', 'blur', 0), adj('Vinyet', 'vig', 0)]));
  b.append(el('div', { class: 'brow' }, [
    btn('Reset warna', () => { Object.assign(a, { bri: 0, con: 0, sat: 0, tmp: 0, hue: 0, blur: 0, vig: 0 }); it.filter = { id: 'none', k: 1 }; commit('reset warna'); }),
    btn('Terapkan ke semua klip', () => { clips().forEach(c => { c.adj = Object.assign({}, a); c.filter = Object.assign({}, it.filter); }); commit('warna semua'); toast('Warna diterapkan ke semua klip.'); })
  ]));
}
function animTab(b, it) {
  const isText = it.type === 'text' || it.type === 'sticker';
  const list = ANIMS.filter(x => !x.textOnly || it.type === 'text');
  const part = (key, lab) => {
    const cur = it.anim[key];
    b.append(el('h4', { class: 'sub', text: lab }));
    b.append(el('div', { class: 'chips' }, list.map(x => el('button', {
      class: cur.t === x.id ? 'on' : '', text: x[key],
      onclick: () => { cur.t = x.id; if (x.id !== 'none' && cur.d < .2) cur.d = .5; commit('animasi'); previewAnim(it, key); }
    }))));
    if (cur.t !== 'none') b.append(slider('Durasi ' + lab.toLowerCase(), () => cur.d * 10, v => { cur.d = v / 10; }, { min: 1, max: 50, fmt: v => (v / 10).toFixed(1) + ' dtk' }));
  };
  part('in', 'Masuk'); part('out', 'Keluar');
  b.append(el('h4', { class: 'sub', text: 'Berulang (sepanjang durasi)' }));
  b.append(el('div', { class: 'chips' }, LOOPS.filter(l => isText || l[0] !== 'blink').map(([id, n]) => el('button', {
    class: it.anim.loop === id ? 'on' : '', text: n, onclick: () => { it.anim.loop = id; commit('animasi'); }
  }))));
}
function previewAnim(it, key) {
  import('./preview.js').then(P => {
    const d = it.anim[key].d;
    P.seek(key === 'in' ? it.start : Math.max(it.start, it.start + it.dur - d - .2));
    P.play();
    setTimeout(() => P.pause(), (d + .4) * 1000);
  });
}
function transPropTab(b, it) {
  const cs = clips();
  if (cs.indexOf(it) === cs.length - 1) { b.append(el('p', { class: 'hint', text: 'Ini klip terakhir. Transisi dipasang di sambungan setelah klip, jadi tambah klip lain dulu.' })); return; }
  b.append(el('div', { class: 'chips' }, TRANSITIONS.map(x => el('button', {
    class: it.trans.t === x.id ? 'on' : '', text: x.n, onclick: () => { A.applyTransition(x.id, it.trans.d || .6); }
  }))));
  if (it.trans.t !== 'none') b.append(slider('Durasi transisi', () => it.trans.d * 10, v => { it.trans.d = v / 10; }, { min: 1, max: 30, fmt: v => (v / 10).toFixed(1) + ' dtk', layout: true }));
  b.append(btn('Terapkan ke semua sambungan', () => A.applyTransition(it.trans.t === 'none' ? 'fade' : it.trans.t, it.trans.d, true), 'big'));
}
function moreTab(b, it, m) {
  b.append(select_('Mode campur', BLENDS, () => it.blend, v => { it.blend = v; }));
  const ck = it.chroma;
  const ckBox = sec('Hapus latar warna (chroma key / green screen)', [
    toggle('Aktifkan', () => ck.on, v => { ck.on = v; }, () => renderProps())
  ]);
  if (ck.on) {
    ckBox.append(color('Warna latar', () => ck.color, v => { ck.color = v; }));
    if (window.EyeDropper) ckBox.append(btn('💧 Ambil warna dari layar', async () => { try { const r = await new EyeDropper().open(); ck.color = r.sRGBHex; commit('chroma'); } catch (e) { } }));
    ckBox.append(slider('Kekuatan', () => Math.round(ck.sim * 100), v => { ck.sim = v / 100; }, { min: 0, max: 100 }));
    ckBox.append(slider('Kehalusan tepi', () => Math.round(ck.smooth * 100), v => { ck.smooth = v / 100; }, { min: 0, max: 100 }));
  }
  b.append(ckBox);
  const mk = it.mask;
  const mBox = sec('Masker bentuk', [select_('Bentuk', MASKS, () => mk.t, v => { mk.t = v; renderProps(); })]);
  if (mk.t !== 'none') {
    mBox.append(slider('Ukuran', () => Math.round(mk.s * 100), v => { mk.s = v / 100; }, { min: 5, max: 200, fmt: pct }));
    mBox.append(slider('Tepi lembut', () => Math.round(mk.f * 100), v => { mk.f = v / 100; }, { min: 0, max: 100 }));
    mBox.append(toggle('Balik masker', () => mk.inv, v => { mk.inv = v; }));
  }
  b.append(mBox);
  const c = it.crop;
  b.append(sec('Potong bingkai (crop)', [
    slider('Kiri', () => Math.round(c.l * 100), v => { c.l = Math.min(v / 100, .95 - c.r); }, { min: 0, max: 90, fmt: pct, def: 0 }),
    slider('Kanan', () => Math.round(c.r * 100), v => { c.r = Math.min(v / 100, .95 - c.l); }, { min: 0, max: 90, fmt: pct, def: 0 }),
    slider('Atas', () => Math.round(c.t * 100), v => { c.t = Math.min(v / 100, .95 - c.b); }, { min: 0, max: 90, fmt: pct, def: 0 }),
    slider('Bawah', () => Math.round(c.b * 100), v => { c.b = Math.min(v / 100, .95 - c.t); }, { min: 0, max: 90, fmt: pct, def: 0 }),
    btn('Reset crop', () => { Object.assign(c, { l: 0, r: 0, t: 0, b: 0 }); commit('crop'); })
  ]));
  if (m && m.kind === 'video') b.append(el('p', { class: 'hint', text: 'Panjang sumber: ' + fmt(maxOut(it)) + '. Dipakai: ' + fmt(it.in) + ' – ' + fmt(it.out) + '.' }));
}

/* ---------- teks ---------- */
function textPropTab(b, it) {
  const ta = el('textarea', { rows: 3, class: 'txt' });
  ta.value = it.text;
  ta.oninput = () => { it.text = ta.value; live(); emit('textEdit'); };
  ta.onchange = () => commit('teks');
  b.append(ta);
  b.append(row('Font', el('select', { onchange: e => { it.font = e.target.value; live(); commit('font'); document.fonts.load('700 40px "' + it.font + '"').then(() => requestRender()); } },
    FONTS.map(f => el('option', { value: f, text: f, selected: it.font === f, style: { fontFamily: `"${f}"` } })))));
  b.append(slider('Ukuran', () => Math.round(it.size * 1000), v => { it.size = v / 1000; }, { min: 10, max: 300, fmt: v => (v / 10).toFixed(1) }));
  b.append(el('div', { class: 'brow' }, [
    color('Warna', () => it.color, v => { it.color = v; }),
    el('div', { class: 'seg' }, [
      el('button', { class: it.bold ? 'on' : '', html: '<b>B</b>', onclick: () => { it.bold = !it.bold; commit('tebal'); } }),
      el('button', { class: it.italic ? 'on' : '', html: '<i>I</i>', onclick: () => { it.italic = !it.italic; commit('miring'); } }),
      ...[['left', '⇤'], ['center', '≡'], ['right', '⇥']].map(([a, s]) => el('button', { class: it.align === a ? 'on' : '', text: s, title: a, onclick: () => { it.align = a; commit('rata'); } }))
    ])
  ]));
  b.append(el('h4', { class: 'sub', text: 'Gaya siap pakai' }));
  b.append(el('div', { class: 'chips' }, TEXT_PRESETS.map(p => el('button', {
    text: p.n, onclick: () => {
      const keep = { text: it.text, tf: it.tf, start: it.start, dur: it.dur, anim: it.anim };
      Object.assign(it, { stroke: false, bgOn: false, glow: false, shadow: false, italic: false, bold: true, spacing: 0, radius: .3, size: .055 }, JSON.parse(JSON.stringify(p.p)), keep);
      commit('gaya');
      document.fonts.load('700 40px "' + it.font + '"').then(() => requestRender());
    }
  }))));
  b.append(numIn('Durasi', () => it.dur, v => { it.dur = Math.max(.1, v); }, { min: .1, max: 3600, unit: 'dtk', layout: true }));
}
function stylePropTab(b, it) {
  b.append(sec('Garis tepi', [toggle('Aktifkan', () => it.stroke, v => { it.stroke = v; }), color('Warna', () => it.strokeColor, v => { it.strokeColor = v; }),
    slider('Tebal', () => Math.round(it.strokeW * 100), v => { it.strokeW = v / 100; }, { min: 5, max: 200 })]));
  b.append(sec('Bayangan & cahaya', [toggle('Bayangan', () => it.shadow, v => { it.shadow = v; }), toggle('Efek neon (glow)', () => it.glow, v => { it.glow = v; if (v) it.shadow = true; }),
    color('Warna bayangan', () => it.shadowColor || '#000000', v => { it.shadowColor = v; })]));
  b.append(sec('Latar teks', [toggle('Aktifkan', () => it.bgOn, v => { it.bgOn = v; }), color('Warna', () => it.bgColor, v => { it.bgColor = v; }),
    slider('Opasitas', () => Math.round(it.bgAlpha * 100), v => { it.bgAlpha = v / 100; }, { min: 0, max: 100, fmt: pct }),
    slider('Sudut bulat', () => Math.round(it.radius * 100), v => { it.radius = v / 100; }, { min: 0, max: 100 })]));
  b.append(sec('Jarak', [slider('Spasi huruf', () => it.spacing * 10, v => { it.spacing = v / 10; }, { min: -10, max: 50, def: 0 }),
    slider('Jarak baris', () => Math.round(it.lineH * 100), v => { it.lineH = v / 100; }, { min: 70, max: 250, fmt: pct, def: 120 })]));
}
function posTab(b, it) {
  b.append(sec('', [
    slider('Skala', () => Math.round(it.tf.s * 100), v => { it.tf.s = v / 100; }, { min: 10, max: 500, fmt: pct, def: 100 }),
    slider('Posisi X', () => Math.round(it.tf.x * 100), v => { it.tf.x = v / 100; }, { min: -20, max: 120, def: 50 }),
    slider('Posisi Y', () => Math.round(it.tf.y * 100), v => { it.tf.y = v / 100; }, { min: -20, max: 120 }),
    slider('Rotasi', () => it.tf.r, v => { it.tf.r = v; }, { min: -180, max: 180, fmt: v => v + '°', def: 0 }),
    slider('Opasitas', () => Math.round(it.opacity * 100), v => { it.opacity = v / 100; }, { min: 0, max: 100, fmt: pct, def: 100 })
  ]));
  b.append(el('div', { class: 'brow' }, [btn('Tengah', () => { it.tf.x = .5; it.tf.y = .5; commit('tengah'); }), btn('Atas', () => { it.tf.y = .15; commit('atas'); }), btn('Bawah', () => { it.tf.y = .85; commit('bawah'); })]));
  b.append(numIn('Durasi', () => it.dur, v => { it.dur = Math.max(.1, v); }, { min: .1, max: 3600, unit: 'dtk', layout: true }));
}
function stickerPropTab(b, it) {
  b.append(slider('Ukuran', () => Math.round(it.size * 1000), v => { it.size = v / 1000; }, { min: 20, max: 600, fmt: v => (v / 10).toFixed(0) }));
  for (const cat in EMOJIS) {
    b.append(el('h4', { class: 'sub', text: cat }));
    b.append(el('div', { class: 'emo' }, EMOJIS[cat].split(' ').map(e => el('button', { class: it.text === e ? 'on' : '', text: e, onclick: () => { it.text = e; commit('stiker'); } }))));
  }
}
function effectPropTab(b, it) {
  b.append(cards(EFFECTS, it.fx, f => { it.fx = f.id; commit('efek'); }, (c, f) => { c.append(el('i', { text: f.i }), el('span', { text: f.n })); }));
  b.append(slider('Intensitas', () => Math.round(it.k * 100), v => { it.k = v / 100; }, { min: 0, max: 200, fmt: pct, def: 100 }));
  b.append(numIn('Durasi', () => it.dur, v => { it.dur = Math.max(.1, v); }, { min: .1, max: 3600, unit: 'dtk', layout: true }));
}

export { esc, pause };

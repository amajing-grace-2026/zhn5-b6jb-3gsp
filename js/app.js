/* Amajing Video — editor video satu halaman. Perakit modul + layar beranda (daftar draft). */
import { S, on, emit, newProject, layout, resetHistory, commit, undo, redo, canUndo, canRedo, total, select, selected } from './project.js';
import { register } from './media.js';
import { initPreview, play, pause, toggle, seek, resize, releaseAll, snapshot, requestRender } from './preview.js';
import { initTimeline, zoom, fit, getPps } from './timeline.js';
import { initPanels, showAsset, currentAsset, ASSET_TABS, renderProps } from './panels.js';
import * as A from './actions.js';
import { openExport, saveFrame } from './export.js';
import { saveProject, listProjects, loadProject, deleteProject, persistStorage, usage } from './store.js';
import { $, $$, el, fmt, debounce, toast, size, esc } from './util.js';

const isMobile = () => window.matchMedia('(max-width: 899px)').matches;

/* ---------------- simpan otomatis ---------------- */
const autosave = debounce(async () => {
  if (!S.project) return;
  try {
    const c = snapshot(160, Math.round(160 * $('#preview canvas').height / $('#preview canvas').width));
    S.project.thumb = c.toDataURL('image/jpeg', .7);
  } catch (e) { }
  S.project.dur = total();
  try { await saveProject(JSON.parse(JSON.stringify(S.project))); $('#saved').textContent = '✓ Tersimpan'; }
  catch (e) { $('#saved').textContent = '⚠ Gagal simpan'; }
}, 1200);

/* ---------------- toolbar ---------------- */
function updTime() {
  $('#tc').innerHTML = '<b>' + fmt(S.t) + '</b> / ' + fmt(total());
}
function updButtons() {
  $('#b-undo').disabled = !canUndo();
  $('#b-redo').disabled = !canRedo();
  $('#b-play').textContent = S.playing ? '⏸' : '▶';
  $('#b-play').title = S.playing ? 'Jeda (spasi)' : 'Putar (spasi)';
  const has = !!S.sel;
  $$('.needsel').forEach(b => { b.disabled = !has; });
  $('#nav-edit').classList.toggle('hot', has);
}

/* ---------------- lembar bawah (HP) ---------------- */
function openSheet(which) {
  if (!isMobile()) return;
  $('#assets').classList.toggle('open', which === 'assets');
  $('#props').classList.toggle('open', which === 'props');
  $$('#bnav button').forEach(b => b.classList.toggle('on', which === 'assets' ? b.dataset.tab === currentAsset() : which === 'props' && b.id === 'nav-edit'));
}
function closeSheet() { $('#assets').classList.remove('open'); $('#props').classList.remove('open'); $$('#bnav button').forEach(b => b.classList.remove('on')); }

function buildUI() {
  const app = $('#app');
  app.innerHTML = '';
  const top = el('header', { class: 'top' }, [
    el('button', { class: 'ib', title: 'Daftar proyek', text: '☰', onclick: () => home() }),
    el('img', { src: 'ikon.svg', alt: '', class: 'logo' }),
    el('input', { id: 'pname', value: S.project.name, title: 'Nama proyek', onchange: e => { S.project.name = e.target.value || 'Proyek'; autosave(); } }),
    el('span', { id: 'saved', class: 'muted small' }),
    el('div', { class: 'grow' }),
    el('button', { id: 'b-undo', class: 'ib', title: 'Urungkan (Ctrl+Z)', text: '↶', onclick: () => undo() }),
    el('button', { id: 'b-redo', class: 'ib', title: 'Ulangi (Ctrl+Y)', text: '↷', onclick: () => redo() }),
    el('button', { class: 'ib hide-m', title: 'Simpan frame ini sebagai foto', text: '📷', onclick: () => saveFrame(snapshot) }),
    el('button', { class: 'btn pri', id: 'b-export', text: '⬆ Ekspor', onclick: () => openExport() })
  ]);
  const assets = el('aside', { id: 'assets', class: 'panel' });
  const props = el('aside', { id: 'props', class: 'panel' });
  const prev = el('section', { id: 'preview' }, [el('div', { class: 'pv-wrap' }, el('canvas'))]);
  const tools = el('div', { id: 'tools' }, [
    el('button', { id: 'b-play', class: 'ib play', text: '▶', onclick: () => toggle() }),
    el('span', { id: 'tc', class: 'tc' }),
    el('div', { class: 'tsep' }),
    el('button', { class: 'ib', title: 'Potong di garis waktu (S)', html: '✂️', onclick: () => A.split() }),
    el('button', { class: 'ib hide-m', title: 'Hapus bagian kiri dari garis waktu (Q)', html: '⇤', onclick: () => A.trimSide('left') }),
    el('button', { class: 'ib hide-m', title: 'Hapus bagian kanan dari garis waktu (W)', html: '⇥', onclick: () => A.trimSide('right') }),
    el('button', { class: 'ib needsel', title: 'Hapus item terpilih (Delete)', html: '🗑️', onclick: () => A.deleteSelected() }),
    el('button', { class: 'ib needsel hide-m', title: 'Duplikat (Ctrl+D)', html: '⧉', onclick: () => A.dupSelected() }),
    el('button', { class: 'ib hide-m', title: 'Bekukan frame', html: '❄️', onclick: () => A.freezeFrame() }),
    el('div', { class: 'grow' }),
    el('button', { class: 'ib', title: 'Perkecil timeline', text: '－', onclick: () => zoom(getPps() / 1.4) }),
    el('input', { id: 'zoom', type: 'range', min: 0, max: 100, class: 'hide-m', oninput: e => zoom(4 * Math.pow(100, e.target.value / 100)) }),
    el('button', { class: 'ib', title: 'Perbesar timeline', text: '＋', onclick: () => zoom(getPps() * 1.4) }),
    el('button', { class: 'ib', title: 'Muat seluruh timeline', text: '⤢', onclick: () => fit() })
  ]);
  const tl = el('section', { id: 'timeline' });
  const nav = el('nav', { id: 'bnav' }, ASSET_TABS.map(([id, ic, n]) => el('button', {
    'data-tab': id, html: '<i>' + ic + '</i><span>' + n + '</span>',
    onclick: () => { if ($('#assets').classList.contains('open') && currentAsset() === id) return closeSheet(); showAsset(id); openSheet('assets'); }
  })).concat([el('button', { id: 'nav-edit', html: '<i>✏️</i><span>Edit</span>', onclick: () => { if ($('#props').classList.contains('open')) return closeSheet(); openSheet('props'); } })]));
  app.append(top, assets, prev, props, tools, tl, nav);
  initPreview($('#preview canvas'), $('#preview .pv-wrap'));
  initTimeline(tl);
  initPanels(assets, props);
}

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  on('time', updTime);
  on('change', () => { updTime(); updButtons(); });
  on('commit', () => { updButtons(); $('#saved').textContent = '…'; autosave(); });
  on('select', updButtons);
  on('play', updButtons);
  on('zoom', p => { const z = $('#zoom'); if (z) z.value = Math.log(p / 4) / Math.log(100) * 100; });
  on('panel', which => {
    if (which === 'trans') { if (isMobile()) { showAsset('trans'); openSheet('assets'); } else { renderProps(); } }
    else if (isMobile()) openSheet('props');
  });
  on('closeSheet', closeSheet);
  on('fit', () => setTimeout(fit, 50));
  on('import', async place => { const f = await A.pickFiles(); if (f.length) A.importAndPlace(f, place === 'clip' ? 'auto' : place); });
  window.addEventListener('keydown', onKey);
  // seret file ke jendela
  window.addEventListener('dragover', e => { if (S.project && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
  window.addEventListener('drop', e => {
    document.body.classList.remove('dropping');
    if (!S.project || !e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    A.importAndPlace([...e.dataTransfer.files], 'auto');
  });
  window.addEventListener('resize', () => resize());
}

function onKey(e) {
  if (!S.project || $('#home') || $('.modal') || $('.busy')) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' && e.target.type !== 'range' || tag === 'textarea' || tag === 'select') return;
  const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (k === ' ') { e.preventDefault(); toggle(); }
  else if (c && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (c && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
  else if (c && k === 'd') { e.preventDefault(); A.dupSelected(); }
  else if (c && k === 'b' || (!c && k === 's')) { e.preventDefault(); A.split(); }
  else if (!c && k === 'q') A.trimSide('left');
  else if (!c && k === 'w') A.trimSide('right');
  else if (k === 'delete' || k === 'backspace') { if (S.sel) { e.preventDefault(); A.deleteSelected(); } }
  else if (k === 'arrowleft') { e.preventDefault(); pause(); seek(S.t - (e.shiftKey ? 1 : 1 / 30)); }
  else if (k === 'arrowright') { e.preventDefault(); pause(); seek(S.t + (e.shiftKey ? 1 : 1 / 30)); }
  else if (k === 'home') seek(0);
  else if (k === 'end') seek(total());
  else if (k === 'escape') select(null);
  else if (k === '=' || k === '+') zoom(getPps() * 1.25);
  else if (k === '-') zoom(getPps() / 1.25);
}

/* ---------------- buka / buat proyek ---------------- */
async function openProject(p, mediaRecs) {
  pause();
  releaseAll();
  Object.values(S.media).forEach(m => { try { URL.revokeObjectURL(m.url); } catch (e) { } });
  S.media = {};
  S.project = p; S.sel = null; S.t = 0;
  if (!S.project.items) S.project.items = [];
  for (const r of mediaRecs || []) { try { await register(Object.assign({}, r)); } catch (e) { console.warn('media rusak', r.name, e); } }
  // buang item yang medianya hilang
  S.project.items = S.project.items.filter(it => !it.mediaId || S.media[it.mediaId]);
  layout();
  $('#home') && $('#home').remove();
  buildUI();
  wire();
  resetHistory();
  emit('change'); emit('select'); emit('media');
  updTime(); updButtons();
  setTimeout(() => { fit(); resize(); requestRender(); }, 60);
  localStorage.setItem('av_last', p.id);
}

async function newAndImport(files) {
  const p = newProject();
  await saveProject(p);
  await openProject(p, []);
  if (files && files.length) A.importAndPlace(files, 'auto');
}

export async function home() {
  if (S.project) { pause(); await saveProjectNow(); }
  const list = await listProjects();
  const box = el('div', { id: 'home' });
  const u = await usage();
  box.append(el('div', { class: 'hwrap' }, [
    el('div', { class: 'hhead' }, [el('img', { src: 'ikon.svg', alt: '' }), el('div', {}, [el('h1', { text: 'Amajing Video' }), el('p', { class: 'muted', text: 'Editor video di browser — semua diproses di perangkatmu, tanpa upload.' })])]),
    el('div', { class: 'hnew' }, [
      el('button', { class: 'bignew', html: '<i>＋</i><b>Proyek baru</b><span>Mulai dari video, foto, atau audio</span>', onclick: async () => { const f = await A.pickFiles(); newAndImport(f); } }),
      el('button', { class: 'bignew alt', html: '<i>📄</i><b>Proyek kosong</b><span>Tambah media nanti</span>', onclick: () => newAndImport([]) })
    ]),
    el('h2', { text: list.length ? 'Draft tersimpan' : '' }),
    el('div', { class: 'plist' }, list.map(p => el('div', { class: 'pcard' }, [
      el('button', { class: 'pthumb', onclick: async () => { const d = await loadProject(p.id); openProject(d.p, d.media); } },
        p.thumb ? el('img', { src: p.thumb, alt: '' }) : el('span', { text: '🎬' })),
      el('div', { class: 'pinfo' }, [el('b', { text: p.name }), el('small', { text: fmt(p.dur || 0, false) + ' · ' + new Date(p.updated).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) })]),
      el('button', { class: 'ib', title: 'Hapus draft', text: '🗑️', onclick: async () => { if (confirm('Hapus draft "' + p.name + '" beserta medianya dari perangkat ini?')) { await deleteProject(p.id); home(); } } })
    ]))),
    el('p', { class: 'muted small', html: 'Draft disimpan otomatis di browser ini' + (u && u.usage ? ' (terpakai ' + esc(size(u.usage)) + ')' : '') + '. Membersihkan data browser akan menghapusnya — ekspor video yang sudah jadi.' }),
    el('footer', { class: 'muted small', html: 'Dibuat oleh <b>Amajing Labs</b>' })
  ]));
  $('#home') && $('#home').remove();
  document.body.append(box);
}
async function saveProjectNow() {
  try { S.project.dur = total(); await saveProject(JSON.parse(JSON.stringify(S.project))); } catch (e) { }
}
window.addEventListener('visibilitychange', () => { if (document.hidden && S.project) saveProjectNow(); });

/* ---------------- mulai ---------------- */
persistStorage();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => { });
if (!window.VideoEncoder) toast('Browser ini belum mendukung ekspor video (WebCodecs). Pakai Chrome atau Edge terbaru.', 8000);
home();

/* hook pengujian */
window.AV = { S, A, emit, commit, select, seek, play, pause, openProject, newAndImport, home, selected, total };

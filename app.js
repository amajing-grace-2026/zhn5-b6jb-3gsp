/* Amajing Video — potong, perpendek, kecepatan, sambung, konversi.
   Semua proses lewat ffmpeg.wasm di worker.js (tanpa server). */
'use strict';
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ACCEPT = 'video/*,.mkv,.avi,.mov,.flv,.wmv,.3gp,.ts,.m4v,.mts';
  var EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  var MIME = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
    avi: 'video/x-msvideo', ts: 'video/mp2t', '3gp': 'video/3gpp', flv: 'video/x-flv', gif: 'image/gif',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' };

  /* ---------------- util ---------------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(t) {
    if (!isFinite(t)) return '–';
    var d = Math.round(Math.max(0, t) * 10), ds = d % 10, S = Math.floor(d / 10);
    var h = Math.floor(S / 3600), m = Math.floor(S % 3600 / 60), s = S % 60;
    return (h ? h + ':' + pad(m) : m) + ':' + pad(s) + '.' + ds;
  }
  function fmtDur(sec) {
    if (sec < 1) return '< 1 detik';
    sec = Math.round(sec);
    return sec < 60 ? sec + ' detik' : Math.floor(sec / 60) + ' mnt ' + pad(sec % 60) + ' dtk';
  }
  function parseT(v) {
    v = String(v == null ? '' : v).trim().replace(',', '.');
    if (!v) return NaN;
    var p = v.split(':');
    if (p.length > 3) return NaN;
    var t = 0;
    for (var i = 0; i < p.length; i++) {
      if (!/^\d+(\.\d*)?$|^\.\d+$/.test(p[i])) return NaN;
      t = t * 60 + parseFloat(p[i]);
    }
    return t;
  }
  function num(t) { return (Math.round(t * 1000) / 1000).toFixed(3); }
  function size(b) {
    return b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  }
  function ext(n) { var m = /\.([a-z0-9]{1,5})$/i.exec(n || ''); return m ? m[1].toLowerCase() : 'mp4'; }
  function baseName(n) { return String(n || 'video').replace(/\.[^.]+$/, '') || 'video'; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function even(x) { return Math.max(2, Math.round(x / 2) * 2); }
  function radio(name) { var r = $('input[name="' + name + '"]:checked'); return r ? r.value : ''; }
  function copyExt(e) { return /^(mp4|m4v|mov|mkv|webm|avi|ts|3gp|flv)$/.test(e) ? e : 'mkv'; }
  function outFps(i) { var f = Math.round((i && i.fps) || 0); return f >= 10 && f <= 60 ? f : 30; }

  /* Pengaturan encoder per format; q = hi | mid | lo */
  function vEnc(f, q) {
    q = q || 'mid';
    if (f === 'webm') return ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-crf', String({ hi: 8, mid: 16, lo: 30 }[q]),
      '-b:v', { hi: '5M', mid: '2500k', lo: '900k' }[q], '-pix_fmt', 'yuv420p'];
    if (f === 'avi') return ['-c:v', 'mpeg4', '-q:v', String({ hi: 3, mid: 5, lo: 9 }[q]), '-pix_fmt', 'yuv420p'];
    return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String({ hi: 20, mid: 24, lo: 30 }[q]), '-pix_fmt', 'yuv420p'];
  }
  function aEnc(f, q) {
    q = q || 'mid';
    if (f === 'webm') return ['-c:a', 'libopus', '-b:a', { hi: '160k', mid: '112k', lo: '64k' }[q]];
    if (f === 'avi') return ['-c:a', 'libmp3lame', '-b:a', '192k'];
    if (f === 'mp3') return ['-c:a', 'libmp3lame', '-b:a', { hi: '256k', mid: '192k', lo: '128k' }[q]];
    if (f === 'wav') return ['-c:a', 'pcm_s16le'];
    return ['-c:a', 'aac', '-b:a', { hi: '192k', mid: '128k', lo: '96k' }[q]];
  }
  function tail(f) { return /^(mp4|m4v|mov|m4a|3gp)$/.test(f) ? ['-movflags', '+faststart'] : []; }
  function atempo(x) {
    var f = [];
    while (x > 2) { f.push(2); x /= 2; }
    while (x < 0.5) { f.push(0.5); x /= 0.5; }
    f.push(x);
    return f.map(function (v) { return 'atempo=' + (+v.toFixed(5)); }).join(',');
  }

  /* ---------------- log ---------------- */
  var logLines = [], logTimer = 0;
  function addLog(s) {
    logLines.push(s);
    if (logLines.length > 300) logLines.splice(0, logLines.length - 300);
    if (!logTimer) logTimer = setTimeout(function () { logTimer = 0; $('#log').textContent = logLines.join('\n'); }, 300);
  }

  /* ---------------- mesin (worker) ---------------- */
  function setEngine(cls, txt) { var e = $('#engine'); e.className = 'engine ' + cls; e.textContent = txt; }
  var Engine = {
    w: null, ready: null, seq: 0, pend: {}, listener: null,
    uses: 0,
    start: function (quiet) {
      var self = this;
      this.uses = 0;
      if (!quiet) setEngine('wait', '⏳ Menyiapkan mesin…');
      this.w = new Worker('worker.js');
      this.w.onmessage = function (e) {
        var m = e.data;
        if (m.type === 'log') { addLog(m.msg); if (self.listener) self.listener('log', m.msg); return; }
        if (m.type === 'step') { if (self.listener) self.listener('step', m.i); return; }
        var p = self.pend[m.id];
        if (!p) return;
        delete self.pend[m.id];
        if (m.type === 'error') p.rej(new Error(m.msg)); else p.res(m);
      };
      this.w.onerror = function (e) { if (e.preventDefault) e.preventDefault(); self.fail(new Error(e.message || 'Worker berhenti')); };
      this.ready = this.call({ cmd: 'load' }).then(function () { setEngine('ok', '✓ Mesin siap'); },
        function (err) { setEngine('err', '⚠ Mesin gagal dimuat'); throw err; });
      this.ready.catch(function () { });
      return this.ready;
    },
    call: function (msg) {
      var self = this;
      return new Promise(function (res, rej) { msg.id = ++self.seq; self.pend[msg.id] = { res: res, rej: rej }; self.w.postMessage(msg); });
    },
    fail: function (err) { var p = this.pend; this.pend = {}; Object.keys(p).forEach(function (k) { p[k].rej(err); }); },
    restart: function (reason, quiet) { this.w.terminate(); this.fail(new Error(reason || 'Dibatalkan')); return this.start(quiet); }
  };
  /* ffmpeg.wasm tidak bersih total antar-proses: setelah beberapa kali jalan bisa crash
     ("memory access out of bounds"). Jadi mesin disegarkan di latar belakang setelah tiap
     proses berat, dan setelah 12 kali baca info. */
  function freshen(heavy) {
    Engine.uses += heavy ? 12 : 1;
    if (Engine.uses >= 12) Engine.restart('segar', true);
  }

  var lock = Promise.resolve();
  function job(o) {
    var run = lock.then(function () { return Engine.ready; }).then(function () {
      var logs = [];
      Engine.listener = function (type, v) {
        if (type === 'log') { logs.push(v); if (logs.length > 500) logs.shift(); if (o.onLog) o.onLog(v); }
        else if (o.onStep) o.onStep(v);
      };
      return Engine.call({ cmd: 'job', inputs: o.inputs, steps: o.steps, output: o.output, texts: o.texts, ignoreError: o.ignoreError })
        .then(function (r) { Engine.listener = null; r.logs = logs; freshen(!o.ignoreError); return r; }, function (err) {
          Engine.listener = null; err.logs = logs;
          if (err.message !== 'Dibatalkan') Engine.restart('Mesin dimulai ulang');
          throw err;
        });
    });
    lock = run.catch(function () { });
    return run;
  }

  function parseProbe(t) {
    var info = { dur: NaN, hasVideo: false, hasAudio: false, w: 0, h: 0, fps: 0, vcodec: '', acodec: '', rot: 0 };
    var d = /Duration: (\d+):(\d+):([\d.]+)/.exec(t);
    if (d) info.dur = +d[1] * 3600 + +d[2] * 60 + parseFloat(d[3]);
    t.split('\n').forEach(function (l) {
      var v = /Stream #\d+:\d+.*?: Video: (\w+)/.exec(l);
      if (v && !info.hasVideo && !/attached pic/.test(l)) {
        info.hasVideo = true; info.vcodec = v[1];
        var s = /, (\d{2,5})x(\d{2,5})/.exec(l);
        if (s) { info.w = +s[1]; info.h = +s[2]; }
        var f = /([\d.]+) fps/.exec(l) || /([\d.]+) tbr/.exec(l);
        if (f) info.fps = parseFloat(f[1]);
      }
      var a = /Stream #\d+:\d+.*?: Audio: (\w+)/.exec(l);
      if (a && !info.hasAudio) { info.hasAudio = true; info.acodec = a[1]; }
      var r = /rotation of (-?[\d.]+) degrees/.exec(l) || /rotate\s*:\s*(-?\d+)/.exec(l);
      if (r) info.rot = Math.round(parseFloat(r[1]));
    });
    if (Math.abs(info.rot) % 180 === 90) { var x = info.w; info.w = info.h; info.h = x; }
    return info;
  }
  function probe(file) {
    var name = 'p.' + ext(file.name);
    return job({ inputs: [{ name: name, file: file }], steps: [['-hide_banner', '-i', '/in/' + name]], ignoreError: true })
      .then(function (r) { return parseProbe(r.logs.join('\n')); });
  }
  function describe(i) {
    var p = [fmt(i.dur)];
    if (i.hasVideo) p.push(i.w + '×' + i.h, i.vcodec.toUpperCase() + (i.fps ? ' ' + (Math.round(i.fps * 100) / 100) + ' fps' : ''));
    p.push(i.hasAudio ? 'audio ' + i.acodec.toUpperCase() : 'tanpa audio');
    return p.join(' · ');
  }

  /* ---------------- drag & drop ---------------- */
  function dragDrop(el, cb) {
    ['dragenter', 'dragover'].forEach(function (t) { el.addEventListener(t, function (e) { e.preventDefault(); el.classList.add('drag'); }); });
    ['dragleave', 'drop'].forEach(function (t) { el.addEventListener(t, function (e) { e.preventDefault(); el.classList.remove('drag'); }); });
    el.addEventListener('drop', function (e) { var f = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []); if (f.length) cb(f); });
  }

  /* ---------------- pemilih video + pemutar + timeline ---------------- */
  var slots = {};
  function makeLoader(key, onReady) {
    var host = $('[data-loader="' + key + '"]');
    host.innerHTML = '<label class="pick"><input type="file" accept="' + ACCEPT + '"><b>📂 Pilih video</b><span>atau seret file ke sini</span></label>' +
      '<div class="meta hidden"></div>' +
      '<div class="player hidden"><video controls playsinline preload="metadata"></video>' +
      '<div class="nopreview hidden">Pratinjau tidak didukung browser untuk format ini, tapi tetap bisa diproses. Ketik waktunya secara manual.</div>' +
      '<div class="tl" title="Ketuk/geser untuk pindah posisi"><i class="head"></i></div>' +
      '<div class="nowrow"><span>Posisi <b class="now">0:00.0</b></span><span class="dur"></span></div></div>';
    var v = $('video', host), tl = $('.tl', host), head = $('.head', host), pick = $('.pick', host), input = $('input', host);
    var slot = { key: key, file: null, info: null, url: null, video: v, stopAt: null, onTick: null };
    slot.dur = function () { return slot.info && isFinite(slot.info.dur) ? slot.info.dur : (isFinite(v.duration) ? v.duration : 0); };
    slot.now = function () { return v.currentTime || 0; };
    slot.tick = function () {
      var d = slot.dur(), t = slot.now();
      $('.now', host).textContent = fmt(t);
      head.style.left = d ? Math.min(100, t / d * 100) + '%' : '0';
      if (slot.stopAt != null && t >= slot.stopAt) { v.pause(); slot.stopAt = null; }
      if (slot.onTick) slot.onTick(t);
    };
    slot.setMarks = function (list) {
      $$('i:not(.head)', tl).forEach(function (e) { e.remove(); });
      var d = slot.dur();
      if (!d) return;
      list.forEach(function (mk) {
        var i = document.createElement('i');
        i.className = mk.cls;
        i.style.left = (mk.a / d * 100) + '%';
        i.style.width = (Math.max(0, mk.b - mk.a) / d * 100) + '%';
        tl.insertBefore(i, head);
      });
    };
    slot.playRange = function (a, b) { v.currentTime = a; slot.stopAt = b; var p = v.play(); if (p && p.catch) p.catch(function () { }); };
    slot.seek = function (t) { v.currentTime = t; slot.tick(); };
    slot.set = function (file) {
      if (slot.url) URL.revokeObjectURL(slot.url);
      slot.file = file; slot.info = null; slot.url = URL.createObjectURL(file); slot.stopAt = null;
      pick.classList.add('has'); $('b', pick).textContent = '📂 Ganti video';
      $('.player', host).classList.remove('hidden');
      v.classList.remove('hidden'); $('.nopreview', host).classList.add('hidden');
      v.src = slot.url;
      slot.setMarks([]);
      var meta = $('.meta', host);
      meta.classList.remove('hidden');
      meta.innerHTML = '<b>' + esc(file.name) + '</b> · ' + size(file.size) + ' · membaca info video…';
      $$('.needs-file', host.parentNode).forEach(function (e) { e.classList.add('hidden'); });
      return probe(file).then(function (info) {
        if (slot.file !== file) return;
        if (!isFinite(info.dur) && isFinite(v.duration)) info.dur = v.duration;
        slot.info = info;
        meta.innerHTML = '<b>' + esc(file.name) + '</b> · ' + size(file.size) + ' · ' + describe(info);
        if (!isFinite(info.dur) || !(info.hasVideo || info.hasAudio)) {
          meta.innerHTML += '<br><span style="color:var(--red)">File ini tidak bisa dibaca sebagai video.</span>';
          return;
        }
        $('.dur', host).textContent = fmt(info.dur);
        slot.tick();
        if (onReady) onReady(slot);
      }, function (e) {
        if (slot.file === file) meta.innerHTML += '<br><span style="color:var(--red)">Gagal membaca info: ' + esc(e.message) + '</span>';
      });
    };
    input.onchange = function () { if (input.files[0]) slot.set(input.files[0]); input.value = ''; };
    dragDrop(pick, function (f) { slot.set(f[0]); });
    v.addEventListener('timeupdate', slot.tick);
    v.addEventListener('seeked', slot.tick);
    v.addEventListener('pause', function () { slot.stopAt = null; });
    v.addEventListener('error', function () {
      if (slot.file && v.getAttribute('src')) { v.classList.add('hidden'); $('.nopreview', host).classList.remove('hidden'); }
    });
    function seekAt(ev) {
      var r = tl.getBoundingClientRect(), d = slot.dur();
      if (d) slot.seek(Math.min(Math.max((ev.clientX - r.left) / r.width, 0), 1) * d);
    }
    tl.addEventListener('pointerdown', function (ev) { seekAt(ev); try { tl.setPointerCapture(ev.pointerId); } catch (e) { } tl.onpointermove = seekAt; });
    tl.addEventListener('pointerup', function () { tl.onpointermove = null; });
    tl.addEventListener('pointercancel', function () { tl.onpointermove = null; });
    slots[key] = slot;
    return slot;
  }

  /* ---------------- progres, hasil, error ---------------- */
  var busy = false, wake = null;
  function showBusy(title) {
    busy = true;
    $('#busy-title').textContent = title;
    $('#busy-bar').style.width = '0';
    $('#busy-bar').parentNode.classList.add('ind');
    $('#busy-info').textContent = Engine.ready && $('#engine').classList.contains('ok') ? 'Memulai…' : 'Menunggu mesin siap (pertama kali mengunduh ±32 MB)…';
    $('#busy').classList.remove('hidden');
    $$('.go').forEach(function (b) { b.dataset.wasDisabled = b.disabled ? '1' : ''; b.disabled = true; });
  }
  function hideBusy() {
    busy = false;
    $('#busy').classList.add('hidden');
    $$('.go').forEach(function (b) { b.disabled = b.dataset.wasDisabled === '1'; });
  }
  function setProg(p, t0) {
    $('#busy-bar').parentNode.classList.remove('ind');
    $('#busy-bar').style.width = Math.round(p * 100) + '%';
    var el = (Date.now() - t0) / 1000, txt = Math.round(p * 100) + '% · berjalan ' + fmtDur(el);
    if (p > 0.03) txt += ' · sisa ±' + fmtDur(el * (1 - p) / p);
    $('#busy-info').textContent = txt;
  }
  function lockWake() {
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { wake = w; }, function () { }); } catch (e) { }
  }
  function releaseWake() { try { if (wake) wake.release(); } catch (e) { } wake = null; }
  window.addEventListener('beforeunload', function (e) { if (busy) { e.preventDefault(); e.returnValue = ''; } });
  $('#busy-cancel').onclick = function () { Engine.restart('Dibatalkan'); };

  /* o: inputs, steps, output, texts, stepDur[], srcSize */
  function runTask(tab, title, o, outName) {
    var out = $('#out-' + tab), t0 = Date.now(), cur = 0;
    var stepDur = o.stepDur || [1];
    var all = stepDur.reduce(function (a, b) { return a + b; }, 0) || 1;
    o.onStep = function (i) { cur = i; };
    o.onLog = function (line) {
      var m = /time=\s*(-?\d+):(\d+):([\d.]+)/.exec(line);
      if (!m) return;
      var t = Math.max(0, +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]));
      var before = stepDur.slice(0, cur).reduce(function (a, b) { return a + b; }, 0);
      setProg(Math.min(0.99, (before + Math.min(t, stepDur[cur] || t)) / all), t0);
    };
    out.innerHTML = '';
    showBusy(title);
    lockWake();
    return job(o).then(function (r) {
      if (r.ret !== 0 || !r.data || !r.data.byteLength) { var er = new Error('FFmpeg gagal memproses (kode ' + r.ret + ').'); er.logs = r.logs; throw er; }
      var type = MIME[ext(outName)] || 'application/octet-stream';
      var file = new File([r.data], outName, { type: type });
      showResult(tab, file, (Date.now() - t0) / 1000, o.srcSize);
    }).catch(function (e) {
      if (e.message === 'Dibatalkan') out.innerHTML = '<div class="err">Proses dibatalkan.</div>';
      else showError(out, e);
    }).then(function () { hideBusy(); releaseWake(); });
  }

  function showError(out, e) {
    var msg = e.message || String(e), logs = (e.logs || []).filter(function (l) { return !/^\s*(frame=|size=)/.test(l); });
    var hint = '';
    if (/OOM|out of memory|enlarge memory|out of bounds|allocation fail|Cannot allocate/i.test(msg + logs.join(' ')))
      hint = '<br><b>Memori browser tidak cukup.</b> Coba video yang lebih kecil/pendek, resolusi lebih rendah, atau mode Cepat. Di HP, tutup aplikasi lain dulu.';
    out.innerHTML = '<div class="err">⚠️ ' + esc(msg) + hint + (logs.length ? '<pre>' + esc(logs.slice(-8).join('\n')) + '</pre>' : '') + '</div>';
  }

  var results = {};
  var NEXT = [['trim', '✂️ Potong'], ['cut', '🧩 Perpendek'], ['speed', '⏩ Kecepatan'], ['conv', '🔄 Konversi'], ['merge', '🔗 + Sambung']];
  function showResult(tab, file, secs, srcSize) {
    var out = $('#out-' + tab);
    if (results[tab]) URL.revokeObjectURL(results[tab].url);
    var url = URL.createObjectURL(file);
    results[tab] = { url: url, file: file };
    var e = ext(file.name), kind = /^(mp3|m4a|wav)$/.test(e) ? 'audio' : e === 'gif' ? 'img' : 'video';
    var media = kind === 'audio' ? '<audio controls src="' + url + '"></audio>' : kind === 'img' ? '<img alt="" src="' + url + '">' :
      '<video controls playsinline preload="metadata" src="' + url + '"></video>';
    var cmp = '';
    if (srcSize) { var d = Math.round((file.size / srcSize - 1) * 100); cmp = ' <span class="muted">(asli ' + size(srcSize) + ', ' + (d <= 0 ? d : '+' + d) + '%)</span>'; }
    var share = false;
    try { share = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch (er) { }
    var next = kind === 'video' ? '<div class="next">Lanjut edit hasil ini di: ' + NEXT.filter(function (n) { return n[0] !== tab; })
      .map(function (n) { return '<button data-next="' + n[0] + '">' + n[1] + '</button>'; }).join('') + '</div>' : '';
    out.innerHTML = '<div class="res"><h3>✅ Selesai dalam ' + fmtDur(secs) + '</h3>' + media +
      '<div class="resinfo"><b>' + esc(file.name) + '</b> · ' + size(file.size) + cmp + '</div>' +
      '<div class="actions"><a class="dl" href="' + url + '" download="' + esc(file.name) + '">⬇️ Unduh</a>' +
      (share ? '<button data-share>📤 Bagikan</button>' : '') + '</div>' + next + '</div>';
    var sb = $('[data-share]', out);
    if (sb) sb.onclick = function () { navigator.share({ files: [file], title: file.name }).catch(function () { }); };
    $$('[data-next]', out).forEach(function (b) {
      b.onclick = function () {
        var t = b.dataset.next;
        switchTab(t);
        if (t === 'merge') addMerge([file]); else slots[t].set(file);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------------- tab ---------------- */
  function switchTab(t) {
    $$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === t); });
    $$('.tab').forEach(function (s) { s.classList.toggle('on', s.id === 'tab-' + t); });
    $$('video').forEach(function (v) { if (!v.paused) v.pause(); });
    try { localStorage.setItem('av_tab', t); } catch (e) { }
  }
  $$('#tabs button').forEach(function (b) { b.onclick = function () { switchTab(b.dataset.tab); }; });

  /* ================= POTONG ================= */
  var trim = makeLoader('trim', function (s) {
    $('#trim-ctl').classList.remove('hidden');
    $('#trim-a').value = fmt(0);
    $('#trim-b').value = fmt(s.info.dur);
    trimUpd();
  });
  function trimRange() { return [parseT($('#trim-a').value), parseT($('#trim-b').value)]; }
  function trimUpd() {
    var r = trimRange(), d = trim.dur();
    var ok = r[0] >= 0 && r[1] > r[0] && r[1] <= d + 0.05;
    $('#trim-len').textContent = ok ? fmt(r[1] - r[0]) : 'waktu tidak valid';
    trim.setMarks(ok ? [{ a: r[0], b: Math.min(r[1], d), cls: 'keep' }] : []);
    $('#trim-go').disabled = !ok || busy;
  }
  ['#trim-a', '#trim-b'].forEach(function (s) { $(s).addEventListener('input', trimUpd); });
  $$('[data-now]').forEach(function (b) { b.onclick = function () { $('#' + b.dataset.now).value = fmt(trim.now()); trimUpd(); }; });
  $('#trim-play').onclick = function (e) { e.preventDefault(); var r = trimRange(); if (r[1] > r[0]) trim.playRange(r[0], r[1]); };
  $('#trim-go').onclick = function () {
    var s = trim, i = s.info, r = trimRange(), a = r[0], d = Math.min(r[1], s.dur()) - a;
    var e = ext(s.file.name), name = 'in0.' + e, fast = radio('trim-mode') === 'fast', oe = fast ? copyExt(e) : 'mp4';
    var args = ['-ss', num(a), '-i', '/in/' + name, '-t', num(d), '-map', '0:v:0?', '-map', '0:a:0?'];
    if (fast) args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero');
    else {
      if (i.hasVideo) args = args.concat(['-vf', EVEN], vEnc('mp4', 'hi'));
      if (i.hasAudio) args = args.concat(aEnc('mp4', 'hi'));
    }
    args = args.concat(tail(oe), ['/out/out.' + oe]);
    runTask('trim', fast ? 'Memotong (cepat)…' : 'Memotong & encode ulang…',
      { inputs: [{ name: name, file: s.file }], steps: [args], output: 'out.' + oe, stepDur: [d], srcSize: s.file.size },
      baseName(s.file.name) + '-potong.' + oe);
  };

  /* ================= PERPENDEK ================= */
  var cutSegs = [], cutPend = null;
  var cut = makeLoader('cut', function () {
    cutSegs = []; cutPend = null;
    $('#cut-ctl').classList.remove('hidden');
    $('#cut-end').disabled = true;
    cutUpd();
  });
  cut.onTick = function (t) { if (cutPend != null) cutMarks(t); };
  function mergeSegs(list) {
    list.sort(function (x, y) { return x.a - y.a; });
    var o = [];
    list.forEach(function (s) {
      var last = o[o.length - 1];
      if (last && s.a <= last.b + 0.02) last.b = Math.max(last.b, s.b); else o.push({ a: s.a, b: s.b });
    });
    return o;
  }
  function cutKeeps() {
    var d = cut.dur(), k = [], t = 0;
    cutSegs.forEach(function (s) { if (s.a > t + 0.05) k.push({ a: t, b: s.a }); t = Math.max(t, s.b); });
    if (d > t + 0.05) k.push({ a: t, b: d });
    return k;
  }
  function addSeg(a, b) {
    var d = cut.dur();
    a = Math.max(0, a); b = Math.min(d, b);
    if (b - a < 0.05) return false;
    cutSegs = mergeSegs(cutSegs.concat([{ a: a, b: b }]));
    return true;
  }
  function cutMarks(now) {
    var m = cutSegs.map(function (s) { return { a: s.a, b: s.b, cls: 'drop' }; });
    if (cutPend != null) m.push({ a: Math.min(cutPend, now), b: Math.max(cutPend, now), cls: 'pend' });
    cut.setMarks(m);
  }
  function cutUpd() {
    var d = cut.dur(), keeps = cutKeeps(), left = keeps.reduce(function (a, k) { return a + k.b - k.a; }, 0);
    $('#cut-list').innerHTML = cutSegs.map(function (s, j) {
      return '<li><span>🗑️ Buang <b>' + fmt(s.a) + '</b> – <b>' + fmt(s.b) + '</b> <span class="muted">(' + fmt(s.b - s.a) + ')</span></span>' +
        '<button class="icon" data-cplay="' + j + '" title="Lihat bagian ini">▶</button><button class="icon" data-cdel="' + j + '" title="Hapus tanda">✕</button></li>';
    }).join('');
    $('#cut-pending').textContent = cutPend != null ? 'Mulai buang di ' + fmt(cutPend) + ' — putar/geser ke akhir bagian lalu tekan ⏹.' :
      (cutSegs.length ? '' : 'Putar/geser video ke awal bagian yang mau dibuang, lalu tekan ⏺.');
    $('#cut-orig').textContent = fmt(d);
    $('#cut-new').textContent = fmt(left) + (cutSegs.length ? ' (−' + fmt(d - left) + ')' : '');
    $('#cut-go').disabled = !cutSegs.length || !keeps.length || busy;
    cutMarks(cut.now());
    $$('[data-cdel]').forEach(function (b) { b.onclick = function () { cutSegs.splice(+b.dataset.cdel, 1); cutUpd(); }; });
    $$('[data-cplay]').forEach(function (b) {
      b.onclick = function () { var s = cutSegs[+b.dataset.cplay]; cut.playRange(Math.max(0, s.a - 1), Math.min(d, s.b + 1)); };
    });
  }
  $('#cut-start').onclick = function () { cutPend = cut.now(); $('#cut-end').disabled = false; cutUpd(); };
  $('#cut-end').onclick = function () {
    if (cutPend == null) return;
    var b = cut.now();
    if (!addSeg(Math.min(cutPend, b), Math.max(cutPend, b))) { alert('Bagian terlalu pendek. Geser video ke akhir bagian yang mau dibuang dulu.'); return; }
    cutPend = null; $('#cut-end').disabled = true; cutUpd();
  };
  $('#cut-add').onclick = function () {
    var a = parseT($('#cut-ma').value), b = parseT($('#cut-mb').value);
    if (!(a >= 0 && b > a) || !addSeg(a, b)) { alert('Waktu tidak valid. Contoh: 0:12.5 sampai 0:20'); return; }
    $('#cut-ma').value = ''; $('#cut-mb').value = ''; cutUpd();
  };
  $('#cut-go').onclick = function () {
    var s = cut, i = s.info, K = cutKeeps(), e = ext(s.file.name), name = 'in0.' + e, hv = i.hasVideo, ha = i.hasAudio;
    var total = K.reduce(function (a, k) { return a + k.b - k.a; }, 0), base = baseName(s.file.name);
    if (radio('cut-mode') === 'fast') {
      var oe = copyExt(e), steps = [], list = [];
      K.forEach(function (k, j) {
        steps.push(['-ss', num(k.a), '-i', '/in/' + name, '-t', num(k.b - k.a), '-map', '0:v:0?', '-map', '0:a:0?',
          '-c', 'copy', '-avoid_negative_ts', 'make_zero', '/out/p' + j + '.' + oe]);
        list.push("file '/out/p" + j + '.' + oe + "'");
      });
      steps.push(['-f', 'concat', '-safe', '0', '-i', '/out/list.txt', '-map', '0:v?', '-map', '0:a?', '-c', 'copy'].concat(tail(oe), ['/out/out.' + oe]));
      runTask('cut', 'Membuang bagian (cepat)…', {
        inputs: [{ name: name, file: s.file }], texts: [{ name: 'list.txt', data: list.join('\n') }], steps: steps, output: 'out.' + oe,
        stepDur: K.map(function (k) { return k.b - k.a; }).concat([total]), srcSize: s.file.size
      }, base + '-pendek.' + oe);
      return;
    }
    var n = K.length, fc = [];
    if (hv) fc.push('[0:v]setpts=PTS-STARTPTS,split=' + n + K.map(function (_, j) { return '[sv' + j + ']'; }).join(''));
    if (ha) fc.push('[0:a]asetpts=PTS-STARTPTS,asplit=' + n + K.map(function (_, j) { return '[sa' + j + ']'; }).join(''));
    K.forEach(function (k, j) {
      if (hv) fc.push('[sv' + j + ']trim=start=' + num(k.a) + ':end=' + num(k.b) + ',setpts=PTS-STARTPTS[v' + j + ']');
      if (ha) fc.push('[sa' + j + ']atrim=start=' + num(k.a) + ':end=' + num(k.b) + ',asetpts=PTS-STARTPTS[a' + j + ']');
    });
    fc.push(K.map(function (_, j) { return (hv ? '[v' + j + ']' : '') + (ha ? '[a' + j + ']' : ''); }).join('') +
      'concat=n=' + n + ':v=' + (hv ? 1 : 0) + ':a=' + (ha ? 1 : 0) + (hv ? '[vc]' : '') + (ha ? '[ao]' : ''));
    if (hv) fc.push('[vc]' + EVEN + ',format=yuv420p[vo]');
    var args = ['-i', '/in/' + name, '-filter_complex', fc.join(';')];
    if (hv) args = args.concat(['-map', '[vo]'], vEnc('mp4', 'hi'));
    if (ha) args = args.concat(['-map', '[ao]'], aEnc('mp4', 'hi'));
    args = args.concat(tail('mp4'), ['/out/out.mp4']);
    runTask('cut', 'Membuang bagian & encode ulang…',
      { inputs: [{ name: name, file: s.file }], steps: [args], output: 'out.mp4', stepDur: [total], srcSize: s.file.size },
      base + '-pendek.mp4');
  };

  /* ================= KECEPATAN ================= */
  var speed = makeLoader('speed', function () { $('#speed-ctl').classList.remove('hidden'); speedUpd(); });
  function speedX() { return parseFloat(String($('#speed-x').value).replace(',', '.')); }
  function speedUpd() {
    var x = speedX(), d = speed.dur(), ok = x >= 0.1 && x <= 16 && Math.abs(x - 1) > 0.001;
    $$('#speed-chips button').forEach(function (b) { b.classList.toggle('on', Math.abs(+b.dataset.s - x) < 0.001); });
    $('#speed-orig').textContent = fmt(d);
    $('#speed-new').textContent = ok ? fmt(d / x) + (x > 1 ? ' (lebih cepat)' : ' (lebih lambat)') : 'isi kecepatan 0.1–16, selain 1';
    $('#speed-go').disabled = !ok || busy;
  }
  $$('#speed-chips button').forEach(function (b) {
    b.onclick = function () { $('#speed-x').value = b.dataset.s; $('#speed-target').value = ''; speedUpd(); };
  });
  $('#speed-x').addEventListener('input', function () { $('#speed-target').value = ''; speedUpd(); });
  $('#speed-target').addEventListener('input', function () {
    var t = parseT($('#speed-target').value), d = speed.dur();
    if (t > 0 && d) $('#speed-x').value = +(d / t).toFixed(3);
    speedUpd();
  });
  $('#speed-go').onclick = function () {
    var s = speed, i = s.info, x = speedX(), e = ext(s.file.name), name = 'in0.' + e;
    var keepA = i.hasAudio && radio('speed-audio') === 'keep', fc = [];
    if (!i.hasVideo && !keepA) { alert('Tidak ada video maupun audio untuk diproses.'); return; }
    if (i.hasVideo) fc.push('[0:v]setpts=PTS/' + x + ',fps=' + outFps(i) + ',' + EVEN + ',format=yuv420p[vo]');
    if (keepA) fc.push('[0:a]' + atempo(x) + '[ao]');
    var args = ['-i', '/in/' + name, '-filter_complex', fc.join(';')];
    if (i.hasVideo) args = args.concat(['-map', '[vo]'], vEnc('mp4', 'hi'));
    if (keepA) args = args.concat(['-map', '[ao]'], aEnc('mp4', 'hi'));
    args = args.concat(tail('mp4'), ['/out/out.mp4']);
    runTask('speed', (x > 1 ? 'Mempercepat ' : 'Memperlambat ') + x + '×…',
      { inputs: [{ name: name, file: s.file }], steps: [args], output: 'out.mp4', stepDur: [s.dur() / x], srcSize: s.file.size },
      baseName(s.file.name) + '-' + x + 'x.mp4');
  };

  /* ================= SAMBUNG ================= */
  var clips = [], mergeDefault = '';
  function addMerge(files) {
    files.forEach(function (f) {
      var c = { file: f, info: null, err: '' };
      clips.push(c);
      probe(f).then(function (info) {
        c.info = info;
        if (!info.hasVideo || !isFinite(info.dur)) c.err = 'bukan video';
        mergeUpd();
      }, function (e) { c.err = e.message; mergeUpd(); });
    });
    mergeUpd();
  }
  function mergeCompat() {
    var ok = clips.filter(function (c) { return c.info && !c.err; });
    if (ok.length !== clips.length || ok.length < 2) return false;
    var a = ok[0], ea = copyExt(ext(a.file.name));
    return ok.every(function (c) {
      var i = c.info;
      return copyExt(ext(c.file.name)) === ea && i.vcodec === a.info.vcodec && i.w === a.info.w && i.h === a.info.h &&
        i.hasAudio === a.info.hasAudio && i.acodec === a.info.acodec;
    });
  }
  function mergeUpd() {
    var total = 0, ready = true;
    $('#merge-list').innerHTML = clips.map(function (c, j) {
      var i = c.info, sub = c.err ? '<span style="color:var(--red)">⚠ ' + esc(c.err) + '</span>' : i ? describe(i) : 'membaca info…';
      if (!i || c.err) ready = false; else total += i.dur;
      return '<li><span class="no">' + (j + 1) + '</span><span class="nm"><b>' + esc(c.file.name) + '</b><small>' + size(c.file.size) + ' · ' + sub + '</small></span>' +
        '<button class="icon" data-mup="' + j + '" ' + (j ? '' : 'disabled') + ' title="Naik">↑</button>' +
        '<button class="icon" data-mdn="' + j + '" ' + (j < clips.length - 1 ? '' : 'disabled') + ' title="Turun">↓</button>' +
        '<button class="icon" data-mdel="' + j + '" title="Hapus">✕</button></li>';
    }).join('');
    $('#merge-sum').textContent = clips.length ? clips.length + ' video · total ' + fmt(total) : '';
    $('#merge-ctl').classList.toggle('hidden', clips.length < 2);
    var compat = mergeCompat(), fastR = $('input[name="merge-mode"][value="fast"]');
    fastR.disabled = !compat;
    var sig = clips.map(function (c) { return c.file.name + c.file.size + (c.info ? 1 : 0); }).join('|');
    if (sig !== mergeDefault && ready) { mergeDefault = sig; $('input[name="merge-mode"][value="' + (compat ? 'fast' : 'exact') + '"]').checked = true; }
    if (!compat && fastR.checked) $('input[name="merge-mode"][value="exact"]').checked = true;
    $('#merge-note').textContent = !ready ? 'Menunggu info semua video…' : compat ? 'Semua video formatnya sama — mode Cepat bisa dipakai.' :
      'Format/ukuran video berbeda, jadi perlu disamakan (re-encode).';
    $('#merge-res').disabled = radio('merge-mode') === 'fast';
    $('#merge-go').disabled = !ready || clips.length < 2 || busy;
    $$('[data-mup]').forEach(function (b) { b.onclick = function () { var j = +b.dataset.mup; clips.splice(j - 1, 0, clips.splice(j, 1)[0]); mergeUpd(); }; });
    $$('[data-mdn]').forEach(function (b) { b.onclick = function () { var j = +b.dataset.mdn; clips.splice(j + 1, 0, clips.splice(j, 1)[0]); mergeUpd(); }; });
    $$('[data-mdel]').forEach(function (b) { b.onclick = function () { clips.splice(+b.dataset.mdel, 1); mergeUpd(); }; });
  }
  $('#merge-file').onchange = function () { addMerge(Array.prototype.slice.call(this.files)); this.value = ''; };
  dragDrop($('#merge-file').parentNode, addMerge);
  $$('input[name="merge-mode"]').forEach(function (r) { r.onchange = mergeUpd; });
  $('#merge-go').onclick = function () {
    var inputs = clips.map(function (c, j) { return { name: 'in' + j + '.' + ext(c.file.name), file: c.file }; });
    var total = clips.reduce(function (a, c) { return a + c.info.dur; }, 0);
    var srcSize = clips.reduce(function (a, c) { return a + c.file.size; }, 0);
    var base = baseName(clips[0].file.name);
    if (radio('merge-mode') === 'fast') {
      var oe = copyExt(ext(clips[0].file.name));
      runTask('merge', 'Menyambung (cepat)…', {
        inputs: inputs, texts: [{ name: 'list.txt', data: inputs.map(function (x) { return "file '/in/" + x.name + "'"; }).join('\n') }],
        steps: [['-f', 'concat', '-safe', '0', '-i', '/out/list.txt', '-map', '0:v?', '-map', '0:a?', '-c', 'copy'].concat(tail(oe), ['/out/out.' + oe])],
        output: 'out.' + oe, stepDur: [total], srcSize: srcSize
      }, base + '-sambung.' + oe);
      return;
    }
    var first = clips[0].info, res = $('#merge-res').value, W, H, N;
    if (res === 'first') { W = even(first.w); H = even(first.h); }
    else { N = +res; if (first.w >= first.h) { H = N; W = even(N * 16 / 9); } else { W = N; H = even(N * 16 / 9); } }
    var F = outFps(first), anyA = clips.some(function (c) { return c.info.hasAudio; });
    var args = [], fc = [];
    inputs.forEach(function (x) { args.push('-i', '/in/' + x.name); });
    clips.forEach(function (c, j) {
      fc.push('[' + j + ':v:0]scale=' + W + ':' + H + ':force_original_aspect_ratio=decrease:force_divisible_by=2,pad=' + W + ':' + H +
        ':(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=' + F + ',format=yuv420p,setpts=PTS-STARTPTS[v' + j + ']');
      if (anyA) {
        if (c.info.hasAudio) fc.push('[' + j + ':a:0]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS,apad,atrim=duration=' + num(c.info.dur) + '[a' + j + ']');
        else fc.push('anullsrc=r=44100:cl=stereo,atrim=duration=' + num(c.info.dur) + ',aformat=sample_fmts=fltp:channel_layouts=stereo[a' + j + ']');
      }
    });
    fc.push(clips.map(function (_, j) { return '[v' + j + ']' + (anyA ? '[a' + j + ']' : ''); }).join('') +
      'concat=n=' + clips.length + ':v=1:a=' + (anyA ? 1 : 0) + '[vo]' + (anyA ? '[ao]' : ''));
    args = args.concat(['-filter_complex', fc.join(';'), '-map', '[vo]'], vEnc('mp4', 'hi'));
    if (anyA) args = args.concat(['-map', '[ao]'], aEnc('mp4', 'hi'));
    args = args.concat(tail('mp4'), ['/out/out.mp4']);
    runTask('merge', 'Menyambung ' + clips.length + ' video…',
      { inputs: inputs, steps: [args], output: 'out.mp4', stepDur: [total], srcSize: srcSize }, base + '-sambung.mp4');
  };

  /* ================= KONVERSI ================= */
  var convFmt = 'mp4';
  var conv = makeLoader('conv', function () { $('#conv-ctl').classList.remove('hidden'); convUpd(); });
  function canRemux(f, i) {
    var v = i.vcodec, a = i.acodec, noA = !i.hasAudio;
    if (f === 'm4a') return a === 'aac';
    if (f === 'mp3') return a === 'mp3';
    if (!i.hasVideo) return false;
    if (f === 'mp4' || f === 'mov') return /^(h264|hevc|mpeg4|av1)$/.test(v) && (noA || /^(aac|mp3|ac3|alac)$/.test(a));
    if (f === 'mkv') return true;
    if (f === 'webm') return /^(vp8|vp9|av1)$/.test(v) && (noA || /^(opus|vorbis)$/.test(a));
    return false;
  }
  function convUpd() {
    var i = conv.info, f = convFmt, audioOnly = /^(mp3|m4a|wav)$/.test(f);
    $$('#conv-fmt button').forEach(function (b) { b.classList.toggle('on', b.dataset.f === f); });
    if (!i) return;
    var rem = canRemux(f, i);
    $('#conv-remux-row').classList.toggle('hidden', !rem);
    if (!rem) $('#conv-remux').checked = false;
    var useRem = rem && $('#conv-remux').checked;
    $('#conv-gif').classList.toggle('hidden', f !== 'gif');
    $('#conv-vopts').classList.toggle('hidden', f === 'gif' || f === 'wav');
    $('#conv-res').parentNode.classList.toggle('hidden', audioOnly);
    $('#conv-res').disabled = $('#conv-q').disabled = useRem;
    var note = '';
    if (audioOnly && !i.hasAudio) note = '⚠ Video ini tidak punya suara.';
    else if (!audioOnly && !i.hasVideo) note = '⚠ File ini tidak punya gambar video — pilih format audio.';
    else if (f === 'gif' && i.dur > 20) note = 'Video ' + fmt(i.dur) + ' cukup panjang untuk GIF — file bisa sangat besar. Sebaiknya potong dulu di tab Potong.';
    else if (f === 'webm' && !useRem) note = 'WebM (VP8) lebih lambat diproses daripada MP4.';
    else if (rem && !useRem) note = 'Format sumber cocok — centang "Cepat" kalau hanya ingin ganti wadah tanpa mengubah kualitas.';
    $('#conv-note').textContent = note;
    $('#conv-go').disabled = busy || (audioOnly && !i.hasAudio) || (!audioOnly && !i.hasVideo);
  }
  $$('#conv-fmt button').forEach(function (b) { b.onclick = function () { convFmt = b.dataset.f; convUpd(); }; });
  $('#conv-remux').onchange = convUpd;
  $('#conv-go').onclick = function () {
    var s = conv, i = s.info, f = convFmt, e = ext(s.file.name), name = 'in0.' + e, q = $('#conv-q').value;
    var rem = canRemux(f, i) && $('#conv-remux').checked, args = ['-i', '/in/' + name];
    if (f === 'gif') {
      var gw = Math.min(+$('#gif-w').value, i.w || 9999), fps = +$('#gif-fps').value;
      args.push('-filter_complex', '[0:v:0]fps=' + fps + ',scale=' + gw + ':-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',
        '-loop', '0');
    } else if (/^(mp3|m4a|wav)$/.test(f)) {
      args.push('-vn', '-map', '0:a:0');
      args = args.concat(rem ? ['-c:a', 'copy'] : aEnc(f, q));
    } else if (rem) {
      args.push('-map', '0:v:0', '-map', '0:a?', '-c', 'copy');
      if (i.vcodec === 'hevc' && (f === 'mp4' || f === 'mov')) args.push('-tag:v', 'hvc1');
    } else {
      var N = +$('#conv-res').value, sc = '';
      if (N && i.w >= i.h && i.h > N) sc = 'scale=-2:' + N + ',';
      else if (N && i.w < i.h && i.w > N) sc = 'scale=' + N + ':-2,';
      args.push('-map', '0:v:0', '-map', '0:a:0?', '-vf', sc + EVEN);
      args = args.concat(vEnc(f, q), i.hasAudio ? aEnc(f, q) : []);
    }
    args = args.concat(tail(f), ['/out/out.' + f]);
    var outName = baseName(s.file.name) + (f === e ? '-baru' : '') + '.' + f;
    runTask('conv', 'Konversi ke ' + f.toUpperCase() + (rem ? ' (cepat)' : '') + '…',
      { inputs: [{ name: name, file: s.file }], steps: [args], output: 'out.' + f, stepDur: [i.dur], srcSize: s.file.size }, outName);
  };

  /* ---------------- mulai ---------------- */
  try { var lt = localStorage.getItem('av_tab'); if (lt && $('#tab-' + lt)) switchTab(lt); } catch (e) { }
  Engine.start();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () { });

  /* hook untuk pengujian */
  window.AV = { Engine: Engine, job: job, probe: probe, slots: slots, parseT: parseT, fmt: fmt, addMerge: addMerge, clips: clips, atempo: atempo };
})();

/* Worker FFmpeg: memuat ffmpeg.wasm (single-thread) dan menjalankan perintah.
   File input dipasang lewat WORKERFS (dibaca langsung dari File, tidak disalin ke memori).
   Hasil & file sementara ada di /out (memori), dihapus setelah tiap job. */
var core = null;
var base = self.location.href.replace(/[^/]*$/, '');

function post(m, t) { self.postMessage(m, t || []); }

function clearDir(FS, dir) {
  FS.readdir(dir).forEach(function (n) {
    if (n !== '.' && n !== '..') { try { FS.unlink(dir + '/' + n); } catch (e) { } }
  });
}

self.onmessage = async function (e) {
  var m = e.data;
  try {
    if (m.cmd === 'load') {
      var coreURL = base + 'vendor/ffmpeg-core.js';
      var wasmURL = base + 'vendor/ffmpeg-core.wasm';
      importScripts(coreURL);
      core = await self.createFFmpegCore({
        mainScriptUrlOrBlob: coreURL + '#' + btoa(JSON.stringify({ wasmURL: wasmURL, workerURL: '' }))
      });
      core.setLogger(function (d) { post({ type: 'log', msg: d.message }); });
      core.FS.mkdir('/in');
      core.FS.mkdir('/out');
      post({ id: m.id, type: 'done' });
      return;
    }
    if (m.cmd === 'job') {
      var FS = core.FS;
      var files = (m.inputs || []).map(function (x) { return new File([x.file], x.name); });
      FS.mount(FS.filesystems.WORKERFS, { files: files }, '/in');
      try {
        (m.texts || []).forEach(function (t) { FS.writeFile('/out/' + t.name, t.data); });
        var ret = 0;
        for (var i = 0; i < m.steps.length; i++) {
          post({ type: 'step', i: i });
          core.setTimeout(-1);
          core.exec.apply(core, m.steps[i]);
          ret = core.ret;
          core.reset();
          if (ret !== 0 && !m.ignoreError) break;
        }
        var data = null;
        if (m.output && (ret === 0 || m.ignoreError)) {
          try { data = FS.readFile('/out/' + m.output); } catch (er) { data = null; }
        }
        post({ id: m.id, type: 'done', ret: ret, data: data }, data ? [data.buffer] : []);
      } finally {
        clearDir(FS, '/out');
        FS.unmount('/in');
      }
    }
  } catch (err) {
    post({ id: m.id, type: 'error', msg: String((err && err.message) || err) });
  }
};

/* Alat uji (dev saja): buat file media contoh via ffmpeg.wasm. Pakai: await (await import('/tools/testmedia.js')).make() */
import * as FF from '../js/ffmpeg.js';
async function mk(args, out) { const r = await FF.job({ inputs: [], steps: [args], output: out, weight: 1 }); if (!r.data) throw new Error(r.logs.slice(-5).join('\n')); return r.data; }
export async function make() {
  if (window.TF) return window.TF;
  const v = (src, a, name) => mk(['-f', 'lavfi', '-i', src].concat(a ? ['-f', 'lavfi', '-i', a] : [], ['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-pix_fmt', 'yuv420p'], a ? ['-c:a', 'aac', '-shortest'] : [], ['/out/' + name]), name);
  const a = await v('testsrc=duration=8:size=1280x720:rate=30', 'sine=frequency=440:duration=8', 'a.mp4');
  const b = await v('testsrc2=duration=5:size=720x1280:rate=30', 'sine=frequency=660:duration=5', 'b.mp4');
  const g = await mk(['-f', 'lavfi', '-i', 'color=c=green:size=640x360:duration=4:rate=30', '-vf', 'drawbox=x=200:y=100:w=240:h=160:color=red:t=fill', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '/out/g.mp4'], 'g.mp4');
  const s = await mk(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=10', '-c:a', 'libmp3lame', '/out/s.mp3'], 's.mp3');
  const c = document.createElement('canvas'); c.width = 800; c.height = 600;
  const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 800, 600);
  gr.addColorStop(0, '#f0a'); gr.addColorStop(1, '#0af'); x.fillStyle = gr; x.fillRect(0, 0, 800, 600);
  x.fillStyle = '#fff'; x.font = 'bold 80px sans-serif'; x.fillText('FOTO', 260, 320);
  const png = await new Promise(r => c.toBlob(r, 'image/png'));
  return (window.TF = {
    a: new File([a], 'lanskap.mp4', { type: 'video/mp4' }), b: new File([b], 'potret.mp4', { type: 'video/mp4' }),
    g: new File([g], 'greenscreen.mp4', { type: 'video/mp4' }), s: new File([s], 'musik.mp3', { type: 'audio/mpeg' }),
    p: new File([png], 'foto.png', { type: 'image/png' })
  });
}

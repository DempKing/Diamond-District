// Renders every track and sound effect in compose.js to MP3 with headless Chromium + ffmpeg.
// node render.cjs <outdir> [names...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const out = path.resolve(process.argv[2] || 'out'); fs.mkdirSync(out, { recursive: true });
const only = process.argv.slice(3);
const srv = http.createServer((q, r) => { const f = path.join(__dirname, q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(d); }); }).listen(8793);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', (e) => console.log('PAGEERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text()));
  await p.goto('http://localhost:8793/render.html');
  const items = await p.evaluate(() => window.ITEMS);
  const manifestPath = path.join(out, 'manifest.json');
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { tracks: {}, sfx: {} };
  for (const kind of ['tracks', 'sfx']) for (const name of items[kind]) {
    if (only.length && !only.includes(name)) continue;
    const t0 = Date.now();
    const info = await p.evaluate((n) => window.renderItem(n), name);
    const bufs = []; const step = 1 << 20;
    for (let s = 0; s < info.length; s += step) bufs.push(Buffer.from(await p.evaluate(([a, c]) => window.chunk(a, c), [s, step]), 'base64'));
    const pcm = Buffer.concat(bufs), i16 = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    // level: music to a steady loudness, effects to a fixed peak
    let peak = 0, sq = 0; for (let i = 0; i < i16.length; i++) { const v = i16[i] / 32767; peak = Math.max(peak, Math.abs(v)); sq += v * v; }
    const rms = Math.sqrt(sq / i16.length);
    const gain = kind === 'tracks' ? Math.min(Math.pow(10, -18 / 20) / rms, 0.89 / peak) : 0.8 / peak;
    for (let i = 0; i < i16.length; i++) i16[i] = Math.max(-32767, Math.min(32767, Math.round(i16[i] * gain)));
    const raw = path.join(out, name + '.raw'); fs.writeFileSync(raw, pcm);
    const mp3 = path.join(out, name + '.mp3');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', raw, '-codec:a', 'libmp3lame', ...(kind === 'tracks' ? ['-q:a', '5'] : ['-q:a', '4']), mp3]);
    fs.unlinkSync(raw);
    manifest[kind][name] = kind === 'tracks' ? { loop: +info.loop.toFixed(4), duration: +info.duration.toFixed(3) } : { duration: +info.duration.toFixed(3) };
    console.log(kind, name, info.duration.toFixed(1) + 's', 'peak', peak.toFixed(2), 'rms', (20 * Math.log10(rms)).toFixed(1) + 'dB', 'gain', gain.toFixed(2), (fs.statSync(mp3).size / 1024).toFixed(0) + 'KB', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
  await b.close(); srv.close();
})();

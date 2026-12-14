// Drive the counter with window.__game and take screenshots.
// node play.cjs <steps.json> [--dir site|pub]   steps: [{js:"await __game.buy()"}, {shot:"shots/x.png"}, {info:true}, {wait:500}, {click:[x,y]}]
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
(async () => {
  const dir = process.argv.includes('--pub') ? 'pub' : 'site';
  const srv = spawn('python3', ['-m', 'http.server', '8731', '--directory', __dirname + '/' + dir], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push('pageerror: ' + e)); p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errs.push(m.type() + ': ' + m.text()));
  p.on('dialog', (d) => d.accept());
  await p.goto('http://localhost:8731/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => window.__ready, null, { timeout: 90000 });
  await p.waitForTimeout(1500);
  const steps = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  for (const s of steps) {
    try {
      if (s.js) { const r = await p.evaluate(`(async () => { ${s.js} })()`); if (r !== undefined) console.log('js>', JSON.stringify(r)); }
      if (s.click) { await p.mouse.click(...s.click); await p.waitForTimeout(400); }
      if (s.wait) await p.waitForTimeout(s.wait);
      if (s.info) console.log('info>', JSON.stringify(await p.evaluate(() => window.__game.info())));
      if (s.shot) { await p.waitForTimeout(s.settle ?? 900); await p.screenshot({ path: s.shot }); console.log('shot', s.shot); }
    } catch (e) { console.log('STEP FAILED', JSON.stringify(s), String(e).slice(0, 400)); }
  }
  console.log('errors:', JSON.stringify(errs.slice(0, 12)));
  await b.close(); srv.kill();
})();

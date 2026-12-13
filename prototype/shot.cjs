const { chromium } = require('playwright');
const { spawn } = require('child_process');
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8731', '--directory', 'site'], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:8731/index.html');
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: process.argv[2] || 'shot.png' });
  const clicks = process.argv.slice(3);
  for (const [i, c] of clicks.entries()) { const [x, y] = c.split(',').map(Number); await p.mouse.click(x, y); await p.waitForTimeout(1500); await p.screenshot({ path: `click${i}.png` }); }
  console.log('errors:', errs.slice(0, 8));
  await b.close(); srv.kill();
})();

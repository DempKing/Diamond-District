const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, 'dd3d/site');
const types = {'.html':'text/html','.js':'text/javascript','.json':'application/json','.webp':'image/webp','.png':'image/png','.css':'text/css'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); fs.readFile(f, (e, d) => { if (e) { console.log('404', p); r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': types[path.extname(f)] || 'application/octet-stream'}); r.end(d); }); }).listen(8790);
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  const out = __dirname + '/e2e_';
  await pg.goto('http://localhost:8790/menu.html'); await pg.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  await pg.screenshot({ path: out + '1menu.png' });
  for (const page of ['index.html', 'design.html', 'bench.html']) {
    await pg.goto('http://localhost:8790/' + page);
    try { await pg.waitForFunction(() => window.__ready, null, { timeout: 120000 }); } catch (e) { errs.push('NOT READY ' + page); }
    await pg.waitForTimeout(3000);
    await pg.screenshot({ path: out + page.replace('.html', '') + '.png' });
    const has = await pg.evaluate(() => !!document.querySelector('.ddm-btn')); console.log(page, 'menu button:', has);
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(500);
    const open = await pg.evaluate(() => !!document.querySelector('.ddm-veil') && getComputedStyle(document.querySelector('.ddm-veil')).display !== 'none');
    console.log(page, 'menu opens on Esc:', open);
    await pg.keyboard.press('Escape');
  }
  console.log('save:', await pg.evaluate(() => Object.keys(localStorage)));
  console.log(errs.length ? errs.join('\n') : 'NO ERRORS');
  await b.close(); srv.close();
})();

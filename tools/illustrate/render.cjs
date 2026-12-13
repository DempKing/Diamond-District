#!/usr/bin/env node
/* Batch renderer: every character x every expression -> transparent PNGs, contact sheets, manifest.json.
 *   node render.cjs cast.json --out <dir> [--height 1024] [--expressions neutral,happy] [--only id1,id2]
 *                             [--no-grain] [--svg] [--sheet-height 300]
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

function parseArgs(argv) {
  const a = { cast: null, out: 'out', height: 1024, expressions: null, only: null, grain: true, svg: false, sheetHeight: 300 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--out') a.out = argv[++i];
    else if (k === '--height') a.height = parseInt(argv[++i], 10);
    else if (k === '--expressions') a.expressions = argv[++i].split(',');
    else if (k === '--only') a.only = argv[++i].split(',');
    else if (k === '--no-grain') a.grain = false;
    else if (k === '--svg') a.svg = true;
    else if (k === '--sheet-height') a.sheetHeight = parseInt(argv[++i], 10);
    else if (!a.cast) a.cast = k;
  }
  if (!a.cast) { console.error('usage: node render.cjs cast.json --out <dir> [--height 1024]'); process.exit(1); }
  return a;
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  const castRaw = JSON.parse(fs.readFileSync(args.cast, 'utf8'));
  let cast = Array.isArray(castRaw) ? castRaw : castRaw.characters || [castRaw];
  if (args.only) cast = cast.filter((c) => args.only.includes(c.id));
  fs.mkdirSync(args.out, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 1400 }, deviceScaleFactor: 1 });
  await page.setContent('<!doctype html><html><head><style>html,body{margin:0;background:transparent}#s{display:inline-block;line-height:0}</style></head><body><div id="s"></div></body></html>');
  await page.addScriptTag({ path: path.join(__dirname, 'rig.js') });
  const exprAll = await page.evaluate(() => window.DDRig.EXPRESSION_NAMES);
  const exprs = args.expressions || exprAll;
  const H = args.height, Wd = Math.round((H * 260) / 320);
  await page.setViewportSize({ width: Math.max(Wd, 400), height: Math.max(H, 400) });

  const manifest = { generated: new Date().toISOString(), height: H, width: Wd, frame: { viewBox: [0, 0, 260, 320], sillY: 265 }, expressions: exprs, characters: {} };
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const c of cast) {
    manifest.characters[c.id] = { name: c.name, role: c.role || '', defaultExpression: c.expression || 'neutral', files: {} };
    for (const e of exprs) {
      const svg = await page.evaluate(({ c, e, H, grain }) => window.DDRig.render(c, { expression: e, height: H, grain }), { c, e, H, grain: args.grain });
      await page.evaluate((svg) => { document.getElementById('s').innerHTML = svg; }, svg);
      const el = await page.$('#s svg');
      const file = `${c.id}_${e}.png`;
      await el.screenshot({ path: path.join(args.out, file), omitBackground: true });
      if (args.svg) fs.writeFileSync(path.join(args.out, `${c.id}_${e}.svg`), svg);
      manifest.characters[c.id].files[e] = file;
    }
    process.stdout.write(`rendered ${c.id}\n`);
  }
  fs.writeFileSync(path.join(args.out, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // ---- contact sheets (rendered from the PNGs just written)
  const toUrl = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(args.out, f)).toString('base64');
  const cell = 220, cellH = Math.round((cell * 320) / 260);
  let rows = '';
  for (const c of cast) {
    rows += `<div class="row"><div class="lab"><b>${c.name}</b><span>${c.role || ''}</span><i>${c.id}</i></div>`;
    for (const e of exprs) rows += `<figure><img src="${toUrl(manifest.characters[c.id].files[e])}" width="${cell}" height="${cellH}"><figcaption>${e}</figcaption></figure>`;
    rows += '</div>';
  }
  const css = `body{margin:0;background:#2E231D;font-family:Nunito,system-ui,sans-serif;color:#F4ECD8}.wrap{padding:18px;display:inline-block}.row{display:flex;align-items:flex-end;gap:6px;margin-bottom:8px;border-bottom:1px solid #4a3a30}.lab{width:150px;display:flex;flex-direction:column;gap:2px;align-self:center}.lab span{font-size:12px;color:#C9B49A}.lab i{font-size:11px;color:#8a7a6a}figure{margin:0;display:flex;flex-direction:column;align-items:center;background:linear-gradient(#D9796A,#E8A07A 70%,#6E4328 70%);border-radius:4px}figcaption{font-size:12px;padding:2px 0;color:#F4ECD8;background:#2E231D;width:100%;text-align:center}h1{margin:0 0 10px;font-size:20px}`;
  const sheetPage = await browser.newPage({ viewport: { width: 400, height: 400 } });
  await sheetPage.setContent(`<!doctype html><html><head><style>${css}</style></head><body><div class="wrap" id="w"><h1>Diamond District customers: ${cast.length} characters x ${exprs.length} expressions</h1>${rows}</div></body></html>`);
  await sheetPage.waitForLoadState('load');
  const wrap = await sheetPage.$('#w');
  await wrap.screenshot({ path: path.join(args.out, 'contact_sheet.png') });

  // small-size, in-window check: neutral (or first expression) at game size with the sill drawn
  const sh = args.sheetHeight, sw = Math.round((sh * 260) / 320);
  let cells = '';
  for (const c of cast) {
    const e = exprs.includes(c.expression) ? c.expression : exprs[0];
    cells += `<figure class="win"><div class="street"></div><img src="${toUrl(manifest.characters[c.id].files[e])}" width="${sw}" height="${sh}"><div class="sill"></div><figcaption>${c.name} (${e})</figcaption></figure>`;
  }
  const css2 = `body{margin:0;background:#2E231D;font-family:Nunito,system-ui,sans-serif;color:#F4ECD8}.wrap{padding:14px;display:flex;flex-wrap:wrap;gap:10px;width:${(sw + 10) * 6}px}.win{position:relative;margin:0;width:${sw}px;height:${sh + 20}px;overflow:hidden;border-radius:3px}.street{position:absolute;inset:0;background:linear-gradient(#C98CB0,#D9796A 55%,#E8A07A)}.win img{position:absolute;left:0;top:0;filter:brightness(0.95) sepia(0.08)}.sill{position:absolute;left:0;right:0;top:${Math.round((sh * 265) / 320)}px;bottom:0;background:#6E4328;border-top:4px solid #8A5A38}figcaption{position:absolute;bottom:0;left:0;right:0;font-size:11px;text-align:center;background:#2E231D}`;
  await sheetPage.setContent(`<!doctype html><html><head><style>${css2}</style></head><body><div class="wrap" id="w">${cells}</div></body></html>`);
  await sheetPage.waitForLoadState('load');
  await (await sheetPage.$('#w')).screenshot({ path: path.join(args.out, 'contact_small.png') });

  await browser.close();
  if (errors.length) { console.error('page errors:', errors); process.exitCode = 1; }
  console.log(`done: ${cast.length} characters x ${exprs.length} expressions -> ${path.resolve(args.out)}`);
})();

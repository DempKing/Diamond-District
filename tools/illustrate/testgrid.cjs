#!/usr/bin/env node
/* Test grids for the rig (Playwright). Writes one PNG per grid.
 *   node testgrid.cjs turn  --out turn_grid.png       every hair style, hat, glasses and facial-hair type at turn -0.6 / 0 / 0.6
 *   node testgrid.cjs hands --out hands_grid.png      every hand pose x hand style (normal, chunky, slender, knobbly)
 *   node testgrid.cjs cast cast.json --out cast_turns.png [--turns -0.6,0,0.6 | own] [--expressions all|neutral,happy]
 *   [--cell 180] cell width in px   [--columns 3] wrap the rows into columns   [--filter regex] only rows whose label matches   [--zoom x,y,w,h] show only this part of the 260x320 frame (for close-ups)
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const mode = args[0];
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = opt('--out', mode + '_grid.png');
const cellW = parseInt(opt('--cell', '170'), 10);
const zoom = opt('--zoom', null);
const columns = parseInt(opt('--columns', '1'), 10);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 3000, height: 1000 } });
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.addScriptTag({ path: path.join(__dirname, 'rig.js') });
  const R = await page.evaluate(() => ({ HAIR_STYLES: DDRig.HAIR_STYLES, HATS: DDRig.HATS, GLASSES: DDRig.GLASSES, BEARDS: DDRig.BEARDS, MUSTACHES: DDRig.MUSTACHES, POSES: DDRig.POSES, EXPR: DDRig.EXPRESSION_NAMES }));
  const base = { id: 'test', build: 'average', skin: '#E0AA84', skinShade: '#C08A64', head: { shape: 'oval', nose: 'long', age: 0.3 }, eyes: { shape: 'almond' }, hair: { style: 'crop', color: '#5A3624' }, outfit: { top: 'jacket', color: '#4F8A72', shirt: '#F2E6D0' }, pose: { hands: 'down' } };
  const rows = []; // { label, cells: [{ spec, expression, cap }] }
  const turnsArg = opt('--turns', '-0.6,0,0.6');
  const turns = turnsArg === 'own' ? [null] : turnsArg.split(',').map(Number);
  const deep = (o) => JSON.parse(JSON.stringify(o));
  const withT = (spec, label, expr = 'neutral') => ({ label, cells: turns.map((t) => ({ spec: t == null ? deep(spec) : { ...deep(spec), turn: t }, expression: expr, cap: `turn ${t == null ? spec.turn || 0 : t}` })) });
  if (mode === 'turn') {
    R.HAIR_STYLES.forEach((h) => rows.push(withT({ ...base, hair: { ...base.hair, style: h } }, 'hair ' + h)));
    R.HATS.slice(1).forEach((h) => rows.push(withT({ ...base, hair: { ...base.hair, style: h === 'flatcap' ? 'long' : 'crop' }, acc: { hat: h, hatColor: '#6A5A8A' } }, 'hat ' + h + (h === 'flatcap' ? ' + long' : ''))));
    R.GLASSES.slice(1).forEach((g) => rows.push(withT({ ...base, acc: { glasses: g, glassesColor: '#8A3A3A', earrings: 'hoops' } }, 'glasses ' + g)));
    R.BEARDS.slice(1).forEach((b, i) => rows.push(withT({ ...base, facialHair: { beard: b, mustache: R.MUSTACHES[(i % 4) + 1] } }, `beard ${b} + ${R.MUSTACHES[(i % 4) + 1]}`)));
    ['cap', 'bucket', 'beanie', 'fedora'].forEach((h) => ['long', 'curly', 'bob', 'messy'].forEach((st) => { if ((h === 'cap' && st === 'messy') || (h === 'bucket' && st === 'long')) rows.push(withT({ ...base, hair: { ...base.hair, style: st }, acc: { hat: h, hatColor: '#33507A' } }, `${h} + ${st}`)); }));
  } else if (mode === 'hands') {
    const styles = ['normal', 'chunky', 'slender', 'knobbly'];
    R.POSES.filter((p) => p !== 'down').forEach((p) => rows.push({ label: 'pose ' + p, cells: styles.map((st) => ({ spec: { ...deep(base), head: { ...base.head, age: st === 'knobbly' ? 0.8 : 0.2 }, acc: { rings: 2, metal: '#E8B83E', gem: '#4F7FD0' }, pose: { hands: p, handStyle: st, item: p === 'present' ? 'pouch' : p === 'hold' ? 'loupe' : 'none' } }, expression: 'neutral', cap: st })) }));
  } else if (mode === 'cast') {
    const cast = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    const list = Array.isArray(cast) ? cast : cast.characters;
    const ex = opt('--expressions', null);
    list.forEach((c) => {
      if (ex) { const es = ex === 'all' ? R.EXPR : ex.split(','); turns.forEach((t) => rows.push({ label: `${c.id} turn ${t}`, cells: es.map((e) => ({ spec: t == null ? deep(c) : { ...deep(c), turn: t }, expression: e, cap: e })) })); }
      else rows.push(withT(c, c.id, c.expression));
    });
  }
  const zb = zoom ? zoom.split(',').map(Number) : [0, 0, 260, 320];
  const flt = opt('--filter', null);
  if (flt) { const re = new RegExp(flt); for (let i = rows.length - 1; i >= 0; i--) if (!re.test(rows[i].label)) rows.splice(i, 1); }
  const cellH = Math.round((cellW * zb[3]) / zb[2]);
  let html = '';
  for (const r of rows) {
    html += `<div class="row"><div class="lab">${r.label}</div>`;
    for (const c of r.cells) {
      const svg = await page.evaluate(({ c, h }) => DDRig.render(c.spec, { expression: c.expression, height: h, grain: false, sill: true, uid: Math.random().toString(36).slice(2) }), { c, h: cellH });
      const sv = svg.replace(/viewBox="[^"]*"/, `viewBox="${zb.join(' ')}"`).replace(/width="[^"]*" height="[^"]*"/, `width="${cellW}" height="${cellH}"`);
      html += `<figure>${sv}<figcaption>${c.cap}</figcaption></figure>`;
    }
    html += '</div>';
  }
  const css = `body{margin:0;background:#2E231D;font-family:system-ui,sans-serif;color:#F4ECD8}.wrap{padding:12px;display:inline-block;column-count:${columns};column-gap:18px}.row{break-inside:avoid}.row{display:flex;align-items:flex-end;gap:4px;margin-bottom:4px}.lab{width:120px;font-size:12px;align-self:center}figure{margin:0;background:linear-gradient(#C98CB0,#D9796A 60%,#E8A07A);line-height:0}figcaption{font-size:10px;line-height:14px;text-align:center;background:#2E231D}`;
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body><div class="wrap" id="w">${html}</div></body></html>`);
  await (await page.$('#w')).screenshot({ path: out });
  await browser.close();
  if (errors.length) console.error(errors);
  console.log('wrote', path.resolve(out), rows.length, 'rows');
})();

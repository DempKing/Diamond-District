// Workbench minigame test: plays whole pieces through window.__bench and screenshots every stage.
//   node bench_shot.cjs [outDir]     serves site/ on :8742, writes <outDir>/*.png (default shots_bench/final)
// Headless SwiftShader renders only ~1-2 fps in this container, so the simulation runs with timeScale TS
// and every wait is on game state, never on wall-clock time.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const OUT = (process.argv[2] || __dirname + '/shots_bench/final') + '/';
const TS = +(process.env.TS || 5);
(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const srv = spawn('python3', ['-m', 'http.server', '8742', '--directory', __dirname + '/site'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto('http://localhost:8742/bench.html');
  await p.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  const st = () => p.evaluate(() => window.__bench.state());
  const until = (fn, arg, ms = 300000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 200 });
  const frames = (n) => p.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  let curTS = 1;
  const ts = (k) => { curTS = k; return p.evaluate((k) => window.__bench.timeScale(k), k); };
  // freeze the simulation while capturing (a capture takes several of these slow frames)
  const shot = async (name) => { const k = curTS; await p.evaluate(() => window.__bench.timeScale(0)); await frames(2); await p.screenshot({ path: OUT + name + '.png' }); await p.evaluate((k) => window.__bench.timeScale(k), k); console.log('  shot', OUT + name + '.png'); };
  const problems = [];
  const fail = (m) => { console.log('FAIL:', m); problems.push(m); };

  // plan[i]: 'perfect' | 'miss' | 'overheat' | marker position, for stage i
  async function play(label, designId, plan, opt = {}) {
    console.log('== ' + label);
    await ts(1); await p.evaluate(() => window.__bench.reset());
    if (opt.inject) await p.evaluate((x) => window.__bench.inject(x), opt.inject);
    await p.evaluate((id) => window.__bench.pick(id), designId);
    const pre = await st();
    if (opt.cardShot) { await ts(6); await frames(8); await ts(1); await shot(opt.cardShot); }
    const ok = await p.evaluate((id) => window.__bench.start(id), designId);
    if (!ok) { fail(label + ': could not start: ' + (await st()).log); return null; }
    await ts(TS);
    const stages = (await st()).plan.stages;
    console.log('  stages:', stages.join(' > '));
    for (let i = 0; i < stages.length; i++) {
      await until((i) => { const s = window.__bench.state(); return s.mode === 'live' && s.stage === i; }, i);
      const s = await st(), info = s.stageInfo, mid = (info.perfect[0] + info.perfect[1]) / 2;
      const what = plan[i] ?? 'perfect';
      const tag = `${opt.prefix}_${i + 1}_${info.key}${info.group ? '_' + info.group : ''}`;
      if (what === 'overheat') {
        // let the heat run: show the slump just before it melts, then let it boil over on its own
        await p.evaluate(() => window.__bench.hold(93)); await frames(4); await shot(tag + '_hot');
        await p.evaluate(() => window.__bench.release());
        await until(() => window.__bench.state().mode !== 'live');
      } else {
        const pos = what === 'perfect' ? mid : what === 'miss' ? (info.zone[0] > 20 ? 4 : 97) : what;
        const holdAt = info.type === 'gauge' ? Math.min(pos, info.zone[0] + 2) : 24;
        await p.evaluate((x) => window.__bench.hold(x), holdAt); await frames(4);
        await shot(tag);
        await p.evaluate((x) => window.__bench.strike(x), pos);
      }
      const at = opt.fxAt?.[info.key] ?? 0.55; // mid-animation feedback
      await until((at) => { const s = window.__bench.state(); return s.mode !== 'result' || s.modeT > at; }, at);
      await shot(tag + '_fx');
    }
    await until(() => window.__bench.state().mode === 'done');
    await ts(6); await frames(6); await ts(1);
    const end = await st();
    await shot(opt.prefix + '_end');
    const f = end.final;
    console.log(`  -> ${f.grade} q=${f.q.toFixed(2)} chipped=${f.chipped} base=$${f.base} x${f.mult}${f.chipped ? ' x0.6' : ''} = $${f.value}`);
    console.log(`     ${end.results.map((r) => r.key + (r.group ? '/' + r.group : '') + ':' + r.label + (r.overheat ? '(overheat)' : '')).join(', ')}`);
    console.log(`     save: pieces=${JSON.stringify(end.pieces.map((x) => [x.name, x.grade, x.value, x.status]))} metals=${JSON.stringify(end.metals)} stones=${end.stones}`);
    end.pre = pre;
    return end;
  }

  // 1. all perfect: 14k yellow garnet solitaire -> Masterwork; piece saved, stone + metal consumed
  let e = await play('all perfect: garnet solitaire', 'dsample1', [], { prefix: 'r1', cardShot: 'r0_cards' });
  if (!e || e.final.grade !== 'Masterwork') fail('all-perfect run did not grade Masterwork');
  if (e && (e.pieces.length !== 1 || e.pieces[0].status !== 'case' || e.stones !== e.pre.stones - 1 || Math.abs(e.metals.gold14y - (e.pre.metals.gold14y - e.plan.metalGrams)) > 0.01)) fail('finished piece not saved or materials not consumed');
  // 2. botched set: stone chips, x0.6
  e = await play('botched set: garnet solitaire', 'dsample1', ['perfect', 'perfect', 'miss', 'perfect'], { prefix: 'r2', fxAt: { set: 1.05 } });
  if (!e || !e.final.chipped || e.chips < 1) fail('botched set did not chip the stone');
  if (e && e.final.value !== Math.round((e.final.base * e.final.mult * 0.6) / 5) * 5) fail('chip x0.6 not applied');
  // 3. overheated solder: plain silver band
  e = await play('overheat: plain silver band', 'dsample2', ['perfect', 'overheat', 'perfect'], { prefix: 'r3', fxAt: { solder: 0.35 } });
  if (!e || !e.results[1].overheat || e.results[1].p !== 0 || e.slump < 0.99) fail('solder did not overheat');
  // 4. halo: sapphire centre + 12 diamond accents in 14k white gold -> two set stages
  const acc = Array.from({ length: 12 }, (_, k) => ({ id: 'tacc' + k, kind: 'diamond', carat: 0.02, color: 'G', clarity: 'VS2', cut: 'Very good', claimed: null, checked: {} }));
  const halo = { id: 'thalo', name: 'Sapphire halo', type: 'ring', metal: 'gold14w', profile: 'comfort', width: 2.2, setting: 'halo', finish: 'high', stones: { center: ['tsapph'], accent: acc.map((a) => a.id) }, engraving: '' };
  e = await play('halo: sapphire + 12 diamond accents', 'thalo', ['perfect', 'perfect', 'perfect', 52, 'perfect'], { prefix: 'r4', cardShot: 'r4_cards', fxAt: { set: 0.95 },
    inject: { metals: { gold14w: 5 }, stones: [{ id: 'tsapph', kind: 'sapphire', carat: 1.1, grade: 'AA', claimed: null, checked: {} }, ...acc], designs: [halo] } });
  if (!e || e.plan.stages.filter((s) => s.startsWith('Set')).length !== 2) fail('halo should have two set stages');
  // 5. pendant: bezel-set sapphire with 8 topaz accents, sterling
  const acc8 = acc.slice(0, 8).map((a) => ({ id: a.id + 'p', kind: 'topaz', carat: 0.03, grade: 'AA', claimed: null, checked: {} }));
  const pend = { id: 'tpend', name: 'Sapphire medallion', type: 'pendant', metal: 'silver925', profile: 'flat', width: 3, setting: 'bezel', finish: 'high', stones: { center: ['tsapph2'], accent: acc8.map((a) => a.id) }, engraving: '' };
  e = await play('pendant: bezel sapphire + 8 topaz', 'tpend', [], { prefix: 'r5', fxAt: { set: 1.0 },
    inject: { stones: [{ id: 'tsapph2', kind: 'sapphire', carat: 0.9, grade: 'AAA', claimed: null, checked: {} }, ...acc8], designs: [pend] } });
  if (!e || e.final.grade !== 'Masterwork') fail('pendant all-perfect did not grade Masterwork');

  console.log('\nconsole/page errors:', errs.length ? errs : 'none');
  console.log(problems.length ? 'FAILED:\n' + problems.join('\n') : 'ALL CHECKS PASSED');
  await b.close(); srv.kill();
  process.exit(problems.length || errs.length ? 1 : 0);
})();

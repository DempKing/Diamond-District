// Diamond District: workbench crafting rules. Pure logic: no DOM, no three.js, no timers.
// A saved design (shared/state.js) becomes a craft plan: stages, difficulty, bench hours, metal grams, base value.
// The renderer calls tick(dt) every frame, strike() on input and advance() when its stage animation is done.
// Scoring and grades are ported from the approved 2D design (dd/project/Workbench.dc.html).
import { METALS, GEMS, SETTINGS, stoneValue } from './shared/state.js';
import { skillWiden, train, bump, SKILLS, SKILL_NAMES } from './shared/progress.js';
import { benchHours, toolWiden } from './shared/fittings.js';

// The 2D design's four stage types, at difficulty 1. Speeds are marker units (0..100) per second.
// type 'bar': the marker sweeps back and forth. type 'gauge': it only rises; reaching 100 is a botch.
export const STAGE_BASE = {
  shape: { hits: 3, label: 'Shape', title: 'Shape the band', verb: 'Hammer!', meter: 'Hammer swing', type: 'bar', speed: 85, zone: [36, 64], perfect: [46, 54],
    how: 'Three blows. Strike as the marker crosses the gold. It moves after every blow.' },
  solder: { hits: 1, label: 'Solder', title: 'Solder the joint', verb: 'Pull the torch', meter: 'Temperature', type: 'gauge', speed: 34, zone: [62, 80], perfect: [69, 74],
    how: 'The heat only rises. Pull the torch when the solder flows. Wait too long and the joint melts.' },
  set: { hits: 2, label: 'Set stone', title: 'Set the stone', verb: 'Press the prongs', meter: 'Prong pressure', type: 'bar', speed: 85 /* same marker speed as shaping */, zone: [42, 58], perfect: [48, 52],
    how: 'Press both sides. One slip is forgiven, two will chip the stone.' },
  polish: { hits: 2, label: 'Polish', title: 'Polish', verb: 'Lift off the wheel', meter: 'Polishing wheel', type: 'bar', speed: 70, zone: [28, 72], perfect: [44, 56],
    how: 'Two passes on the wheel. Lift off in the gold each time.' }
};

// [minimum quality, name, value multiplier]
export const GRADES = [[0.9, 'Masterwork', 1.6], [0.7, 'Fine', 1.25], [0.45, 'Standard', 1], [0, 'Rough', 0.6]];
export const PTS = ['Botched', 'Rough', 'Clean', 'Perfect'];
export const CHIP_MULT = 0.6;
export const BENCH_HOURS = 8; // per night
export const GROUPS = ['center', 'side', 'accent'];
const GROUP_LABEL = { center: 'Set centre', side: 'Set sides', accent: 'Set accents' };
const GROUP_DIFF = { center: 1, side: 1.1, accent: 1.2 };
// metal volume (cm3) of each piece type, and densities (g/cm3), for metal grams
const VOLUME = { ring: 0.2, pendant: 0.3, earrings: 0.22, bracelet: 1.0, necklace: 0.8 };
const DENSITY = { silver925: 10.4, gold14y: 13.1, gold14w: 13.1, gold14r: 13.1, gold18y: 15.6, gold18r: 15.4, gold24y: 19.3, platinum: 21.4 };
const FINISH = { high: 1, brushed: 0.8, hammered: 0.9 };
export const LABOR_PER_HOUR = 60; // the design premium: skilled bench time

export const round5 = (v) => Math.round(v / 5) * 5;

/** Copy of a base stage with its zones narrowed and marker sped up by difficulty factor f (1 = the 2D design). */
export function scaleStage(base, f) {
  const c = (base.zone[0] + base.zone[1]) / 2, h = (base.zone[1] - base.zone[0]) / 2 / f;
  const pc = (base.perfect[0] + base.perfect[1]) / 2, ph = Math.max(1.5, (base.perfect[1] - base.perfect[0]) / 2 / f);
  const r1 = (x) => Math.round(x * 10) / 10;
  return { ...base, f: r1(f), zone: [r1(c - h), r1(Math.min(base.type === 'gauge' ? 96 : 100, c + h))], perfect: [r1(pc - ph), r1(pc + ph)], speed: r1(base.speed * f ** (base.type === 'gauge' ? 0.4 : 0.6)) };
}

/** The same stage with its zones k times wider (bench skill and better tools). Difficulty and price stay as designed. */
export function widen(st, k) {
  if (k <= 1) return st;
  const r1 = (x) => Math.round(x * 10) / 10, grow = ([a, b], max) => { const c = (a + b) / 2, h = (b - a) / 2 * k; return [r1(c - h), r1(Math.min(max, c + h))]; };
  return { ...st, zone: grow(st.zone, st.type === 'gauge' ? 96 : 100), perfect: grow(st.perfect, 95) };
}
/** Accent stones a design takes out of a melee pack. */
export const accentsNeeded = (d) => d.accentCount || (SETTINGS[d.setting] || SETTINGS.none).slots.accent || 0;
/** Stones the design needs more of than its pack holds, or 0. */
export function packShort(design, state) {
  const p = designStones(design, state).accent.find((s) => s && s.melee), n = accentsNeeded(design);
  return p && p.count < n ? n - p.count : 0;
}

/** Swap a pattern's missing stones for the closest ones in stock, so a pattern can be made again.
 *  Returns a new `stones` record, or null when something has no match. */
export function refill(design, state) {
  const want = design.stones || {}, taken = new Set(Object.values(want).flat().filter((id) => stoneById(state, id))), specs = design.stoneSpecs || {}, out = {};
  for (const g of GROUPS) out[g] = (want[g] || []).map((id) => {
    if (stoneById(state, id)) return id;
    const spec = specs[id], kind = spec?.kind || (design.stoneKinds || [])[0];
    const pool = state.stones.filter((s) => !taken.has(s.id) && !s.uncut && !s.away && !!s.melee === (g === 'accent') && (g === 'accent' || !kind || ((s.revealed !== true && !Object.keys(s.checked || {}).length && s.claimed) || s.kind) === kind) && (g !== 'accent' || s.count >= accentsNeeded(design)));
    if (!pool.length) return null;
    const best = spec ? pool.reduce((a, s) => (Math.abs(s.carat - spec.carat) < Math.abs(a.carat - spec.carat) ? s : a)) : pool[0];
    taken.add(best.id); return best.id;
  });
  return Object.values(out).flat().includes(null) ? null : out;
}

const stoneById = (state, id) => state.stones.find((s) => s.id === id);
/** The design's stones grouped and resolved against the inventory: { center: [stone|null], side: [...], accent: [...] } */
export function designStones(design, state) {
  const out = {};
  GROUPS.forEach((g) => { out[g] = ((design.stones || {})[g] || []).map((id) => stoneById(state, id) || null); });
  return out;
}

/** Turn a design into a craft plan. */
export function planCraft(design, state) {
  const metal = METALS[design.metal], setting = SETTINGS[design.setting] || SETTINGS.none;
  const w = metal ? metal.workability : 1;
  const stones = designStones(design, state);
  const stages = [];
  stages.push({ key: 'shape', ...scaleStage(STAGE_BASE.shape, 1 + (1 - w) * 1.5) });
  stages.push({ key: 'solder', ...scaleStage(STAGE_BASE.solder, 1 + (1 - w)) });
  GROUPS.forEach((g) => {
    const n = stones[g].length;
    if (!n) return;
    // harder settings narrow the window but don't speed the marker up: prong pressure moves at the same pace as the other stages
    const st = { ...scaleStage(STAGE_BASE.set, setting.difficulty * GROUP_DIFF[g] * (1 + (1 - w) * 0.5)), speed: STAGE_BASE.set.speed };
    stages.push({ key: 'set', group: g, count: n, ...st, label: GROUP_LABEL[g] + (n > 1 ? ' ×' + n : ''), title: GROUP_LABEL[g] + (n > 1 ? ' (' + n + ' stones)' : '') });
  });
  stages.push({ key: 'polish', ...scaleStage(STAGE_BASE.polish, FINISH[design.finish] || 1) });
  const hours = stages.length;
  stages.forEach((x, i) => { stages[i] = widen(x, skillWiden(state, x.key) * toolWiden(state, x.key)); });
  const vol = (VOLUME[design.type] || 0.2) * (design.type === 'ring' ? (design.width || 3) / 3 : 1) + (setting.slots.center ? 0.03 : 0);
  const metalGrams = Math.round(vol * (DENSITY[design.metal] || 13) * 10) / 10;
  const allStones = GROUPS.flatMap((g) => stones[g]);
  const used = accentsNeeded(design);
  const stoneVal = allStones.reduce((a, s) => a + (!s ? 0 : s.melee ? stoneValue({ ...s, count: Math.min(s.count, used || s.count) }) : stoneValue(s)), 0); // a pack only counts for the stones it gives up
  const price = (state.prices && state.prices[design.metal]) ?? (metal ? metal.perGram : 0);
  const metalVal = Math.round(metalGrams * price);
  const diff = stages.reduce((a, s) => a + s.f, 0) / stages.length;
  const premium = round5(LABOR_PER_HOUR * hours * diff * (design.type === 'ring' ? 1 : 0.9) + (design.engraving ? 40 : 0));
  const baseValue = stoneVal + metalVal + premium;
  return { designId: design.id, stages, hours, metalGrams, baseValue, stoneValue: stoneVal, metalValue: metalVal, premium, difficulty: Math.round(diff * 100) / 100, stones };
}

/** Quality 0..1 from stage results [{p}], and the grade it earns. */
export function scoreAt(stage, at) {
  if (stage.type === 'gauge' && at >= 100) return 0;
  if (at >= stage.perfect[0] && at <= stage.perfect[1]) return 3;
  if (at >= stage.zone[0] && at <= stage.zone[1]) return 2;
  if (at >= stage.zone[0] - 8 && at <= stage.zone[1] + 8) return 1;
  return 0;
}
export function quality(results) { return results.length ? results.reduce((a, x) => a + (x.pts ?? x.p), 0) / (3 * results.length) : 0; }
export function gradeFor(q) { const g = GRADES.find((x) => q >= x[0]); return { name: g[1], mult: g[2] }; }

/** Final value: base value x craftsmanship grade, x 0.6 if a stone chipped. */
export function appraise(plan, results) {
  const q = quality(results), g = gradeFor(q);
  const chipped = results.some((x) => x.key === 'set' && x.p === 0);
  return { q, grade: g.name, mult: g.mult, chipped, base: plan.baseValue, value: round5(plan.baseValue * g.mult * (chipped ? CHIP_MULT : 1)) };
}

export const SAMPLE_DESIGNS = (state) => {
  const garnet = state.stones.find((s) => s.kind === 'garnet');
  return [
    { id: 'dsample1', name: 'Garnet solitaire', type: 'ring', metal: 'gold14y', profile: 'comfort', width: 2.5, setting: 'solitaire4', finish: 'high', stones: { center: garnet ? [garnet.id] : [] }, engraving: '' },
    { id: 'dsample2', name: 'Plain silver band', type: 'ring', metal: 'silver925', profile: 'flat', width: 4, setting: 'none', finish: 'high', stones: {}, engraving: '' },
    { id: 'dsample3', name: 'Sterling pendant', type: 'pendant', metal: 'silver925', profile: 'flat', width: 3, setting: 'none', finish: 'hammered', stones: {}, engraving: '' }
  ];
};

export class BenchGame {
  /** state: the shared save (shared/state.js load()); persist(state) saves it. */
  constructor(state, persist = () => {}) { this.persist = persist; this.attach(state); }

  attach(state) {
    this.s = state;
    // small additive field on the shared save: tonight's bench hours and whether samples were seeded
    state.bench ??= { day: state.day, used: 0, seeded: false };
    if (state.bench.day !== state.day) Object.assign(state.bench, { day: state.day, used: 0 });
    if (!state.bench.seeded && !state.designs.length) { state.designs.push(...SAMPLE_DESIGNS(state)); }
    if (!state.bench.seeded) { state.bench.seeded = true; this.persist(state); }
    this.run = { phase: 'pick', designId: null, commissionId: null, plan: null, stage: 0, pos: 0, dir: 1, results: [], hits: [], streak: 0, shift: 0, pausing: false, last: null, final: null, log: 'Open the pattern book and pick a pattern.' };
  }

  hoursMax() { return benchHours(this.s); }
  hoursLeft() { return this.hoursMax() - this.s.bench.used; }
  designs() { return this.s.designs; }
  design(id = this.run.designId) { return this.s.designs.find((d) => d.id === id); }
  plan(id) { const d = this.design(id); return d ? planCraft(d, this.s) : null; }
  /** The stage being worked on. Its gold moves (`shift`) after each blow, and three perfects in a row make it a tenth wider. */
  stage() {
    const r = this.run; if (!r.plan) return null;
    const st = r.plan.stages[Math.min(r.stage, r.plan.stages.length - 1)], w = r.streak >= 3 ? widen(st, 1.1) : st;
    return r.shift ? { ...w, zone: w.zone.map((v) => v + r.shift), perfect: w.perfect.map((v) => v + r.shift) } : w;
  }
  stageKey() { const st = this.stage(); return st ? st.key : null; }

  /** Can design `id` be crafted now? {ok, reason, plan} */
  check(id) {
    const d = this.design(id);
    if (!d) return { ok: false, reason: 'Unknown design' };
    const plan = planCraft(d, this.s);
    if (!METALS[d.metal]) return { ok: false, reason: 'Unknown metal', plan };
    const have = this.s.metals[d.metal] || 0;
    if (have < plan.metalGrams) return { ok: false, reason: `Need ${plan.metalGrams} g ${METALS[d.metal].name.toLowerCase()} (have ${have} g)`, plan };
    const missing = GROUPS.flatMap((g) => plan.stones[g]).filter((s) => !s).length;
    if (missing) return { ok: false, reason: missing === 1 ? 'A stone is no longer in stock' : missing + ' stones are no longer in stock', plan };
    const all = GROUPS.flatMap((g) => plan.stones[g]);
    if (all.some((s) => s.uncut)) return { ok: false, reason: 'A stone is still uncut. Send it to a cutter first', plan };
    if (all.some((s) => s.away)) return { ok: false, reason: 'A stone is out at the cutter or the lab', plan };
    const few = packShort(d, this.s); if (few) return { ok: false, reason: `The pack is ${few} accent stone${few === 1 ? '' : 's'} short`, plan };
    if (plan.hours > this.hoursLeft()) return { ok: false, reason: 'Not enough bench time tonight', plan };
    return { ok: true, reason: 'Ready', plan };
  }

  /** Book the bench hours and start stage 0. Materials are consumed when the piece is finished.
   *  commissionId: make it for that open order (the piece is set aside for the client instead of going in the case). */
  start(id, commissionId = null) {
    const r = this.run;
    if (r.phase === 'run') return false;
    const c = this.check(id);
    if (!c.ok) { r.log = c.reason + '.'; return false; }
    this.s.bench.used += c.plan.hours; this.persist(this.s);
    const d = this.design(id), forId = commissionId || d.commissionId || null;
    const order = forId && (this.s.commissions || []).find((x) => x.id === forId && (!x.status || x.status === 'open'));
    Object.assign(r, { phase: 'run', designId: id, commissionId: order ? order.id : null, plan: c.plan, stage: 0, pos: 0, dir: 1, results: [], hits: [], streak: 0, shift: 0, pausing: false, last: null, final: null, log: 'Steady hands.' });
    return true;
  }

  /** Advance the marker by dt seconds. Returns a result if the gauge boiled over this tick. */
  tick(dt) {
    const r = this.run;
    if (r.phase !== 'run' || r.pausing) return null;
    const st = this.stage();
    if (st.type === 'gauge') {
      r.pos += st.speed * dt;
      if (r.pos >= 100) { r.pos = 100; return this.strike(100); }
    } else {
      r.pos += r.dir * st.speed * dt;
      if (r.pos >= 100) { r.pos = 200 - r.pos; r.dir = -1; } else if (r.pos <= 0) { r.pos = -r.pos; r.dir = 1; }
    }
    return null;
  }

  /** One blow at `at` (defaults to the live marker). Most stages take several; until the last one it returns { partial: true }
   *  and the gold moves somewhere else. The last blow gives the stage's result and pauses until advance(). */
  strike(at = this.run.pos) {
    const r = this.run;
    if (r.phase !== 'run' || r.pausing) return null;
    const st = this.stage();
    const hit = scoreAt(st, at), total = st.hits || 1;
    r.hits = [...r.hits, hit]; r.streak = hit === 3 ? r.streak + 1 : 0;
    if (hit === 3) bump(this.s, 'perfects');
    if (r.hits.length < total) {
      const half = (st.zone[1] - st.zone[0]) / 2, c = (st.zone[0] + st.zone[1]) / 2 - r.shift; // keep the whole gold zone on the strip
      const room = Math.max(0, Math.min(30, c - half - 6, 94 - half - c)); r.shift = Math.round((this.rnd() * 2 - 1) * room * 10) / 10;
      r.log = PTS[hit] + '. ' + (total - r.hits.length) + ' to go.';
      return { partial: true, key: st.key, p: hit, at, n: r.hits.length, total, label: PTS[hit], streak: r.streak };
    }
    const pts = Math.round(r.hits.reduce((a, x) => a + x, 0) / total * 100) / 100, p = Math.round(pts);
    const res = { hits: r.hits, pts, streak: r.streak, key: st.key, group: st.group || null, p, at, label: PTS[p], overheat: st.key === 'solder' && at >= 100, cold: st.key === 'solder' && p <= 1 && at < st.zone[0], chipped: st.key === 'set' && p === 0 };
    Object.assign(r, { pos: at, results: [...r.results, res], pausing: true, last: res });
    r.log = res.overheat ? 'Too hot: the joint melted. Botched.' : res.chipped ? 'The pusher slipped and chipped a stone. Botched.' : st.label + ': ' + PTS[p] + '.';
    return res;
  }

  rnd() { return Math.random(); }

  /** After the stage animation: next stage, or finish the piece. Returns 'stage' or 'done'. */
  advance() {
    const r = this.run, s = this.s;
    if (r.phase !== 'run' || !r.pausing) return null;
    if (r.results.length < r.plan.stages.length) { Object.assign(r, { stage: r.stage + 1, pos: 0, dir: 1, hits: [], shift: 0, pausing: false }); return 'stage'; }
    const a = appraise(r.plan, r.results), d = this.design();
    // note the stone kinds before the stones leave stock (the counter matches pieces to orders by them)
    const kinds = [...new Set(GROUPS.flatMap((g) => r.plan.stones[g]).filter(Boolean).map((x) => (x.revealed !== true && !Object.keys(x.checked || {}).length && x.claimed) || x.kind))];
    // consume the metal and the stones, put the piece in the display case (or set it aside for its commission)
    s.metals[d.metal] = Math.round(((s.metals[d.metal] || 0) - r.plan.metalGrams) * 10) / 10;
    const used = new Set(GROUPS.flatMap((g) => (d.stones || {})[g] || []));
    const need = accentsNeeded(d), specs = {}, parts = []; // remember what went in: patterns can be refilled, pieces taken apart
    s.stones = s.stones.filter((x) => {
      if (!used.has(x.id)) return true;
      specs[x.id] = { kind: (x.revealed !== true && !Object.keys(x.checked || {}).length && x.claimed) || x.kind, carat: x.carat };
      if (!x.melee) { parts.push(x); return false; }
      const n = Math.min(x.count, need || x.count); parts.push({ ...x, id: x.id + 'x' + Math.floor(Math.random() * 1e6), count: n, carat: Math.round(n * x.caratEach * 1000) / 1000 });
      x.count -= n; x.carat = Math.round(x.count * x.caratEach * 1000) / 1000; return x.count > 0; // what's left stays in the pack
    });
    d.stoneSpecs = { ...(d.stoneSpecs || {}), ...specs }; d.stoneKinds = kinds; d.made = (d.made || 0) + 1;
    const learned = r.results.map((x) => { const lv = train(s, x.key, x.pts ?? x.p); return lv && `${SKILLS[x.key]}: ${SKILL_NAMES[lv]}`; }).filter(Boolean);
    bump(s, 'crafted'); if (a.grade === 'Masterwork') bump(s, 'masterworks');
    const piece = { id: 'p' + Math.random().toString(36).slice(2, 8), designId: d.id, name: d.name, type: d.type, metal: d.metal, stoneKinds: kinds, grade: a.grade, chipped: a.chipped, value: a.value, status: 'case', day: s.day, tags: d.est?.tags || [], parts: { metal: d.metal, grams: r.plan.metalGrams, stones: a.chipped ? [] : parts } };
    if (r.commissionId) { piece.status = 'commission'; piece.commissionId = r.commissionId; }
    s.pieces.push(piece);
    (s.log ||= []).push(`Bench: ${a.grade} ${d.name} ($${a.value})${a.chipped ? ', chipped' : ''}.`);
    this.persist(s);
    Object.assign(r, { phase: 'done', pausing: false, final: { ...a, piece, learned }, log: 'Finished: ' + a.grade.toLowerCase() + (a.chipped ? ', but a stone is chipped' : '') + '.' });
    return 'done';
  }

  /** Back to picking after a finished piece. */
  next() { const r = this.run; if (r.phase === 'run') return; Object.assign(r, { phase: 'pick', designId: null, commissionId: null, plan: null, results: [], stage: 0, pos: 0, final: null, last: null, log: 'Pick the next design.' }); }

  caseValue() { return this.s.pieces.filter((p) => p.status === 'case').reduce((t, p) => t + p.value, 0); }
}

export { METALS, GEMS, SETTINGS };

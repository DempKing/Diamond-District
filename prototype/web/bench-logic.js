// Diamond District: workbench crafting rules. Pure logic: no DOM, no three.js, no timers.
// A saved design (shared/state.js) becomes a craft plan: stages, difficulty, bench hours, metal grams, base value.
// The renderer calls tick(dt) every frame, strike() on input and advance() when its stage animation is done.
// Scoring and grades are ported from the approved 2D design (dd/project/Workbench.dc.html).
import { METALS, GEMS, SETTINGS, stoneValue } from './shared/state.js';

// The 2D design's four stage types, at difficulty 1. Speeds are marker units (0..100) per second.
// type 'bar': the marker sweeps back and forth. type 'gauge': it only rises; reaching 100 is a botch.
export const STAGE_BASE = {
  shape: { label: 'Shape', title: 'Shape the band', verb: 'Hammer!', meter: 'Hammer swing', type: 'bar', speed: 85, zone: [36, 64], perfect: [46, 54],
    how: 'Strike when the marker crosses the gold. The bright centre is a perfect blow.' },
  solder: { label: 'Solder', title: 'Solder the joint', verb: 'Pull the torch', meter: 'Temperature', type: 'gauge', speed: 34, zone: [62, 80], perfect: [69, 74],
    how: 'The heat only rises. Pull the torch when the solder flows. Wait too long and the joint melts.' },
  set: { label: 'Set stone', title: 'Set the stone', verb: 'Press the prongs', meter: 'Prong pressure', type: 'bar', speed: 85 /* same marker speed as shaping */, zone: [42, 58], perfect: [48, 52],
    how: 'Small window: wait for the gold. Miss badly and you chip the stone.' },
  polish: { label: 'Polish', title: 'Polish', verb: 'Lift off the wheel', meter: 'Polishing wheel', type: 'bar', speed: 70, zone: [28, 72], perfect: [44, 56],
    how: 'Lift off at the right moment for the finish you designed.' }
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
const DENSITY = { silver925: 10.4, gold14y: 13.1, gold14w: 13.1, gold14r: 13.1, gold18y: 15.6, gold24y: 19.3, platinum: 21.4 };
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
  const vol = (VOLUME[design.type] || 0.2) * (design.type === 'ring' ? (design.width || 3) / 3 : 1) + (setting.slots.center ? 0.03 : 0);
  const metalGrams = Math.round(vol * (DENSITY[design.metal] || 13) * 10) / 10;
  const allStones = GROUPS.flatMap((g) => stones[g]);
  const stoneVal = allStones.reduce((a, s) => a + (s ? stoneValue(s) : 0), 0);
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
export function quality(results) { return results.length ? results.reduce((a, x) => a + x.p, 0) / (3 * results.length) : 0; }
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
    this.run = { phase: 'pick', designId: null, commissionId: null, plan: null, stage: 0, pos: 0, dir: 1, results: [], pausing: false, last: null, final: null, log: 'Open the pattern book and pick a pattern.' };
  }

  hoursLeft() { return BENCH_HOURS - this.s.bench.used; }
  designs() { return this.s.designs; }
  design(id = this.run.designId) { return this.s.designs.find((d) => d.id === id); }
  plan(id) { const d = this.design(id); return d ? planCraft(d, this.s) : null; }
  stage() { const r = this.run; return r.plan ? r.plan.stages[Math.min(r.stage, r.plan.stages.length - 1)] : null; }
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
    Object.assign(r, { phase: 'run', designId: id, commissionId: order ? order.id : null, plan: c.plan, stage: 0, pos: 0, dir: 1, results: [], pausing: false, last: null, final: null, log: 'Steady hands.' });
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

  /** Score the current stage at `at` (defaults to the live marker). Pauses until advance(). */
  strike(at = this.run.pos) {
    const r = this.run;
    if (r.phase !== 'run' || r.pausing) return null;
    const st = this.stage();
    const p = scoreAt(st, at);
    const res = { key: st.key, group: st.group || null, p, at, label: PTS[p], overheat: st.key === 'solder' && at >= 100, cold: st.key === 'solder' && p <= 1 && at < st.zone[0], chipped: st.key === 'set' && p === 0 };
    Object.assign(r, { pos: at, results: [...r.results, res], pausing: true, last: res });
    r.log = res.overheat ? 'Too hot: the joint melted. Botched.' : res.chipped ? 'The pusher slipped and chipped a stone. Botched.' : st.label + ': ' + PTS[p] + '.';
    return res;
  }

  /** After the stage animation: next stage, or finish the piece. Returns 'stage' or 'done'. */
  advance() {
    const r = this.run, s = this.s;
    if (r.phase !== 'run' || !r.pausing) return null;
    if (r.results.length < r.plan.stages.length) { Object.assign(r, { stage: r.stage + 1, pos: 0, dir: 1, pausing: false }); return 'stage'; }
    const a = appraise(r.plan, r.results), d = this.design();
    // note the stone kinds before the stones leave stock (the counter matches pieces to orders by them)
    const kinds = [...new Set(GROUPS.flatMap((g) => r.plan.stones[g]).filter(Boolean).map((x) => (x.revealed !== true && !Object.keys(x.checked || {}).length && x.claimed) || x.kind))];
    // consume the metal and the stones, put the piece in the display case (or set it aside for its commission)
    s.metals[d.metal] = Math.round(((s.metals[d.metal] || 0) - r.plan.metalGrams) * 10) / 10;
    const used = new Set(GROUPS.flatMap((g) => (d.stones || {})[g] || []));
    s.stones = s.stones.filter((x) => !used.has(x.id));
    const piece = { id: 'p' + Math.random().toString(36).slice(2, 8), designId: d.id, name: d.name, type: d.type, metal: d.metal, stoneKinds: kinds, grade: a.grade, chipped: a.chipped, value: a.value, status: 'case', day: s.day };
    if (r.commissionId) { piece.status = 'commission'; piece.commissionId = r.commissionId; }
    s.pieces.push(piece);
    (s.log ||= []).push(`Bench: ${a.grade} ${d.name} ($${a.value})${a.chipped ? ', chipped' : ''}.`);
    this.persist(s);
    Object.assign(r, { phase: 'done', pausing: false, final: { ...a, piece }, log: 'Finished: ' + a.grade.toLowerCase() + (a.chipped ? ', but a stone is chipped' : '') + '.' });
    return 'done';
  }

  /** Back to picking after a finished piece. */
  next() { const r = this.run; if (r.phase === 'run') return; Object.assign(r, { phase: 'pick', designId: null, commissionId: null, plan: null, results: [], stage: 0, pos: 0, final: null, last: null, log: 'Pick the next design.' }); }

  caseValue() { return this.s.pieces.filter((p) => p.status === 'case').reduce((t, p) => t + p.value, 0); }
}

export { METALS, GEMS, SETTINGS };

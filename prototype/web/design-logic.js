// Diamond District: design studio rules. Pure logic: no DOM, no three.js.
// A design (see shared/state.js `designs`) -> stone sizes, slot rules, accent counts, a craft estimate, style tags and warnings.
// The 3D generator (design.js) reads the same dimensions so what you see is what the numbers describe.
import { METALS, GEMS, SETTINGS, stoneValue } from './shared/state.js';

// ---------- catalogue for the studio ----------
export const PROFILES = { flat: { name: 'Flat', k: 0.93 }, comfort: { name: 'Comfort', k: 0.8 }, knife: { name: 'Knife-edge', k: 0.62 }, twisted: { name: 'Twisted', k: 0.785 } };
export const FINISHES = { high: { name: 'High polish' }, brushed: { name: 'Brushed' }, hammered: { name: 'Hammered' } }; // keys match bench-logic FINISH
export const CUTS = { round: { name: 'Round', ratio: 1 }, oval: { name: 'Oval', ratio: 1.38 }, emerald: { name: 'Emerald', ratio: 1.42 }, pear: { name: 'Pear', ratio: 1.55 }, cushion: { name: 'Cushion', ratio: 1.05 }, cabochon: { name: 'Cabochon', ratio: 1.2 } };
export const CHAINS = { cable: { name: 'Cable', perMm: 0.42 }, rope: { name: 'Rope', perMm: 0.85 }, box: { name: 'Box', perMm: 0.6 } }; // metal mm3 per mm of chain
export const LENGTHS = [16, 18, 20]; // inches
export const GRADE_MULT = [['Rough', 0.6], ['Standard', 1], ['Fine', 1.25], ['Masterwork', 1.6]];
export const DENSITY = { silver925: 10.4, gold14y: 13.1, gold14w: 13.1, gold14r: 13.1, gold18y: 15.6, gold18r: 15.4, gold24y: 19.3, platinum: 21.4 }; // g/cm3
export const GEM_DENSITY = { diamond: 3.52, sapphire: 4.0, ruby: 4.0, emerald: 2.72, garnet: 3.95, amethyst: 2.65, topaz: 3.53, pearl: 2.7, cz: 5.7, moissanite: 3.21, glassRuby: 3.9 };
export const TAGS = ['classic', 'bold', 'vintage', 'minimal', 'statement'];

/** Which settings make sense for each piece type (bracelet depends on tennis / bangle). */
export function settingsFor(d) {
  switch (d.type) {
    case 'ring': return ['solitaire4', 'solitaire6', 'bezel', 'halo', 'threeStone', 'pave', 'channel', 'none'];
    case 'pendant': return ['solitaire4', 'solitaire6', 'bezel', 'halo', 'threeStone', 'pave', 'channel', 'none'];
    case 'earrings': return ['solitaire4', 'solitaire6', 'bezel', 'halo', 'none'];
    case 'bracelet': return d.bracelet === 'tennis' ? ['solitaire4', 'bezel'] : ['none', 'solitaire4', 'solitaire6', 'bezel', 'halo', 'threeStone', 'pave', 'channel'];
    case 'necklace': return ['none', 'solitaire4', 'solitaire6', 'bezel', 'halo', 'threeStone'];
  }
  return ['none'];
}

export function defaultDesign() {
  return { id: null, name: 'Untitled piece', autoName: true, type: 'ring', metal: 'gold14y', profile: 'comfort', width: 2.4, thickness: 1.7, size: 7, setting: 'solitaire4', cut: 'round',
    finish: 'high', stones: { center: [], side: [], accent: [] }, engraving: '', style: 'stud', bracelet: 'tennis', chain: 'cable', length: 18 };
}
const SETTING_WORD = { solitaire4: 'Solitaire', solitaire6: 'Solitaire', bezel: 'Bezel', halo: 'Halo', threeStone: 'Three-Stone', pave: 'Pavé', channel: 'Channel', none: '' };
const PIECE_WORD = { ring: 'Ring', pendant: 'Pendant', earrings: 'Earrings', bracelet: 'Bracelet', necklace: 'Necklace' };
/** A name from the metal, the main stone and the piece, e.g. "18k Rose Gold Sapphire Halo Ring" or "Sterling Silver Pendant".
 *  The studio uses it until the player types a name of their own (design.autoName). */
export function autoName(d, state) {
  const metal = (METALS[d.metal]?.name || '').replace(/\b(yellow|white|rose|fine|gold|silver)\b/g, (w) => w[0].toUpperCase() + w.slice(1)).replace(/^(\d+k) Fine Gold/, '$1 Gold');
  const first = (g) => ((d.stones || {})[g] || []).map((id) => stoneById(state, id)).find(Boolean);
  const st = first('center') || first('side') || first('accent');
  const gem = st ? (GEMS[believedKind(st)]?.name || '').replace('Blue topaz', 'Blue Topaz').replace('Cubic zirconia', 'CZ').replace('Glass-filled ruby', 'Ruby') : '';
  const set = st ? SETTING_WORD[d.setting] || '' : '';
  const join = (...w) => w.filter(Boolean).join(' ');
  const piece = PIECE_WORD[d.type] || '';
  // drop the setting word, then the gold colour, until the name fits the 32-character name box
  return [join(metal, gem, set, piece), join(metal, gem, piece), join(metal.replace(/ (Yellow|White|Rose) Gold/, ' Gold'), gem, piece)].find((n) => n.length <= 32) || join(gem || metal, piece);
}
/** Fill in anything an older or partial design is missing, and drop settings that don't fit the piece. */
export function normalize(d) {
  const n = { ...defaultDesign(), ...d, stones: { center: [], side: [], accent: [], ...(d.stones || {}) } };
  n.autoName = d.autoName ?? (!d.name || d.name === 'Untitled piece'); // older saves keep the names they were given
  if (!settingsFor(n).includes(n.setting)) n.setting = settingsFor(n)[0];
  if (!CUTS[n.cut]) n.cut = 'round';
  if (!FINISHES[n.finish]) n.finish = n.finish === 'polish' ? 'high' : 'high';
  n.width = clamp(+n.width || 2.4, 1.5, 8); n.thickness = clamp(+n.thickness || 1.7, 1.2, 2.6);
  return n;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = (v) => Math.round(v * 10) / 10;
export const round5 = (v) => Math.round(v / 5) * 5;

// ---------- stones ----------
export const stoneById = (state, id) => (state.stones || []).find((s) => s.id === id) || null;
export const verified = (s) => !!s && Object.keys(s.checked || {}).length > 0;
/** What the player believes the stone is (the seller's claim, until a bench check). */
export const believedKind = (s) => (verified(s) ? s.kind : s.claimed || s.kind);
export function stoneLabel(s) {
  const kind = believedKind(s), g = GEMS[kind] || { name: kind };
  const q = s.melee ? '' : kind === 'diamond' ? ' ' + [s.color, s.clarity].filter(Boolean).join(' ') : s.grade ? ' ' + s.grade : '';
  const body = s.melee ? `${g.name} melee ×${s.count} · ${s.caratEach} ct ea` : `${g.name} ${(+s.carat).toFixed(2)} ct${q}`;
  return body + (verified(s) ? '' : ' ?');
}
/** Girdle size (mm) of a stone. Round brilliant diamond: 6.5 mm x carat^(1/3); other gems scaled by density, other cuts keep the face area. */
export function stoneDims(carat, kind, cut) {
  const dens = GEM_DENSITY[kind] || 3.5;
  if (kind === 'pearl') { const v = (carat * 0.2) / dens; const dia = Math.cbrt((6 * v) / Math.PI) * 10; return { cut: 'pearl', w: dia, l: dia, crown: dia / 2, pav: dia / 2, d0: dia }; }
  const d0 = 6.5 * Math.cbrt(carat * (3.52 / dens));
  const c = CUTS[cut] || CUTS.round, k = cut === 'cabochon' ? 0.92 : cut === 'emerald' ? 0.9 : 1;
  const w = (d0 * k) / Math.sqrt(c.ratio), l = d0 * k * Math.sqrt(c.ratio);
  return { cut, w, l, d0, crown: w * (cut === 'cabochon' ? 0.45 : cut === 'emerald' ? 0.12 : 0.15), pav: w * (cut === 'cabochon' ? 0.02 : 0.43) };
}
export const meleeD = (pack) => (pack ? 6.5 * Math.cbrt(pack.caratEach * (3.52 / (GEM_DENSITY[pack.kind] || 3.5))) : 1.6);

/** Ring inner diameter (US size). */
export const ringInnerD = (size) => 11.63 + 0.8128 * size;
export const BANGLE = { a: 32, b: 27 }; // inner half-axes, mm

/** The stone slots this design offers. */
export function slotsFor(d) {
  const st = SETTINGS[d.setting] || SETTINGS.none, out = [];
  if (d.type === 'bracelet' && d.bracelet === 'tennis') return [{ key: 'accent', label: 'Line stones', count: 1, melee: true }];
  if (st.slots.center) out.push({ key: 'center', label: d.type === 'earrings' ? 'Centre stones (pair)' : 'Centre stone', count: d.type === 'earrings' ? 2 : 1, melee: false });
  if (st.slots.side) out.push({ key: 'side', label: 'Side stones', count: 2, melee: false });
  if (st.slots.accent) out.push({ key: 'accent', label: d.setting === 'halo' ? 'Halo melee' : d.setting === 'pave' ? 'Pavé melee' : 'Channel melee', count: 1, melee: true });
  return out;
}

/** Shared geometry layout: sizes and accent counts. design.js builds exactly this. */
export function layout(d, state) {
  d = normalize(d);
  const get = (g) => (d.stones[g] || []).map((id) => stoneById(state, id)).filter(Boolean);
  const center = get('center'), side = get('side'), pack = get('accent')[0] || null;
  const m = meleeD(pack);
  const cutFor = (s) => (believedKind(s) === 'pearl' || s.kind === 'pearl' ? 'pearl' : d.cut);
  const cdim = center[0] ? stoneDims(center[0].carat, center[0].kind, cutFor(center[0])) : null;
  const sdims = side.map((s) => stoneDims(s.carat, s.kind, s.kind === 'pearl' ? 'pearl' : 'round'));
  const ringR = ringInnerD(d.size) / 2;
  const isBand = d.type === 'ring' || (d.type === 'bracelet' && d.bracelet === 'bangle');
  const Rin = d.type === 'ring' ? ringR : BANGLE.b;
  const Rout = Rin + d.thickness;
  const prong = (w) => clamp(0.045 * w + 0.14, 0.2, 0.7); // same as design.js prongR
  let accent = 0, rows = 1;
  if (d.setting === 'halo') {
    // halo stones ride on the centre outline pushed out past the prongs (same rule as design.js)
    const off = prong(cdim ? cdim.w : 5) * 1.1 + 0.15 + m / 2;
    const a = (cdim ? cdim.l : 5) / 2 + off, b = (cdim ? cdim.w : 5) / 2 + off;
    const P = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
    accent = Math.max(8, Math.floor(P / (m + 0.12)));
  } else if (d.setting === 'pave') {
    if (isBand) { rows = d.width >= 2 * m + 0.9 ? 2 : 1; const arc = (d.type === 'ring' ? Math.PI * 0.85 : Math.PI * 0.6) * (Rout); accent = rows * Math.floor(arc / (m + 0.18)); }
    else { const R = 5.6; let n = 0; const p = m + 0.22; for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const x = (i + (j % 2) / 2) * p, y = j * p * 0.866; if (Math.hypot(x, y) <= R - m / 2) n++; } accent = n; }
  } else if (d.setting === 'channel') {
    accent = isBand ? Math.floor((d.type === 'ring' ? Math.PI * 0.55 : Math.PI * 0.45) * Rout / (m + 0.06)) : 7;
  } else if (d.type === 'bracelet' && d.bracelet === 'tennis') {
    accent = Math.floor(178 / (m + 0.75));
  }
  return { d, center, side, pack, m, cdim, sdims, Rin, Rout, isBand, accent, rows, prong };
}

// ---------- metal (my own estimate, used when bench-logic has no planCraft) ----------
/** Metal volume in mm3 from the layout. */
export function metalVolume(L) {
  const d = L.d, P = PROFILES[d.profile] || PROFILES.flat;
  let v = 0;
  const head = (dim) => {
    if (!dim) return 0;
    const pr = L.prong(dim.w), D = (dim.w + dim.l) / 2;
    if (d.setting === 'bezel') return Math.PI * D * (dim.pav * 0.6 + dim.crown * 0.4 + 0.6) * 0.65;
    const n = d.setting === 'solitaire6' ? 6 : 4;
    return n * Math.PI * pr * pr * (dim.pav + 1.6 + D * 0.35) + 2 * Math.PI * D * 0.38 * Math.PI * 0.09;
  };
  const centerHead = head(L.cdim) + (d.setting === 'halo' && L.cdim ? Math.PI * (Math.max(L.cdim.w, L.cdim.l) + 2 * L.m) * L.m * 0.9 : 0);
  const sideHeads = L.sdims.reduce((a, s) => a + head(s), 0);
  if (L.isBand) {
    const R = (L.Rin + L.Rout) / 2, per = d.type === 'ring' ? 2 * Math.PI * R : Math.PI * (3 * (34 + 29) - Math.sqrt((3 * 34 + 29) * (34 + 3 * 29)));
    v += per * d.width * d.thickness * P.k;
    if (d.setting === 'channel') v += L.accent * (L.m + 0.06) * L.m * 0.5 * 2 * 0.6;
    v += centerHead + sideHeads;
  } else if (d.type === 'pendant' || d.type === 'necklace') {
    const len = (d.length || 18) * 25.4;
    v += len * (CHAINS[d.chain] || CHAINS.cable).perMm;
    if (d.setting === 'none' && d.type === 'pendant') v += Math.PI * 49 * 1.2;
    if (d.setting === 'pave') v += Math.PI * 36 * 1.6;
    if (d.setting === 'channel') v += 3.6 * (L.accent * (L.m + 0.06) + 2) * 1.6;
    v += centerHead + sideHeads + (d.type === 'pendant' ? 9 : 4);
  } else if (d.type === 'earrings') {
    const one = (d.setting === 'none' ? 4 / 3 * Math.PI * 8 : centerHead) + (d.style === 'drop' ? Math.PI * 0.16 * 34 + 3 : Math.PI * 0.16 * 11 + 22);
    v += 2 * one;
  } else if (d.type === 'bracelet') { // tennis
    const dim = { w: L.m, l: L.m, pav: L.m * 0.43, crown: L.m * 0.15 };
    v += L.accent * (head(dim) + (L.m + 0.75) * 0.9 * 0.5) + 40;
  }
  return v;
}

// ---------- tags ----------
export function styleTags(L) {
  const d = L.d, s = {};
  TAGS.forEach((t) => { s[t] = 0; });
  const ct = L.center[0] ? L.center[0].carat : 0, totalCt = L.center.reduce((a, x) => a + x.carat, 0) + L.side.reduce((a, x) => a + x.carat, 0) + (L.pack ? L.accent * L.pack.caratEach : 0);
  if (['solitaire4', 'solitaire6', 'threeStone', 'channel'].includes(d.setting)) s.classic += 2;
  if (d.setting === 'pave') { s.classic += 1; s.statement += 1; s.bold += 1; }
  if (['round', 'oval', 'emerald'].includes(d.cut) && L.center.length) s.classic += 1;
  if (d.finish === 'high' && ['flat', 'comfort'].includes(d.profile)) s.classic += 1;
  if (['gold14w', 'platinum'].includes(d.metal)) s.classic += 0.5;
  if (d.width >= 4.5 && L.isBand) s.bold += 2;
  if (ct >= 1.8) s.bold += 1.5;
  if (d.finish === 'hammered') s.bold += 1.5;
  if (d.metal === 'gold24y' || d.profile === 'knife') s.bold += 1;
  if (d.chain === 'rope' && (d.type === 'necklace' || d.type === 'pendant')) s.bold += 1;
  if (d.metal === 'gold14r') s.vintage += 1.5;
  if (d.setting === 'halo') s.vintage += 1.5;
  if (['cushion', 'pear', 'emerald', 'cabochon'].includes(d.cut) && L.center.length) s.vintage += 1.5;
  if (d.profile === 'twisted') s.vintage += 2;
  if (d.engraving) s.vintage += 1;
  if (L.center.some((x) => x.kind === 'pearl' || x.kind === 'garnet')) s.vintage += 1;
  if (d.setting === 'none' || d.setting === 'bezel') s.minimal += 2;
  if (d.width <= 2.5 && L.isBand) s.minimal += 1;
  if (d.finish === 'brushed') s.minimal += 1.5;
  if (!L.side.length && !L.pack) s.minimal += 0.5;
  if (totalCt >= 2) s.statement += 2;
  if (d.setting === 'halo' && ct >= 0.9) s.statement += 2;
  if (d.type === 'bracelet' && d.bracelet === 'tennis') s.statement += 2;
  if (L.accent >= 24) s.statement += 1;
  if (d.type === 'necklace' && d.setting !== 'none') s.statement += 1;
  return TAGS.filter((t) => s[t] >= 2).sort((a, b) => s[b] - s[a]).slice(0, 3);
}

/** Craft estimate with the rules of DESIGN.md (fallback when bench-logic's planCraft isn't available). */
export function estimateCraft(d, state, L = layout(d, state)) {
  const metal = METALS[d.metal], w = metal ? metal.workability : 1, setting = SETTINGS[d.setting] || SETTINGS.none;
  const grams = r1((metalVolume(L) / 1000) * (DENSITY[d.metal] || 13) * 1.1);
  const stages = [{ key: 'shape' }, { key: 'solder' }];
  if (L.center.length) stages.push({ key: 'set', group: 'center', count: L.center.length });
  if (L.side.length) stages.push({ key: 'set', group: 'side', count: L.side.length });
  if (L.pack) stages.push({ key: 'set', group: 'accent', count: L.accent });
  stages.push({ key: 'polish' });
  const hours = r1((stages.length + L.accent * 0.06 + (d.profile === 'twisted' ? 1 : 0) + (d.engraving ? 0.5 : 0)) / Math.sqrt(w));
  const price = (state.prices && state.prices[d.metal]) ?? (metal ? metal.perGram : 0);
  const stoneVal = [...L.center, ...L.side].reduce((a, s) => a + stoneValue(s), 0) + (L.pack ? stoneValue({ ...L.pack, count: Math.min(L.accent, L.pack.count) }) : 0);
  const metalVal = Math.round(grams * price);
  const difficulty = r1(setting.difficulty * (1 + (1 - w)) * (1 + 0.1 * Math.log2(1 + L.accent / 8)));
  const premium = round5(60 * hours * difficulty + (d.engraving ? 40 : 0));
  return { stages, hours, metalGrams: grams, baseValue: stoneVal + metalVal + premium, stoneValue: stoneVal, metalValue: metalVal, premium, difficulty };
}

/** Everything the studio's readout shows. `planCraft` (bench-logic) is used for stages/hours/grams/value when given. */
export function planDesign(design, state, planCraft = null) {
  const d = normalize(design), L = layout(d, state);
  const forCraft = { ...d, accentCount: L.accent };
  let plan;
  try { plan = planCraft ? planCraft(forCraft, state) : null; } catch (e) { plan = null; }
  if (!plan) plan = estimateCraft(d, state, L);
  const metal = METALS[d.metal], have = (state.metals && state.metals[d.metal]) || 0;
  const price = (state.prices && state.prices[d.metal]) ?? (metal ? metal.perGram : 0);
  const metalCost = Math.round(plan.metalGrams * price);
  const stoneCost = plan.stoneValue ?? 0;
  // difficulty 1..5 hammers: plan difficulty ~0.6 (plain silver) .. ~2.5 (platinum pavé)
  const diff = plan.difficulty ?? 1;
  const hammers = clamp(Math.round(1 + (diff - 0.7) * 2.4 + (L.accent > 20 ? 0.5 : 0)), 1, 5);
  const values = GRADE_MULT.map(([g, k]) => ({ grade: g, value: round5(plan.baseValue * k) }));
  const warnings = [];
  const need = (msg, level = 'bad') => warnings.push({ level, text: msg });
  if (plan.metalGrams > have) need(`Need ${plan.metalGrams} g of ${metal.name.toLowerCase()}, you have ${r1(have)} g. Buy ${r1(plan.metalGrams - have)} g more.`);
  slotsFor(d).forEach((sl) => {
    const ids = (d.stones[sl.key] || []).filter(Boolean), found = ids.map((id) => stoneById(state, id)).filter(Boolean);
    if (found.length < ids.length) need('A chosen stone is no longer in your stock.');
    if (found.length < sl.count) need(sl.melee ? `${sl.label}: pick a melee pack.` : sl.count === 2 ? `${sl.label}: pick ${sl.count - found.length} more stone${sl.count - found.length > 1 ? 's' : ''}.` : `${sl.label}: pick a stone.`);
    if (sl.melee && found[0] && found[0].count < L.accent) need(`Needs ${L.accent} melee stones, the pack has ${found[0].count}.`);
    found.forEach((s) => { if (!verified(s)) need(`${stoneLabel(s).replace(/ \?$/, '')} isn't checked yet. It could be fake.`, 'warn'); });
  });
  if (d.type === 'earrings' && L.center.length === 2 && Math.abs(L.center[0].carat - L.center[1].carat) > 0.15 * L.center[0].carat) need('The earring stones don\'t match in size.', 'warn');
  if (d.type === 'earrings' && L.center.length === 2 && L.center[0].kind !== L.center[1].kind) need('The earring stones are different gems.', 'warn');
  if (L.side.length && L.center[0] && L.side.some((s) => s.carat > L.center[0].carat)) need('A side stone is bigger than the centre stone.', 'warn');
  if (d.setting === 'channel' && L.isBand && L.m > d.width - 0.6) need('The channel stones are wider than the band. Widen it.', 'warn');
  if (L.center.some((s) => s.kind === 'pearl') && ['solitaire4', 'solitaire6', 'halo', 'threeStone'].includes(d.setting)) need('Pearls sit on a peg cup, not prongs.', 'warn');
  if (d.type === 'earrings' && L.center[0] && L.center[0].carat > 2.5) need('Very heavy for an earring.', 'warn');
  const others = (state.designs || []).filter((x) => x.id !== d.id);
  [...L.center, ...L.side].forEach((s) => { const o = others.find((x) => Object.values(x.stones || {}).flat().includes(s.id)); if (o) need(`${stoneLabel(s).replace(/ \?$/, '')} is also in "${o.name}".`, 'warn'); });
  return {
    design: d, layout: L, plan, stages: plan.stages, hours: plan.hours, metalGrams: plan.metalGrams, metalHave: r1(have), metalName: metal.name,
    metalCost, stoneCost, materialCost: metalCost + stoneCost, baseValue: plan.baseValue, values, difficulty: diff, hammers,
    tags: styleTags(L), warnings, ok: !warnings.some((w) => w.level === 'bad'), accent: L.accent, source: planCraft ? 'bench' : 'studio'
  };
}

// ---------- who it's for ----------
/** Every tag a buyer might care about on this design: style, piece type, metal colour and stones (the counter works them out the same way). */
export function allTags(d, state, style = []) {
  const kinds = Object.values(d.stones || {}).flat().map((id) => stoneById(state, id)).filter(Boolean).map(believedKind), t = new Set([...style, d.type, ...kinds]);
  const fam = d.metal === 'platinum' ? 'platinum' : d.metal.startsWith('gold') ? (d.metal.endsWith('w') ? 'white' : d.metal.endsWith('r') ? 'rose' : 'gold') : 'silver';
  t.add(fam); if (fam === 'platinum') t.add('white');
  if (new Set(kinds).size >= 3 || kinds.includes('diamond')) t.add('flashy');
  if (!kinds.length) t.add('minimal');
  if (fam === 'gold' && d.type !== 'ring') t.add('bold');
  return [...t];
}
/** A design that can be made from what's in stock right now, leaning towards the tags in `want`. `keep` pins fields (an order's type and metal),
 *  `stone` asks for a kind of centre stone. Returns a design, or null when there's nothing to make one from. */
export function idea(state, planCraft, { want = [], keep = {}, stone = null, usable = () => true } = {}, r = Math.random) {
  const pick = (a) => a[Math.floor(r() * a.length)], loose = (state.stones || []).filter(usable);
  const metals = Object.keys(METALS).filter((k) => (state.metals?.[k] || 0) >= 1.5); let best = null, top = -1;
  if (!keep.metal && !metals.length) return null;
  for (let i = 0; i < 60; i++) {
    const d = normalize({ ...defaultDesign(), type: pick(['ring', 'pendant', 'earrings', 'bracelet', 'necklace']), metal: pick(metals.length ? metals : [keep.metal]), profile: pick(Object.keys(PROFILES)), width: Math.round((1.8 + r() * 3) * 10) / 10, cut: pick(Object.keys(CUTS)), finish: pick(Object.keys(FINISHES)),
      style: pick(['stud', 'drop']), bracelet: pick(['tennis', 'bangle']), chain: pick(Object.keys(CHAINS)), length: pick(LENGTHS), ...keep });
    d.setting = pick(settingsFor(d)); if (['pave', 'channel'].includes(d.setting)) d.profile = 'flat';
    const free = [...loose], take = (ok) => { const c = free.filter(ok); if (!c.length) return null; const s = pick(c); free.splice(free.indexOf(s), 1); return s.id; };
    d.stones = { center: [], side: [], accent: [] };
    for (const sl of slotsFor(d)) for (let k = 0; k < sl.count; k++) { const id = take((s) => !!s.melee === !!sl.melee && (sl.key !== 'center' || !stone || believedKind(s) === stone)); if (id) d.stones[sl.key].push(id); }
    if (stone && !d.stones.center.length) continue;
    const p = planDesign(d, state, planCraft); if (!p.ok) continue;
    const tags = allTags(d, state, p.tags), score = want.filter((t) => tags.includes(t)).length * 2 + r() * 1.5 + Math.min(1.5, p.baseValue / 1200);
    if (score > top) { top = score; best = d; }
  }
  return best;
}

// Counter scene game data + rules (no three.js here, so it can be unit-tested in node).
// Days 1-3 are scripted; from day 4 visitors are rolled from pools, seeded by the day number.
// Visitors only sell finished JEWELRY. Loose stones come from the mine (mine.html) or the terminal's certified stock,
// and metal from the terminal's bullion desk.
import { METALS, GEMS, stoneValue, describeStone, seeded, meleePack } from './shared/state.js';

export const CHARS = {
  rosa: { name: 'Rosa', expr: 'happy' }, // estate jewelry dealer, always honest
  tarrow: { name: 'Benny Tarrow', expr: 'proud' }, // rival pawnbroker, sometimes shady
  lou: { name: 'Big Lou', expr: 'neutral' }, // gold chain dealer
  hood: { name: 'Man in a hood', expr: 'shifty' }, // looks shady; stolen goods only some days (see troubled())
  priya: { name: 'Priya', expr: 'happy' },
  gerald: { name: 'Gerald', expr: 'surprised' },
  mei: { name: 'Mei', expr: 'annoyed' },
  lindqvist: { name: 'Mrs. Lindqvist', expr: 'neutral' },
  okafor: { name: 'Mr. Okafor', expr: 'neutral' },
  baptiste: { name: 'Mme. Baptiste', expr: 'proud' },
  mateo: { name: 'Mateo', expr: 'nervous' },
  jayden: { name: 'Jayden', expr: 'proud' },
};

// Which tool exposes which lie. Every lie has at least one tell a specific tool catches.
export const CATCH = { misgrade: ['loupe'], cz: ['loupe', 'acid'], moissanite: ['loupe'], glassRuby: ['loupe'], carat: ['scale'], plated: ['acid'], short: ['scale'], stolen: ['hot'] };
export const LIE_NAME = { misgrade: 'misgraded diamond', cz: 'cubic zirconia sold as diamond', moissanite: 'moissanite sold as diamond', glassRuby: 'glass-filled ruby', carat: 'overstated carat weight', plated: 'gold-plated brass', short: 'short weight', stolen: 'stolen goods' };
/** Reputation for catching a lie before you buy: an outright fake counts like stolen goods (+2), an exaggeration (grade or weight) less. */
export const catchRep = (lie) => (['cz', 'moissanite', 'glassRuby', 'plated'].includes(lie) ? 2 : 1);
export const RENT = 50;
const BRASS_PER_G = 0.4;

export const money = (v) => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
export const round5 = (v) => Math.max(5, Math.round(v / 5) * 5);
const ct = (c) => (+c).toFixed(2) + ' ct';
const metalName = (k) => (k === 'brass' ? 'Brass' : METALS[k].name);
const stamp = (k) => ({ silver925: '925', gold14y: '14K', gold14w: '14K', gold14r: '14K', gold18y: '18K', gold24y: '24K', platinum: 'PT950' }[k] || '?');

// ---------- values ----------
const metalVal = (m, prices) => m.grams * (m.metal === 'brass' ? BRASS_PER_G : prices[m.metal] ?? METALS[m.metal].perGram);
/** Value of an offer as it really is ('real') or as the seller describes it ('claim'). */
export function offerValue(o, side, prices) {
  const x = o[side];
  if (o.fixedValue && (side === 'claim' || !o.lie)) return o.fixedValue;
  if (o.kind === 'stone') return stoneValue(x);
  if (o.kind === 'metal') return Math.round(metalVal(x, prices));
  return Math.round(metalVal(x, prices) + (x.stone ? stoneValue(x.stone) : 0));
}
/** What a used piece fetches in the display case (melt + stone, plus a retail mark-up). */
export const resaleValue = (o, prices) => round5(offerValue(o, 'real', prices) * 1.5 + 60);

export function offerLabel(o, side = 'claim') {
  const x = o[side];
  if (o.kind === 'piece' && side === 'real' && o.realName) return o.realName;
  if (o.kind === 'stone') return describeStone(x);
  if (o.kind === 'metal') return x.grams + ' g ' + (o.form || 'scrap') + ', ' + metalName(x.metal).toLowerCase();
  return o.name;
}
export const shortLabel = (o) => (o.kind === 'stone' ? ct(o.claim.carat) + ' ' + GEMS[o.claim.kind].name.toLowerCase() : o.kind === 'metal' ? o.claim.grams + ' g ' + stamp(o.claim.metal) + ' ' + (o.form || 'scrap') : o.name);

// ---------- what each tool says ----------
function stoneFact(tool, real, claim) {
  if (tool === 'loupe') {
    if (real.kind === 'cz') return 'Too perfect, worn edges: CZ! FAKE';
    if (real.kind === 'moissanite') return 'Doubled facet edges: moissanite! FAKE';
    if (real.kind === 'glassRuby') return 'Gas bubbles, blue flash: glass-filled! FAKE';
    if (real.kind === 'diamond') {
      if (claim.kind === 'diamond' && (real.color !== claim.color || real.clarity !== claim.clarity)) return real.color + ' ' + real.clarity + ', not ' + claim.color + ' ' + claim.clarity + '! MISGRADED';
      return real.color + ' ' + real.clarity + ', ' + (real.cut || 'good').toLowerCase() + ' cut ✓';
    }
    return 'Natural ' + GEMS[real.kind].name.toLowerCase() + ', ' + real.grade + ' ✓';
  }
  if (tool === 'scale') return ct(real.carat) + (real.carat < claim.carat - 0.005 ? ', not ' + ct(claim.carat) + '! SHORT' : ' ✓');
  if (tool === 'acid') { // the acid kit's diamond tester (thermal probe): moissanite fools it
    if (real.kind === 'cz') return 'Tester: not diamond! FAKE';
    if (real.kind === 'diamond' || real.kind === 'moissanite') return 'Tester beeps: “diamond”';
    return 'Tester: n/a (coloured stone)';
  }
}
function metalFact(tool, real, claim) {
  if (tool === 'loupe') return 'Stamp “' + stamp(claim.metal) + '”, looks right';
  if (tool === 'scale') return real.grams + ' g' + (real.grams < claim.grams - 0.05 ? ', not ' + claim.grams + '! SHORT' : ' ✓');
  if (tool === 'acid') return real.metal === 'brass' ? 'Plated brass! FAKE' : metalName(real.metal) + ' ✓';
}
export function fact(o, tool) {
  if (tool === 'hot') return o.hot ? 'MATCH! Reported stolen' : 'Clear';
  if (tool === 'id') return o.idText || 'License, matches';
  if (o.kind === 'stone') return stoneFact(tool, o.real, o.claim);
  if (o.kind === 'metal') return metalFact(tool, o.real, o.claim);
  if (tool === 'loupe' && o.real.stone) return stoneFact('loupe', o.real.stone, o.claim.stone);
  // the acid kit tests the metal; on a ring sold as diamond, its probe also tests the stone
  if (tool === 'acid' && o.claim.stone?.kind === 'diamond') return metalFact('acid', o.real, o.claim) + ' · ' + stoneFact('acid', o.real.stone, o.claim.stone);
  if (tool === 'acid' || tool === 'loupe' || tool === 'scale') return metalFact(tool, o.real, o.claim);
  return o.real.grams + ' g';
}
export const isRed = (v) => /FAKE|MATCH|SHORT|MISGRADED|home/.test(v || '');
/** The lie (if any) is exposed once one of its catching tools has been used. */
export const caught = (o, used) => (o.lie && CATCH[o.lie].some((k) => used[k])) || (o.hot && used.hot);
export const rowLabel = (o, tool) => ({ loupe: o.kind === 'metal' ? 'Stamp' : 'Stone', scale: 'Weight', acid: o.kind === 'stone' ? 'Tester' : 'Metal', hot: 'Hot sheet', id: 'ID' })[tool];

// ---------- buyers ----------
const GRADE_RANK = { Rough: 0, Standard: 1, Fine: 2, Masterwork: 3 };
export function tasteMatches(v, info) { return (v.likes || []).filter((t) => info.tags.includes(t)).length; }
export function pieceScore(v, info) {
  let s = tasteMatches(v, info) + (info.value <= v.budget * 1.15 ? 1.5 : -3);
  if (v.wants) s += v.wants.includes(info.type) ? 1 : -1.5;
  if (v.minGrade && (GRADE_RANK[info.grade] ?? 1) < GRADE_RANK[v.minGrade]) s -= 2;
  return s;
}
export function maxPay(v, info, rep) {
  const m = tasteMatches(v, info);
  let mp = Math.min(v.budget * 1.15, info.value * (1.1 + 0.15 * m)) * (1 + Math.max(0, rep) / 300);
  if (v.minGrade && (GRADE_RANK[info.grade] ?? 1) < GRADE_RANK[v.minGrade]) mp = Math.min(mp, info.value * 0.75);
  return mp;
}
export const QUOTES = [0.9, 1.15, 1.4, 1.8];
/** How a buyer answers a quoted price. */
export function respond(q, mp) {
  if (q <= mp * 0.8) return { r: 'delighted' };
  if (q <= mp) return { r: 'accept' };
  if (q <= mp * 1.35) return { r: 'counter', price: round5(mp * 0.95) };
  return { r: 'walk' };
}

// ---------- visitors ----------
const D = (carat, color, clarity, cut) => ({ kind: 'diamond', carat, color, clarity, cut });
const C = (kind, carat, grade) => ({ kind, carat, grade });
const dealer = (who, o, askF, say, extra = {}) => ({ type: 'dealer', who, offer: o, askF, say, tells: [], ...extra });
const seller = (who, o, ask, say, extra = {}) => ({ type: 'seller', who, offer: o, ask, say, tells: [], ...extra });
const stoneO = (real, claim, lie = null, extra = {}) => ({ kind: 'stone', real, claim: claim || real, lie, hot: false, ...extra });
const metalO = (metal, grams, lie = null, extra = {}) => ({ kind: 'metal', form: 'scrap', real: { metal: lie === 'plated' ? 'brass' : metal, grams: lie === 'short' ? extra.realGrams : grams }, claim: { metal, grams }, lie, hot: false, ...extra });
const MNAME = { gold14y: '14k gold', gold14w: '14k white gold', gold14r: '14k rose gold', gold18y: '18k gold', gold24y: '24k gold', silver925: 'sterling', platinum: 'platinum' };
const GNAME = (k) => GEMS[k].name.toLowerCase();
const stoneWords = (st) => st.kind === 'diamond' ? (+st.carat).toFixed(2) + ' ct ' + st.color + ' ' + st.clarity + ' diamond' : (+st.carat).toFixed(2) + ' ct ' + GNAME(st.kind);
/** A ring with one stone. `real` stone differs from `claim` for stone lies (misgrade, cz, moissanite, glassRuby). */
function ringO(claimStone, metal, grams, lie = null, realStone = null, extra = {}) {
  const model = claimStone.kind === 'diamond' ? 'solitaire' : 'ring_gold';
  const real = { metal: lie === 'plated' ? 'brass' : metal, grams, stone: realStone || claimStone };
  const word = claimStone.kind === 'diamond' ? 'solitaire' : GNAME(claimStone.kind) + ' ring';
  return { kind: 'piece', model, type: 'ring', name: stoneWords(claimStone) + ' ' + (claimStone.kind === 'diamond' ? 'solitaire' : 'ring') + ', ' + MNAME[metal],
    realName: lie ? stoneWords(real.stone) + ' ' + (claimStone.kind === 'diamond' ? 'solitaire' : 'ring') + ', ' + (real.metal === 'brass' ? 'plated brass' : MNAME[metal]) : undefined,
    real, claim: { metal, grams, stone: claimStone }, lie, hot: false,
    tags: ['classic', claimStone.kind, metal.startsWith('gold14w') || metal === 'platinum' ? 'white' : metal.startsWith('gold') ? 'gold' : 'silver', 'ring'], hotText: word[0].toUpperCase() + word.slice(1) + ', ' + MNAME[metal] + ', ' + (+claimStone.carat).toFixed(2) + ' ct', ...extra };
}
/** A gold (or silver/platinum) chain sold by weight. Lies: plated, short. */
function chainO(metal, grams, lie = null, extra = {}) {
  const real = { metal: lie === 'plated' ? 'brass' : metal, grams: lie === 'short' ? extra.realGrams : grams, stone: null };
  return { kind: 'piece', model: 'chain', type: 'necklace', name: grams + ' g ' + MNAME[metal] + ' chain', realName: lie === 'plated' ? grams + ' g plated brass chain' : lie === 'short' ? real.grams + ' g ' + MNAME[metal] + ' chain' : undefined,
    real, claim: { metal, grams, stone: null }, lie, hot: false, tags: ['bold', metal.startsWith('gold') ? 'gold' : 'silver', 'chain'], hotText: 'Rope chain, ' + MNAME[metal] + ', ' + grams + ' g', ...extra };
}

const SCRIPT = {
  1: {
    morning: [
      dealer('rosa', ringO(C('sapphire', 1.4, 'AA'), 'gold14y', 4.2, null, null, { idText: 'Dealer card, matches', tags: ['classic', 'vintage', 'sapphire', 'gold', 'ring'] }), 0.72,
        'Morning, love! An estate ring: a cornflower sapphire, 1.4 carats, AA, in 14k. {ask}?'),
      dealer('tarrow', ringO(D(0.7, 'G', 'VS1', 'Excellent'), 'gold14w', 3.2, 'misgrade', D(0.7, 'J', 'SI2', 'Good'), { idText: 'Pawn license, matches' }), 0.62,
        'Neighbour! A solitaire, 0.70 G VS1, excellent cut. Paper’s at the lab, trust me. {ask}, friends’ price.', { tells: ['Says “trust me” a lot'] }),
      dealer('lou', chainO('gold14y', 18, null, { idText: 'Dealer license, matches' }), 0.8,
        'Fourteen-karat rope chain, eighteen grams. Spot’s {spot}/g. Gimme {ask}.'),
    ],
    afternoon: [
      { type: 'commission', who: 'priya', ctype: 'ring', stone: 'sapphire', likes: ['classic', 'sapphire', 'ring'], budget: 3000, dueIn: 4,
        say: 'I’m getting engaged! Well, I’m proposing. She loves sapphires. A ring, around $3,000, by Friday?' },
      seller('okafor', { kind: 'piece', model: 'ring_gold', type: 'ring', name: 'Old gold garnet ring', real: { metal: 'gold14y', grams: 4.1, stone: C('garnet', 1.0, 'AA') }, claim: { metal: 'gold14y', grams: 4.1, stone: C('garnet', 1.0, 'AA') }, lie: null, hot: false, idText: 'License, matches', tags: ['vintage', 'gold', 'garnet', 'classic'] }, 180,
        'Afternoon. This was my mother’s ring. I could let it go for {ask}.'),
      { type: 'buyer', who: 'gerald', budget: 500, likes: ['gold', 'bold', 'vintage'], say: 'Howdy! Something with real gold to take home? Nothing crazy, I’m on vacation.' },
      { type: 'buyer', who: 'mateo', budget: 150, likes: ['silver', 'minimal', 'pendant'], fallback: { ctype: 'pendant', stone: null, metal: 'silver925', budget: 150, dueIn: 3, likes: ['silver', 'minimal'] },
        say: 'Um. Hi. Do you have something for my girlfriend? I have, like, $150.' },
    ],
  },
  2: {
    morning: [
      dealer('tarrow', ringO(D(1.0, 'H', 'VS2', 'Very good'), 'gold14w', 3.6, 'cz', C('cz', 1.0), { idText: 'Pawn license, matches' }), 0.45,
        'A full-carat solitaire, H VS2. Estate piece, needs a new home. {ask}. You won’t see that price twice.', { tells: ['Price is too good'] }),
      dealer('lou', chainO('gold18y', 25, 'plated', { idText: 'Dealer license, matches' }), 0.7,
        'Twenty-five grams of 18k chain. From a closed shop in Jersey. {ask} cash.'),
      dealer('rosa', ringO(C('ruby', 1.0, 'AA'), 'gold18y', 4.5, null, null, { idText: 'Dealer card, matches' }), 0.75,
        'A pigeon-blood ruby ring, one carat, AA, in 18k. Look at that red! {ask}.'),
    ],
    afternoon: [
      { type: 'commission', who: 'lindqvist', ctype: 'pendant', stone: 'amethyst', likes: ['classic', 'amethyst', 'pendant', 'silver'], budget: 600, dueIn: 2, courier: true,
        say: 'A pendant for my granddaughter’s graduation, dear. Amethyst, her birthstone. About $600, by Wednesday? My courier will collect it.' },
      { type: 'buyer', who: 'baptiste', budget: 2500, likes: ['classic', 'vintage', 'diamond'], minGrade: 'Fine',
        say: 'Forty years at a bench on Rue de la Paix. Show me your best work. Only your best.' },
      seller('jayden', { kind: 'piece', model: 'chain', type: 'necklace', name: '“Solid gold” chain', real: { metal: 'brass', grams: 22, stone: null }, claim: { metal: 'gold14y', grams: 22, stone: null }, lie: 'plated', hot: false, idText: 'School ID', tags: ['bold', 'gold', 'flashy'] }, 300,
        'Found it in my uncle’s stuff. Solid 14k, easy. {ask}, no haggling.', { tells: ['Talks fast'] }),
      { type: 'buyer', who: 'gerald', budget: 450, likes: ['gold', 'bold'], say: 'Me again! The wife says I should’ve bought something. What’ve you got?' },
    ],
  },
  3: {
    morning: [
      dealer('tarrow', ringO(D(0.9, 'F', 'VVS2', 'Excellent'), 'platinum', 4.8, 'moissanite', C('moissanite', 0.9), { idText: 'Pawn license, matches' }), 0.5,
        'A platinum solitaire, 0.90 F VVS2. Go on, test it, here’s my tester. {ask}.', { tells: ['Offers his own tester'] }),
      dealer('rosa', ringO(C('emerald', 1.1, 'AA'), 'gold18y', 4.4, null, null, { idText: 'Dealer card, matches' }), 0.74,
        'A Colombian emerald ring, 1.1 carats, AA. A little garden inside, as they should. {ask}.'),
      dealer('hood', ringO(D(0.5, 'G', 'VS2', 'Very good'), 'gold14w', 3.0, null, null, { hot: true, idText: '“John Smith”? Photo MISMATCH' }), 0.35,
        'Diamond ring. Half carat, good one. {ask}. Cash. Now.', { tells: ['Keeps watching the door', 'Wants cash fast'] }),
      dealer('lou', chainO('gold14y', 30, 'short', { realGrams: 23.5, idText: 'Dealer license, matches' }), 0.82,
        'Thirty grams of 14k chain. Weighed it at home, swear on my mother. {ask}.', { tells: ['Weighed it “at home”'] }),
    ],
    afternoon: [
      { type: 'commission', who: 'okafor', ctype: 'ring', stone: 'ruby', likes: ['classic', 'gold', 'ruby', 'ring'], budget: 1500, dueIn: 3,
        say: 'Forty years married on Saturday. A ruby ring for my wife, in yellow gold. Could you do $1,500?' },
      { type: 'buyer', who: 'jayden', budget: 1200, likes: ['bold', 'flashy', 'diamond', 'gold'], say: 'Yo. I need something that SHINES. Like, people-see-it-from-the-street shines.' },
      seller('hood', { kind: 'piece', model: 'tennis_bracelet', type: 'bracelet', name: 'Diamond tennis bracelet', real: { metal: 'gold14w', grams: 14, stone: D(0.1, 'G', 'VS2', 'Good') }, claim: { metal: 'gold14w', grams: 14, stone: D(0.1, 'G', 'VS2', 'Good') }, lie: null, hot: true, idText: '“John Smith”? Photo MISMATCH', tags: ['flashy', 'diamond', 'white', 'classic'], fixedValue: 2400 }, 900,
        'Diamonds, white gold. {ask} cash. Right now. I’m in a hurry, man.', { tells: ['Keeps watching the door', 'Wants cash fast'] }),
      { type: 'buyer', who: 'lindqvist', budget: 900, likes: ['vintage', 'classic', 'pearl', 'silver'], say: 'Just looking, dear. Something sweet for a Sunday dress.' },
    ],
  },
};

// ---------- random pools (day 4+) ----------
const pick = (r, a) => a[Math.floor(r() * a.length)];
const COLOURS = ['sapphire', 'ruby', 'emerald', 'garnet', 'amethyst', 'topaz', 'pearl'];
const GRADES = ['A', 'AA', 'AA', 'AAA'];
const COLS = ['D', 'E', 'F', 'G', 'H', 'I', 'J'], CLARS = ['VVS1', 'VVS2', 'VS1', 'VS2', 'SI1', 'SI2'], CUTS = ['Excellent', 'Very good', 'Good'];
const rCarat = (r, lo, hi) => Math.round((lo + r() * (hi - lo)) * 20) / 20;
const rDiamond = (r) => D(rCarat(r, 0.3, 1.1), pick(r, COLS), pick(r, CLARS), pick(r, CUTS));
function poolDealer(who, r) {
  if (who === 'rosa') {
    const st = r() < 0.3 ? rDiamond(r) : C(pick(r, COLOURS.filter((k) => k !== 'pearl')), rCarat(r, 0.6, 2.2), pick(r, GRADES));
    const metal = pick(r, ['gold14y', 'gold18y', 'gold14w', 'platinum']);
    const o = ringO(st, metal, Math.round((3 + r() * 2.5) * 10) / 10, null, null, { idText: 'Dealer card, matches' });
    return dealer('rosa', o, 0.7 + r() * 0.08, 'An estate piece: ' + o.name + '. {ask}, for you.');
  }
  if (who === 'tarrow') {
    const lie = pick(r, ['misgrade', 'cz', 'moissanite', 'glassRuby', 'carat', null]);
    let real, claim;
    if (lie === 'glassRuby') { claim = C('ruby', rCarat(r, 0.8, 1.6), 'AAA'); real = C('glassRuby', claim.carat); }
    else {
      claim = D(rCarat(r, 0.5, 1.2), pick(r, ['E', 'F', 'G']), pick(r, ['VVS2', 'VS1']), 'Excellent');
      real = lie === 'cz' ? C('cz', claim.carat) : lie === 'moissanite' ? C('moissanite', claim.carat) : lie === 'misgrade' ? D(claim.carat, pick(r, ['I', 'J', 'K']), pick(r, ['SI2', 'I1']), 'Good')
        : lie === 'carat' ? { ...claim, carat: Math.round(claim.carat * 0.72 * 100) / 100 } : claim;
    }
    const tells = lie ? [pick(r, ['Says “trust me” a lot', 'Price is too good', 'Won’t leave it with you', 'Paper’s “at the lab”'])] : [];
    const pl = lie === 'carat' ? 'plated' : lie; // a ring can't hide a light stone, so that lie becomes plated metal
    const o = ringO(claim, claim.kind === 'diamond' ? pick(r, ['gold14w', 'gold14y', 'platinum']) : 'gold14y', Math.round((3 + r() * 2) * 10) / 10, pl, pl === 'plated' ? claim : real, { idText: 'Pawn license, matches' });
    return dealer('tarrow', o, lie ? 0.45 + r() * 0.15 : 0.82, 'Neighbour! ' + o.name + '. {ask}, and that’s a favour.', { tells });
  }
  if (who === 'lou') {
    const metal = pick(r, ['gold14y', 'gold14y', 'gold18y', 'gold14w', 'silver925', 'platinum']), grams = metal === 'silver925' ? 10 * Math.round(6 + r() * 10) : Math.round(10 + r() * 20);
    const lie = metal === 'silver925' ? null : pick(r, [null, null, 'plated', 'short']);
    return dealer('lou', chainO(metal, grams, lie, { realGrams: Math.round(grams * 0.78 * 10) / 10, idText: 'Dealer license, matches' }), 0.78 + r() * 0.06,
      grams + ' grams of ' + METALS[metal].name.toLowerCase() + ' chain. Spot’s {spot}/g. {ask}.', { tells: lie === 'short' ? ['Weighed it “at home”'] : [] });
  }
  return hoodDealer(r);
}
const BUYERS = {
  gerald: { budget: [300, 700], likes: ['gold', 'bold'], say: 'Howdy! A souvenir with real gold in it, maybe?' },
  jayden: { budget: [600, 1800], likes: ['bold', 'flashy', 'diamond', 'gold'], say: 'I need something that SHINES.' },
  mateo: { budget: [100, 220], likes: ['silver', 'minimal'], say: 'Um, something small? For a birthday?' },
  baptiste: { budget: [1500, 4000], likes: ['classic', 'vintage', 'diamond'], minGrade: 'Fine', say: 'Show me your best work, if you have any.' },
  lindqvist: { budget: [500, 1200], likes: ['vintage', 'classic', 'pearl', 'silver'], say: 'Just browsing, dear.' },
  okafor: { budget: [400, 1200], likes: ['classic', 'gold'], say: 'A little something for my wife, I think.' },
  priya: { budget: [800, 2500], likes: ['classic', 'sapphire', 'minimal'], say: 'Earrings for the wedding, maybe? Or a pendant?' },
  mei: { budget: [200, 600], likes: ['minimal', 'silver', 'bold'], say: 'On my break. Anything not boring?' },
};
const COMMS = [
  ['priya', 'earrings', 'sapphire', 'Earrings to match the ring. Sapphire, of course.'],
  ['okafor', 'pendant', 'garnet', 'A garnet pendant for my sister’s birthday.'],
  ['lindqvist', 'ring', 'pearl', 'A pearl ring, like the one I lost in ’82.'],
  ['baptiste', 'ring', 'diamond', 'A diamond solitaire, properly made. I will check it.'],
  ['gerald', 'bracelet', null, 'A gold bracelet for the wife. Our anniversary!'],
  ['jayden', 'necklace', 'diamond', 'A chain with ice on it. Big.'],
  ['mateo', 'pendant', 'amethyst', 'A tiny amethyst pendant? Prom’s coming.'],
];

// ---------- stolen and fake goods (day 4+) ----------
// Who brings trouble is rolled per visit, so no walk-in is "the one with stolen stuff". The signature dealers keep their
// habits (Rosa is always straight, Benny Tarrow is often shady, Big Lou sometimes shorts or plates a chain); everyone
// else can turn up honest, with a fake, or with something stolen. The hooded man leans shady but is clean about half
// the time, and an honest-looking customer can carry a stolen piece without knowing it.
const FATE = { hood: { hot: 0.4, fake: 0.15 }, jayden: { hot: 0.2, fake: 0.3 } };
const FATE_DEFAULT = { hot: 0.16, fake: 0.22 };
const SHADY = new Set(['hood', 'jayden']); // more likely to know a piece is hot (and to lie about the ID)
const WALKINS = ['okafor', 'lindqvist', 'jayden', 'mateo', 'mei', 'gerald', 'priya', 'hood', 'hood'];
const TELLS = ['Keeps watching the door', 'Wants cash fast', 'Won’t say where it’s from', 'Talks fast', 'Story keeps changing', 'Avoids eye contact'];
const VOICE = {
  okafor: ['Clearing out the drawers. A {item}. {ask}?', 'My late brother’s {item}. I could let it go for {ask}.'],
  lindqvist: ['I don’t wear this {item} any more, dear. {ask}, please.', 'A {item}. My husband said it was a good one. {ask}?'],
  jayden: ['Yo, {item}. Real deal, bro. {ask}.', 'Got this {item}, need it gone. {ask}, no haggling.'],
  mateo: ['Um. I need rent money. It’s a {item}? {ask}?', 'It was my grandma’s {item}. Is {ask} OK?'],
  mei: ['On my break. Selling this {item}. {ask}.', 'Ex gave me this {item}. Don’t want it. {ask}.'],
  gerald: ['Picked up this {item} at a yard sale back home! {ask}?', 'The wife says I have to sell this {item}. {ask}?'],
  priya: ['My aunt left me this {item}. {ask}, maybe?', 'It’s a {item}, not really my style. {ask}?'],
  hood: ['{item}. {ask}. Cash. Don’t ask.', '{item}. {ask}. Cash. Now, man.', 'Got a {item}. {ask}, quick.'],
};
const HOT_KNOWING = ['Whatever, man. {ask}. Last chance.', 'That list’s wrong. {ask}, and I’m gone.'];
const HOT_UNAWARE = ['Stolen?! I bought it from a friend! I… {ask}, then?', 'Oh no. I had no idea. Is {ask} all right?'];
const SHARP_ID = ['“John Smith”? Photo MISMATCH', 'Expired ID, name doesn’t match', 'No ID, “left it at home”'];
const ID_LINES = ['It’s… my cousin’s. Look, do you want it or not?', 'Look, my wallet got stolen, OK?'];

/** A piece of jewelry and how it lies (if it does). Walk-ins never sell loose stones or metal. */
function walkInPiece(r, fake) {
  const shape = pick(r, fake ? ['ring', 'solitaire', 'chain'] : ['ring', 'solitaire', 'chain', 'bracelet']);
  const grams = Math.round((3 + r() * 2) * 10) / 10;
  if (shape === 'ring') {
    const kind = pick(r, COLOURS.filter((k) => k !== 'pearl')), metal = pick(r, ['gold14y', 'gold14y', 'gold18y', 'silver925']);
    const lie = !fake ? null : kind === 'ruby' && r() < 0.6 ? 'glassRuby' : metal === 'silver925' ? null : 'plated';
    if (fake && !lie) return walkInPiece(r, fake); // sterling can't be "plated" into a lie; roll again
    const st = C(kind, rCarat(r, 0.5, 1.5), pick(r, GRADES));
    return ringO(st, metal, grams, lie, lie === 'glassRuby' ? C('glassRuby', st.carat) : null);
  }
  if (shape === 'solitaire') {
    const lie = fake ? pick(r, ['cz', 'cz', 'moissanite', 'misgrade', 'plated']) : null, metal = pick(r, ['gold14w', 'gold14y', 'platinum']);
    const claim = lie === 'misgrade' ? D(rCarat(r, 0.4, 1.1), pick(r, ['E', 'F', 'G']), pick(r, ['VVS2', 'VS1']), 'Excellent') : rDiamond(r); // a misgrade claims better than it is
    const real = lie === 'cz' ? C('cz', claim.carat) : lie === 'moissanite' ? C('moissanite', claim.carat) : lie === 'misgrade' ? D(claim.carat, pick(r, ['J', 'K']), pick(r, ['SI2', 'I1']), 'Good') : null;
    return ringO(claim, lie === 'plated' && metal === 'platinum' ? 'gold14y' : metal, grams, lie, real);
  }
  if (shape === 'chain') {
    const metal = pick(r, ['gold14y', 'gold14y', 'gold18y', 'gold14w']), g = Math.round(12 + r() * 18);
    const lie = fake ? pick(r, ['plated', 'plated', 'short']) : null;
    return chainO(metal, g, lie, { realGrams: Math.round(g * (0.72 + r() * 0.1) * 10) / 10 });
  }
  const val = round5(1600 + r() * 1800);
  return { kind: 'piece', model: 'tennis_bracelet', type: 'bracelet', name: 'Diamond tennis bracelet', real: { metal: 'gold14w', grams: 14, stone: D(0.1, 'G', 'VS2', 'Good') }, claim: { metal: 'gold14w', grams: 14, stone: D(0.1, 'G', 'VS2', 'Good') },
    lie: null, hot: false, tags: ['flashy', 'diamond', 'white', 'classic'], hotText: 'Tennis bracelet, 14k white, 40 dia', fixedValue: val };
}
/** Roll whether this visit is honest, fake or stolen, and dress the visitor to match (ID, tells, lines). */
function troubled(type, who, r) {
  const f = FATE[who] || FATE_DEFAULT, x = r();
  const fate = x < f.hot ? 'hot' : x < f.hot + f.fake ? 'fake' : 'clean';
  const o = walkInPiece(r, fate === 'fake');
  const knows = fate === 'hot' && r() < (SHADY.has(who) ? 0.85 : 0.25);
  o.hot = fate === 'hot';
  const badId = knows && r() < 0.7;
  o.idText = badId ? pick(r, SHARP_ID) : who === 'jayden' || who === 'mateo' ? 'School ID, matches' : 'License, matches';
  const tells = [];
  if (fate !== 'clean' ? r() < 0.6 : r() < (SHADY.has(who) ? 0.5 : 0.2)) tells.push(pick(r, TELLS)); // honest people get nervous too
  if (o.lie === 'short' && r() < 0.5) tells.push('Weighed it “at home”');
  const askF = fate === 'hot' ? 0.3 + r() * 0.3 : 0.5 + r() * 0.25; // a cheap price is a hint, not a rule
  const item = o.name.charAt(0).toLowerCase() + o.name.slice(1);
  const extra = { tells, askF, hotLine: o.hot ? pick(r, knows ? HOT_KNOWING : HOT_UNAWARE) : undefined, idLine: badId ? pick(r, ID_LINES) : undefined };
  return type === 'dealer' ? dealer(who, o, askF, pick(r, VOICE[who] || VOICE.hood).replace('{item}', item.charAt(0).toUpperCase() + item.slice(1)), extra)
    : seller(who, o, 0, pick(r, VOICE[who]).replace('{item}', item), extra);
}
/** The hooded man at the morning window: shifty every time, stolen goods only some of the time. */
const hoodDealer = (r) => troubled('dealer', 'hood', r);
/** An afternoon walk-in selling one piece of jewelry; anyone not already in today's queue. */
function walkInSeller(r, busy = []) {
  const who = pick(r, WALKINS.filter((w) => !busy.includes(w)));
  return troubled('seller', who, r);
}
export const __walkins = { walkInSeller, hoodDealer, troubled };
let SALT = 0;
/** Mix the save's own seed into the day rolls, so two playthroughs don't get the same visitors on the same day. */
export const setVisitorSalt = (n) => { SALT = n || 0; };

/** The visitor list for a day and phase (plain data, safe to store in the save). */
function baseVisitors(day, phase) {
  if (SCRIPT[day]) return JSON.parse(JSON.stringify(SCRIPT[day][phase]));
  const r = seeded(day * 104729 + (phase === 'morning' ? 1 : 2) + (SALT % 1000003) * 7919); // SALT: each save rolls its own days
  if (phase === 'morning') {
    const who = ['rosa', 'tarrow', 'lou'];
    if (r() < 0.3) who.push('hood');
    if (r() < 0.4) who.push(pick(r, ['tarrow', 'rosa']));
    return who.sort(() => r() - 0.5).map((w) => poolDealer(w, r));
  }
  const out = [];
  const [cw, ctype, stone, say] = pick(r, COMMS);
  out.push({ type: 'commission', who: cw, ctype, stone, likes: [ctype, stone, 'classic'].filter(Boolean), budget: round5((stone === 'diamond' ? 2500 : stone ? 900 : 1200) * (0.7 + r() * 0.8)), dueIn: 2 + Math.floor(r() * 3), say: say + ' Budget about {budget}.' });
  const names = Object.keys(BUYERS).sort(() => r() - 0.5).slice(0, 2 + (r() < 0.5 ? 1 : 0));
  names.forEach((w) => { const b = BUYERS[w]; out.push({ type: 'buyer', who: w, budget: round5(b.budget[0] + r() * (b.budget[1] - b.budget[0])), likes: b.likes, minGrade: b.minGrade, say: b.say }); });
  if (r() < 0.6) out.push(walkInSeller(r, out.map((v) => v.who)));
  return out.sort(() => r() - 0.5);
}

/** Today's certified stones on the supplier terminal (full price, never lies). */
export function catalogueFor(day) {
  const r = seeded(day * 31337 + 5);
  const items = [D(0.3, 'G', 'VS2', 'Very good'), D(rCarat(r, 0.4, 0.8), pick(r, ['F', 'G', 'H']), pick(r, ['VS1', 'VS2', 'SI1']), 'Excellent')];
  ['sapphire', 'ruby', 'emerald', 'garnet', 'amethyst', 'topaz', 'pearl'].sort(() => r() - 0.5).slice(0, 5).forEach((k) => items.push(C(k, rCarat(r, 0.5, 1.5), pick(r, GRADES))));
  const { id, claimed, checked, ...pack } = meleePack('diamond', 20, 0.02); items.push(pack); // accents for halo / pavé / channel
  return items.map((s, i) => ({ ...s, cert: 'DDL-' + (day * 1000 + i * 37 + 211), price: stoneValue(s), sold: false }));
}

// ---------- shop upgrades: customers who only come to bigger shops (see shared/shop.js) ----------
// They are added on top of the usual visitors with their own random stream, so a corner-counter day rolls exactly as before.
Object.assign(CHARS, {
  hale: { name: 'Ms. Hale', expr: 'neutral', tier: 1 }, // antique collector
  dev: { name: 'Dev', expr: 'happy', tier: 1 }, // tech money
  sterling: { name: 'Victoria Sterling', expr: 'neutral', tier: 2 }, // Wall Street banker
  adler: { name: 'Mr. Adler', expr: 'neutral', tier: 2 }, // estate-auction broker (an honest morning dealer)
  orlova: { name: 'Countess Orlova', expr: 'proud', tier: 3 }, // socialite
  rex: { name: 'Rex Calloway', expr: 'happy', tier: 3 }, // movie star
});
/** What each uptown customer is, for the lease listings. */
export const CUSTOMER_BLURB = {
  hale: 'an antique collector who pays well for vintage and fine work',
  dev: 'tech money that likes clean platinum and white gold',
  sterling: 'a Wall Street banker with a big budget who wants diamonds',
  adler: 'an estate-auction broker selling honest high-end pieces in the morning',
  orlova: 'a socialite who only buys masterwork diamonds and emeralds',
  rex: 'a movie star who wants loud, flashy red-carpet pieces',
};
const UPTOWN_BUYERS = {
  hale: { tier: 1, budget: [1200, 3500], likes: ['vintage', 'classic', 'gold', 'pearl', 'emerald'], minGrade: 'Fine', say: 'I collect old-world pieces. Show me something made the way they used to.' },
  dev: { tier: 1, budget: [900, 2800], likes: ['minimal', 'white', 'platinum', 'diamond'], say: 'Hey! Something clean and modern? Platinum, ideally. Nothing too loud.' },
  sterling: { tier: 2, budget: [3000, 9000], likes: ['diamond', 'white', 'classic', 'flashy'], minGrade: 'Fine', say: 'I have twenty minutes between meetings. Diamonds. Your best.' },
  orlova: { tier: 3, budget: [8000, 25000], likes: ['diamond', 'emerald', 'classic', 'vintage', 'flashy'], minGrade: 'Masterwork', say: 'Darling, I don’t look at anything ordinary. Show me the piece you’re proudest of.' },
  rex: { tier: 3, budget: [5000, 18000], likes: ['flashy', 'bold', 'diamond', 'gold'], minGrade: 'Fine', say: 'Premiere’s Saturday. I need something the cameras can see from the back row!' },
};
const UPTOWN_COMMS = [
  [1, 'hale', 'ring', 'emerald', 2600, 'An emerald ring in the old style, in yellow gold. Take your time and do it properly.'],
  [1, 'dev', 'ring', 'diamond', 3800, 'I’m proposing! A platinum diamond ring. Modern, nothing fussy.'],
  [2, 'sterling', 'earrings', 'diamond', 6500, 'Diamond earrings for the partners’ dinner. Big ones.'],
  [3, 'orlova', 'necklace', 'emerald', 16000, 'An emerald necklace for the winter gala. Masterwork, or don’t bother.'],
  [3, 'rex', 'bracelet', 'diamond', 11000, 'A diamond bracelet for the premiere. It has to sparkle on camera.'],
];
/** Mr. Adler: an estate broker who brings honest, high-value pieces at a fair (not cheap) price. */
function adlerDealer(r) {
  const st = r() < 0.55 ? D(rCarat(r, 0.9, 1.8), pick(r, ['D', 'E', 'F', 'G']), pick(r, ['IF', 'VVS1', 'VVS2', 'VS1']), pick(r, ['Excellent', 'Very good']))
    : C(pick(r, ['sapphire', 'ruby', 'emerald']), rCarat(r, 1.5, 3.2), pick(r, ['AA', 'AAA']));
  const o = ringO(st, pick(r, ['platinum', 'gold18y', 'gold14w']), Math.round((4.5 + r() * 2.5) * 10) / 10, null, null, { idText: 'Auction-house card, matches', tags: ['classic', 'vintage', st.kind, 'ring'] });
  return dealer('adler', o, 0.84 + r() * 0.06, 'From the Hollis estate sale: ' + o.name + '. Papers in order. {ask}.');
}
/** Extra visitors a bigger shop draws in. */
function withUptown(list, day, phase, tier) {
  const r = seeded(day * 7919 + tier * 613 + (phase === 'morning' ? 3 : 4));
  const insert = (v) => list.splice(Math.floor(r() * (list.length + 1)), 0, v);
  if (phase === 'morning') {
    if (tier >= 2 && r() < 0.65) insert(adlerDealer(r));
    return list;
  }
  const names = Object.keys(UPTOWN_BUYERS).filter((w) => UPTOWN_BUYERS[w].tier <= tier).sort(() => r() - 0.5);
  names.slice(0, tier >= 2 ? 2 : 1).forEach((w) => {
    if (r() < 0.25) return;
    const b = UPTOWN_BUYERS[w];
    insert({ type: 'buyer', who: w, budget: round5(b.budget[0] + r() * (b.budget[1] - b.budget[0])), likes: b.likes, minGrade: b.minGrade, say: b.say });
  });
  const comms = UPTOWN_COMMS.filter((c) => c[0] <= tier);
  if (comms.length && r() < 0.35 + 0.1 * tier) {
    const [, who, ctype, stone, base, say] = pick(r, comms), budget = round5(base * (0.8 + r() * 0.5));
    insert({ type: 'commission', who, ctype, stone, likes: [ctype, stone, 'classic'].filter(Boolean), budget, dueIn: 3 + Math.floor(r() * 3), say: say + ' Budget about {budget}.' });
  }
  return list;
}
/** The visitor list for a day and phase (plain data, safe to store in the save). `tier` = shop location (shared/shop.js). */
export function visitorsFor(day, phase, tier = 0) {
  const list = baseVisitors(day, phase);
  return tier > 0 && !SCRIPT[day] ? withUptown(list, day, phase, tier) : list;
}

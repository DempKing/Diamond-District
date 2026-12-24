// Shared game state for every scene (counter, design studio, workbench).
// One save in localStorage. Plain data only, so it serialises cleanly.
// See ../../DESIGN.md for the loop this supports.

const KEY = 'diamond-district-save-v1';

// ---------- catalogue ----------
export const METALS = {
  silver925: { name: 'Sterling silver', color: 0xdfe3e8, perGram: 0.9, workability: 1.0 },
  gold14y: { name: '14k yellow gold', color: 0xe2b64a, perGram: 36, workability: 0.95 },
  gold14w: { name: '14k white gold', color: 0xe4e4df, perGram: 37, workability: 0.9 },
  gold14r: { name: '14k rose gold', color: 0xe3a585, perGram: 36, workability: 0.95 },
  gold18y: { name: '18k yellow gold', color: 0xf0c04a, perGram: 47, workability: 0.9 },
  gold18r: { name: '18k rose gold', color: 0xe8a283, perGram: 47, workability: 0.88 },
  gold24y: { name: '24k fine gold', color: 0xffc83a, perGram: 62, workability: 0.7 }, // soft: harder to keep shape
  platinum: { name: 'Platinum', color: 0xd8dde2, perGram: 33, workability: 0.75 },
};

export const GEMS = {
  diamond: { name: 'Diamond', color: 0xf4fbff, ior: 2.42, base: 3200 },
  sapphire: { name: 'Sapphire', color: 0x2a4fd0, ior: 1.77, base: 900 },
  ruby: { name: 'Ruby', color: 0xc0142e, ior: 1.77, base: 1100 },
  emerald: { name: 'Emerald', color: 0x1f9a5a, ior: 1.58, base: 1000 },
  garnet: { name: 'Garnet', color: 0x8e1a2a, ior: 1.79, base: 90 },
  amethyst: { name: 'Amethyst', color: 0x8a4fd0, ior: 1.54, base: 60 },
  topaz: { name: 'Blue topaz', color: 0x6ec8e8, ior: 1.62, base: 50 },
  pearl: { name: 'Pearl', color: 0xf4ece0, ior: 1.53, base: 120 },
  // fakes that dealers can pass off
  cz: { name: 'Cubic zirconia', color: 0xf0f8ff, ior: 2.15, base: 8, fakeOf: 'diamond' },
  moissanite: { name: 'Moissanite', color: 0xf0fbf4, ior: 2.65, base: 400, fakeOf: 'diamond' },
  glassRuby: { name: 'Glass-filled ruby', color: 0xc0142e, ior: 1.6, base: 40, fakeOf: 'ruby' },
};

export const DIAMOND_COLOR = { D: 1.5, E: 1.35, F: 1.25, G: 1.1, H: 1.0, I: 0.85, J: 0.72, K: 0.6 };
export const DIAMOND_CLARITY = { IF: 1.6, VVS1: 1.4, VVS2: 1.3, VS1: 1.15, VS2: 1.05, SI1: 0.9, SI2: 0.78, I1: 0.5 };
export const CUT = { Excellent: 1.2, 'Very good': 1.05, Good: 0.92, Fair: 0.75 };
export const GEM_GRADE = { AAA: 1.6, AA: 1.0, A: 0.6 };
/** Lab-certified natural stones (`cert: { lab, no, day }`) are worth this much more. */
export const CERT_BONUS = 1.25;

/** True market value of a stone (what it is really worth, not what the dealer claims). */
export function stoneValue(s) {
  if (s.uncut) { // uncut rough from the mine: about a quarter of what a trade cutter would get out of it (see shared/lapidary.js)
    const p = s.potential || {};
    return Math.round(0.25 * stoneValue({ kind: s.kind, carat: Math.round(s.carat * 0.24 * 100) / 100, color: p.color || 'H', clarity: p.clarity || 'SI1', cut: 'Very good', grade: p.grade || 'AA' }));
  }
  if (s.melee) return s.count > 0 ? s.count * stoneValue({ ...s, melee: false, carat: s.caratEach }) : 0; // a pack: priced per small stone
  const g = GEMS[s.kind];
  let v = g.base * Math.pow(s.carat, 1.8);
  if (s.kind === 'diamond') v *= (DIAMOND_COLOR[s.color] ?? 1) * (DIAMOND_CLARITY[s.clarity] ?? 1) * (CUT[s.cut] ?? 1);
  else if (!g.fakeOf) v *= GEM_GRADE[s.grade] ?? 1;
  if (s.cert && !g.fakeOf) v *= CERT_BONUS; // a lab report (shared/lapidary.js) makes a natural stone worth more
  return Math.round(v);
}

/** A pack of small accent stones (melee) as one inventory item: `count` stones of `caratEach` ct. Slots for halo, pavé,
 *  channel and tennis settings draw from packs. `carat` is the pack's total weight. */
export function meleePack(kind = 'diamond', count = 20, caratEach = 0.02, extra = {}) {
  return { id: uid('m'), kind, melee: true, count, caratEach, carat: Math.round(count * caratEach * 1000) / 1000,
    ...(kind === 'diamond' ? { color: 'H', clarity: 'SI1', cut: 'Very good' } : { grade: 'AA' }), claimed: null, checked: {}, ...extra };
}
/** Put a stone in stock. A melee pack tops up a pack of the same stones, so there is one pack to draw from. */
export function addStone(s, st) {
  const same = st.melee && s.stones.find((x) => x.melee && x.kind === st.kind && x.caratEach === st.caratEach && x.color === st.color && x.clarity === st.clarity && x.grade === st.grade && !x.away);
  if (!same) { s.stones.push(st); return st; }
  same.count += st.count; same.carat = Math.round(same.count * same.caratEach * 1000) / 1000;
  if (same.claimedText) same.claimedText = describeStone(same);
  return same;
}
export const isMelee = (s) => !!(s && s.melee);

export const PIECE_TYPES = ['ring', 'pendant', 'earrings', 'bracelet', 'necklace'];
export const SETTINGS = {
  solitaire4: { name: '4-prong solitaire', slots: { center: 1 }, difficulty: 1.0 },
  solitaire6: { name: '6-prong solitaire', slots: { center: 1 }, difficulty: 1.1 },
  bezel: { name: 'Bezel', slots: { center: 1 }, difficulty: 0.9 },
  halo: { name: 'Halo', slots: { center: 1, accent: 12 }, difficulty: 1.5 },
  threeStone: { name: 'Three-stone', slots: { center: 1, side: 2 }, difficulty: 1.3 },
  pave: { name: 'Pavé band', slots: { accent: 16 }, difficulty: 1.6 },
  channel: { name: 'Channel', slots: { accent: 8 }, difficulty: 1.3 },
  none: { name: 'Plain metal', slots: {}, difficulty: 0.6 },
};

// ---------- save ----------
export function newGame() {
  return {
    v: 1, day: 1, cash: 2500, rep: 10, tier: 0, shopName: 'Corner Counter', savedAt: 0,
    prices: { ...Object.fromEntries(Object.entries(METALS).map(([k, m]) => [k, m.perGram])) },
    metals: { silver925: 40, gold14y: 6 }, // grams in stock
    stones: [ // each stone is one item; `kind` is what it REALLY is, `claimed` what the seller said
      { id: 's1', kind: 'garnet', carat: 1.2, grade: 'AA', claimed: null, checked: {} },
      meleePack('diamond', 20, 0.02, { id: 'm1' }), // accent stones for halo / pavé / channel designs
    ],
    designs: [], // { id, name, type, metal, profile, width, setting, finish, stones: { center:[stoneId], ... }, engraving }
    pieces: [], // { id, designId, name, grade, chipped, value, status: 'case'|'commission'|'sold' }
    commissions: [], // { id, client, brief, budget, likes:[tags], due, designId?, pieceId? }
    listings: [], // raw stock listed for sale on the terminal: { id, kind: 'metal'|'stone', metal?, grams?, stone?, ask, label, day }
    log: [],
    // counter scene (index.html) bookkeeping, owned by main.js: phase, today's visitor queue, day stats.
    counter: null, // { day, phase: 'morning'|'midday'|'afternoon'|'evening', t, queue, qi, today: {...}, ... }
    prevPrices: null, // yesterday's metal prices, for the terminal's up/down arrows
  };
}
// ---------- save slots ----------
// Three slots. load()/save() always use the ACTIVE slot, so scenes never need to know about slots.
// The main menu (menu.html) picks the active slot with setActiveSlot().
export const SLOTS = 3;
const ACTIVE = 'diamond-district-active-slot';
const slotKey = (n) => KEY + '-slot' + n;
/** Tutorial progress (which tips were seen) is kept per slot beside the save; see shared/tutorial.js. */
export const tutorialKey = (n) => 'diamond-district-tutorial-slot' + n;
export function activeSlot() { const n = +localStorage.getItem(ACTIVE); return n >= 1 && n <= SLOTS ? n : 0; }
export function setActiveSlot(n) { localStorage.setItem(ACTIVE, String(n)); }
function migrateLegacy() { // saves from before slots existed become slot 1
  const old = localStorage.getItem(KEY);
  if (old && !localStorage.getItem(slotKey(1))) { localStorage.setItem(slotKey(1), old); if (!activeSlot()) setActiveSlot(1); }
  if (old) localStorage.removeItem(KEY);
}
/** Read a slot without making it active. Returns null when empty. */
export function peekSlot(n) {
  migrateLegacy();
  try { const s = JSON.parse(localStorage.getItem(slotKey(n))); if (s && s.v === 1) return s; } catch {}
  return null;
}
// ---------- going back, and carrying a save to another device ----------
const pastKey = (n) => 'diamond-district-mornings-slot' + n;
const MORNINGS = 3;
const readPast = (n) => { try { const a = JSON.parse(localStorage.getItem(pastKey(n))); return Array.isArray(a) ? a : []; } catch { return []; } };
/** Keep this morning's save (the last few only), so the player can go back a day or two from the menu. */
export function keepMorning(s) {
  const n = activeSlot(); if (!n) return;
  const { counter, ...rest } = s, list = [...readPast(n).filter((x) => x.day < s.day), { day: s.day, cash: s.cash, json: JSON.stringify({ ...rest, counter: null }) }].slice(-MORNINGS);
  while (list.length) { try { localStorage.setItem(pastKey(n), JSON.stringify(list)); return; } catch { list.shift(); } } // storage full: keep fewer
}
/** Mornings the active save can go back to, newest first: [{ day, cash }]. */
export const mornings = (n = activeSlot()) => readPast(n).map(({ day, cash }) => ({ day, cash })).reverse();
export function rewindTo(day, n = activeSlot()) {
  const past = readPast(n), at = past.find((x) => x.day === day); if (!at) return false;
  try { localStorage.setItem(pastKey(n), JSON.stringify(past.filter((x) => x.day < day))); } catch {}
  save(JSON.parse(at.json)); return true;
}
/** A slot as text, for a backup file. */
export function exportSlot(n) { const s = peekSlot(n); return s ? JSON.stringify({ game: 'diamond-district', save: s }) : ''; }
/** Read a backup into slot n. Returns '' or a player-facing reason. */
export function importSlot(n, text) {
  let s; try { const d = JSON.parse(text); s = d.game === 'diamond-district' ? d.save : null; } catch { return 'That file isn’t a Diamond District save.'; }
  if (!s || s.v !== 1 || !Number.isFinite(s.day) || !Number.isFinite(s.cash) || !Number.isFinite(s.rep) || !['stones', 'designs', 'pieces', 'commissions'].every((k) => Array.isArray(s[k])) || !s.metals || !s.prices) return 'That file isn’t a Diamond District save.';
  localStorage.removeItem(tutorialKey(n)); localStorage.removeItem(pastKey(n)); localStorage.setItem(slotKey(n), JSON.stringify(s)); setActiveSlot(n);
  return '';
}
/** Summary for the menu: { slot, shop, day, cash, rep, savedAt, pieces, designs } or null. */
export function slotInfo(n) {
  const s = peekSlot(n); if (!s) return null;
  return { slot: n, shop: s.shopName || 'Corner Counter', day: s.day, cash: s.cash, rep: s.rep, tier: +s.tier || 0, savedAt: s.savedAt || 0,
    pieces: (s.pieces || []).filter((p) => p.status === 'case').length, designs: (s.designs || []).length };
}
export function deleteSlot(n) { localStorage.removeItem(slotKey(n)); localStorage.removeItem(tutorialKey(n)); localStorage.removeItem(pastKey(n)); if (activeSlot() === n) localStorage.removeItem(ACTIVE); }
/** Start a fresh game in slot n and make it active. */
export function startNewGame(n, shopName) { localStorage.removeItem(tutorialKey(n)); localStorage.removeItem(pastKey(n)); const s = newGame(); if (shopName) s.shopName = shopName; setActiveSlot(n); save(s); return s; }
/** Most recently saved slot, for "Continue". */
export function latestSlot() {
  let best = 0, t = -1;
  for (let n = 1; n <= SLOTS; n++) { const i = slotInfo(n); if (i && i.savedAt > t) { t = i.savedAt; best = n; } }
  return best;
}
export function load() {
  migrateLegacy();
  let n = activeSlot();
  if (!n) { n = latestSlot() || 1; setActiveSlot(n); }
  return peekSlot(n) || newGame();
}
export function save(s) {
  let n = activeSlot(); if (!n) { n = 1; setActiveSlot(n); }
  s.savedAt = Date.now();
  localStorage.setItem(slotKey(n), JSON.stringify(s));
}
/** Restart the active slot from scratch (keeps the shop name). */
export function reset() { localStorage.removeItem(tutorialKey(activeSlot() || 1)); const s = newGame(); const cur = peekSlot(activeSlot()); if (cur?.shopName) s.shopName = cur.shopName; save(s); return s; }
export const uid = (p) => p + Math.random().toString(36).slice(2, 8);

// ---------- day helpers (added for the counter's day phases; additive only) ----------
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Day 1 is a Monday. */
export const dayName = (d) => DAY_NAMES[(d - 1) % 7];
/** Small seeded PRNG (0..1), so a given day always rolls the same. */
export function seeded(seed) { let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
/** Move metal prices a few percent for the new day (random walk pulled back toward the catalogue price). */
export function driftPrices(s) {
  s.prevPrices = { ...s.prices };
  const r = seeded(s.day * 7919 + 17);
  for (const [k, m] of Object.entries(METALS)) {
    const p = s.prices[k] ?? m.perGram;
    const pull = (m.perGram - p) / m.perGram * 0.3;
    s.prices[k] = Math.round(p * (1 + (r() - 0.5) * 0.07 + pull) * 100) / 100;
  }
  return s.prices;
}
/** Total grams in stock, split into gold / silver / platinum families. */
export function metalTotals(s) {
  const t = { gold: 0, silver: 0, platinum: 0 };
  for (const [k, g] of Object.entries(s.metals || {})) t[k.startsWith('gold') ? 'gold' : k === 'platinum' ? 'platinum' : 'silver'] += g;
  return t;
}
/** Human description of a stone record ({kind, carat, color, clarity, cut, grade}). */
export function describeStone(st) {
  const g = GEMS[st.kind]; const ct = (+st.carat).toFixed(2) + ' ct ';
  if (st.uncut) return ct + 'rough ' + g.name.toLowerCase() + ' (uncut)';
  if (st.melee) return st.count + ' × ' + st.caratEach + ' ct ' + g.name.toLowerCase() + ' melee';
  if (st.kind === 'diamond') return ct + 'diamond, ' + st.color + ' ' + st.clarity + (st.cut ? ', ' + st.cut.toLowerCase() + ' cut' : '');
  return ct + g.name.toLowerCase() + (st.grade && !g.fakeOf ? ', ' + st.grade : '');
}

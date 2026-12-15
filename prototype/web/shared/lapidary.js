// Mining, cutting and certification: the raw-stone side of the shop.
//   - The mine (mine.html), reached through a hole in the back room floor, yields ROUGH stones (`uncut: true`).
//   - Rough stones can't be set in a piece or sold online. A hired CUTTER turns them into loose cut stones.
//   - Any loose cut stone can be sent to the LAB for a grading report. A report reveals what the stone really is and
//     stores the report number in `checked.cert` (the same field the supplier terminal's certified stock uses).
//     Certified natural stones are worth more (CERT_BONUS).
// Pure helpers first, then the "Gems" overlay that installMenu() adds to every scene.
import { GEMS, DIAMOND_COLOR, DIAMOND_CLARITY, CERT_BONUS, stoneValue, describeStone, uid, seeded, dayName, load, save } from './state.js';
import { sfx } from './audio.js';

// ---------- story progress ----------
// There is no scripted story yet, so the story advances with the shop's reputation (and time in business).
// Each chapter unlocks a better cutter and a deeper level of the mine. Swap this out when a real story lands.
export const CHAPTERS = [
  { n: 0, title: 'The corner counter', rep: 0, day: 1 },
  { n: 1, title: 'Word gets around', rep: 20, day: 6 },
  { n: 2, title: 'A name on the block', rep: 40, day: 14 },
  { n: 3, title: 'The district knows you', rep: 70, day: 24 },
];
/** Current chapter number. A chapter opens when the shop has its reputation AND has been open long enough. */
export function storyChapter(s) {
  let c = 0;
  for (const ch of CHAPTERS) if ((s.rep || 0) >= ch.rep && (s.day || 1) >= ch.day) c = ch.n;
  if (c > (s.storyMax || 0)) s.storyMax = c; // remember the furthest chapter: a dip in rep never locks a cutter or level again
  return Math.max(c, s.storyMax || 0);
}
const unlockText = (ch) => `Unlocks in chapter ${ch} (rep ${CHAPTERS[ch].rep}, from day ${CHAPTERS[ch].day})`;

// ---------- the mine ----------
export const SWINGS_PER_DAY = 12;
// each level: which rough turns up (weights), rough size range (ct), and quality spread
export const LEVELS = [
  { id: 0, name: 'The shallow seam', blurb: 'Soft rock under the floorboards. Garnet, amethyst, topaz and now and then a little diamond.', chapter: 0, find: 0.42,
    table: { garnet: 5, amethyst: 4, topaz: 4, diamond: 1 }, ct: [1.2, 5], ctBy: { diamond: [0.3, 1.6] }, quality: 0.1 },
  { id: 1, name: 'The old tunnel', blurb: 'Someone dug this before you. Corundum, the odd emerald and a few diamonds.', chapter: 1, find: 0.38,
    table: { garnet: 3, amethyst: 2, topaz: 2, sapphire: 3, ruby: 2, emerald: 2, diamond: 2 }, ct: [0.8, 3.2], ctBy: { diamond: [0.3, 2] }, quality: 0.15 },
  { id: 2, name: 'The blue ground', blurb: 'A pipe of dark kimberlite. Diamonds, if you are patient.', chapter: 2, find: 0.33,
    table: { sapphire: 2, ruby: 2, emerald: 2, diamond: 3 }, ct: [0.4, 2.2], quality: 0.25 },
  { id: 3, name: 'The deep vein', blurb: 'Hot, wet and very old. Big stones, better colour.', chapter: 3, find: 0.3,
    table: { ruby: 2, sapphire: 2, emerald: 2, diamond: 5 }, ct: [0.8, 3.6], quality: 0.45 },
];
export const levelOpen = (s, i) => !!LEVELS[i] && storyChapter(s) >= LEVELS[i].chapter;

/** Today's mining record (swings used resets each day). */
export function mineToday(s) {
  if (!s.mine || s.mine.day !== s.day) s.mine = { day: s.day, swings: 0, dug: [], today: [], level: s.mine?.level ?? 0, found: s.mine?.found || 0, visited: !!s.mine?.visited };
  s.mine.dug ||= []; s.mine.today ||= [];
  if (!levelOpen(s, s.mine.level)) s.mine.level = 0;
  return s.mine;
}
export const swingsLeft = (s) => SWINGS_PER_DAY - mineToday(s).swings;

/** Pick a key from a weight table. */
export const pickW = (r, table) => { const e = Object.entries(table), tot = e.reduce((a, [, w]) => a + w, 0); let x = r() * tot; for (const [k, w] of e) if ((x -= w) < 0) return k; return e[0][0]; };
const COLORS = Object.keys(DIAMOND_COLOR), CLARITIES = Object.keys(DIAMOND_CLARITY), GRADES = ['A', 'AA', 'AAA'];
/** Pick from a best-first list, nudged toward the best by `q` (0..1). */
const graded = (r, list, q) => list[Math.min(list.length - 1, Math.floor(Math.pow(r(), 1 + q * 2.5) * list.length * 0.999))];

/** Roll a rough stone for a level. Its quality is hidden until it is cut (`potential`). */
export function roughStone(level, r = Math.random, s = null) {
  const L = LEVELS[level] || LEVELS[0], kind = pickW(r, L.table), ct = L.ctBy?.[kind] || L.ct; // shallow diamonds come smaller
  const carat = Math.round((ct[0] + Math.pow(r(), 1.6) * (ct[1] - ct[0])) * 100) / 100;
  const potential = kind === 'diamond'
    ? { color: graded(r, COLORS, L.quality), clarity: graded(r, CLARITIES, L.quality) }
    : { grade: graded(r, [...GRADES].reverse(), L.quality) };
  return { id: uid('r'), kind, uncut: true, carat, potential, claimed: kind, claimedText: '', checked: {}, revealed: true, src: 'mine', level, day: s?.day ?? 0, cost: 0 };
}

/** One swing of the pick at a spot. `rich` spots (the glinting ones) are far likelier to hold a stone.
 *  Mutates s (uses a swing, adds the stone). Returns { ok, stone|null, reason }. */
export function swing(s, rich = false, r = Math.random) {
  const m = mineToday(s);
  if (m.swings >= SWINGS_PER_DAY) return { ok: false, stone: null, reason: 'You’re worn out. Come back tomorrow.' };
  m.swings += 1;
  const L = LEVELS[m.level];
  const p = rich ? Math.min(0.85, L.find * 1.8) : L.find * 0.3;
  if (r() >= p) return { ok: true, stone: null, reason: 'Just rock.' };
  const st = roughStone(m.level, r, s);
  (s.stones ||= []).push(st); m.found = (m.found || 0) + 1; m.today.push(st.id);
  return { ok: true, stone: st, reason: 'Found ' + describeRough(st) + '.' };
}

// ---------- rough stones ----------
export const isUncut = (st) => !!(st && st.uncut);
/** Away at the cutter or the lab. */
export const isAway = (st) => !!(st && st.away);
/** Can this stone go into a design / onto the bench? Not rough, not away. */
export const settable = (st) => !!st && !isUncut(st) && !isAway(st);
/** Can it be listed online? Uncut stones can't (and nothing that's out at the cutter or lab). */
export const sellableOnline = (st) => !!st && !isUncut(st) && !isAway(st);
export function describeRough(st) { return (+st.carat).toFixed(2) + ' ct rough ' + GEMS[st.kind].name.toLowerCase(); }
/** A rough stone's worth as is: about a quarter of what a trade cutter would get out of it (stoneValue handles `rough`). */
export const roughValue = (st) => stoneValue(st);

// ---------- certification ----------
// A lab report is `cert: { lab, no, day }` on the stone; stoneValue() adds CERT_BONUS for natural stones.
// The report number also goes in `checked.cert` so every scene counts the stone as checked.
export { CERT_BONUS };
export const isCertified = (st) => !!(st && st.cert);
/** What a stone is worth as is (stoneValue already counts uncut and certified). */
export const certifiedValue = (st) => stoneValue(st);
export const LAB = { name: 'Diamond District Lab', short: 'DDL' };
export const CERT_SPEEDS = {
  standard: { label: 'Standard', days: 3, mult: 1 },
  express: { label: 'Express', days: 1, mult: 2.5 },
};
/** Grading fee: a flat fee plus a little of the stone's value (bigger stones cost more to insure in transit). */
export function certFee(st, speed = 'standard') {
  const base = 20 + stoneValue(st) * 0.025;
  return Math.round((base * (CERT_SPEEDS[speed]?.mult || 1)) / 5) * 5;
}
export function canCertify(st) {
  if (!st) return 'No stone.';
  if (isUncut(st)) return 'The lab only grades cut stones. Have it cut first.';
  if (isAway(st)) return 'It’s already out.';
  if (st.melee) return 'The lab doesn’t grade melee packs.';
  if (isCertified(st)) return 'Already certified.';
  return '';
}

// ---------- cutters ----------
// yield: share of the rough's weight left after cutting. Each better cutter saves clearly more of it, so the same rough
// comes back as a bigger stone. cuts: odds of each cut grade. bump: chance to lift the stone's quality one step (a
// coloured gem's grade, a diamond's clarity, by cutting a flaw away). slip: chance a careless cut costs it one step.
// fee: [minimum $, share of the cut stone's expected value]. hire: one-time retainer.
// A percentage fee keeps cheap rough worth cutting while big stones still cost real money.
export const CUTTERS = [
  { id: 'sal', name: 'Sal Okonkwo', title: 'Kitchen-table cutter', chapter: 0, hire: 150, fee: [5, 0.15], days: 2, yield: [0.1, 0.18],
    cuts: { Fair: 45, Good: 45, 'Very good': 10 }, bump: 0, slip: 0.3, quip: 'Cash up front. I don’t do pear shapes.' },
  { id: 'mira', name: 'Mira Castell', title: 'Trade cutter, 47th Street', chapter: 1, hire: 600, fee: [10, 0.17], days: 2, yield: [0.2, 0.28],
    cuts: { Fair: 10, Good: 40, 'Very good': 45, Excellent: 5 }, bump: 0.05, slip: 0.12, quip: 'Bring me clean rough and I’ll make it sing.' },
  { id: 'dov', name: 'Dov Lerner', title: 'Diamond polisher, third generation', chapter: 2, hire: 2000, fee: [25, 0.19], days: 3, yield: [0.3, 0.38],
    cuts: { Good: 10, 'Very good': 50, Excellent: 40 }, bump: 0.15, slip: 0.03, quip: 'My grandfather cut for the old houses. So do I.' },
  { id: 'ines', name: 'Inès Varga', title: 'Master cutter', chapter: 3, hire: 6000, fee: [50, 0.21], days: 3, yield: [0.4, 0.5],
    cuts: { 'Very good': 15, Excellent: 85 }, bump: 0.3, slip: 0, quip: 'I see the stone before I touch it.' },
];
export const cutterById = (id) => CUTTERS.find((c) => c.id === id) || null;
export const cutterOpen = (s, c) => storyChapter(s) >= c.chapter;
/** The shop works with one cutter at a time: the best one hired. Hiring a better one lets the old one go. */
export const myCutter = (s) => [...CUTTERS].reverse().find((c) => (s.cutters || []).includes(c.id)) || null;
export const hired = (s, c) => !!c && myCutter(s)?.id === c.id;
export const cutFee = (c, st) => Math.max(c.fee[0], Math.round(stoneValue(cutResult(st, c, () => 0.5, true)) * c.fee[1] / 5) * 5);

/** Hire a cutter (pays the retainer). Returns '' on success or a reason. */
export function hireCutter(s, id) {
  const c = cutterById(id);
  if (!c) return 'No such cutter.';
  if (!cutterOpen(s, c)) return unlockText(c.chapter) + '.';
  if (hired(s, c)) return c.name + ' already works for you.';
  const old = myCutter(s);
  if (old && CUTTERS.indexOf(c) < CUTTERS.indexOf(old)) return old.name + ' already cuts better than ' + c.name + '.';
  if (s.cash < c.hire) return 'You need $' + c.hire.toLocaleString() + ' to hire ' + c.name + '.';
  s.cash -= c.hire; s.cutters = [c.id];
  (s.log ||= []).push(`Hired ${c.name} (${c.title.toLowerCase()}) for $${c.hire}.` + (old ? ` ${old.name} moves on.` : ''));
  return '';
}

/** What cutting `st` with cutter `c` gives (pure, uses r for the dice). `estimate` uses the potential's middle. */
export function cutResult(st, c, r = Math.random, estimate = false, forceStep = null) {
  const y = c.yield[0] + r() * (c.yield[1] - c.yield[0]);
  const carat = Math.max(0.05, Math.round(st.carat * y * 100) / 100);
  const cut = estimate ? Object.keys(c.cuts)[Math.floor(Object.keys(c.cuts).length / 2)] : pickW(r, c.cuts);
  const pot = st.potential || {};
  const { uncut, potential, away, ...rest } = st;
  // one roll for the cutter's hand: a slip costs a step of quality, a fine cut lifts one (estimates assume neither)
  const hand = estimate ? 0.5 : r(), step = forceStep ?? (hand < (c.slip || 0) ? -1 : hand > 1 - (c.bump || 0) ? 1 : 0);
  const shift = (list, v) => list[Math.max(0, Math.min(list.length - 1, list.indexOf(v) - step))]; // lists are best first
  if (st.kind === 'diamond') return { ...rest, carat, color: pot.color || 'H', clarity: shift(CLARITIES, pot.clarity || 'SI1'), cut };
  return { ...rest, carat, grade: shift([...GRADES].reverse(), pot.grade || 'AA') };
}

/** The cut stone's likely worth with cutter `c`, less the fee: middle yield and cut, slips counted at their odds. */
export function cutNet(st, c) {
  const mid = stoneValue(cutResult(st, c, () => 0.5, true));
  const slipped = stoneValue(cutResult(st, c, () => 0.5, true, -1));
  return Math.round(mid * (1 - (c.slip || 0)) + slipped * (c.slip || 0)) - cutFee(c, st);
}
/** True when the rough is likely worth more as is than what `c` would hand back after the fee. */
export const cutLoses = (st, c) => isUncut(st) && cutNet(st, c) < roughValue(st);

/** Send a rough stone to a hired cutter. Pays the fee now; the stone comes back cut after c.days. */
export function sendToCutter(s, stoneId, cutterId) {
  const st = (s.stones || []).find((x) => x.id === stoneId), c = cutterById(cutterId);
  if (!st || !isUncut(st)) return 'That isn’t a rough stone.';
  if (isAway(st)) return 'It’s already out.';
  if (!c || !hired(s, c)) return 'Hire a cutter first.';
  const fee = cutFee(c, st);
  if (s.cash < fee) return 'The cut costs $' + fee + '.';
  s.cash -= fee;
  st.away = { type: 'cut', who: c.id, sent: s.day, ready: s.day + c.days, fee };
  (s.log ||= []).push(`Sent ${describeRough(st)} to ${c.name} for cutting ($${fee}).`);
  return '';
}

/** Send a cut stone out for grading. */
export function sendToLab(s, stoneId, speed = 'standard') {
  const st = (s.stones || []).find((x) => x.id === stoneId);
  const why = canCertify(st); if (why) return why;
  const sp = CERT_SPEEDS[speed] || CERT_SPEEDS.standard, fee = certFee(st, speed);
  if (s.cash < fee) return 'Grading costs $' + fee + '.';
  s.cash -= fee;
  st.away = { type: 'cert', who: LAB.short, speed, sent: s.day, ready: s.day + sp.days, fee };
  (s.log ||= []).push(`Sent ${describeStone(st)} to the lab for grading ($${fee}, ${sp.label.toLowerCase()}).`);
  return '';
}

/** Bring back every stone whose job is done. Mutates s. Returns [{ type, stone, text }]. Safe to call any time. */
export function settleJobs(s) {
  const out = [];
  (s.stones || []).forEach((st, i) => {
    const a = st.away; if (!a || s.day < a.ready) return;
    if (a.type === 'cut') {
      const c = cutterById(a.who) || CUTTERS[0];
      const r = seeded(a.sent * 7717 + st.carat * 1000 + i * 131 + st.id.charCodeAt(1));
      const cut = cutResult(st, c, r);
      cut.cutBy = c.id; cut.cutDay = s.day; cut.roughCarat = st.carat; cut.claimedText = describeStone(cut);
      s.stones[i] = cut;
      const text = `${c.name} finished your ${GEMS[st.kind].name.toLowerCase()}: ${describeStone(cut)}.`;
      out.push({ type: 'cut', stone: cut, text }); (s.log ||= []).push(text);
    } else if (a.type === 'cert') {
      delete st.away;
      const no = LAB.short + '-' + (s.day * 1000 + ((st.id.charCodeAt(1) * 37 + i * 211) % 1000));
      st.cert = { lab: LAB.name, no, day: s.day };
      st.checked = { ...(st.checked || {}), cert: no };
      const wasClaim = st.claimed && st.claimed !== st.kind;
      st.claimed = st.kind; st.claimedText = describeStone(st); st.revealed = true;
      const text = wasClaim
        ? `Lab report ${no} is back: it’s ${describeStone(st)}, not what the seller said.`
        : `Lab report ${no} is back: ${describeStone(st)}, certified.`;
      out.push({ type: 'cert', stone: st, text, fake: !!GEMS[st.kind].fakeOf || wasClaim }); (s.log ||= []).push(text);
    }
  });
  return out;
}

/** Friendly status of a stone that's out. */
export function awayText(s, st) {
  const a = st.away; if (!a) return '';
  const n = a.ready - s.day, when = n <= 0 ? 'ready now' : n === 1 ? 'back tomorrow' : 'back ' + dayName(a.ready);
  return (a.type === 'cut' ? 'At ' + (cutterById(a.who)?.name || 'the cutter') : 'At the lab') + ', ' + when;
}

// ---------- the Gems overlay ----------
const CSS = `
.ddg-btn{position:fixed;top:94px;left:12px;z-index:60;font:700 14px Nunito,system-ui,sans-serif;color:#fbf5e6;background:rgba(22,15,12,.72);
  border:2px solid rgba(232,184,62,.55);border-radius:10px;padding:6px 12px;cursor:pointer;backdrop-filter:blur(4px);display:flex;gap:6px;align-items:center}
.ddg-btn.compact{top:10px;left:160px}
.ddg-btn:hover{border-color:#e8b83e;background:rgba(46,35,29,.9)}
.ddg-btn .n{background:#7fd0a8;color:#160f0c;border-radius:9px;padding:0 7px;font-weight:900}
.ddg-veil{position:fixed;inset:0;z-index:70;background:rgba(14,9,7,.62);backdrop-filter:blur(3px);display:none;align-items:center;justify-content:center}
.ddg-veil.on{display:flex}
.ddg-card{width:min(640px,95vw);max-height:88vh;overflow:auto;background:#fbf5e6;color:#160f0c;border-radius:6px;padding:20px 22px 16px;position:relative;
  box-shadow:0 18px 50px rgba(0,0,0,.55);transform:rotate(-.3deg);font-family:Nunito,system-ui,sans-serif}
.ddg-h{font:400 34px 'Patrick Hand',cursive;line-height:1;margin:0 0 2px}
.ddg-sub{font:400 18px 'Patrick Hand',cursive;color:#5a4a3e;margin:0 0 8px}
.ddg-x{position:absolute;right:12px;top:10px;font:900 18px Nunito;border:2px solid #160f0c;border-radius:8px;background:#fff;cursor:pointer;width:32px;height:32px}
.ddg-tabs{display:flex;gap:6px;margin:6px 0 10px;flex-wrap:wrap}
.ddg-tabs button{font:900 14px Nunito;padding:6px 12px;border:2px solid #160f0c;border-radius:8px;background:#fff;cursor:pointer;box-shadow:0 3px 0 #160f0c}
.ddg-tabs button.on{background:#e8b83e}
.ddg-sec{font:900 12px Nunito;letter-spacing:.08em;text-transform:uppercase;color:#7a2e1e;margin:12px 0 4px}
.ddg-row{display:flex;justify-content:space-between;align-items:center;gap:10px;border:2px solid #160f0c;border-radius:10px;background:#fff;padding:8px 10px;margin:6px 0;box-shadow:0 3px 0 #160f0c}
.ddg-row.off{opacity:.55;box-shadow:none;border-style:dashed}
.ddg-nm{font:400 22px 'Patrick Hand',cursive;line-height:1.05}
.ddg-meta{font:400 16px 'Patrick Hand',cursive;color:#5a4a3e}
.ddg-acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.ddg-acts button,.ddg-acts select{font:800 13px Nunito;padding:6px 9px;border-radius:8px;border:2px solid #160f0c;background:#f6e7bf;color:#160f0c;cursor:pointer;white-space:nowrap}
.ddg-acts button:hover{background:#e8b83e}
.ddg-acts button:disabled{opacity:.45;cursor:default;background:#eee}
.ddg-badge{display:inline-block;font:900 11px Nunito;letter-spacing:.06em;text-transform:uppercase;border:2px solid currentColor;border-radius:5px;padding:1px 5px;margin-left:6px;vertical-align:2px}
.ddg-badge.uncut{color:#8a5a1a}.ddg-badge.cert{color:#1e5a3e}.ddg-badge.away{color:#2f5fb8}.ddg-badge.loss{color:#a8221a}
.ddg-acts button.loss{border-color:#a8221a;color:#a8221a}
.ddg-msg{font:400 19px 'Patrick Hand',cursive;color:#1e5a3e;min-height:22px;margin:4px 0}
.ddg-msg.red{color:#a8221a}
.ddg-empty{font:400 19px 'Patrick Hand',cursive;color:#7a6a5e;margin:10px 0}
.ddg-quip{font:400 16px 'Patrick Hand',cursive;color:#7a6a5e;font-style:italic}
`;
const esc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const money = (v) => '$' + Math.round(v).toLocaleString();

/** Stone label for the overlay, with what the player believes it is until it's been checked. */
function stoneName(st) {
  if (isUncut(st)) return describeRough(st);
  const checked = Object.keys(st.checked || {}).length > 0 || st.revealed === true;
  return checked ? describeStone(st) : (st.claimedText || describeStone({ ...st, kind: st.claimed || st.kind })) + ' ?';
}

/** Adds the Gems button (rough stones, cutters, lab) to the page. Returns { open, close, refresh, isOpen }. */
export function installLapidary({ scene = 'counter', getState = load, onChange = null } = {}) {
  if (!document.getElementById('ddg-style')) { const st = document.createElement('style'); st.id = 'ddg-style'; st.textContent = CSS; document.head.appendChild(st); }
  const btn = document.createElement('button'); btn.className = 'ddg-btn' + (scene === 'design' ? ' compact' : ''); btn.id = 'ddg-open'; btn.type = 'button';
  const veil = document.createElement('div'); veil.className = 'ddg-veil'; veil.id = 'ddg-veil';
  veil.innerHTML = '<div class="ddg-card" role="dialog" aria-modal="true" aria-label="Gems: cutting and grading"><button class="ddg-x" type="button" aria-label="Close">✕</button><div class="ddg-body"></div></div>';
  document.body.append(btn, veil);
  const body = veil.querySelector('.ddg-body');
  let tab = 'stones', msg = '', msgRed = false;

  function commit(text, red = false) { const s = getState(); save(s); onChange?.(s); msg = text; msgRed = red; refresh(); }
  function settle() {
    const s = getState(), done = settleJobs(s);
    if (done.length) { save(s); onChange?.(s); msg = done.map((d) => d.text).join(' '); msgRed = done.some((d) => d.fake); sfx('cash', { vol: 0.5 }); }
  }

  function stonesView(s) {
    const loose = (s.stones || []).filter((x) => !x.melee);
    const rough = loose.filter(isUncut), cut = loose.filter((x) => !isUncut(x));
    const crew = myCutter(s) ? [myCutter(s)] : [];
    const row = (st) => {
      let badges = '', acts = '', lossNote = '';
      if (isAway(st)) badges += `<span class="ddg-badge away">${esc(awayText(s, st))}</span>`;
      else if (isUncut(st)) {
        badges += '<span class="ddg-badge rough">Uncut</span>';
        const losers = crew.filter((c) => cutLoses(st, c));
        if (crew.length && losers.length === crew.length) badges += '<span class="ddg-badge loss">Worth more uncut</span>';
        acts = crew.length
          ? crew.map((c) => `<button data-cut="${st.id}" data-who="${c.id}" ${s.cash < cutFee(c, st) ? 'disabled' : ''}${cutLoses(st, c) ? ` class="loss" title="${esc(c.name.split(' ')[0])}’s cut is likely worth less than this rough, after the fee"` : ''}>✂ ${esc(c.name.split(' ')[0])} · ${money(cutFee(c, st))} · ${c.days}d${cutLoses(st, c) ? ' ⚠' : ''}</button>`).join('')
          : '<button data-tab="cutters">Hire a cutter →</button>';
        if (losers.length) lossNote = losers.length === crew.length
          ? ' · Worth more uncut: ' + losers[0].name.split(' ')[0] + '’s cut likely won’t beat that after the fee'
          : '';
      } else {
        if (isCertified(st)) badges += '<span class="ddg-badge cert">Certified</span>';
        const why = canCertify(st);
        if (!why) acts = Object.entries(CERT_SPEEDS).map(([k, sp]) => `<button data-cert="${st.id}" data-speed="${k}" ${s.cash < certFee(st, k) ? 'disabled' : ''}>🔬 ${sp.label} · ${money(certFee(st, k))} · ${sp.days}d</button>`).join('');
      }
      const worth = isUncut(st) ? 'Rough, worth about ' + money(roughValue(st)) + ' as is' + lossNote : isAway(st) ? '' : (isCertified(st) ? 'Lab report ' + esc(st.cert.no) + ' · worth ' + money(stoneValue(st)) : !(Object.keys(st.checked || {}).length || st.revealed === true) ? 'Unchecked. The lab will say what it really is' : 'No lab report yet · worth ' + money(stoneValue(st)) + ', about ' + money(stoneValue({ ...st, cert: { no: '?' } })) + ' certified');
      return `<div class="ddg-row${isAway(st) ? ' off' : ''}"><div><div class="ddg-nm">${esc(stoneName(st))}${badges}</div><div class="ddg-meta">${worth}</div></div><div class="ddg-acts">${acts}</div></div>`;
    };
    return `<div class="ddg-sec">Rough from the mine · ${rough.length}</div>`
      + (rough.length ? rough.map(row).join('') : '<div class="ddg-empty">No rough yet. The hole in the back room floor leads down to the mine.</div>')
      + `<div class="ddg-sec">Cut stones · ${cut.length}</div>`
      + `<div class="ddg-meta">The ${LAB.name} grades a cut stone and reports what it really is. Certified stones are worth ${Math.round((CERT_BONUS - 1) * 100)}% more and sell online as raw stock. Uncut stones can’t be sold online.</div>`
      + (cut.length ? cut.map(row).join('') : '<div class="ddg-empty">No loose cut stones.</div>');
  }

  function cuttersView(s) {
    const ch = storyChapter(s);
    return `<div class="ddg-meta">Chapter ${ch}: ${esc(CHAPTERS[ch].title)}. Better cutters take your calls as the shop’s name grows.</div>`
      + CUTTERS.filter((c) => !myCutter(s) || CUTTERS.indexOf(c) >= CUTTERS.indexOf(myCutter(s))).map((c) => {
        const mine = hired(s, c), open = mine || cutterOpen(s, c);
        const best = Object.keys(c.cuts).slice(-1)[0];
        const hand = c.slip ? `slips on ${Math.round(c.slip * 100)}% of stones` : `lifts quality on ${Math.round(c.bump * 100)}% of stones`;
        const meta = `Keeps ${Math.round(c.yield[0] * 100)}–${Math.round(c.yield[1] * 100)}% of the weight · cuts up to ${best.toLowerCase()} · ${hand} · ${c.days} days · ${Math.round(c.fee[1] * 100)}% of the stone’s value (min $${c.fee[0]})`;
        const act = mine ? '<span class="ddg-badge cert">Your cutter</span>'
          : open ? `<button data-hire="${c.id}" ${s.cash < c.hire ? 'disabled' : ''}>Hire · ${money(c.hire)}</button>`
          : `<span class="ddg-meta">🔒 ${esc(unlockText(c.chapter))}</span>`;
        return `<div class="ddg-row${open ? '' : ' off'}"><div><div class="ddg-nm">${esc(c.name)} <span class="ddg-meta">· ${esc(c.title)}</span></div><div class="ddg-meta">${meta}</div>${open ? `<div class="ddg-quip">“${esc(c.quip)}”</div>` : ''}</div><div class="ddg-acts">${act}</div></div>`;
      }).join('');
  }

  function refresh(badgeOnly = false) {
    const s = getState();
    const rough = (s.stones || []).filter((x) => isUncut(x) && !isAway(x)).length, away = (s.stones || []).filter(isAway).length;
    btn.innerHTML = (scene === 'design' ? '💎' : '💎 Gems') + ' <span class="n">' + (rough + away) + '</span>';
    btn.title = rough + ' rough stone' + (rough === 1 ? '' : 's') + ' to cut, ' + away + ' out at the cutter or lab';
    if (badgeOnly || !veil.classList.contains('on')) return;
    body.innerHTML = `<div class="ddg-h">Gems</div><div class="ddg-sub">Day ${s.day} · cash ${money(s.cash)} · cutting and grading</div>
      <div class="ddg-tabs"><button data-tab="stones" class="${tab === 'stones' ? 'on' : ''}">Stones</button><button data-tab="cutters" class="${tab === 'cutters' ? 'on' : ''}">Cutters</button>${scene !== 'mine' ? '<button data-go="mine.html">⛏ Down to the mine</button>' : ''}</div>
      <div class="ddg-msg${msgRed ? ' red' : ''}">${esc(msg)}</div>` + (tab === 'stones' ? stonesView(s) : cuttersView(s));
  }
  function open(t) { if (t) tab = t; msg = ''; msgRed = false; settle(); veil.classList.add('on'); refresh(); sfx('page'); }
  function close() { if (veil.classList.contains('on')) sfx('close'); veil.classList.remove('on'); }
  btn.onclick = (e) => { e.stopPropagation(); open(); };
  veil.querySelector('.ddg-x').onclick = close;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const s = getState();
    if (b.dataset.tab) { tab = b.dataset.tab; msg = ''; sfx('page'); return refresh(); }
    if (b.dataset.go) { save(s); location.href = b.dataset.go; return; }
    if (b.dataset.hire) { const why = hireCutter(s, b.dataset.hire); if (!why) sfx('deal'); return commit(why || cutterById(b.dataset.hire).name + ' is your cutter now. Send them rough from the Stones tab.', !!why); }
    if (b.dataset.cut) { const why = sendToCutter(s, b.dataset.cut, b.dataset.who); if (!why) sfx('order'); return commit(why || 'Sent to ' + cutterById(b.dataset.who).name + '.', !!why); }
    if (b.dataset.cert) { const why = sendToLab(s, b.dataset.cert, b.dataset.speed); if (!why) sfx('order'); return commit(why || 'Couriered to the ' + LAB.name + '.', !!why); }
  });
  veil.addEventListener('pointerdown', (e) => { if (e.target === veil) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && veil.classList.contains('on')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);
  for (const t of ['pointerdown', 'pointerup', 'click', 'pointermove', 'wheel']) veil.addEventListener(t, (e) => e.stopPropagation());
  settle(); refresh();
  setInterval(() => refresh(true), 1500);
  const api = { open, close, refresh, settle, get isOpen() { return veil.classList.contains('on'); } };
  window.__gems = api;
  return api;
}

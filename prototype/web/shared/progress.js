// The shop's long game: running stats, reputation ranks and their perks, goals with rewards, and bench skill.
// Plain rules on the save (no DOM, no three.js), so it can be unit-tested in node. The Shop book (shopbook.js) draws it.
//   s.stats   counters that only go up (bump(s, 'sold'))
//   s.rankMax the best rank reached: a dip in reputation never takes a perk away
//   s.goals   { [goalId]: day it was collected }
//   s.skill   { shape, solder, set, polish }: experience from work at the bench

// ---------- running stats ----------
const STATS = ['sold', 'earned', 'orders', 'crafted', 'masterworks', 'perfects', 'caught', 'stolen', 'haggles', 'pitches', 'found', 'pockets', 'cut', 'certified', 'treats'];
/** The save's counters, created on first use. Older saves get theirs worked out from what they already hold. */
export function statsOf(s) {
  if (!s.stats) {
    const pieces = s.pieces || [], sold = pieces.filter((p) => p.status === 'sold'), made = pieces.filter((p) => p.designId);
    s.stats = {
      sold: sold.length, earned: sold.reduce((a, p) => a + (p.soldFor || 0), 0), orders: (s.commissions || []).filter((c) => c.status === 'delivered').length,
      crafted: made.length, masterworks: made.filter((p) => p.grade === 'Masterwork').length,
      found: s.mine?.found || 0, cut: (s.stones || []).filter((x) => x.cutBy).length, certified: (s.stones || []).filter((x) => x.cert).length,
    };
  }
  for (const k of STATS) s.stats[k] ??= 0;
  return s.stats;
}
export const bump = (s, key, n = 1) => { statsOf(s)[key] = (s.stats[key] || 0) + n; };

// ---------- reputation ranks ----------
export const RANKS = [
  { rep: 0, name: 'New face', perk: 'You’re open. That’s a start.' },
  { rep: 15, name: 'Known on the block', perk: 'Clients leave a 25% deposit on orders.' },
  { rep: 30, name: 'Trusted jeweler', perk: 'Sellers give you one more try at haggling.' },
  { rep: 50, name: 'A name in the trade', perk: 'One more buyer comes in every afternoon.' },
  { rep: 75, name: 'District favourite', perk: 'Clients leave a 30% deposit on orders.' },
  { rep: 110, name: 'Fifth Avenue name', perk: 'Order budgets are 15% bigger.' },
  { rep: 160, name: 'Legend of the district', perk: 'Every buyer will pay 5% more.' },
];
/** The rank the current reputation earns. */
export const rankNow = (s) => RANKS.reduce((a, r, i) => ((s.rep || 0) >= r.rep ? i : a), 0);
/** The best rank reached so far: perks go by this one. */
export function rankOf(s) { const n = Math.max(rankNow(s), s.rankMax || 0); s.rankMax = n; return n; }
export const depositRate = (s) => { const r = rankOf(s); return r >= 4 ? 0.3 : r >= 1 ? 0.25 : 0.2; };
/** { rank, next, frac, left }: progress from the current rank to the next one. */
export function rankProgress(s) {
  const i = rankNow(s), next = RANKS[i + 1] || null, from = RANKS[i].rep;
  return { rank: RANKS[i], index: i, next, frac: next ? Math.max(0, Math.min(1, ((s.rep || 0) - from) / (next.rep - from))) : 1, left: next ? next.rep - (s.rep || 0) : 0 };
}

// ---------- goals ----------
const st = (k) => (s) => statsOf(s)[k];
const G = (id, title, text, have, need, cash, rep = 0) => ({ id, title, text, have, need, cash, rep });
// Grouped by what they teach; the first group is a gentle first week.
export const GOALS = [
  G('make1', 'First piece', 'Make a piece at the workbench.', st('crafted'), 1, 60),
  G('sell1', 'First sale', 'Sell a piece from the display case.', st('sold'), 1, 60),
  G('order1', 'Made to order', 'Deliver a commission.', st('orders'), 1, 100, 1),
  G('catch1', 'Sharp eyes', 'Call out a seller’s lie.', st('caught'), 1, 80),
  G('mine1', 'Down the hole', 'Dig up 5 rough stones.', st('found'), 5, 80),
  G('make10', 'Steady hands', 'Make 10 pieces.', st('crafted'), 10, 250, 1),
  G('master1', 'Masterwork', 'Make a Masterwork piece.', st('masterworks'), 1, 150, 1),
  G('master10', 'Master of the bench', 'Make 10 Masterworks.', st('masterworks'), 10, 1200, 3),
  G('perfect25', 'Perfect timing', 'Land 25 perfect strikes at the bench.', st('perfects'), 25, 200),
  G('sell15', 'Regular trade', 'Sell 15 pieces.', st('sold'), 15, 400, 1),
  G('sell60', 'The busiest case in town', 'Sell 60 pieces.', st('sold'), 60, 2500, 3),
  G('earn10k', 'Ten thousand', 'Earn $10,000 from sales.', st('earned'), 10000, 500, 1),
  G('earn100k', 'Six figures', 'Earn $100,000 from sales.', st('earned'), 100000, 5000, 4),
  G('order5', 'Word of mouth', 'Deliver 5 commissions.', st('orders'), 5, 400, 2),
  G('order20', 'By appointment', 'Deliver 20 commissions.', st('orders'), 20, 2000, 4),
  G('catch8', 'Nobody’s fool', 'Call out 8 lies.', st('caught'), 8, 500, 2),
  G('hot3', 'Friend of the detective', 'Report 3 stolen pieces.', st('stolen'), 3, 300, 2),
  G('talk10', 'Good listener', 'Find 10 things customers love about a piece.', st('pitches'), 10, 250, 1),
  G('mine40', 'Miner’s lungs', 'Dig up 40 rough stones.', st('found'), 40, 600, 1),
  G('pocket3', 'Crystal pockets', 'Break open 3 crystal pockets in the mine.', st('pockets'), 3, 500, 1),
  G('cut10', 'From rough to ready', 'Have 10 stones cut.', st('cut'), 10, 400, 1),
  G('cert5', 'Papers in order', 'Get 5 stones certified by the lab.', st('certified'), 5, 400, 1),
  G('friends3', 'Regulars', 'Reach 3 hearts with 3 people.', (s) => Object.values(s.clients || {}).filter((c) => (c.trust || 0) >= 60).length, 3, 600, 2),
  G('cat', 'Shop cat', 'Adopt the stray that hangs around the window.', (s) => (s.cat?.adopted ? 1 : 0), 1, 100, 1),
  G('move1', 'A door of your own', 'Move to a bigger shop.', (s) => +s.tier || 0, 1, 500, 2),
  G('move3', 'Fifth Avenue', 'Open the Fifth Avenue salon.', (s) => +s.tier || 0, 3, 10000, 5),
];
/** { have, need, done, claimed } for one goal. */
export function goalState(s, g) {
  const have = Math.min(g.need, Math.max(0, g.have(s) || 0));
  return { have, need: g.need, done: have >= g.need, claimed: !!(s.goals || {})[g.id] };
}
export const goalsReady = (s) => GOALS.filter((g) => { const x = goalState(s, g); return x.done && !x.claimed; });
/** The next few goals to work on, nearest to done first (for the ledger and the Shop book). */
export const goalsNext = (s, n = 3) => GOALS.map((g) => ({ g, ...goalState(s, g) })).filter((x) => !x.done && !x.claimed).slice(0, 8).sort((a, b) => b.have / b.need - a.have / a.need).slice(0, n);
/** Collect a finished goal's reward. Returns the goal, or null. */
export function claimGoal(s, id) {
  const g = GOALS.find((x) => x.id === id); if (!g) return null;
  const x = goalState(s, g); if (!x.done || x.claimed) return null;
  (s.goals ||= {})[id] = s.day || 1;
  s.cash += g.cash; s.rep += g.rep;
  (s.log ||= []).push(`Goal reached: ${g.title}. +$${g.cash}${g.rep ? ', rep +' + g.rep : ''}.`);
  return g;
}

// ---------- bench skill ----------
// Every stage you finish teaches you something. A level makes that stage's gold zone 6% wider.
export const SKILLS = { shape: 'Shaping', solder: 'Soldering', set: 'Stone setting', polish: 'Polishing' };
const LEVEL_XP = [0, 10, 28, 60, 110];
export const SKILL_NAMES = ['Learner', 'Handy', 'Skilled', 'Expert', 'Master'];
export function skillOf(s, key) {
  const xp = (s.skill || {})[key] || 0, level = LEVEL_XP.reduce((a, x, i) => (xp >= x ? i : a), 0), next = LEVEL_XP[level + 1];
  return { xp, level, name: SKILL_NAMES[level], next: next ?? null, frac: next ? (xp - LEVEL_XP[level]) / (next - LEVEL_XP[level]) : 1 };
}
export const skillWiden = (s, key) => 1 + 0.06 * skillOf(s, key).level;
/** Add experience. Returns the new level when it went up, else 0. */
export function train(s, key, xp) {
  const was = skillOf(s, key).level; (s.skill ||= {})[key] = Math.round(((s.skill[key] || 0) + xp) * 10) / 10;
  const now = skillOf(s, key).level; return now > was ? now : 0;
}

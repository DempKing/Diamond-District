// People remember you. Every customer and dealer has a record in the save: how often you've met, what they've spent,
// how much they trust you (0-100, shown as up to five hearts) and which of their tastes you've found out.
//   s.clients[who] = { met, bought, spent, sold, trust, known: [tags], last: day, lastPiece }
import { buyerTastes } from '../counter-data.js';

export function clientOf(s, who) {
  const c = ((s.clients ||= {})[who] ||= {});
  c.met ??= 0; c.bought ??= 0; c.spent ??= 0; c.sold ??= 0; c.trust ??= 0; c.known ??= []; c.last ??= 0;
  return c;
}
/** 0..5 hearts. Reads without creating a record. */
export const hearts = (s, who) => Math.floor(Math.min(100, s.clients?.[who]?.trust || 0) / 20);
export function warm(s, who, n) { const c = clientOf(s, who); c.trust = Math.max(0, Math.min(100, c.trust + n)); return c; }
export function learn(s, who, tag) { const c = clientOf(s, who); if (c.known.includes(tag)) return false; c.known.push(tag); return true; }
/** Someone walked up to the counter (counted once a day). */
export function meet(s, who) { const c = clientOf(s, who); if (c.last !== s.day) { c.met += 1; c.last = s.day; } return c; }

// What hearts are worth.
export const payBonus = (s, who) => 1 + 0.02 * hearts(s, who); // buyers will stretch a little for someone they trust
export const dealerCut = (s, who) => 1 - 0.015 * hearts(s, who); // dealers ask a little less
export const extraPatience = (s, who) => (hearts(s, who) >= 3 ? 1 : 0);
export const WHAT_HEARTS_DO = 'Each heart: buyers pay up to 2% more and dealers ask 1.5% less. From three hearts they are more patient, and clients forgive a late order by a day.';

/** The tastes a customer has, split into what you know and how many are still a mystery. The first is always plain from what they say. */
export function tastes(s, who, likes = []) {
  const known = s.clients?.[who]?.known || [];
  const open = likes.filter((t, i) => i === 0 || known.includes(t));
  return { open, hidden: likes.length - open.length };
}

/** Buyers you know who'd like a piece with these tags, best match first: [{ who, why: [tags] }]. Only uses tastes you've found out. */
export function admirers(s, tags, grade = 'Fine', value = 0) {
  return Object.entries(buyerTastes()).filter(([w]) => (s.clients?.[w]?.met || 0) > 0).map(([who, t]) => {
    const why = tastes(s, who, t.likes).open.filter((x) => tags.includes(x));
    return { who, why, ok: why.length && value <= t.budget[1] * 1.15 && (!t.minGrade || !['Rough', 'Standard'].includes(grade)) };
  }).filter((x) => x.ok).sort((a, b) => b.why.length - a.why.length);
}

// ---------- sales talk ----------
// What you can say about a piece, by tag. The customer either lights up or doesn't.
export const PITCH = {
  classic: 'It never goes out of style', vintage: 'It has old-world charm', bold: 'It gets noticed', minimal: 'It’s clean and simple', statement: 'It’s a showpiece', flashy: 'Look at it sparkle',
  gold: 'Feel that weight, real gold', silver: 'Bright, honest silver', white: 'That cool white metal', platinum: 'Solid platinum', rose: 'Such a warm rose colour',
  diamond: 'Those are real diamonds', sapphire: 'See how blue that sapphire is', ruby: 'That red is all ruby', emerald: 'A garden inside that emerald', garnet: 'Deep red garnet', amethyst: 'Royal purple amethyst', topaz: 'Topaz, clear as ice', pearl: 'A pearl with real glow',
  ring: 'A ring you’d never take off', pendant: 'It sits just right on the neck', earrings: 'They catch the light when you turn', bracelet: 'It moves with your wrist', necklace: 'It frames the whole face',
};
/** Up to `n` things worth saying about a piece: always one that would land (if any would), mixed in with others. `r` is a 0..1 roll. */
export function pitchesFor(info, likes, said = [], r = Math.random, n = 3) {
  const can = info.tags.filter((t) => PITCH[t] && !said.includes(t)), hit = can.filter((t) => likes.includes(t)), miss = can.filter((t) => !likes.includes(t));
  const take = (a) => a.splice(Math.floor(r() * a.length), 1)[0], out = [];
  if (hit.length) out.push(take(hit));
  while (out.length < n && miss.length) out.push(take(miss));
  while (out.length < n && hit.length) out.push(take(hit));
  return out.map((t) => [r(), t]).sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}

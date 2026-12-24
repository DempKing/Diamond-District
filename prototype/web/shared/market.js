// The world outside: what's in fashion, the morning news, and how metal prices have moved.
// Everything is rolled from the day and the save's seed, so a day always reads the same and "Restart today" changes nothing.
import { seeded, METALS } from './state.js';

const roll = (s, day, salt) => seeded(day * 6151 + salt * 379 + ((s.seed || 0) % 999983) * 13);
const pick = (r, a) => a[Math.floor(r() * a.length)];

// ---------- fashion ----------
export const TREND_DAYS = 5;
const TRENDS = [
  ['sapphire', 'Sapphires', 'Everyone wants blue this week.'], ['ruby', 'Rubies', 'Red is on every magazine cover.'], ['emerald', 'Emeralds', 'A film star wore green to a premiere.'],
  ['diamond', 'Diamonds', 'Proposal season is on.'], ['pearl', 'Pearls', 'Grandmother’s pearls are cool again.'], ['garnet', 'Garnets', 'Deep red stones suit the season.'], ['amethyst', 'Amethysts', 'Purple is the colour of the week.'],
  ['vintage', 'Vintage style', 'Old-world pieces are all the rage.'], ['minimal', 'Simple pieces', 'Less is more, say the papers.'], ['bold', 'Bold pieces', 'Big and heavy is in.'],
  ['rose', 'Rose gold', 'Warm pink gold is everywhere.'], ['silver', 'Silver', 'Silver looks fresh again.'], ['earrings', 'Earrings', 'Short hair, long earrings.'], ['bracelet', 'Bracelets', 'Stacked wrists are the look.'],
];
export const TREND_BONUS = 0.15;
/** What's in fashion today: { tag, name, why, left } or null in the first three days. */
export function trendOf(s, day = s.day) {
  if (day < 4) return null;
  const n = Math.floor((day - 4) / TREND_DAYS), at = (k) => (k < 0 ? -1 : Math.floor(roll(s, k, 71)() * TRENDS.length));
  let i = at(n); if (i === at(n - 1)) i = (i + 5) % TRENDS.length; // never the same thing twice running
  const [tag, name, why] = TRENDS[i];
  return { tag, name, why, left: TREND_DAYS - ((day - 4) % TREND_DAYS) };
}
export const trendMult = (s, tags = []) => { const t = trendOf(s); return t && tags.includes(t.tag) ? 1 + TREND_BONUS : 1; };

// ---------- the morning paper ----------
// buyers / orders: extra visitors this afternoon. metal: [family, factor] on today's price. stones: factor on certified stones. fakes: a warning only.
const NEWS = [
  { id: 'tourists', head: 'Tour buses fill the district', text: 'More people than usual will be browsing this afternoon.', buyers: 2 },
  { id: 'rain', head: 'Rain all day', text: 'Fewer buyers, but nobody is in a hurry to go back outside.', buyers: -1, patience: 1 },
  { id: 'wedding', head: 'Wedding fair in town', text: 'Someone will want something made.', orders: 1 },
  { id: 'goldup', head: 'Gold jumps overnight', text: 'Gold costs more today. A good day to sell spare metal.', metal: ['gold', 1.07] },
  { id: 'golddown', head: 'Gold slides', text: 'Gold is cheap today. Stock up.', metal: ['gold', 0.93] },
  { id: 'silverdown', head: 'Silver mine reopens', text: 'Silver is a bargain today.', metal: ['silver', 0.85] },
  { id: 'platup', head: 'Car makers buy up platinum', text: 'Platinum costs more today.', metal: ['platinum', 1.08] },
  { id: 'stonesale', head: 'Gem importers clear their shelves', text: 'Certified stones on the terminal are 10% off today.', stones: 0.9 },
  { id: 'payday', head: 'Bonus day on Wall Street', text: 'People have a little more to spend this afternoon.', spend: 1.12 },
];
const QUIET = ['Mayor cuts a ribbon, drops the scissors', 'Pigeon rides the subway, pays no fare', 'Deli on Mott Street claims largest pickle', 'Lost umbrella reunited with owner', 'Chess in the park ends in a draw, again', 'Bakery runs out of rolls by nine'];
const FIRST = [
  { id: 'open', head: 'New jeweler opens on Canal Street', text: 'Neighbours wonder how long this one will last.' },
  { id: 'fakes', head: 'Fake gold going around', text: 'Shopkeepers are told to test chains with acid.' },
  { id: 'theft', head: 'Jewel thief still at large', text: 'Police ask shops to check the hot sheet.' },
];
/** Today's front page. Saturdays are always busy. */
export function newsOf(s, day = s.day) {
  if (day <= 3) return FIRST[day - 1];
  const r = roll(s, day, 29), x = r();
  if (x < 0.55) return pick(r, NEWS);
  if (day % 7 === 6) return { id: 'saturday', head: 'Fine Saturday ahead', text: 'Saturdays bring more shoppers to the district.' };
  return { id: 'quiet', head: pick(r, QUIET), text: 'A normal day of business.' };
}
/** How today changes the afternoon: { buyers, orders, patience, spend }. */
export function crowdOf(s, day = s.day) {
  const n = newsOf(s, day);
  return { buyers: (n.buyers || 0) + (day > 3 && day % 7 === 6 ? 1 : 0), orders: n.orders || 0, patience: n.patience || 0, spend: n.spend || 1 };
}
export const stoneSale = (s) => newsOf(s).stones || 1;

// ---------- metal prices ----------
const family = (k) => (k.startsWith('gold') ? 'gold' : k === 'platinum' ? 'platinum' : 'silver');
/** Call once each morning after driftPrices(): applies the news to today's prices and keeps ten days of history. */
export function openMarket(s) {
  const n = newsOf(s);
  if (n.metal) for (const k of Object.keys(s.prices)) if (family(k) === n.metal[0]) s.prices[k] = Math.round(s.prices[k] * n.metal[1] * 100) / 100;
  s.priceLog = [...(s.priceLog || []).filter((x) => x.day !== s.day), { day: s.day, p: { ...s.prices } }].slice(-10);
}
/** 'low' | 'high' | '' against the catalogue price, for a hint beside today's price. */
export function priceMood(s, k) { const r = s.prices[k] / METALS[k].perGram; return r < 0.95 ? 'low' : r > 1.05 ? 'high' : ''; }
/** A text sparkline of recent prices for the green-screen terminal. */
export function spark(s, k) {
  const v = (s.priceLog || []).map((x) => x.p[k]).filter(Boolean); if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v);
  return v.map((x) => '▁▂▃▄▅▆▇█'[hi === lo ? 3 : Math.round(((x - lo) / (hi - lo)) * 7)]).join('');
}
/** 25 g or more in one order comes 3% cheaper. */
export const bulkPrice = (g, perGram) => Math.round(g * perGram * (g >= 25 ? 0.97 : 1));

// The shop cat: a stray that starts wandering into the shop after day 12.
// Greet it and pet it and it keeps coming back every now and then; after a few friendly visits the player is asked
// to adopt it. Once adopted it lives in the shop, asleep on its bed by the shop window all day.
// Pure rules and save data here (no 3D, no DOM); the counter scene draws it with ../cat-scene.js.
// Progress lives in the save (`G.cat`), so it is kept per save slot, reset with a new game and undone by "Restart day".
import { seeded, uid } from './state.js';
import { bump } from './progress.js';

export const CAT = {
  firstDay: 13, // "after the 12th day"
  friendsToAsk: 3, // friendly visits (greeted and petted) before it asks to stay
  names: ['Biscuit', 'Pickles', 'Marmalade', 'Nugget', 'Pumpkin', 'Clementine', 'Tofu', 'Waffles'],
};

/** The cat's record in a save, created on first use: { next, visits, friends, adopted, name, adoptedDay, asked, today }. */
export function catState(G) {
  G.cat ??= { next: CAT.firstDay, visits: 0, friends: 0, adopted: false, name: '', adoptedDay: 0, asked: 0, today: null };
  const c = G.cat;
  if (c.today && c.today.day !== G.day) { // a new day: book the next visit from how the last one went
    if (c.today.visit && !c.adopted && c.today.day >= c.next) {
      c.visits += 1;
      const r = seeded(c.today.day * 131 + 7)();
      c.next = c.today.day + (c.today.petted ? 2 + (r < 0.5 ? 0 : 1) : 3 + Math.floor(r * 3)); // friendly: back in 2-3 days, ignored: 3-5
    }
    c.today = null;
  }
  if (!c.today) {
    const visit = !c.adopted && G.day >= c.next;
    // the first visit is at midday, when the shop is quiet; later ones come at midday or in the afternoon
    const arrive = G.day === c.next && c.visits === 0 ? 'midday' : seeded(G.day * 977 + 3)() < 0.5 ? 'midday' : 'afternoon';
    c.today = { day: G.day, visit, arrive, arrived: false, left: false, greeted: false, petted: false, asked: false };
  }
  return c;
}

const ORDER = { morning: 0, midday: 1, afternoon: 2, evening: 3 };
/** Where the cat is right now for this phase: 'away' | 'visiting' | 'home' (adopted, on its bed). */
export function catWhere(G, phase) {
  const c = catState(G);
  if (c.adopted) return 'home';
  const t = c.today;
  if (!t.visit || t.left || phase === 'evening') return 'away';
  return (ORDER[phase] ?? 0) >= ORDER[t.arrive] ? 'visiting' : 'away';
}

/** Say hello. Returns false if there is nobody to greet. */
export function greetCat(G) { const c = catState(G); if (!c.today.visit || c.adopted) return false; c.today.greeted = true; return true; }

/** Pet it (after a hello). Counts a friendly visit once per day. Returns { ok, ask } where ask = time to offer adoption. */
export function petCat(G) {
  const c = catState(G), t = c.today;
  if (c.adopted) return { ok: true, ask: false };
  if (!t.visit || !t.greeted) return { ok: false, ask: false };
  if (!t.petted) { t.petted = true; c.friends += 1; }
  const ask = c.friends >= CAT.friendsToAsk && !t.asked;
  return { ok: true, ask };
}

/** The player answered the adoption question. `yes` adopts and names it. */
export function answerAdopt(G, yes, name) {
  const c = catState(G);
  c.today.asked = true; c.asked += 1;
  if (!yes) return c;
  c.adopted = true; c.adoptedDay = G.day;
  c.name = String(name || '').trim().slice(0, 18) || suggestName(G);
  return c;
}

// ---------- life with a shop cat ----------
// Once adopted it has a mood (0-100). Petting, treats and play lift it, a day alone lowers it. A happy cat greets
// customers (the first buyer of the afternoon is more patient) and sometimes brings up a pebble from the mine.
export const TREAT_COST = 5;
export const MOODS = [[75, 'purring'], [45, 'content'], [20, 'bored'], [0, 'sulking']];
export function catMood(G) {
  const c = catState(G); if (!c.adopted) return null;
  c.mood ??= 60; c.moodDay ??= G.day;
  if (G.day > c.moodDay) { c.mood = Math.max(0, c.mood - 14 * Math.min(4, G.day - c.moodDay)); c.moodDay = G.day; }
  return { value: c.mood, word: MOODS.find(([m]) => c.mood >= m)[1], happy: c.mood >= 45, today: c.today };
}
const lift = (G, n) => { catMood(G); G.cat.mood = Math.min(100, G.cat.mood + n); };
/** 'pet' | 'treat' | 'play', each once a day for the mood (a purr is always free). Returns '' or a reason. */
export function careFor(G, what) {
  const c = catState(G), t = c.today; if (!c.adopted) return 'It isn’t your cat yet.';
  const gain = { pet: 8, treat: 14, play: 12 }[what]; if (!gain) return '';
  if (what === 'treat') { if (t.treat) return c.name + ' has had enough treats today.'; if (G.cash < TREAT_COST) return 'No cash for treats.'; G.cash -= TREAT_COST; bump(G, 'treats'); }
  if (what === 'play' && t.play) return c.name + ' is worn out from playing.';
  if (!t[what]) { t[what] = true; lift(G, gain); }
  return '';
}
/** Once each morning: a happy cat may leave a pebble from the mine on the counter. Returns the rough stone or null. */
export function catGift(G) {
  const m = catMood(G); if (!m || m.today.giftDone) return null;
  m.today.giftDone = true;
  const r = seeded(G.day * 4513 + (G.seed || 0) % 9973); if (m.value < 60 || r() > 0.22) return null;
  const kind = ['garnet', 'amethyst', 'topaz', 'garnet', 'sapphire'][Math.floor(r() * 5)], grade = r() < 0.4 ? 'AAA' : 'AA';
  const st = { id: uid('r'), kind, uncut: true, carat: Math.round((1.5 + r() * 3) * 100) / 100, potential: { grade }, claimed: kind, claimedText: '', checked: {}, revealed: true, src: 'cat', level: 0, day: G.day, cost: 0 };
  (G.stones ||= []).push(st); return st;
}
/** Does the cat charm the first buyer this afternoon? */
export const catCharms = (G) => !!catMood(G)?.happy;

export const suggestName = (G) => CAT.names[(G.day * 7 + (G.shopName || '').length) % CAT.names.length];

// The shop cat: a stray that starts wandering into the shop after day 12.
// Greet it and pet it and it keeps coming back every now and then; after a few friendly visits the player is asked
// to adopt it. Once adopted it lives in the shop, asleep on its bed by the shop window all day.
// Pure rules and save data here (no 3D, no DOM); the counter scene draws it with ../cat-scene.js.
// Progress lives in the save (`G.cat`), so it is kept per save slot, reset with a new game and undone by "Restart day".
import { seeded } from './state.js';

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

export const suggestName = (G) => CAT.names[(G.day * 7 + (G.shopName || '').length) % CAT.names.length];

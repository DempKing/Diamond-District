// Shop locations: the player moves up from a pawn-street counter to a Fifth Avenue salon.
// Each move costs a move-in fee and needs some reputation. A bigger shop shows more pieces (display slots),
// brings new kinds of customers (see counter-data.js, BUYERS[..].tier and the estate broker) and costs more rent.
// Plain data + rules only (no three.js), so it can be unit-tested in node. The save keeps the current location in `tier`.

export const LOCATIONS = [
  // rows: rows of 6 in the main showcase. room: the store room's width and depth in metres (null = only the service
  // window). sideCases: glass counter cases of 4 along EACH side wall. slots = 6 * rows + 8 * sideCases.
  {
    id: 'corner', name: 'The corner counter', street: 'Canal Street',
    blurb: 'A pawn-street counter: you serve people through a window, with one display case on the sill.',
    cost: 0, rep: 0, rent: 50,
    rows: 1, room: null, sideCases: 0, slots: 6,
    newCustomers: [],
  },
  {
    id: 'mott', name: 'Mott Street shopfront', street: 'Mott Street',
    blurb: 'Your first real store: customers walk in off the street to a glass showcase at your counter, with a display case along each wall. Collectors and tech money drop by.',
    cost: 6000, rep: 25, rent: 120,
    rows: 1, room: { w: 5.0, d: 5.2 }, sideCases: 1, slots: 14,
    newCustomers: ['hale', 'dev'],
  },
  {
    id: 'row', name: '47th Street showroom', street: 'West 47th Street',
    blurb: 'A bigger showroom in the heart of the diamond district: green walls, a two-tier showcase and two cases down each side. Serious money walks in.',
    cost: 20000, rep: 45, rent: 300,
    rows: 2, room: { w: 6.2, d: 6.6 }, sideCases: 2, slots: 28,
    newCustomers: ['sterling', 'adler'],
  },
  {
    id: 'fifth', name: 'Fifth Avenue salon', street: 'Fifth Avenue',
    blurb: 'A high-end jewelry salon: a long marble hall in ivory and gold under chandeliers, with three cases down each side.',
    cost: 60000, rep: 70, rent: 650,
    rows: 2, room: { w: 7.6, d: 8.2 }, sideCases: 3, slots: 36,
    newCustomers: ['orlova', 'rex'],
  },
];

/** Location index (0..3) of a save. Older saves have `tier: 0`. */
export const shopTier = (s) => Math.max(0, Math.min(LOCATIONS.length - 1, Math.floor(+(s && s.tier) || 0)));
export const shopOf = (s) => LOCATIONS[shopTier(s)];
/** How many pieces the display cases can show. Buyers only browse what is on display. */
export const displaySlots = (s) => shopOf(s).slots;
export const rentFor = (s) => shopOf(s).rent;

/** Can the player sign the lease for location i? { ok, why } — `why` is a short player-facing reason. */
export function leaseCheck(s, i) {
  const L = LOCATIONS[i];
  if (!L) return { ok: false, why: 'No such place.' };
  const t = shopTier(s);
  if (i === t) return { ok: false, why: 'You’re here.' };
  if (i < t) return { ok: false, why: 'You’ve outgrown it.' };
  if ((s.rep || 0) < L.rep) return { ok: false, why: 'Needs rep ' + L.rep + ' (you have ' + (s.rep || 0) + ').' };
  if ((s.cash || 0) < L.cost) return { ok: false, why: 'Needs $' + L.cost.toLocaleString('en-US') + ' to move in.' };
  return { ok: true, why: '' };
}

/** Sign the lease: pay the move-in fee and move. Returns the new location, or null if not allowed. */
export function moveShop(s, i) {
  if (!leaseCheck(s, i).ok) return null;
  const L = LOCATIONS[i];
  s.cash -= L.cost;
  s.tier = i;
  (s.log ||= []).push(`Moved to the ${L.name}, ${L.street} ($${L.cost}).`);
  return L;
}

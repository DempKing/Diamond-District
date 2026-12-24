// Things you buy once for the shop, the bench and the mine. Each does one plain thing. They move with you to a new shop.
//   s.fittings = [ids]
export const FITTINGS = [
  { id: 'flowers', group: 'Shop', name: 'Fresh flowers', cost: 120, text: 'A vase on the counter. People warm to you a little faster.' },
  { id: 'coffee', group: 'Shop', name: 'Espresso machine', cost: 450, text: 'Everyone at the counter has one more bit of patience.' },
  { id: 'lights', group: 'Shop', name: 'Case lighting', cost: 700, text: 'Pieces look better. Buyers will pay up to 4% more.' },
  { id: 'window', group: 'Shop', name: 'Window display', cost: 900, text: 'Your featured piece draws in one more buyer who likes that sort of thing.' },
  { id: 'scope', group: 'Bench', name: 'Bench microscope', cost: 650, text: 'Checks at the counter take 5 minutes, not 10.' },
  { id: 'flexshaft', group: 'Bench', name: 'Flex-shaft and fine burs', cost: 800, text: 'The gold zone is 10% wider when shaping, setting and polishing.' },
  { id: 'torch', group: 'Bench', name: 'Little torch', cost: 550, text: 'The solder’s gold zone is 20% wider.' },
  { id: 'helper', group: 'Bench', name: 'Evening helper', cost: 1800, text: 'Two more bench hours every day.' },
  { id: 'steelpick', group: 'Mine', name: 'Steel pick', cost: 400, text: 'Four more swings a day.' },
  { id: 'lamp', group: 'Mine', name: 'Carbide lamp', cost: 600, text: 'Dull glints with nothing behind them stay dark.' },
  { id: 'wedge', group: 'Mine', name: 'Wedge and feathers', cost: 1200, text: 'Crystal pockets crack open half again as fast.' },
];
export const fitting = (id) => FITTINGS.find((f) => f.id === id) || null;
export const has = (s, id) => (s.fittings || []).includes(id);
/** Buy a fitting. Returns '' or a player-facing reason. */
export function buyFitting(s, id) {
  const f = fitting(id); if (!f) return 'No such thing.';
  if (has(s, id)) return 'You already have it.';
  if (s.cash < f.cost) return 'You need $' + f.cost.toLocaleString('en-US') + ' for that.';
  s.cash -= f.cost; (s.fittings ||= []).push(id); (s.log ||= []).push(`Bought for the shop: ${f.name} ($${f.cost}).`);
  return '';
}
export const checkMinutes = (s) => (has(s, 'scope') ? 5 : 10);
export const benchHours = (s) => 8 + (has(s, 'helper') ? 2 : 0);
/** How much wider the gold zone gets for a bench stage. */
export const toolWiden = (s, key) => (key === 'solder' ? (has(s, 'torch') ? 1.2 : 1) : has(s, 'flexshaft') ? 1.1 : 1);

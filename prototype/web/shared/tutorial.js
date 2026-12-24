// Tutorial: short tips that teach the game as things come up for the first time.
// Each scene asks for tips when their moment arrives:
//   import { tutorial } from './shared/tutorial.js';
//   tutorial.tip('dealer', { at: '#actions', stale: () => visitorLeft });
// A tip shows once per save slot. Only one tip is on screen at a time; others wait in a queue.
// `at` points a pulsing ring at what the tip is about: a CSS selector, an element, or a function returning
// a DOMRect-like box ({ left, top, width, height }) or a screen point ({ x, y }), or an array of these (one ring each).
// A function is re-read every frame, so rings follow 3D props as the camera moves.
// `stale` (optional) closes the tip, counted as seen, once its moment has passed (the visitor left, the phase changed).
// Scenes listen for the 'tutorial:on' window event to ask for their current tips again after a replay.
// Players can skip the tutorial from any tip, and turn tips back on or replay them from the in-game menu.
import { activeSlot, tutorialKey } from './state.js';
import { sfx } from './audio.js';

// ---------- the tips (all player-facing text lives here) ----------
const TIPS = {
  // counter: the shape of a day
  welcome: { title: 'Welcome to your shop', text: 'Each day has four parts, shown in the top bar. <b>Morning</b>: dealers sell you supplies at the window. <b>Midday</b>: design and craft. <b>Afternoon</b>: customers come to buy. <b>Evening</b>: the ledger, and rent is due.' },
  dealer: { title: 'Check before you buy', text: 'The notepad says what they claim. Test it with the tools on the bench: <b>loupe</b> (the stone), <b>scale</b> (the weight), <b>acid kit</b> (the metal) and the <b>hot sheet</b> on the wall (is it stolen?). The tools only tell you what they see, so compare it with the claim. Each check takes 10 minutes.' },
  decide: { title: 'Buy, haggle or pass', text: 'Happy with what you found? <b>Buy</b> it. Not sure? <b>Talk</b> to them. Want it cheaper? <b>Haggle</b>. Pushing people uses up the patience dots next to their name. When those are gone, one push too many sends them out the door and costs you rep.' },
  caught: { title: 'Caught a lie!', text: 'The price dropped, and word of your sharp eye gets around: <b>+2 rep</b> for a fake, <b>+1</b> for a wrong grade or weight. Lies you miss don’t vanish: the lab finds them tonight and they show up as losses in the ledger.' },
  callout: { title: 'That doesn’t add up', text: 'What the tool shows isn’t what they told you. Press <b>Call it out</b> and pick what’s wrong. If you’re right, the price collapses and you earn rep. If you’re wrong, you insult them.' },
  haggle: { title: 'Three ways to haggle', text: 'A <b>Fair</b> offer often lands. A <b>Firm</b> one may bring a counteroffer. A <b>Cheeky</b> one can insult them. Everyone has a lowest price they keep to themselves, and shady sellers have more room.' },
  pitch: { title: 'Talk it up', text: 'Before you name a price, <b>Talk it up</b>. Pick what this customer cares about (the notepad lists what you know) and they’ll pay more. New likes you find out are noted in your <b>Shop</b> book.' },
  shopBook: { title: 'A goal is done', text: 'Open <b>Shop</b> to collect your reward. It also has your rank, the people you know, the morning paper, fittings to buy, and a guide to spotting fakes.' },
  news: { title: 'The morning paper', text: 'Fashions come and go. The <b>News</b> page in the Shop book says what’s in demand (buyers pay 15% more for it) and which metals are cheap today.' },
  caseBook: { title: 'Arranging the case', text: '<b>Feature</b> one piece and buyers look at it first. <b>Put away</b> what you’d rather keep. <b>Take apart</b> gives you back the metal, and the stones too if you made it yourself.' },
  terminal: { title: 'The supplier computer', text: 'The old computer on the left sells <b>certified metal and stones</b> at today’s market price. No tricks, no bargains. It also has the market report. Click it any time before evening.' },
  terminalOpen: { title: 'Ordering supplies', text: '<b>Bullion</b> sells metal by the gram; prices move a little every day (the arrows show the change). <b>Certified stones</b> are graded loose stones. The STOCK column shows what you already have. Press Esc or <b>Log off</b> to get back to the counter.' },
  midday: { title: 'Midday: make something', text: 'No visitors until you open the shop. Go through the <b>workshop door</b> (or click the <b>design book</b>) to design a piece and craft it right there at the workbench, using metal and stones you own.' },
  middayDoor: { title: 'The workshop', text: 'At the workbench you sketch a piece and craft it in one go. Saved patterns wait in the pattern book. Finished pieces go in your display case to sell.' },
  openShop: { title: 'Open the shop', text: 'When you’re done making things, press <b>Open the shop</b>. Buyers, commissions and walk-in sellers come in the afternoon.' },
  afternoon: { title: 'The display case', text: 'Buyers look at the pieces in your <b>display cases</b> and ask about the one that suits them. An empty case means no sales, so keep it stocked.' },
  quote: { title: 'Name your price', text: 'They want a piece. Pick a quote: a low price sells for sure, a high one may get a counteroffer or a walk-out. Better reputation means people pay more.' },
  counter: { title: 'A counteroffer', text: '<b>Accept</b> their price, <b>Meet</b> in the middle, <b>Hold</b> at yours (they may give in if you’re close), or say <b>No deal</b>.' },
  noMatch: { title: 'Nothing they like', text: 'Nothing in the case called to them. You can <b>show them something</b> anyway, or <b>offer to make one</b> to order. A wider mix of pieces catches more buyers.' },
  commission: { title: 'A commission', text: 'They want something made to order. Accepting pays a <b>deposit</b> now and +1 rep. You can <b>ask for better terms</b> first: more time, more money, or half up front. Make it before the due day, or they cancel and you lose rep. Better work than they hoped for earns a tip.' },
  orders: { title: 'Your orders', text: 'Open commissions live under <b>Orders</b>. It shows what each one still needs and takes you to the workbench to design and make it.' },
  pickup: { title: 'A pickup', text: 'Their piece is ready. <b>Hand it over</b> to collect the rest of the price. If it’s worth less than 70% of their budget, they pay less.' },
  walkin: { title: 'A walk-in seller', text: 'Members of the public sell too. Use the same tools, and <b>Talk</b> to them: ask for ID, or where it’s from. A bad ID or a vague story is a warning. Stolen goods get seized, with no refund.' },
  ledger: { title: 'The ledger', text: 'Your day in numbers: sales, what you bought, any losses from fakes or stolen goods, and <b>rent</b> every night ($50 at the corner counter). Press <b>Next day</b> to open up again, or visit the workbench first.' },
  // moving up: bigger shops (shared/shop.js)
  lease: { title: 'Bigger shops', text: 'The <b>For lease</b> flyer on the corkboard (or <b>Bigger shops</b> on the ledger) lists better locations. A bigger shop shows more pieces, brings <b>new kinds of customers</b> with bigger budgets, and costs more rent. Each move needs cash and reputation.' },
  leaseOpen: { title: 'Moving up', text: 'Four places, from the corner counter to a <b>Fifth Avenue salon</b>. Check the move-in cost, the rep you need and the nightly rent. You can sign at <b>midday</b> or <b>after closing</b>, and the new shop is ready straight away.' },
  caseFull: { title: 'The case is full', text: 'Buyers only see what’s on display. Extra pieces wait in the <b>back room</b> until something sells. Moving to a bigger shop gives you more display space.' },
  // the sketch pad (design studio, opened at the workbench)
  studio: { title: 'The sketch pad', text: 'Sketch a piece on the pad: pick the type, metal, band, setting and the <b>stones you own</b>. Stuck? <b>Give me an idea</b> sketches something you can make tonight. Drag the piece to turn it.' },
  studioTicket: { title: 'The job ticket', text: 'The ticket shows the metal it needs against your stock, material cost, bench time and what it will be worth. It also says who’d like it. Red lines mean something is missing: buy it at the counter computer.' },
  studioSave: { title: 'Save, then make it', text: 'Happy with it? <b>Save design</b>, then <b>To the bench</b> to make it at the workbench.' },
  studioCraft: { title: 'Craft it right away', text: 'Happy with it? <b>Craft it now</b> saves the pattern and starts making it on this bench. <b>Save design</b> keeps it in the pattern book for later.' },
  studioOrder: { title: 'Designing for a client', text: 'The top bar shows the commission brief and budget. Match the piece type, stone and metal they asked for.' },
  // workbench
  bench: { title: 'The workbench', text: 'This is where pieces get designed and made. <b>Design a new piece</b> to sketch one and craft it straight away, or open the <b>pattern book</b> (or press Space) to make one you saved.' },
  benchBook: { title: 'The pattern book', text: 'Patterns marked <b>ready</b> have everything in stock. Coloured tabs are your commissions and list what each order still needs. Pick a pattern, then <b>Craft it</b>, or <b>Design</b> a new one from here. Each piece uses bench hours.' },
  benchEmpty: { title: 'Design your first piece', text: 'Press <b>Design a new piece</b> to sketch something on the pad. When it looks right, <b>Craft it now</b> and make it right here.' },
  benchStage: { title: 'Timing is everything', text: 'Watch the marker on the strip and strike (<b>tap or Space</b>) when it’s in the gold. Most steps take a few blows, and the gold moves after each one. Three perfect blows in a row make it wider. Better work means a better grade and a higher price.' },
  benchDone: { title: 'Finished!', text: 'The grade sets the value: Masterwork, Fine, Standard or Rough. Put it in the display case to sell this afternoon, or set it aside for the client who ordered it.' },
  // the mine
  mineSwing: { title: 'Two taps to a swing', text: 'Tap a glint to raise the pick. A ring closes in: tap again <b>as it meets the mark</b>. A clean strike finds more, and better. Every swing also opens the crack a little, and a full crack breaks into a <b>crystal pocket</b> with two stones.' },
  mineCut: { title: 'Rough stones', text: 'What you dig up is under <b>Gems</b>. Hire a cutter there and choose how it’s cut: <b>for weight</b> keeps it big, <b>for sparkle</b> takes a day longer and aims for a better grade. Some stones are worth more left rough.' },
  // the shop cat (cat-scene.js)
  cat: { title: 'A visitor with whiskers', text: 'A stray cat has wandered in. <b>Say hello</b> first, then give it a <b>pet</b>. Cats that feel welcome come back every now and then, and one day it might want to stay.' },
  catHome: { title: 'Your shop cat', text: 'Tap your cat for a purr, a <b>treat</b> or a <b>game</b>. A happy cat charms the first buyer of the afternoon, and now and then it leaves you a pebble from the mine.' },
};

// ---------- progress, one record per save slot (separate from the save so scenes can't overwrite it) ----------
const slotNow = () => activeSlot() || 1;
function read() {
  try { const t = JSON.parse(localStorage.getItem(tutorialKey(slotNow()))); if (t && typeof t === 'object') return { seen: t.seen || {}, off: !!t.off }; } catch {}
  return { seen: {}, off: false };
}
function write(t) { try { localStorage.setItem(tutorialKey(slotNow()), JSON.stringify(t)); } catch {} }

let els = null, current = null, queue = [], spots = [{ left: 14, below: 14 }], avoid = null, spotI = 0, raf = 0, toastT = 0;
function mount() {
  if (els) return els;
  const card = document.createElement('div'); card.className = 'ddt-card'; card.id = 'ddt-card'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
  const toast = document.createElement('div'); toast.className = 'ddt-toast';
  document.body.append(card, toast);
  // clicks on the tip must not reach the 3D scene underneath
  for (const t of ['pointerdown', 'pointerup', 'click', 'wheel']) card.addEventListener(t, (e) => e.stopPropagation());
  els = { card, rings: [], toast };
  return els;
}
// Where the card can sit: numbers in px from the named edges; `below` counts from under the top bar; `center: true` centres it across the screen.
function spotRect(sp, w, h) {
  const x = sp.center ? (innerWidth - w) / 2 : sp.left != null ? sp.left : innerWidth - sp.right - w;
  const y = sp.below != null ? (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top')) || 0) + sp.below : sp.top != null ? sp.top : innerHeight - sp.bottom - h;
  return { left: x, top: y, right: x + w, bottom: y + h };
}
function place(i) {
  const { card } = mount(); spotI = i;
  const r = spotRect(spots[i], card.offsetWidth || 330, card.offsetHeight || 220);
  card.style.left = r.left + 'px'; card.style.top = r.top + 'px';
}
const pad = (b) => (b.point ? { left: b.x - 34, top: b.y - 34, right: b.x + 34, bottom: b.y + 34 } : { left: b.left - 8, top: b.top - 8, right: b.left + b.width + 8, bottom: b.top + b.height + 8 });
const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** Keep the card off what it points at: stay put unless it covers a target, then take the first spot that doesn't. */
function dodge(boxes) {
  const { card } = mount(), w = card.offsetWidth, h = card.offsetHeight;
  const rects = boxes.map(pad);
  const keep = avoid ? targetBoxes(avoid).map(pad) : []; // things the player must still be able to click
  const clear = (i, list) => !list.some((r) => hits(spotRect(spots[i], w, h), r));
  const all = [...rects, ...keep];
  if (spotI < spots.length && clear(spotI, all)) return place(spotI);
  let i = spots.findIndex((_, k) => clear(k, all));
  if (i < 0) i = spots.findIndex((_, k) => clear(k, rects));
  place(i >= 0 ? i : 0);
}

function boxOf(t) {
  if (typeof t === 'string') t = document.querySelector(t);
  if (!t) return null;
  if (t instanceof Element) {
    if (getComputedStyle(t).display === 'none') return null;
    const r = t.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  if (typeof t.x === 'number' && t.width == null) return Number.isFinite(t.x) && t.x >= 0 && t.y >= 0 && t.x <= innerWidth && t.y <= innerHeight ? { point: true, x: t.x, y: t.y } : null;
  return t;
}
/** All boxes to ring: `at` may give one target or an array of them. */
function targetBoxes(at) {
  const t = typeof at === 'function' ? safe(at) : at;
  return (Array.isArray(t) ? t : [t]).map(boxOf).filter(Boolean);
}
function ringEl(i) {
  while (els.rings.length <= i) { const r = document.createElement('div'); r.className = 'ddt-ring'; document.body.appendChild(r); els.rings.push(r); }
  return els.rings[i];
}
function track() {
  raf = 0;
  if (!current) return;
  if (current.stale && safe(current.stale)) { done(); return; }
  const boxes = current.at ? targetBoxes(current.at) : [];
  boxes.forEach((b, i) => {
    const ring = ringEl(i), pad = 6;
    const box = b.point ? { left: b.x - 30, top: b.y - 30, width: 60, height: 60 } : { left: b.left - pad, top: b.top - pad, width: b.width + pad * 2, height: b.height + pad * 2 };
    ring.classList.toggle('pt', !!b.point); ring.style.display = 'block';
    Object.assign(ring.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
  });
  els.rings.slice(boxes.length).forEach((r) => { r.style.display = 'none'; });
  dodge(boxes);
  raf = requestAnimationFrame(track);
}
const safe = (fn) => { try { return fn(); } catch { return false; } };

function show(entry) {
  const { card } = mount();
  const tip = TIPS[entry.id];
  current = entry;
  const left = queue.length;
  card.innerHTML = `<div class="ddt-kick">Tip</div><div class="ddt-title"></div><div class="ddt-text"></div>
    <div class="ddt-btns"><button type="button" class="ok">Got it</button><button type="button" class="skip">Skip tutorial</button>${left ? `<span class="n">${left} more</span>` : ''}</div>`;
  card.querySelector('.ddt-title').textContent = tip.title;
  card.querySelector('.ddt-text').innerHTML = tip.text; // trusted, from TIPS above
  card.querySelector('.ok').onclick = () => { sfx('click'); done(); };
  card.querySelector('.skip').onclick = () => { sfx('click'); tutorial.setOff(true); flash('Tips are off. Turn them back on from the menu.'); };
  card.classList.remove('on'); void card.offsetWidth; card.classList.add('on');
  spotI = 0; dodge(current.at ? targetBoxes(current.at) : []);
  sfx('page');
  if (!raf) raf = requestAnimationFrame(track);
}
function done() {
  if (!current) return;
  const t = read(); t.seen[current.id] = 1; write(t);
  current = null; hide();
  while (queue.length) { const e = queue.shift(); if (read().seen[e.id] || (e.stale && safe(e.stale))) continue; show(e); return; }
}
function hide() { if (!els) return; els.card.classList.remove('on'); els.rings.forEach((r) => { r.style.display = 'none'; }); }
function flash(msg) { const { toast } = mount(); toast.textContent = msg; toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('on'), 3200); }

export const tutorial = {
  TIPS,
  /** Where the tip card may sit in this scene, best first: [{ left|right|center, top|bottom }] in px.
   *  The card takes the first spot that doesn't cover what the tip points at, nor anything `keepClear()` returns
   *  (same target forms as `at`: things the player must still be able to click while the tip is up). */
  placeAt(list, keepClear = null) { avoid = keepClear; const next = Array.isArray(list) ? list : [list]; if (JSON.stringify(next) === JSON.stringify(spots)) return; spots = next; spotI = 0; if (current) dodge(targetBoxes(current.at)); },
  /** Show tip `id` once, if the tutorial is on. Safe to call every frame or every sync: repeats are ignored. */
  tip(id, opts = {}) {
    if (!TIPS[id]) { console.warn('tutorial: no tip', id); return false; }
    const t = read();
    if (t.off || t.seen[id]) return false;
    if (current?.id === id) { Object.assign(current, opts); return true; }
    const q = queue.find((e) => e.id === id);
    if (q) { Object.assign(q, opts); return true; }
    if (opts.stale && safe(opts.stale)) return false;
    const entry = { id, ...opts };
    if (current) queue.push(entry); else show(entry);
    return true;
  },
  seen: (id) => !!read().seen[id],
  get current() { return current?.id || null; },
  get off() { return read().off; },
  /** Turn tips off (skip) or back on. */
  setOff(off) { const t = read(); t.off = !!off; write(t); if (off) { current = null; queue = []; hide(); } else dispatchEvent(new Event('tutorial:on')); },
  /** Forget which tips were seen, so they show again as their moments come up. */
  replay() { write({ seen: {}, off: false }); current = null; queue = []; hide(); dispatchEvent(new Event('tutorial:on')); },
  dismiss: () => done(),
  flash,
};
window.__tutorial = tutorial; // tests

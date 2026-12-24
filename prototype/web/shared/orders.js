// Commission tracking shared by every scene: what each open order still needs, and how long is left.
// Pure helpers (orderStatus, fitsOrder, ...) plus a small "Orders" overlay that installMenu() adds to every scene.
//   import { orderStatus, openOrders } from './shared/orders.js';
// A commission is { id, client, clientId, brief, budget, likes, due, type, stone, metal, deposit, status, taken, courier }
// (created by acceptCommission() in main.js). It expires at the end of its due day if no piece is ready.
import { METALS, GEMS, dayName, load, save } from './state.js';
import { planCraft, packShort, refill, GROUPS } from '../bench-logic.js';
import { bump } from './progress.js';
import { warm, learn } from './clients.js';
import { sfx } from './audio.js';
import { icon } from './icons.js';

export const openOrders = (s) => (s.commissions || []).filter((c) => !c.status || c.status === 'open');

/** What the player believes a stone is: the seller's claim until a check or a lab report reveals it. */
export function believedKind(st) {
  if (!st) return null;
  if (st.revealed === true) return st.kind;
  const checked = Object.keys(st.checked || {}).length > 0;
  return !checked && st.claimed ? st.claimed : st.kind;
}
const stoneById = (s, id) => (s.stones || []).find((x) => x.id === id) || null;

/** Stone kinds a design uses: from stock while the stones are there, else what the counter remembered. */
export function designKinds(s, d) {
  const ks = GROUPS.flatMap((g) => (d.stones || {})[g] || []).map((id) => stoneById(s, id)).filter(Boolean).map(believedKind);
  return [...new Set(ks.length ? ks : d.stoneKinds || [])];
}

/** Does design d fit commission c? A design sketched for an order always fits it; one sketched for another order never does. */
export function fitsOrder(s, d, c) {
  if (d.commissionId) return d.commissionId === c.id;
  return d.type === c.type && (!c.metal || d.metal === c.metal) && (!c.stone || designKinds(s, d).includes(c.stone));
}

/** The finished piece that will go to commission c, if there is one (same rule as the counter's pickups). */
export function pieceForOrder(s, c) {
  const pieces = s.pieces || [];
  const tagged = pieces.find((p) => p.status !== 'sold' && p.commissionId === c.id);
  if (tagged) return tagged;
  return pieces.find((p) => {
    if (p.status !== 'case' || p.commissionId) return false;
    const d = (s.designs || []).find((x) => x.id === p.designId);
    const type = p.type || d?.type, metal = p.metal || d?.metal;
    const kinds = p.stoneKinds || (d ? designKinds(s, d) : []);
    return type === c.type && (!c.stone || kinds.includes(c.stone)) && (!c.metal || metal === c.metal);
  }) || null;
}

/** Can design d be made with what is in stock (ignoring tonight's bench hours)? { ok, reason, plan } */
export function designReady(s, d) {
  const plan = planCraft(d, s);
  const have = (s.metals || {})[d.metal] || 0;
  if (have < plan.metalGrams) return { ok: false, reason: `Need ${plan.metalGrams} g ${(METALS[d.metal]?.name || d.metal).toLowerCase()} (have ${round1(have)} g)`, plan };
  const missing = GROUPS.flatMap((g) => plan.stones[g]).filter((x) => !x).length;
  if (missing) return { ok: false, refill: !!refill(d, s), reason: missing === 1 ? 'A stone is no longer in stock' : missing + ' stones are no longer in stock', plan };
  const all = GROUPS.flatMap((g) => plan.stones[g]);
  const few = packShort(d, s);
  if (few) return { ok: false, reason: `The pack is ${few} accent stone${few === 1 ? '' : 's'} short`, plan };
  if (all.some((x) => x.uncut)) return { ok: false, reason: 'A stone is still uncut', plan };
  if (all.some((x) => x.away)) return { ok: false, reason: 'A stone is out at the cutter or the lab', plan };
  return { ok: true, reason: 'Ready', plan };
}
const round1 = (v) => Math.round(v * 10) / 10;

export function daysLeftText(s, c) {
  const n = c.due - s.day;
  if (n <= 0) return 'Due today';
  if (n === 1) return 'Due tomorrow (' + dayName(c.due) + ')';
  return n + ' days left · due ' + dayName(c.due);
}
const label = (c) => c.type + (c.stone ? ' with ' + (GEMS[c.stone]?.name || c.stone).toLowerCase() : '') + (c.metal ? ' in ' + (METALS[c.metal]?.name || c.metal).toLowerCase() : '');

/** Everything the tracker shows about one open order. needs: [{ key, label, done, note }] in the order you'd do them. */
export function orderStatus(s, c) {
  const daysLeft = c.due - s.day;
  const piece = pieceForOrder(s, c);
  const designs = (s.designs || []).filter((d) => fitsOrder(s, d, c));
  const checks = designs.map((d) => ({ d, ...designReady(s, d) }));
  const best = checks.find((x) => x.ok) || checks[0] || null;
  const needs = [];
  // 1. a design
  needs.push({ key: 'design', label: 'A design: ' + label(c), done: !!piece || designs.length > 0,
    note: piece ? 'Made.' : designs.length ? designs.map((d) => d.name).join(', ') : 'Design one at the workbench.' });
  // 2. the stone
  if (c.stone) {
    const n = (s.stones || []).filter((x) => !x.melee && !x.uncut && !x.away && believedKind(x) === c.stone).length;
    const gname = (GEMS[c.stone]?.name || c.stone).toLowerCase();
    needs.push({ key: 'stone', label: (/^[aeiou]/.test(gname) ? 'An ' : 'A ') + gname, done: !!piece || n > 0,
      note: piece ? 'Set in the piece.' : n ? n + ' in stock' : 'None in stock. Buy one at the counter (terminal or a dealer).' });
  }
  // 3. the metal: the best design's grams, or a rough estimate for a plain piece of that type
  if (!piece) {
    const metal = best?.d.metal || c.metal || null;
    const grams = best ? best.plan.metalGrams : planCraft({ type: c.type, metal: metal || 'silver925', setting: 'none', stones: {}, width: 3 }, s).metalGrams;
    if (metal) {
      const have = (s.metals || {})[metal] || 0;
      needs.push({ key: 'metal', label: grams + ' g ' + (METALS[metal]?.name || metal).toLowerCase(), done: have >= grams, note: 'Have ' + round1(have) + ' g' + (have >= grams ? '' : '. Buy more on the supplier terminal.') });
    } else {
      const any = Object.entries(s.metals || {}).filter(([, g]) => g >= grams).map(([k]) => METALS[k]?.name || k);
      needs.push({ key: 'metal', label: 'About ' + grams + ' g of any metal', done: any.length > 0, note: any.length ? 'Enough ' + any[0].toLowerCase() : 'Not enough of any metal in stock.' });
    }
  } else needs.push({ key: 'metal', label: 'Metal', done: true, note: 'Used.' });
  // 4. the bench
  needs.push({ key: 'craft', label: 'Craft it at the workbench', done: !!piece,
    note: piece ? piece.grade + ' ' + piece.name + ', $' + piece.value + (piece.status === 'commission' ? ', set aside' : '') : best?.ok ? best.d.name + ' is ready to make.' : best ? best.reason + '.' : '' });
  const missing = needs.filter((x) => !x.done);
  const next = piece ? (c.courier ? 'A courier collects it.' : c.client + ' collects it at the counter.') : missing[0] ? missing[0].note || missing[0].label : '';
  return { c, daysLeft, due: daysLeftText(s, c), urgent: daysLeft <= 1 && !piece, piece, designs, best, needs, missing: missing.length, ready: !!piece, review: piece ? reviewOrder(c, piece) : null, next, title: c.client + '’s ' + c.type, what: label(c) };
}

// ---------- delivering a finished order ----------
const round5 = (v) => Math.round(v / 5) * 5;
const RANK = { Rough: 0, Standard: 1, Fine: 2, Masterwork: 3 };
/** How a finished piece measures up to the brief: { pay, tip, happy, rep, notes }. One rule for the counter, the Orders list and the bench.
 *  Full pay needs a piece worth 70% of the budget, and the grade they asked for. Masterwork, or a piece in their style, earns a tip. */
export function reviewOrder(c, p) {
  const worth = p.value >= c.budget * 0.7, fine = !c.minGrade || (RANK[p.grade] ?? 1) >= RANK[c.minGrade], notes = [];
  let pay = worth ? c.budget : round5(Math.max(p.value * 1.1, c.deposit));
  if (!worth) notes.push('worth less than they hoped');
  if (!fine) { pay = Math.max(c.deposit, Math.min(pay, round5(c.budget * 0.75))); notes.push('not the ' + c.minGrade.toLowerCase() + ' work they asked for'); }
  if (p.chipped) { pay = Math.max(c.deposit, round5(pay * 0.85)); notes.push('a stone is chipped'); }
  const happy = worth && fine && !p.chipped;
  const style = (c.likes || []).filter((t) => t !== c.type && t !== c.stone && (p.tags || []).includes(t)), master = p.grade === 'Masterwork';
  const tip = happy ? round5(c.budget * ((master ? 0.1 : 0) + Math.min(2, style.length) * 0.05)) : 0;
  if (tip) notes.push([master && 'masterwork', style.length && 'just their style: ' + style.join(', ')].filter(Boolean).join(', '));
  return { pay, tip, happy, rep: happy ? (master ? 4 : 3) : 0, notes };
}
/** What the client pays in total, tip included. */
export function orderPay(c, p) { const v = reviewOrder(c, p); return v.pay + v.tip; }
/** Hand the finished piece over: the client pays the balance (budget minus deposit). Mutates and returns { pay, bal, happy } or null. */
export function deliverOrder(s, id) {
  const c = openOrders(s).find((x) => x.id === id), p = c && pieceForOrder(s, c);
  if (!p) return null;
  const v = reviewOrder(c, p), pay = v.pay + v.tip, bal = pay - c.deposit, happy = v.happy;
  Object.assign(p, { status: 'sold', soldFor: pay, soldDay: s.day, commissionId: c.id });
  Object.assign(c, { status: 'delivered', pieceId: p.id, deliveredDay: s.day });
  s.cash += bal; s.rep += v.rep;
  bump(s, 'orders'); bump(s, 'earned', pay); if (c.clientId) { warm(s, c.clientId, happy ? 14 : 3); if (happy) (c.likes || []).forEach((t) => learn(s, c.clientId, t)); }
  if (s.counter && s.counter.day === s.day && s.counter.today?.sales) s.counter.today.sales.push({ label: c.client + '’s ' + c.type + ' (balance)', amount: bal });
  (s.log ||= []).push(`Delivered ${c.client}’s ${c.type}: collected $${bal}${v.rep ? ', rep +' + v.rep : ''}.`);
  return { c, p, pay, bal, happy, tip: v.tip, rep: v.rep, notes: v.notes };
}

// ---------- the Orders overlay (top-left, under the menu button) ----------
/** Adds the Orders button and its overlay to the page. Returns { open, close, refresh, isOpen }. */
export function installOrders({ scene = 'counter', getState = load, onDeliver = null, nav = document.body } = {}) {
  const btn = document.createElement('button'); btn.className = 'ddo-btn'; btn.id = 'ddo-open'; btn.type = 'button';
  const veil = document.createElement('div'); veil.className = 'ddo-veil'; veil.id = 'ddo-veil';
  veil.innerHTML = '<div class="ddo-card" role="dialog" aria-modal="true" aria-label="Open orders"><button class="ddo-x" type="button" aria-label="Close">' + icon('close') + '</button><div class="ddo-body"></div></div>';
  nav.append(btn); document.body.append(veil);
  const body = veil.querySelector('.ddo-body');
  const esc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

  function refresh(badgeOnly = false) {
    const s = getState(), list = openOrders(s).map((c) => orderStatus(s, c));
    const urgent = list.some((o) => o.urgent);
    btn.classList.toggle('urgent', urgent);
    btn.innerHTML = icon('orders', 22) + 'Orders<span class="n' + (list.length ? '' : ' zero') + '">' + list.length + '</span>';
    btn.title = list.length ? list.map((o) => o.title + ': ' + o.due).join('\n') : 'No open commissions';
    if (badgeOnly || !veil.classList.contains('on')) return;
    list.sort((a, b) => a.c.due - b.c.due);
    body.innerHTML = '<div class="ddo-h">Open orders</div><div class="ddo-sub">Day ' + s.day + ' · ' + dayName(s.day) + '. Unfinished orders are cancelled at closing on their due day (rep −3).</div>'
      + (list.length ? list.map((o) => {
        const span = Math.max(1, o.c.due - (o.c.taken ?? o.c.due - 3)), left = Math.max(0, o.daysLeft);
        const needs = o.needs.map((n) => `<div class="ddo-need${n.done ? ' done' : ''}"><b>${icon(n.done ? 'check' : 'todo', 18)}</b><span>${esc(n.label)}${n.note ? `<small>${esc(n.note)}</small>` : ''}</span></div>`).join('');
        const acts = o.ready ? `<div class="ddo-acts"><a href="#" class="go" data-deliver="${o.c.id}">${icon('gift')}Deliver to ${esc(o.c.client)} · collect $${(orderPay(o.c, o.piece) - o.c.deposit).toLocaleString()}</a></div>` : `<div class="ddo-acts"><a href="bench.html?sketch&for=${o.c.id}">${icon('pencil')}Design it at the bench</a>${o.designs.length ? `<a href="bench.html?tab=${o.c.id}">${icon('book')}Its page in the pattern book</a>` : ''}</div>`;
        return `<div class="ddo-ord${o.urgent ? ' urgent' : ''}"><div class="ddo-top"><div class="ddo-name">${esc(o.title)}</div><div class="ddo-due">${o.ready ? 'Ready · ' : ''}${esc(o.due)}</div></div>
          <div class="ddo-what">${esc(o.what)}${o.c.minGrade ? ' · ' + esc(o.c.minGrade.toLowerCase()) + ' work or better' : ''} · budget $${o.c.budget.toLocaleString()} · deposit $${o.c.deposit}</div>${o.ready ? `<div class="ddo-what">${esc(o.piece.grade)}${o.review.notes.length ? ': ' + esc(o.review.notes.join('; ')) : ', just what they asked for'}${o.review.tip ? ' · tip $' + o.review.tip : ''}</div>` : (o.c.likes || []).length ? `<div class="ddo-what">Tips for their style: ${esc(o.c.likes.filter((t) => t !== o.c.type && t !== o.c.stone).join(', ') || 'masterwork')}</div>` : ''}
          <div class="ddo-bar"><i style="width:${Math.round(100 * left / span)}%"></i></div>${needs}${acts}</div>`;
      }).join('') : '<div class="ddo-empty">No open commissions. Customers at the counter sometimes ask you to make something.</div>');
  }
  function open() { veil.classList.add('on'); refresh(); sfx('page'); }
  function close() { if (veil.classList.contains('on')) sfx('close'); veil.classList.remove('on'); }
  btn.onclick = (e) => { e.stopPropagation(); open(); };
  veil.querySelector('.ddo-x').onclick = close;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-deliver]'); if (!b) return;
    e.preventDefault();
    const id = b.dataset.deliver;
    if (onDeliver) onDeliver(id);
    else { const s = getState(), r = deliverOrder(s, id); if (r) { save(s); sfx(r.happy ? 'deal' : 'buy'); sfx('cash', { delay: 0.3 }); } }
    refresh();
  });
  veil.addEventListener('pointerdown', (e) => { if (e.target === veil) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && veil.classList.contains('on')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);
  for (const t of ['pointerdown', 'pointerup', 'click', 'pointermove', 'wheel']) veil.addEventListener(t, (e) => e.stopPropagation());
  refresh();
  setInterval(() => refresh(true), 1500); // other code changes the save (accepting, crafting); keep the badge current
  const api = { open, close, refresh, get isOpen() { return veil.classList.contains('on'); } };
  window.__orders = api;
  return api;
}

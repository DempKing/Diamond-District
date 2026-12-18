// Commission tracking shared by every scene: what each open order still needs, and how long is left.
// Pure helpers (orderStatus, fitsOrder, ...) plus a small "Orders" overlay that installMenu() adds to every scene.
//   import { orderStatus, openOrders } from './shared/orders.js';
// A commission is { id, client, clientId, brief, budget, likes, due, type, stone, metal, deposit, status, taken, courier }
// (created by acceptCommission() in main.js). It expires at the end of its due day if no piece is ready.
import { METALS, GEMS, dayName, load, save } from './state.js';
import { planCraft, GROUPS } from '../bench-logic.js';
import { sfx } from './audio.js';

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
  if (missing) return { ok: false, reason: missing === 1 ? 'A stone is no longer in stock' : missing + ' stones are no longer in stock', plan };
  const all = GROUPS.flatMap((g) => plan.stones[g]);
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
  return { c, daysLeft, due: daysLeftText(s, c), urgent: daysLeft <= 1 && !piece, piece, designs, best, needs, missing: missing.length, ready: !!piece, next, title: c.client + '’s ' + c.type, what: label(c) };
}

// ---------- delivering a finished order ----------
const round5 = (v) => Math.round(v / 5) * 5;
/** What the client pays in total (same rule as the counter's pickups): the full budget if the piece is worth at least 70% of it. */
export function orderPay(c, p) { return p.value >= c.budget * 0.7 ? c.budget : round5(Math.max(p.value * 1.1, c.deposit)); }
/** Hand the finished piece over: the client pays the balance (budget minus deposit). Mutates and returns { pay, bal, happy } or null. */
export function deliverOrder(s, id) {
  const c = openOrders(s).find((x) => x.id === id), p = c && pieceForOrder(s, c);
  if (!p) return null;
  const pay = orderPay(c, p), bal = pay - c.deposit, happy = pay === c.budget;
  Object.assign(p, { status: 'sold', soldFor: pay, soldDay: s.day, commissionId: c.id });
  Object.assign(c, { status: 'delivered', pieceId: p.id, deliveredDay: s.day });
  s.cash += bal; if (happy) s.rep += 3;
  if (s.counter && s.counter.day === s.day && s.counter.today?.sales) s.counter.today.sales.push({ label: c.client + '’s ' + c.type + ' (balance)', amount: bal });
  (s.log ||= []).push(`Delivered ${c.client}’s ${c.type}: collected $${bal}${happy ? ', rep +3' : ''}.`);
  return { c, p, pay, bal, happy };
}

// ---------- the Orders overlay (top-left, under the menu button) ----------
const CSS = `
.ddo-btn{position:fixed;top:52px;left:12px;z-index:60;font:700 14px Nunito,system-ui,sans-serif;color:#fbf5e6;background:rgba(22,15,12,.72);
  border:2px solid rgba(232,184,62,.55);border-radius:10px;padding:6px 12px;cursor:pointer;backdrop-filter:blur(4px);display:flex;gap:6px;align-items:center}
.ddo-btn.compact{top:10px;left:104px}
.ddo-btn:hover{border-color:#e8b83e;background:rgba(46,35,29,.9)}
.ddo-btn .n{background:#e8b83e;color:#160f0c;border-radius:9px;padding:0 7px;font-weight:900}
.ddo-btn.urgent .n{background:#c8432f;color:#fff;animation:ddoPulse 1.4s ease-in-out infinite}
@keyframes ddoPulse{50%{transform:scale(1.15)}}
.ddo-veil{position:fixed;inset:0;z-index:70;background:rgba(14,9,7,.62);backdrop-filter:blur(3px);display:none;align-items:center;justify-content:center}
.ddo-veil.on{display:flex}
.ddo-card{width:min(560px,94vw);max-height:86vh;overflow:auto;background:#fbf5e6;color:#160f0c;border-radius:6px;padding:20px 22px 16px;position:relative;
  box-shadow:0 18px 50px rgba(0,0,0,.55);transform:rotate(.4deg);font-family:Nunito,system-ui,sans-serif}
.ddo-h{font:400 34px 'Patrick Hand',cursive;line-height:1;margin:0 0 2px}
.ddo-sub{font:400 18px 'Patrick Hand',cursive;color:#5a4a3e;margin:0 0 10px}
.ddo-x{position:absolute;right:12px;top:10px;font:900 18px Nunito;border:2px solid #160f0c;border-radius:8px;background:#fff;cursor:pointer;width:32px;height:32px}
.ddo-ord{border:2px solid #160f0c;border-radius:10px;background:#fff;padding:10px 12px;margin:10px 0;box-shadow:0 3px 0 #160f0c}
.ddo-ord.urgent{border-color:#a8221a;box-shadow:0 3px 0 #a8221a}
.ddo-top{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.ddo-name{font:400 26px 'Patrick Hand',cursive;line-height:1}
.ddo-due{font:800 14px Nunito;white-space:nowrap;color:#5a4a3e}
.ddo-ord.urgent .ddo-due{color:#a8221a}
.ddo-what{font:400 18px 'Patrick Hand',cursive;color:#5a4a3e}
.ddo-bar{height:6px;border-radius:3px;background:#eadfc6;margin:6px 0 4px;overflow:hidden}
.ddo-bar i{display:block;height:100%;background:#1e5a3e}
.ddo-ord.urgent .ddo-bar i{background:#a8221a}
.ddo-need{display:flex;gap:8px;font:400 18px 'Patrick Hand',cursive;line-height:1.15;padding:2px 0}
.ddo-need b{width:18px;flex:none;font-family:Nunito;font-weight:900}
.ddo-need.done{color:#1e5a3e}.ddo-need.done span{text-decoration:line-through;text-decoration-color:rgba(30,90,62,.5)}
.ddo-need small{color:#7a6a5e;font-size:16px;display:block;text-decoration:none}
.ddo-need:not(.done) b{color:#a8621a}
.ddo-acts{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.ddo-acts a{font:800 14px Nunito;padding:6px 10px;border-radius:8px;border:2px solid #160f0c;background:#f6e7bf;color:#160f0c;text-decoration:none}
.ddo-acts a:hover{background:#e8b83e}
.ddo-acts a.go{background:#e8b83e;font-size:15px}
.ddo-empty{font:400 20px 'Patrick Hand',cursive;color:#7a6a5e;margin:16px 0}
`;

/** Adds the Orders button and its overlay to the page. Returns { open, close, refresh, isOpen }. */
export function installOrders({ scene = 'counter', getState = load, onDeliver = null } = {}) {
  if (!document.getElementById('ddo-style')) { const st = document.createElement('style'); st.id = 'ddo-style'; st.textContent = CSS; document.head.appendChild(st); }
  // in the studio the sketch pad sits under the usual spot, so the button goes beside the menu button
  const btn = document.createElement('button'); btn.className = 'ddo-btn' + (scene === 'design' ? ' compact' : ''); btn.id = 'ddo-open'; btn.type = 'button';
  const veil = document.createElement('div'); veil.className = 'ddo-veil'; veil.id = 'ddo-veil';
  veil.innerHTML = '<div class="ddo-card" role="dialog" aria-modal="true" aria-label="Open orders"><button class="ddo-x" type="button" aria-label="Close">✕</button><div class="ddo-body"></div></div>';
  document.body.append(btn, veil);
  const body = veil.querySelector('.ddo-body');
  const esc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

  function refresh(badgeOnly = false) {
    const s = getState(), list = openOrders(s).map((c) => orderStatus(s, c));
    const urgent = list.some((o) => o.urgent);
    btn.classList.toggle('urgent', urgent);
    btn.innerHTML = (scene === 'design' ? '📋' : '📋 Orders') + ' <span class="n">' + list.length + '</span>';
    btn.title = list.length ? list.map((o) => o.title + ': ' + o.due).join('\n') : 'No open commissions';
    if (badgeOnly || !veil.classList.contains('on')) return;
    list.sort((a, b) => a.c.due - b.c.due);
    body.innerHTML = '<div class="ddo-h">Open orders</div><div class="ddo-sub">Day ' + s.day + ' · ' + dayName(s.day) + '. Unfinished orders are cancelled at closing on their due day (rep −3).</div>'
      + (list.length ? list.map((o) => {
        const span = Math.max(1, o.c.due - (o.c.taken ?? o.c.due - 3)), left = Math.max(0, o.daysLeft);
        const needs = o.needs.map((n) => `<div class="ddo-need${n.done ? ' done' : ''}"><b>${n.done ? '✓' : '○'}</b><span>${esc(n.label)}${n.note ? `<small>${esc(n.note)}</small>` : ''}</span></div>`).join('');
        const acts = o.ready ? `<div class="ddo-acts"><a href="#" class="go" data-deliver="${o.c.id}">🎁 Deliver to ${esc(o.c.client)} · collect $${(orderPay(o.c, o.piece) - o.c.deposit).toLocaleString()}</a></div>` : `<div class="ddo-acts"><a href="bench.html?sketch&for=${o.c.id}">✏️ Design it at the bench</a>${o.designs.length ? `<a href="bench.html?tab=${o.c.id}">📖 Its page in the pattern book</a>` : ''}</div>`;
        return `<div class="ddo-ord${o.urgent ? ' urgent' : ''}"><div class="ddo-top"><div class="ddo-name">${esc(o.title)}</div><div class="ddo-due">${o.ready ? '✓ ready · ' : ''}${esc(o.due)}</div></div>
          <div class="ddo-what">${esc(o.what)} · budget $${o.c.budget.toLocaleString()} · deposit $${o.c.deposit}</div>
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

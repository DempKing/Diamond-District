// The Shop book: goals and rank, the people you know, the morning paper, things to buy for the shop, and a field guide to fakes.
// installMenu() adds it to every scene beside Orders and Gems. Rules live in progress.js, clients.js, market.js and fittings.js.
import { load, save, dayName, METALS } from './state.js';
import { sfx } from './audio.js';
import { icon } from './icons.js';
import { CHARS, buyerTastes, CUSTOMER_BLURB } from '../counter-data.js';
import { RANKS, rankProgress, rankOf, GOALS, goalState, goalsReady, claimGoal, SKILLS, skillOf, statsOf } from './progress.js';
import { hearts, tastes, WHAT_HEARTS_DO } from './clients.js';
import { newsOf, trendOf, TREND_BONUS, priceMood } from './market.js';
import { FITTINGS, has, buyFitting } from './fittings.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
const TABS = { goals: ['star', 'Goals'], people: ['hand', 'People'], news: ['news', 'News'], fit: ['shop', 'Fittings'], guide: ['lens', 'Spot a fake'] };
/** Up to five hearts, the filled ones first. */
export const heartsHTML = (n) => `<span class="hearts" role="img" aria-label="${n} of 5 hearts">${[0, 1, 2, 3, 4].map((i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</span>`;
const bar = (frac) => `<div class="ddo-bar"><i style="width:${Math.round(100 * frac)}%"></i></div>`;

function goalsView(s) {
  const p = rankProgress(s), best = rankOf(s), nxt = p.next;
  const rows = GOALS.map((g) => ({ g, ...goalState(s, g) })), ready = rows.filter((x) => x.done && !x.claimed), open = rows.filter((x) => !x.done && !x.claimed), done = rows.filter((x) => x.claimed);
  const fmt = (g, v) => (/^earn/.test(g.id) ? money(v) : v);
  const row = (x) => `<div class="ddg-row"><div class="grow"><div class="ddg-nm">${esc(x.g.title)}</div><div class="ddg-meta">${esc(x.g.text)} Reward ${money(x.g.cash)}${x.g.rep ? ' and rep +' + x.g.rep : ''}.</div>${x.done ? '' : bar(x.have / x.need)}</div><div class="ddg-acts">${x.done ? `<button class="go" data-claim="${x.g.id}">${icon('gift', 18)}Collect</button>` : `<b class="num">${fmt(x.g, x.have)} / ${fmt(x.g, x.need)}</b>`}</div></div>`;
  return `<div class="rank"><div><b>${esc(p.rank.name)}</b><span>Reputation ${s.rep}${nxt ? `, ${p.left} more to ${esc(nxt.name)}` : ''}</span></div>${bar(p.frac)}</div>`
    + `<details class="ddb-more"><summary>What each rank brings</summary>${RANKS.map((r, i) => `<div class="ddb-perk${i <= best ? ' done' : ''}">${icon(i <= best ? 'check' : 'lock', 17)}<span><b>${esc(r.name)}</b>, rep ${r.rep}. ${esc(r.perk)}</span></div>`).join('')}</details>`
    + (ready.length ? `<div class="ddg-sec">Ready to collect</div>${ready.map(row).join('')}` : '')
    + `<div class="ddg-sec">Goals</div>${open.slice(0, 6).map(row).join('') || '<div class="ddg-empty">You’ve done them all.</div>'}${open.length > 6 ? `<div class="ddg-meta">${open.length - 6} more to come.</div>` : ''}`
    + `<div class="ddg-sec">Your hands at the bench</div><div class="ddb-skills">${Object.entries(SKILLS).map(([k, n]) => { const x = skillOf(s, k); return `<div><b>${n}</b><span>${x.name}</span>${bar(x.frac)}</div>`; }).join('')}</div><div class="ddg-meta">Practice makes the gold zone wider at each step.</div>`
    + (done.length ? `<details class="ddb-more"><summary>Done (${done.length})</summary>${done.map((x) => `<div class="ddb-perk done">${icon('check', 17)}<span><b>${esc(x.g.title)}</b>. ${esc(x.g.text)}</span></div>`).join('')}</details>` : '');
}
function peopleView(s) {
  const T = buyerTastes(), met = Object.entries(s.clients || {}).filter(([w, c]) => CHARS[w] && c.met > 0).sort((a, b) => b[1].trust - a[1].trust || b[1].met - a[1].met);
  return `<div class="ddg-meta">${WHAT_HEARTS_DO}</div>` + (met.map(([w, c]) => {
    const t = T[w], k = t && tastes(s, w, t.likes);
    const facts = [t ? 'Loves ' + k.open.join(', ') + (k.hidden ? ` and ${k.hidden} thing${k.hidden > 1 ? 's' : ''} you haven’t found out` : '') : 'Sells to you in the morning', t?.minGrade ? 'only buys ' + t.minGrade.toLowerCase() + ' work or better' : '', t ? `spends ${money(t.budget[0])} to ${money(t.budget[1])}` : ''].filter(Boolean).join('; ');
    const hist = [`Met ${c.met} time${c.met === 1 ? '' : 's'}`, c.bought ? `bought ${c.bought} for ${money(c.spent)}` : '', c.sold ? `sold you ${c.sold}` : '', c.lastPiece ? 'last took home the ' + c.lastPiece.toLowerCase() : ''].filter(Boolean).join(', ');
    return `<div class="ddg-row who"><img src="assets/customers_game/${w}_neutral.webp" alt="" loading="lazy"><div class="grow"><div class="ddg-nm">${esc(CHARS[w].name)} ${heartsHTML(hearts(s, w))}</div><div class="ddg-meta">${CUSTOMER_BLURB[w] ? esc(CUSTOMER_BLURB[w][0].toUpperCase() + CUSTOMER_BLURB[w].slice(1)) + '. ' : ''}${esc(facts)}.</div><div class="ddg-meta">${esc(hist)}.</div></div></div>`;
  }).join('') || '<div class="ddg-empty">Nobody yet. People you serve at the counter show up here.</div>');
}
function newsView(s) {
  const n = newsOf(s), t = trendOf(s), lows = Object.keys(METALS).filter((k) => priceMood(s, k) === 'low'), highs = Object.keys(METALS).filter((k) => priceMood(s, k) === 'high');
  const names = (a) => a.map((k) => METALS[k].name.toLowerCase()).join(', ');
  return `<div class="paper"><div class="mast">The District Ledger</div><div class="date">${dayName(s.day)}, day ${s.day}</div><h3>${esc(n.head)}</h3><p>${esc(n.text)}</p>`
    + `<div class="cols"><div><h4>In fashion</h4><p>${t ? `<b>${esc(t.name)}.</b> ${esc(t.why)} Buyers pay ${Math.round(TREND_BONUS * 100)}% more for pieces like that${t.left === 1 ? ', today only' : ' for ' + t.left + ' more days'}.` : 'Nothing in particular yet. Check back on day 4.'}</p></div>`
    + `<div><h4>Metals</h4><p>${lows.length ? 'Cheap today: ' + esc(names(lows)) + '. ' : ''}${highs.length ? 'Dear today: ' + esc(names(highs)) + '. ' : ''}${lows.length || highs.length ? '' : 'Prices are about normal. '}The shop computer has the full list.</p></div></div></div>`;
}
function fitView(s) {
  return `<div class="ddg-meta">Bought once, and they move with you to a new shop.</div>` + ['Shop', 'Bench', 'Mine'].map((grp) => `<div class="ddg-sec">For the ${grp.toLowerCase()}</div>` + FITTINGS.filter((f) => f.group === grp).map((f) => `<div class="ddg-row"><div class="grow"><div class="ddg-nm">${esc(f.name)}</div><div class="ddg-meta">${esc(f.text)}</div></div><div class="ddg-acts">${has(s, f.id) ? '<span class="ddg-badge cert">Yours</span>' : `<button data-fit="${f.id}" ${s.cash < f.cost ? 'disabled' : ''}>Buy · ${money(f.cost)}</button>`}</div></div>`).join('')).join('');
}
function guideView() {
  const row = (t, tool, x) => `<div class="ddg-row"><div class="grow"><div class="ddg-nm">${t}</div><div class="ddg-meta">${x}</div></div><div class="ddg-badge">${tool}</div></div>`;
  return `<div class="ddg-meta">The tools tell you what they see. If it doesn’t match what the seller said, press <b>Call it out</b> and say what’s wrong.</div>`
    + row('Cubic zirconia', 'Loupe or tester', 'Sold as diamond. Not one mark inside, soft worn edges, and the diamond tester stays silent.')
    + row('Moissanite', 'Loupe', 'Sold as diamond. It fools the tester, but every back edge shows double under the loupe.')
    + row('Glass-filled ruby', 'Loupe', 'Round bubbles and a blue flash. A real ruby has silk and growth lines.')
    + row('Misgraded diamond', 'Loupe', 'Colour runs D (best), E, F, G down to K. Clarity runs IF (best), VVS1, VVS2, VS1, VS2, SI1, SI2, I1. Compare with what they said.')
    + row('Plated brass', 'Acid', 'The streak on the stone fizzes green. Real gold, silver and platinum hold.')
    + row('Short weight', 'Scale', 'The scale shows less than they said. Read both numbers.')
    + row('Stolen goods', 'Hot sheet, ID', 'If it’s on the hot sheet, don’t buy it. Call it in for rep. A bad ID or a vague story is a warning, not proof.');
}
const VIEW = { goals: goalsView, people: peopleView, news: newsView, fit: fitView, guide: guideView };

/** Adds the Shop button and its book to the page. Returns { open, close, refresh, isOpen }. */
export function installShopBook({ getState = load, onChange = null, nav = document.body } = {}) {
  const btn = document.createElement('button'); btn.className = 'ddb-btn'; btn.id = 'ddb-open'; btn.type = 'button'; btn.title = 'Goals, people, news and things to buy';
  const veil = document.createElement('div'); veil.className = 'ddg-veil'; veil.id = 'ddb-veil';
  veil.innerHTML = '<div class="ddg-card" role="dialog" aria-modal="true" aria-label="The shop book"><button class="ddg-x" type="button" aria-label="Close">' + icon('close') + '</button><div class="ddg-body"></div></div>';
  nav.append(btn); document.body.append(veil);
  const body = veil.querySelector('.ddg-body'), card = veil.firstChild; let tab = 'goals', msg = '';
  const isOpen = () => veil.classList.contains('on');
  function refresh(badgeOnly = false) {
    const s = getState(), n = goalsReady(s).length;
    btn.innerHTML = icon('star', 22) + 'Shop<span class="n' + (n ? '' : ' zero') + '">' + n + '</span>';
    if (badgeOnly || !isOpen()) return;
    statsOf(s);
    body.innerHTML = `<div class="ddg-h">${esc(s.shopName || 'Corner Counter')}</div><div class="ddg-sub">Day ${s.day} · cash ${money(s.cash)} · reputation ${s.rep}</div><div class="ddg-tabs">${Object.entries(TABS).map(([k, [ic, l]]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${icon(ic, 18)}${l}${k === 'goals' && n ? ` (${n})` : ''}</button>`).join('')}</div>`
      + (msg ? `<div class="ddg-msg">${esc(msg)}</div>` : '') + VIEW[tab](s);
  }
  function open(t) { if (t) tab = t; msg = ''; veil.classList.add('on'); refresh(); card.scrollTop = 0; sfx('page'); }
  function close() { if (isOpen()) sfx('close'); veil.classList.remove('on'); }
  const commit = (s, text) => { save(s); onChange?.(s); msg = text; refresh(); };
  btn.onclick = (e) => { e.stopPropagation(); open(); };
  veil.querySelector('.ddg-x').onclick = close;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const s = getState();
    if (b.dataset.tab) { tab = b.dataset.tab; msg = ''; sfx('page'); refresh(); card.scrollTop = 0; return; }
    if (b.dataset.claim) { const g = claimGoal(s, b.dataset.claim); if (g) { sfx('good'); sfx('coins', { delay: 0.25 }); commit(s, `${g.title}: collected ${money(g.cash)}${g.rep ? ' and rep +' + g.rep : ''}.`); } }
    if (b.dataset.fit) { const why = buyFitting(s, b.dataset.fit); if (!why) sfx('cash'); commit(s, why || FITTINGS.find((f) => f.id === b.dataset.fit).name + ': bought.'); }
  });
  veil.addEventListener('pointerdown', (e) => { if (e.target === veil) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);
  for (const t of ['pointerdown', 'pointerup', 'click', 'pointermove', 'wheel']) veil.addEventListener(t, (e) => e.stopPropagation());
  refresh(); setInterval(() => refresh(true), 1500);
  const api = { open, close, refresh, get isOpen() { return isOpen(); } };
  window.__shopbook = api;
  return api;
}

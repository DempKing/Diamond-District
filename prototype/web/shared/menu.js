// In-game menu shared by every scene (counter, workbench, mine; the design studio now opens inside the workbench).
// Usage in a scene:
//   import { installMenu } from './shared/menu.js';
//   installMenu({ scene: 'counter', onRestartDay: () => ..., beforeLeave: () => save(G) });
// Opens with the ☰ button (top-left) or Esc. Scenes can also call menu.open() / menu.close().
import { load, save, reset, slotInfo, activeSlot, dayName, mornings, rewindTo } from './state.js';
import { sfx, soundControls } from './audio.js';
import { icon } from './icons.js';
import { installOrders } from './orders.js';
import { tutorial } from './tutorial.js';
import { installLapidary } from './lapidary.js';
import { installShopBook } from './shopbook.js';

const SCENES = {
  counter: { label: 'Shop counter', href: 'index.html', icon: 'shop' },
  bench: { label: 'Workbench', href: 'bench.html', icon: 'hammer' },
  mine: { label: 'Mine', href: 'mine.html', icon: 'pick' },
};

/**
 * The bar across the top of every scene: menu, orders and gems on the left, the scene's own #hud in the middle and its
 * .backbtn links on the right. It wraps to two rows on an upright iPad; --top on :root is always its current height.
 */
function installTopBar() {
  const bar = document.createElement('header'); bar.className = 'dd-top';
  const nav = document.createElement('nav'); nav.className = 'dd-nav'; bar.append(nav);
  const hud = document.getElementById('hud'); if (hud) bar.append(hud);
  document.querySelectorAll('[data-ic]').forEach((e) => e.insertAdjacentHTML('afterbegin', icon(e.dataset.ic))); // buttons written in the page name their icon
  const out = [...document.querySelectorAll('.backbtn')]; if (out.length) { const d = document.createElement('div'); d.className = 'dd-out'; d.append(...out); bar.append(d); }
  document.body.append(bar);
  const measure = () => document.documentElement.style.setProperty('--top', bar.offsetHeight + 'px');
  new ResizeObserver(measure).observe(bar); measure();
  for (const t of ['pointerdown', 'pointerup', 'click', 'wheel']) bar.addEventListener(t, (e) => e.stopPropagation()); // not for the 3D scene underneath
  return { bar, nav };
}

export function installMenu({ scene = 'counter', onRestartDay = null, onNextDay = null, beforeLeave = null, extra = [], getState = load, onDeliver = null, onChange = null } = {}) {
  const btn = document.createElement('button'); btn.className = 'ddm-btn'; btn.id = 'ddm-open'; btn.type = 'button'; btn.innerHTML = icon('menu', 22) + 'Menu';
  const top = installTopBar(); top.nav.append(btn);
  const veil = document.createElement('div'); veil.className = 'ddm-veil'; veil.id = 'ddm-veil';
  veil.innerHTML = '<div class="ddm-card" role="dialog" aria-modal="true" aria-label="Game menu"><div class="ddm-body"></div></div>';
  document.body.append(veil);
  const body = veil.querySelector('.ddm-body');

  const leave = (href) => { try { beforeLeave?.(); } catch (e) { console.warn(e); } location.href = href; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const item = (ic, label, fn, cls = '') => { const b = el('button', cls); b.innerHTML = icon(ic); b.append(el('span', '', label)); b.onclick = () => { sfx('click'); fn(); }; return b; };

  function confirmView(text, yesLabel, yes) {
    body.replaceChildren();
    body.append(el('div', 'ddm-h', 'Sure?'));
    const c = el('div', 'ddm-confirm'); c.append(el('p', '', text));
    const list = el('div', 'ddm-list');
    list.append(item('check', yesLabel, yes, 'danger'), item('back', 'Never mind', mainView));
    c.append(list); body.append(c);
  }

  function pastView() {
    body.replaceChildren(el('div', 'ddm-h', 'Go back'), el('div', 'ddm-sub', 'Start again from an earlier morning. Everything after it is lost.'));
    const list = el('div', 'ddm-list');
    for (const m of mornings().filter((x) => x.day < load().day)) list.append(item('sunrise', `${dayName(m.day)}, day ${m.day} · $${Math.round(m.cash).toLocaleString()}`, () => confirmView(`Go back to the morning of day ${m.day}? You can’t undo this.`, 'Go back to day ' + m.day, () => { if (rewindTo(m.day)) location.href = 'index.html'; })));
    list.append(item('next', 'Stay here', mainView)); body.append(list);
  }

  function mainView() {
    const s = load(); const info = slotInfo(activeSlot());
    body.replaceChildren();
    body.append(el('div', 'ddm-h', s.shopName || 'Corner Counter'));
    body.append(el('div', 'ddm-sub', `Day ${s.day}${dayName ? ' · ' + dayName(s.day) : ''} · $${Math.round(s.cash).toLocaleString()} · Rep ${s.rep}`));
    const list = el('div', 'ddm-list');
    list.append(item('play', 'Resume', close, 'primary'));
    list.append(el('div', 'ddm-sep'));
    for (const [k, sc] of Object.entries(SCENES)) if (k !== scene) list.append(item(sc.icon, 'Go to ' + sc.label.toLowerCase(), () => leave(sc.href)));
    if (onNextDay) list.append(item('moon', 'End the day', () => { close(); onNextDay(); }));
    if (onRestartDay) list.append(item('redo', 'Restart today', () => confirmView('Start today over? Anything you did today is lost.', 'Restart today', () => { close(); onRestartDay(); })));
    const past = mornings().filter((m) => m.day < s.day); // earlier mornings can be replayed
    if (past.length) list.append(item('back', 'Go back to an earlier morning', pastView));
    for (const x of extra) list.append(item(x.icon || 'next', x.label, () => { close(); x.onClick(); }));
    list.append(el('div', 'ddm-sep'));
    const tips = el('div', 'ddm-row'); // tutorial tips: on/off and replay, side by side
    tips.append(tutorial.off
      ? item('bulb', 'Tips: off', () => { close(); tutorial.setOff(false); tutorial.flash('Tips are on. They show as things come up.'); })
      : item('bulb', 'Tips: on', () => { tutorial.setOff(true); mainView(); }),
    item('redo', 'Replay tips', () => { close(); tutorial.replay(); tutorial.flash('Tips reset. They show again as things come up.'); }));
    tips.firstChild.title = tutorial.off ? 'Turn tutorial tips back on' : 'Turn tutorial tips off';
    list.append(tips);
    list.append(el('div', 'ddm-sep'));
    list.append(item('plus', 'New game', () => leave('menu.html?new=1')));
    list.append(item('home', 'Save & quit to main menu', () => { try { beforeLeave?.(); } catch {} save(load()); location.href = 'menu.html'; }));
    body.append(list);
    body.append(soundControls());
    body.append(el('div', 'ddm-foot', info ? `Saved automatically · slot ${info.slot}` : 'Saved automatically'));
    setTimeout(() => list.querySelector('button')?.focus(), 0);
  }

  function open() { mainView(); veil.classList.add('on'); sfx('open'); }
  function close() { if (veil.classList.contains('on')) sfx('close'); veil.classList.remove('on'); btn.focus?.(); }
  btn.onclick = open;
  veil.addEventListener('pointerdown', (e) => { if (e.target === veil) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); veil.classList.contains('on') ? close() : open(); } });
  // Stop clicks inside the menu from reaching the 3D scene underneath.
  for (const t of ['pointerdown', 'pointerup', 'click', 'pointermove', 'wheel']) veil.addEventListener(t, (e) => e.stopPropagation());
  // the Orders button (commission tracker) sits under the menu button in every scene
  const orders = installOrders({ scene, getState, onDeliver, nav: top.nav });
  // the Gems button (rough stones, cutters, the grading lab) sits under Orders
  const gems = installLapidary({ scene, getState, onChange, nav: top.nav });
  // the Shop book (goals, people, news, fittings)
  const book = installShopBook({ getState, onChange, nav: top.nav });
  const api = { open, close, orders, gems, book, tutorial, get isOpen() { return veil.classList.contains('on') || orders.isOpen || gems.isOpen || book.isOpen; } };
  window.__menu = api;
  return api;
}
export { reset };

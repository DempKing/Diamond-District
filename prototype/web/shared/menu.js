// In-game menu shared by every scene (counter, design studio, workbench).
// Usage in a scene:
//   import { installMenu } from './shared/menu.js';
//   installMenu({ scene: 'counter', onRestartDay: () => ..., beforeLeave: () => save(G) });
// Opens with the ☰ button (top-left) or Esc. Scenes can also call menu.open() / menu.close().
import { load, save, reset, slotInfo, activeSlot, dayName } from './state.js';
import { sfx, soundControls, SOUND_CSS } from './audio.js';
import { installOrders } from './orders.js';
import { tutorial } from './tutorial.js';
import { installLapidary } from './lapidary.js';

const SCENES = {
  counter: { label: 'Shop counter', href: 'index.html', icon: '🛎️' },
  design: { label: 'Design studio', href: 'design.html', icon: '✏️' },
  bench: { label: 'Workbench', href: 'bench.html', icon: '🔨' },
  mine: { label: 'Mine', href: 'mine.html', icon: '⛏️' },
};

const CSS = `
.ddm-btn{position:fixed;top:10px;left:12px;z-index:60;font:700 14px Nunito,system-ui,sans-serif;color:#fbf5e6;background:rgba(22,15,12,.72);
  border:2px solid rgba(232,184,62,.55);border-radius:10px;padding:6px 12px;cursor:pointer;backdrop-filter:blur(4px)}
.ddm-btn:hover{border-color:#e8b83e;background:rgba(46,35,29,.9)}
.ddm-veil{position:fixed;inset:0;z-index:70;background:rgba(14,9,7,.62);backdrop-filter:blur(3px);display:none;align-items:center;justify-content:center}
.ddm-veil.on{display:flex;animation:ddmIn .16s ease-out}
@keyframes ddmIn{from{opacity:0}to{opacity:1}}
.ddm-card{width:min(380px,92vw);background:#fbf5e6;color:#160f0c;border-radius:6px;padding:22px 22px 18px;position:relative;
  box-shadow:0 18px 50px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.25);transform:rotate(-.6deg);
  background-image:repeating-linear-gradient(transparent 0 31px,rgba(80,120,170,.18) 31px 32px);font-family:Nunito,system-ui,sans-serif}
.ddm-card:before{content:'';position:absolute;left:44px;top:0;bottom:0;width:2px;background:rgba(200,70,60,.35)}
.ddm-tape{position:absolute;top:-12px;left:50%;width:110px;height:24px;margin-left:-55px;background:rgba(232,215,160,.85);transform:rotate(2deg);box-shadow:0 1px 2px rgba(0,0,0,.2)}
.ddm-h{font:400 34px 'Patrick Hand',cursive;margin:0 0 2px 34px;line-height:1}
.ddm-sub{font:400 18px 'Patrick Hand',cursive;color:#5a4a3e;margin:0 0 14px 34px}
.ddm-list{display:flex;flex-direction:column;gap:7px;margin-left:34px}
.ddm-list button{font:800 15px Nunito,system-ui,sans-serif;text-align:left;padding:9px 12px;border-radius:9px;border:2px solid #160f0c;background:#fff;color:#160f0c;cursor:pointer;
  box-shadow:0 3px 0 #160f0c;display:flex;gap:10px;align-items:center}
.ddm-list button:hover{background:#f6e7bf;transform:translateY(-1px)}
.ddm-list button:active{transform:translateY(2px);box-shadow:0 1px 0 #160f0c}
.ddm-list button.primary{background:#e8b83e}
.ddm-list button.danger{color:#8e2a1a;border-color:#8e2a1a;box-shadow:0 3px 0 #8e2a1a}
.ddm-list button[disabled]{opacity:.45;cursor:default;transform:none}
.ddm-row{display:flex;gap:7px}.ddm-row button{flex:1}
.ddm-sep{height:1px;background:rgba(22,15,12,.18);margin:4px 0}
.ddm-foot{margin:12px 0 0 34px;font:400 16px 'Patrick Hand',cursive;color:#6a5a4e}
.ddm-confirm{margin-left:34px}
.ddm-confirm p{font:400 20px 'Patrick Hand',cursive;margin:0 0 12px}
.ddm-card .dd-sound{margin:10px 0 0 34px}
` + SOUND_CSS;

export function installMenu({ scene = 'counter', onRestartDay = null, onNextDay = null, beforeLeave = null, extra = [], getState = load, onDeliver = null } = {}) {
  if (!document.getElementById('ddm-style')) {
    const st = document.createElement('style'); st.id = 'ddm-style'; st.textContent = CSS; document.head.appendChild(st);
    if (!document.querySelector('link[href*="Patrick+Hand"]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Nunito:wght@400;700;800;900&family=Patrick+Hand&display=swap';
      document.head.appendChild(l);
    }
  }
  const btn = document.createElement('button'); btn.className = 'ddm-btn'; btn.id = 'ddm-open'; btn.textContent = '☰ Menu';
  const veil = document.createElement('div'); veil.className = 'ddm-veil'; veil.id = 'ddm-veil';
  veil.innerHTML = '<div class="ddm-card" role="dialog" aria-modal="true" aria-label="Game menu"><div class="ddm-tape"></div><div class="ddm-body"></div></div>';
  document.body.append(btn, veil);
  const body = veil.querySelector('.ddm-body');

  const leave = (href) => { try { beforeLeave?.(); } catch (e) { console.warn(e); } location.href = href; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const item = (icon, label, fn, cls = '') => { const b = el('button', cls); b.append(el('span', '', icon), el('span', '', label)); b.onclick = () => { sfx('click'); fn(); }; return b; };

  function confirmView(text, yesLabel, yes) {
    body.replaceChildren();
    body.append(el('div', 'ddm-h', 'Sure?'));
    const c = el('div', 'ddm-confirm'); c.append(el('p', '', text));
    const list = el('div', 'ddm-list');
    list.append(item('✔', yesLabel, yes, 'danger'), item('↩', 'Never mind', mainView));
    c.append(list); body.append(c);
  }

  function mainView() {
    const s = load(); const info = slotInfo(activeSlot());
    body.replaceChildren();
    body.append(el('div', 'ddm-h', s.shopName || 'Corner Counter'));
    body.append(el('div', 'ddm-sub', `Day ${s.day}${dayName ? ' · ' + dayName(s.day) : ''} · $${Math.round(s.cash).toLocaleString()} · Rep ${s.rep}`));
    const list = el('div', 'ddm-list');
    list.append(item('▶', 'Resume', close, 'primary'));
    list.append(el('div', 'ddm-sep'));
    for (const [k, sc] of Object.entries(SCENES)) if (k !== scene) list.append(item(sc.icon, 'Go to ' + sc.label.toLowerCase(), () => leave(sc.href)));
    if (onNextDay) list.append(item('🌙', 'End the day', () => { close(); onNextDay(); }));
    if (onRestartDay) list.append(item('↺', 'Restart today', () => confirmView('Start today over? Anything you did today is lost.', 'Restart today', () => { close(); onRestartDay(); })));
    for (const x of extra) list.append(item(x.icon || '•', x.label, () => { close(); x.onClick(); }));
    list.append(el('div', 'ddm-sep'));
    const tips = el('div', 'ddm-row'); // tutorial tips: on/off and replay, side by side
    tips.append(tutorial.off
      ? item('💡', 'Tips: off', () => { close(); tutorial.setOff(false); tutorial.flash('Tips are on. They show as things come up.'); })
      : item('💡', 'Tips: on', () => { tutorial.setOff(true); mainView(); }),
    item('↻', 'Replay tips', () => { close(); tutorial.replay(); tutorial.flash('Tips reset. They show again as things come up.'); }));
    tips.firstChild.title = tutorial.off ? 'Turn tutorial tips back on' : 'Turn tutorial tips off';
    list.append(tips);
    list.append(el('div', 'ddm-sep'));
    list.append(item('✦', 'New game', () => leave('menu.html?new=1')));
    list.append(item('🏠', 'Save & quit to main menu', () => { try { beforeLeave?.(); } catch {} save(load()); location.href = 'menu.html'; }));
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
  const orders = installOrders({ scene, getState, onDeliver });
  // the Gems button (rough stones, cutters, the grading lab) sits under Orders
  const gems = installLapidary({ scene, getState });
  const api = { open, close, orders, gems, tutorial, get isOpen() { return veil.classList.contains('on') || orders.isOpen || gems.isOpen; } };
  window.__menu = api;
  return api;
}
export { reset };

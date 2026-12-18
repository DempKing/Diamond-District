// The shop cat in the counter scene: a little ginger cat built from simple shapes, its visits, its bed and its buttons.
// The rules (when it visits, how it gets friendly, adoption) are in shared/cat.js; this file only shows them.
//   const cat = installShopCat({ THREE, scene, camera, canvas, spot, path, getGame, getPhase, blocked, save });
//   cat.update(dt, t); // every frame
// `spot` is where it sits and, once adopted, where its bed goes: { x, y, z, ry } in world space (y = top of the surface).
// The scene picks it beside the shop window, so a scene with another layout only has to pass another spot.
// `path` is the walk in, as [x, z] points on the same surface, from out of sight to just before the spot.
import { catState, catWhere, greetCat, petCat, answerAdopt, suggestName } from './shared/cat.js';
import { tutorial } from './shared/tutorial.js';

const CSS = `
.ddc-bar{position:fixed;z-index:30;transform:translate(-50%,-100%);display:none;gap:6px;pointer-events:auto}
.ddc-bar.on{display:flex;animation:ddcIn .25s ease-out}
@keyframes ddcIn{from{opacity:0;transform:translate(-50%,-80%)}}
.ddc-bar button{height:40px;padding:0 14px;border-radius:20px;border:3px solid #160f0c;font:900 15px Nunito,system-ui,sans-serif;cursor:pointer;
  box-shadow:0 3px 0 #160f0c;color:#160f0c;background:#fbf5e6;white-space:nowrap}
.ddc-bar button.go{background:#e8b83e}
.ddc-bar button:active{transform:translateY(2px);box-shadow:0 1px 0 #160f0c}
.ddc-say{position:fixed;z-index:29;transform:translate(-50%,-100%) rotate(-3deg);background:#fffdf6;border:3px solid #160f0c;border-radius:14px;padding:2px 12px;
  font:400 22px 'Patrick Hand',cursive;color:#22181a;box-shadow:3px 4px 0 rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .25s;white-space:nowrap}
.ddc-say.on{opacity:1}
.ddc-heart{position:fixed;z-index:29;pointer-events:none;font-size:22px;color:#e2485a;text-shadow:0 2px 0 #160f0c;animation:ddcHeart 1.4s ease-out forwards}
@keyframes ddcHeart{from{opacity:1;transform:translate(-50%,0) scale(.6)}to{opacity:0;transform:translate(calc(-50% + var(--dx)),-70px) scale(1.15)}}
.ddc-veil{position:fixed;inset:0;z-index:62;background:rgba(14,9,7,.5);display:none;align-items:center;justify-content:center}
.ddc-veil.on{display:flex}
.ddc-card{width:min(400px,90vw);background:#fbf5e6;border:3px solid #160f0c;box-shadow:6px 8px 0 rgba(0,0,0,.45);padding:20px 24px 18px;box-sizing:border-box;
  transform:rotate(-1deg);font-family:'Patrick Hand',cursive;color:#22181a;position:relative;animation:ddcIn2 .3s ease-out}
@keyframes ddcIn2{from{opacity:0;transform:translateY(12px) rotate(-1deg)}}
.ddc-card:before{content:'';position:absolute;top:-11px;left:50%;width:96px;height:22px;margin-left:-48px;background:rgba(232,215,160,.9);transform:rotate(-3deg)}
.ddc-card h2{margin:0 0 6px;font-weight:400;font-size:32px;line-height:1}
.ddc-card p{margin:0 0 12px;font-size:20px;line-height:1.2}
.ddc-card label{display:block;font:900 12px Nunito,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#7a2e1e;margin-bottom:4px}
.ddc-card input{width:100%;box-sizing:border-box;font:400 24px 'Patrick Hand',cursive;padding:4px 10px;border:2px solid #160f0c;border-radius:8px;background:#fff;color:#22181a}
.ddc-btns{display:flex;gap:10px;margin-top:14px}
.ddc-btns button{height:46px;padding:0 18px;border-radius:10px;border:3px solid #160f0c;font:900 16px Nunito,system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 0 #160f0c;background:#fbf5e6;color:#160f0c}
.ddc-btns button.go{background:#e8b83e}
`;

// ---------- sounds: a small synth, so no audio files are needed ----------
let actx = null;
function soundLevel() { try { const p = JSON.parse(localStorage.getItem('diamond-district-audio')) || {}; return p.muted ? 0 : p.sfx ?? 0.8; } catch { return 0.8; } }
function audio() { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; actx ??= new AC(); if (actx.state !== 'running') actx.resume(); return actx; }
function meow(pitch = 1) {
  const vol = soundLevel(), a = vol && audio(); if (!a) return;
  const t = a.currentTime + 0.02, o = a.createOscillator(), g = a.createGain(), f1 = a.createBiquadFilter(), f2 = a.createBiquadFilter(), out = a.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(480 * pitch, t); o.frequency.linearRampToValueAtTime(760 * pitch, t + 0.18); o.frequency.linearRampToValueAtTime(430 * pitch, t + 0.55);
  f1.type = 'bandpass'; f1.Q.value = 6; f1.frequency.setValueAtTime(700, t); f1.frequency.linearRampToValueAtTime(1500, t + 0.2); f1.frequency.linearRampToValueAtTime(900, t + 0.55);
  f2.type = 'bandpass'; f2.Q.value = 8; f2.frequency.value = 2600;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.06); g.gain.setValueAtTime(1, t + 0.35); g.gain.linearRampToValueAtTime(0, t + 0.6);
  out.gain.value = 0.5 * vol;
  o.connect(g); g.connect(f1); g.connect(f2); f1.connect(out); f2.connect(out); out.connect(a.destination);
  o.start(t); o.stop(t + 0.65);
}
function purr(dur = 1.8) {
  const vol = soundLevel(), a = vol && audio(); if (!a) return;
  const t = a.currentTime + 0.02, n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) { const s = i / a.sampleRate, beat = 0.5 + 0.5 * Math.sin(s * Math.PI * 2 * 26); d[i] = (Math.random() * 2 - 1) * beat * beat * Math.min(1, s * 4, (dur - s) * 3); }
  const src = a.createBufferSource(), lp = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf; lp.type = 'lowpass'; lp.frequency.value = 260; g.gain.value = 0.9 * vol;
  src.connect(lp); lp.connect(g); g.connect(a.destination); src.start(t);
}

// ---------- the cat model ----------
const FUR = 0xd98a3d, CREAM = 0xf4e0c0, PINK = 0xe89a9a;
function furTexture(THREE) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#d98a3d'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#a85a22'; g.lineCap = 'round';
  for (let k = 0; k < 9; k++) { // tabby bands across the back
    const x = 22 + k * 26; g.lineWidth = 7 - (k % 3); g.beginPath(); g.moveTo(x, 0);
    for (let y = 0; y <= 128; y += 16) g.lineTo(x + Math.sin(y * 0.09 + k) * 6, y); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

function buildCat(THREE) {
  const fur = new THREE.MeshStandardMaterial({ color: 0xffffff, map: furTexture(THREE), roughness: 0.95 });
  const plain = new THREE.MeshStandardMaterial({ color: FUR, roughness: 0.95 });
  const cream = new THREE.MeshStandardMaterial({ color: CREAM, roughness: 0.95 });
  const pink = new THREE.MeshStandardMaterial({ color: PINK, roughness: 0.7 });
  const eyeM = new THREE.MeshStandardMaterial({ color: 0x1d2a12, roughness: 0.25, metalness: 0.1 });
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = (geo, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  const sphere = (r) => new THREE.SphereGeometry(r, 20, 14);

  const root = new THREE.Group(); root.name = 'shopCat';
  const body = new THREE.Group(); root.add(body);
  const torsoGeo = sphere(1); torsoGeo.rotateX(Math.PI / 2); // poles along the length, so the stripes go across the back
  const torso = mesh(torsoGeo, fur, body); torso.scale.set(0.075, 0.068, 0.15);
  const chest = mesh(sphere(0.052), cream, body, 0, -0.012, 0.1); chest.scale.set(1, 1, 0.8);

  const head = new THREE.Group(); root.add(head);
  const skull = mesh(sphere(0.062), fur, head); skull.scale.set(1.12, 0.95, 0.98);
  const cheeks = mesh(sphere(0.034), cream, head, 0, -0.022, 0.04); cheeks.scale.set(1.25, 0.8, 0.8);
  mesh(sphere(0.008), pink, head, 0, -0.008, 0.066);
  const ear = (s) => {
    const e = mesh(new THREE.ConeGeometry(0.026, 0.05, 12), plain, head, s * 0.036, 0.05, -0.006); e.rotation.z = -s * 0.35;
    const inner = mesh(new THREE.ConeGeometry(0.015, 0.032, 10), pink, e, 0, -0.004, 0.009); inner.rotation.x = -0.12;
    return e;
  };
  const ears = [ear(-1), ear(1)];
  const eyes = [-1, 1].map((s) => { const e = mesh(sphere(0.0115), eyeM, head, s * 0.027, 0.012, 0.052); e.scale.z = 0.6; mesh(new THREE.SphereGeometry(0.003, 8, 6), shine, e, 0.004, 0.004, 0.009); return e; });
  const wh = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([-1, 1].flatMap((s) => [0, 1].flatMap((k) => [
    new THREE.Vector3(s * 0.02, -0.018 - k * 0.006, 0.06), new THREE.Vector3(s * 0.085, -0.008 - k * 0.018, 0.05)]))), new THREE.LineBasicMaterial({ color: 0xfff8ec }));
  head.add(wh);

  const legGeo = new THREE.CylinderGeometry(0.017, 0.015, 0.12, 10); legGeo.translate(0, -0.06, 0);
  const leg = (x, y, z, m) => { const p = new THREE.Group(); p.position.set(x, y, z); root.add(p); mesh(legGeo, m, p); const paw = mesh(sphere(0.02), cream, p, 0, -0.118, 0.006); paw.scale.set(1, 0.7, 1.25); return p; };
  const legs = { fl: leg(-0.04, 0.13, 0.09, plain), fr: leg(0.04, 0.13, 0.09, plain), bl: leg(-0.045, 0.13, -0.09, fur), br: leg(0.045, 0.13, -0.09, fur) };

  const tail = []; let parent = root;
  for (let i = 0; i < 8; i++) {
    const r0 = 0.017 - i * 0.0011, L = 0.034;
    const geo = new THREE.CylinderGeometry(r0 * 0.92, r0, L + 0.006, 8); geo.rotateX(Math.PI / 2); geo.translate(0, 0, -L / 2);
    const g = new THREE.Group(); if (i) g.position.z = -L; parent.add(g); mesh(geo, i === 7 ? cream : plain, g); tail.push(g); parent = g;
  }
  return { root, body, head, ears, eyes, legs, tail };
}

// poses: where each part goes. Positions in the cat's own space (+z = nose, y up, origin on the ground under its middle).
const POSE = {
  walk: { body: [0, 0.145, 0, 0], head: [0, 0.215, 0.165, 0.1], legs: { fl: [-0.04, 0.13, 0.09, 0], fr: [0.04, 0.13, 0.09, 0], bl: [-0.045, 0.13, -0.09, 0], br: [0.045, 0.13, -0.09, 0] }, tail: [0, 0.17, -0.135, 0.5, 0.22, 0] },
  sit: { body: [0, 0.112, -0.03, -0.78], head: [0, 0.3, 0.07, -0.08], legs: { fl: [-0.034, 0.13, 0.07, 0], fr: [0.034, 0.13, 0.07, 0], bl: [-0.062, 0.035, -0.05, -1.5], br: [0.062, 0.035, -0.05, -1.5] }, tail: [0.02, 0.022, -0.13, -0.15, 0, 0.42] },
  lie: { body: [0, 0.072, 0, 0], head: [0.02, 0.1, 0.15, 0.32], legs: { fl: [-0.035, 0.028, 0.07, -1.5], fr: [0.035, 0.028, 0.07, -1.5], bl: [-0.06, 0.03, -0.06, -1.5], br: [0.06, 0.03, -0.06, -1.5] }, tail: [0.03, 0.03, -0.14, -0.05, 0, 0.5] },
};

function buildBed(THREE) {
  const g = new THREE.Group(); g.name = 'catBed';
  const fabric = new THREE.MeshStandardMaterial({ color: 0x9c3a34, roughness: 0.95 });
  const pad = new THREE.MeshStandardMaterial({ color: 0xead7b2, roughness: 1 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.165, 0.025, 32), fabric); base.position.y = 0.0125;
  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 32), pad); cushion.position.y = 0.03; cushion.scale.y = 1;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.032, 14, 40), fabric); rim.rotation.x = Math.PI / 2; rim.position.y = 0.04;
  for (const m of [base, cushion, rim]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  g.scale.set(1, 1, 0.82);
  return g;
}

export function installShopCat({ THREE, scene, camera, canvas, spot, path, getGame, getPhase, blocked = () => false, save = () => {} }) {
  if (!document.getElementById('ddc-style')) { const st = document.createElement('style'); st.id = 'ddc-style'; st.textContent = CSS; document.head.appendChild(st); }
  const bar = document.createElement('div'); bar.className = 'ddc-bar'; bar.id = 'ddc-bar';
  const say = document.createElement('div'); say.className = 'ddc-say';
  const veil = document.createElement('div'); veil.className = 'ddc-veil'; veil.id = 'ddc-adopt';
  document.body.append(bar, say, veil);
  for (const t of ['pointerdown', 'pointerup', 'click']) { bar.addEventListener(t, (e) => e.stopPropagation()); veil.addEventListener(t, (e) => e.stopPropagation()); }

  const cat = buildCat(THREE), bed = buildBed(THREE);
  scene.add(cat.root, bed);
  cat.root.visible = false; bed.visible = false;
  const bedH = 0.03; // the cushion top
  bed.position.set(spot.x, spot.y, spot.z); bed.rotation.y = spot.ry;

  // scene state: gone | walkIn | sit | nap | walkOut | bed
  let mode = 'gone', walk = null, wait = 0, pose = 'sit', sleepy = 0, petT = 0, sayT = 0, barKey = '', clock = 0;
  const cur = { body: [0, 0, 0, 0], head: [0, 0, 0, 0], legs: {}, tail: [0, 0, 0, 0, 0, 0] };
  const copyPose = (p) => { cur.body = [...p.body]; cur.head = [...p.head]; cur.legs = Object.fromEntries(Object.entries(p.legs).map(([k, v]) => [k, [...v]])); cur.tail = [...p.tail]; };
  copyPose(POSE.sit);
  const G = () => getGame(), state = () => catState(G());

  const spotPos = () => new THREE.Vector3(spot.x, spot.y, spot.z);
  function placeAtSpot(onBed) { cat.root.position.copy(spotPos()); if (onBed) cat.root.position.y += bedH; cat.root.rotation.y = onBed ? spot.ry + (spot.bedTurn ?? -0.5) : spot.ry; }
  function startWalk(points, then) {
    const pts = points.map(([x, z]) => new THREE.Vector3(x, spot.y, z));
    let len = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = pts[i].distanceTo(pts[i - 1]); seg.push(d); len += d; }
    walk = { pts, seg, len, s: 0, then }; pose = 'walk'; cat.root.visible = true;
    cat.root.position.copy(pts[0]);
  }
  const pathIn = () => [...path, [spot.x, spot.z]];

  function speak(text, secs = 2) { say.textContent = text; say.classList.add('on'); sayT = secs; }
  function hearts(n = 3) {
    const p = screenOf(0.26); if (!p) return;
    for (let i = 0; i < n; i++) setTimeout(() => { const h = document.createElement('div'); h.className = 'ddc-heart'; h.textContent = '♥'; h.style.left = p.x + (i - 1) * 14 + 'px'; h.style.top = p.y + 'px'; h.style.setProperty('--dx', (i - 1) * 18 + 'px'); document.body.appendChild(h); setTimeout(() => h.remove(), 1500); }, i * 180);
  }
  const tmpV = new THREE.Vector3();
  function screenOf(up) {
    cat.root.updateMatrixWorld(true); tmpV.set(0, up, 0.02); cat.root.localToWorld(tmpV); tmpV.project(camera);
    if (tmpV.z > 1) return null; return { x: (tmpV.x + 1) / 2 * innerWidth, y: (1 - tmpV.y) / 2 * innerHeight };
  }

  // ---------- what the player does ----------
  function greet() { if (!greetCat(G())) return; save(); meow(1.05); speak('Mrrp?'); pose = 'sit'; sleepy = 0; render(); }
  function pet() {
    const c = state();
    if (c.adopted) { purr(); hearts(); speak(c.name + ' purrs.', 1.8); petT = 1.6; return; }
    const r = petCat(G()); if (!r.ok) return;
    save(); purr(); hearts(); petT = 1.8; speak('Prrrr…', 1.8);
    if (r.ask) setTimeout(askAdopt, 1700);
    else setTimeout(() => { if (mode === 'sit') { mode = 'nap'; pose = 'lie'; } render(); }, 1900);
    render();
  }
  function askAdopt() {
    const c = state(); if (c.adopted || c.today.asked) return;
    veil.innerHTML = `<div class="ddc-card" role="dialog" aria-modal="true" aria-label="Adopt the cat"><h2>Stay for good?</h2>
      <p>This little ginger cat keeps coming back, and today it curled up by the window like it lives here. Adopt it? It would get a bed by the shop window.</p>
      <label for="ddc-name">Name</label><input id="ddc-name" maxlength="18" autocomplete="off">
      <div class="ddc-btns"><button type="button" class="go" data-c="yes">Adopt</button><button type="button" data-c="no">Not yet</button></div></div>`;
    veil.querySelector('input').value = suggestName(G());
    veil.classList.add('on');
    veil.querySelector('[data-c="yes"]').onclick = () => { const name = veil.querySelector('input').value; veil.classList.remove('on'); answerAdopt(G(), true, name); save(); settleHome(); };
    veil.querySelector('[data-c="no"]').onclick = () => { veil.classList.remove('on'); answerAdopt(G(), false); save(); mode = 'nap'; pose = 'lie'; speak('…', 1); render(); };
  }
  function settleHome() {
    bed.visible = true; bed.scale.setScalar(0.01); grow = 0;
    mode = 'bed'; pose = 'lie'; placeAtSpot(true); meow(1.1); hearts(5); speak(state().name + ' moved in!', 2.4); render();
  }
  let grow = 1;

  // ---------- buttons over the cat ----------
  function render() {
    const c = state(), t = c.today, hide = blocked() || veil.classList.contains('on');
    let key = '', html = '';
    if (!hide && (mode === 'sit' || mode === 'nap') && !c.adopted) {
      if (!t.greeted) { key = 'hi'; html = '<button type="button" class="go" data-c="hi">👋 Say hello</button>'; }
      else if (!t.petted) { key = 'pet'; html = '<button type="button" class="go" data-c="pet">✋ Pet the cat</button>'; }
    }
    if (key !== barKey) { barKey = key; bar.innerHTML = html; bar.classList.toggle('on', !!key); bar.querySelector('[data-c="hi"]')?.addEventListener('click', greet); bar.querySelector('[data-c="pet"]')?.addEventListener('click', pet); }
  }

  // tap the cat itself: say hello, then pet (also pets the adopted cat on its bed)
  const ray = new THREE.Raycaster(), m2 = new THREE.Vector2();
  function hitCat(e) {
    if (!cat.root.visible || blocked() || veil.classList.contains('on') || mode === 'walkIn' || mode === 'walkOut') return false;
    m2.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(m2, camera);
    return ray.intersectObject(cat.root, true).length > 0;
  }
  addEventListener('click', (e) => {
    if (e.target !== canvas || !hitCat(e)) return;
    e.stopPropagation();
    const c = state(); if (c.adopted || c.today.greeted) pet(); else greet();
  }, true);
  canvas.addEventListener('pointermove', (e) => { if (hitCat(e)) canvas.style.cursor = 'pointer'; });

  // ---------- each frame ----------
  function want() { return catWhere(G(), getPhase()); }
  function reconcile(dt) {
    const w = want(), c = state();
    if (w === 'home') { bed.visible = true; if (mode !== 'bed') { mode = 'bed'; pose = 'lie'; placeAtSpot(true); cat.root.visible = true; copyPose(POSE.lie); walk = null; } return; }
    bed.visible = false;
    if (w === 'visiting') {
      if (mode === 'gone' || mode === 'walkOut' && !walk) {
        if (c.today.arrived) { mode = c.today.petted ? 'nap' : 'sit'; pose = mode === 'nap' ? 'lie' : 'sit'; placeAtSpot(false); cat.root.visible = true; copyPose(POSE[pose]); return; }
        if (blocked()) return;
        wait += dt; if (wait < 2.5) return;
        wait = 0; c.today.arrived = true; save();
        mode = 'walkIn'; startWalk(pathIn(), () => { mode = 'sit'; pose = 'sit'; cat.root.rotation.y = spot.ry; meow(0.95); speak('Mrrp.', 1.6); });
      }
      return;
    }
    // away
    wait = 0;
    if (mode === 'sit' || mode === 'nap') { mode = 'walkOut'; startWalk([[spot.x, spot.z], ...[...path].reverse()], () => { mode = 'gone'; cat.root.visible = false; }); }
    else if (mode === 'walkIn') { mode = 'walkOut'; const p = cat.root.position; startWalk([[p.x, p.z], ...[...path].reverse()], () => { mode = 'gone'; cat.root.visible = false; }); }
    else if (mode === 'bed') { mode = 'gone'; cat.root.visible = false; }
  }

  function animate(dt, t) {
    // walking along the path
    let stride = 0;
    if (walk) {
      walk.s = Math.min(walk.len, walk.s + dt * 0.26);
      let s = walk.s, i = 0; while (i < walk.seg.length - 1 && s > walk.seg[i]) { s -= walk.seg[i]; i++; }
      const a = walk.pts[i], b = walk.pts[i + 1], k = walk.seg[i] ? Math.min(1, s / walk.seg[i]) : 1;
      cat.root.position.lerpVectors(a, b, k);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z); let d = yaw - cat.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); cat.root.rotation.y += d * Math.min(1, dt * 8);
      stride = walk.s * 38;
      if (walk.s >= walk.len) { const then = walk.then; walk = null; then?.(); }
    }
    // ease every part toward the pose
    const P = POSE[pose], k = Math.min(1, dt * 5);
    const ease = (arr, tgt) => { for (let i = 0; i < arr.length; i++) arr[i] += (tgt[i] - arr[i]) * k; };
    ease(cur.body, P.body); ease(cur.head, P.head); ease(cur.tail, P.tail); for (const n in P.legs) ease(cur.legs[n] ??= [...P.legs[n]], P.legs[n]);
    const breathe = Math.sin(t * (pose === 'lie' ? 1.6 : 2.4)) * (pose === 'lie' ? 0.004 : 0.002);
    cat.body.position.set(cur.body[0], cur.body[1] + breathe + (walk ? Math.abs(Math.sin(stride)) * 0.006 : 0), cur.body[2]); cat.body.rotation.x = cur.body[3];
    cat.body.scale.y = pose === 'lie' ? 0.86 + breathe * 6 : 1;
    const petting = petT > 0; if (petting) petT -= dt;
    cat.head.position.set(cur.head[0], cur.head[1], cur.head[2]);
    cat.head.rotation.x = cur.head[3] + (petting ? -0.15 : 0);
    cat.head.rotation.z = petting ? Math.sin(t * 5) * 0.12 : Math.sin(t * 0.7) * 0.05;
    cat.head.rotation.y = walk ? 0 : pose === 'sit' ? Math.sin(t * 0.45) * 0.35 : 0;
    for (const [n, g] of Object.entries(cat.legs)) {
      const L = cur.legs[n]; g.position.set(L[0], L[1], L[2]);
      const ph = n === 'fl' || n === 'br' ? 0 : Math.PI; g.rotation.x = L[3] + (walk ? Math.sin(stride + ph) * 0.55 : 0);
    }
    // eyes shut while napping, on the bed, or enjoying a pet
    const shut = petting || mode === 'nap' || mode === 'bed'; sleepy += ((shut ? 1 : 0) - sleepy) * Math.min(1, dt * 6);
    const blink = !shut && (t % 4.3) < 0.12 ? 0.15 : 1;
    cat.eyes.forEach((e) => { e.scale.y = Math.max(0.12, (1 - sleepy) * blink); });
    cat.ears.forEach((e, i) => { e.rotation.x = (t % 6.1) < 0.15 && i === 0 ? -0.4 : 0; });
    // tail: base pose + a lazy sway
    const T = cur.tail; cat.tail[0].position.set(T[0], T[1], T[2]); cat.tail[0].rotation.x = T[3];
    const swish = walk ? Math.sin(t * 3) * 0.12 : Math.sin(t * (shut ? 0.8 : 1.4)) * (shut ? 0.04 : 0.1);
    cat.tail.forEach((g, i) => { if (i) g.rotation.x = T[4]; g.rotation.y = T[5] + swish * (i / 4); });
    if (grow < 1) { grow = Math.min(1, grow + dt * 2.5); const s = 1 - Math.pow(1 - grow, 3); bed.scale.set(s, s, 0.82 * s); }
  }

  function update(dt, t) {
    clock += dt;
    if (!getPhase()) return;
    reconcile(dt);
    if (cat.root.visible) animate(dt, t);
    if (sayT > 0) { sayT -= dt; if (sayT <= 0) say.classList.remove('on'); }
    render();
    const p = cat.root.visible ? screenOf(pose === 'sit' ? 0.4 : 0.22) : null;
    if (p) { bar.style.left = p.x + 'px'; bar.style.top = p.y - 6 + 'px'; say.style.left = p.x + 'px'; say.style.top = p.y - (barKey ? 52 : 4) + 'px'; }
    if (barKey) tutorial.tip('cat', { at: '#ddc-bar', stale: () => !barKey || blocked() });
    if (mode === 'bed' && grow >= 1 && !walk) tutorial.tip('catHome', { at: () => screenOf(0.1), stale: () => mode !== 'bed' });
  }

  const api = { update, mode: () => mode, greet, pet, answer: (yes, name) => { if (!veil.classList.contains('on')) askAdopt(); veil.querySelector('input').value = name || ''; veil.querySelector(yes ? '[data-c="yes"]' : '[data-c="no"]').click(); }, screen: () => screenOf(0.2), state };
  window.__cat = api; // tests
  return api;
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { canvasTex, woodTex, beadboardTex, roomMapped, leatherMat, shopEnvironment, easeDaylight, dustMotes, createFx, fontsReady } from './shared/look.js';
import { icon } from './shared/icons.js';
import { installMenu } from './shared/menu.js';
import { tutorial } from './shared/tutorial.js';
import { installShopCat } from './cat-scene.js';
import { music, sfx, preload } from './shared/audio.js';
import { setVisitorSalt } from './counter-data.js';
import { METALS, GEMS, load, save, reset, uid, driftPrices, dayName, metalTotals, describeStone, seeded, stoneValue, addStone, keepMorning, PIECE_TYPES } from './shared/state.js';
import { deliverOrder, believedKind, orderPay, reviewOrder } from './shared/orders.js';
import { statsOf, bump, rankOf, rankProgress, depositRate, goalsReady, goalsNext, RANKS } from './shared/progress.js';
import { clientOf, hearts, warm, learn, meet, payBonus, dealerCut, extraPatience, tastes, pitchesFor, PITCH } from './shared/clients.js';
import { newsOf, trendOf, trendMult, crowdOf, stoneSale, openMarket, spark, bulkPrice } from './shared/market.js';
import { has, checkMinutes } from './shared/fittings.js';
import { heartsHTML } from './shared/shopbook.js';
import { catGift, catCharms } from './shared/cat.js';
import { LOCATIONS, shopTier, shopOf, displaySlots, rentFor, leaseCheck, moveShop } from './shared/shop.js';
import { CHARS, CATCH, catchRep, LIE_NAME, RENT, QUOTES, money, round5, offerValue, resaleValue, offerLabel, shortLabel, fact, isRed, rowLabel,
  reading, claimLine, CALLS, callsFor, judge, shown, storyOf, floorShare, OFFERS, answerOffer, pieceScore, maxPay, respond, visitorsFor, catalogueFor, CUSTOMER_BLURB } from './counter-data.js';

// ---------- game state ----------
// G is the shared save (state.js). G.counter holds this scene's day: phase, visitor queue, today's stats.
let G = load();
let C = null; // = G.counter
const TOOLS = [['loupe', 'Loupe'], ['scale', 'Scale'], ['acid', 'Acid / tester'], ['hot', 'Hot sheet'], ['id', 'Ask for ID']];
const H = (h, m = 0) => h * 60 + m;
const PHASE_END = { morning: H(12), afternoon: H(18) };
const clockText = (m) => String(((Math.floor(m / 60) - 1) % 12) + 1).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const cur = () => (C && (C.phase === 'morning' || C.phase === 'afternoon') ? C.queue[C.qi] : null);

// ---------- renderer ----------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const fx = createFx(renderer); // bloom, grade and vignette; also owns the canvas size (shared/look.js)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1210);
scene.fog = new THREE.Fog(0x101a17, 6, 14);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = shopEnvironment(pmrem);
scene.environmentIntensity = 0.5;

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.05, 40);
const CAM_BASE = new THREE.Vector3(0, 1.5, 1.62);
const LOOK = new THREE.Vector3(0, 1.02, -0.9);
camera.position.copy(CAM_BASE);
camera.lookAt(LOOK);

// ---------- canvas texture helpers ----------
function redraw(t, draw) { const { canvas, g } = t.userData; g.clearRect(0, 0, canvas.width, canvas.height); draw(g, canvas.width, canvas.height); t.needsUpdate = true; }
function rand(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

// the desk pad: oxblood leather with a gold-tooled border and a centimetre grid for measuring
const matTex = canvasTex(1024, 560, (g, w, h) => {
  const c = g.createRadialGradient(w / 2, h * 0.45, 60, w / 2, h / 2, w * 0.62); c.addColorStop(0, '#7a2733'); c.addColorStop(1, '#4c141d');
  g.fillStyle = c; g.fillRect(0, 0, w, h);
  const r = rand(19); for (let k = 0; k < 9000; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,190,170'},${r() * 0.05})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
  g.strokeStyle = 'rgba(240,208,138,.10)'; g.lineWidth = 1.5;
  for (let x = 72; x < w - 60; x += 40) { g.beginPath(); g.moveTo(x, 60); g.lineTo(x, h - 60); g.stroke(); }
  for (let y = 60; y < h - 50; y += 40) { g.beginPath(); g.moveTo(60, y); g.lineTo(w - 60, y); g.stroke(); }
  const cut = (i, k) => { g.beginPath(); g.moveTo(i + k, i); g.lineTo(w - i - k, i); g.lineTo(w - i, i + k); g.lineTo(w - i, h - i - k); g.lineTo(w - i - k, h - i); g.lineTo(i + k, h - i); g.lineTo(i, h - i - k); g.lineTo(i, i + k); g.closePath(); g.stroke(); };
  g.strokeStyle = '#d8ae58'; g.lineWidth = 5; cut(28, 34); g.lineWidth = 1.5; cut(40, 32);
  g.setLineDash([9, 7]); g.strokeStyle = 'rgba(240,215,170,.45)'; g.lineWidth = 2; g.strokeRect(11, 11, w - 22, h - 22); g.setLineDash([]); // stitching
  g.fillStyle = 'rgba(240,208,138,.7)'; for (let x = 72; x < w - 60; x += 8) g.fillRect(x, h - 46, 1.5, (x - 72) % 40 === 0 ? -16 : -8);
});

// ---------- customer portrait ----------
// Sculpted and rendered by tools/characters (see its README): assets/customers_game/<id>_<expr>.webp, one per mood
const custCanvas = document.createElement('canvas'); custCanvas.width = 832; custCanvas.height = 1024;
const custTex = new THREE.CanvasTexture(custCanvas); custTex.colorSpace = THREE.SRGBColorSpace; custTex.anisotropy = 4;
const artCache = {};
function artImage(file) {
  if (!artCache[file]) artCache[file] = new Promise((res) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null); img.src = 'assets/customers_game/' + file; });
  return artCache[file];
}
let painted = '';
async function paintCustomer(id, expr) {
  const g = custCanvas.getContext('2d');
  if (!id) { painted = ''; g.clearRect(0, 0, 832, 1024); custTex.needsUpdate = true; return; }
  const file = id + '_' + (expr || CHARS[id].expr) + '.webp';
  if (painted === file) return;
  painted = file;
  const img = await artImage(file);
  if (painted !== file) return;
  g.clearRect(0, 0, 832, 1024);
  if (img) g.drawImage(img, 0, 0, 832, 1024);
  custTex.needsUpdate = true;
}
// The customer reacts to what you do.
function react(expr) { const v = cur(); if (v) paintCustomer(v.who, expr); }

// ---------- street backdrop ----------
// Canal Street from the counter: a deep, hazy avenue with lit shops on both sides. The painter works in daylight colours;
// frame() tints it for the time of day. Everything far away is painted small and enlarged so it reads as out of focus.
function drawCanalStreet(g, w, h) {
  const r = rand(2024), soft = (scale, paint) => { // paint at a fraction of the size, then enlarge: a blur Safari can do
    const c = document.createElement('canvas'); c.width = w / scale; c.height = h / scale; const k = c.getContext('2d'); k.scale(1 / scale, 1 / scale); paint(k); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h);
  };
  const grad = (k, y0, y1, ...cs) => { const s = k.createLinearGradient(0, y0, 0, y1); cs.forEach((c, i) => s.addColorStop(i / (cs.length - 1), c)); return s; };
  soft(5, (k) => { // sky and the far end of the avenue
    k.fillStyle = grad(k, 0, h * 0.85, '#4f86a8', '#8fb3b8', '#f0cf98', '#f2a868'); k.fillRect(0, 0, w, h);
    const sun = k.createRadialGradient(1060, 560, 10, 1060, 560, 520); sun.addColorStop(0, 'rgba(255,246,214,.95)'); sun.addColorStop(0.25, 'rgba(255,224,160,.5)'); sun.addColorStop(1, 'rgba(255,210,150,0)'); k.fillStyle = sun; k.fillRect(0, 0, w, h);
    [['#7f9aa2', 700, 330, 110], ['#6f8c96', 800, 230, 90], ['#8fa7a8', 905, 400, 90], ['#86a0a4', 1120, 300, 100], ['#6c8892', 1215, 210, 90], ['#64808a', 1300, 350, 120]].forEach(([c, x, y, bw]) => { k.fillStyle = grad(k, y, 900, c, '#e8bd8a'); k.fillRect(x, y, bw, h - y); });
    k.fillStyle = '#6c8892'; k.fillRect(838, 170, 14, 80); k.fillRect(1252, 150, 16, 70); // water tanks and spires
    k.beginPath(); k.moveTo(1240, 160); k.lineTo(1260, 90); k.lineTo(1280, 160); k.fill();
  });
  const block = (k, x, y, bw, cols, rows, brick, cornice, seed) => { // a brick tenement front with sash windows and a cornice
    const q = rand(seed), cw = bw / cols, ch = (700 - y - 50) / rows;
    k.fillStyle = grad(k, y, 720, brick[0], brick[1]); k.fillRect(x, y, bw, h - y);
    k.fillStyle = 'rgba(40,18,10,.10)'; for (let yy = y + 60; yy < 700; yy += 13) for (let xx = x + ((yy / 13) % 2) * 13; xx < x + bw; xx += 26) if (q() < 0.5) k.fillRect(xx, yy, 24, 11);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const ww = cw * 0.52, wh = ch * 0.66, wx = x + j * cw + (cw - ww) / 2, wy = y + 62 + i * ch;
      k.fillStyle = '#d9c7a4'; k.fillRect(wx - 8, wy - 14, ww + 16, 12); k.fillRect(wx - 8, wy + wh, ww + 16, 10);
      k.fillStyle = 'rgba(20,10,8,.55)'; k.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      k.fillStyle = q() < 0.4 ? grad(k, wy, wy + wh, '#ffe3a4', '#f3b768') : grad(k, wy, wy + wh, '#8fb0b8', '#3f5a62'); k.fillRect(wx, wy, ww, wh);
      k.fillStyle = 'rgba(255,255,255,.22)'; k.beginPath(); k.moveTo(wx, wy + wh * 0.5); k.lineTo(wx + ww * 0.6, wy); k.lineTo(wx + ww * 0.85, wy); k.lineTo(wx, wy + wh * 0.8); k.fill();
      k.fillStyle = '#efe3c8'; k.fillRect(wx, wy + wh / 2 - 3, ww, 6); k.fillRect(wx + ww / 2 - 2, wy, 4, wh);
    }
    k.fillStyle = cornice; k.fillRect(x - 10, y, bw + 20, 34); k.fillStyle = 'rgba(0,0,0,.3)'; k.fillRect(x - 10, y + 34, bw + 20, 9);
    k.fillStyle = 'rgba(255,255,255,.18)'; k.fillRect(x - 10, y, bw + 20, 6); for (let j = 0; j < bw / 26; j++) { k.fillStyle = 'rgba(0,0,0,.28)'; k.fillRect(x + j * 26, y + 18, 9, 16); }
  };
  const shopfront = (k, x, bw, awn, name, signC, textC) => {
    k.fillStyle = '#1c2a26'; k.fillRect(x, 700, bw, 330);
    k.fillStyle = signC; k.fillRect(x + 12, 704, bw - 24, 62); k.strokeStyle = '#d8ae58'; k.lineWidth = 3; k.strokeRect(x + 18, 710, bw - 36, 50);
    k.fillStyle = textC; k.font = '40px Limelight, Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(name, x + bw / 2, 737); k.textBaseline = 'alphabetic';
    const n = 2, pw = (bw - 60) / n; for (let i = 0; i < n; i++) { const wx = x + 20 + i * (pw + 20); k.fillStyle = grad(k, 800, 980, '#fff0c4', '#f2b662'); k.fillRect(wx, 800, pw, 170);
      for (let j = 0; j < 5; j++) { k.fillStyle = ['#6d1f2b', '#2b5f50', '#caa04c', '#3a4a6b'][Math.floor(r() * 4)]; const bx = wx + 14 + j * (pw - 28) / 5; k.beginPath(); k.ellipse(bx + 16, 962, 15, 12 + r() * 26, 0, 0, Math.PI * 2); k.fill(); } }
    for (let j = 0; j < bw / 38; j++) { k.fillStyle = j % 2 ? awn : '#f2e6cc'; k.beginPath(); k.moveTo(x + j * 38, 768); k.lineTo(x + (j + 1) * 38, 768); k.lineTo(x + (j + 1) * 38 + 5, 838); k.arc(x + j * 38 + 21, 838, 19, 0, Math.PI); k.fill(); }
    k.fillStyle = grad(k, 768, 850, 'rgba(0,0,0,0)', 'rgba(0,0,0,.28)'); k.fillRect(x, 768, bw + 8, 84);
  };
  soft(2.2, (k) => {
    block(k, 470, 250, 270, 3, 4, ['#a8705a', '#7c4a3a'], '#5a6a5c', 5); block(k, 1330, 190, 250, 3, 5, ['#c0a07a', '#94714f'], '#6a5040', 6);
    shopfront(k, 480, 250, '#a8443a', 'PEARLS', '#1f3f35', '#f0d08a'); shopfront(k, 1340, 240, '#2f6b55', 'WATCHES', '#5a1c26', '#f0d08a');
    k.fillStyle = grad(k, 930, 1024, '#8d8478', '#5e584f'); k.fillRect(0, 985, w, 60);
    // people passing: soft coats and hats
    [[840, '#3a4a52'], [905, '#6d3a30'], [1150, '#2f4238'], [1235, '#7a6a4c']].forEach(([x, c]) => { k.fillStyle = c; k.beginPath(); k.ellipse(x, 960, 24, 62, 0, 0, Math.PI * 2); k.fill(); k.beginPath(); k.arc(x, 885, 15, 0, Math.PI * 2); k.fill(); k.fillRect(x - 21, 870, 42, 6); });
  });
  soft(1.4, (k) => {
    block(k, -60, 90, 520, 4, 4, ['#8c4f3c', '#633327'], '#33493f', 8); block(k, 1590, 60, 520, 4, 4, ['#7a6052', '#54403a'], '#7d5b3a', 9);
    shopfront(k, 0, 450, '#8a2a34', 'GOLD & SILVER', '#143229', '#f0d08a'); shopfront(k, 1600, 460, '#1f5a49', 'WATCH REPAIR', '#2a1712', '#f0d08a');
    k.strokeStyle = '#1b2220'; k.lineWidth = 7; for (let i = 0; i < 3; i++) { const y = 300 + i * 145; k.beginPath(); k.moveTo(300, y); k.lineTo(470, y); k.stroke(); k.lineWidth = 3; for (let j = 0; j < 9; j++) { k.beginPath(); k.moveTo(305 + j * 20, y); k.lineTo(305 + j * 20, y - 44); k.stroke(); } k.beginPath(); k.moveTo(300, y - 44); k.lineTo(470, y - 44); k.stroke(); k.lineWidth = 6; k.beginPath(); k.moveTo(320, y); k.lineTo(450, y + 145); k.stroke(); }
    // lamp post with a warm globe
    k.fillStyle = '#17211e'; k.fillRect(1418, 330, 12, 700); k.fillRect(1408, 960, 32, 70); k.beginPath(); k.arc(1424, 330, 15, 0, Math.PI * 2); k.fill();
    const gl = k.createRadialGradient(1424, 292, 4, 1424, 292, 95); gl.addColorStop(0, 'rgba(255,248,220,1)'); gl.addColorStop(0.28, 'rgba(255,232,170,.95)'); gl.addColorStop(0.34, 'rgba(255,220,150,.35)'); gl.addColorStop(1, 'rgba(255,220,150,0)'); k.fillStyle = gl; k.fillRect(1320, 190, 210, 210);
  });
  const haze = g.createLinearGradient(0, h * 0.35, 0, h); haze.addColorStop(0, 'rgba(255,226,176,0)'); haze.addColorStop(0.7, 'rgba(255,220,168,.16)'); haze.addColorStop(1, 'rgba(120,90,60,.25)'); g.fillStyle = haze; g.fillRect(0, 0, w, h);
}
// the view out of the window depends on where the shop is (painters in the shop-look section below)
const streetTex = canvasTex(2048, 1024, (g, w, h) => [drawCanalStreet, drawMottStreet, drawDiamondRow, drawFifthAvenue][shopTier(G)](g, w, h));

// ---------- materials ----------
const M = {
  // planks, trim, bench and shelf are textured by their place in the room (roomMapped), so boards keep one size everywhere
  planks: roomMapped(new THREE.MeshStandardMaterial({ map: beadboardTex('#2c6152', 7, 8), roughness: 0.62 }), [0.96, 0.96]),
  trim: roomMapped(new THREE.MeshStandardMaterial({ map: woodTex('#5e3820', '30,12,4', 3, 1), roughness: 0.42 }), [1.3, 0.42]),
  bench: roomMapped(new THREE.MeshPhysicalMaterial({ map: woodTex('#70452a', '36,16,5', 11, 3, 1024, 512, { figure: 0.62, seam: 0.45 }), roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.28 }), [2.1, 1.05]),
  shelf: roomMapped(new THREE.MeshStandardMaterial({ map: woodTex('#573420', '30,12,4', 5, 1), roughness: 0.46 }), [1.1, 0.4]),
  mat: new THREE.MeshPhysicalMaterial({ map: matTex, roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.5 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xe8b83e, metalness: 1, roughness: 0.22, envMapIntensity: 2.2 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc8962e, metalness: 1, roughness: 0.35, envMapIntensity: 1.6 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xc8cdd2, metalness: 0.9, roughness: 0.3, envMapIntensity: 1.6 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.5 }),
  beige: new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.6 }),
  velvetR: new THREE.MeshStandardMaterial({ color: 0x6d1f2b, roughness: 1 }),
  velvetB: new THREE.MeshStandardMaterial({ color: 0x2f4a6b, roughness: 1 }),
  green: new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.45, metalness: 0.1 }),
  cork: new THREE.MeshStandardMaterial({ color: 0x9a6c45, roughness: 1 }),
  paper: new THREE.MeshStandardMaterial({ color: 0xfbf5e6, roughness: 0.9 }),
  terracotta: new THREE.MeshStandardMaterial({ color: 0xb8643a, roughness: 0.9 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x4f8a5c, roughness: 0.8, flatShading: true }),
  wall: new THREE.MeshStandardMaterial({ color: 0x18241f, roughness: 1 })
};
const box = (w, h, d, mat, r = 0.01) => { const m = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d), mat); m.castShadow = m.receiveShadow = true; return m; };
const cyl = (rt, rb, h, mat, seg = 32) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.castShadow = m.receiveShadow = true; return m; };
const put = (m, x, y, z, parent = scene) => { m.position.set(x, y, z); parent.add(m); return m; };

// ---------- Blender props (built by dd3d/blender/build_props.py into assets/props/*.glb) ----------
// Every .glb has one root node named after the prop, origin at its base centre, front facing +Z.
const PROP_NAMES = ['scale', 'acid_kit', 'loupe', 'lamp', 'crt', 'clock', 'safe', 'clipboard', 'notepad', 'radio',
  'ringbox_red', 'ringbox_blue', 'plant', 'bust', 'ring_gold', 'chain', 'sapphire_rough', 'tennis_bracelet', 'solitaire'];
const PROPS = {};
// ---------- gems ----------
// Gems get their own high-contrast "light box" environment (dark room, many small hot panels) so the flat facets
// reflect a mosaic of bright and dark instead of one smooth grey, even in a still frame.
const gemEnv = (() => {
  const s = new THREE.Scene(); s.background = new THREE.Color(0x0a0706);
  const geo = new THREE.BoxGeometry(1, 1, 1), r = rand(4242);
  const panel = (col, k, dir, dist, w, h) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) }));
    m.position.copy(dir).multiplyScalar(dist); m.lookAt(0, 0, 0); m.scale.set(w, h, 0.05); s.add(m);
  };
  for (let i = 0; i < 70; i++) { // scattered lights of all sizes, denser overhead
    const y = -0.3 + r() * 1.3, a = r() * Math.PI * 2, rr = Math.sqrt(1 - Math.min(1, y * y));
    const dir = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr).normalize();
    panel(r() < 0.75 ? 0xfff4e0 : 0xffc98a, 3 + r() * 14, dir, 5, 0.25 + r() * 1.1, 0.25 + r() * 1.6);
  }
  panel(0xffd9a8, 10, new THREE.Vector3(0.2, 1, 0.3).normalize(), 5, 1.6, 1.0); // the pendant overhead
  panel(0xffc98a, 8, new THREE.Vector3(0.8, 0.6, -0.3).normalize(), 5, 1.2, 0.6); // desk lamp
  panel(0x9ab4ff, 3, new THREE.Vector3(-0.6, 0.5, 0.6).normalize(), 5, 1.0, 1.4); // cool window fill
  const tex = pmrem.fromScene(s, 0, 0.1, 20).texture;
  s.traverse((o) => o.material?.dispose()); geo.dispose();
  return tex;
})();
const GEM = { // ior, dispersion (three 0.170 MeshPhysicalMaterial), fake internal "fire" strength + colour spread
  diamond: { ior: 2.42, dispersion: 0.9, fire: 1.0, spread: 0.06 },
  cz: { ior: 2.15, dispersion: 1.4, fire: 0.95, spread: 0.085 }, // a touch more rainbow than diamond
  colour: { ior: 1.77, dispersion: 0.4, fire: 0.6, spread: 0.0 } // no colour split: keeps the hue pure
};
// Faceted gem: real transmission + dispersion, plus a cheap stand-in for total internal reflection: each flat
// facet bounces the refracted ray off a per-facet pseudo-random pavilion direction and samples the light box
// once per colour channel (slightly different directions = fire). View-dependent, so parallax and rotation
// make facets flash, but a still frame is already a sparkly mosaic instead of a flat white ring.
function gemify(m, kind, tint) {
  const g = GEM[kind];
  Object.assign(m, { flatShading: true, side: THREE.FrontSide, transmission: 1, ior: g.ior, dispersion: g.dispersion, roughness: 0, metalness: 0,
    specularIntensity: 1, envMap: gemEnv, envMapIntensity: 1.6, thickness: 0.003, attenuationDistance: Infinity, emissiveIntensity: 1 });
  m.specularColor?.set(0xffffff); m.emissive.set(0);
  const fireTint = new THREE.Color(1, 1, 1);
  if (kind === 'colour') { // rich, saturated stone: deep body colour from attenuation, glints keep the hue
    const c = new THREE.Color(tint), hsl = c.getHSL({});
    const body = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.25 + 0.15), Math.min(0.45, hsl.l));
    m.color.copy(body).lerp(new THREE.Color(1, 1, 1), 0.25); m.attenuationColor.copy(body); m.attenuationDistance = 0.02; m.thickness = 0.004;
    m.emissive.copy(body).multiplyScalar(0.3); m.envMapIntensity = 0.9; m.specularIntensity = 0.55;
    fireTint.copy(body).lerp(new THREE.Color(1, 1, 1), 0.12).multiplyScalar(2.2);
    if (/rough/.test(m.name)) m.roughness = 0.12; // water-worn crystal faces
  } else { m.color.set(0xffffff); m.attenuationColor.set(0xffffff); }
  m.userData.gem = kind;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFire = { value: g.fire }; sh.uniforms.uSpread = { value: g.spread }; sh.uniforms.uFireTint = { value: fireTint }; sh.uniforms.uFireMax = { value: kind === 'colour' ? 0.9 : 50 };
    sh.fragmentShader = 'uniform float uFire; uniform float uSpread; uniform vec3 uFireTint; uniform float uFireMax;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      {
        vec3 vd = normalize( vViewPosition );
        vec3 nW = inverseTransformDirection( normal, viewMatrix );
        vec3 h = sin( nW * vec3( 17.0, 23.0, 29.0 ) + nW.yzx * vec3( 13.0, 11.0, 19.0 ) + nW.zxy * 7.0 ); // smooth in n: stable per flat facet
        vec3 rd = refract( - vd, normal, 1.0 / ior );
        vec3 pn = normalize( h + normal * 0.35 );
        vec3 fire = vec3( 0.0 );
        for ( int c = 0; c < 3; c ++ ) {
          vec3 d = reflect( rd, pn ) + ( float( c ) - 1.0 ) * uSpread * vec3( h.y, h.z, h.x );
          vec3 dW = inverseTransformDirection( normalize( d ), viewMatrix );
          fire[ c ] = textureCubeUV( envMap, envMapRotation * dW, 0.0 )[ c ];
        }
        outgoingLight = outgoingLight * 0.55 + min( fire * envMapIntensity, vec3( uFireMax ) ) * uFire * uFireTint;
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'gem-' + kind;
  m.needsUpdate = true;
  return m;
}
function gemTint(m, color) { return gemify(m, gemKind(m, color), color); }
function gemKind(m, color) {
  const c = new THREE.Color(color), chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
  if (chroma > 0.25) return 'colour';
  return /cz/i.test(m.name) ? 'cz' : 'diamond';
}
// Star glints: a few sprites on upward crown facets that twinkle over time and flash with the view direction.
const starTex = canvasTex(64, 64, (g, w) => {
  const c = w / 2, grad = g.createRadialGradient(c, c, 0, c, c, c * 0.32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, w, w);
  g.globalCompositeOperation = 'lighter';
  const ray = (ang, len, wid) => { g.save(); g.translate(c, c); g.rotate(ang); const l = g.createLinearGradient(-len, 0, len, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,1)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -wid); g.lineTo(len, 0); g.lineTo(0, wid); g.fill(); g.restore(); };
  ray(0, c, 2.2); ray(Math.PI / 2, c, 2.2); ray(Math.PI / 4, c * 0.5, 1.4); ray(-Math.PI / 4, c * 0.5, 1.4);
});
starTex.colorSpace = THREE.NoColorSpace;
const glintMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uMap: { value: starTex }, uViewH: { value: 720 } },
  vertexShader: `attribute vec3 nrm; attribute vec4 seed; attribute float gsize; uniform float uTime; uniform float uViewH; varying float vI; varying vec3 vCol;
    void main() {
      vec4 wp = modelMatrix * vec4( position, 1.0 );
      vec3 n = normalize( mat3( modelMatrix ) * nrm ), v = normalize( cameraPosition - wp.xyz ), r = reflect( - v, n );
      float flash = pow( max( 0.0, 0.5 + 0.5 * sin( dot( r, vec3( 31.0, 47.0, 23.0 ) ) * ( 0.6 + seed.y ) + seed.x * 6.283 ) ), 6.0 );
      float tw = pow( max( 0.0, sin( uTime * ( 0.7 + seed.y * 1.6 ) + seed.x * 40.0 ) ), 8.0 );
      vI = clamp( max( flash, tw ) * ( 0.55 + 0.45 * seed.z ), 0.0, 1.0 );
      vCol = mix( vec3( 1.0 ), 0.55 + 0.45 * cos( 6.283 * ( seed.x * 5.0 + vec3( 0.0, 0.33, 0.67 ) ) ), step( 0.5, seed.w ) * 0.75 );
      gl_Position = projectionMatrix * viewMatrix * wp;
      gl_Position.z -= 0.0005 * gl_Position.w;
      float px = gsize * length( modelMatrix[ 0 ].xyz ) * projectionMatrix[ 1 ][ 1 ] * uViewH * 0.5 / gl_Position.w;
      gl_PointSize = clamp( px * 3.0, 13.0, 34.0 ) * vI * ( 0.65 + 0.35 * seed.z );
    }`,
  fragmentShader: `uniform sampler2D uMap; varying float vI; varying vec3 vCol;
    void main() { if ( vI < 0.02 ) discard; float a = texture2D( uMap, gl_PointCoord ).r; gl_FragColor = vec4( vCol * a * min( 1.0, vI * 1.6 ) * 1.6, 1.0 ); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
});
// tint: per-glint chance of a coloured flash (fire); count: how many glints on this stone mesh
function addGlints(mesh, count, fire, seed = 7, size = 0) {
  if (!size) { mesh.geometry.computeBoundingBox(); const v = mesh.geometry.boundingBox.getSize(new THREE.Vector3()); size = Math.max(v.x, v.z); }
  const pos = mesh.geometry.attributes.position, idx = mesh.geometry.index, r = rand(seed);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), cand = [];
  const tri = idx ? idx.count / 3 : pos.count / 3;
  for (let t = 0; t < tri; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    if (n.y > 0.55) cand.push([a.clone().add(b).add(c).divideScalar(3), n.clone()]);
  }
  if (!cand.length) return;
  const P = [], N = [], S = [];
  for (let k = 0; k < count; k++) {
    const [p, nn] = cand[Math.floor(r() * cand.length)];
    P.push(p.x, p.y, p.z); N.push(nn.x, nn.y, nn.z); S.push(r(), r(), r(), r() < fire ? 0.5 + r() * 0.5 : r() * 0.12);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('nrm', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('seed', new THREE.Float32BufferAttribute(S, 4)); g.setAttribute('gsize', new THREE.Float32BufferAttribute(new Array(count).fill(size), 1));
  const pts = new THREE.Points(g, glintMat); pts.renderOrder = 5; pts.frustumCulled = false; pts.raycast = () => {};
  mesh.add(pts);
}
// Magnifier lens: clear transmission (front faces only, so the back surface doesn't frost it), a glassy
// clearcoat that catches the light box as a crisp highlight, and the refracted lookup scaled about the lens
// centre on screen = the mat and its grid show through ~1.6x magnified.
const lensU = { uLensC: { value: new THREE.Vector2(0.5, 0.5) }, uLensK: { value: 0.5 } };
function lensify(o) {
  const m = o.material;
  Object.assign(m, { side: THREE.FrontSide, transmission: 1, thickness: 0.014, ior: 1.5, roughness: 0, metalness: 0, clearcoat: 1, clearcoatRoughness: 0,
    specularIntensity: 1, envMap: gemEnv, envMapIntensity: 0.7, attenuationDistance: Infinity });
  m.color.set(0xffffff); m.specularColor?.set(0xffffff);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, lensU);
    sh.fragmentShader = 'uniform vec2 uLensC; uniform float uLensK;\n' + sh.fragmentShader.replace('#include <transmission_pars_fragment>',
      THREE.ShaderChunk.transmission_pars_fragment.replaceAll('refractionCoords /= 2.0;', 'refractionCoords /= 2.0; refractionCoords = uLensC + ( refractionCoords - uLensC ) * uLensK;'));
  };
  m.customProgramCacheKey = () => 'lens';
  m.needsUpdate = true;
}
const tmpHSL = {};
const GLINTS = { stones: 46, stone: 9 }; // per stone mesh name; the bracelet's 40 stones are one merged mesh
function prepProp(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    const m = o.material;
    if (m.transmission > 0) {
      o.castShadow = false;
      if (o.name === 'lens') lensify(o);
      else if (!/gem|diamond|cz|sapphire/.test(m.name)) { // bottle glass: unchanged
        m.envMap = scene.environment; m.envMapIntensity = 2.6; m.specularIntensity = 1; m.thickness ||= 0.004;
        m.color.getHSL(tmpHSL); if (tmpHSL.s > 0.3) { m.transmission = 0.45; m.emissive.copy(m.color).multiplyScalar(0.3); m.roughness = 0.03; m.envMapIntensity = 1.8; }
      }
      else { gemTint(m, m.color.clone()); addGlints(o, m.userData.gem === 'colour' ? 4 : GLINTS[o.name] ?? 4, m.userData.gem === 'cz' ? 0.45 : m.userData.gem === 'diamond' ? 0.3 : 0, o.name.length * 13 + 5, o.name === 'stones' ? 0.0036 : 0); }
    } else if (m.metalness > 0.9) {
      m.envMap = scene.environment; m.envMapIntensity = m.roughness < 0.2 ? 1.5 : 1.1;
      if (m.name === 'white_gold') { m.color.set(0xb4bac2); m.envMapIntensity = 1.1; m.roughness = 0.16; }
    }
  });
  return root;
}
{
  const gltf = new GLTFLoader();
  await Promise.all(PROP_NAMES.map(async (n) => { PROPS[n] = prepProp((await gltf.loadAsync('assets/props/' + n + '.gltf.json')).scene); }));
}
const prop = (n, x = 0, y = 0, z = 0, parent = scene, ry = 0) => { const o = PROPS[n].clone(); o.rotation.y = ry; return put(o, x, y, z, parent); };
const named = (root, n) => root.getObjectByName(n);
// glTF UVs are top-down, so canvas textures on Blender planes need flipY = false
function screenOn(root, name, tex, lit = false) {
  const m = named(root, name); tex.flipY = false; tex.needsUpdate = true;
  m.material = lit ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }) : new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  m.castShadow = false;
  return m;
}

// ---------- room ----------
const WALL_Z = -1.3, WIN = { x0: -0.95, x1: 0.95, y0: 1.0, y1: 2.15 };
// The corner counter's back wall with its service window and shelves. From Mott Street up this whole group is hidden
// and the counter opens into a real store room instead (see the store room section, buildStore()).
const booth = new THREE.Group(); scene.add(booth);
put(box(1.0, 3.2, 0.12, M.planks, 0), -1.45, 1.6, WALL_Z, booth);
put(box(1.0, 3.2, 0.12, M.planks, 0), 1.45, 1.6, WALL_Z, booth);
put(box(1.9, 1.0, 0.12, M.planks, 0), 0, 0.5, WALL_Z, booth);
put(box(1.9, 1.05, 0.12, M.planks, 0), 0, 2.675, WALL_Z, booth);
[[0, WIN.y1 + 0.04, 2.02, 0.1], [0, WIN.y0 - 0.02, 2.02, 0.06]].forEach(([x, y, w, h]) => put(box(w, h, 0.2, M.trim, 0.015), x, y, WALL_Z + 0.02, booth));
[[WIN.x0 - 0.05], [WIN.x1 + 0.05]].forEach(([x]) => put(box(0.1, WIN.y1 - WIN.y0 + 0.14, 0.2, M.trim, 0.015), x, (WIN.y0 + WIN.y1) / 2, WALL_Z + 0.02, booth));
put(box(2.1, 0.05, 0.5, M.trim, 0.012), 0, WIN.y0 - 0.01, WALL_Z - 0.05, booth);
const sideL = put(box(0.12, 3.2, 3.2, M.planks, 0), -1.95, 1.6, 0.2);
const sideR = put(box(0.12, 3.2, 3.2, M.planks, 0), 1.95, 1.6, 0.2);
const ceiling = put(box(4, 0.1, 3.2, M.wall, 0), 0, 3.1, 0.2);
const street = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), new THREE.MeshBasicMaterial({ map: streetTex, fog: false }));
put(street, 0, 1.75, -3.4);
const customer = new THREE.Mesh(new THREE.PlaneGeometry(1.165, 1.434), new THREE.MeshBasicMaterial({ map: custTex, transparent: true, alphaTest: 0.05, color: 0xf2e2d4, fog: false }));
const CUSTOMER_Y = 1.497; put(customer, 0, CUSTOMER_Y, -1.75);

// ---------- bench ----------
put(box(3.8, 0.08, 1.4, M.bench, 0.02), 0, 0.86, 0.1);
put(box(3.8, 0.8, 0.06, M.trim, 0), 0, 0.42, 0.78);
const mat = put(box(1.5, 0.008, 0.8, M.mat, 0.004), 0, 0.904, 0.02);
mat.rotation.y = 0.01;

// ---------- shelves + clutter ----------
function shelf(x, y, w) { put(box(w, 0.04, 0.3, M.shelf, 0.006), x, y, WALL_Z + 0.17, booth); }
shelf(-1.45, 1.4, 0.8); shelf(-1.45, 1.85, 0.8); shelf(1.45, 1.4, 0.8); shelf(1.45, 1.85, 0.8);
function ringBox(x, y, z, color, ry = 0) { const b = prop('ringbox_' + color, x, y, z, booth, ry); b.scale.setScalar(1.2); return b; }
ringBox(-1.65, 1.42, WALL_Z + 0.18, 'red', 0.2); ringBox(-1.47, 1.42, WALL_Z + 0.2, 'blue', -0.1); ringBox(1.16, 1.87, WALL_Z + 0.2, 'red', 0.3);
const safe = prop('safe', -1.3, 1.87, WALL_Z + 0.19, booth);
put(cyl(0.05, 0.045, 0.12, new THREE.MeshStandardMaterial({ color: 0x9fc8d8, transparent: true, opacity: 0.55, roughness: 0.1 })), -1.65, 1.93, WALL_Z + 0.17, booth);
const radio = prop('radio', 1.53, 1.42, WALL_Z + 0.19, booth, -0.08);
const plant = prop('plant', 1.72, 1.87, WALL_Z + 0.17, booth, 0.4);
const bust = prop('bust', 1.2, 1.42, WALL_Z + 0.19, booth, 0.1);

// LED clock (wall-mounted above the top shelf)
const clockTex = canvasTex(256, 96, () => {});
function drawClock() { redraw(clockTex, (g, w, h) => { g.fillStyle = '#120a08'; g.fillRect(0, 0, w, h); g.shadowColor = '#ff3a20'; g.shadowBlur = 18; g.fillStyle = '#ff6a4a'; g.font = 'bold 64px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(clockText(C ? C.t : H(9)), w / 2, h / 2 + 3); }); }
const clock = prop('clock', 1.42, 1.87, WALL_Z + 0.13); // sits on the top shelf (was hovering 9 cm above it)
screenOn(clock, 'display', clockTex);

// CRT computer = the supplier terminal (click it: the camera moves in and the order screen opens)
const crt = new THREE.Group(); put(crt, -1.25, 0.9, -0.42); crt.rotation.y = 0.45;
const crtModel = prop('crt', 0, 0, 0, crt);
const crtTex = canvasTex(320, 240, () => {});
function drawCrt() {
  redraw(crtTex, (g, w, h) => {
    g.fillStyle = '#0b2418'; g.fillRect(0, 0, w, h);
    g.shadowColor = '#7cf0a8'; g.shadowBlur = 6; g.fillStyle = '#7cf0a8'; g.font = 'bold 21px "Courier New", monospace';
    const open = C && C.phase !== 'evening';
    const pr = (k) => { const p = G.prices[k], q = G.prevPrices?.[k]; return '$' + p.toFixed(2) + (q ? (p > q ? ' +' : p < q ? ' -' : '') : ''); };
    ['SUPPLY NET  ' + dayName(G.day).slice(0, 3).toUpperCase(), '14K  ' + pr('gold14y') + '/g', '18K  ' + pr('gold18y') + '/g', '925  ' + pr('silver925') + '/g', open ? '> CLICK: BUY / SELL_' : '> CLOSED TILL 9AM']
      .forEach((t, k) => g.fillText(t, 14, 34 + k * 44));
    g.shadowBlur = 0; g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 2);
  });
}
const crtScreen = screenOn(crtModel, 'screen', crtTex);

// banker's lamp (with light; the SpotLight is moved under the model's bulb in the lights section)
const lamp = new THREE.Group(); put(lamp, 0.96, 0.9, -0.48); lamp.rotation.y = -0.3;
const lampModel = prop('lamp', 0, 0, 0, lamp);
lampModel.traverse((o) => { if (o.isMesh && /^(bulb|socket|bead|pull|arm)/.test(o.name)) o.castShadow = false; });
named(lampModel, 'bulb').material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd890).multiplyScalar(3) });

// corkboard on left side wall + rent note
const cork = put(box(0.04, 0.6, 0.9, M.cork, 0.01), -1.88, 1.65, -0.45);
const rentTex = canvasTex(220, 140, (g, w, h) => { g.fillStyle = '#f7d9a8'; g.fillRect(0, 0, w, h); g.fillStyle = '#22181a'; g.font = '30px "Patrick Hand", cursive'; g.fillText('Rent $' + rentFor(G), 16, 52); g.fillText('every night!', 16, 100); });
const rent = put(new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshStandardMaterial({ map: rentTex, roughness: 0.9 })), -1.855, 1.78, -0.72);
rent.rotation.y = Math.PI / 2; rent.rotation.z = 0.06;
// "For lease" flyer under the rent note: click it to see bigger shops (see the moving section below)
const leaseG = new THREE.Group(); put(leaseG, -1.852, 1.5, -0.74); leaseG.rotation.y = Math.PI / 2; leaseG.rotation.z = -0.04;
const leaseTex = canvasTex(240, 280, (g, w, h) => {
  g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#8e2a1a'; g.fillRect(0, 0, w, 62);
  g.fillStyle = '#fff'; g.font = '800 34px Jost, sans-serif'; g.textAlign = 'center'; g.fillText('FOR LEASE', w / 2, 44);
  g.fillStyle = '#22181a'; g.font = '30px "Patrick Hand", cursive'; g.fillText('Bigger shops,', w / 2, 108); g.fillText('better streets', w / 2, 142);
  g.strokeStyle = '#22181a'; g.lineWidth = 3; g.strokeRect(70, 168, 100, 60); g.beginPath(); g.moveTo(60, 172); g.lineTo(120, 130); g.lineTo(180, 172); g.stroke(); // a little shop
  for (let k = 0; k < 6; k++) { g.save(); g.translate(22 + k * 40, 268); g.rotate(-Math.PI / 2); g.font = '15px "Patrick Hand", cursive'; g.textAlign = 'left'; g.fillText('call →', 0, 0); g.restore(); g.fillRect(40 + k * 40, 236, 1, 44); }
});
put(new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.2), new THREE.MeshStandardMaterial({ map: leaseTex, roughness: 0.9 })), 0, 0, 0, leaseG);
put(cyl(0.008, 0.008, 0.008, new THREE.MeshStandardMaterial({ color: 0xc0302a, roughness: 0.4 }), 12), 0, 0.085, 0.004, leaseG).rotation.x = Math.PI / 2;

// ---------- clickable tools ----------
const tools = {};
function tool(key, group, tagOffsetY = 0.12) { group.userData.tool = key; group.traverse((o) => { if (o.isMesh) o.userData.tool = key; }); tools[key] = { group, tagY: tagOffsetY }; if (!group.parent) scene.add(group); return group; }
// scale
// the tools stand in a row along the back of the bench, in front of the window, well apart
const scaleG = new THREE.Group(); scaleG.position.set(-0.7, 0.9, -0.36); scaleG.rotation.y = 0.2;
const scaleModel = prop('scale', 0, 0, 0, scaleG);
const scaleTex = canvasTex(200, 64, () => {});
const scaleScreen = screenOn(scaleModel, 'screen', scaleTex);
function drawScale() {
  redraw(scaleTex, (g, w, h) => {
    g.fillStyle = '#16261c'; g.fillRect(0, 0, w, h); g.fillStyle = '#7cf0a8'; g.font = 'bold 40px "Courier New", monospace'; g.textAlign = 'right'; g.textBaseline = 'middle';
    const o = cur()?.offer; let t = '0.0 g';
    if (o && C.used.scale) t = o.kind === 'stone' ? o.real.carat.toFixed(2) + 'ct' : o.real.grams.toFixed(1) + ' g';
    g.fillText(t, w - 12, h / 2 + 2);
  });
}

tool('scale', scaleG, 0.16);
// acid kit
const acidG = new THREE.Group(); acidG.position.set(-0.2, 0.9, -0.48); acidG.rotation.y = 0.08;
prop('acid_kit', 0, 0, 0, acidG);
tool('acid', acidG, 0.25);
// loupe (hand magnifier, lying on the mat: model base sits on the mat surface y 0.908)
const loupeG = new THREE.Group(); loupeG.position.set(0.44, 0.915, -0.4); loupeG.rotation.set(0, -0.5, 0);
const lensObj = named(prop('loupe', 0, -0.007, 0, loupeG), 'lens');
tool('loupe', loupeG, 0.1);
// hot sheet clipboard on the back wall (group origin = board centre; model origin = its bottom edge)
const hotG = new THREE.Group(); hotG.position.set(-1.28, 1.62, WALL_Z + 0.09); hotG.rotation.z = 0.04;
const hotModel = prop('clipboard', 0, -0.16, 0, hotG);
const hotTex = canvasTex(512, 640, (g, w, h) => { g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#8e2a1a'; g.font = '800 34px Jost, sans-serif'; g.textAlign = 'center'; g.fillText('HOT SHEET', w / 2, 52); g.font = '500 22px Jost, sans-serif'; g.fillText('reported stolen', w / 2, 84); g.fillStyle = '#22181a'; for (let k = 0; k < 7; k++) g.fillRect(28, 120 + k * 26, 120 + ((k * 37) % 70), 6); });
screenOn(hotModel, 'paper', hotTex, true);
tool('hot', hotG, 0.24);

// ---------- appraisal notepad on a stand ----------
const noteTex = canvasTex(512, 640, () => {});
const noteG = new THREE.Group(); put(noteG, 0.74, 0.9, 0.62); noteG.rotation.set(0, -0.58, 0); noteG.scale.setScalar(0.9);
const note = screenOn(prop('notepad', 0, 0, 0, noteG), 'paper', noteTex, true);
const PH = '"Patrick Hand", cursive';
function fitFont(g, text, maxW, size) { let s = size; g.font = s + 'px ' + PH; while (s > 20 && g.measureText(text).width > maxW) { s -= 2; g.font = s + 'px ' + PH; } }
function estimate(o) {
  const n = Object.keys(C.used).length, spread = [0.5, 0.3, 0.15, 0.08, 0.04, 0][n];
  const center = o.lie && !cur()?.exposed ? offerValue(o, 'claim', G.prices) : offerValue(o, 'real', G.prices);
  return spread === 0 ? money(center) : money(round5(center * (1 - spread))) + '–' + money(round5(center * (1 + spread))).slice(1);
}
const metalShort = (k) => (k === 'brass' ? 'brass' : METALS[k].name.replace(' gold', '').replace('Sterling ', ''));
function drawNote() {
  const v = cur();
  redraw(noteTex, (g, w, h) => {
    g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#cfe0ee'; g.lineWidth = 2; for (let y = 96; y < h; y += 52) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = '#e8a8a0'; g.beginPath(); g.moveTo(56, 0); g.lineTo(56, h); g.stroke();
    let y = 138;
    const title = (t) => { g.fillStyle = '#22181a'; fitFont(g, t, w - 80, 50); g.fillText(t, 66, 74); };
    const row = (label, val, red) => {
      g.font = '34px ' + PH; g.fillStyle = '#5a4a40'; g.fillText(label, 66, y); const lw = g.measureText(label).width;
      g.fillStyle = red ? '#a8221a' : '#22181a'; fitFont(g, String(val), w - 16 - 66 - lw - 16, 38); g.textAlign = 'right'; g.fillText(val, w - 16, y); g.textAlign = 'left'; y += 52;
    };
    const line = (t, col = '#22181a', size = 34) => { g.fillStyle = col; fitFont(g, t, w - 80, size); g.fillText(t, 66, y); y += 46; };
    const foot = (label, val) => {
      g.fillStyle = '#22181a'; g.fillRect(60, h - 80, w - 80, 3); g.font = '38px ' + PH; g.fillText(label, 66, h - 30);
      g.fillStyle = '#1e5a3e'; fitFont(g, val, w - 220, 52); g.textAlign = 'right'; g.fillText(val, w - 16, h - 28); g.textAlign = 'left';
    };
    if (!v) {
      if (C.phase === 'midday') {
        title('Midday to-do');
        line('1. Design a piece (design book)'); line('2. Make it at the workshop'); line('3. Open the shop for buyers');
        y += 10; const mt = metalTotals(G);
        line('Gold ' + mt.gold.toFixed(1) + ' g · silver ' + mt.silver.toFixed(0) + ' g', '#5a4a40', 32);
        G.stones.slice(-4).forEach((s) => line('• ' + (s.claimedText && !s.revealed ? s.claimedText : describeStone(s)), '#5a4a40', 30));
        foot('Open orders', String(G.commissions.filter((c) => c.status !== 'delivered' && c.status !== 'expired').length));
      } else title(C.phase === 'evening' ? 'Closed for today' : 'Nobody waiting');
      return;
    }
    if (v.offer) {
      const o = v.offer; title(shortLabel(o));
      line(claimLine(o), '#7a5a20', 32); // what they said, right above what the tools say
      TOOLS.forEach(([k]) => { if (k === 'id' && !C.used.id && C.story) return; const f = C.used[k] ? told(v, k) : '?'; row(rowLabel(o, k), f, isRed(f)); });
      if (C.story) line(C.story.vague ? '! Vague about where it’s from' : 'Says where it’s from', C.story.vague ? '#a8221a' : '#5a4a40', 32);
      v.tells.slice(0, 2).forEach((t) => line('! ' + t, '#a8221a', 32));
      foot('Worth?', estimate(o));
    } else if (v.type === 'buyer') {
      title('Customer: ' + CHARS[v.who].name);
      row('Budget', '~' + money(round5(v.budget * 0.8)) + '–' + money(round5(v.budget * 1.2)).slice(1));
      const k = tastes(G, v.who, v.likes || []); row('Likes', k.open.join(', ') + (k.hidden ? ' +' + '?'.repeat(k.hidden) : ''));
      const p = G.pieces.find((x) => x.id === C.pickId);
      if (p) { const i = pieceInfo(p); row('Looking at', p.name); row('Grade', i.grade); row('Style', i.tags.slice(0, 4).join(', ')); if (v.minGrade) line('! Only buys ' + v.minGrade + ' or better', '#a8221a', 32); foot('Value', money(i.value)); }
      else foot('Value', '—');
    } else if (v.type === 'commission') {
      title('Commission: ' + CHARS[v.who].name);
      row('Piece', v.ctype + (v.stone ? ' · ' + GEMS[v.stone].name.toLowerCase() : '') + (v.metal ? ' · ' + metalShort(v.metal) : ''));
      row('Budget', money(v.budget)); row('Due', dayName(G.day + v.dueIn) + ' (day ' + (G.day + v.dueIn) + ')');
      row('Likes', (v.likes || []).filter((t) => t !== v.ctype && t !== v.stone).join(', ') || 'good work'); if (v.minGrade) line('! Wants ' + v.minGrade.toLowerCase() + ' work or better', '#a8221a', 32);
      if (v.stone) { const n = G.stones.filter((s) => !s.melee && (s.revealed === false ? s.claimed : s.kind) === v.stone).length; row('In stock', n ? n + ' ' + v.stone + ' ✓' : 'no ' + v.stone + '!', !n); }
      foot('Deposit', money(depositFor(v)));
    } else if (v.type === 'pickup') {
      const c = G.commissions.find((x) => x.id === v.commissionId), p = G.pieces.find((x) => x.id === v.pieceId);
      title('Pickup: ' + c.client); row('Order', c.type + (c.stone ? ' · ' + c.stone : '')); row('Piece', p.name); row('Agreed', money(c.budget)); row('Deposit paid', money(c.deposit));
      const rv = reviewOrder(c, p); row('Made', p.grade + (p.chipped ? ', chipped' : ''), !rv.happy); if (rv.tip) row('Tip', money(rv.tip));
      foot('Balance', money(orderPay(c, p) - c.deposit));
    }
  });
}

// ---------- jewelry models (the Blender glTFs, tinted by metal and stone) ----------
const isClear = (k) => k === 'diamond' || k === 'cz' || k === 'moissanite';
const pearlMat = new THREE.MeshPhysicalMaterial({ color: 0xf2e6da, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 1, sheenColor: new THREE.Color(0xffd6e6), sheenRoughness: 0.4, envMapIntensity: 1.3 });
function metalColor(k) {
  if (k === 'brass') return 0xe8b83e;
  const c = new THREE.Color(METALS[k]?.color ?? 0xe8b83e), hsl = c.getHSL({});
  if (hsl.s < 0.2) return 0xbcc2c9; // silver, white gold, platinum: neutral bright metal
  if (k === 'gold14r') return 0xe0a07c;
  return k === 'gold24y' ? 0xf5bd34 : k === 'gold18y' ? 0xf0bf45 : 0xe8b83e;
}
function tintMetal(root, k) {
  const col = metalColor(k);
  root.traverse((o) => { if (o.isMesh && !o.material.userData.gem && o.material.metalness > 0.9) { o.material = o.material.clone(); o.material.color.set(col); } });
}
function tintStone(mesh, kind) {
  if (kind === 'pearl') {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.0034, 32, 16), pearlMat); p.position.copy(mesh.position); p.position.y += 0.0032; p.castShadow = true;
    mesh.visible = false; mesh.parent ? mesh.parent.add(p) : mesh.add(p); return p;
  }
  const m = mesh.material.clone(); m.name = kind === 'cz' ? 'cz' : kind; mesh.material = gemTint(m, GEMS[kind].color);
  return mesh;
}
function stoneMesh(kind) { // a loose cut stone (round brilliant for colourless, oval for coloured)
  const g = new THREE.Group(), m = named(PROPS[isClear(kind) ? 'solitaire' : 'ring_gold'], 'stone').clone();
  m.position.set(0, 0, 0); g.add(m); tintStone(m, kind); return g;
}
function setting(kind) { // bezel cup + stone, as used for studs and pendants (origin at the cup's base)
  const g = new THREE.Group(), b = named(PROPS.ring_gold, 'bezel').clone(); b.position.set(0, 0, 0); g.add(b);
  if (kind) { const s = stoneMesh(kind); s.position.y = 0.0009; g.add(s); }
  return g;
}
const SCALE = { mat: { ring: 6, chain: 2.8, bracelet: 4.2, stud: 6.5 }, case: { ring: 3.3, chain: 1.3, bracelet: 2.0, stud: 4 } };
/** A piece of jewelry from its info ({type, metal, stone}); `where` = 'mat' or 'case'. Origin = surface it rests on. */
function jewel(info, where) {
  const S = SCALE[where], k = info.stone, root = new THREE.Group();
  let m;
  if (info.type === 'ring') {
    m = PROPS[k && isClear(k) ? 'solitaire' : 'ring_gold'].clone(); m.scale.setScalar(S.ring); m.position.y = 0.001;
    const st = named(m, 'stone');
    if (!k) { ['stone', 'bezel'].forEach((n) => { const o = named(m, n); if (o) o.visible = false; }); m.traverse((o) => { if (/^bead/.test(o.name)) o.visible = false; }); }
    else tintStone(st, k);
    root.rotation.x = 0.3;
  } else if (info.type === 'bracelet') {
    m = PROPS.tennis_bracelet.clone(); m.scale.setScalar(S.bracelet);
    if (!k) { named(m, 'stones').visible = false; named(m, 'prongs').visible = false; } else tintStone(named(m, 'stones'), k);
  } else if (info.type === 'earrings') {
    m = new THREE.Group(); m.scale.setScalar(S.stud);
    [-0.009, 0.009].forEach((x) => {
      let e;
      if (k) e = setting(k);
      else { e = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0009, 12, 40), M.gold.clone()); e.position.y = 0.0064; e.castShadow = true; }
      e.position.x = x; m.add(e);
    });
  } else { // pendant / necklace: the cable chain with a set stone at the front of the loop
    m = PROPS.chain.clone(); m.scale.setScalar(S.chain); named(m, 'tag').visible = false;
    if (k) { const p = setting(k); p.position.set(0, 0.0003, 0.058); p.scale.setScalar(info.type === 'necklace' ? 1.6 : 1.25); m.add(p); }
  }
  tintMetal(m, info.metal); root.add(m);
  return root;
}

// ---------- the item on the mat ----------
const piece = new THREE.Group(); put(piece, 0, 0.93, 0.02);
const PROP_SCALE = { ring_gold: 6, solitaire: 6, chain: 2.8, tennis_bracelet: 4.2 };
function parcelTex(text) {
  return canvasTex(256, 200, (g, w, h) => {
    g.fillStyle = '#fbf7ee'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,100,80,.25)'; g.lineWidth = 2; [[0, h / 3, w, h / 3], [0, 2 * h / 3, w, 2 * h / 3], [w / 3, 0, w / 3, h], [2 * w / 3, 0, 2 * w / 3, h]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); });
    g.fillStyle = '#2a3a8a'; g.font = '28px ' + PH; g.fillText(text, 14, 34);
  });
}
function cardTex(lines) {
  return canvasTex(320, 220, (g, w, h) => {
    g.fillStyle = '#f7e9c8'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a2e1e'; g.font = '800 22px Jost, sans-serif'; g.fillText('COMMISSION', 18, 34);
    g.fillStyle = '#22181a'; lines.forEach((t, i) => { fitFont(g, t, w - 36, 30); g.fillText(t, 18, 74 + i * 36); });
  });
}
function buildPiece(v) {
  piece.clear(); piece.userData.still = false; if (!v) return;
  const holder = new THREE.Group(); put(holder, 0, -0.022, 0, piece); // holder origin = the mat surface
  if (v.offer) {
    const o = v.offer;
    if (o.kind === 'stone') {
      const paper = put(new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.0015, 0.15), new THREE.MeshStandardMaterial({ map: parcelTex(o.claim.carat.toFixed(2) + ' ct'), roughness: 0.95 })), 0, 0.0008, 0, holder);
      paper.receiveShadow = true;
      const s = stoneMesh(o.real.kind); s.scale.setScalar(15 * Math.cbrt(o.real.carat)); s.position.y = 0.0016; holder.add(s);
    } else if (o.kind === 'metal') {
      [[0, 0, 0], [0.03, 0.0005, 0.02, 1.9]].forEach(([x, y, z, r = 0]) => { const c = PROPS.chain.clone(); c.scale.setScalar(o.real.grams > 20 ? 2.4 : 2.0); c.position.set(x, y, z); c.rotation.y = r; tintMetal(c, o.claim.metal); holder.add(c); });
    } else {
      const m = PROPS[o.model].clone(); m.scale.setScalar(PROP_SCALE[o.model]); holder.add(m);
      if (o.model === 'ring_gold' || o.model === 'solitaire') { holder.rotation.x = 0.3; holder.position.y = -0.021; }
      const st = o.real.stone && named(m, o.model === 'tennis_bracelet' ? 'stones' : 'stone');
      if (st) tintStone(st, o.real.stone.kind);
      tintMetal(m, o.claim.metal);
    }
  } else if (v.type === 'commission') {
    const lines = [CHARS[v.who].name, v.ctype + (v.stone ? ', ' + v.stone : '') + (v.metal ? ', ' + metalShort(v.metal) : ''), '~' + money(v.budget), 'by ' + dayName(G.day + v.dueIn)];
    const card = put(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.0015, 0.14), new THREE.MeshStandardMaterial({ map: cardTex(lines), roughness: 0.9 })), 0, 0.0008, 0, holder);
    card.receiveShadow = true; card.rotation.y = -0.08; piece.userData.still = true;
  } else {
    const p = G.pieces.find((x) => x.id === (v.type === 'pickup' ? v.pieceId : C.pickId));
    if (p) holder.add(jewel(pieceInfo(p), 'mat'));
  }
}

// ---------- display cases (state.pieces with status 'case') ----------
// The main showcase sits where you serve customers: on the window sill at the corner counter, on its own cabinet in a
// real store. Stores (shared/shop.js `room`) add glass counter cases along both side walls. Everything is built inside
// caseG (so any of it is clickable as the case) by buildCases(); refreshCase() puts the pieces on show, filling the main
// showcase first, then the side cases from the front of the store to the back.
const caseG = new THREE.Group(); put(caseG, 0, WIN.y0 + 0.015, WALL_Z + 0.12); caseG.scale.setScalar(1.35); // between you and the customer
const CS = 1.35, CASE_X = [-0.44, -0.264, -0.088, 0.088, 0.264, 0.44];
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.1, envMapIntensity: 2.2, depthWrite: false, clearcoat: 1 });
const caseBody = new THREE.Group(); caseG.add(caseBody);
const caseSlots = new THREE.Group(); caseG.add(caseSlots); // one group per piece on show (slot.userData.pid / .j)
const velvetMat = new THREE.MeshStandardMaterial({ color: 0x23304e, roughness: 1 });
const caseTrimMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
const caseLightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1d0).multiplyScalar(1.5) }); // ~1.5 blooms softly (shared/look.js)
let slotSpots = []; // [{ x, y, z, s }] in caseG space (s = extra scale for pieces far down the room)
const toCase = (x, y, z) => ({ x: x / CS, y: (y - caseG.position.y) / CS, z: (z - caseG.position.z) / CS });
/** Where the side cases stand: [{ x, z, side }] in world space, front of the store first. */
function sideCaseSpots(L) {
  const out = [];
  for (let k = 0; k < L.sideCases; k++) for (const side of [-1, 1]) out.push({ side, x: side * (L.room.w / 2 - 0.33), z: -2.55 - k * ((L.room.d - 3.4) / Math.max(1, L.sideCases)) });
  return out;
}
function buildCases(L) {
  caseBody.clear(); slotSpots = [];
  const rows = L.rows, d = 0.23 + (rows - 1) * 0.11, zc = (rows - 1) * 0.055, step = 0.04, gh = 0.12 + (rows - 1) * step;
  const add = (m, x, y, z, parent = caseBody) => put(m, x, y, z, parent);
  const edge = (w, h, dd, x, y, z, parent = caseBody) => { const b = add(new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), M.brass), x, y, z, parent); b.castShadow = true; };
  add(box(1.14, 0.035, d, caseTrimMat, 0.008), 0, 0.0175, zc);
  const floorH = caseG.position.y / CS; // a store's showcase stands on its own cabinet, down to the floor
  if (L.room) { add(box(1.14, floorH, d, caseTrimMat, 0.01), 0, -floorH / 2, zc); add(box(1.1, 0.01, d + 0.01, M.brass, 0.002), 0, -0.02, zc); }
  else if (rows > 1) add(box(1.14, 0.74, d - 0.2, caseTrimMat, 0.01), 0, -0.37, zc + 0.1);
  for (let r = 0; r < rows; r++) { // stepped velvet risers, back rows higher so every row shows
    const z = zc + d / 2 - 0.075 - r * 0.11, y = 0.038 + r * step;
    if (r) add(box(1.08, r * step, 0.11, velvetMat, 0.003), 0, 0.035 + (r * step) / 2, z);
    add(box(1.08, 0.006, r ? 0.11 : 0.12, velvetMat, 0.002), 0, y, z);
    CASE_X.forEach((x) => slotSpots.push({ x, y: y + 0.003, z: z - 0.01, s: 1 }));
  }
  const glass = add(new THREE.Mesh(new THREE.BoxGeometry(1.1, gh, d - 0.02), glassMat), 0, 0.035 + gh / 2, zc); glass.renderOrder = 3;
  const top = 0.035 + gh, hz = (d - 0.02) / 2 + 0.001;
  [zc - hz, zc + hz].forEach((z) => edge(1.104, 0.005, 0.005, 0, top, z));
  [-0.55, 0.55].forEach((x) => { edge(0.005, 0.005, d - 0.016, x, top, zc); [zc - hz, zc + hz].forEach((z) => edge(0.005, gh, 0.005, x, 0.035 + gh / 2, z)); });
  // side cases: tall glass vitrines against the walls, on a cabinet, two glass shelves of 2 pieces each, lit from the top
  if (L.room) {
    const world = new THREE.Group(); caseBody.add(world); world.scale.setScalar(1 / CS); world.position.set(0, -caseG.position.y / CS, -caseG.position.z / CS); // children in world metres
    const W = 0.5, LEN = 1.3, BASE = 0.82, GH = 1.0;
    sideCaseSpots(L).forEach(({ x, z, side }) => {
      const g = new THREE.Group(); put(g, x, 0, z, world);
      add(box(W, BASE, LEN, caseTrimMat, 0.02), 0, BASE / 2, 0, g);
      add(box(W - 0.06, 0.06, LEN - 0.06, M.black, 0.01), 0, 0.03, 0, g); // kick plate
      add(box(0.02, GH, LEN - 0.04, velvetMat, 0.004), side * (W / 2 - 0.02), BASE + GH / 2, 0, g); // velvet back
      add(box(W - 0.03, 0.012, LEN - 0.03, velvetMat, 0.003), 0, BASE + 0.006, 0, g);
      const gl = add(new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, GH, LEN - 0.02), glassMat), 0, BASE + GH / 2, 0, g); gl.renderOrder = 3;
      [BASE + 0.36, BASE + 0.7].forEach((y) => { const sh = add(new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, 0.012, LEN - 0.06), glassMat), 0, y, 0, g); sh.renderOrder = 3; });
      [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => edge(0.014, GH, 0.014, sx * (W / 2 - 0.01), BASE + GH / 2, sz * (LEN / 2 - 0.01), g)));
      add(box(W + 0.04, 0.08, LEN + 0.04, caseTrimMat, 0.01), 0, BASE + GH + 0.04, 0, g); // cap
      add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, LEN - 0.1), caseLightMat), -side * (W / 2 - 0.06), BASE + GH - 0.01, 0, g).castShadow = false; // LED strip
      [[BASE + 0.372, -0.3], [BASE + 0.372, 0.3], [BASE + 0.712, -0.3], [BASE + 0.712, 0.3]].forEach(([y, dz]) => { const c = toCase(x - side * 0.03, y, z + dz); slotSpots.push({ ...c, s: 2, ry: -side * 0.9 }); });
    });
  }
  caseBody.traverse((o) => { if (o.isMesh) o.userData.tool = 'case'; });
  delete tutCentre?.case;
}
function priceTag(text) {
  const t = canvasTex(160, 64, (g, w, h) => { g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7a2e1e'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4); g.fillStyle = '#22181a'; g.font = '40px ' + PH; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.024), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })); m.rotation.x = -1.1; return m;
}
const casePieces = () => G.pieces.filter((p) => p.status === 'case');
/** The pieces actually on display, the featured one first. The rest wait in the back room, for want of space or because you put them there. */
const shownPieces = () => casePieces().filter((p) => !p.hidden).sort((a, b) => !!b.featured - !!a.featured).slice(0, displaySlots(G));
function refreshCase() {
  caseSlots.clear();
  shownPieces().slice(0, slotSpots.length).forEach((p, i) => {
    const sp = slotSpots[i], slot = new THREE.Group(); put(slot, sp.x, sp.y, sp.z, caseSlots); slot.userData.pid = p.id; slot.scale.setScalar(sp.s / (sp.s > 1 ? CS : 1)); slot.rotation.y = sp.ry || 0;
    const j = jewel(pieceInfo(p), 'case'); j.rotation.y = (i % 2 ? -0.5 : 0.5); slot.add(j); slot.userData.j = j;
    put(priceTag(money(p.value)), 0, 0.012, 0.075, slot);
  });
}

// ---------- store room (Mott Street and up; shared/shop.js `room`) ----------
// The corner counter's back wall comes out and your counter opens into a real store: customers walk in through a glass
// storefront at the far end and stand across the main showcase from you, with display cases down both side walls.
// The camera and every bench tool stay put; only the room around them changes.
// Slim brass stands by the showcase carry the hot sheet (left) and the clock (right).
const storeG = new THREE.Group(); scene.add(storeG); storeG.visible = false;
const floorMat = roomMapped(new THREE.MeshStandardMaterial({ roughness: 0.6 }), [2.0, 2.0]); // textured by position (shared/look.js)
const panelLightMat = new THREE.MeshBasicMaterial({ color: 0xfff0d2 });
let floorTex = null;
const floorsFor = () => floorTex ??= [
  null,
  woodTex('#7a5234', '40,20,6', 23, 12, 512, 512),
  woodTex('#3e2418', '16,6,2', 29, 14, 512, 512),
  canvasTex(512, 512, (g, w, h) => { // marble checkerboard
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#2a2a30' : '#efebe4'; g.fillRect(x * 128, y * 128, 128, 128); }
    const r = rand(53); g.strokeStyle = 'rgba(150,145,150,.35)'; for (let k = 0; k < 30; k++) { g.lineWidth = 0.6 + r() * 1.4; g.beginPath(); let x = r() * w, y = r() * h; g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += 10 + r() * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
  }),
];
const storeLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffd9a8, 0, 7, 1.6); scene.add(l); return l; });
const standsG = new THREE.Group(); scene.add(standsG);
const HOT_HOME = { booth: [-1.28, 1.62, WALL_Z + 0.09], store: [-1.28, 1.62, WALL_Z + 0.07] };
const CLOCK_HOME = { booth: [1.42, 1.87, WALL_Z + 0.13], store: [1.42, 1.87, WALL_Z + 0.13] };
function buildStore(L, t) {
  storeG.clear(); standsG.clear();
  const R = L.room, inStore = !!R;
  booth.visible = !inStore; storeG.visible = inStore;
  // the counter's own side walls stop short of the old back wall so the store opens up past them
  [sideL, sideR].forEach((w) => { w.scale.z = inStore ? 2.75 / 3.2 : 1; w.position.z = inStore ? 0.425 : 0.2; });
  ceiling.scale.z = inStore ? 2.75 / 3.2 : 1; ceiling.position.z = inStore ? 0.425 : 0.2;
  scene.fog.near = inStore ? 9 : 6; scene.fog.far = inStore ? 30 : 14;
  neon.visible = !inStore;
  // the hot sheet and the clock sit on their stands (their tools' animations start from wherever they are)
  const at = (o, p) => { o.position.set(...p); delete o.userData.home; delete o.userData.base; };
  at(hotG, inStore ? HOT_HOME.store : HOT_HOME.booth); at(clock, inStore ? CLOCK_HOME.store : CLOCK_HOME.booth);
  delete tutCentre?.hot;
  storeLights.forEach((l) => { l.userData.k = 0; l.intensity = 0; });
  if (!inStore) { street.position.set(0, 1.75, -3.4); street.scale.set(1, 1, 1); return; }
  const W = R.w, D = R.d, H = 3.2, zF = -D; // zF: the storefront
  const add = (m, x, y, z, p = storeG) => put(m, x, y, z, p);
  // floor, walls, ceiling
  const ft = floorsFor()[t]; ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.needsUpdate = true;
  floorMat.map = ft; floorMat.roughness = t === 3 ? 0.25 : 0.6; floorMat.needsUpdate = true;
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(W, D + 1.8), floorMat), 0, 0, (zF + 1.8) / 2); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  [-1, 1].forEach((s) => {
    add(box(0.12, H, D - 0.95, M.planks, 0), s * W / 2, H / 2, (zF - 0.95) / 2);
    add(box(W / 2 - 1.95, H, 0.12, M.planks, 0), s * (W / 2 + 1.95) / 2, H / 2, -0.95); // the wall either side of your counter
    add(box(0.1, 0.12, D - 0.95, M.trim, 0), s * (W / 2 - 0.06), 0.06, (zF - 0.95) / 2); // skirting
    add(box(0.08, 0.08, D - 0.95, M.trim, 0), s * (W / 2 - 0.05), H - 0.06, (zF - 0.95) / 2); // cornice
  });
  add(box(W, 0.1, D - 0.95, M.wall, 0), 0, H + 0.05, (zF - 0.95) / 2);
  // storefront: two big windows and a glass door in the middle, the street beyond
  const winL = -W / 2 + 0.35, doorW = 1.1, frame = (w, h, x, y) => add(box(w, h, 0.14, M.trim, 0.01), x, y, zF);
  frame(W, 0.55, 0, 0.275); frame(W, 0.6, 0, H - 0.3); // sill and transom band
  [-W / 2 + 0.17, -doorW / 2 - 0.08, doorW / 2 + 0.08, W / 2 - 0.17].forEach((x) => frame(x === -W / 2 + 0.17 || x === W / 2 - 0.17 ? 0.35 : 0.16, H, x, H / 2));
  frame(doorW + 0.32, 0.12, 0, 2.3); // door head
  [[(winL + (-doorW / 2 - 0.16)) / 2, -winL - doorW / 2 - 0.16, 0.55, H - 0.6], [-(winL + (-doorW / 2 - 0.16)) / 2, -winL - doorW / 2 - 0.16, 0.55, H - 0.6], [0, doorW, 0, 2.24]].forEach(([x, w, y0, y1]) => {
    const g = add(new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0), glassMat), x, (y0 + y1) / 2, zF + 0.01); g.renderOrder = 3;
  });
  add(box(0.03, 0.5, 0.04, M.brass, 0.01), 0.36, 1.1, zF + 0.1); add(box(0.03, 0.5, 0.04, M.brass, 0.01), -0.36, 1.1, zF + 0.1); // door pulls
  street.position.set(0, 1.9, zF - 2.2); street.scale.set((W + 5) / 7, 5.2 / 3.5, 1);
  // the shop's name over the door, inside
  add(shopSign.clone(), 0, 2.72, zF + 0.09).visible = true;
  // slim brass stands either side of the showcase keep the hot sheet (left) and the clock (right) where they hung at the
  // corner counter, so they stay in view on an iPad held either way
  put(cyl(0.015, 0.02, 1.5, M.brass, 12), -1.28, 0.75, WALL_Z, standsG); put(cyl(0.16, 0.18, 0.03, M.brass, 24), -1.28, 0.015, WALL_Z, standsG);
  put(box(0.03, 0.03, 0.06, M.brass, 0.004), -1.28, 1.49, WALL_Z + 0.03, standsG);
  put(cyl(0.015, 0.02, 1.84, M.brass, 12), 1.42, 0.92, WALL_Z + 0.02, standsG); put(cyl(0.16, 0.18, 0.03, M.brass, 24), 1.42, 0.015, WALL_Z + 0.02, standsG);
  put(box(0.34, 0.025, 0.2, M.trim, 0.006), 1.42, 1.857, WALL_Z + 0.12, standsG);
  // a downlight over each vitrine
  sideCaseSpots(L).forEach(({ x, z }) => { const disc = add(new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), panelLightMat), x, H - 0.005, z); disc.rotation.x = Math.PI / 2; });
  // plants by the door; a runner up the middle from the 47th Street showroom on; chandeliers in the salon
  [-1, 1].forEach((s) => { const p = prop('plant', s * (doorW / 2 + 0.6), 0, zF + 0.4, storeG, s); p.scale.setScalar(3.2); });
  if (t >= 2) { const rug = add(new THREE.Mesh(new THREE.PlaneGeometry(1.4, D - 2.6), new THREE.MeshStandardMaterial({ color: t === 3 ? 0x1e2a4a : 0x6a1e2e, roughness: 1 })), 0, 0.005, (zF - 2.0) / 2 - 0.3); rug.rotation.x = -Math.PI / 2; rug.receiveShadow = true; }
  if (t >= 3) {
    [-2.9, -5.6].forEach((z) => { const c = chandelier.clone(); c.visible = true; c.scale.setScalar(1.5); add(c, 0, 2.62, z); });
    [-1, 1].forEach((s) => [-2.0, -4.6, -7.0].forEach((z) => add(box(0.05, H - 0.2, 0.05, goldMat, 0), s * (W / 2 - 0.1), H / 2, z))); // gold pilasters
  }
  // lights down the room (no shadows: the pendant over your bench keeps those)
  const lz = [-2.6, -2.6 - (D - 3) / 2, -D + 0.9];
  storeLights.forEach((l, i) => { l.position.set(0, H - 0.5, lz[i]); l.userData.k = [2.2, 2.6, 3.2][t - 1] * (i === 2 ? 0.7 : 1); l.distance = W + 2; });
}

// ---------- links to the other rooms: design book + workshop door sign ----------
const leather = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 });
const bookG = new THREE.Group(); put(bookG, -0.8, 0.9, 0.47); bookG.rotation.y = 0.3;
put(box(0.26, 0.004, 0.33, leather(0x24402f), 0.002), 0, 0.002, 0, bookG);
put(box(0.248, 0.014, 0.318, M.paper, 0.002), 0.004, 0.011, 0, bookG);
const coverTex = canvasTex(260, 330, (g, w, h) => {
  g.fillStyle = '#2b4a36'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d9b25a'; g.lineWidth = 4; g.strokeRect(14, 14, w - 28, h - 28);
  g.fillStyle = '#e8c46a'; g.font = '800 30px Jost, sans-serif'; g.textAlign = 'center'; g.fillText('DESIGNS', w / 2, 104);
  g.strokeStyle = '#e8c46a'; g.lineWidth = 3; g.beginPath(); g.ellipse(w / 2, 200, 52, 22, 0, 0, Math.PI * 2); g.stroke(); // a ring sketch
  g.beginPath(); g.moveTo(w / 2 - 18, 178); g.lineTo(w / 2, 150); g.lineTo(w / 2 + 18, 178); g.closePath(); g.stroke();
  g.font = '22px ' + PH; g.fillText('sketch book', w / 2, 290);
});
put(new THREE.Mesh(new THREE.BoxGeometry(0.262, 0.004, 0.334), [leather(0x24402f), leather(0x24402f), new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.7 }), leather(0x24402f), leather(0x24402f), leather(0x24402f)]), 0, 0.02, 0, bookG).castShadow = true;
const pencil = put(cyl(0.0045, 0.0045, 0.19, new THREE.MeshStandardMaterial({ color: 0xe8b83e, roughness: 0.6 }), 6), 0.02, 0.027, 0.02, bookG); pencil.rotation.set(0, -0.5, Math.PI / 2); pencil.position.set(0.03, 0.027, 0.09);
// Workshop: a door in the right wall, with a hanging sign
const doorG = new THREE.Group(); put(doorG, 1.885, 0, -0.62); doorG.rotation.y = -Math.PI / 2;
put(box(0.62, 2.12, 0.05, M.trim, 0.01), 0, 1.06, 0, doorG);
const doorPanel = put(box(0.54, 2.02, 0.04, new THREE.MeshStandardMaterial({ map: woodTex('#5a3420', '30,14,4', 21, 1), roughness: 0.65 }), 0.008), 0, 1.03, 0.018, doorG);
put(cyl(0.022, 0.022, 0.03, M.brass, 20), -0.21, 1.02, 0.055, doorG).rotation.x = Math.PI / 2;
const signTex = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#f4ecd8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#160f0c'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = '#7a2e1e'; g.font = '700 34px Jost, sans-serif'; g.textAlign = 'center'; g.fillText('WORKSHOP', w / 2, 62); g.fillStyle = '#22181a'; g.font = '30px ' + PH; g.fillText('the bench →', w / 2, 102); });
put(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.9 })), 0, 1.62, 0.045, doorG);

tool('crt', crt, 0.56); tool('case', caseG, -0.005); tool('book', bookG, 0.07); tool('door', doorG, 1.9); tool('lease', leaseG, 0.14);

// ---------- the shop cat (cat-scene.js, rules in shared/cat.js) ----------
// It sits, and once adopted sleeps on its bed, on the counter just inside the right side of the shop window.
// The spot is worked out from the window, so it moves with it; a new shop layout only needs to pass a new spot and path.
const CAT_SPOT = { x: WIN.x1 - 0.21, y: 0.9, z: WALL_Z + 0.79, ry: -0.35 };
const CAT_PATH = [[WIN.x1 + 0.65, -0.1], [WIN.x1 + 0.12, -0.12]]; // in from behind the notepad, past the front of the lamp
let shopCat = null; // made once the scene and camera exist (see the start-up at the bottom)

// ---------- lights ----------
// Their colour and strength follow the time of day (DAYLIGHT in shared/look.js, eased in frame()); `lookHemi` is the shop's own base.
const hemi = new THREE.HemisphereLight(0xcfe0e6, 0x2a1c12, 0.45); scene.add(hemi);
const dusk = new THREE.DirectionalLight(0xffdcae, 2.4); dusk.position.set(-1.5, 3.1, -4.5); dusk.target.position.set(0.25, 0.9, 0.35); scene.add(dusk, dusk.target); // the sun through the window
dusk.castShadow = true; dusk.shadow.mapSize.set(2048, 2048); Object.assign(dusk.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 12 }); dusk.shadow.bias = -0.0005; dusk.shadow.normalBias = 0.02; dusk.shadow.radius = 3;
const pendant = new THREE.PointLight(0xffc27a, 3.2, 5, 1.5); pendant.position.set(0, 2.35, 0.15); pendant.castShadow = true; pendant.shadow.mapSize.set(1024, 1024); pendant.shadow.bias = -0.002; pendant.shadow.radius = 5; scene.add(pendant);
const bulb = put(new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd890).multiplyScalar(3.2) })), 0, 2.38, 0.15);
const shade = put(new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xc8962e, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide })), 0, 2.46, 0.15);
put(cyl(0.006, 0.006, 0.6, M.black, 8), 0, 2.8, 0.15);
const lampLight = new THREE.SpotLight(0xdaab75, 6, 2.5, 0.9, 0.6, 1.4); lampLight.position.set(1.5, 1.22, -0.43); lampLight.target.position.set(0.55, 0.9, 0.12); lampLight.castShadow = true; lamp.updateMatrixWorld(true); named(lampModel, 'bulb').getWorldPosition(lampLight.position); lampLight.position.y -= 0.02; lampLight.shadow.mapSize.set(1024, 1024); scene.add(lampLight, lampLight.target);
const neon = new THREE.PointLight(0xff5a92, 1.2, 3, 2); neon.position.set(0.7, 1.9, -1.6); scene.add(neon);
const fill = new THREE.PointLight(0x7fa8c0, 0.7, 5, 2); fill.position.set(-1.4, 2.2, 0.8); scene.add(fill);
const motes = dustMotes({ at: [0, 1.5, -0.1] }); scene.add(motes);

// ---------- shop look per location (shared/shop.js): walls, counter, showcase, sign, lights, the street outside ----------
// Moving rebuilds this in place (applyShopLook); nothing else in the scene moves, so every tool stays where it was.
function plasterTex(base, spots, seed, stripe = null) {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rand(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(${spots},${0.02 + r() * 0.05})`; g.beginPath(); g.arc(r() * w, r() * h, 10 + r() * 50, 0, Math.PI * 2); g.fill(); }
    if (stripe) { g.fillStyle = stripe; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 3, h); }
  });
}
function marbleTex() {
  return canvasTex(1024, 512, (g, w, h) => {
    const r = rand(41); g.fillStyle = '#f2efe9'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(200,195,190,${0.05 + r() * 0.08})`; g.beginPath(); g.arc(r() * w, r() * h, 30 + r() * 120, 0, Math.PI * 2); g.fill(); }
    for (let k = 0; k < 18; k++) {
      g.strokeStyle = `rgba(120,115,120,${0.12 + r() * 0.25})`; g.lineWidth = 0.8 + r() * 2.2; g.beginPath();
      let x = r() * w, y = r() * h; g.moveTo(x, y);
      for (let s = 0; s < 14; s++) { x += 20 + r() * 50; y += (r() - 0.45) * 60; g.lineTo(x, y); }
      g.stroke();
    }
  });
}
const LOOK0 = { planks: M.planks.map, trim: M.trim.map, bench: M.bench.map, shelf: M.shelf.map };
let lookTex = null; // built the first time a bigger shop is shown
const looks = () => lookTex ??= {
  mottWall: plasterTex('#e6dac4', '120,96,70', 3), mottTrim: woodTex('#2e5a44', '8,30,18', 9, 4),
  rowWall: plasterTex('#1f4636', '0,0,0', 5, 'rgba(214,176,92,.22)'), walnut: woodTex('#4a2a1a', '20,8,2', 13, 4), walnutTop: woodTex('#53301c', '24,10,2', 17, 5, 1024, 512),
  fifthWall: plasterTex('#efe6d3', '170,140,90', 7, 'rgba(255,255,255,.35)'), marble: marbleTex(),
};
// [walls, trim, counter top, shelves, showcase velvet, hemisphere light, pendant colour]
function lookFor(t) {
  const X = t ? looks() : null;
  return [
    { wall: [LOOK0.planks, 0xffffff], trim: [LOOK0.trim, 0xffffff, 0.7], bench: [LOOK0.bench, 0xffffff, 0.55], shelf: [LOOK0.shelf, 0xffffff], velvet: 0x23304e, hemi: 0.45, light: 0xffc27a },
    { wall: [X?.mottWall, 0xffffff], trim: [X?.mottTrim, 0xffffff, 0.6], bench: [LOOK0.bench, 0xffffff, 0.55], shelf: [X?.mottTrim, 0xffffff], velvet: 0x6a1e2e, hemi: 0.55, light: 0xffcf8e },
    { wall: [X?.rowWall, 0xffffff], trim: [X?.walnut, 0xffffff, 0.5], bench: [X?.walnutTop, 0xffffff, 0.4], shelf: [X?.walnut, 0xffffff], velvet: 0x16161c, hemi: 0.55, light: 0xffd9a8 },
    { wall: [X?.fifthWall, 0xffffff], trim: [null, 0xf1e9d8, 0.32], bench: [X?.marble, 0xffffff, 0.18], shelf: [null, 0xf1e9d8], velvet: 0x141418, hemi: 0.6, light: 0xffe6c4, pad: 0x1e1c22 },
  ][t];
}
function setMat(m, [map, color, rough]) { if (map) map.wrapS = map.wrapT = THREE.RepeatWrapping; if (m.map !== (map || null)) { m.map = map || null; m.needsUpdate = true; } m.color.set(color); if (rough !== undefined) m.roughness = rough; }
// a sign board over the window with the shop's name (from the Mott Street shopfront up)
const shopSignTex = canvasTex(1024, 180, () => {});
const shopSign = put(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.264), new THREE.MeshStandardMaterial({ map: shopSignTex, roughness: 0.5, metalness: 0.1 })), 0, 2.44, WALL_Z + 0.065);
function drawShopSign(t) {
  redraw(shopSignTex, (g, w, h) => {
    const name = (G.shopName || 'Corner Counter').toUpperCase(), st = [null, ['#2e5a44', '#f4ecd8', '#f4ecd8'], ['#101512', '#e8c46a', '#e8c46a'], ['#f4eedf', '#b8902e', '#1e2a4a']][t];
    if (!st) return;
    g.fillStyle = st[0]; g.fillRect(0, 0, w, h); g.strokeStyle = st[1]; g.lineWidth = 6; g.strokeRect(12, 12, w - 24, h - 24);
    if (t >= 2) { g.lineWidth = 2; g.strokeRect(24, 24, w - 48, h - 48); }
    g.fillStyle = st[2]; g.textAlign = 'center'; g.textBaseline = 'middle';
    const F = (n) => `${n}px Limelight, Nunito, sans-serif`; // Limelight: the overhaul's sign font
    let fs = 92; g.font = F(fs); while (fs > 40 && g.measureText(name).width > w - 120) { fs -= 4; g.font = F(fs); }
    if (t >= 2) { g.shadowColor = 'rgba(255,220,140,.5)'; g.shadowBlur = 10; }
    g.fillText(name, w / 2, h / 2 + 2);
    g.shadowBlur = 0; g.font = '600 22px Jost, Nunito, sans-serif'; g.fillText(['', 'JEWELERS · MOTT ST', 'FINE JEWELRY · 47TH ST', 'FIFTH AVENUE'][t], w / 2, h - 30);
  });
}
const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0b44a, metalness: 1, roughness: 0.25, envMapIntensity: 2 });
// the Fifth Avenue chandelier replaces the pendant's brass shade
const chandelier = new THREE.Group(); put(chandelier, 0, 2.42, 0.15);
{
  const crystal = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.02, transmission: 0.6, thickness: 0.02, ior: 1.6, envMapIntensity: 3, clearcoat: 1 });
  [[0.24, 0], [0.15, 0.09]].forEach(([r, y]) => {
    const ring = put(new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 8, 48), goldMat), 0, y, 0, chandelier); ring.rotation.x = Math.PI / 2;
    const n = Math.round(r * 70);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, c = put(new THREE.Mesh(new THREE.OctahedronGeometry(0.016), crystal), Math.cos(a) * r, y - 0.035, Math.sin(a) * r, chandelier); c.scale.y = 1.8; }
  });
  [0, 2.1, 4.2].forEach((a) => { const l = put(cyl(0.003, 0.003, 0.42, goldMat, 6), Math.cos(a) * 0.12, 0.24, Math.sin(a) * 0.12, chandelier); l.rotation.z = Math.cos(a) * 0.45; l.rotation.x = -Math.sin(a) * 0.45; });
  chandelier.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  chandelier.visible = false;
}
let lookTier = -1;
function applyShopLook() {
  const t = shopTier(G), L = shopOf(G), lk = lookFor(t);
  setMat(M.planks, lk.wall); setMat(M.trim, lk.trim); setMat(M.bench, lk.bench); setMat(M.shelf, lk.shelf);
  setMat(caseTrimMat, lk.trim); velvetMat.color.set(lk.velvet);
  setMat(M.mat, lk.pad ? [null, lk.pad, 0.55] : [matTex, 0xffffff, 0.9]); // a black leather desk pad on the salon's marble
  M.brass.color.set(t >= 3 ? 0xe0b44a : 0xc8962e);
  hemi.intensity = lk.hemi; pendant.color.set(lk.light);
  shade.visible = t < 3; chandelier.visible = t >= 3;
  shopSign.visible = false; drawShopSign(t); // the sign hangs over the storefront door (buildStore clones it there)
  buildStore(L, t);
  buildCases(L);
  if (lookTier !== t) { redraw(streetTex, streetTex.userData.draw); redraw(rentTex, rentTex.userData.draw); }
  lookTier = t;
}

// ----- the street outside, one painter per location (2048 x 1024; the window shows roughly the middle half) -----
function inkRect(g, x, y, w, h, fill, lw = 8) { g.fillStyle = fill; g.fillRect(x, y, w, h); g.lineWidth = lw; g.strokeStyle = '#160f0c'; g.strokeRect(x, y, w, h); }
function skyFill(g, w, h, stops) { const s = g.createLinearGradient(0, 0, 0, h); stops.forEach((c, i) => s.addColorStop(i / (stops.length - 1), c)); g.fillStyle = s; g.fillRect(0, 0, w, h); }
function windowsGrid(g, x0, y0, cols, rows, ww, wh, dx, dy, lit, dark, seed) {
  const r = rand(seed);
  for (let rr = 0; rr < rows; rr++) for (let k = 0; k < cols; k++) inkRect(g, x0 + k * dx, y0 + rr * dy, ww, wh, r() < 0.62 ? lit : dark, 6);
}
function awning(g, x, y, w, a, b, text, tc = '#fff') {
  for (let k = 0; k < w / 40; k++) { g.fillStyle = k % 2 ? a : b; g.fillRect(x + k * 40, y, Math.min(40, x + w - (x + k * 40)), 70); }
  g.lineWidth = 6; g.strokeStyle = '#160f0c'; g.strokeRect(x, y, w, 70);
  if (text) { g.fillStyle = 'rgba(22,15,12,.75)'; g.fillRect(x + w / 2 - 150, y - 58, 300, 50); g.fillStyle = tc; g.font = '800 34px Jost, sans-serif'; g.textAlign = 'center'; g.fillText(text, x + w / 2, y - 21); }
}
function drawMottStreet(g, w, h) {
  skyFill(g, w, h, ['#f7b46a', '#e08a74', '#7a5a8e']);
  g.fillStyle = 'rgba(255,230,170,.9)'; g.beginPath(); g.arc(980, 230, 60, 0, Math.PI * 2); g.fill();
  inkRect(g, 0, 140, 720, 900, '#9a5440'); windowsGrid(g, 50, 210, 4, 3, 100, 120, 165, 160, '#ffd58a', '#3a2c3e', 3);
  for (let r = 0; r < 3; r++) { g.strokeStyle = '#160f0c'; g.lineWidth = 6; g.strokeRect(560, 330 + r * 160, 150, 10); for (let k = 0; k < 6; k++) g.fillRect(565 + k * 25, 290 + r * 160, 4, 45); }
  awning(g, 60, 690, 600, '#c8443a', '#f4ecd8', 'BAKERY');
  inkRect(g, 0, 760, 720, 280, '#2a1e20'); g.fillStyle = 'rgba(255,213,138,.9)'; g.fillRect(90, 800, 220, 160); g.fillRect(410, 800, 220, 160);
  inkRect(g, 1380, 180, 668, 900, '#d8c8a4'); windowsGrid(g, 1440, 250, 3, 3, 110, 120, 180, 160, '#ffe2a0', '#4a3e48', 5);
  awning(g, 1420, 700, 560, '#2f6b4f', '#e8dcc0', 'FLOWERS');
  inkRect(g, 1380, 770, 668, 260, '#3a2a28'); g.fillStyle = 'rgba(255,220,150,.9)'; g.fillRect(1460, 810, 220, 150); g.fillRect(1760, 810, 220, 150);
  g.fillStyle = '#5e8a4a'; [[1520, 960], [1600, 950], [1680, 965]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 34, 0, Math.PI * 2); g.fill(); });
  // string lights across the street
  g.strokeStyle = '#160f0c'; g.lineWidth = 3; g.beginPath(); g.moveTo(720, 300); g.quadraticCurveTo(1050, 430, 1380, 300); g.stroke();
  for (let k = 1; k < 16; k++) { const u = k / 16, x = 720 + 660 * u, y = (1 - u) * (1 - u) * 300 + 2 * u * (1 - u) * 430 + u * u * 300; g.fillStyle = k % 3 ? '#ffe08a' : '#ff9a6a'; g.beginPath(); g.arc(x, y + 8, 9, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#4a3a4a'; g.fillRect(0, 960, w, 64);
}
function drawDiamondRow(g, w, h) {
  skyFill(g, w, h, ['#5a6aa8', '#9a6a9e', '#e09a7a']);
  g.fillStyle = 'rgba(110,100,150,.8)'; [[640, 120, 200, 900], [860, 60, 150, 960], [1030, 140, 170, 880], [1210, 90, 140, 930]].forEach(([x, y, bw, bh]) => g.fillRect(x, y, bw, bh));
  g.fillStyle = 'rgba(255,230,160,.45)'; for (let k = 0; k < 26; k++) g.fillRect(660 + (k * 97) % 680, 180 + ((k * 61) % 640), 10, 14);
  inkRect(g, 0, 60, 660, 980, '#7a6a5e'); windowsGrid(g, 40, 120, 4, 4, 100, 100, 155, 135, '#ffe2a0', '#2e2a3a', 11);
  inkRect(g, 1360, 100, 688, 940, '#5a5468'); windowsGrid(g, 1410, 160, 4, 4, 100, 100, 160, 135, '#ffe2a0', '#2e2a3a', 13);
  const neonSign = (x, y, text, col, size = 50) => { g.save(); g.font = `900 ${size}px Nunito, sans-serif`; g.textAlign = 'center'; g.shadowColor = col; g.shadowBlur = 30; g.fillStyle = '#fff6e8'; g.fillText(text, x, y); g.restore(); };
  inkRect(g, 40, 690, 580, 90, '#14141a'); neonSign(330, 752, 'DIAMONDS · GOLD', '#6ad0ff', 46);
  inkRect(g, 1400, 700, 600, 90, '#14141a'); neonSign(1700, 762, 'ESTATE JEWELRY', '#ffd27a', 46);
  inkRect(g, 560, 380, 70, 280, '#14141a'); g.save(); g.translate(595, 520); g.rotate(-Math.PI / 2); neonSign(0, 16, 'EXCHANGE', '#ff6fa0', 40); g.restore();
  inkRect(g, 0, 780, 660, 260, '#24202a'); inkRect(g, 1360, 790, 688, 250, '#24202a');
  g.fillStyle = 'rgba(255,240,200,.95)'; g.fillRect(80, 820, 220, 150); g.fillRect(380, 820, 220, 150); g.fillRect(1440, 830, 220, 140); g.fillRect(1760, 830, 220, 140);
  // the diamond-topped street lamps
  [740, 1300].forEach((x) => {
    g.fillStyle = '#160f0c'; g.fillRect(x - 7, 330, 14, 700);
    g.save(); g.translate(x, 290); g.shadowColor = '#bfe8ff'; g.shadowBlur = 40; g.fillStyle = '#e8f6ff';
    g.beginPath(); g.moveTo(0, -60); g.lineTo(42, -12); g.lineTo(0, 46); g.lineTo(-42, -12); g.closePath(); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = '#160f0c'; g.lineWidth = 6; g.stroke(); g.lineWidth = 3; g.beginPath(); g.moveTo(-42, -12); g.lineTo(42, -12); g.moveTo(0, -60); g.lineTo(-16, -12); g.lineTo(0, 46); g.lineTo(16, -12); g.closePath(); g.stroke(); g.restore();
  });
  g.fillStyle = '#3a3440'; g.fillRect(0, 960, w, 64);
}
function drawFifthAvenue(g, w, h) {
  skyFill(g, w, h, ['#24305e', '#4a4a86', '#c78a8a']);
  g.fillStyle = 'rgba(255,255,255,.8)'; for (let k = 0; k < 40; k++) g.fillRect((k * 211) % w, (k * 89) % 300, 3, 3);
  g.fillStyle = 'rgba(70,74,120,.85)'; [[700, 80, 180, 940], [900, 20, 120, 1000], [1040, 110, 200, 910]].forEach(([x, y, bw, bh]) => g.fillRect(x, y, bw, bh));
  g.fillStyle = 'rgba(255,230,170,.45)'; for (let k = 0; k < 24; k++) g.fillRect(720 + (k * 83) % 500, 160 + ((k * 53) % 700), 10, 14);
  const limestone = (x0, bw, seed) => {
    inkRect(g, x0, 90, bw, 950, '#d9ccb0');
    g.fillStyle = 'rgba(120,100,70,.18)'; for (let y = 140; y < 1000; y += 50) g.fillRect(x0, y, bw, 3);
    const r = rand(seed);
    for (let k = 0; k < 3; k++) { // tall arched windows, warmly lit
      const x = x0 + 50 + k * (bw - 100) / 3, ww = (bw - 100) / 3 - 40;
      for (const [y, hh] of [[180, 170], [420, 170]]) {
        g.fillStyle = r() < 0.8 ? '#ffe0a0' : '#3a3450'; g.beginPath(); g.moveTo(x, y + hh); g.lineTo(x, y + ww / 2); g.arc(x + ww / 2, y + ww / 2, ww / 2, Math.PI, 0); g.lineTo(x + ww, y + hh); g.closePath(); g.fill();
        g.lineWidth = 6; g.strokeStyle = '#160f0c'; g.stroke();
      }
    }
    inkRect(g, x0, 680, bw, 22, '#b8a888', 6);
  };
  limestone(0, 690, 21); limestone(1350, 698, 23);
  // flags over the doors
  [[220, '#b8302e'], [1600, '#2f4a8b']].forEach(([x, c]) => { g.fillStyle = '#160f0c'; g.fillRect(x, 560, 140, 6); g.fillStyle = c; g.fillRect(x + 30, 566, 100, 70); g.strokeRect(x + 30, 566, 100, 70); });
  // canopies and the shop doors
  inkRect(g, 90, 720, 500, 60, '#1a1a22'); g.fillStyle = '#e8c46a'; g.font = '800 34px Jost, sans-serif'; g.textAlign = 'center'; g.fillText('MAISON', 340, 762);
  inkRect(g, 1460, 720, 500, 60, '#1a1a22'); g.fillStyle = '#e8c46a'; g.fillText('ATELIER', 1710, 762);
  inkRect(g, 0, 780, 690, 260, '#2a2630'); inkRect(g, 1350, 780, 698, 260, '#2a2630');
  g.fillStyle = 'rgba(255,240,210,.95)'; g.fillRect(70, 810, 240, 160); g.fillRect(380, 810, 240, 160); g.fillRect(1430, 810, 240, 160); g.fillRect(1740, 810, 240, 160);
  // trees with fairy lights
  [780, 1270].forEach((x, i) => {
    g.fillStyle = '#160f0c'; g.fillRect(x - 8, 620, 16, 400);
    g.fillStyle = '#2e4a3a'; g.beginPath(); g.ellipse(x, 560, 120, 140, 0, 0, Math.PI * 2); g.fill(); g.lineWidth = 6; g.stroke();
    const r = rand(31 + i); for (let k = 0; k < 40; k++) { g.fillStyle = '#fff2c0'; g.beginPath(); g.arc(x + (r() - 0.5) * 210, 560 + (r() - 0.5) * 240, 4, 0, Math.PI * 2); g.fill(); }
  });
  g.fillStyle = '#3c3842'; g.fillRect(0, 960, w, 64);
}

const $ = (id) => document.getElementById(id);
// ---------- tool animations (first person; 1-3 s; a click skips; input is locked meanwhile) ----------
const tweens = new Set();
let skipAnim = false, animating = false, lensMode = false, animPhase = ''; // animPhase: for tests and debugging
const easeIO = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, k) => a + (b - a) * k;
const ANIM_SPEED = 0.5; // tool animations run at half their authored length so checks feel snappy
function tween(dur, fn, ease = easeIO) {
  dur *= ANIM_SPEED;
  return new Promise((res) => { if (skipAnim) { fn(1); return res(); } tweens.add({ t: 0, dur, fn, ease, res }); });
}
const pause = (s) => tween(s, () => {});
function runTweens(dt) {
  for (const tw of [...tweens]) {
    tw.t += dt; const k = skipAnim ? 1 : Math.min(1, tw.t / tw.dur);
    tw.fn(tw.ease(k)); if (k >= 1) { tweens.delete(tw); tw.res(); }
  }
}
// camera: still unless an animation moves it
const BASE = { pos: CAM_BASE.clone(), look: LOOK.clone() };
const camCur = { pos: CAM_BASE.clone(), look: LOOK.clone() };
// The counter is framed for 16:9. On narrower screens (iPad, phones on end) keep its left and right edges in
// view so the details clipboard on the right and the hot sheet on the left aren't cut off: widen the field of
// view first, and once that hits its limit (portrait) step the resting camera back along its line of sight.
const DESIGN_ASPECT = 16 / 9, BASE_FOV = 56, MAX_FOV = 72, DOLLY = 0.9;
const HALF_W = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * DESIGN_ASPECT;
function fitCamera() {
  const a = innerWidth / innerHeight, need = HALF_W / a, cap = Math.tan(THREE.MathUtils.degToRad(MAX_FOV / 2));
  camera.aspect = a;
  camera.fov = a >= DESIGN_ASPECT ? BASE_FOV : THREE.MathUtils.radToDeg(2 * Math.atan(Math.min(need, cap)));
  camera.updateProjectionMatrix();
  const back = need > cap ? DOLLY * (need / cap - 1) : 0;
  const atBase = camCur.pos.distanceTo(BASE.pos) < 1e-4;
  BASE.pos.copy(CAM_BASE).addScaledVector(CAM_BASE.clone().sub(LOOK).normalize(), back);
  if (atBase) camCur.pos.copy(BASE.pos);
}
fitCamera();
function camTo(pose, dur = 0.7) {
  const p0 = camCur.pos.clone(), l0 = camCur.look.clone();
  return tween(dur, (k) => { camCur.pos.lerpVectors(p0, pose.pos, k); camCur.look.lerpVectors(l0, pose.look, k); });
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const POSE = {
  scale: { pos: scaleG.position.clone().add(V(0.42, 0.43, 0.78)), look: scaleG.position.clone().add(V(0.02, 0.03, -0.02)) },
  acid: { pos: acidG.position.clone().add(V(0.3, 0.4, 0.8)), look: acidG.position.clone().add(V(0, 0.06, -0.02)) },
  mat: { pos: V(0, 1.3, 0.62), look: V(0, 0.92, 0.0) },
  loupe: { pos: V(0, 1.24, 0.5), look: V(0, 0.93, 0.02) },
};
/** A point `dist` in front of a camera pose, nudged right/up in view space. */
function inFront(pose, dist, right = 0, up = 0) {
  const f = pose.look.clone().sub(pose.pos).normalize(), r = new THREE.Vector3().crossVectors(f, V(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(r, f);
  return pose.pos.clone().addScaledVector(f, dist).addScaledVector(r, right).addScaledVector(u, up);
}
/** Orientation so the object's `axis` points at the camera pose, with its up roughly up. */
function facing(pose, at, axis = V(0, 0, 1)) {
  const m = new THREE.Matrix4().lookAt(pose.pos, at, V(0, 1, 0)); // -Z toward `at`
  const q = new THREE.Quaternion().setFromRotationMatrix(m); // +Z now points back toward the camera
  if (axis.y === 1) q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2)); // lens: +Y -> camera
  return q;
}
// move a group along an arc between two world poses
function moveObj(o, toPos, toQuat, dur, arc = 0, toScale = null) {
  const p0 = o.position.clone(), q0 = o.quaternion.clone(), s0 = o.scale.x;
  return tween(dur, (k) => {
    o.position.lerpVectors(p0, toPos, k); o.position.y += Math.sin(k * Math.PI) * arc;
    if (toQuat) o.quaternion.slerpQuaternions(q0, toQuat, k);
    if (toScale != null) o.scale.setScalar(lerp(s0, toScale, k));
  });
}
const homeOf = (o) => (o.userData.home ??= { pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.x });
const goHome = (o, dur, arc = 0) => { const h = homeOf(o); return moveObj(o, h.pos, h.quat, dur, arc, h.scale); };

// small handwritten result card shown at the end of an animation
function toast(text, red) {
  const el = $('toast'); el.textContent = text; el.className = 'toast on' + (red ? ' red' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.className = 'toast'; }, 1900);
}

// ----- scale -----
const scalePan = named(scaleModel, 'pan');
let scaleOverride = null;
async function animScale(o, f) {
  const box = new THREE.Box3().setFromObject(scalePan), top = box.getCenter(new THREE.Vector3()); top.y = box.max.y + 0.022 * 0.45;
  homeOf(piece); piece.userData.anim = true;
  camTo(POSE.scale, 0.7);
  await moveObj(piece, top, null, 0.8, 0.14, 0.45); animPhase = 'scale-pan';
  const py = scalePan.position.y, final = o.kind === 'stone' ? o.real.carat : o.real.grams, unit = o.kind === 'stone' ? 'ct' : ' g', dec = o.kind === 'stone' ? 2 : 1;
  await tween(0.22, (k) => { scalePan.position.y = py - 0.004 * Math.sin(k * Math.PI * 0.5); piece.position.y = top.y - 0.004 * k; }, (x) => x);
  await tween(0.18, (k) => { scalePan.position.y = py - 0.004 + 0.0015 * k; piece.position.y = top.y - 0.004 + 0.0015 * k; });
  await tween(1.0, (k) => { const wob = (1 - k) * Math.sin(k * 40) * final * 0.06; scaleOverride = Math.max(0, final * Math.min(1, k * 1.25) + wob).toFixed(dec) + unit; drawScale(); }, (x) => x);
  scaleOverride = final.toFixed(dec) + unit; drawScale(); animPhase = 'scale-done'; toast('Scale: ' + f, isRed(f));
  await pause(0.7);
  scalePan.position.y = py; camTo(BASE, 0.7);
  await goHome(piece, 0.7, 0.12);
  piece.userData.anim = false; scaleOverride = null;
}

// ----- acid test / diamond tester -----
const acidKit = acidG.children[0];
const touch = named(acidKit, 'touchstone');
const streakMat = new THREE.MeshStandardMaterial({ color: 0xe8b83e, metalness: 0.7, roughness: 0.45, transparent: true, opacity: 0 });
const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.007), streakMat); streak.position.set(0, 0.03, 0.0056); touch.add(streak);
const dropMat = new THREE.MeshPhysicalMaterial({ color: 0xffc860, roughness: 0.05, transmission: 0.3, transparent: true, opacity: 0.9 });
const drop = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 16, 12), dropMat); drop.visible = false; scene.add(drop);
const fizzGeo = new THREE.BufferGeometry(); fizzGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(40 * 3), 3));
const fizzMat = new THREE.PointsMaterial({ color: 0xd8ffd0, size: 0.011, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: null });
const fizz = new THREE.Points(fizzGeo, fizzMat); fizz.frustumCulled = false; scene.add(fizz);
// a pen-style diamond tester for loose stones
const tester = new THREE.Group(); scene.add(tester); tester.visible = false;
{
  const body = cyl(0.009, 0.009, 0.13, new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.4 }), 20); body.position.y = 0.075; tester.add(body);
  const tip = cyl(0.0012, 0.003, 0.02, M.steel, 12); tip.position.y = 0.0; tester.add(tip);
  const cap = cyl(0.0095, 0.0095, 0.012, new THREE.MeshStandardMaterial({ color: 0xc8962e, metalness: 0.9, roughness: 0.3 }), 20); cap.position.y = 0.146; tester.add(cap);
  tester.userData.led = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 16, 12), new THREE.MeshBasicMaterial({ color: 0x222222 })); tester.userData.led.position.set(0, 0.11, 0.009); tester.add(tester.userData.led);
}
const BOTTLE_FOR = (m) => (m === 'silver925' ? 0 : m.startsWith('gold14') ? 1 : m === 'platinum' ? 3 : 2);
async function animAcid(o, f) {
  if (o.kind === 'stone') return animTester(o, f);
  homeOf(piece); piece.userData.anim = true;
  camTo(POSE.acid, 0.7);
  // pull the touchstone out of the rack and lay it in front of the kit
  const t0 = touch.position.clone(), r0 = touch.quaternion.clone(), tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.15, 0, 0));
  await tween(0.5, (k) => { touch.position.lerpVectors(t0, V(0, 0.004, 0.15), k); touch.position.y += Math.sin(k * Math.PI) * 0.06; touch.quaternion.slerpQuaternions(r0, tq, k); touch.scale.setScalar(1 + 0.5 * k); });
  acidKit.updateMatrixWorld(true);
  const q = touch.getWorldQuaternion(new THREE.Quaternion()), face = touch.localToWorld(V(0, 0.026, 0.03));
  await moveObj(piece, face, null, 0.65, 0.1, 0.35);
  const metal = o.real.metal, claim = o.claim.metal;
  streakMat.color.set(metalColor(claim)); streakMat.opacity = 0; streak.scale.x = 0.05;
  const base = piece.position.clone(), side = V(1, 0, 0).applyQuaternion(q);
  animPhase = 'acid-rub';
  await tween(0.9, (k) => { piece.position.copy(base).addScaledVector(side, Math.sin(k * Math.PI * 6) * 0.014); streak.scale.x = Math.min(1, k * 1.3); streakMat.opacity = Math.min(0.95, k * 2); }, (x) => x);
  goHome(piece, 0.6, 0.08).then(() => { piece.userData.anim = false; });
  // the dropper of the right bottle
  const b = BOTTLE_FOR(claim), parts = ['cap_' + b, 'bulb_' + b].map((n) => named(acidKit, n));
  const lift = 0.07, p0 = parts.map((p) => p.position.clone());
  await tween(0.4, (k) => parts.forEach((p, i) => { p.position.y = p0[i].y + lift * k; }));
  const hit = touch.localToWorld(V(0, 0.03, 0.006)), loc = acidKit.worldToLocal(hit.clone()), dx = loc.x - p0[0].x, dz = loc.z - p0[0].z;
  await tween(0.4, (k) => parts.forEach((p, i) => { p.position.x = p0[i].x + dx * k; p.position.z = p0[i].z + dz * k; }));
  const dip = 0.085;
  await tween(0.3, (k) => parts.forEach((p, i) => { p.position.y = p0[i].y + lift - dip * k; }));
  const tipW = acidKit.localToWorld(V(loc.x, p0[0].y + lift - dip + 0.084, loc.z));
  drop.visible = true; drop.position.copy(tipW); animPhase = 'acid-drop';
  await tween(0.35, (k) => drop.position.lerpVectors(tipW, hit, k), (x) => x * x);
  drop.visible = false;
  const fake = metal === 'brass', pos = fizzGeo.attributes.position, seeds = Array.from({ length: 40 }, () => [Math.random() - 0.5, Math.random(), Math.random() - 0.5]);
  fizzMat.color.set(fake ? 0xb8ffb0 : 0xfff2c0); animPhase = 'acid-fizz';
  await tween(1.1, (k) => {
    seeds.forEach(([x, y, z], i) => pos.setXYZ(i, hit.x + x * 0.025, hit.y + 0.004 + ((y + k * (fake ? 2.5 : 0.6)) % 1) * 0.035, hit.z + z * 0.015));
    pos.needsUpdate = true; fizzMat.opacity = Math.min(1, Math.sin(k * Math.PI) * 2) * (fake ? 1 : 0.45);
    if (fake) { streakMat.color.lerpColors(new THREE.Color(metalColor(claim)), new THREE.Color(0x3e5a3a), k); streakMat.opacity = 0.95 - 0.7 * k; }
  }, (x) => x);
  fizzMat.opacity = 0; toast('Acid: ' + f, isRed(f));
  await pause(0.6);
  await tween(0.25, (k) => parts.forEach((p, i) => { p.position.y = p0[i].y + lift - dip * (1 - k); }));
  await tween(0.4, (k) => parts.forEach((p, i) => { p.position.x = p0[i].x + dx * (1 - k); p.position.z = p0[i].z + dz * (1 - k); }));
  await tween(0.3, (k) => parts.forEach((p, i) => { p.position.y = p0[i].y + lift * (1 - k); }));
  parts.forEach((p, i) => p.position.copy(p0[i]));
  camTo(BASE, 0.6);
  await tween(0.5, (k) => { streakMat.opacity *= 1 - k; touch.position.lerpVectors(V(0, 0.004, 0.15), t0, k); touch.position.y += Math.sin(k * Math.PI) * 0.06; touch.quaternion.slerpQuaternions(tq, r0, k); touch.scale.setScalar(1.5 - 0.5 * k); });
  touch.position.copy(t0); touch.quaternion.copy(r0); touch.scale.setScalar(1); streakMat.opacity = 0;
  piece.userData.anim = false;
}
async function animTester(o, f) {
  camTo(POSE.mat, 0.7);
  piece.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(piece), c = box.getCenter(new THREE.Vector3()), topY = box.max.y;
  const led = tester.userData.led.material;
  led.color.set(0x222222);
  tester.visible = true; tester.position.set(c.x + 0.35, topY + 0.25, c.z + 0.1); tester.rotation.set(0, 0, 0.5);
  await tween(0.7, (k) => { tester.position.set(lerp(c.x + 0.35, c.x + 0.015, k), lerp(topY + 0.25, topY + 0.002, k), lerp(c.z + 0.1, c.z, k)); tester.rotation.z = lerp(0.5, 0.35, k); });
  animPhase = 'tester-touch';
  const real = o.real.kind, beep = real === 'diamond' || real === 'moissanite', colour = !isClear(real);
  await tween(1.0, (k) => { const on = Math.floor(k * 10) % 2 === 0; led.color.set(on ? 0xffb020 : 0x332200); }, (x) => x);
  led.color.set(colour ? 0x666666 : beep ? 0x30ff60 : 0xff3020);
  toast(f[0].toUpperCase() + f.slice(1), isRed(f));
  await pause(0.8);
  await tween(0.5, (k) => { tester.position.y = lerp(topY + 0.002, topY + 0.3, k); tester.position.x = lerp(c.x + 0.015, c.x + 0.4, k); });
  tester.visible = false; camTo(BASE, 0.6); await pause(0.3);
}

// ----- hot sheet -----
const HOT_LIST = ['Rolex Datejust, two-tone', 'Pearl strand, 7 mm, gold clasp', 'Class ring 1998, 10k', 'Emerald ring, platinum', 'Gold rope chain 24 in.', 'Sapphire studs, white gold', 'Cameo brooch, shell', 'Diamond hoops, 1 ct tw'];
let hotState = { lines: HOT_LIST, match: -1, pen: -1, circle: 0 };
function hotLines(o) {
  const lines = HOT_LIST.slice();
  if (o?.hot) { lines.splice(3, 0, o.kind === 'stone' ? 'Loose diamond ' + o.real.carat.toFixed(2) + ' ct ' + o.real.color : (o.hotText || o.name + ', 14k white, 40 dia')); return { lines: lines.slice(0, 8), match: 3 }; }
  return { lines, match: -1 };
}
function drawHot() {
  const { lines, match, pen, circle } = hotState;
  redraw(hotTex, (g, w, h) => {
    g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8e2a1a'; g.font = '800 60px Jost, sans-serif'; g.textAlign = 'center'; g.fillText('HOT SHEET', w / 2, 86);
    g.font = '500 30px Jost, sans-serif'; g.fillText('reported stolen · this week', w / 2, 126); g.textAlign = 'left';
    lines.forEach((t, i) => { const y = 190 + i * 56; g.fillStyle = '#22181a'; fitFont(g, t, w - 70, 34); g.fillText((i + 1) + '. ' + t, 30, y); g.fillStyle = 'rgba(34,24,26,.15)'; g.fillRect(30, y + 14, w - 60, 2); });
    if (pen >= 0) { g.fillStyle = 'rgba(232,184,62,.35)'; g.fillRect(24, 190 + pen * 56 - 36, w - 48, 48); }
    if (match >= 0 && circle > 0) {
      g.strokeStyle = '#d0201a'; g.lineWidth = 7; g.beginPath(); const y = 190 + match * 56 - 12;
      g.ellipse(w / 2, y, w / 2 - 14, 34, -0.02, -Math.PI * 0.9, -Math.PI * 0.9 + Math.PI * 2.15 * circle); g.stroke();
    }
  });
}
const hotPencil = cyl(0.004, 0.004, 0.12, new THREE.MeshStandardMaterial({ color: 0xe8b83e, roughness: 0.6 }), 6); hotPencil.visible = false; hotG.add(hotPencil);
async function animHot(o, f) {
  hotState = { ...hotLines(o), pen: -1, circle: 0 }; drawHot();
  homeOf(hotG);
  const at = inFront(BASE, 0.5, 0, -0.03);
  await moveObj(hotG, at, facing(BASE, at), 0.8, 0.05);
  hotPencil.visible = true; hotPencil.rotation.set(0, 0, -0.9);
  const rows = hotState.lines.length, stop = hotState.match >= 0 ? hotState.match : rows - 1;
  const rowY = (r) => 0.117 - ((190 + r * 56 - 12) / 640) * 0.27;
  await tween(0.25 + 0.16 * stop, (k) => { const r = k * stop; hotState.pen = Math.round(r); hotPencil.position.set(0.125, rowY(r) + 0.035, 0.02); drawHot(); }, (x) => x);
  if (hotState.match >= 0) { react('nervous'); await tween(0.6, (k) => { hotState.circle = k; drawHot(); }); }
  animPhase = 'hot-done';
  toast('Hot sheet: ' + f, isRed(f));
  await pause(0.8);
  hotPencil.visible = false; hotState.pen = -1;
  await goHome(hotG, 0.7, 0.05); drawHot();
}

// ----- ask for ID -----
const idTex = canvasTex(512, 320, () => {});
const idCard = new THREE.Mesh(new RoundedBoxGeometry(0.086 * 1.5, 0.054 * 1.5, 0.002, 2, 0.004), [M.paper, M.paper, M.paper, M.paper, new THREE.MeshStandardMaterial({ map: idTex, roughness: 0.5 }), M.paper]);
idCard.visible = false; scene.add(idCard);
async function drawID(v, o) {
  const t = o.idText || '', kind = /School/.test(t) ? ['SCHOOL ID', '#d9822b'] : /Dealer/.test(t) ? ['DEALER LICENSE', '#2f6b4f'] : /Pawn/.test(t) ? ['PAWNBROKER LICENSE', '#6a3e88'] : ['DRIVER LICENSE', '#2f5a9a'];
  const mismatch = /MISMATCH/.test(t), name = mismatch ? 'JOHN SMITH' : CHARS[v.who].name.toUpperCase().replace(/^(MR|MRS|MME)\. /, '');
  const img = await artImage((mismatch ? 'okafor' : v.who) + '_neutral.webp');
  redraw(idTex, (g, w, h) => {
    g.fillStyle = '#f2ede2'; g.fillRect(0, 0, w, h); g.fillStyle = kind[1]; g.fillRect(0, 0, w, 64);
    g.fillStyle = '#fff'; g.font = '800 34px Jost, sans-serif'; g.fillText(kind[0], 20, 44); g.font = '700 20px Jost, sans-serif'; g.textAlign = 'right'; g.fillText('NEW YORK', w - 20, 40); g.textAlign = 'left';
    g.fillStyle = '#d8d0c0'; g.fillRect(24, 84, 150, 190);
    if (img) { g.save(); g.beginPath(); g.rect(24, 84, 150, 190); g.clip(); g.drawImage(img, 130, 40, 260, 330, 24 - (mismatch ? 0 : 0), 84, 150, 190); if (mismatch) { g.fillStyle = 'rgba(80,60,40,.25)'; g.fillRect(24, 84, 150, 190); } g.restore(); }
    g.fillStyle = '#22181a'; g.font = '800 34px Jost, sans-serif'; g.fillText(name, 196, 120);
    g.font = '500 24px Jost, sans-serif'; g.fillStyle = '#5a4a40';
    ['DOB  ' + (mismatch ? '03/11/1961' : '0' + (2 + (name.length % 7)) + '/1' + (name.length % 9) + '/19' + (60 + name.length * 3)), 'NO.  ' + (928410 + name.length * 7331), 'EXP  2029'].forEach((s, i) => g.fillText(s, 196, 166 + i * 36));
    g.strokeStyle = '#22181a'; g.lineWidth = 2; g.beginPath(); g.moveTo(196, 280); g.bezierCurveTo(240, 250, 270, 300, 320, 270); g.stroke();
  });
}
async function animID(v, o, f) {
  await drawID(v, o);
  const mismatch = /MISMATCH/.test(o.idText || '');
  react(mismatch ? 'nervous' : 'happy');
  const start = V(0.12, 1.0, -1.25), sill = V(0.1, 1.0, -1.02);
  idCard.visible = true; idCard.position.copy(start); idCard.rotation.set(-Math.PI / 2, 0, 0.15); idCard.scale.setScalar(1);
  await tween(0.6, (k) => idCard.position.lerpVectors(start, sill, k));
  const at = inFront(BASE, 0.27, 0.0, -0.01);
  await moveObj(idCard, at, facing(BASE, at), 0.7, 0.04);
  toast('ID: ' + f, isRed(f)); animPhase = 'id-shown';
  await pause(1.1);
  await moveObj(idCard, sill, new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0.15)), 0.6, 0.03);
  await tween(0.4, (k) => idCard.position.lerpVectors(sill, start, k));
  idCard.visible = false;
}

// ----- loupe: lift to the eye, then a round magnified lens view rendered by a second camera -----
const lensRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, samples: 4 });
const closeCam = new THREE.PerspectiveCamera(26, 1, 0.005, 6); closeCam.layers.enable(1);
const lensMat = new THREE.ShaderMaterial({
  uniforms: { tLens: { value: lensRT.texture }, uAspect: { value: 16 / 9 }, uOpen: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
  fragmentShader: `uniform sampler2D tLens; uniform float uAspect; uniform float uOpen; varying vec2 vUv;
    void main() {
      vec2 p = ( vUv - 0.5 ) * vec2( uAspect, 1.0 );
      float R = 0.43 * ( 0.75 + 0.25 * uOpen ), r = length( p );
      vec2 q = p / R; float k = dot( q, q );
      vec2 uv = 0.5 + q * 0.5 * ( 1.0 - 0.1 * k );
      vec3 col = vec3( texture2D( tLens, 0.5 + ( uv - 0.5 ) * ( 1.0 + 0.02 * k ) ).r, texture2D( tLens, uv ).g, texture2D( tLens, 0.5 + ( uv - 0.5 ) * ( 1.0 - 0.02 * k ) ).b );
      col *= 1.0 - 0.55 * smoothstep( 0.45, 1.0, k );
      col += vec3( 0.9, 0.85, 0.7 ) * 0.10 * smoothstep( 0.08, 0.0, abs( q.x + q.y - 0.9 ) ) * step( k, 1.0 ); // glass glint
      float inside = 1.0 - smoothstep( R - 0.003, R, r );
      float rim = smoothstep( R - 0.003, R, r ) * ( 1.0 - smoothstep( R + 0.022, R + 0.026, r ) );
      vec3 rimCol = vec3( 0.42, 0.3, 0.12 ) * ( 0.55 + 0.45 * sin( atan( p.y, p.x ) + 2.2 ) ) + 0.15 * smoothstep( R + 0.004, R + 0.01, r ) * ( 1.0 - smoothstep( R + 0.012, R + 0.018, r ) );
      vec4 c = vec4( col, 1.0 ) * inside + vec4( rimCol, 1.0 ) * rim + vec4( 0.0, 0.0, 0.0, 0.9 ) * ( 1.0 - inside - rim );
      gl_FragColor = vec4( c.rgb, c.a * uOpen );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true, depthTest: false, depthWrite: false, toneMapped: true,
});
const lensScene = new THREE.Scene(), lensOrtho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
lensScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lensMat));
const lens = { on: false, open: 0, target: new THREE.Vector3(), dist: 0.2, yaw: 0, pitch: 0.55 };
// tiny details only the loupe sees (layer 1): inclusions, bubbles, silk, doubling, extra fire
const dotTex = canvasTex(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 15); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.6, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); });
fizzMat.map = dotTex; fizzMat.needsUpdate = true;
const ringTex = canvasTex(32, 32, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(16, 16, 11, 0, Math.PI * 2); g.stroke(); });
function lensDetails(mesh, kind, real, claim) {
  mesh.geometry.computeBoundingBox(); const bb = mesh.geometry.boundingBox, sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  const pts = (n, spread, tex, color, size, opacity = 1, blend = THREE.NormalBlending) => {
    const P = []; for (let i = 0; i < n; i++) P.push(c.x + (Math.random() - 0.5) * sz.x * spread, c.y + (Math.random() - 0.2) * sz.y * 0.5, c.z + (Math.random() - 0.5) * sz.z * spread);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ map: tex, color, size, transparent: true, opacity, depthWrite: false, depthTest: false, blending: blend }));
    p.layers.set(1); p.renderOrder = 9; p.raycast = () => {}; mesh.add(p); return p;
  };
  if (kind === 'diamond') {
    const bad = claim && claim.kind === 'diamond' && (real.clarity !== claim.clarity);
    const n = { IF: 0, VVS1: 1, VVS2: 1, VS1: 2, VS2: 3, SI1: 6, SI2: 9, I1: 14 }[real.clarity] ?? 3;
    pts(n, 0.6, dotTex, 0x100c0a, bad ? 0.006 : 0.004, 0.9);
    if (bad) { const fe = new THREE.Mesh(new THREE.PlaneGeometry(sz.x * 0.35, sz.y * 0.12), new THREE.MeshBasicMaterial({ color: 0xe8e8f0, transparent: true, opacity: 0.55, depthTest: false })); fe.position.copy(c); fe.rotation.set(0.4, 0.7, 0.2); fe.layers.set(1); fe.renderOrder = 9; mesh.add(fe); }
  } else if (kind === 'cz') {
    const before = mesh.children.length; addGlints(mesh, 30, 1.0, 99); mesh.children.slice(before).forEach((o) => o.layers.set(1));
  } else if (kind === 'moissanite') {
    const ghost = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, wireframe: true, depthTest: false }));
    ghost.position.set(sz.x * 0.025, 0, sz.z * 0.02); ghost.layers.set(1); ghost.renderOrder = 9; mesh.add(ghost);
    const g2 = ghost.clone(); g2.position.set(-sz.x * 0.02, 0, -sz.z * 0.025); mesh.add(g2);
  } else if (kind === 'glassRuby') {
    pts(16, 0.7, ringTex, 0xffe8e8, 0.007, 0.85); pts(5, 0.5, dotTex, 0x6aa8ff, 0.012, 0.45, THREE.AdditiveBlending);
  } else if (GEMS[kind] && kind !== 'pearl') {
    pts(10, 0.6, dotTex, 0xffffff, 0.003, 0.5, THREE.AdditiveBlending); // natural silk
  }
}
function addLensDetails(root, o) {
  root.traverse((m) => {
    if (!m.isMesh || !m.material?.userData?.gem || m.userData.lensDone) return;
    m.userData.lensDone = true;
    const real = o?.kind === 'stone' ? o.real : o?.real?.stone, claim = o?.kind === 'stone' ? o.claim : o?.claim?.stone;
    if (real) lensDetails(m, real.kind, real, claim);
  });
}
/** What the lens shows, next to what they said it was. Drawing the conclusion is up to the player. */
function lensNoteFor(o, f) {
  const st = o.kind === 'stone' ? o.claim : o.claim.stone;
  if (o.kind === 'metal' || !st) return { title: 'Hallmark: “' + (f.match(/“(.+?)”/)?.[1] || '?') + '”', body: 'A stamp is only a stamp. The acid tells you what’s under it.' };
  return { title: f.split(',')[0], body: (f.includes(',') ? 'Also: ' + f.split(', ').slice(1).join(', ') + '. ' : '') + 'They said ' + (st.kind === 'diamond' ? 'diamond, ' + st.color + ' ' + st.clarity : 'natural ' + GEMS[st.kind].name.toLowerCase()) + '.' };
}
let lensClose = null, lensTimer = 0;
// the loupe lowers itself after a look, like the scale; turning the piece keeps it up until a moment after letting go
const LENS_HOLD = 1000; // ms
function armLensTimer() { clearTimeout(lensTimer); lensTimer = setTimeout(() => lensClose?.(), LENS_HOLD); }
async function animLoupe(v, o, f) {
  homeOf(loupeG); piece.userData.anim = true;
  addLensDetails(piece, o);
  piece.updateMatrixWorld(true);
  let focus = null; piece.traverse((m) => { if (!focus && m.isMesh && m.visible && m.material?.userData?.gem) focus = m; });
  const box = new THREE.Box3(); (focus ? [focus] : piece.children).forEach((o) => box.expandByObject(o, true));
  box.getCenter(lens.target); const size = box.getSize(new THREE.Vector3());
  const dist = THREE.MathUtils.clamp(Math.max(size.x, size.y, size.z) * (focus ? 1.5 : 0.8) / Math.tan(THREE.MathUtils.degToRad(13)) / 2, 0.06, 0.5);
  // start the lens camera roughly where the player's eye is, so the item stays in view and the lens just zooms in on it
  const eye = BASE.pos.clone().sub(lens.target), far = Math.min(eye.length(), dist * 6);
  lens.yaw = Math.atan2(eye.x, eye.z); lens.pitch = THREE.MathUtils.clamp(Math.asin(eye.y / eye.length()), 0.12, 1.35); lens.dist = far;
  const yaw0 = lens.yaw, pitch0 = lens.pitch;
  lens.on = true; lensMode = true; lens.open = 0; loupeG.visible = false; document.body.classList.add('lensing');
  const n = lensNoteFor(o, f); $('lensnote').innerHTML = `<b>${n.title}</b><span>${n.body}</span><i>drag to turn · click to lower</i>`; $('lensnote').classList.toggle('red', !!n.red);
  camTo(POSE.loupe, 0.7);
  await tween(0.7, (k) => { lens.open = Math.min(1, k * 2.5); lens.dist = lerp(far, dist, k); lens.yaw = lerp(yaw0, 0, k); lens.pitch = lerp(pitch0, 0.6, k); });
  $('lensnote').classList.add('on'); animPhase = 'lens';
  skipAnim = false;
  await new Promise((res) => { lensClose = res; armLensTimer(); });
  clearTimeout(lensTimer);
  $('lensnote').classList.remove('on');
  camTo(BASE, 0.5);
  await tween(0.4, (k) => { lens.open = 1 - k; });
  lens.on = false; lensMode = false; document.body.classList.remove('lensing');
  piece.rotation.set(0, 0, 0); loupeG.visible = true;
  piece.userData.anim = false;
}
function renderLens() {
  if (!lens.on) return;
  const d = lens.dist, cp = Math.cos(lens.pitch);
  closeCam.position.set(lens.target.x + Math.sin(lens.yaw) * cp * d, lens.target.y + Math.sin(lens.pitch) * d, lens.target.z + Math.cos(lens.yaw) * cp * d);
  closeCam.lookAt(lens.target);
  const lv = loupeG.visible; loupeG.visible = false; renderer.setRenderTarget(lensRT); renderer.render(scene, closeCam); renderer.setRenderTarget(null); loupeG.visible = lv;
  lensMat.uniforms.uOpen.value = lens.open; lensMat.uniforms.uAspect.value = innerWidth / innerHeight;
}
// drag to turn the piece under the loupe; a click without a drag lowers it
let drag = null;
addEventListener('pointerdown', (e) => {
  if (lensMode) { clearTimeout(lensTimer); drag = { x: e.clientX, y: e.clientY, moved: 0 }; return; }
  if (animating && !e.target.closest?.('#ddm-veil, .dd-top')) skipAnim = true;
}, true);
addEventListener('pointermove', (e) => {
  if (!lensMode || !drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
  piece.rotation.y += dx * 0.012; lens.pitch = THREE.MathUtils.clamp(lens.pitch - dy * 0.006, 0.12, 1.35);
}, true);
addEventListener('pointerup', () => { if (lensMode && drag) { if (drag.moved < 6) lensClose?.(); else armLensTimer(); } drag = null; }, true);

const TOOL_ANIM = { loupe: animLoupe, scale: (v, o, f) => animScale(o, f), acid: (v, o, f) => animAcid(o, f), hot: (v, o, f) => animHot(o, f), id: animID };
async function animate(fn) {
  busy = true; animating = true; skipAnim = false; sync();
  try { await fn(); } catch (e) { console.error(e); }
  tweens.forEach((tw) => { tw.fn(1); tw.res(); }); tweens.clear();
  animating = false; skipAnim = false; busy = false; animPhase = '';
}

// ---------- UI ----------
const LABEL = { loupe: 'Loupe', scale: 'Scale', acid: 'Acid / tester', hot: 'Hot sheet', crt: 'Supplier terminal', case: 'Display case', book: 'Design book', door: 'Workshop', lease: 'Shops for lease' };
const APPRAISE = new Set(['loupe', 'scale', 'acid', 'hot']);
const tagEls = {};
Object.keys(tools).forEach((k) => { const el = document.createElement('div'); el.className = 'tag' + (APPRAISE.has(k) ? '' : ' nav'); el.textContent = LABEL[k]; $('tags').appendChild(el); tagEls[k] = el; });
let busy = false, termOpen = false;
const save_ = () => save(G);
const late = () => !C || C.t + checkMinutes(G) > (PHASE_END[C.phase] ?? 0);
function usable(k) {
  if (termOpen || busy || !C) return false;
  if (APPRAISE.has(k)) { const v = cur(); return !!(v && v.offer && !C.used[k] && !late()); }
  if (k === 'crt') return C.phase !== 'evening';
  return C.phase !== 'evening' || k !== 'case';
}
const fmt = (s, v) => s.replace('{ask}', money(C.offer)).replace('{budget}', money(v?.budget || 0)).replace('{spot}', v?.offer?.kind === 'metal' ? '$' + (G.prices[v.offer.claim.metal] ?? 0).toFixed(2) : '');

// ---------- pieces ----------
function pieceInfo(p) {
  const d = (G.designs || []).find((x) => x.id === p.designId) || {};
  const type = p.type || d.type || (['ring', 'pendant', 'earrings', 'bracelet', 'necklace'].find((t) => new RegExp(t.replace(/s$/, ''), 'i').test(p.name || '')) ?? 'ring');
  const metal = p.metal || d.metal || 'gold14y';
  const kinds = [], melee = [];
  const add = (s) => { if (!s) return; if (typeof s === 'string') { const r = G.stones.find((x) => x.id === s) || (p.stonesUsed || []).find((x) => x.id === s); if (r) (r.melee ? melee : kinds).push(r.kind); else if (GEMS[s]) kinds.push(s); } else if (s.kind) (s.melee ? melee : kinds).push(s.kind); };
  add(p.stoneKind);
  if (Array.isArray(p.stoneKinds)) kinds.push(...p.stoneKinds); // the bench records these when it makes the piece
  if (Array.isArray(p.stones)) p.stones.forEach(add); else if (p.stones) Object.values(p.stones).flat().forEach(add);
  if (!kinds.length && d.stones) ['center', 'side', 'accent', ...Object.keys(d.stones)].forEach((g) => (d.stones[g] || []).forEach(add));
  if (!kinds.length && d.stoneKinds) kinds.push(...d.stoneKinds); // remembered by rememberDesignStones() before the bench used the stones
  kinds.push(...melee);
  const fam = metal.startsWith('gold') ? (metal.endsWith('w') ? 'white' : metal.endsWith('r') ? 'rose' : 'gold') : metal === 'platinum' ? 'platinum' : 'silver';
  const tags = new Set([...(p.tags || []), ...(d.tags || []), ...(d.est?.tags || []), type, fam, ...kinds.map((k) => GEMS[k]?.fakeOf || k)]);
  if (fam === 'white' || fam === 'platinum') tags.add('white');
  if (kinds.length >= 3 || kinds.includes('diamond')) tags.add('flashy');
  if (!kinds.length) tags.add('minimal');
  if (fam === 'gold' && type !== 'ring') tags.add('bold');
  return { type, metal, stone: kinds[0] || null, kinds, tags: [...tags], value: p.value || 0, grade: p.grade || 'Standard', name: p.name || type };
}
// The bench removes a design's stones from stock when it makes the piece, so note each design's stone kinds while we can.
function rememberDesignStones() {
  (G.designs || []).forEach((d) => {
    const ks = Object.values(d.stones || {}).flat().map((id) => G.stones.find((x) => x.id === id)).filter(Boolean).sort((a, b) => !!a.melee - !!b.melee).map((x) => x.kind);
    if (ks.length) d.stoneKinds = [...new Set(ks)];
  });
}
function bestPieceFor(v) {
  let best = null, bs = 0;
  shownPieces().forEach((p) => { const info = pieceInfo(p); let s = pieceScore(v, info); if (s > 0) s += (p.featured ? 0.75 : 0) + (trendMult(G, info.tags) > 1 ? 0.4 : 0); if (s > bs) { bs = s; best = p; } });
  return best;
}
function commissionMatch(c) {
  return G.pieces.find((p) => p.status !== 'sold' && p.commissionId === c.id) || G.pieces.find((p) => {
    if (p.status !== 'case' && p.status !== 'commission') return false;
    if (p.commissionId && p.commissionId !== c.id) return false;
    const i = pieceInfo(p);
    return i.type === c.type && (!c.stone || i.kinds.includes(c.stone)) && (!c.metal || i.metal === c.metal);
  });
}
const openCommissions = () => G.commissions.filter((c) => !c.status || c.status === 'open');

// ---------- day flow ----------
/** Each save rolls its own walk-ins (who brings stolen or fake goods): see setVisitorSalt in counter-data.js. */
function saltVisitors() { if (!G.seed) G.seed = 1 + Math.floor(Math.random() * 1e9); setVisitorSalt(G.seed); }
function startDay() {
  saltVisitors(); statsOf(G); if (!G.priceLog) openMarket(G);
  const gift = catGift(G); // a happy shop cat sometimes leaves a pebble on the counter
  C = G.counter = {
    day: G.day, phase: 'morning', t: H(9), queue: visitorsFor(G.day, 'morning', shopTier(G)), qi: 0, used: {}, offer: 0, line: '', log: '', sub: null, menu: null, pickId: null, quote: 0, counterPrice: 0,
    catalogue: catalogueFor(G.day).map((s) => ({ ...s, price: Math.round(s.price * stoneSale(G)) })), termMsg: '', today: { cashStart: G.cash, repStart: G.rep, sales: [], supplies: [], walkins: [], risky: [] }, evening: null, snapshot: null,
  };
  C.snapshot = JSON.stringify({ ...G, counter: null });
  keepMorning(G);
  const n = newsOf(G);
  enterVisitor((gift ? G.cat.name + ' left a ' + describeStone(gift) + ' on the counter. ' : '') + 'This morning’s paper: ' + n.head + '. ' + n.text + (G.day === 1 ? ' Dealers come to the window first. Check what they sell before you buy.' : ''));
}
// Everyone at the counter has a little patience. It pays for haggling, wrong accusations and sales talk that misses.
const patience = () => Math.max(0, C.pat ?? 2);
const SHORT_FUSE = new Set(['hood', 'jayden']);
function startPatience(v) {
  const base = (v.patience ?? (v.offer && SHORT_FUSE.has(v.who) ? 1 : 2)) + (has(G, 'coffee') ? 1 : 0) + extraPatience(G, v.who);
  if (v.offer) return base + (rankOf(G) >= 2 ? 1 : 0);
  const charm = v.type === 'buyer' && !C.charmed && catCharms(G); if (charm) C.charmed = v.who;
  return base + (charm ? 1 : 0) + (C.phase === 'afternoon' ? crowdOf(G).patience : 0);
}
const HELLO = { buyer: ['Good to see you again.', 'I was hoping you’d be open.', 'You know what I like.'], commission: ['You did right by me last time.', 'I wouldn’t ask anyone else.'], seller: ['You were fair with me before.', 'I came to you first.'], dealer: ['For a friend like you?', 'I kept this one back for you.'] };
/** Regulars greet you like one. */
function greeting(v) { const a = HELLO[v.type]; return a && G.day > 3 && hearts(G, v.who) >= 2 ? a[(G.day + v.who.length) % a.length] + ' ' : ''; }
function enterVisitor(log) {
  const v = cur();
  Object.assign(C, { used: {}, sub: null, menu: null, pickId: null, quote: 0, counterPrice: 0, log: log || '', deal: false, story: null, called: [], said: [], hype: 0, pitches: null, seen: [] });
  if (!v) { C.line = ''; return; }
  sfx('door', { delay: 0.25 });
  meet(G, v.who); if (has(G, 'flowers')) warm(G, v.who, 1);
  C.pat = startPatience(v);
  if (v.offer) {
    C.offer = v.askF ? round5(v.askF * offerValue(v.offer, 'claim', G.prices) * (v.type === 'dealer' ? dealerCut(G, v.who) : 1)) : v.ask;
    C.floor = round5(C.offer * floorShare(v, seeded(G.day * 811 + C.qi * 67 + (G.seed || 0) % 9973)));
    C.line = greeting(v) + fmt(v.say, v);
    if (!log) C.log = 'Tap a tool on the bench to check it. Each check takes ' + checkMinutes(G) + ' minutes.';
  } else if (v.type === 'buyer') {
    const p = bestPieceFor(v);
    if (p) { C.pickId = p.id; C.sub = 'pick'; C.line = greeting(v) + v.say + ' …Ooh. Can I see the ' + p.name.toLowerCase() + '?'; }
    else if (v.fallback) { Object.assign(v, { type: 'commission', ...v.fallback }); C.line = v.say + ' Nothing in the case I can afford… Could you make something? Silver, small. ' + money(v.budget) + '?'; }
    else { C.line = v.say + (shownPieces().length ? ' Hmm. Nothing here is quite me.' : ' Oh, the case is empty?'); C.sub = 'none'; }
  } else if (v.type === 'commission') {
    if (rankOf(G) >= 5 && !v.raised) { v.raised = true; v.budget = round5(v.budget * 1.15); }
    C.line = greeting(v) + fmt(v.say, v);
  } else if (v.type === 'pickup') {
    const c = G.commissions.find((x) => x.id === v.commissionId), p = G.pieces.find((x) => x.id === v.pieceId);
    const bal = orderPay(c, p) - c.deposit;
    C.line = v.who === 'mei' ? 'Pickup for ' + c.client + '. The ' + c.type + '? Sign here. They sent ' + money(bal) + '.' : 'I heard it’s ready! Can I see my ' + c.type + '?';
  }
}
async function next(log, delay = 0) {
  busy = true; sync();
  if (delay) await new Promise((r) => setTimeout(r, delay));
  C.qi += 1; C.t += 15;
  const end = PHASE_END[C.phase];
  const done = C.qi >= C.queue.length || C.t >= end, cut = C.qi < C.queue.length;
  fadeTo = 0; await new Promise((r) => setTimeout(r, 320));
  if (done && C.phase === 'morning') {
    C.phase = 'midday'; C.t = Math.min(C.t, end);
    C.log = log + (cut ? ' It’s noon; the other dealers will try tomorrow.' : ' That was the last dealer.') + ' Design and craft now, then open the shop.';
    C.line = '';
  } else if (done) { sfx('dayend', { duck: true }); C.phase = 'evening'; C.t = H(18); C.log = log + (cut ? ' It’s 6:00. The rest of the line goes home.' : ' That’s everyone today.'); closeDay(); }
  else enterVisitor(log);
  const v = cur(); await paintCustomer(v?.who); buildPiece(v); refreshCase(); fadeTo = 1; busy = false; sync();
}
async function openShop() {
  if (busy || (C.phase !== 'midday' && C.phase !== 'morning')) return;
  closeCase();
  if (termOpen) closeTerminal();
  saltVisitors();
  const crowd = crowdOf(G), star = has(G, 'window') && shownPieces().find((p) => p.featured);
  if (rankOf(G) >= 3) crowd.buyers += 1; if (star) crowd.lure = pieceInfo(star).tags;
  const pickups = openCommissions().map((c) => { const p = commissionMatch(c); return p && { type: 'pickup', who: c.courier ? 'mei' : c.clientId, commissionId: c.id, pieceId: p.id }; }).filter(Boolean);
  busy = true; fadeTo = 0; await new Promise((r) => setTimeout(r, 320)); busy = false;
  sfx('door');
  Object.assign(C, { phase: 'afternoon', t: H(13), queue: [...pickups, ...visitorsFor(G.day, 'afternoon', shopTier(G), crowd)], qi: 0 });
  enterVisitor('The shop is open. Buyers browse the case, some want something made.');
  const v = cur(); await paintCustomer(v?.who); buildPiece(v); refreshCase(); fadeTo = 1; sync();
}

// ---------- buying (dealers in the morning, walk-in sellers in the afternoon) ----------
const CONFESS = {
  misgrade: 'Huh. My lab must need glasses. {ask} then, final.', cz: 'CZ? Must’ve mixed up my parcels… {ask} and we forget it.', moissanite: 'Moissanite, eh? Still pretty. {ask}.',
  glassRuby: 'Filled? Well… {ask}, as is.', carat: 'Scales vary, neighbour. {ask} then.', plated: 'Plated?! Somebody stiffed me too. {ask}, for the brass.', short: 'Huh. My scale’s off, I guess. {ask} for what’s there.',
};
/** What a tool has told the player: a plain reading, or the verdict once the lie it shows is out. */
const told = (v, k) => (v.exposed && CATCH[v.offer.lie]?.includes(k) ? fact : reading)(v.offer, k);
async function useTool(k) {
  const v = cur(); if (!v?.offer || C.used[k] || late() || busy || termOpen) return;
  const o = v.offer, f = told(v, k);
  sfx('click'); C.menu = null;
  await animate(() => TOOL_ANIM[k](v, o, f));
  if (cur() !== v) return;
  C.used = { ...C.used, [k]: true }; C.t += checkMinutes(G);
  C.log = (k === 'id' ? 'ID' : LABEL[k]) + ': ' + f + '.';
  if (k === 'hot' && o.hot) { sfx('caught'); C.line = fmt(v.hotLine || 'Whatever, man. {ask}. Last chance.', v); react('nervous'); }
  else if (k === 'id' && o.hot && (v.idLine || !v.hotLine)) { C.line = v.idLine || 'It’s… my cousin’s. Look, do you want it or not?'; react('annoyed'); }
  else if (o.lie && !v.exposed && CATCH[o.lie].includes(k) && Math.random() < 0.6) react('nervous'); // they know what you just saw
  else react(CHARS[v.who].expr);
  sync();
}
/** Name the lie. Right: the price collapses. Wrong: it costs patience and goodwill. */
function callOut(k) {
  const v = cur(); if (!v?.offer || busy || v.exposed || C.called?.includes(k)) return;
  const o = v.offer, j = judge(o, k, C.used); C.menu = null;
  if (j === 'right') {
    sfx('caught'); v.exposed = true; bump(G, 'caught');
    C.offer = Math.min(C.offer, round5(offerValue(o, 'real', G.prices) * 0.55)); C.floor = round5(C.offer * 0.8); C.deal = false; C.pat = Math.max(1, C.pat ?? 1);
    C.line = fmt(CONFESS[o.lie], v); const rep = catchRep(o.lie); G.rep += rep; C.log = 'You caught it: ' + LIE_NAME[o.lie] + '. The price drops to ' + money(C.offer) + '. Rep +' + rep + '.'; toast('Caught: ' + LIE_NAME[o.lie]); react(v.who === 'tarrow' ? 'nervous' : 'surprised');
    return sync();
  }
  if (j === 'wrong') (C.called ||= []).push(k); // a hunch can be tried again once a tool backs it up
  sfx('haggle');
  if (patience() <= 0) return stormOut('You accused them once too often. They packed up and left. Rep −1.');
  C.pat = patience() - 1; warm(G, v.who, -3); react('annoyed');
  C.line = j === 'noproof' ? 'Says who? Show me.' : ['Excuse me? Check again.', 'I don’t have to stand here for this.', 'That’s an insult.'][(C.called?.length || 0) % 3];
  C.log = j === 'noproof' ? 'You have a hunch but no proof. Use a tool that would show it.' : 'That isn’t it. They’re losing patience.'; sync();
}
function stormOut(log) { const v = cur(); G.rep -= 1; warm(G, v.who, -8); react('annoyed'); sfx('walk'); return next(log, 600); }
/** Ask where it's from: five minutes, and an answer that may or may not add up. */
function askStory() {
  const v = cur(); if (!v?.offer || busy || C.story) return;
  C.story = storyOf(v, seeded(G.day * 433 + C.qi * 71 + (G.seed || 0) % 7919)); C.t += 5; C.menu = null;
  C.line = C.story.line; C.log = C.story.vague ? 'Not much of an answer.' : 'That sounds like a real answer.'; sfx('page'); react(C.story.vague ? 'shifty' : 'neutral'); sync();
}
function addToStock(v, paid) {
  const o = v.offer, known = !!v.exposed, checked = Object.fromEntries(Object.keys(C.used).map((k) => [k, fact(o, k)]));
  const label = known ? offerLabel(o, 'real') : offerLabel(o, 'claim');
  const ref = {};
  if (o.kind === 'stone') {
    const st = { ...o.real, id: uid('s'), claimed: (known ? o.real : o.claim).kind, claimedText: offerLabel(o, known ? 'real' : 'claim'), checked, cost: paid, src: v.who, day: G.day, revealed: known || !o.lie };
    addStone(G, st); ref.stoneId = st.id;
  } else if (o.kind === 'metal') {
    const k = o.real.metal === 'brass' ? o.claim.metal : o.real.metal; // plated scrap sits in the safe as "gold" until the refiner says otherwise
    if (!(o.real.metal === 'brass' && known)) { G.metals[k] = Math.round(((G.metals[k] || 0) + o.real.grams) * 10) / 10; ref.metal = k; ref.grams = o.real.grams; }
  } else {
    const p = { id: uid('p'), designId: null, name: o.name, type: o.type, metal: o.real.metal === 'brass' ? o.claim.metal : o.real.metal, stoneKind: (known ? o.real : o.claim).stone?.kind || null,
      grade: 'Standard', chipped: false, value: resaleValue(known ? o : { ...o, real: o.claim }, G.prices), status: 'case', src: 'walk-in', model: o.model, tags: o.tags || [], scrap: { metal: o.real.metal, grams: o.real.grams, stone: o.real.stone ? Math.round(stoneValue(o.real.stone) * 0.6) : 0 } };
    G.pieces.push(p); ref.pieceId = p.id;
  }
  (v.type === 'dealer' ? C.today.supplies : C.today.walkins).push({ label, cost: paid, who: v.who });
  if (o.lie || o.hot) C.today.risky.push({ label: offerLabel(o, 'claim'), realLabel: offerLabel(o, 'real'), paid, who: v.who, lie: o.lie, hot: o.hot, knew: known || (o.hot && !!C.used.hot), seen: shown(o, C.used), real: offerValue(o, 'real', G.prices), ref });
}
function buy() {
  const v = cur(); if (!v?.offer || busy) return;
  if (G.cash < C.offer) { C.log = 'Not enough cash for that.'; return sync(); }
  G.cash -= C.offer; addToStock(v, C.offer); clientOf(G, v.who).sold += 1; warm(G, v.who, v.exposed ? 1 : 5); react('happy'); sfx('buy'); sfx('coins', { delay: 0.12 });
  const where = v.offer.kind === 'piece' ? 'Into the display case.' : v.offer.kind === 'stone' ? 'Into the stone box.' : 'Into the safe.';
  return next('Bought ' + shortLabel(v.offer) + ' for ' + money(C.offer) + '. ' + where, 500);
}
/** Make an offer (OFFERS[i] off the asking price). They take it, meet you part way, or take offence. */
function makeOffer(i) {
  const v = cur(); if (!v?.offer || busy || C.deal) return;
  C.floor ??= round5(C.offer * 0.75);
  const bid = round5(C.offer * (1 - OFFERS[i].off)), a = answerOffer(bid, C.offer, C.floor); C.menu = null;
  if (a.r === 'insulted' && patience() < 2) return stormOut('“' + money(bid) + '?!” They walked out. Rep −1.');
  C.pat = patience() - a.cost;
  if (a.r === 'deal') { C.offer = bid; C.deal = true; bump(G, 'haggles'); sfx('counter'); react('neutral'); C.line = ['Fine. ' + money(bid) + '. Shake on it.', 'You drive a hard bargain. ' + money(bid) + '.', money(bid) + '. Deal.'][C.qi % 3]; C.log = 'They’ll take ' + money(bid) + '.'; }
  else if (a.r === 'counter') { sfx('haggle'); const last = C.pat <= 0 || a.price >= C.offer; C.offer = a.price; C.deal = last; react(last ? 'annoyed' : 'nervous'); C.line = last ? money(a.price) + '. That’s my last word.' : money(bid) + '? No… ' + money(a.price) + '.'; C.log = last ? 'That’s as low as they’ll go.' : 'They came down to ' + money(a.price) + '. There may be more in it.'; }
  else { sfx('haggle'); react('annoyed'); C.line = money(bid) + '? Are you joking? It’s ' + money(C.offer) + '.'; C.log = 'Too low. That cost you a lot of their patience.'; if (C.pat <= 0) C.deal = true; }
  sync();
}
function pass() {
  const v = cur(); if (!v || busy) return;
  sfx('page');
  if (v.offer?.hot && C.used.hot) { G.rep += 2; bump(G, 'stolen'); warm(G, v.who, -10); react('annoyed'); return next('You called it in. The detective owes you one. Rep +2.', 500); }
  if (v.type === 'commission') { react('annoyed'); return next('You declined ' + CHARS[v.who].name + '’s commission.', 500); }
  if (v.type === 'pickup') return next(CHARS[v.who].name + ' will come back when it’s ready.', 300);
  if (v.type === 'buyer') { react(C.sub === 'none' ? 'neutral' : 'annoyed'); return next(CHARS[v.who].name + ' leaves' + (C.sub === 'none' ? '.' : ' without buying.'), 500); }
  return next('You passed on the ' + shortLabel(v.offer) + '.' + (shown(v.offer, C.used) ? ' Just as well: ' + LIE_NAME[v.offer.lie] + '.' : ''), 300);
}

// ---------- selling ----------
const quotes = (p) => QUOTES.map((f) => round5(p.value * f));
/** Everything that makes a buyer stretch: trust, fashion, good lighting, a big name, and what you've said about the piece. */
const stretch = (v, info) => payBonus(G, v.who) * trendMult(G, info.tags) * (has(G, 'lights') ? 1.04 : 1) * (rankOf(G) >= 6 ? 1.05 : 1) * (1 + 0.08 * (C.hype || 0));
const willPay = (v, info) => maxPay(v, info, G.rep, stretch(v, info));
function sellPiece(p, price, v, note, trust = 8) {
  p.status = 'sold'; p.soldFor = price; p.soldDay = G.day; delete p.featured; G.cash += price;
  bump(G, 'sold'); bump(G, 'earned', price);
  const c = warm(G, v.who, trust); c.bought += 1; c.spent += price; c.lastPiece = p.name;
  const got = (v.likes || []).find((t) => pieceInfo(p).tags.includes(t) && learn(G, v.who, t)); // what sold it goes in your book
  sfx('deal'); sfx('cash', { delay: 0.35 });
  C.today.sales.push({ label: p.name + ' to ' + CHARS[v.who].name, amount: price });
  return next(note + (got ? ' They love ' + got + ': noted in your book.' : ''), 1100);
}
function leaveBuyer(log, trust = -2) { const v = cur(); warm(G, v.who, trust); react('annoyed'); sfx('walk'); return next(log, 1000); }
function quote(i) {
  const v = cur(); const p = G.pieces.find((x) => x.id === C.pickId); if (!p || busy || v?.type !== 'buyer' || C.sub !== 'pick') return;
  const q = quotes(p)[i], mp = willPay(v, pieceInfo(p)), r = respond(q, mp);
  C.quote = q; C.menu = null;
  if (r.r === 'delighted') { C.line = 'Deal! Wrap it up, please!'; react('happy'); G.rep += 1; return sellPiece(p, q, v, 'Sold for ' + money(q) + '. They looked thrilled; you might have asked more. Rep +1.', 12); }
  if (r.r === 'accept') { C.line = 'Alright. Deal.'; react('happy'); return sellPiece(p, q, v, 'Sold the ' + p.name.toLowerCase() + ' for ' + money(q) + '.'); }
  if (r.r === 'counter') { sfx('counter'); C.sub = 'counter'; C.counterPrice = r.price; C.line = 'Hmm. ' + money(q) + '? Would you do ' + money(r.price) + '?'; react('nervous'); C.log = 'They want to haggle.'; return sync(); }
  if (patience() > 0) { C.pat = patience() - 1; C.line = money(q) + '?! You’ll have to do better than that.'; react('surprised'); C.log = 'Far too much. They’ll hear one more price.'; return sync(); }
  C.line = money(q) + '?! That’s way too much.'; return leaveBuyer(CHARS[v.who].name + ' walked out at ' + money(q) + '.', -4);
}
function acceptCounter() { const v = cur(), p = G.pieces.find((x) => x.id === C.pickId); if (!p || busy || C.sub !== 'counter') return; C.line = 'Thank you!'; react('happy'); return sellPiece(p, C.counterPrice, v, 'Sold for ' + money(C.counterPrice) + ' after a haggle.'); }
const middle = () => round5((C.quote + C.counterPrice) / 2);
function meetMiddle() {
  const v = cur(), p = G.pieces.find((x) => x.id === C.pickId); if (!p || busy || C.sub !== 'counter') return;
  const m = middle();
  if (m <= willPay(v, pieceInfo(p)) * 1.06) { C.line = 'Halfway? …All right. ' + money(m) + '.'; react('happy'); bump(G, 'haggles'); return sellPiece(p, m, v, 'You met in the middle: sold for ' + money(m) + '.', 6); }
  if (patience() > 0) { C.pat = patience() - 1; C.quote = m; react('nervous'); C.line = 'I can’t. ' + money(C.counterPrice) + ' is all I have.'; C.log = 'They mean it.'; return sync(); }
  C.line = 'We’re too far apart. Good day.'; return leaveBuyer(CHARS[v.who].name + ' left over the price.');
}
function holdFirm() {
  const v = cur(), p = G.pieces.find((x) => x.id === C.pickId); if (!p || busy || C.sub !== 'counter') return;
  if (C.quote <= willPay(v, pieceInfo(p)) * 1.1) { C.line = 'Ugh. Fine, ' + money(C.quote) + '.'; react('annoyed'); return sellPiece(p, C.quote, v, 'They caved: sold for ' + money(C.quote) + '.', 0); }
  C.line = 'Then no. Good day.'; return leaveBuyer(CHARS[v.who].name + ' wouldn’t go that high and left.');
}
/** Talk the piece up. Say something they care about and they'll stretch; say something they don't and they lose interest. */
const canPitch = () => C.sub === 'pick' && patience() > 0 && (C.said || []).length < 3;
function openPitch() { const p = G.pieces.find((x) => x.id === C.pickId); if (!p || !canPitch()) return; C.pitches ??= pitchesFor(pieceInfo(p), cur().likes || [], C.said); C.menu = C.pitches.length ? 'pitch' : null; if (!C.pitches.length) C.log = 'You’ve said all there is to say.'; sync(); }
function pitch(tag) {
  const v = cur(); if (busy || v?.type !== 'buyer' || !canPitch() || !C.pitches?.includes(tag)) return;
  C.said = [...(C.said || []), tag]; C.pitches = null; C.menu = null;
  if ((v.likes || []).includes(tag)) { C.hype = (C.hype || 0) + 1; const fresh = learn(G, v.who, tag); bump(G, 'pitches'); warm(G, v.who, 2); sfx('good', { vol: 0.5 }); react('happy'); C.line = ['Oh, yes. You noticed too.', 'That’s exactly it!', 'Now you’re talking.'][C.hype % 3]; C.log = 'They love ' + tag + '. They’ll pay a little more.' + (fresh ? ' Noted in your book.' : ''); }
  else { C.pat = patience() - 1; sfx('haggle'); react('neutral'); C.line = ['I suppose so.', 'Mm. If you say so.', 'That’s not really what I look for.'][C.said.length % 3]; C.log = C.pat > 0 ? 'That didn’t land.' : 'That didn’t land. Better name a price.'; }
  sync();
}
/** Bring another piece out of the case for a buyer. */
function showPiece(id) {
  const v = cur(), p = shownPieces().find((x) => x.id === id); if (!p || busy || v?.type !== 'buyer') return;
  closeCase(); (C.seen ||= []).push(id);
  const s = pieceScore(v, pieceInfo(p));
  if (s > 0) { Object.assign(C, { pickId: id, sub: 'pick', hype: 0, said: [], pitches: null, menu: null }); react('happy'); C.line = 'Oh! The ' + p.name.toLowerCase() + '. Let me see.'; C.log = 'They like it. What’s your price?'; }
  else {
    const dear = p.value > v.budget * 1.15 / 1.0, poor = v.minGrade && ['Rough', 'Standard'].includes(p.grade);
    if (patience() <= 0) { C.line = 'I should go. Thank you.'; return leaveBuyer(CHARS[v.who].name + ' had seen enough.', -1); }
    C.pat = patience() - 1; react('neutral'); C.line = dear ? 'Lovely, but that’s far more than I can spend.' : poor ? 'I only buy fine work.' : 'It’s nice. It’s just not me.'; C.log = 'Not for them.';
  }
  sync();
}
/** No match in the case: offer to make something. Trust and your name decide whether they take you up on it. */
const canOfferMake = () => { const v = cur(); return v?.type === 'buyer' && C.sub === 'none' && !C.askedMake && !openCommissions().some((c) => c.clientId === v.who); };
function offerMake() {
  const v = cur(); if (busy || !canOfferMake()) return;
  const r = seeded(G.day * 1733 + C.qi * 97 + (G.seed || 0) % 4999); C.askedMake = v.who + G.day + C.qi;
  if (r() > 0.45 + 0.12 * hearts(G, v.who) + (rankOf(G) >= 2 ? 0.15 : 0)) { C.askedMake = null; react('neutral'); C.line = 'Not today, thanks.'; warm(G, v.who, 1); return next(CHARS[v.who].name + ' would rather keep looking.', 900); }
  const L = v.likes || [], type = L.find((t) => PIECE_TYPES.includes(t)) || PIECE_TYPES[Math.floor(r() * 5)], stone = L.find((t) => GEMS[t]) || null, metal = L.includes('silver') ? 'silver925' : null;
  Object.assign(v, { type: 'commission', ctype: type, stone, metal, dueIn: 3 + Math.floor(r() * 2) }); C.askedMake = null; C.sub = null; C.pat = 1; react('happy');
  C.line = 'You’d make one just for me? ' + (type === 'earrings' ? 'Earrings' : 'A ' + type) + (stone ? ' with ' + GEMS[stone].name.toLowerCase() : metal ? ' in silver' : '') + '. I can spend ' + money(v.budget) + '.'; C.log = 'They want you to make one.'; sync();
}
// ---------- commissions ----------
const depositFor = (v) => round5(v.budget * (v.half ? 0.5 : depositRate(G)));
const TERMS = { time: 'Two more days', money: '15% more', half: 'Half up front' };
const canAskTerms = () => { const v = cur(); return v?.type === 'commission' && patience() > 0 && (v.asked || []).length < 2; };
/** Ask a client for better terms. Friends say yes more often; a second ask is harder. */
function askTerms(k) {
  const v = cur(); if (busy || !canAskTerms() || v.asked?.includes(k)) return;
  const n = (v.asked ||= []).push(k), r = seeded(G.day * 2203 + C.qi * 89 + k.length * 7 + (G.seed || 0) % 6007)(); C.menu = null;
  if (r < 0.55 + 0.09 * hearts(G, v.who) + (rankOf(G) >= 2 ? 0.1 : 0) - 0.25 * (n - 1)) {
    if (k === 'time') v.dueIn += 2; if (k === 'money') v.budget = round5(v.budget * 1.15); if (k === 'half') v.half = true;
    sfx('counter'); react('neutral'); C.line = { time: 'I can wait a little. ' + dayName(G.day + v.dueIn) + ', then.', money: money(v.budget) + ', then. Make it special.', half: 'Half now? All right, I trust you.' }[k]; C.log = 'They agreed: ' + TERMS[k].toLowerCase() + '.';
  } else { C.pat = 0; warm(G, v.who, -2); sfx('haggle'); react('annoyed'); C.line = { time: 'No, I need it by then.', money: money(v.budget) + ' is what I have.', half: 'I’d rather not. The usual deposit.' }[k]; C.log = 'They won’t move. Take it as it is, or decline.'; }
  sync();
}
function acceptCommission() {
  const v = cur(); if (v?.type !== 'commission' || busy) return;
  const deposit = depositFor(v);
  const c = { id: uid('c'), client: CHARS[v.who].name, clientId: v.who, brief: fmt(v.say, v), budget: v.budget, likes: v.likes || [], due: G.day + v.dueIn, type: v.ctype, stone: v.stone || null, metal: v.metal || null, minGrade: v.minGrade || null, deposit, status: 'open', taken: G.day, courier: !!v.courier };
  G.commissions.push(c); G.cash += deposit; G.rep += 1; warm(G, v.who, 4); sfx('commission'); sfx('coins', { delay: 0.3 });
  C.today.sales.push({ label: 'Deposit: ' + c.client + '’s ' + c.type, amount: deposit });
  C.line = 'Wonderful! Here’s a deposit.'; react('happy');
  return next('Commission taken: ' + c.type + (c.stone ? ' with ' + GEMS[c.stone].name.toLowerCase() : '') + ' for ' + c.client + ', due ' + dayName(c.due) + '. Deposit ' + money(deposit) + '.', 1000);
}
const deliveredLog = (r) => 'Delivered ' + r.c.client + '’s ' + r.c.type + (r.c.courier ? ' by courier' : '') + '. Collected ' + money(r.bal) + (r.tip ? ', with a ' + money(r.tip) + ' tip' : '') + (r.happy ? '. Rep +' + r.rep + '.' : '. They paid less: ' + r.notes.join(', ') + '.');
function handOver() {
  const v = cur(); if (v?.type !== 'pickup' || busy) return;
  const r = deliverOrder(G, v.commissionId); if (!r) return;
  sfx(r.happy ? 'deal' : 'buy'); sfx('cash', { delay: 0.35 });
  C.line = r.tip ? 'Oh, it’s better than I dreamed! Keep a little extra.' : r.happy ? 'It’s perfect. Thank you!' : r.p.chipped ? 'Hm. Is that a chip?' : 'Hm. It’s… less than I pictured.'; react(r.happy ? 'happy' : 'annoyed');
  return next(deliveredLog(r), 1100);
}

// Deliver a finished commission from the Orders list, without waiting for the client to come in.
function deliverFromList(id) {
  const v = cur();
  if (v?.type === 'pickup' && v.commissionId === id && !busy) return handOver();
  const r = deliverOrder(G, id); if (!r) return;
  if (C.queue) C.queue = C.queue.filter((q, i) => i <= C.qi || q.commissionId !== id); // they won't come in for it now
  sfx(r.happy ? 'deal' : 'buy'); sfx('cash', { delay: 0.35 });
  C.log = deliveredLog(r);
  save(G); refreshCase(); sync();
}

// ---------- the display case: what's out, what's featured, what goes back in the melt ----------
let caseOpen = null, breakId = null; // null | 'manage' | 'show' (picking a piece for the buyer at the counter)
const canBreak = (p) => (p.parts || p.scrap) && !G.commissions.some((c) => c.pieceId === p.id && c.status === 'open');
/** What taking a piece apart gives back, in words. Your own work returns its stones; a bought piece is melted and its old stone sold as scrap. */
function breakText(p) {
  if (p.parts) return round1(p.parts.grams * 0.95) + ' g ' + METALS[p.parts.metal].name.toLowerCase() + (p.parts.stones.length ? ' and ' + (p.parts.stones.length === 1 ? 'the stone' : p.parts.stones.length + ' lots of stones') : '');
  return 'about ' + round1(p.scrap.grams * 0.95) + ' g ' + METALS[p.metal].name.toLowerCase() + (p.scrap.stone ? ' and ' + money(p.scrap.stone) + ' for the stone' : '');
}
function breakPiece(id) {
  const p = casePieces().find((x) => x.id === id); if (!p || !canBreak(p)) return;
  if (breakId !== id) { breakId = id; sfx('click'); return sync(); } // ask once more
  breakId = null; G.pieces = G.pieces.filter((x) => x !== p);
  const m = p.parts || p.scrap, addMetal = (k, g) => { G.metals[k] = round1((G.metals[k] || 0) + g); };
  if (m.metal === 'brass') C.log = 'It went green in the crucible. Only plated brass.';
  else { C.log = 'Took the ' + p.name.toLowerCase() + ' apart: ' + breakText(p) + '.'; addMetal(m.metal, round1(m.grams * 0.95)); }
  (p.parts?.stones || []).forEach((st) => addStone(G, st)); if (p.scrap?.stone && m.metal !== 'brass') G.cash += p.scrap.stone;
  if (C.pickId === id) { C.pickId = null; C.sub = 'none'; }
  sfx('stamp'); refreshCase(); sync();
}
function featurePiece(id) { G.pieces.forEach((p) => { if (p.id === id && !p.featured) { p.featured = true; p.hidden = false; } else delete p.featured; }); sfx('click'); refreshCase(); sync(); }
function stowPiece(id) { const p = casePieces().find((x) => x.id === id); if (!p) return; p.hidden = !p.hidden; if (p.hidden) delete p.featured; sfx('click'); refreshCase(); sync(); }
function caseHTML() {
  const out = shownPieces(), back = casePieces().filter((p) => !out.includes(p)), pickMode = caseOpen === 'show', v = cur(), trend = trendOf(G);
  const row = (p) => {
    const i = pieceInfo(p), on = out.includes(p), hot = trend && i.tags.includes(trend.tag);
    const badges = (p.featured ? '<span class="ddg-badge cert">Featured</span>' : '') + (hot ? '<span class="ddg-badge rough">In fashion</span>' : '') + (p.chipped ? '<span class="ddg-badge loss">Chipped</span>' : '');
    const acts = pickMode ? (C.seen?.includes(p.id) || p.id === C.pickId ? '<span class="ddg-meta">They’ve seen it</span>' : `<button type="button" data-act="showthis" data-id="${p.id}">Show this</button>`)
      : (on ? `<button type="button" data-act="feature" data-id="${p.id}">${p.featured ? 'Stop featuring' : 'Feature'}</button>` : '') + `<button type="button" data-act="stow" data-id="${p.id}">${p.hidden ? 'Put out' : on ? 'Put away' : 'Keep back'}</button>` + (canBreak(p) ? `<button type="button" class="${breakId === p.id ? 'loss' : ''}" data-act="break" data-id="${p.id}">${breakId === p.id ? 'Sure?' : 'Take apart'}</button>` : '');
    return `<div class="ddg-row"><div class="grow"><div class="ddg-nm">${esc(p.name)}${badges}</div><div class="ddg-meta">${esc(p.grade)} · ${money(p.value)} · ${esc(i.tags.join(', '))}</div>${breakId === p.id ? `<div class="ddg-meta">You’d get back ${esc(breakText(p))}.</div>` : ''}</div><div class="ddg-acts">${acts}</div></div>`;
  };
  return `<div class="ls-hd"><h2>${pickMode ? 'Show ' + esc(CHARS[v.who].name) + ' something' : 'The display case'}</h2><button type="button" class="ls-x" data-act="closecase" aria-label="Close">${icon('close')}</button></div>`
    + `<div class="ls-note">${pickMode ? 'Likes ' + esc(tastes(G, v.who, v.likes || []).open.join(', ')) + '. Spends about ' + money(v.budget) + '. A piece that isn’t for them costs patience.' : out.length + ' of ' + displaySlots(G) + ' places filled. Buyers look at your featured piece first' + (has(G, 'window') ? ', and it draws one more person in' : '') + '.'}</div>`
    + (out.map(row).join('') || '<div class="ddg-empty">Nothing on display. Make something at the bench, or buy a walk-in’s piece.</div>')
    + (!pickMode && back.length ? `<div class="ddg-sec">In the back room</div>${back.map(row).join('')}` : '');
}
function openCase(mode = 'manage') { if (busy || termOpen || !C) return; closeLease(); caseOpen = mode; breakId = null; sfx('page'); $('casebook').classList.add('on'); sync(); $('casebook').scrollTop = 0; }
function closeCase() { if (!caseOpen) return; caseOpen = null; breakId = null; $('casebook').classList.remove('on'); }

// ---------- evening ----------
function closeDay() {
  const T = C.today, losses = [], notes = [];
  for (const r of T.risky) {
    if (r.hot) {
      if (r.ref.stoneId) { G.stones = G.stones.filter((s) => s.id !== r.ref.stoneId); G.listings = (G.listings || []).filter((l) => l.stone?.id !== r.ref.stoneId); }
      if (r.ref.pieceId) G.pieces = G.pieces.filter((p) => p.id !== r.ref.pieceId || p.status === 'sold');
      const pen = r.knew ? 8 : 4; G.rep -= pen;
      losses.push({ label: r.label, amount: r.paid, note: 'A detective came by: stolen goods. Seized, no refund. Rep −' + pen + (r.knew ? ' (the hot sheet had it).' : '.') });
    } else if (r.lie && !r.knew) {
      const loss = Math.max(0, r.paid - r.real);
      if (r.ref.stoneId) { const s = G.stones.find((x) => x.id === r.ref.stoneId) || (G.listings || []).find((l) => l.stone?.id === r.ref.stoneId)?.stone; if (s) { s.revealed = true; s.checked = { ...s.checked, lab: LIE_NAME[r.lie] }; } }
      if (r.ref.metal && r.lie === 'plated') {
        let short = r.ref.grams - (G.metals[r.ref.metal] || 0); // brass you already listed comes off the listing too
        G.metals[r.ref.metal] = Math.max(0, Math.round(((G.metals[r.ref.metal] || 0) - r.ref.grams) * 10) / 10);
        for (const l of G.listings || []) if (short > 0 && l.kind === 'metal' && l.metal === r.ref.metal) { const cut = Math.min(short, l.grams); l.ask = Math.round(l.ask * (1 - cut / l.grams)); l.grams = round1(l.grams - cut); l.label = l.grams + ' g ' + METALS[l.metal].name.toLowerCase(); short -= cut; }
        G.listings = (G.listings || []).filter((l) => l.kind !== 'metal' || l.grams >= 0.1);
      }
      if (r.ref.pieceId) { const p = G.pieces.find((x) => x.id === r.ref.pieceId); if (p && p.status !== 'sold') { if (r.lie === 'plated') G.pieces = G.pieces.filter((x) => x !== p); else { p.value = round5(r.real * 1.5 + 60); p.stoneKind = 'cz'; p.name += ' (CZ)'; } } }
      losses.push({ label: r.label, amount: loss, note: (r.seen ? 'Your own tools showed it, and you didn’t call it out: ' : 'Lab report: ') + LIE_NAME[r.lie] + '. Really ' + r.realLabel + ', worth ' + money(r.real) + '.' });
    }
  }
  for (const c of openCommissions()) if (c.due <= G.day) {
    if (!c.grace && hearts(G, c.clientId) >= 3) { c.grace = true; c.due = G.day + 1; notes.push(c.client + ' trusts you: one more day for the ' + c.type + ', and no more.'); continue; }
    c.status = 'expired'; G.rep -= 3; warm(G, c.clientId, -12); G.pieces.forEach((p) => { if (p.commissionId === c.id && p.status !== 'sold') { p.status = 'case'; delete p.commissionId; } }); notes.push(c.client + '’s ' + c.type + ' was due today and isn’t ready. They cancelled. Rep −3.');
  }
  settleListings(T, notes);
  const rent = rentFor(G); G.cash -= rent;
  const sales = T.sales.reduce((a, s) => a + s.amount, 0), lost = losses.reduce((a, l) => a + l.amount, 0);
  C.evening = { losses, notes, rent, sales, lost, spent: [...T.supplies, ...T.walkins].reduce((a, s) => a + s.cost, 0), profit: sales - rent - lost, cashEnd: G.cash, rep: G.rep - T.repStart };
  G.history = [...(G.history || []).filter((x) => x.day !== G.day), { day: G.day, profit: C.evening.profit }].slice(-7);
}
/** The last seven days' profit, as bars on the ledger page. */
function weekHTML() {
  const H7 = G.history || []; if (H7.length < 2) return '';
  const top = Math.max(1, ...H7.map((x) => Math.abs(x.profit)));
  return `<div class="sec">This week</div><div class="week">${H7.map((x) => `<div class="${x.profit < 0 ? 'neg' : ''}${x.day === G.day ? ' now' : ''}"><span>${x.profit < 0 ? '−' : ''}$${Math.abs(x.profit) >= 1000 ? (Math.abs(x.profit) / 1000).toFixed(1) + 'k' : Math.round(Math.abs(x.profit))}</span><i style="height:${Math.max(3, Math.round(52 * Math.abs(x.profit) / top))}px"></i><b>${dayName(x.day).slice(0, 3)}</b></div>`).join('')}</div>`;
}
/** What to think about tonight: orders coming due, rank and the nearest goals. */
function tomorrowHTML() {
  const due = openCommissions().filter((c) => c.due <= G.day + 2).map((c) => esc(c.client) + '’s ' + c.type + (c.due <= G.day + 1 ? ' is due tomorrow' : ' is due ' + dayName(c.due))), p = rankProgress(G), g = goalsNext(G, 2), t = trendOf(G, G.day + 1);
  return `<div class="sec">Looking ahead</div><div class="note">${due.length ? due.join('. ') + '. ' : 'No orders due in the next two days. '}${t ? 'In fashion tomorrow: ' + t.name.toLowerCase() + '. ' : ''}${p.next ? p.left + ' more reputation to become “' + p.next.name + '”. ' : ''}${g.map((x) => x.g.title + ': ' + x.have.toLocaleString() + ' of ' + x.need.toLocaleString()).join('. ')}${g.length ? '.' : ''}</div>`;
}
function ledgerHTML() {
  const E = C.evening, T = C.today, sec = (t) => `<div class="sec">${t}</div>`;
  const row = (l, a, col, note = '') => `<div class="row"><div><div>${l}</div>${note ? `<div class="note" style="color:${col}">${note}</div>` : ''}</div><div style="color:${col}">${a}</div></div>`;
  const none = (t) => `<div class="note">${t}</div>`;
  return `<h2>${dayName(G.day)} ledger · day ${G.day}</h2>`
    + sec('Sales') + (T.sales.map((s) => row(s.label, '+' + money(s.amount), '#1e5a3e')).join('') || none('No sales today.'))
    + sec('Supplies bought (into stock)') + (T.supplies.map((s) => row(s.label + ' · ' + (s.who === 'terminal' ? 'terminal' : CHARS[s.who].name), '−' + money(s.cost), '#5a4a40')).join('') || none('Nothing bought.'))
    + (T.walkins.length ? sec('Bought from walk-ins') + T.walkins.map((s) => row(s.label + ' · ' + CHARS[s.who].name, '−' + money(s.cost), '#5a4a40')).join('') : '')
    + sec('Losses') + (E.losses.map((l) => row(l.label, '−' + money(l.amount), '#8e2a1a', l.note)).join('') || none('No losses. Every buy checked out.'))
    + E.notes.map((n) => none('<span style="color:#8e2a1a">' + n + '</span>')).join('')
    + row('Rent & bills', '−' + money(E.rent), '#8e2a1a')
    + `<div class="total"><span>Profit (sales − rent − losses)</span><b style="color:${E.profit >= 0 ? '#1e5a3e' : '#8e2a1a'}">${E.profit >= 0 ? '+' : ''}${money(E.profit)}</b></div>`
    + weekHTML() + tomorrowHTML()
    + `<div class="note">Cash ${money(T.cashStart)} → ${money(E.cashEnd)} · spent ${money(E.spent)} on stock · rep ${E.rep >= 0 ? '+' : ''}${E.rep}</div>`
    + `<div class="ledger-btns"><button type="button" data-act="nextday" class="go">Next day</button>${goalsReady(G).length ? `<button type="button" data-act="goals">Collect rewards (${goalsReady(G).length})</button>` : ''}<button type="button" data-act="lease">Bigger shops</button><button type="button" data-act="bench">Go to the workbench</button><button type="button" data-act="menu">Main menu</button></div>`;
}
async function nextDay() {
  if (C.phase !== 'evening') return;
  sfx('newday', { duck: true }); G.day += 1; driftPrices(G); saltVisitors(); openMarket(G); startDay();
  const v = cur(); await paintCustomer(v?.who); buildPiece(v); refreshCase(); fadeTo = 1; sync();
}
/** Menu "End the day": the rest of today's visitors go home and the ledger opens; on the ledger it starts the next day. */
async function endDayOrNext() {
  if (busy) return;
  closeCase();
  if (termOpen) await closeTerminal();
  if (C.phase === 'evening') return nextDay();
  fadeTo = 0; await new Promise((r) => setTimeout(r, 300));
  sfx('dayend', { duck: true }); C.phase = 'evening'; C.t = Math.max(C.t, H(18)); C.log = 'You closed up early.'; closeDay();
  await paintCustomer(null); buildPiece(null); refreshCase(); fadeTo = 1; sync();
}
async function restartDay() {
  if (termOpen) closeTerminal();
  if (C?.snapshot) { G = JSON.parse(C.snapshot); }
  closeLease(); closeCase(); applyShopLook(); startDay(); const v = cur(); await paintCustomer(v?.who); buildPiece(v); refreshCase(); fadeTo = 1; sync();
}
async function newGame() { if (termOpen) closeTerminal(); closeLease(); closeCase(); G = reset(); applyShopLook(); startDay(); const v = cur(); await paintCustomer(v?.who); buildPiece(v); refreshCase(); fadeTo = 1; sync(); }

// ---------- supplier terminal ----------
let termTab = 'bullion', camMoving = false;
let crtView = null;
function computeCrtView() {
  crt.updateMatrixWorld(true);
  const c = new THREE.Vector3(), q = new THREE.Quaternion(); crtScreen.getWorldPosition(c); crtScreen.getWorldQuaternion(q);
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  return { look: c.clone(), pos: c.clone().addScaledVector(n, 0.36) };
}
async function openTerminal() {
  if (!usable('crt')) return;
  sfx('key'); termOpen = true; camMoving = true; C.termMsg = (stoneSale(G) < 1 ? 'STONES 10% OFF TODAY. ' : '') + (trendOf(G) ? 'IN DEMAND: ' + trendOf(G).name.toUpperCase() + '. ' : 'READY. ') + '25G ORDERS 3% OFF.'; sync();
  crtView ??= computeCrtView(); await camTo(crtView, 0.9); camMoving = false; sync();
}
async function closeTerminal() { if (!termOpen) return; sfx('key'); termOpen = false; camMoving = true; $('term').classList.remove('on'); sync(); await camTo(BASE, 0.8); camMoving = false; sync(); }
const fmtP = (p) => '$' + (p < 10 ? p.toFixed(2) : p.toFixed(2));
function termHTML() {
  const pad = (s, n) => String(s).padEnd(n).slice(0, n), padL = (s, n) => String(s).padStart(n).slice(-n);
  let body = '';
  if (termTab === 'bullion') {
    body = `<div class="th">${pad('METAL', 18)}${padL('$/G', 7)}${padL('CHG', 7)}${padL('STOCK', 9)}</div>` + Object.entries(METALS).map(([k, m]) => {
      const p = G.prices[k], q = G.prevPrices?.[k] ?? p, ch = q ? ((p - q) / q) * 100 : 0;
      const btns = [5, 10, 25].map((g) => `<button data-act="metal" data-k="${k}" data-g="${g}" title="${money(bulkPrice(g, p))}${g >= 25 ? ', 3% off' : ''}">+${g}g</button>`).join('');
      return `<div class="tr"><span>${pad(m.name.toUpperCase(), 18)}${padL(fmtP(p), 7)}<i class="${ch >= 0 ? 'up' : 'dn'}">${padL((ch >= 0 ? '▲' : '▼') + Math.abs(ch).toFixed(1) + '%', 7)}</i>${padL((G.metals[k] || 0).toFixed(1) + 'g', 9)}</span><span class="b">${btns}</span></div>`;
    }).join('');
  } else if (termTab === 'sell') {
    body = sellHTML(pad, padL);
  } else if (termTab === 'market') {
    const n = newsOf(G), t = trendOf(G), crowd = crowdOf(G), wrap = (s, w = 62) => s.split(' ').reduce((L, x) => { const l = L[L.length - 1]; if ((l + ' ' + x).length > w) L.push(x); else L[L.length - 1] = l ? l + ' ' + x : x; return L; }, ['']).map((l) => '<div>  ' + esc(l.toUpperCase()) + '</div>').join('');
    body = `<div class="th">TODAY’S WIRE</div>${wrap(n.head + '. ' + n.text)}<div class="th">IN DEMAND</div>${wrap(t ? t.name + '. ' + t.why + ' Buyers pay 15% more. ' + (t.left === 1 ? 'Last day.' : t.left + ' days left.') : 'No clear trend yet. Check back on day 4.')}`
      + `<div class="th">FOOT TRAFFIC</div>${wrap((crowd.buyers > 0 ? 'More shoppers than usual this afternoon.' : crowd.buyers < 0 ? 'Fewer shoppers than usual this afternoon.' : 'A normal afternoon.') + (crowd.spend > 1 ? ' They have money to spend.' : ''))}`
      + `<div class="th">METAL PRICES AGAINST THE USUAL</div>` + Object.entries(METALS).map(([k, m]) => { const d = (G.prices[k] / m.perGram - 1) * 100; return `<div class="tr"><span>  ${pad(m.name.toUpperCase(), 18)}${pad(spark(G, k), 11)}<i class="${d > 0 ? 'dn' : 'up'}">${padL((d >= 0 ? '+' : '') + d.toFixed(1) + '%', 8)}</i>${d < -5 ? '  GOOD TIME TO BUY' : d > 5 ? '  GOOD TIME TO SELL' : ''}</span></div>`; }).join('');
  } else {
    body = `<div class="th">${pad('#', 3)}${pad('CERTIFIED LOOSE STONE', 34)}${pad('CERT', 10)}${padL('PRICE', 8)}</div>` + C.catalogue.map((s, i) =>
      `<div class="tr"><span>${pad(i + 1, 3)}${pad(describeStone(s).toUpperCase(), 34)}${pad(s.cert, 10)}${padL(money(s.price), 8)}</span><span class="b">${s.sold ? '<em>SOLD</em>' : `<button data-act="stone" data-i="${i}">BUY</button>`}</span></div>`).join('');
  }
  return `<div class="hd"><span>DIAMOND DISTRICT SUPPLY NET v2.1</span><span>${dayName(G.day).slice(0, 3).toUpperCase()} DAY ${G.day} · ${clockText(C.t)} · CASH ${money(G.cash)}</span></div>
    <div class="tabs"><button data-act="tab" data-t="bullion" class="${termTab === 'bullion' ? 'on' : ''}">[1] BULLION</button><button data-act="tab" data-t="stones" class="${termTab === 'stones' ? 'on' : ''}">[2] STONES</button><button data-act="tab" data-t="sell" class="${termTab === 'sell' ? 'on' : ''}">[3] SELL${(G.listings || []).length ? ' (' + G.listings.length + ')' : ''}</button><button data-act="tab" data-t="market" class="${termTab === 'market' ? 'on' : ''}">[4] MARKET</button><button data-act="exit">[ESC] LOG OFF</button></div>
    <div class="bd">${body}</div><div class="msg">&gt; ${C.termMsg}<span class="cur">█</span></div>`;
}
function orderTime() { if (C.phase === 'morning') C.t = Math.min(C.t + 5, PHASE_END.morning - 5); }
function buyMetal(k, g) {
  const cost = bulkPrice(g, G.prices[k]);
  if (G.cash < cost) { C.termMsg = 'ORDER REJECTED: INSUFFICIENT FUNDS.'; return sync(); }
  G.cash -= cost; G.metals[k] = Math.round(((G.metals[k] || 0) + g) * 10) / 10; orderTime(); sfx('order'); sfx('coins', { delay: 0.15, vol: 0.6 });
  C.today.supplies.push({ label: g + ' g ' + METALS[k].name.toLowerCase(), cost, who: 'terminal' });
  C.termMsg = `ORDER OK: ${g} G ${METALS[k].name.toUpperCase()} · ${money(cost)} · COURIER DELIVERED.`; C.log = 'Ordered ' + g + ' g of ' + METALS[k].name.toLowerCase() + ' for ' + money(cost) + '.'; sync();
}
function buyStone(i) {
  const s = C.catalogue[i]; if (!s || s.sold) return;
  if (G.cash < s.price) { C.termMsg = 'ORDER REJECTED: INSUFFICIENT FUNDS.'; return sync(); }
  G.cash -= s.price; s.sold = true; orderTime(); sfx('order'); sfx('coins', { delay: 0.15, vol: 0.6 });
  const { cert, price, sold, ...st } = s;
  addStone(G, { ...st, id: uid(st.melee ? 'm' : 's'), claimed: st.kind, claimedText: describeStone(st), checked: { cert }, cost: price, src: 'terminal', day: G.day, revealed: true });
  C.today.supplies.push({ label: describeStone(st), cost: price, who: 'terminal' });
  C.termMsg = `ORDER OK: ${describeStone(st).toUpperCase()} · CERT ${cert} · ${money(price)}.`; C.log = 'Ordered a certified ' + describeStone(st) + ' for ' + money(price) + '.'; sync();
}
// ---------- selling raw stock on the terminal ----------
// Spare metal and loose stones can be listed on SUPPLY NET at a chosen price. A listing leaves stock at once;
// buyers settle at closing time (closeDay). The cheaper the ask against the market, the likelier it sells.
// Unsold listings stay up for the next day and can be pulled back into stock at any time.
// Stone fields this respects: `uncut: true` (rough: can't be listed) and `cert` (lab-certified: shown with ★; stoneValue prices it).
const SELL_TIERS = { quick: { name: 'QUICK', f: 0.85 }, fair: { name: 'FAIR', f: 1.0 }, high: { name: 'HIGH', f: 1.2 } };
const SELL_FEE = 0.05; // SUPPLY NET's cut of each sale
let sellTier = 'fair';
const round1 = (x) => Math.round(x * 10) / 10;
const designStoneIds = () => new Set((G.designs || []).flatMap((d) => Object.values(d.stones || {}).flat()));
/** What the player thinks a stone is worth (an unchecked fake is valued as what the seller claimed it was). */
function believedStoneValue(st) { const k = believedKind(st); return stoneValue(k && k !== st.kind ? { ...st, kind: k } : st); }
const stoneLine = (st) => (st.claimedText && !st.revealed ? st.claimedText : describeStone(st));
/** Today's market value of a listing (what a fair buyer would pay for it right now). */
const listingMarket = (l) => (l.kind === 'metal' ? l.grams * (G.prices[l.metal] ?? METALS[l.metal].perGram) : believedStoneValue(l.stone));
/** Chance a listing sells tonight: always at a quick price, about 2 in 3 at market, rarely when greedy. */
const sellChance = (ask, market) => Math.max(0.05, Math.min(1, 1 - (ask / Math.max(1, market) - 0.85) * 2.2));
function sellHTML(pad, padL) {
  const used = designStoneIds(), f = SELL_TIERS[sellTier].f;
  const tiers = Object.entries(SELL_TIERS).map(([k, t]) => `<button data-act="tier" data-t="${k}" class="${k === sellTier ? 'on' : ''}">${t.name} ${Math.round(t.f * 100)}%</button>`).join('');
  let out = `<div class="tr"><span>ASK PRICE (${Math.round(SELL_FEE * 100)}% FEE)</span><span class="b">${tiers}</span></div>`;
  out += `<div class="th">${pad('METAL IN SAFE', 26)}${padL('HAVE', 8)}${padL('ASK/G', 9)}</div>`;
  const metals = Object.entries(G.metals || {}).filter(([, g]) => g >= 0.1);
  out += metals.map(([k, g]) => {
    const p = G.prices[k] * f, lots = [5, 10].filter((n) => n < g).map((n) => `<button data-act="list" data-k="${k}" data-g="${n}" title="${money(n * p)}">${n}g</button>`).join('');
    return `<div class="tr"><span>${pad(METALS[k].name.toUpperCase(), 26)}${padL(g.toFixed(1) + 'g', 8)}${padL(fmtP(p), 9)}</span><span class="b">${lots}<button data-act="list" data-k="${k}" data-g="${g}" title="${money(g * p)}">ALL</button></span></div>`;
  }).join('') || '<div class="tr"><span>  NO METAL IN STOCK.</span></div>';
  out += `<div class="th">${pad('LOOSE STONE', 35)}${padL('ASK', 8)}</div>`;
  out += G.stones.map((st) => {
    const ask = Math.round(believedStoneValue(st) * f), why = st.uncut ? 'UNCUT' : st.away ? (st.away.type === 'cert' ? 'AT THE LAB' : 'AT THE CUTTER') : used.has(st.id) ? 'IN A DESIGN' : '';
    return `<div class="tr"><span>${pad((st.cert ? '★ ' : '') + stoneLine(st).toUpperCase(), 35)}${padL(money(ask), 8)}</span><span class="b">${why ? `<em>${why}</em>` : `<button data-act="list" data-s="${st.id}">LIST</button>`}</span></div>`;
  }).join('') || '<div class="tr"><span>  NO LOOSE STONES.</span></div>';
  const L = G.listings || [];
  out += `<div class="th">${pad('YOUR LISTINGS', 35)}${padL('ASK', 8)}${padL('ODDS', 6)}</div>`;
  out += L.map((l) => `<div class="tr"><span>${pad(l.label.toUpperCase(), 35)}${padL(money(l.ask), 8)}${padL(Math.round(sellChance(l.ask, listingMarket(l)) * 100) + '%', 6)}</span><span class="b"><button data-act="unlist" data-id="${l.id}">PULL</button></span></div>`).join('')
    || '<div class="tr"><span>  NOTHING LISTED.</span></div>';
  return out;
}
function listStock({ k, g, s }) {
  if (!C || C.phase === 'evening') return;
  G.listings ??= [];
  const f = SELL_TIERS[sellTier].f;
  let l;
  if (k) {
    g = round1(Math.min(+g, G.metals[k] || 0)); if (g < 0.1) return;
    G.metals[k] = round1((G.metals[k] || 0) - g);
    l = { id: uid('l'), kind: 'metal', metal: k, grams: g, ask: Math.round(g * G.prices[k] * f), label: g + ' g ' + METALS[k].name.toLowerCase(), day: G.day };
  } else {
    if (designStoneIds().has(s)) { C.termMsg = 'THAT STONE IS IN A DESIGN. TAKE IT OUT IN THE STUDIO FIRST.'; return sync(); }
    const i = G.stones.findIndex((x) => x.id === s); if (i < 0) return;
    if (G.stones[i].uncut) { C.termMsg = 'ROUGH STONES CAN’T BE LISTED. HAVE IT CUT FIRST.'; return sync(); }
    if (G.stones[i].away) { C.termMsg = 'THAT STONE IS OUT AT THE CUTTER OR THE LAB.'; return sync(); }
    const [st] = G.stones.splice(i, 1);
    l = { id: uid('l'), kind: 'stone', stone: st, ask: Math.round(believedStoneValue(st) * f), label: stoneLine(st), day: G.day };
  }
  G.listings.push(l); orderTime(); sfx('order');
  C.termMsg = `LISTED: ${l.label.toUpperCase()} AT ${money(l.ask)}. ${Math.round(sellChance(l.ask, listingMarket(l)) * 100)}% CHANCE IT SELLS TONIGHT.`;
  C.log = 'Listed ' + l.label + ' for ' + money(l.ask) + ' on the terminal.'; save_(); sync();
}
function unlist(id) {
  const i = (G.listings || []).findIndex((x) => x.id === id); if (i < 0) return;
  const [l] = G.listings.splice(i, 1); sfx('key');
  if (l.kind === 'metal') G.metals[l.metal] = round1((G.metals[l.metal] || 0) + l.grams); else addStone(G, l.stone);
  C.termMsg = `LISTING PULLED: ${l.label.toUpperCase()} IS BACK IN STOCK.`; save_(); sync();
}
/** Closing time: buyers take some listings. A buyer's lab catches a fake stone and sends it back. */
function settleListings(T, notes) {
  const keep = [];
  for (const l of G.listings || []) {
    const r = seeded(G.day * 104729 + [...l.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 100003)();
    if (r >= sellChance(l.ask, listingMarket(l))) { keep.push(l); continue; }
    if (l.kind === 'stone' && believedKind(l.stone) !== l.stone.kind) {
      const st = l.stone; st.revealed = true; st.checked = { ...st.checked, lab: GEMS[st.kind].name }; G.stones.push(st);
      notes.push('A buyer’s lab sent back the ' + l.label + ': it’s really ' + GEMS[st.kind].name.toLowerCase() + '. It’s back in your stone box.');
      continue;
    }
    const net = Math.round(l.ask * (1 - SELL_FEE)); G.cash += net;
    T.sales.push({ label: 'Online: ' + l.label + ' (after ' + Math.round(SELL_FEE * 100) + '% fee)', amount: net });
  }
  G.listings = keep;
  if (keep.length) notes.push(keep.length + (keep.length === 1 ? ' listing is' : ' listings are') + ' still up on the terminal. Lower the price if you need the cash.');
}
function placeTerminal() { // lay the HTML terminal exactly over the CRT glass once the camera has arrived
  const el = $('term');
  if (!termOpen || camMoving) { el.classList.remove('on'); return; }
  const pts = [[-0.15, -0.1125], [0.15, -0.1125], [-0.15, 0.1125], [0.15, 0.1125]].map(([x, y]) => crtScreen.localToWorld(new THREE.Vector3(x, y, 0.006)).project(camera));
  const xs = pts.map((p) => (p.x + 1) / 2 * innerWidth), ys = pts.map((p) => (1 - p.y) / 2 * innerHeight);
  Object.assign(el.style, { left: Math.min(...xs) + 'px', top: Math.min(...ys) + 'px', width: Math.max(...xs) - Math.min(...xs) + 'px', height: Math.max(...ys) - Math.min(...ys) + 'px' });
  el.style.fontSize = (Math.max(...xs) - Math.min(...xs)) / 31 + 'px';
  if (!el.classList.contains('on')) { el.classList.add('on'); el.innerHTML = termHTML(); }
}

// ---------- moving to a bigger shop (shared/shop.js) ----------
// The "For lease" flyer on the corkboard (and the ledger's Bigger shops button) opens the listings. You can sign at
// midday or after closing, when nobody is at the window; the new shop is ready straight away.
let leaseOpen = false;
const canSignNow = () => C && (C.phase === 'midday' || C.phase === 'evening');
/** A little drawing of each location's shopfront for the lease cards: a stand, then ever grander stores. */
function facade(i) {
  const [wall, trim, awn, w, floors] = [['#8c4f3c', '#4a2c1b', '#96283a', 62, 0], ['#d9c7a4', '#2e5a44', '#2e5a44', 84, 1], ['#4d5a66', '#143229', '#b98d3c', 104, 2], ['#e6dabf', '#b98d3c', '#1b1a22', 124, 3]][i];
  const x = (132 - w) / 2, top = 74 - 18 * floors, n = Math.max(1, Math.round(w / 30)), bays = [...Array(n)].map((_, k) => x + 5 + k * (w - 10) / n), bw = (w - 10) / n - 3;
  return `<svg viewBox="0 0 132 118" aria-hidden="true"><rect width="132" height="118" fill="#cfe0da"/><path d="M0 60h18V34h16v26h64V26h18v34h16v58H0z" fill="#a9c4bc"/><rect y="108" width="132" height="10" fill="#8d8478"/>`
    + `<rect x="${x}" y="${top}" width="${w}" height="${108 - top}" fill="${wall}"/><rect x="${x - 3}" y="${top - 4}" width="${w + 6}" height="5" fill="${trim}"/>`
    + [...Array(floors)].map((_, f) => bays.map((bx) => `<rect x="${bx + 3}" y="${top + 5 + f * 17}" width="${bw - 5}" height="10" fill="#ffe3a4"/>`).join('')).join('')
    + `<rect x="${x}" y="78" width="${w}" height="30" fill="${trim}"/>` + bays.map((bx, k) => `<rect x="${bx + 1}" y="86" width="${bw}" height="${k === Math.floor(n / 2) && i ? 22 : 15}" fill="${k === Math.floor(n / 2) && i ? '#7a4a2c' : '#fff0c4'}"/>`).join('')
    + `<path d="M${x - 2} 74h${w + 4}l3 10H${x - 5}z" fill="${awn}"/><path d="M${66 - 5} ${76}l5-3 5 3-5 6z" fill="#f0d08a"/></svg>`;
}
function leaseHTML() {
  const t = shopTier(G);
  const cards = LOCATIONS.map((L, i) => {
    const chk = leaseCheck(G, i), here = i === t, past = i < t;
    const who = L.newCustomers.map((w) => `<b>${esc(CHARS[w].name)}</b>, ${CUSTOMER_BLURB[w]}`).join('; ');
    const btn = here ? '<span class="ls-here">You are here</span>' : past ? '<span class="ls-past">Outgrown</span>'
      : chk.ok && canSignNow() ? `<button type="button" data-act="sign" data-i="${i}">Sign the lease · ${money(L.cost)}</button>`
      : `<span class="ls-lock">${chk.ok ? 'Sign at midday or after closing.' : chk.why}</span>`;
    return `<div class="ls-card t${i}${here ? ' here' : ''}"><div class="ls-pic">${facade(i)}</div><div><div class="ls-top"><div><div class="ls-name">${L.name}</div><div class="ls-street">${L.street}</div></div>`
      + `<div class="ls-cost">${i ? money(L.cost) + ' to move in' : ''}${L.rep ? '<br>rep ' + L.rep + '+' : ''}</div></div>`
      + `<div class="ls-blurb">${L.blurb}</div>`
      + `<div class="ls-stats"><span>Shows <b>${L.slots}</b> pieces</span><span>Rent <b>${money(L.rent)}</b>/night</span></div>`
      + (who ? `<div class="ls-who">New customers: ${who}.</div>` : '')
      + `<div class="ls-act">${btn}</div></div></div>`;
  }).join('');
  return `<div class="ls-hd"><h2>Shops for lease</h2><button type="button" class="ls-x" data-act="closelease" aria-label="Close">${icon('close')}</button></div>`
    + `<div class="ls-note">Cash ${money(G.cash)} · Rep ${G.rep} · ${casePieces().length} pieces in stock for the case</div>` + cards;
}
function openLease() { if (busy || termOpen) return; closeCase(); sfx('page'); leaseOpen = true; $('lease').innerHTML = leaseHTML(); $('lease').classList.add('on'); sync(); }
function closeLease() { if (!leaseOpen) return; leaseOpen = false; $('lease').classList.remove('on'); if (C) sync(); }
function signLease(i) {
  if (!canSignNow() || busy) return;
  const L = moveShop(G, i); if (!L) return;
  sfx('cash'); sfx('stamp', { delay: 0.15 });
  applyShopLook(); refreshCase();
  C.log = 'Welcome to the ' + L.name + ' on ' + L.street + '! The display holds ' + L.slots + ' pieces now. Rent is ' + money(L.rent) + ' a night.';
  toast('Moved to ' + L.street + '!');
  closeLease(); save_(); sync();
}

// ---------- tutorial: tips as each part of the day comes up for the first time ----------
const tutV = new THREE.Vector3(), tutBox = new THREE.Box3(), tutCentre = {};
/** Screen point at the middle of a clickable prop (crt, case, book, door), for the tip's pointer ring. */
function screenOf(k) {
  const t = tools[k]; if (!t) return null;
  tutCentre[k] ??= tutBox.setFromObject(t.group).getCenter(new THREE.Vector3());
  tutV.copy(tutCentre[k]).project(camera);
  return tutV.z > 1 ? null : { x: (tutV.x + 1) / 2 * innerWidth, y: (1 - tutV.y) / 2 * innerHeight };
}
function teach() {
  if (!C || busy || animating || lensMode || camMoving) return;
  const T = tutorial, v = cur(), ph = C.phase, left = (p) => () => C.phase !== p, gone = () => cur() !== v;
  // the card must never sit over a bench tool (the hot sheet hangs right where the top-left spot is)
  T.placeAt(ph === 'evening' ? [{ left: 14, bottom: 18 }] : [...(innerHeight > innerWidth ? [{ left: 14, bottom: 170 }] : []), { left: 14, below: 14 }, { left: 14, bottom: 110 }, { right: 14, top: 250 }, { center: true, below: 12 }],
    () => [...APPRAISE].flatMap((k) => [tagEls[k], screenOf(k)]).concat(screenOf('lease')));
  if (termOpen) { T.tip('terminalOpen', { at: '#term .tabs', stale: () => !termOpen }); return; }
  T.tip('welcome', { at: '#hud .ph' });
  if (v?.offer) {
    if (v.type === 'dealer') T.tip('dealer', { at: () => [...APPRAISE].map((k) => tagEls[k]), stale: gone });
    else T.tip('walkin', { at: '#actions [data-m="talk"]', stale: gone });
    if (!v.exposed && shown(v.offer, C.used)) T.tip('callout', { at: '#actions [data-m="call"]', stale: () => gone() || v.exposed });
    if (v.exposed) T.tip('caught', { at: '#bubble', stale: gone });
    if (Object.keys(C.used).length) T.tip('decide', { at: '#actions', stale: gone });
    if (C.menu === 'haggle') T.tip('haggle', { at: '#actions', stale: () => gone() || C.menu !== 'haggle' });
  }
  if (ph === 'morning' && (C.qi >= 1 || G.day > 1)) T.tip('terminal', { at: () => screenOf('crt'), stale: () => C.phase === 'evening' || termOpen });
  if (ph === 'midday') {
    T.tip('midday', { at: () => screenOf('book'), stale: left('midday') });
    T.tip('middayDoor', { at: () => screenOf('door'), stale: left('midday') });
    T.tip('openShop', { at: '#actions [data-act="open"]', stale: left('midday') });
  }
  if (ph === 'afternoon') {
    T.tip('afternoon', { at: () => screenOf('case'), stale: left('afternoon') });
    if (v?.type === 'buyer') {
      if (C.sub === 'pick') { T.tip('quote', { at: '#actions', stale: () => gone() || C.sub !== 'pick' }); T.tip('pitch', { at: '#actions [data-act="openpitch"]', stale: () => gone() || C.sub !== 'pick' }); }
      else if (C.sub === 'counter') T.tip('counter', { at: '#actions', stale: () => gone() || C.sub !== 'counter' });
      else if (C.sub === 'none') T.tip('noMatch', { at: () => screenOf('case'), stale: gone });
    }
    if (v?.type === 'commission') T.tip('commission', { at: '#actions [data-act="cacc"]', stale: gone });
    if (v?.type === 'pickup') T.tip('pickup', { at: '#actions [data-act="hand"]', stale: gone });
  }
  if (goalsReady(G).length) T.tip('shopBook', { at: '#ddb-open' });
  if (ph === 'morning' && G.day >= 4) T.tip('news', { at: '#ddb-open' });
  if (caseOpen === 'manage') T.tip('caseBook', { at: '#casebook .ls-hd', stale: () => !caseOpen });
  if (openCommissions().length) T.tip('orders', { at: '#ddo-open' });
  if (ph === 'evening' && C.evening) T.tip('ledger', { at: '#ledger', stale: left('evening') });
  if (leaseOpen) T.tip('leaseOpen', { at: '#lease .ls-card.t1', stale: () => !leaseOpen });
  else if ((ph === 'midday' || ph === 'evening') && (G.day >= 5 || G.rep >= 20 || leaseCheck(G, shopTier(G) + 1).ok))
    T.tip('lease', { at: ph === 'evening' ? '#ledger [data-act="lease"]' : () => screenOf('lease'), stale: left(ph) });
  if (casePieces().length > displaySlots(G)) T.tip('caseFull', { at: () => screenOf('case') });
}
addEventListener('tutorial:on', () => { if (window.__ready) sync(); });

// ---------- sync ----------
const MENU_HINT = { haggle: 'How low do you go? A cheeky offer can use up their patience, or lose them.', talk: 'Asking takes a few minutes. What they say isn’t proof.', call: 'What’s wrong with it? Be right, and have a tool result to back it up.', pitch: 'Say what they care about and they’ll pay more.', terms: 'You can ask twice, if they stay patient.' };
/** Say so when the shop reaches a new rank. */
function rankUp() {
  const r = rankOf(G); if (G.rankSeen == null) { G.rankSeen = r; return; }
  if (r <= G.rankSeen) return;
  G.rankSeen = r; sfx('good'); toast('New rank: ' + RANKS[r].name); C.log = (C.log ? C.log + ' ' : '') + 'You’re now known as “' + RANKS[r].name + '”. ' + RANKS[r].perk; $('log').textContent = C.log;
}
const PHASE_MUSIC = { morning: 'morning', midday: 'morning', afternoon: 'afternoon', evening: 'night' };
function sync() {
  if (C) music(PHASE_MUSIC[C.phase]);
  const v = cur(), here = !!v, mt = metalTotals(G), ph = C.phase;
  const PH4 = [['morning', 'Buy', 'sunrise'], ['midday', 'Craft', 'hammer'], ['afternoon', 'Sell', 'shop'], ['evening', 'Ledger', 'moon']], at = PH4.findIndex(([k]) => k === ph);
  const st = (v, l, t = '', c = '') => `<span class="st ${c}"${t ? ` title="${t}"` : ''}><b>${v}</b><i>${l}</i></span>`, bar = (c, g) => `<span class="mt" style="--c:${c}">${g}g</span>`;
  const loose = G.stones.filter((x) => !x.melee).length, over = casePieces().length - displaySlots(G);
  $('hud').innerHTML = `<span class="st"><span class="shop">${esc(G.shopName || 'Corner Counter')}</span><i>${dayName(G.day)}, day ${G.day}</i></span>`
    + `<span class="phases">${PH4.map(([, l, ic], i) => `<span class="ph${i === at ? ' on' : i < at ? ' was' : ''}" title="${l}">${icon(ic, 18)}${i === at ? l : ''}</span>`).join('')}</span>`
    + st(money(G.cash), 'cash', '', 'cash') + st(G.rep, 'reputation', RANKS[rankOf(G)].name)
    + st(bar('#e6b43c', mt.gold.toFixed(1)) + bar('#c9d0d4', mt.silver.toFixed(0)) + (mt.platinum ? bar('#9fb4c4', mt.platinum.toFixed(1)) : ''), 'gold, silver' + (mt.platinum ? ', platinum' : ''), 'metal in stock')
    + st(loose, 'stones', 'loose stones in stock') + st(shownPieces().length + '/' + displaySlots(G) + (over > 0 ? ' +' + over : ''), 'on display', 'pieces on display / display slots');
  const show = here && !termOpen;
  $('bubble').style.opacity = show ? 1 : 0;
  if (here) {
    const left = patience(), role = v.offer ? (v.type === 'dealer' ? 'dealer' : 'selling') : v.type === 'commission' ? 'wants something made' : v.type === 'pickup' ? 'picking up' : 'buying', h = hearts(G, v.who);
    $('who').innerHTML = `<b>${esc(CHARS[v.who].name)}</b>${h ? heartsHTML(h) : ''}<span>${role}</span>` + (v.type !== 'pickup' ? `<span title="Pushing them costs patience">patience ${left > 0 ? `<span class="pat8">${'<i></i>'.repeat(left)}</span>` : 'gone'}</span>` : '');
    $('line').textContent = C.line;
  }
  $('log').textContent = termOpen ? '' : MENU_HINT[C.menu] || C.log;
  const A = [], more = (label, m, dis) => [label, 'menu', 'more', dis, `data-m="${m}"`], back = ['Back', 'menu', '', false, 'data-m=""'];
  if (!termOpen && !lensMode) {
    if (ph === 'midday') { A.push(['Open the shop', 'open', 'buy'], ['Design & craft at the bench', 'bench']); if (casePieces().length) A.push(['Arrange the case', 'case']); }
    else if (v?.offer) {
      const o = v.offer;
      if (C.menu === 'haggle') A.push(...OFFERS.map((f, i) => [f.label + ' · ' + money(round5(C.offer * (1 - f.off))), 'offer', '', false, `data-i="${i}"`]), back);
      else if (C.menu === 'talk') A.push(['Ask for ID', 'askid', '', !!C.used.id || late()], ['Where’s it from?', 'story', '', !!C.story], back);
      else if (C.menu === 'call') A.push(...callsFor(o).map((k) => [CALLS[k].label, 'call', '', !!C.called?.includes(k), `data-k="${k}"`]), back);
      else A.push([C.offer > G.cash ? 'You can’t afford ' + money(C.offer) : 'Buy for ' + money(C.offer), 'buy', 'buy', C.offer > G.cash], more(C.deal ? 'Final price' : 'Haggle', 'haggle', !!C.deal), more('Talk', 'talk'), ...(v.exposed ? [] : [more('Call it out', 'call')]), [o.hot && C.used.hot ? 'Call it in' : 'Pass', 'pass', 'pass']);
    } else if (v?.type === 'buyer') {
      const p = G.pieces.find((x) => x.id === C.pickId), others = shownPieces().some((x) => x.id !== C.pickId && !C.seen?.includes(x.id));
      if (C.sub === 'pick' && p && C.menu === 'pitch' && C.pitches) A.push(...C.pitches.map((t) => ['“' + PITCH[t] + '”', 'pitch', '', false, `data-t="${t}"`]), back);
      else if (C.sub === 'pick' && p) A.push(...quotes(p).map((q, i) => ['Quote ' + money(q), 'q' + i, i === 1 ? 'buy' : '']), ['Talk it up', 'openpitch', 'more', !canPitch()], ...(others ? [['Show another', 'show', 'more']] : []), ['Not for sale', 'pass', 'pass']);
      else if (C.sub === 'counter') A.push(['Accept ' + money(C.counterPrice), 'acc', 'buy'], ['Meet at ' + money(middle()), 'middle'], ['Hold at ' + money(C.quote), 'hold'], ['No deal', 'pass', 'pass']);
      else A.push(...(others ? [['Show them something', 'show', 'more']] : []), ...(canOfferMake() ? [['Offer to make one', 'make', 'buy']] : []), ['Goodbye', 'pass', 'pass']);
    } else if (v?.type === 'commission') {
      if (C.menu === 'terms') A.push(...Object.entries(TERMS).map(([k, l]) => [l, 'term', '', !canAskTerms() || !!v.asked?.includes(k), `data-k="${k}"`]), back);
      else A.push(['Accept · ' + money(depositFor(v)) + ' now', 'cacc', 'buy'], more('Ask for better terms', 'terms', !canAskTerms()), ['Decline', 'pass', 'pass']);
    } else if (v?.type === 'pickup') { const c = G.commissions.find((x) => x.id === v.commissionId), p = G.pieces.find((x) => x.id === v.pieceId); A.push(['Hand over · collect ' + money(orderPay(c, p) - c.deposit), 'hand', 'buy'], ['Not ready yet', 'pass', 'pass']); }
  }
  $('actions').innerHTML = A.map(([l, a, cls = '', dis, data = '']) => `<button type="button" data-act="${a}" ${data} class="${cls}" ${dis || busy ? 'disabled' : ''}>${l}</button>`).join('');
  $('actions').style.display = A.length ? 'flex' : 'none';
  $('dock').classList.toggle('empty', !A.length && !$('log').textContent);
  Object.entries(tagEls).forEach(([k, el]) => {
    const done = APPRAISE.has(k) && here && C.used[k];
    el.innerHTML = (done ? icon('check', 15) : '') + LABEL[k];
    el.className = 'tag' + (APPRAISE.has(k) ? '' : ' nav') + (done ? ' done' : '') + (usable(k) || done ? '' : ' off');
    el.style.display = termOpen || animating ? 'none' : '';
  });
  drawClock(); drawScale(); drawNote(); drawCrt();
  if ($('term').classList.contains('on')) $('term').innerHTML = termHTML();
  const lg = $('ledger');
  if (ph === 'evening' && C.evening) { lg.innerHTML = ledgerHTML(); lg.style.display = 'flex'; } else lg.style.display = 'none';
  if (leaseOpen) $('lease').innerHTML = leaseHTML();
  if (caseOpen) $('casebook').innerHTML = caseHTML();
  rankUp();
  save_();
  teach();
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ACT = {
  buy, pass, askid: () => useTool('id'), story: askStory, openpitch: openPitch, show: () => openCase('show'), case: () => openCase(), closecase: () => { closeCase(); sync(); }, make: offerMake, middle: meetMiddle, goals: () => shopMenu.book.open('goals'), open: openShop, design: () => go('bench.html?sketch'), bench: () => go('bench.html'), menu: () => go('menu.html'),
  q0: () => quote(0), q1: () => quote(1), q2: () => quote(2), q3: () => quote(3), acc: acceptCounter, hold: holdFirm, cacc: acceptCommission, hand: handOver, nextday: nextDay, lease: () => openLease(), closelease: () => closeLease(),
};
function go(url) { save_(); sfx('click'); setTimeout(() => { location.href = url; }, 120); }
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'metal') return buyMetal(b.dataset.k, +b.dataset.g);
  if (a === 'stone') return buyStone(+b.dataset.i);
  if (a === 'tab') { sfx('key'); termTab = b.dataset.t; return sync(); }
  if (a === 'tier') { sfx('key'); sellTier = b.dataset.t; return sync(); }
  if (a === 'list') return listStock(b.dataset);
  if (a === 'unlist') return unlist(b.dataset.id);
  if (a === 'exit') return closeTerminal();
  if (a === 'sign') return signLease(+b.dataset.i);
  if (a === 'menu' && 'm' in b.dataset) { if (busy) return; sfx('click'); C.menu = b.dataset.m || null; return sync(); }
  if (a === 'offer') return makeOffer(+b.dataset.i);
  if (a === 'call') return callOut(b.dataset.k);
  if (a === 'pitch') return pitch(b.dataset.t);
  if (a === 'term') return askTerms(b.dataset.k);
  if (a === 'showthis') return showPiece(b.dataset.id);
  if (a === 'feature') return featurePiece(b.dataset.id);
  if (a === 'stow') return stowPiece(b.dataset.id);
  if (a === 'break') return breakPiece(b.dataset.id);
  ACT[a]?.();
});
addEventListener('keydown', (e) => {
  if (caseOpen && e.key === 'Escape') { e.stopImmediatePropagation(); closeCase(); sync(); return; }
  if (leaseOpen && e.key === 'Escape') { e.stopImmediatePropagation(); closeLease(); return; }
  if (lensMode && e.key === 'Escape') { e.stopImmediatePropagation(); lensClose?.(); return; }
  if (animating && e.key === 'Escape') { e.stopImmediatePropagation(); skipAnim = true; return; }
  if (!termOpen) return; if (e.key === 'Escape') { e.stopImmediatePropagation(); closeTerminal(); } if (e.key === '1') { termTab = 'bullion'; sync(); } if (e.key === '2') { termTab = 'stones'; sync(); } if (e.key === '3') { termTab = 'sell'; sync(); } if (e.key === '4') { termTab = 'market'; sync(); } }, true);
preload();
const shopMenu = installMenu({ scene: 'counter', onChange: () => { refreshCase(); sync(); }, onRestartDay: () => restartDay(), onNextDay: () => endDayOrNext(), beforeLeave: () => save(G), getState: () => G, onDeliver: (id) => deliverFromList(id) });
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

// ---------- picking + hover ----------
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
let hovered = null;
function pick(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  // the details clipboard is solid: clicks on it must not fall through to the workshop door behind it
  // only solid, visible meshes count: glint sprites and the jewelry inside the case used to catch rays meant for
  // the hot sheet once something was in the case, so a click on the hot sheet opened the case instead
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const inCase = (o) => { for (; o; o = o.parent) if (o === caseSlots) return true; return false; };
  const hit = ray.intersectObjects([...Object.values(tools).map((t) => t.group), noteG], true).find((h) => h.object.isMesh && !h.object.isSprite && shown(h.object) && !inCase(h.object));
  let o = hit?.object; while (o && !o.userData.tool) o = o.parent; return o ? o.userData.tool : null;
}
renderer.domElement.addEventListener('pointermove', (e) => {
  const k = termOpen || animating ? null : pick(e); hovered = k; renderer.domElement.style.cursor = k && (usable(k) || (APPRAISE.has(k) && toolRefusal(k))) ? 'pointer' : 'default';
});
// why a bench tool can't be used right now, so a click on it never does nothing
function toolRefusal(k) {
  if (termOpen || busy || !C) return '';
  const v = cur();
  if (!v) return C.phase === 'evening' ? 'The shop is closed.' : 'Nobody at the window. Tools check what someone is selling.';
  if (!v.offer) return v.type === 'buyer' ? 'They’re buying, not selling. Nothing to check.' : v.type === 'commission' ? 'They want something made. Nothing to check.' : 'Nothing to check here.';
  if (C.used[k]) return 'Already checked: ' + told(v, k) + '.';
  if (late()) return 'No time for another check today.';
  return '';
}
function clickThing(k) {
  // the hot sheet can always be read: a re-check, a late check or no seller just shows the list again (no time spent)
  if (k === 'hot' && !usable(k) && C && !busy && !termOpen) { const o = cur()?.offer || null; sfx('click'); return animate(() => animHot(o, o ? fact(o, 'hot') : 'nothing to check right now')); }
  if (k && APPRAISE.has(k) && !usable(k)) { const why = toolRefusal(k); if (why) { sfx('click'); toast(why); } return; }
  if (!k || !usable(k)) return;
  if (APPRAISE.has(k)) return useTool(k);
  if (k === 'crt') return openTerminal();
  if (k === 'book') return go('bench.html?sketch'); // the design book opens the sketch pad at the workbench
  if (k === 'door') return go('bench.html');
  if (k === 'lease') return openLease();
  if (k === 'case') {
    if (cur()?.type === 'buyer' && ['pick', 'none'].includes(C.sub) && shownPieces().length) return openCase('show');
    return openCase();
  }
}
renderer.domElement.addEventListener('click', (e) => { if (termOpen || animating || lensMode || leaseOpen || caseOpen) return; clickThing(pick(e)); });

// ---------- loop ----------
let fadeTo = 1, fade = 1;
const day = {}; // the light right now, eased between phases
const clk = new THREE.Clock(), tmp = new THREE.Vector3();
let frames = 0, timeScale = 1; // timeScale: test hook for slow motion
function frame() {
  const raw = clk.getDelta(), dt = Math.min(raw, 0.05), t = clk.elapsedTime;
  frames++;
  fade += (fadeTo - fade) * Math.min(1, dt * 8);
  customer.material.opacity = fade; customer.position.y = CUSTOMER_Y - (1 - fade) * 0.15 + Math.sin(t * 1.6) * 0.004;
  if (!piece.userData.anim) piece.rotation.y = piece.userData.still ? 0 : Math.sin(t * 0.5) * 0.9;
  piece.visible = fade > 0.05;
  caseSlots.children.forEach((s, i) => { s.userData.j.rotation.y = (i % 2 ? -0.5 : 0.5) + Math.sin(t * 0.4 + i) * 0.35; s.userData.j.position.y = s.userData.pid === C?.pickId ? 0.006 + Math.sin(t * 3) * 0.003 : 0; });
  runTweens(Math.min(raw, 0.7) * timeScale); // tweens follow real time even when frames are slow
  camera.position.copy(camCur.pos); camera.lookAt(camCur.look);
  Object.entries(tools).forEach(([k, tl]) => {
    const lift = hovered === k && APPRAISE.has(k) && usable(k) ? 0.012 : 0;
    tl.group.userData.base ??= tl.group.position.y;
    if (!animating) tl.group.position.y += (tl.group.userData.base + lift - tl.group.position.y) * Math.min(1, dt * 12);
    tl.group.getWorldPosition(tmp); tmp.y += tl.tagY; tmp.project(camera);
    const el = tagEls[k]; if (el) { el.style.left = ((tmp.x + 1) / 2) * innerWidth + 'px'; el.style.top = ((1 - tmp.y) / 2) * innerHeight + 'px'; }
  });
  placeTerminal();
  shopCat?.update(dt * timeScale, t);
  easeDaylight(day, C?.phase, Math.min(1, dt * 0.9));
  street.material.color.copy(day.street); customer.material.color.setRGB(0.98, 0.93, 0.88).lerp(day.street, 0.22);
  dusk.color.copy(day.sun); dusk.intensity = day.sunK; hemi.color.copy(day.sky); hemi.intensity = lookFor(shopTier(G)).hemi * (day.skyK / 0.6);
  neon.intensity = 1.2 * day.neon; lampLight.intensity = 6.5 * day.lamp; storeLights.forEach((l) => { l.intensity = (l.userData.k || 0) * (0.55 + 0.45 * day.lamp); }); // store lights stay on by day, brighter at night
  pendant.intensity = (3.4 + Math.sin(t * 7) * 0.04) * day.lamp; motes.userData.update(t);
  glintMat.uniforms.uTime.value = t; glintMat.uniforms.uViewH.value = renderer.domElement.height;
  if (lensObj) { lensObj.getWorldPosition(tmp); tmp.y += 0.009; tmp.project(camera); lensU.uLensC.value.set((tmp.x + 1) / 2, (tmp.y + 1) / 2); }
  renderLens();
  fx.render(scene, camera);
  if (lens.on && lens.open > 0.001) { renderer.autoClear = false; renderer.render(lensScene, lensOrtho); renderer.autoClear = true; }
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { fitCamera(); fx.resize(); });

// ---------- test hook: drive the day deterministically ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const settle = async () => { while (busy) await wait(30); await wait(60); };
window.__game = {
  info: () => { const v = cur(); return { day: G.day, phase: C.phase, t: clockText(C.t), cash: G.cash, rep: G.rep, visitor: v && { type: v.type, who: v.who, exposed: !!v.exposed }, offer: C.offer, patience: patience(), deal: C.deal, menu: C.menu, sub: C.sub, pickId: C.pickId, used: { ...C.used }, metals: { ...G.metals }, stones: G.stones.length, listings: (G.listings || []).map((l) => ({ label: l.label, ask: l.ask })), case: casePieces().length, commissions: G.commissions.map((c) => ({ client: c.client, type: c.type, status: c.status, due: c.due })), log: C.log, line: C.line, termOpen, evening: C.evening && { profit: C.evening.profit, losses: C.evening.losses.length } }; },
  slowmo: (f) => { timeScale = f; },
  waitPhase: async (ph, freeze = 0.02) => { for (let i = 0; i < 2000 && animPhase !== ph; i++) await wait(20); timeScale = freeze; await wait(1600); return animPhase; },
  lensDebug: () => ({ target: lens.target.toArray(), dist: lens.dist, cam: closeCam.position.toArray() }),
  state: () => G, fps: async () => { const f0 = frames; await wait(2000); return (frames - f0) / 2; },
  tool: async (k) => { const p = useTool(k); for (;;) { await wait(40); if (!animating) break; skipAnim = true; if (lensMode) lensClose?.(); } await p; await settle(); }, click: async (k) => { clickThing(k); await settle(); },
  buy: async () => { await buy(); await settle(); }, haggle: async (i = 0) => { await makeOffer(i); await settle(); }, callOut: async (k) => { await callOut(k); await settle(); }, story: () => askStory(), act: async (a, d) => { ({ pitch, offer: makeOffer, term: askTerms, show: showPiece, feature: featurePiece, stow: stowPiece, break: breakPiece, make: offerMake, middle: meetMiddle, openPitch, openCase, closeCase })[a](d); await settle(); }, pass: async () => { await pass(); await settle(); },
  quote: async (i) => { await quote(i); await settle(); }, accept: async () => { await acceptCounter(); await settle(); }, hold: async () => { await holdFirm(); await settle(); },
  acceptCommission: async () => { await acceptCommission(); await settle(); }, handOver: async () => { await handOver(); await settle(); },
  openTerminal: async () => { await openTerminal(); await wait(150); }, tab: (t) => { termTab = t; sync(); }, endDay: async () => { await endDayOrNext(); await settle(); }, closeTerminal: async () => { await closeTerminal(); },
  toolStart: (k) => { useTool(k); }, skip: () => { skipAnim = true; }, lowerLoupe: () => lensClose?.(), lensTurn: (dy, dp) => { piece.rotation.y += dy; lens.pitch += dp; }, endDay: async () => { await endDayOrNext(); await settle(); },
  termTab: (t) => { termTab = t; sync(); }, buyMetal: (k, g) => buyMetal(k, g), buyStone: (i) => buyStone(i),
  openShop: async () => { await openShop(); await settle(); },
  skipPhase: async () => { while (cur()) await pass(); await settle(); },
  nextDay: async () => { await nextDay(); await settle(); }, restartDay: async () => { await restartDay(); await settle(); }, newGame: async () => { await newGame(); await settle(); },
  openLease: () => openLease(), closeLease: () => closeLease(), signLease: (i) => signLease(i), setShop: (i) => { G.tier = i; applyShopLook(); refreshCase(); sync(); }, // setShop: test hook, skips the lease
  seedPiece: (p) => { const x = { id: uid('p'), designId: null, grade: 'Standard', chipped: false, status: 'case', ...p }; G.pieces.push(x); refreshCase(); sync(); return x.id; },
};

(async () => {
  try { await fontsReady(); } catch (e) { /* fonts optional */ }
  drawHot();
  redraw(streetTex, streetTex.userData.draw); redraw(matTex, matTex.userData.draw); redraw(coverTex, coverTex.userData.draw); redraw(signTex, signTex.userData.draw);
  if (!G.counter || G.counter.day !== G.day) startDay(); else C = G.counter;
  if (!G.prevPrices) G.prevPrices = { ...G.prices };
  rememberDesignStones();
  applyShopLook();
  const v = cur(); await paintCustomer(v?.who); buildPiece(v); refreshCase(); sync();
  shopCat = installShopCat({ THREE, scene, camera, canvas: renderer.domElement, spot: CAT_SPOT, path: CAT_PATH, getGame: () => G, getPhase: () => C?.phase,
    blocked: () => termOpen || lensMode || animating || camMoving || busy || fade < 0.95 || C?.phase === 'evening', save: save_ });
  $('loading').remove();
  window.__ready = true;
  frame();
})();

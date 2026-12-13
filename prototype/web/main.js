import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- game data ----------
const CUSTOMERS = [
  { name: 'Mr. Okafor', skin: '#8E5C3E', skinShade: '#6E4430', hair: '#D9D2C7', hairShade: '#A89E92', eye: '#4A2E1A', style: 'grey', glasses: true, coat: '#8A6E52', coatShade: '#6A523C', shirt: '#F2E6D0', mood: 'calm', look: 0,
    kind: 'ring', item: 'Old gold ring', metal: 0xe8b83e, stone: 0xb83a48, ask: 180, looks: 260, worth: 260, risk: 'none', patience: 2, grams: '4.1 g',
    say: 'Evening. This was my mother’s ring. I could let it go for $180.', tells: [],
    facts: { Stone: 'Garnet, clean', Weight: '4.1 g', Metal: '14k gold', 'Hot sheet': 'Clear', ID: 'License, matches' } },
  { name: 'Jayden', skin: '#F0C9A6', skinShade: '#D6A47E', hair: '#6A3E22', hairShade: '#4A2A16', eye: '#2F5F8A', style: 'short', cap: true, coat: '#C4503E', coatShade: '#9E3C2E', shirt: '#2A2530', mood: 'proud', look: 3,
    kind: 'chain', item: '“Gold” chain', metal: 0xe8b83e, stone: 0, ask: 300, looks: 450, worth: 15, risk: 'fake', key: 'acid', patience: 1, grams: '22.0 g',
    say: 'Found it in my uncle’s stuff. Solid gold, easy. $300, no haggling.', tells: ['Talks fast'],
    facts: { Stone: 'None, stamp blurry', Weight: '22 g, light', Metal: 'Plated brass! FAKE', 'Hot sheet': 'Clear', ID: 'School ID' } },
  { name: 'Rosa', skin: '#E0AA84', skinShade: '#C08A64', hair: '#3E2622', hairShade: '#2A1816', eye: '#5A3A26', style: 'long', earrings: true, coat: '#4F8A72', coatShade: '#3A6B57', shirt: '#F2E6D0', mood: 'calm', look: 0,
    kind: 'stone', item: 'Rough blue stone', metal: 0, stone: 0x3f6fd0, ask: 400, looks: 650, worth: 650, risk: 'none', patience: 3, grams: '3.2 ct',
    say: 'Brought this back from a trip. Someone said sapphire? I’d take $400.', tells: [],
    facts: { Stone: 'Natural sapphire', Weight: '3.2 ct rough', Metal: 'n/a', 'Hot sheet': 'Clear', ID: 'Passport, matches' } },
  { name: 'Man in a hood', skin: '#D8A880', skinShade: '#B88A64', hair: '#22202A', hairShade: '#161419', eye: '#3A4A3A', style: 'short', hood: true, coat: '#4E5468', coatShade: '#383C4C', shirt: '#2A2530', mood: 'nervous', look: -5,
    kind: 'bracelet', item: 'Tennis bracelet', metal: 0xdce3ea, stone: 0xffffff, ask: 900, looks: 2400, worth: 2400, risk: 'stolen', key: 'hot', patience: 1, grams: '14.0 g',
    say: 'Diamonds, white gold. $900 cash. Right now. I’m in a hurry, man.', tells: ['Keeps watching the door', 'Wants cash fast'],
    facts: { Stone: 'Real diamonds', Weight: '14 g', Metal: '18k white gold', 'Hot sheet': 'MATCH! Stolen Tue', ID: '“Left it at home”' } },
  { name: 'Mrs. Lindqvist', skin: '#F4D6C0', skinShade: '#DDB298', hair: '#E6E0EC', hairShade: '#B8B0C2', eye: '#4F7FA8', style: 'bun', earrings: true, coat: '#7E5588', coatShade: '#5F3F6A', shirt: '#F2E6D0', mood: 'calm', look: 2,
    kind: 'ring', item: 'Solitaire ring', metal: 0xdce3ea, stone: 0xeaf6fb, ask: 600, looks: 1100, worth: 90, risk: 'fake', key: 'loupe', patience: 2, grams: '3.6 g',
    say: 'My late husband said it was a full carat, dear. I’d like $600, please.', tells: [],
    facts: { Stone: 'Cubic zirconia! FAKE', Weight: '3.6 g', Metal: '14k white gold', 'Hot sheet': 'Clear', ID: 'License, matches' } }
];
const TOOLS = [['loupe', 'Loupe', 'Stone'], ['scale', 'Scale', 'Weight'], ['acid', 'Acid test', 'Metal'], ['hot', 'Hot sheet', 'Hot sheet'], ['id', 'Ask for ID', 'ID']];
const OPEN = 14 * 60, CLOSE = 18 * 60;
const START = () => ({ i: 0, t: OPEN + 15, cash: 1400, rep: 12, offer: CUSTOMERS[0].ask, haggles: 0, used: {}, bought: [], inv: 1, log: 'Click a tool on the bench to check the piece. Each check takes 10 minutes.', line: CUSTOMERS[0].say });
let S = START();
const round5 = (v) => Math.max(5, Math.round(v / 5) * 5);
const clockText = (m) => String(((Math.floor(m / 60) - 1) % 12) + 1).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

// ---------- renderer ----------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x120c09);
scene.fog = new THREE.Fog(0x1a110c, 6, 14);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.05, 40);
const CAM_BASE = new THREE.Vector3(0, 1.5, 1.62);
const LOOK = new THREE.Vector3(0, 1.02, -0.9);
camera.position.copy(CAM_BASE);
camera.lookAt(LOOK);

// ---------- canvas texture helpers ----------
function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...opts.repeat); }
  t.userData = { canvas: c, g, draw };
  return t;
}
function redraw(t, draw) { const { canvas, g } = t.userData; g.clearRect(0, 0, canvas.width, canvas.height); draw(g, canvas.width, canvas.height); t.needsUpdate = true; }
function rand(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

function woodTex(base, dark, seed, planks = 6, w = 512, h = 512) {
  return canvasTex(w, h, (g) => {
    const r = rand(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const ph = h / planks;
    for (let p = 0; p < planks; p++) {
      const y0 = p * ph;
      g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.12})`; g.fillRect(0, y0, w, ph);
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(${dark},${0.08 + r() * 0.18})`; g.lineWidth = 1 + r() * 2.5;
        g.beginPath(); const yy = y0 + r() * ph; g.moveTo(0, yy);
        for (let x = 0; x <= w; x += 32) g.lineTo(x, yy + Math.sin(x * 0.02 + r() * 6) * 3 * r());
        g.stroke();
      }
      g.fillStyle = 'rgba(10,5,2,.65)'; g.fillRect(0, y0, w, 3);
    }
  });
}
const matTex = canvasTex(1024, 560, (g, w, h) => {
  g.fillStyle = '#245a40'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(190,235,205,.20)'; g.lineWidth = 2;
  for (let x = 0; x < w; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y < h; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.strokeStyle = 'rgba(190,235,205,.5)'; g.lineWidth = 3; g.strokeRect(30, 30, w - 60, h - 60);
  g.fillStyle = 'rgba(190,235,205,.55)';
  for (let x = 30; x < w - 30; x += 10) g.fillRect(x, h - 30, 2, x % 50 === 0 ? 18 : 9);
  g.font = 'bold 22px Nunito, sans-serif'; g.fillText('BENCH MAT · CM', 44, 62);
});

// ---------- customer portrait (2D comic cut-out) ----------
function customerSVG(c) {
  const look = c.look || 0, m = c.mood || 'calm';
  const BROWS = { calm: 'M98 114 Q110 108 122 113 M138 113 Q150 108 162 114', nervous: 'M98 110 Q110 110 122 104 M138 104 Q150 110 162 110', proud: 'M98 112 Q110 104 122 110 M138 108 Q150 100 162 106' };
  const MOUTH = { calm: 'M116 168 Q130 176 144 168', nervous: 'M118 172 Q124 167 130 172 Q136 177 142 171', proud: 'M114 168 Q132 178 148 162' };
  const O = 'stroke="#22181A" stroke-width="3.5" stroke-linejoin="round"';
  const old = c.style === 'grey' || c.style === 'bun';
  const parts = [];
  if (c.hood) parts.push(`<path d="M60 150 C50 50 210 50 200 150 L214 262 L46 262 Z" fill="${c.coatShade}" ${O}/>`);
  if (c.style === 'long') parts.push(`<path d="M72 118 C64 50 196 50 188 118 L198 232 C170 248 90 248 62 232 Z" fill="${c.hairShade}" ${O}/>`);
  parts.push(`<path d="M20 320 C26 244 72 212 130 212 C188 212 234 244 240 320 Z" fill="${c.coat}" ${O}/>`,
    `<path d="M152 214 C198 220 230 250 236 320 L174 320 C180 272 170 238 152 214 Z" fill="${c.coatShade}"/>`,
    `<path d="M96 222 L118 268 M164 222 L142 268" fill="none" stroke="#22181A" stroke-width="3" stroke-linecap="round"/>`,
    `<path d="M110 212 L130 250 L150 212 Z" fill="${c.shirt}" ${O}/>`,
    `<path d="M114 172 L114 220 Q130 230 146 220 L146 172 Z" fill="${c.skin}" ${O}/>`,
    `<path d="M115 180 Q130 200 145 180 L145 200 Q130 212 115 200 Z" fill="${c.skinShade}"/>`,
    `<ellipse cx="85" cy="130" rx="9" ry="14" fill="${c.skin}" ${O}/>`, `<ellipse cx="175" cy="130" rx="9" ry="14" fill="${c.skin}" ${O}/>`,
    `<path d="M84 108 C84 60 176 60 176 108 C176 150 164 182 130 192 C96 182 84 150 84 108 Z" fill="${c.skin}" ${O}/>`,
    `<path d="M160 96 C176 114 174 160 146 186 C158 158 162 128 160 96 Z" fill="${c.skinShade}"/>`);
  if (old) parts.push(`<path d="M106 92 Q130 86 154 92 M112 100 Q130 95 148 100 M98 138 Q104 142 110 138 M150 138 Q156 142 162 138" fill="none" stroke="#22181A" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>`);
  parts.push(`<ellipse cx="110" cy="128" rx="10" ry="7" fill="#FFFDF6" stroke="#22181A" stroke-width="2"/>`, `<ellipse cx="150" cy="128" rx="10" ry="7" fill="#FFFDF6" stroke="#22181A" stroke-width="2"/>`,
    `<circle cx="${110 + look}" cy="128" r="5" fill="${c.eye}"/>`, `<circle cx="${150 + look}" cy="128" r="5" fill="${c.eye}"/>`,
    `<circle cx="${110 + look}" cy="128" r="2.5" fill="#22181A"/>`, `<circle cx="${150 + look}" cy="128" r="2.5" fill="#22181A"/>`,
    `<circle cx="${108 + look}" cy="126" r="1.5" fill="#fff"/>`, `<circle cx="${148 + look}" cy="126" r="1.5" fill="#fff"/>`,
    `<path d="M99 125 Q110 117 121 124 M139 124 Q150 117 161 125" fill="none" stroke="#22181A" stroke-width="3.5" stroke-linecap="round"/>`,
    `<path d="${BROWS[m]}" fill="none" stroke="${old ? c.hairShade : '#22181A'}" stroke-width="5.5" stroke-linecap="round"/>`,
    `<path d="M130 126 C128 140 121 148 125 153 C129 157 138 155 141 150" fill="${c.skin}" stroke="#22181A" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="M110 150 Q105 160 110 170 M150 150 Q155 160 150 170" fill="none" stroke="#22181A" stroke-width="1.8" stroke-linecap="round" opacity="0.45"/>`,
    `<path d="${MOUTH[m]}" fill="none" stroke="#22181A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (c.style === 'short' && !c.hood && !c.cap) parts.push(`<path d="M78 116 C70 70 98 46 130 46 C164 46 192 70 182 116 L174 96 L166 116 L156 90 L146 110 L132 84 L118 110 L106 90 L96 114 L88 98 Z" fill="${c.hair}" ${O}/>`);
  if (c.style === 'long') parts.push(`<path d="M78 118 C72 64 100 46 130 46 C164 46 190 66 182 118 C174 98 166 90 158 82 C156 98 148 106 138 110 C140 94 136 84 130 78 C122 94 110 106 96 110 C100 96 100 88 98 82 C88 92 82 104 78 118 Z" fill="${c.hair}" ${O}/>`,
    `<path d="M80 110 C72 150 74 190 68 214 L88 206 C90 170 88 140 92 116 Z M180 110 C188 150 186 190 192 214 L172 206 C170 170 172 140 168 116 Z" fill="${c.hair}" ${O}/>`);
  if (c.style === 'grey') parts.push(`<path d="M85 126 C81 112 83 98 92 90 L99 95 C96 106 96 116 98 126 Z M175 126 C179 112 177 98 168 90 L161 95 C164 106 164 116 162 126 Z" fill="${c.hair}" ${O}/>`,
    `<path d="M108 160 Q130 150 152 160 Q146 168 130 164 Q114 168 108 160 Z" fill="${c.hair}" stroke="#22181A" stroke-width="2.5"/>`,
    `<path d="M112 176 Q130 196 148 176 Q140 192 130 192 Q120 192 112 176 Z" fill="${c.hair}" stroke="#22181A" stroke-width="2.5"/>`);
  if (c.style === 'bun') parts.push(`<circle cx="130" cy="48" r="20" fill="${c.hair}" ${O}/>`, `<path d="M84 112 C80 66 108 56 132 56 C160 56 180 70 176 112 C166 84 140 74 112 86 C100 92 90 100 84 112 Z" fill="${c.hair}" ${O}/>`);
  if (c.cap) parts.push(`<path d="M80 96 C80 44 180 44 180 96 Z" fill="#33507A" ${O}/>`, `<path d="M74 94 L208 92 Q218 100 206 106 L80 104 Z" fill="#243C60" ${O}/>`);
  if (c.hood) parts.push(`<path d="M84 108 C84 60 176 60 176 108 C160 100 100 100 84 108 Z" fill="#0E0A10" opacity="0.35"/>`, `<path d="M66 142 C58 58 202 58 194 142 C188 80 72 80 66 142 Z" fill="${c.coatShade}" ${O}/>`);
  if (c.glasses) parts.push(`<rect x="95" y="117" width="30" height="22" rx="6" fill="#fff" fill-opacity="0.15" stroke="#22181A" stroke-width="3"/><rect x="135" y="117" width="30" height="22" rx="6" fill="#fff" fill-opacity="0.15" stroke="#22181A" stroke-width="3"/><path d="M125 126 L135 126" stroke="#22181A" stroke-width="3"/>`);
  if (c.earrings) parts.push(`<circle cx="84" cy="148" r="4.5" fill="#E8B83E" stroke="#22181A" stroke-width="1.8"/><circle cx="176" cy="148" r="4.5" fill="#E8B83E" stroke="#22181A" stroke-width="1.8"/>`);
  if (m === 'nervous') parts.push(`<path d="M186 92 Q194 106 186 114 Q178 106 186 92 Z" fill="#A9DDF0" stroke="#22181A" stroke-width="2"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="640" viewBox="0 0 260 320">${parts.join('')}</svg>`;
}
const custCanvas = document.createElement('canvas'); custCanvas.width = 520; custCanvas.height = 640;
const custTex = new THREE.CanvasTexture(custCanvas); custTex.colorSpace = THREE.SRGBColorSpace;
function paintCustomer(c) {
  return new Promise((res) => {
    const g = custCanvas.getContext('2d'); g.clearRect(0, 0, 520, 640);
    if (!c) { custTex.needsUpdate = true; return res(); }
    const img = new Image();
    img.onload = () => { g.drawImage(img, 0, 0, 520, 640); custTex.needsUpdate = true; res(); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(customerSVG(c));
  });
}

// ---------- street backdrop ----------
const streetTex = canvasTex(2048, 1024, (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#f2a65a'); sky.addColorStop(0.45, '#d9796a'); sky.addColorStop(1, '#6e5384');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,226,160,.85)'; g.beginPath(); g.arc(1080, 250, 70, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(126,106,154,.75)';
  [[700, 380, 160, 650], [880, 300, 110, 730], [1010, 420, 150, 610], [1180, 340, 120, 690], [1320, 460, 140, 570]].forEach(([x, y, bw, bh]) => g.fillRect(x, y, bw, bh));
  const ink = (f) => { g.lineWidth = 8; g.strokeStyle = '#160f0c'; f(); };
  // left brownstone
  g.fillStyle = '#8a4e3a'; g.fillRect(0, 120, 680, 904); ink(() => g.strokeRect(0, 120, 680, 904));
  g.fillStyle = '#6e3a2a'; g.fillRect(0, 120, 680, 40);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) {
    const lit = (r * 4 + k) % 3 !== 1;
    g.fillStyle = lit ? '#ffd58a' : '#3a2c3e'; const x = 50 + k * 160, y = 200 + r * 150;
    g.fillRect(x, y, 90, 110); ink(() => g.strokeRect(x, y, 90, 110));
    g.fillStyle = '#160f0c'; g.fillRect(x + 43, y, 4, 110); g.fillRect(x, y + 53, 90, 4);
  }
  for (let k = 0; k < 7; k++) { g.fillStyle = k % 2 ? '#f4ecd8' : '#2f6b4f'; g.fillRect(k * 100, 650, 100, 90); }
  ink(() => g.strokeRect(0, 650, 680, 90));
  g.fillStyle = '#f4ecd8'; g.fillRect(150, 672, 380, 48); ink(() => g.strokeRect(150, 672, 380, 48));
  g.fillStyle = '#160f0c'; g.font = '900 38px Nunito, sans-serif'; g.textAlign = 'center'; g.fillText('GOLD · SILVER', 340, 710);
  g.fillStyle = '#2a1e20'; g.fillRect(0, 740, 680, 284);
  g.fillStyle = 'rgba(255,213,138,.9)'; g.fillRect(80, 780, 200, 180); g.fillRect(400, 780, 200, 180);
  // right building
  g.fillStyle = '#5e4a6a'; g.fillRect(1460, 200, 588, 824); ink(() => g.strokeRect(1460, 200, 588, 824));
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
    const x = 1520 + k * 170, y = 420 + r * 160; g.fillStyle = (r + k) % 2 ? '#ffd58a' : '#2e2438';
    g.fillRect(x, y, 100, 110); ink(() => g.strokeRect(x, y, 100, 110));
  }
  g.save(); g.shadowColor = '#ff3d7f'; g.shadowBlur = 40; g.fillStyle = '#ffe0ea'; g.font = '900 64px Nunito, sans-serif'; g.fillText('WATCH REPAIR', 1754, 340); g.restore();
  g.strokeStyle = '#ff6fa0'; g.lineWidth = 6; g.strokeRect(1530, 278, 448, 86);
  // lamp post + fire escape
  g.fillStyle = '#160f0c'; g.fillRect(1400, 200, 14, 824);
  g.fillStyle = '#ffe2a0'; g.beginPath(); g.ellipse(1407, 200, 46, 22, 0, 0, Math.PI * 2); g.fill(); ink(() => g.stroke());
  g.strokeStyle = '#160f0c'; g.lineWidth = 6;
  for (let r = 0; r < 3; r++) { g.beginPath(); g.moveTo(560, 330 + r * 150); g.lineTo(680, 330 + r * 150); g.stroke(); }
  // sidewalk
  g.fillStyle = '#4a3a4a'; g.fillRect(0, 960, w, 64);
});

// ---------- materials ----------
const M = {
  planks: new THREE.MeshStandardMaterial({ map: woodTex('#3a2a20', '20,10,4', 7, 10), roughness: 0.85 }),
  trim: new THREE.MeshStandardMaterial({ map: woodTex('#7a4a2c', '40,20,8', 3, 4), roughness: 0.7 }),
  bench: new THREE.MeshStandardMaterial({ map: woodTex('#8a5634', '50,24,8', 11, 5, 1024, 512), roughness: 0.55 }),
  shelf: new THREE.MeshStandardMaterial({ map: woodTex('#6e4328', '40,20,8', 5, 3), roughness: 0.7 }),
  mat: new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.9 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xe8b83e, metalness: 1, roughness: 0.22, envMapIntensity: 2.2 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc8962e, metalness: 1, roughness: 0.35, envMapIntensity: 1.6 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xc8cdd2, metalness: 0.9, roughness: 0.3, envMapIntensity: 1.6 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.5 }),
  beige: new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.6 }),
  velvetR: new THREE.MeshStandardMaterial({ color: 0x7a2e3e, roughness: 1 }),
  velvetB: new THREE.MeshStandardMaterial({ color: 0x2f4a6b, roughness: 1 }),
  green: new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.45, metalness: 0.1 }),
  cork: new THREE.MeshStandardMaterial({ color: 0xa8784e, roughness: 1 }),
  paper: new THREE.MeshStandardMaterial({ color: 0xfbf5e6, roughness: 0.9 }),
  terracotta: new THREE.MeshStandardMaterial({ color: 0xb8643a, roughness: 0.9 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x4f8a5c, roughness: 0.8, flatShading: true }),
  wall: new THREE.MeshStandardMaterial({ color: 0x2a1f19, roughness: 1 })
};
const box = (w, h, d, mat, r = 0.01) => { const m = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d), mat); m.castShadow = m.receiveShadow = true; return m; };
const cyl = (rt, rb, h, mat, seg = 32) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.castShadow = m.receiveShadow = true; return m; };
const put = (m, x, y, z, parent = scene) => { m.position.set(x, y, z); parent.add(m); return m; };

// ---------- room ----------
const WALL_Z = -1.3, WIN = { x0: -0.95, x1: 0.95, y0: 1.0, y1: 2.15 };
put(box(1.0, 3.2, 0.12, M.planks, 0), -1.45, 1.6, WALL_Z);
put(box(1.0, 3.2, 0.12, M.planks, 0), 1.45, 1.6, WALL_Z);
put(box(1.9, 1.0, 0.12, M.planks, 0), 0, 0.5, WALL_Z);
put(box(1.9, 1.05, 0.12, M.planks, 0), 0, 2.675, WALL_Z);
[[0, WIN.y1 + 0.04, 2.02, 0.1], [0, WIN.y0 - 0.02, 2.02, 0.06]].forEach(([x, y, w, h]) => put(box(w, h, 0.2, M.trim, 0.015), x, y, WALL_Z + 0.02));
[[WIN.x0 - 0.05], [WIN.x1 + 0.05]].forEach(([x]) => put(box(0.1, WIN.y1 - WIN.y0 + 0.14, 0.2, M.trim, 0.015), x, (WIN.y0 + WIN.y1) / 2, WALL_Z + 0.02));
put(box(2.1, 0.05, 0.5, M.trim, 0.012), 0, WIN.y0 - 0.01, WALL_Z - 0.05);
const sideL = put(box(0.12, 3.2, 3.2, M.planks, 0), -1.95, 1.6, 0.2);
const sideR = put(box(0.12, 3.2, 3.2, M.planks, 0), 1.95, 1.6, 0.2);
put(box(4, 0.1, 3.2, M.wall, 0), 0, 3.1, 0.2);
const street = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), new THREE.MeshBasicMaterial({ map: streetTex, fog: false }));
put(street, 0, 1.75, -3.4);
const customer = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 1.28), new THREE.MeshBasicMaterial({ map: custTex, transparent: true, alphaTest: 0.05, color: 0xf2e2d4, fog: false }));
put(customer, 0, 1.42, -1.75);

// ---------- bench ----------
put(box(3.8, 0.08, 1.4, M.bench, 0.02), 0, 0.86, 0.1);
put(box(3.8, 0.8, 0.06, M.trim, 0), 0, 0.42, 0.78);
const mat = put(box(1.5, 0.008, 0.8, M.mat, 0.004), 0, 0.904, 0.02);
mat.rotation.y = 0.01;

// ---------- shelves + clutter ----------
function shelf(x, y, w) { put(box(w, 0.04, 0.3, M.shelf, 0.006), x, y, WALL_Z + 0.17); }
shelf(-1.45, 1.4, 0.8); shelf(-1.45, 1.85, 0.8); shelf(1.45, 1.4, 0.8); shelf(1.45, 1.85, 0.8);
function ringBox(x, y, z, mat, ry = 0) {
  const g = new THREE.Group(); put(g, x, y, z); g.rotation.y = ry;
  put(box(0.11, 0.06, 0.11, mat, 0.015), 0, 0.03, 0, g);
  const lid = put(box(0.11, 0.05, 0.02, mat, 0.01), 0, 0.085, -0.05, g); lid.rotation.x = -0.4;
  put(new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 12, 32), M.gold), 0, 0.075, 0.005, g);
}
ringBox(-1.65, 1.42, WALL_Z + 0.18, M.velvetR, 0.2); ringBox(-1.47, 1.42, WALL_Z + 0.2, M.velvetB, -0.1); ringBox(1.25, 1.87, WALL_Z + 0.18, M.velvetR, 0.3);
const safe = put(box(0.26, 0.26, 0.22, new THREE.MeshStandardMaterial({ color: 0x4a4f57, metalness: 0.4, roughness: 0.5 }), 0.02), -1.3, 2.0, WALL_Z + 0.17);
put(cyl(0.035, 0.035, 0.02, M.steel), -1.3, 2.01, WALL_Z + 0.29).rotation.x = Math.PI / 2;
put(cyl(0.05, 0.045, 0.12, new THREE.MeshStandardMaterial({ color: 0x9fc8d8, transparent: true, opacity: 0.55, roughness: 0.1 })), -1.65, 1.93, WALL_Z + 0.17);
const radio = put(box(0.34, 0.18, 0.12, new THREE.MeshStandardMaterial({ color: 0xa8784e, roughness: 0.6 }), 0.03), 1.5, 1.51, WALL_Z + 0.18);
put(cyl(0.05, 0.05, 0.01, M.black), 1.4, 1.51, WALL_Z + 0.245).rotation.x = Math.PI / 2;
put(box(0.12, 0.04, 0.01, new THREE.MeshStandardMaterial({ color: 0xf4d58a, emissive: 0x8a6a20, emissiveIntensity: 0.6 }), 0), 1.56, 1.54, WALL_Z + 0.245);
put(cyl(0.004, 0.004, 0.3, M.steel, 8), 1.62, 1.72, WALL_Z + 0.15).rotation.z = -0.5;
const pot = put(cyl(0.07, 0.055, 0.12, M.terracotta), 1.72, 1.92, WALL_Z + 0.17);
for (let k = 0; k < 7; k++) { const l = put(new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), M.leaf), 1.72 + Math.cos(k) * 0.06, 2.02 + (k % 3) * 0.04, WALL_Z + 0.17 + Math.sin(k) * 0.05); l.scale.set(1, 1.6, 0.5); l.rotation.set(k, k * 2, k); l.castShadow = true; }
const bust = new THREE.Group(); put(bust, 1.25, 1.42, WALL_Z + 0.18);
put(box(0.14, 0.03, 0.12, M.black, 0.01), 0, 0.015, 0, bust); put(cyl(0.03, 0.04, 0.18, M.black), 0, 0.12, 0, bust);
put(box(0.16, 0.07, 0.07, M.black, 0.03), 0, 0.2, 0, bust);
const neck = put(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.005, 10, 48, Math.PI), M.gold), 0, 0.2, 0.04, bust); neck.rotation.z = Math.PI;
put(new THREE.Mesh(new THREE.OctahedronGeometry(0.014), new THREE.MeshStandardMaterial({ color: 0x3f6fd0, roughness: 0.05, metalness: 0.2 })), 0, 0.135, 0.045, bust);

// LED clock
const clockTex = canvasTex(256, 96, () => {});
function drawClock() { redraw(clockTex, (g, w, h) => { g.fillStyle = '#120a08'; g.fillRect(0, 0, w, h); g.shadowColor = '#ff3a20'; g.shadowBlur = 18; g.fillStyle = '#ff6a4a'; g.font = 'bold 64px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(clockText(S.t), w / 2, h / 2 + 3); }); }
const clock = put(box(0.34, 0.14, 0.08, M.black, 0.015), 1.42, 2.02, WALL_Z + 0.16);
put(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.11), new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false })), 1.42, 2.02, WALL_Z + 0.201);

// CRT computer
const crt = new THREE.Group(); put(crt, -1.25, 0.9, -0.42); crt.rotation.y = 0.45;
put(box(0.46, 0.38, 0.4, M.beige, 0.05), 0, 0.24, 0, crt);
put(box(0.3, 0.24, 0.2, M.beige, 0.04), 0, 0.22, -0.24, crt);
put(box(0.5, 0.05, 0.4, M.beige, 0.02), 0, 0.025, 0.02, crt);
const crtTex = canvasTex(320, 240, (g, w, h) => {
  g.fillStyle = '#0f2a1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#7cf0a8'; g.font = 'bold 22px "Courier New", monospace';
  ['SUPPLIER ORDERS', '> scrap gold  $41/g', '> silver     $0.9/g', '> gem dealer  LOCKED', '  (reach Tier 2)_'].forEach((t, k) => g.fillText(t, 16, 38 + k * 40));
  g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 2);
});
put(new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.27), new THREE.MeshBasicMaterial({ map: crtTex, toneMapped: false })), 0, 0.25, 0.201, crt);
put(box(0.44, 0.025, 0.15, M.beige, 0.008), 0.02, 0.012, 0.34, crt);

// banker's lamp (with light)
const lamp = new THREE.Group(); put(lamp, 1.52, 0.9, -0.45); lamp.rotation.y = -0.6;
put(cyl(0.1, 0.11, 0.025, M.brass), 0, 0.012, 0, lamp);
put(cyl(0.008, 0.008, 0.32, M.brass, 12), 0, 0.17, 0, lamp);
const shade = put(new THREE.Mesh(new THREE.SphereGeometry(0.12, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.25, metalness: 0.15, side: THREE.DoubleSide })), 0, 0.34, 0.03, lamp);
shade.scale.set(1.25, 0.75, 1); shade.castShadow = true;
put(new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe2b0 })), 0, 0.33, 0.03, lamp);

// corkboard on left side wall + rent note
const cork = put(box(0.04, 0.6, 0.9, M.cork, 0.01), -1.88, 1.65, -0.45);
const rent = put(new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshStandardMaterial({ map: canvasTex(220, 140, (g, w, h) => { g.fillStyle = '#f7d9a8'; g.fillRect(0, 0, w, h); g.fillStyle = '#22181a'; g.font = '30px "Patrick Hand", cursive'; g.fillText('Rent $150', 16, 52); g.fillText('due Friday!', 16, 100); }), roughness: 0.9 })), -1.855, 1.78, -0.72);
rent.rotation.y = Math.PI / 2; rent.rotation.z = 0.06;

// ---------- clickable tools ----------
const tools = {};
function tool(key, group, tagOffsetY = 0.12) { group.traverse((o) => { if (o.isMesh) o.userData.tool = key; }); tools[key] = { group, tagY: tagOffsetY }; scene.add(group); return group; }
// scale
const scaleG = new THREE.Group(); scaleG.position.set(-1.0, 0.9, 0.1); scaleG.rotation.y = 0.25;
put(box(0.3, 0.06, 0.24, M.steel, 0.02), 0, 0.03, 0, scaleG);
put(cyl(0.09, 0.09, 0.012, M.steel), 0, 0.068, -0.02, scaleG);
const scaleTex = canvasTex(200, 64, () => {});
const scaleScreen = put(new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.04), new THREE.MeshBasicMaterial({ map: scaleTex, toneMapped: false })), 0, 0.035, 0.1205, scaleG);
function drawScale() { redraw(scaleTex, (g, w, h) => { g.fillStyle = '#16261c'; g.fillRect(0, 0, w, h); g.fillStyle = '#7cf0a8'; g.font = 'bold 40px "Courier New", monospace'; g.textAlign = 'right'; g.textBaseline = 'middle'; const c = CUSTOMERS[S.i]; g.fillText(c && S.used.scale ? c.grams : '0.0 g', w - 12, h / 2 + 2); }); }
tool('scale', scaleG, 0.16);
// acid kit
const acidG = new THREE.Group(); acidG.position.set(-0.78, 0.9, -0.28); acidG.rotation.y = 0.15;
put(box(0.3, 0.05, 0.12, M.shelf, 0.012), 0, 0.025, 0, acidG);
[[0xe8b83e, -0.09], [0xc8cdd2, 0], [0xd46a5a, 0.09]].forEach(([col, x]) => {
  put(cyl(0.03, 0.032, 0.11, new THREE.MeshStandardMaterial({ color: col, roughness: 0.15, transparent: true, opacity: 0.85 })), x, 0.1, 0, acidG);
  put(cyl(0.014, 0.018, 0.04, M.black, 16), x, 0.175, 0, acidG);
});
tool('acid', acidG, 0.25);
// loupe (hand magnifier)
const loupeG = new THREE.Group(); loupeG.position.set(-0.55, 0.915, 0.32); loupeG.rotation.set(0, 0.6, 0);
const rim = put(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 16, 48), M.black), 0, 0, 0, loupeG); rim.rotation.x = Math.PI / 2; rim.castShadow = true;
const lens = put(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.008, 48), new THREE.MeshStandardMaterial({ color: 0xcfe8f0, transparent: true, opacity: 0.35, roughness: 0.02, metalness: 0.3, envMapIntensity: 3 })), 0, 0, 0, loupeG);
const handle = put(cyl(0.014, 0.016, 0.16, new THREE.MeshStandardMaterial({ color: 0x3a2a30, roughness: 0.5 })), 0.14, 0, 0, loupeG); handle.rotation.z = Math.PI / 2;
tool('loupe', loupeG, 0.1);
// hot sheet clipboard on corkboard
const hotG = new THREE.Group(); hotG.position.set(-1.28, 1.62, WALL_Z + 0.09); hotG.rotation.z = 0.04;
put(box(0.24, 0.32, 0.012, new THREE.MeshStandardMaterial({ color: 0xb8864e, roughness: 0.7 }), 0.01), 0, 0, 0, hotG);
put(box(0.08, 0.03, 0.02, M.steel, 0.005), 0, 0.15, 0.01, hotG);
const hotTex = canvasTex(256, 320, (g, w, h) => { g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#8e2a1a'; g.font = '900 34px Nunito, sans-serif'; g.textAlign = 'center'; g.fillText('HOT SHEET', w / 2, 52); g.font = '22px Nunito, sans-serif'; g.fillText('reported stolen', w / 2, 84); g.fillStyle = '#22181a'; for (let k = 0; k < 7; k++) g.fillRect(28, 120 + k * 26, 120 + ((k * 37) % 70), 6); });
put(new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.25), new THREE.MeshStandardMaterial({ map: hotTex, roughness: 0.9 })), 0, -0.015, 0.0075, hotG);
tool('hot', hotG, 0.24);

// ---------- appraisal notepad on a stand ----------
const noteTex = canvasTex(512, 640, () => {});
const noteG = new THREE.Group(); put(noteG, 0.95, 0.86, 0.22); noteG.rotation.set(0, -0.3, 0);
const board = put(box(0.4, 0.5, 0.015, new THREE.MeshStandardMaterial({ color: 0xb8864e, roughness: 0.7 }), 0.01), 0, 0.2, 0, noteG); board.rotation.x = -0.6;
const note = put(new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.45), new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.95 })), 0, 0.2 + 0.006, 0.006, noteG); note.rotation.x = -0.6;
note.position.y = 0.2 + Math.cos(0.6) * 0.009 - 0.0; note.position.z = Math.cos(0.6) * 0.009;
function drawNote() {
  const c = CUSTOMERS[S.i];
  redraw(noteTex, (g, w, h) => {
    g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#cfe0ee'; g.lineWidth = 2; for (let y = 96; y < h; y += 52) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = '#e8a8a0'; g.beginPath(); g.moveTo(56, 0); g.lineTo(56, h); g.stroke();
    g.fillStyle = '#22181a'; g.font = '50px "Patrick Hand", cursive'; g.fillText(c ? c.item : 'Closed', 66, 74);
    if (!c) return;
    let y = 138;
    TOOLS.forEach(([k, , f]) => {
      g.font = '36px "Patrick Hand", cursive'; g.fillStyle = '#5a4a40'; g.fillText(f, 66, y);
      const v = S.used[k] ? c.facts[f] : '?'; g.fillStyle = /FAKE|MATCH|home/.test(v) ? '#a8221a' : '#22181a'; g.font = '38px "Patrick Hand", cursive'; g.textAlign = 'right'; g.fillText(v, w - 16, y); g.textAlign = 'left'; y += 52;
    });
    c.tells.forEach((t) => { g.fillStyle = '#a8221a'; g.font = '34px "Patrick Hand", cursive'; g.fillText('! ' + t, 66, y); y += 46; });
    g.fillStyle = '#22181a'; g.fillRect(60, h - 80, w - 80, 3);
    g.font = '38px "Patrick Hand", cursive'; g.fillText('Worth?', 66, h - 30);
    g.fillStyle = '#1e5a3e'; g.font = '52px "Patrick Hand", cursive'; g.textAlign = 'right'; g.fillText(estimate(), w - 16, h - 28); g.textAlign = 'left';
  });
}

// ---------- the piece on the mat ----------
const piece = new THREE.Group(); put(piece, 0, 0.93, 0.02);
function gemMat(color) { return new THREE.MeshStandardMaterial({ color, roughness: 0.04, metalness: 0.15, envMapIntensity: 3, flatShading: true }); }
function buildPiece(c) {
  piece.clear(); if (!c) return;
  const metal = c.metal ? new THREE.MeshStandardMaterial({ color: c.metal, metalness: 1, roughness: 0.2, envMapIntensity: 2.4 }) : null;
  if (c.kind === 'ring') {
    const rg = new THREE.Group(); put(rg, 0, 0, 0, piece); rg.rotation.x = -0.5;
    const band = put(new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 24, 64), metal), 0, 0.055, 0, rg); band.castShadow = true;
    put(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.02, 6), metal), 0, 0.118, 0, rg);
    const gem = put(new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), gemMat(c.stone)), 0, 0.142, 0, rg); gem.scale.y = 0.8; gem.castShadow = true;
  } else if (c.kind === 'chain') {
    const pts = []; for (let k = 0; k <= 40; k++) { const a = k / 40; pts.push(new THREE.Vector3(-0.3 + a * 0.6, 0.008, Math.sin(a * Math.PI) * 0.16 - 0.06 + Math.sin(a * 18) * 0.01)); }
    const curve = new THREE.CatmullRomCurve3(pts);
    for (let k = 0; k < 60; k++) { const p = curve.getPoint(k / 59); const link = put(new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0028, 8, 16), metal), p.x, p.y, p.z, piece); link.rotation.set(Math.PI / 2 + (k % 2) * 1.2, 0, k * 0.3); link.castShadow = true; }
  } else if (c.kind === 'stone') {
    const gem = put(new THREE.Mesh(new THREE.DodecahedronGeometry(0.05, 0), gemMat(c.stone)), 0, 0.04, 0, piece); gem.scale.set(1.2, 0.8, 1); gem.rotation.set(0.4, 0.3, 0.2); gem.castShadow = true;
  } else if (c.kind === 'bracelet') {
    const ring = put(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.006, 12, 96), metal), 0, 0.012, 0, piece); ring.rotation.x = Math.PI / 2; ring.scale.set(1, 0.7, 1);
    for (let k = 0; k < 36; k++) { const a = (k / 36) * Math.PI * 2; const d = put(new THREE.Mesh(new THREE.OctahedronGeometry(0.009, 0), gemMat(0xffffff)), Math.cos(a) * 0.11, 0.02, Math.sin(a) * 0.077, piece); d.rotation.y = a; }
  }
}

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0xffd9b0, 0x2a1a10, 0.45));
const dusk = new THREE.DirectionalLight(0xffa070, 2.2); dusk.position.set(-1.2, 3.2, -4.5); dusk.target.position.set(0.2, 0.9, 0.3); scene.add(dusk, dusk.target);
dusk.castShadow = true; dusk.shadow.mapSize.set(2048, 2048); Object.assign(dusk.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 12 }); dusk.shadow.bias = -0.0005; dusk.shadow.normalBias = 0.02;
const pendant = new THREE.PointLight(0xffc27a, 3.2, 4.5, 1.6); pendant.position.set(0, 2.35, 0.15); pendant.castShadow = true; pendant.shadow.mapSize.set(1024, 1024); pendant.shadow.bias = -0.002; scene.add(pendant);
const bulb = put(new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffe6b0 })), 0, 2.38, 0.15);
put(new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xc8962e, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide })), 0, 2.46, 0.15);
put(cyl(0.006, 0.006, 0.6, M.black, 8), 0, 2.8, 0.15);
const lampLight = new THREE.SpotLight(0xffc98a, 6, 2.5, 0.9, 0.6, 1.4); lampLight.position.set(1.5, 1.22, -0.43); lampLight.target.position.set(0.9, 0.9, 0.15); lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); scene.add(lampLight, lampLight.target);
const neon = new THREE.PointLight(0xff6fa0, 1.2, 3, 2); neon.position.set(0.7, 1.9, -1.6); scene.add(neon);
const fill = new THREE.PointLight(0x6e86c8, 0.6, 5, 2); fill.position.set(-1.4, 2.2, 0.8); scene.add(fill);

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
const tagEls = {};
TOOLS.filter(([k]) => tools[k]).forEach(([k, label]) => { const el = document.createElement('div'); el.className = 'tag'; el.textContent = label; $('tags').appendChild(el); tagEls[k] = el; });
function estimate() {
  const c = CUSTOMERS[S.i]; if (!c) return '';
  const n = Object.keys(S.used).length, spread = [0.5, 0.3, 0.15, 0.08, 0.04, 0][n];
  const center = c.risk !== 'fake' || S.used[c.key] ? c.worth : c.looks;
  return spread === 0 ? '$' + center : '$' + round5(center * (1 - spread)) + '–' + round5(center * (1 + spread));
}
function useTool(k) {
  const c = CUSTOMERS[S.i]; if (!c || S.used[k] || S.t + 10 > CLOSE) return;
  const f = TOOLS.find((x) => x[0] === k);
  S.used = { ...S.used, [k]: true }; S.t += 10; S.log = f[1] + ': ' + c.facts[f[2]] + '.';
  if (k === 'loupe') { piece.userData.zoom = 1; }
  sync();
}
async function next(log) {
  S.i += 1; S.t += 15;
  const late = S.t >= CLOSE && S.i < CUSTOMERS.length;
  if (S.t >= CLOSE) { S.i = CUSTOMERS.length; S.t = CLOSE; }
  const c = CUSTOMERS[S.i];
  S.offer = c ? c.ask : 0; S.haggles = 0; S.used = {}; S.line = c ? c.say : '';
  S.log = c ? log : log + (late ? ' It’s 6:00. The rest of the line goes home.' : ' That’s everyone today.');
  fadeTo = 0; await new Promise((r) => setTimeout(r, 320));
  await paintCustomer(c); buildPiece(c); fadeTo = 1; sync();
}
function sync() {
  const c = CUSTOMERS[S.i], has = !!c, left = has ? c.patience - S.haggles : 0;
  $('hud').innerHTML = `Corner Counter · Day 3 <span>Cash <b>$${S.cash}</b></span><span>Rep ${S.rep}</span><span>Customer ${Math.min(S.i + 1, CUSTOMERS.length)}/${CUSTOMERS.length}</span>`;
  $('bubble').style.opacity = has ? 1 : 0;
  $('who').textContent = has ? c.name + ' · patience ' + (left > 0 ? '●'.repeat(left) : 'gone') : '';
  $('line').textContent = S.line;
  $('log').textContent = S.log;
  $('actions').style.display = has ? 'flex' : 'none';
  $('buy').textContent = 'Buy for $' + S.offer;
  $('haggle').textContent = 'Haggle to $' + (has ? round5(S.offer * 0.85) : 0);
  $('askid').disabled = !has || !!S.used.id || S.t + 10 > CLOSE;
  Object.entries(tagEls).forEach(([k, el]) => { const done = has && S.used[k]; el.textContent = TOOLS.find((x) => x[0] === k)[1] + (done ? ' ✓' : ''); el.className = 'tag' + (done ? ' done' : '') + (!has || S.t + 10 > CLOSE ? ' off' : ''); });
  drawClock(); drawScale(); drawNote();
  const lg = $('ledger');
  if (has) { lg.style.display = 'none'; return; }
  let total = 0;
  const rows = S.bought.map((b) => {
    const k = CUSTOMERS[b.ci]; let note, col, delta, v;
    if (k.risk === 'stolen') { v = -b.paid; note = 'A detective came by. Stolen: seized, no refund. Rep −4.'; col = '#8e2a1a'; }
    else { v = k.worth - b.paid; note = k.risk === 'fake' ? k.facts[k.key === 'acid' ? 'Metal' : 'Stone'] + ' Worth about $' + k.worth + '.' : 'Genuine. Worth about $' + k.worth + ' before crafting.'; col = v >= 0 && k.risk !== 'fake' ? '#1e5a3e' : '#8e2a1a'; }
    total += v; delta = (v >= 0 ? '+$' : '−$') + Math.abs(v);
    return `<div class="row"><div><div>${k.item}</div><div class="note" style="color:${col}">${note}</div></div><div style="color:${col};font-size:22px">${delta}</div></div>`;
  }).join('');
  lg.innerHTML = `<h2>End of day ledger</h2>${rows || '<div style="font-size:18px">You bought nothing today. Safe, but the case is empty.</div>'}<div style="font-size:22px">Net on today’s buys: ${(total >= 0 ? '+$' : '−$') + Math.abs(total)}</div>`;
  lg.style.display = 'flex';
}
$('buy').onclick = () => { const c = CUSTOMERS[S.i]; if (!c) return; if (S.cash < S.offer) { S.log = 'Not enough cash for that.'; return sync(); } S.cash -= S.offer; S.inv += 1; S.bought.push({ ci: S.i, paid: S.offer }); next('Bought the ' + c.item.toLowerCase() + ' for $' + S.offer + '. Into the back room.'); };
$('haggle').onclick = () => { const c = CUSTOMERS[S.i]; if (!c) return; const left = c.patience - S.haggles; if (left <= 0) { S.rep -= 1; return next('They had enough and walked out. Rep −1.'); } const o = round5(S.offer * 0.85); S.offer = o; S.haggles += 1; S.line = left === 1 ? 'Fine. $' + o + '. Last offer.' : 'Hmm… OK. $' + o + '.'; S.log = 'You talked them down to $' + o + '.'; sync(); };
$('askid').onclick = () => useTool('id');
$('pass').onclick = () => { const c = CUSTOMERS[S.i]; if (c) next('You passed on the ' + c.item.toLowerCase() + '.'); };
$('restart').onclick = async () => { S = START(); await paintCustomer(CUSTOMERS[0]); buildPiece(CUSTOMERS[0]); fadeTo = 1; sync(); };

// ---------- picking + hover ----------
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), parallax = new THREE.Vector2();
let hovered = null;
function pick(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(Object.values(tools).map((t) => t.group), true)[0];
  return hit ? hit.object.userData.tool : null;
}
renderer.domElement.addEventListener('pointermove', (e) => {
  parallax.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  const k = pick(e); hovered = k; renderer.domElement.style.cursor = k ? 'pointer' : 'default';
});
renderer.domElement.addEventListener('click', (e) => { const k = pick(e); if (k) useTool(k); });

// ---------- loop ----------
let fadeTo = 1, fade = 1;
const clk = new THREE.Clock(), tmp = new THREE.Vector3();
function frame() {
  const dt = Math.min(clk.getDelta(), 0.05), t = clk.elapsedTime;
  fade += (fadeTo - fade) * Math.min(1, dt * 8);
  customer.material.opacity = fade; customer.position.y = 1.42 - (1 - fade) * 0.15 + Math.sin(t * 1.6) * 0.004;
  piece.rotation.y = Math.sin(t * 0.5) * 0.9; piece.visible = fade > 0.05;
  camera.position.set(CAM_BASE.x + parallax.x * 0.06, CAM_BASE.y - parallax.y * 0.03, CAM_BASE.z);
  camera.lookAt(LOOK);
  Object.entries(tools).forEach(([k, tl]) => {
    const lift = hovered === k && !S.used[k] ? 0.012 : 0;
    tl.group.userData.base ??= tl.group.position.y;
    tl.group.position.y += (tl.group.userData.base + lift - tl.group.position.y) * Math.min(1, dt * 12);
    tl.group.getWorldPosition(tmp); tmp.y += tl.tagY; tmp.project(camera);
    const el = tagEls[k]; if (el) { el.style.left = ((tmp.x + 1) / 2) * innerWidth + 'px'; el.style.top = ((1 - tmp.y) / 2) * innerHeight + 'px'; }
  });
  pendant.intensity = 3.2 + Math.sin(t * 7) * 0.04;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

(async () => {
  try { await Promise.all([document.fonts.load('30px "Patrick Hand"'), document.fonts.load('900 30px Nunito')]); } catch (e) { /* fonts optional */ }
  redraw(streetTex, streetTex.userData.draw); redraw(matTex, matTex.userData.draw);
  await paintCustomer(CUSTOMERS[0]); buildPiece(CUSTOMERS[0]); sync();
  $('loading').remove();
  window.__ready = true;
  frame();
})();

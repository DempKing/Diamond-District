// Diamond District: the mine under the back room. A lantern-lit rock face; click it to swing the pick.
// Rules (swings per day, what turns up, levels) live in shared/lapidary.js; this file is rendering, animation and input.
import * as THREE from 'three';
import { load, save, GEMS, seeded, dayName } from './shared/state.js';
import { woodTex, roomMapped, rockMaps, shopEnvironment, dustMotes, createFx } from './shared/look.js';
import { icon } from './shared/icons.js';
import { installMenu } from './shared/menu.js';
import { tutorial } from './shared/tutorial.js';
import { music, sfx, synth, preload } from './shared/audio.js';
import { has } from './shared/fittings.js';
import { LEVELS, pickW, swingsPerDay, hitFor, HITS, VEIN_FULL, glintChance, mineToday, swingsLeft, swing, levelOpen, storyChapter, CHAPTERS, describeRough, roughValue } from './shared/lapidary.js';
music('night'); preload(['click', 'good', 'page', 'cash']);

const S = load();
const $ = (id) => document.getElementById(id);
const money = (v) => '$' + Math.round(v).toLocaleString();

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const fx = createFx(renderer, { bloom: 0.75, threshold: 0.8, vignette: 0.55, lift: 0x0c1a24 }); // bloom, grade and vignette (shared/look.js)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0807);
scene.fog = new THREE.Fog(0x0b0807, 2.5, 7);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = shopEnvironment(pmrem);
scene.environmentIntensity = 0.16;

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.03, 30);
const CAM = { pos: new THREE.Vector3(0, 1.45, 1.35), look: new THREE.Vector3(0, 1.2, -0.7) };
// the way in: from just under the hole in the floor, looking down the ladder
const HOLE = new THREE.Vector3(-1.05, 2.62, 0.55);
const CAM_TOP = { pos: new THREE.Vector3(-0.85, 2.45, 0.95), look: new THREE.Vector3(-0.4, 0.4, -0.1) };
scene.add(camera);

// ---------- textures ----------
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const LEVEL_LOOK = [ // rock colour, air colour and the cool light from deeper in the tunnel, per level
  { tint: 0xd9b48c, fog: 0x0d0f10, deep: 0x5f8fa0 },
  { tint: 0xb9a893, fog: 0x0a0f12, deep: 0x4f8f8a },
  { tint: 0x8fa9c4, fog: 0x070d16, deep: 0x4f78d8 },
  { tint: 0xc98873, fog: 0x120808, deep: 0xb0485a },
];

// ---------- the cave ----------
// value noise for the rock surfaces
function noise3(x, y, z) { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); }
function smooth(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const f = (t) => t * t * (3 - 2 * t), u = f(xf), v = f(yf), w = f(zf);
  const L = (a, b, t) => a + (b - a) * t, n = (a, b, c) => noise3(xi + a, yi + b, zi + c);
  return L(L(L(n(0, 0, 0), n(1, 0, 0), u), L(n(0, 1, 0), n(1, 1, 0), u), v), L(L(n(0, 0, 1), n(1, 0, 1), u), L(n(0, 1, 1), n(1, 1, 1), u), v), w);
}
const fbm = (x, y, z) => smooth(x, y, z) * 0.6 + smooth(x * 2.3, y * 2.3, z * 2.3) * 0.3 + smooth(x * 5.1, y * 5.1, z * 5.1) * 0.1;

const rockMat = new THREE.MeshStandardMaterial({ color: LEVEL_LOOK[0].tint, roughness: 0.9, metalness: 0, ...rockMaps([2, 1.4]), normalScale: new THREE.Vector2(1.3, 1.3) });
// tunnel shell: a squashed, lumpy sphere seen from inside, with a gap in the roof where the ladder comes down
{
  let geo = new THREE.IcosahedronGeometry(1, 5).toNonIndexed();
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + (fbm(v.x * 2 + 5, v.y * 2, v.z * 2) - 0.5) * 0.35;
    v.set(v.x * 2.1 * k, v.y * 1.6 * k + 1.1, v.z * 2.6 * k - 0.2);
    if (v.y < 0) v.y = 0;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // cut the roof open over the ladder
  const keep = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
    if (cy > 1.9 && Math.abs(cx - HOLE.x) < 0.42 && Math.abs(cz - HOLE.z) < 0.42) continue;
    keep.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  // planar-ish UVs so the rock texture wraps
  const uv = []; for (let i = 0; i < keep.length; i += 3) uv.push(Math.atan2(keep[i], keep[i + 2]) * 4 / Math.PI, keep[i + 1] * 0.8); // 8 repeats round, so the seam tiles
  for (let i = 0; i < uv.length; i += 6) for (const k of [2, 4]) { const d = uv[i + k] - uv[i]; if (Math.abs(d) > 4) uv[i + k] -= Math.sign(d) * 8; }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const shell = new THREE.Mesh(geo, rockMat.clone()); shell.material.side = THREE.BackSide; shell.receiveShadow = true;
  scene.add(shell);
}
// floor: packed dirt with a few loose stones
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 40), new THREE.MeshStandardMaterial({ color: 0x8f7a64, roughness: 0.95, ...rockMaps([3, 3]) }));
floor.rotation.x = -Math.PI / 2; floor.position.y = 0.005; floor.receiveShadow = true; scene.add(floor);
{
  const r = seeded(41), g = new THREE.DodecahedronGeometry(1, 0);
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(g, rockMat); const s = 0.03 + r() * 0.09;
    m.scale.set(s * (1 + r()), s * 0.7, s * (1 + r())); m.position.set((r() - 0.5) * 2.6, s * 0.3, -0.6 + r() * 1.4); m.rotation.set(r() * 3, r() * 3, 0);
    m.castShadow = m.receiveShadow = true; scene.add(m);
  }
}

// the rock face you dig at: a displaced plane, rebuilt per level
const FACE = { w: 2.6, h: 1.9, z: -0.75, y0: 0.15 };
const faceH = (x, y) => (fbm(x * 1.6 + 11, y * 1.6, 3) - 0.5) * 0.32 + (fbm(x * 6, y * 6, 9) - 0.5) * 0.05;
const faceGeo = new THREE.PlaneGeometry(FACE.w, FACE.h, 90, 70);
{
  const p = faceGeo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const edge = Math.max(Math.abs(x) / (FACE.w / 2), Math.abs(y) / (FACE.h / 2)); p.setZ(i, faceH(x, y) - Math.pow(edge, 5) * 1.5); }
  faceGeo.computeVertexNormals();
}
const face = new THREE.Mesh(faceGeo, rockMat); face.position.set(0, FACE.y0 + FACE.h / 2, FACE.z); face.receiveShadow = face.castShadow = true; scene.add(face);
const faceZ = (x, y) => FACE.z + faceH(x, y - FACE.y0 - FACE.h / 2);

// ---------- ladder, the hole, the lantern ----------
const wood = new THREE.MeshStandardMaterial({ map: woodTex('#7a5232', '40,20,8', 9, 1, 512, 128, { figure: 0.8 }), roughness: 0.8 });
const ladder = new THREE.Group(); ladder.position.set(HOLE.x, 0, HOLE.z); ladder.rotation.set(-0.16, 0.5, 0); scene.add(ladder);
for (const x of [-0.19, 0.19]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3.0, 0.05), wood); rail.position.set(x, 1.5, 0); rail.castShadow = true; ladder.add(rail); }
for (let i = 0; i < 9; i++) { const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 8), wood); rung.rotation.z = Math.PI / 2; rung.position.set(0, 0.25 + i * 0.3, 0); rung.castShadow = true; ladder.add(rung); }
// floorboards around the hole, lit from the back room above
const boards = new THREE.Group(); boards.position.set(HOLE.x, 2.75, HOLE.z); scene.add(boards);
const boardMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.8 });
for (let i = -3; i <= 3; i++) { if (Math.abs(i) <= 1) continue; const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 1.4), boardMat); b.position.set(i * 0.17, 0, 0); boards.add(b); }
for (const z of [-0.45, 0.45]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.5), boardMat); b.position.set(0, 0, z * 1.5); boards.add(b); }
const broken = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.5), boardMat); broken.position.set(0.17, -0.12, 0.1); broken.rotation.set(0.5, 0, 0.3); boards.add(broken);
const skylight = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.6), new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }));
skylight.rotation.x = Math.PI / 2; skylight.position.set(HOLE.x, 2.86, HOLE.z); scene.add(skylight);
const holeLight = new THREE.SpotLight(0xffd2a0, 6, 5, 0.6, 0.7, 1.3); holeLight.position.set(HOLE.x, 2.85, HOLE.z); holeLight.target.position.set(HOLE.x + 0.3, 0, HOLE.z - 0.2); scene.add(holeLight, holeLight.target);

// pit props: two posts and a crossbeam that frame the rock face, and a stretch of old cart track in front of it
const beamMat = roomMapped(new THREE.MeshStandardMaterial({ map: woodTex('#6b4a30', '36,18,8', 23, 1, 512, 256, { figure: 0.95 }), roughness: 0.86 }), [0.9, 0.3]);
const postMat = roomMapped(new THREE.MeshStandardMaterial({ map: beamMat.map, roughness: 0.86 }), [0.9, 0.3], true);
const ironMat = new THREE.MeshStandardMaterial({ color: 0x5a4a42, roughness: 0.55, metalness: 0.8 });
const timber = (w, h, d, x, y, z, rz = 0, mt = beamMat) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); o.position.set(x, y, z); o.rotation.z = rz; o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
timber(0.17, 2.2, 0.17, -1.22, 1.05, -0.42, 0.05, postMat); timber(0.17, 2.2, 0.17, 1.24, 1.05, -0.42, -0.04, postMat); timber(2.8, 0.18, 0.2, 0, 2.12, -0.42, 0.015);
timber(0.09, 0.6, 0.09, -0.98, 1.87, -0.42, -0.75, postMat); timber(0.09, 0.6, 0.09, 1.0, 1.87, -0.42, 0.75, postMat);
for (let i = 0; i < 6; i++) timber(0.72, 0.04, 0.1, 0.35, 0.02, -0.42 + i * 0.27, 0).rotation.y = 0.05 * Math.sin(i * 5);
for (const x of [0.12, 0.58]) timber(0.03, 0.045, 1.7, x, 0.06, 0.22, 0, ironMat);

// lantern on a nail by the face: the main light, with a flicker
const lanternG = new THREE.Group(); lanternG.position.set(0.95, 1.75, -0.35); scene.add(lanternG);
const brass = new THREE.MeshStandardMaterial({ color: 0x8a6a30, roughness: 0.4, metalness: 0.9 });
const at = (m, y) => { m.position.y = y; lanternG.add(m); return m; };
at(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.02, 16), brass), -0.1);
at(new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.06, 16), brass), 0.1);
at(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 6, 16), brass), 0.15);
const glassM = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.18, 16, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb050).multiplyScalar(2.4), transparent: true, opacity: 0.9, fog: false }));
lanternG.add(glassM);
const lantern = new THREE.PointLight(0xffb060, 5, 6, 1.5); lantern.castShadow = true; lantern.shadow.mapSize.set(1024, 1024); lantern.shadow.bias = -0.012; lantern.shadow.normalBias = 0.07; lanternG.add(lantern);
const fillL = new THREE.PointLight(0x5f8fa0, 1.5, 4.5, 1.6); fillL.position.set(-0.2, 1.9, 1.2); scene.add(fillL);
const motes = dustMotes({ n: 80, box: [1.2, 0.9, 0.9], at: [0.2, 1.3, 0.1], size: 0.007, opacity: 0.5 }); scene.add(motes);
scene.add(new THREE.HemisphereLight(0x7a98a4, 0x140c08, 0.45));

// ---------- ore spots ----------
// a glint is a little cluster of crystals poking out of the rock; the colour hints at what's in it
const glintTex = canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,250,230,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(w / 2 - 1, 4, 2, w - 8); g.fillRect(4, w / 2 - 1, w - 8, 2); });
const spotsG = new THREE.Group(); scene.add(spotsG);
let spots = [];
const crystalGeo = new THREE.OctahedronGeometry(1, 0);
function crystalMat(color) { return new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, metalness: 0, transmission: 0.3, thickness: 0.02, emissive: new THREE.Color(color).multiplyScalar(0.25), envMapIntensity: 2 }); }
function buildSpots() {
  spotsG.clear(); spots = [];
  const m = mineToday(S), L = LEVELS[m.level], r = seeded(S.day * 131 + m.level * 977 + 5), luck = seeded(S.day * 257 + m.level * 1409 + (S.seed || 0) % 9973);
  for (let i = 0; i < 5; i++) {
    const key = m.level + ':' + i;
    let x, y; // spread out, and well inside the rock face
    for (let k = 0; k < 9; k++) { x = (r() - 0.5) * (FACE.w - 1.15); y = FACE.y0 + 0.4 + r() * (FACE.h - 0.85); if (spots.every((s) => Math.hypot(s.position.x - x, s.position.y - y) > 0.3)) break; }
    const kind = pickW(r, L.table); // glint colours follow how common each stone is
    const g = new THREE.Group(); g.position.set(x, y, faceZ(x, y) + 0.005);
    const dug = m.dug.includes(key), roll = luck(), dud = has(S, 'lamp') && roll >= glintChance(m.level); // the carbide lamp gives plain mica away
    if (!dug) {
      const mat = crystalMat(dud ? 0x4a4640 : GEMS[kind].color);
      for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(crystalGeo, mat); const s = 0.012 + r() * 0.014; c.scale.set(s, s * 1.7, s); c.position.set((r() - 0.5) * 0.04, (r() - 0.5) * 0.04, 0.008); c.rotation.set(r() * 2, r() * 2, r() * 2); c.castShadow = true; g.add(c); }
      if (!dud) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, color: GEMS[kind].color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      sp.scale.setScalar(0.09); sp.position.z = 0.02; g.add(sp); g.userData.sprite = sp; }
    } else { // an empty pocket where the stone came out
      const pit = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), new THREE.MeshBasicMaterial({ color: 0x0a0604 })); pit.position.z = 0.004; g.add(pit);
    }
    g.userData = { ...g.userData, key, dug, kind, roll, dud, phase: r() * 6.28 };
    spotsG.add(g); spots.push(g);
  }
}
function applyLevelLook() {
  const lk = LEVEL_LOOK[mineToday(S).level] || LEVEL_LOOK[0];
  rockMat.color.set(lk.tint); fillL.color.set(lk.deep);
  scene.traverse((o) => { if (o.isMesh && o.material.side === THREE.BackSide) o.material.color.set(lk.tint); });
  scene.fog.color.set(lk.fog); scene.background.set(lk.fog);
}

// ---------- the pick (held in front of the camera) ----------
const pick = new THREE.Group(); camera.add(pick);
const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.62, 10), new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.7 }));
handle.position.y = 0.31; pick.add(handle);
const steel = new THREE.MeshStandardMaterial({ color: 0x77797c, roughness: 0.45, metalness: 0.85 });
const head = new THREE.Group(); head.position.y = 0.6; pick.add(head);
for (const sgn of [-1, 1]) { const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.24, 8), steel); tip.rotation.z = sgn * (Math.PI / 2 + 0.25); tip.position.set(sgn * 0.12, -0.015, 0); head.add(tip); }
head.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.05), steel));
pick.traverse((o) => { if (o.isMesh) o.castShadow = true; });
const PICK_REST = { pos: new THREE.Vector3(0.38, -0.55, -0.55), rot: new THREE.Euler(-0.2, -0.3, -0.35) };
pick.position.copy(PICK_REST.pos); pick.rotation.copy(PICK_REST.rot);

// ---------- effects: dust, flying chips, the found stone ----------
const dust = [];
const dustTex = canvasTex(32, 32, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(220,200,170,.7)'); gr.addColorStop(1, 'rgba(220,200,170,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
function burst(p, n = 14, color = 0xc8b090) {
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, color, transparent: true, depthWrite: false }));
    s.position.copy(p); s.scale.setScalar(0.04 + Math.random() * 0.05); scene.add(s);
    dust.push({ o: s, v: new THREE.Vector3((Math.random() - 0.5) * 0.9, Math.random() * 0.6, 0.3 + Math.random() * 0.6), life: 0.6 + Math.random() * 0.6, t: 0 });
  }
  for (let i = 0; i < 5; i++) {
    const c = new THREE.Mesh(new THREE.DodecahedronGeometry(0.012 + Math.random() * 0.015, 0), rockMat); c.position.copy(p); c.castShadow = true; scene.add(c);
    dust.push({ o: c, v: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.4 + Math.random() * 0.6, 0.4 + Math.random() * 0.5), life: 1.4, t: 0, solid: true });
  }
}
function roughMesh(kind) { // a frosted, lumpy crystal: what rough looks like before the cutter gets it
  const geo = new THREE.IcosahedronGeometry(0.06, 1); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 0.75 + Math.random() * 0.45; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 1.15, p.getZ(i) * k); }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: GEMS[kind].color, roughness: 0.55, transmission: 0.35, thickness: 0.05, emissive: new THREE.Color(GEMS[kind].color).multiplyScalar(0.15), flatShading: true, envMapIntensity: 1.5 }));
}
let shown = null; // the stone floating in front of the camera

// ---------- tweens ----------
const tweens = new Set();
const easeIO = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function tween(dur, fn, ease = easeIO) { return new Promise((res) => tweens.add({ t: 0, dur, fn, ease, res })); }
let busy = false;

// ---------- HUD ----------
function hud() {
  const m = mineToday(S), left = swingsLeft(S);
  const st = (v, l, c = '') => `<span class="st ${c}"><b>${v}</b><i>${l}</i></span>`;
  const pips = [...Array(swingsPerDay(S))].map((_, i) => `<i${i < left ? '' : ' class="off"'}></i>`).join('');
  $('hud').innerHTML = `<span class="st"><span class="shop">${LEVELS[m.level].name}</span><i>${dayName(S.day)}, day ${S.day}</i></span><span class="st"><span class="pips">${pips}</span><i>${left} swings left today</i></span>` + st(m.today.length, 'found today') + `<span class="st" title="Every swing opens the crack a little more"><span class="crack"><i style="width:${Math.min(100, Math.round(100 * (m.vein || 0) / VEIN_FULL))}%"></i></span><i>to a crystal pocket</i></span>` + st(money(S.cash), 'cash', 'cash');
  const ch = storyChapter(S);
  $('levels').innerHTML = '<div class="t">The shaft<span>chapter ' + ch + '</span></div>' + LEVELS.map((L, i) => {
    const open = levelOpen(S, i);
    return `<button class="lvl${i === m.level ? ' on' : ''}" data-l="${i}" ${open ? '' : 'disabled'} type="button"><b>${open ? '' : icon('lock', 17)}${L.name}</b><span>${open ? L.blurb : 'Opens in chapter ' + L.chapter + ' (rep ' + CHAPTERS[L.chapter].rep + ', from day ' + CHAPTERS[L.chapter].day + ')'}</span></button>`;
  }).join('');
}
function say(t) { $('log').textContent = t; }
let findT = 0;
function showFind(list, pocket) {
  const f = $('find'), worth = list.reduce((a, st) => a + roughValue(st), 0);
  f.innerHTML = `<b>${pocket ? 'A crystal pocket!' : describeRough(list[0])}</b><span>${pocket ? list.map(describeRough).join(', ') + '. ' : ''}Worth about ${money(worth)} as rough. Get ${list.length > 1 ? 'them' : 'it'} cut to set or sell.</span>`;
  f.classList.add('on'); findT = pocket ? 5 : 3.2;
}
$('levels').addEventListener('click', (e) => {
  const b = e.target.closest('[data-l]'); if (!b || b.disabled || busy) return;
  const m = mineToday(S), l = +b.dataset.l; if (l === m.level) return;
  m.level = l; save(S); sfx('page'); applyLevelLook(); buildSpots(); hud();
  say(LEVELS[l].blurb);
});
for (const t of ['pointerdown', 'click']) { $('levels').addEventListener(t, (e) => e.stopPropagation()); $('up').addEventListener(t, (e) => e.stopPropagation()); }
$('up').onclick = () => { save(S); sfx('click'); climbUp(); };
async function climbUp() {
  busy = true; camGoal = null;
  const p0 = camera.position.clone(), l0 = camLook.clone(), p1 = HOLE.clone().add(new THREE.Vector3(0.1, 0.3, 0.2)), l1 = HOLE.clone().add(new THREE.Vector3(0.2, 1.5, -0.2));
  await tween(1.0, (k) => { camera.position.lerpVectors(p0, p1, k); camLook.lerpVectors(l0, l1, k); });
  location.href = 'bench.html';
}

// ---------- the timing ring: it closes on the mark, and the second tap brings the pick down ----------
const RING = { from: 104, mark: 30, time: 1.5 }; // px, seconds
let ringTap = null;
const ringEl = document.createElement('div'); ringEl.className = 'ring'; ringEl.innerHTML = '<i class="mark"></i><i class="band"></i><b></b>'; document.body.append(ringEl);
/** Resolves with 'perfect' | 'good' | 'glance'. */
async function ring(point) {
  const v = point.clone().project(camera), band = ringEl.children[1], word = ringEl.children[2];
  ringEl.style.left = (v.x + 1) / 2 * innerWidth + 'px'; ringEl.style.top = (1 - v.y) / 2 * innerHeight + 'px'; ringEl.className = 'ring on'; word.textContent = '';
  let r = RING.from, stop = false; ringTap = () => { stop = true; };
  await new Promise((res) => {
    const tw = { t: 0, dur: RING.time, ease: (x) => x, res, fn: (k) => { if (stop) { tw.t = tw.dur; return; } r = RING.from * (1 - k); band.style.width = band.style.height = 2 * r + 'px'; } };
    tweens.add(tw);
  });
  ringTap = null;
  const hit = stop ? hitFor((r - RING.mark) / RING.mark) : 'glance';
  word.textContent = HITS[hit].name; ringEl.className = 'ring on done ' + hit; setTimeout(() => { if (!ringTap) ringEl.className = 'ring'; }, 700);
  return hit;
}
addEventListener('keydown', (e) => { if (e.code === 'Space' && ringTap && !menu.isOpen) { e.preventDefault(); ringTap(); } });
function teach() {
  tutorial.placeAt([{ left: 14, bottom: 90 }, { left: 14, below: 14 }]);
  tutorial.tip('mineSwing');
  if (S.mine.found > 0) tutorial.tip('mineCut', { at: '#ddg-open' });
}

// ---------- input: swing the pick ----------
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
function aim(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera);
  const hitSpot = ray.intersectObjects(spots.filter((s) => !s.userData.dug), true)[0];
  if (hitSpot) { let g = hitSpot.object; while (g.parent !== spotsG) g = g.parent; return { point: g.getWorldPosition(new THREE.Vector3()), spot: g }; }
  const hit = ray.intersectObject(face, false)[0];
  if (hit) { // a near miss still counts as hitting the glint
    const near = spots.find((s) => !s.userData.dug && s.position.distanceTo(hit.point) < 0.07);
    return { point: near ? near.position.clone() : hit.point, spot: near || null };
  }
  return null;
}
renderer.domElement.addEventListener('pointermove', (e) => { if (menu.isOpen || busy) return; const a = aim(e); renderer.domElement.style.cursor = a ? (a.spot ? 'pointer' : 'crosshair') : 'default'; });
renderer.domElement.addEventListener('pointerdown', async (e) => {
  if (menu.isOpen || e.button !== 0 || $('intro').classList.contains('on')) return;
  if (ringTap) return ringTap();
  if (busy) return;
  const a = aim(e); if (!a) return;
  if (swingsLeft(S) <= 0) { say('Your arms are done for today. Come back tomorrow, or climb up and get to work.'); return; }
  busy = true;
  // swing: raise, then strike toward the point
  const local = camera.worldToLocal(a.point.clone());
  const back = { pos: new THREE.Vector3(0.32, -0.08, -0.4), rot: new THREE.Euler(0.9, -0.25, -0.2) };
  const hitPos = local.clone().multiplyScalar(0.55).add(new THREE.Vector3(0.05, -0.45, 0));
  const hitRot = new THREE.Euler(-1.25, -0.15 - local.x * 0.3, -0.1);
  const q0 = pick.quaternion.clone(), qb = new THREE.Quaternion().setFromEuler(back.rot), qh = new THREE.Quaternion().setFromEuler(hitRot), qr = new THREE.Quaternion().setFromEuler(PICK_REST.rot);
  const p0 = pick.position.clone();
  await tween(0.2, (k) => { pick.position.lerpVectors(p0, back.pos, k); pick.quaternion.slerpQuaternions(q0, qb, k); });
  const hit = a.spot ? await ring(a.point) : 'good';
  await tween(0.11, (k) => { pick.position.lerpVectors(back.pos, hitPos, k); pick.quaternion.slerpQuaternions(qb, qh, k); }, (x) => x * x);
  // impact
  const dice = a.spot ? [a.spot.userData.roll] : [];
  const r = swing(S, !!a.spot, () => dice.shift() ?? Math.random(), { hit, kind: a.spot?.userData.kind || null });
  const finds = [...r.pocket, r.stone].filter(Boolean);
  shake = r.pocket.length ? 0.12 : hit === 'perfect' ? 0.07 : 0.05;
  if (a.spot) { a.spot.userData.dug = true; mineToday(S).dug.push(a.spot.userData.key); }
  burst(a.point, r.pocket.length ? 40 : a.spot ? 10 : 16);
  if (finds.length) { synth('clink'); synth('rubble'); }
  else synth('pick');
  save(S);
  if (a.spot) { // the crystals break loose
    const sp = a.spot; [...sp.children].forEach((c) => { if (c.isMesh) { sp.remove(c); scene.add(c); c.position.copy(sp.localToWorld(c.position.clone())); dust.push({ o: c, v: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.5, 0.5), life: 1.2, t: 0, solid: true }); } else if (c.isSprite) sp.remove(c); });
    const pit = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), new THREE.MeshBasicMaterial({ color: 0x0a0604 })); pit.position.z = 0.004; sp.add(pit);
  }
  await tween(0.3, (k) => { pick.position.lerpVectors(hitPos, PICK_REST.pos, k); pick.quaternion.slerpQuaternions(qh, qr, k); });
  if (finds.length) {
    const best = finds.reduce((x, y) => (roughValue(y) > roughValue(x) ? y : x));
    sfx(r.pocket.length ? 'masterwork' : 'good', { vol: 0.6 });
    showFind(finds, r.pocket.length > 0); say(r.reason);
    // the stone pops out of the rock and floats up to you
    if (shown) camera.remove(shown);
    shown = roughMesh(best.kind); scene.add(shown); shown.position.copy(a.point);
    const from = a.point.clone(), to = camera.localToWorld(new THREE.Vector3(0, -0.05, -0.42));
    await tween(0.55, (k) => { shown.position.lerpVectors(from, to, k); shown.position.y += Math.sin(k * Math.PI) * 0.15; });
    scene.remove(shown); camera.add(shown); shown.position.set(0, -0.05, -0.42); shown.userData.t = 2.6;
  } else say(a.spot ? HITS[hit].name + (hit === 'glance' ? ', and nothing came loose. ' : ', but it was only mica. ') + swingsLeft(S) + ' swings left.' : 'Just rock. Aim for the glints. ' + swingsLeft(S) + ' swings left.');
  if (swingsLeft(S) <= 0) setTimeout(() => say('That’s all you’ve got in you today. Climb up and see the cutter about what you found.'), finds.length ? 2500 : 900);
  hud(); menu.gems.refresh(true); teach();
  busy = false;
});

// ---------- loop ----------
let camGoal = null, shake = 0;
const camLook = CAM.look.clone();
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  for (const tw of [...tweens]) { tw.t += dt; const k = Math.min(1, tw.t / tw.dur); tw.fn(tw.ease(k)); if (k >= 1) { tweens.delete(tw); tw.res(); } }
  if (camGoal) { camera.position.lerp(camGoal.pos, 1 - Math.exp(-dt * 3)); camLook.lerp(camGoal.look, 1 - Math.exp(-dt * 3)); }
  camera.lookAt(camLook);
  if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 0.4); }
  lantern.intensity = 5 + Math.sin(t * 13) * 0.25 + Math.sin(t * 7.3) * 0.35 + (Math.random() - 0.5) * 0.2;
  for (const s of spots) if (s.userData.sprite) { const k = 0.5 + 0.5 * Math.sin(t * 2.2 + s.userData.phase); s.userData.sprite.material.opacity = 0.25 + k * 0.75; s.userData.sprite.scale.setScalar(0.05 + k * 0.06); }
  for (let i = dust.length - 1; i >= 0; i--) {
    const d = dust[i]; d.t += dt; d.v.y -= (d.solid ? 3 : 0.4) * dt; d.o.position.addScaledVector(d.v, dt);
    if (d.solid && d.o.position.y < 0.02) { d.o.position.y = 0.02; d.v.multiplyScalar(0.3); d.v.y = Math.abs(d.v.y) * 0.3; }
    if (!d.solid) d.o.material.opacity = Math.max(0, 1 - d.t / d.life);
    if (d.t > d.life && !d.solid) { scene.remove(d.o); dust.splice(i, 1); } else if (d.t > 6) { dust.splice(i, 1); }
  }
  if (shown) { shown.rotation.y += dt * 1.6; shown.rotation.x = Math.sin(t) * 0.3; if ((shown.userData.t -= dt) <= 0) { camera.remove(shown); shown = null; } }
  if (findT > 0 && (findT -= dt) <= 0) $('find').classList.remove('on');
  motes.userData.update(t);
  fx.render(scene, camera);
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); fx.resize(); });
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

// ---------- start ----------
const menu = installMenu({ scene: 'mine', onChange: () => { buildSpots(); hud(); }, beforeLeave: () => save(S), getState: () => S });
mineToday(S); applyLevelLook(); buildSpots(); hud();
$('introSwings').textContent = swingsPerDay(S);
// climb down from the hole in the back room floor
camera.position.copy(CAM_TOP.pos); camLook.copy(CAM_TOP.look);
$('loading').remove();
requestAnimationFrame(frame);
const firstTime = !S.mine.visited;
const p0 = CAM_TOP.pos.clone(), l0 = CAM_TOP.look.clone();
tween(firstTime ? 2.4 : 1.4, (k) => { camera.position.lerpVectors(p0, CAM.pos, k); camLook.lerpVectors(l0, CAM.look, k); }).then(() => {
  camGoal = { pos: CAM.pos.clone(), look: CAM.look.clone() };
  if (firstTime) { $('intro').classList.add('on'); return; }
  teach();
  say(swingsLeft(S) > 0 ? LEVELS[S.mine.level].blurb + ' ' + swingsLeft(S) + ' swings left today.' : 'You’re worn out today. Come back tomorrow.');
});
$('introGo').onclick = (e) => { e.stopPropagation(); S.mine.visited = true; save(S); $('intro').classList.remove('on'); sfx('click'); say('Tap a glint to raise the pick, then tap again as the ring meets the mark.'); teach(); };

// test hook
window.__mine = { tap: () => ringTap?.(), ringing: () => !!ringTap, state: () => S, busy: () => busy, swingAt: (i) => { const s = spots[i]; return s && s.position.clone().project(camera); }, spots: () => spots.map((s) => ({ key: s.userData.key, dug: s.userData.dug })), skip: () => { for (const tw of tweens) tw.t = tw.dur; } };

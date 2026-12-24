import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BenchGame, PTS, appraise, CHIP_MULT, GROUPS, designStones, refill } from './bench-logic.js';
import { load, save, reset as resetSave, dayName, METALS, GEMS, SETTINGS, stoneValue } from './shared/state.js';
import { canvasTex, woodTex, beadboardTex, roomMapped, shopEnvironment, dustMotes, createFx, fontsReady } from './shared/look.js';
import { icon } from './shared/icons.js';
import { installMenu } from './shared/menu.js';
import { tutorial } from './shared/tutorial.js';
import { openOrders, orderStatus, fitsOrder, orderPay, deliverOrder, reviewOrder } from './shared/orders.js';
import { admirers } from './shared/clients.js';
import { trendMult } from './shared/market.js';
import { CHARS } from './counter-data.js';
import { music, sfx as play, preload, getPrefs } from './shared/audio.js';
music('workshop'); preload(['masterwork', 'good', 'botch', 'stamp', 'buy', 'click']);

// Diamond District: the workbench. Close-up on the bench pin; each crafting stage brings its tool in.
// Rules live in bench-logic.js; this file is rendering, animation and input only.

const game = new BenchGame(load(), save);
const R = () => game.run;

// ---------- renderer (same setup as the counter scene) ----------
const stageEl = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const fx3 = createFx(renderer, { bloom: 0.4, threshold: 1.25, vignette: 0.5 }); // bloom, grade and vignette (shared/look.js); fx is the current stage's animation
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stageEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1210);
scene.fog = new THREE.Fog(0x0f1916, 1.1, 3.2);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = shopEnvironment(pmrem);
scene.environmentIntensity = 0.5;

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.02, 20);
// framings: overview of the bench for picking patterns, close-up over the pin while crafting
const CAMS = {
  pick: { pos: new THREE.Vector3(0, 0.52, 0.66), look: new THREE.Vector3(0, -0.02, 0.12) },
  work: { pos: new THREE.Vector3(0, 0.42, 0.74), look: new THREE.Vector3(0, 0.03, 0.27) },
  polish: { pos: new THREE.Vector3(0, 0.42, 0.74), look: new THREE.Vector3(0, 0.03, 0.27) },
  done: { pos: new THREE.Vector3(-0.11, 0.38, 0.72), look: new THREE.Vector3(0.05, 0.06, 0.28) }
};
const camGoal = { pos: CAMS.pick.pos.clone(), look: CAMS.pick.look.clone() };
const camLook = CAMS.pick.look.clone();
camera.position.copy(CAMS.pick.pos); camera.lookAt(CAMS.pick.look);
function frameCam(k) { camGoal.pos.copy(CAMS[k].pos); camGoal.look.copy(CAMS[k].look); }

// ---------- canvas helpers (as in main.js) ----------
function redraw(t, draw) { const { canvas, g } = t.userData; g.clearRect(0, 0, canvas.width, canvas.height); draw(g, canvas.width, canvas.height); t.needsUpdate = true; }
function rand(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const INK = '#160f0c', PAPER = '#fbf5e6', HAND = '"Patrick Hand", cursive';
// wobbly hand-drawn line
function handLine(g, x0, y0, x1, y1, r) { g.beginPath(); g.moveTo(x0, y0); const n = 6; for (let i = 1; i <= n; i++) { const t = i / n; g.lineTo(x0 + (x1 - x0) * t + (r() - 0.5) * 1.6, y0 + (y1 - y0) * t + (r() - 0.5) * 1.6); } g.stroke(); }
function handRect(g, x, y, w, h, seed) { const r = rand(seed); handLine(g, x, y, x + w, y, r); handLine(g, x + w, y, x + w, y + h, r); handLine(g, x + w, y + h, x, y + h, r); handLine(g, x, y + h, x, y, r); }
function gemIcon(g, x, y, s, color) { g.save(); g.translate(x, y); g.beginPath(); g.moveTo(-s, -s * 0.35); g.lineTo(-s * 0.55, -s); g.lineTo(s * 0.55, -s); g.lineTo(s, -s * 0.35); g.lineTo(0, s); g.closePath(); g.fillStyle = color; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.restore(); }

// ---------- materials ----------
const M = {
  planks: roomMapped(new THREE.MeshStandardMaterial({ map: beadboardTex('#2c6152', 7, 8), roughness: 0.62 }), [0.7, 0.7]),
  wall: new THREE.MeshStandardMaterial({ color: 0x18241f, roughness: 1 }),
  cork: new THREE.MeshStandardMaterial({ color: 0xa8784e, roughness: 1 }),
  paper: new THREE.MeshStandardMaterial({ color: 0xfbf5e6, roughness: 0.9 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc8962e, metalness: 1, roughness: 0.35, envMapIntensity: 1.6 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.5 }),
  trim: new THREE.MeshStandardMaterial({ map: woodTex('#5e3820', '30,12,4', 3, 1), roughness: 0.45 })
};
const box = (w, h, d, mat, r = 0.01) => { const m = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d), mat); m.castShadow = m.receiveShadow = true; return m; };
const put = (m, x, y, z, parent = scene) => { m.position.set(x, y, z); parent.add(m); return m; };

// ---------- props (Blender: dd3d/blender/build_bench.py -> assets/bench/*.gltf.json) ----------
function gemTint(m, color) {
  m.color.set(color); if (m.attenuationColor) m.attenuationColor.set(color);
  const hsl = m.color.getHSL({});
  if (hsl.s > 0.3) { m.transmission = 0.45; m.emissive.copy(m.color).multiplyScalar(0.3); m.roughness = 0.03; m.envMapIntensity = 1.8; }
  return m;
}
function prepProp(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    const m = o.material;
    if (m.transmission > 0) { m.envMap = scene.environment; m.envMapIntensity = 2.6; m.specularIntensity = 1; m.thickness ||= 0.004; o.castShadow = false; }
    else if (m.metalness > 0.9) { m.envMap = scene.environment; m.envMapIntensity = m.roughness < 0.2 ? 1.5 : 1.1; }
  });
  return root;
}
const BENCH_PROPS = ['bench', 'anvil_block', 'hammer', 'torch', 'pusher', 'mandrel', 'polisher', 'tweezers', 'solder_pick', 'pickle_pot', 'solder_block', 'task_lamp', 'files', 'pliers', 'bur_jar', 'ring_sizer', 'sketch_pad'];
const SHOP_PROPS = ['solitaire', 'chain', 'ringbox_red', 'ringbox_blue'];
const PROPS = {};
{
  const gltf = new GLTFLoader();
  await Promise.all([
    ...BENCH_PROPS.map(async (n) => { PROPS[n] = prepProp((await gltf.loadAsync('assets/bench/' + n + '.gltf.json')).scene); }),
    ...SHOP_PROPS.map(async (n) => { PROPS[n] = prepProp((await gltf.loadAsync('assets/props/' + n + '.gltf.json')).scene); })
  ]);
}
const prop = (n, x = 0, y = 0, z = 0, parent = scene, ry = 0) => { const o = PROPS[n].clone(); o.rotation.y = ry; return put(o, x, y, z, parent); };
const named = (root, n) => root.getObjectByName(n);
function screenOn(root, name, tex) { const m = named(root, name); tex.flipY = false; tex.needsUpdate = true; m.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }); m.castShadow = false; return m; }

// ---------- room + bench ----------
put(box(2.4, 1.6, 0.06, M.planks, 0), 0, 0.5, -0.62);
const corkG = put(box(0.62, 0.36, 0.025, M.cork, 0.01), -0.32, 0.36, -0.58);
// pinned sketches on the corkboard
[[-0.46, 0.38, 0.05, 'ring'], [-0.3, 0.35, -0.04, 'leaf'], [-0.16, 0.39, 0.03, 'list']].forEach(([x, y, rz, kind], i) => {
  const t = canvasTex(256, 200, (g, w, h) => {
    g.fillStyle = i === 2 ? '#f7d9a8' : PAPER; g.fillRect(0, 0, w, h); g.strokeStyle = '#3a2e44'; g.lineWidth = 3; g.fillStyle = '#22181a';
    if (kind === 'ring') { g.beginPath(); g.ellipse(128, 120, 56, 48, 0, 0, 6.3); g.stroke(); g.beginPath(); g.ellipse(128, 120, 42, 36, 0, 0, 6.3); g.stroke(); gemIcon(g, 128, 64, 20, '#2F5FB8'); g.font = '26px ' + HAND; g.fillText('No. 7', 16, 32); }
    else if (kind === 'leaf') { g.beginPath(); for (let k = 0; k < 7; k++) { g.moveTo(40 + k * 28, 150); g.quadraticCurveTo(54 + k * 28, 60 - k * 4, 68 + k * 28, 150); } g.stroke(); g.font = '24px ' + HAND; g.fillText('cuff idea?', 20, 190); }
    else { g.font = '28px ' + HAND; ['TO DO', '- pickle low', '- buy solder', '- rent!!'].forEach((s, k) => g.fillText(s, 18, 40 + k * 44)); }
  });
  const m = put(new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.1), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })), x, y, -0.565);
  m.rotation.z = rz;
  put(new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 8), new THREE.MeshStandardMaterial({ color: [0xc84a3a, 0x2f6b4f, 0xe8b83e][i], roughness: 0.4 })), x, y + 0.04, -0.56);
});
const benchModel = prop('bench');
{ // the bench is stained down to walnut to match the shop; the pin stays pale maple so the work stands out
  const stain = { bench_top: [0x7a7a70, 0.42], bench_band: [0x5c5a50, 0.4], tray_rail: [0x5c5a50, 0.45], leather: [0x8a5a5a, 0.6], pin_maple: [0xc9b9a4, 0.7] }, done = new Set();
  benchModel.traverse((o) => { const m = o.material, k = m && stain[m.name]; if (!k || done.has(m)) return; done.add(m); m.color.set(k[0]); m.roughnessMap = null; m.metalnessMap = null; m.roughness = k[1]; m.needsUpdate = true; });
}
const PIN = new THREE.Vector3(0, 0.004, 0.31); // the work spot: above the bench pin's V-notch
prop('anvil_block', -0.27, 0, 0.0, scene, 0.18);

// ---------- clutter ----------
prop('pickle_pot', -0.42, 0, -0.18, scene, 0.5);
prop('bur_jar', -0.2, 0.035, -0.32, scene);
prop('files', -0.38, 0, 0.17, scene, -0.6);
prop('pliers', 0.44, 0, 0.3, scene, 2.2);
prop('ring_sizer', 0.2, 0, -0.18, scene, 0.4);
prop('tweezers', -0.12, 0, -0.06, scene, 0.9);
prop('solder_pick', 0.12, 0, 0.02, scene, -0.5);
const caseBox = prop('ringbox_red', 0.02, 0.035, -0.33, scene, -0.15); caseBox.scale.setScalar(1.25);
const chainCoil = prop('chain', -0.06, 0.0, -0.16, scene, 0.4); chainCoil.scale.setScalar(1.6);
// task lamp at the back right, shade over the pin
const lampG = put(new THREE.Group(), 0.24, 0, -0.08); lampG.rotation.y = 0.65;
const lampModel = prop('task_lamp', 0, 0, 0, lampG);
lampModel.traverse((o) => { if (o.isMesh && /^(bulb|shade|cap|spring|knuckle)/.test(o.name)) o.castShadow = false; });
named(lampModel, 'bulb').material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd890).multiplyScalar(2.6) });
// job ticket: the sketch pad on the right shows the pattern, steps and grade
const ticketTex = canvasTex(512, 640, () => {});
const padG = put(new THREE.Group(), 0.34, 0.0, 0.1); padG.rotation.y = -0.32;
const pad = prop('sketch_pad', 0, 0, 0, padG);
screenOn(pad, 'paper', ticketTex);
// tool parking spots
const solderBlock = prop('solder_block', -0.4, 0, 0.07, scene, 0.3);

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0xc8dcd8, 0x2a1a10, 0.4));
lampG.updateMatrixWorld(true);
const lampLight = new THREE.SpotLight(0xffc98a, 9, 1.6, 0.62, 0.55, 1.2);
named(lampModel, 'bulb').getWorldPosition(lampLight.position);
lampLight.target.position.set(0, 0, 0.26);
lampLight.castShadow = true; lampLight.shadow.mapSize.set(2048, 2048); lampLight.shadow.bias = -0.0004; lampLight.shadow.normalBias = 0.01;
lampLight.shadow.camera.near = 0.05; lampLight.shadow.camera.far = 1.5;
scene.add(lampLight, lampLight.target);
const lampGlow = new THREE.PointLight(0xffd29a, 0.35, 0.6, 2); lampGlow.position.copy(lampLight.position); scene.add(lampGlow);
const room = new THREE.PointLight(0xffc088, 1.3, 3, 1.6); room.position.set(-0.5, 0.9, 0.4); scene.add(room);
const fill = new THREE.PointLight(0x7fb0b8, 0.7, 3, 2); fill.position.set(-0.8, 0.6, 0.9); scene.add(fill);
const motes = dustMotes({ n: 50, box: [0.5, 0.25, 0.35], at: [0.05, 0.28, 0.15], size: 0.0022, opacity: 0.45 }); scene.add(motes);
const flameLight = new THREE.PointLight(0x8ab4ff, 0, 0.5, 2); scene.add(flameLight);

// ---------- the piece, built from the design ----------
// Band: procedural strip bent round (it visibly closes as you hammer). Stones: the brilliant from solitaire.gltf.json,
// tinted from GEMS, sized from carat. Settings: prongs / bezel / halo / three-stone / pavé / channel, by stone group.
const TYPE_KIND = { ring: 'ring', pendant: 'plate', earrings: 'plate', bracelet: 'cuff', necklace: 'chain' };
const KIND = {
  ring: { scale: 4.2, L: 0.0625, startBend: 0.3, endBend: 1, ovalX: 1, ovalY: 1 },
  cuff: { scale: 2.0, L: 0.15, startBend: 0.16, endBend: 0.78, ovalX: 1.16, ovalY: 1 },
  chain: { scale: 7, L: 0.026, startBend: 0.22, endBend: 1, ovalX: 1, ovalY: 1.4, round: true, w: 0.0016, t: 0.0016 },
  plate: { scale: 5, L: 0.019, startBend: 0.955, endBend: 1, ovalX: 1, ovalY: 1, round: true, w: 0.0014, t: 0.0014 }
};
const PROFILE = { flat: { ex: 2 / 3, t: 0.0017 }, comfort: { ex: 1, t: 0.002 }, knife: { ex: 2, t: 0.0024 }, twisted: { ex: 1, t: 0.0019, twist: 1 } };
const FINISH_ROUGH = { high: 0.035, brushed: 0.26, hammered: 0.08 };
const caratToD = (c) => Math.min(0.011, Math.max(0.0013, 0.0065 * Math.cbrt(c || 0.05)));

function metalMat(color) {
  const m = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.5, envMapIntensity: 1.5 });
  m.envMap = scene.environment;
  const u = { uGlow: { value: 0 }, uGlowColor: { value: new THREE.Color(0xff3010) }, uScorch: { value: 0 }, uWide: { value: 0 } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHeat;\nvarying float vHeat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = aHeat;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeat;\nuniform float uGlow, uScorch, uWide;\nuniform vec3 uGlowColor;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.045, 0.045), uScorch * clamp(vHeat * 1.6 + 0.25, 0.0, 1.0));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += uGlowColor * uGlow * (vHeat + uWide);');
  };
  return m;
}
// a strip of constant length L bent into a circular arc (bend 0 = flat, 1 = closed ring); seam (the two ends) at the bottom
function bandGeometry(P, geo) {
  const NS = 120, NC = P.round ? 10 : 14, L = P.L, R0 = L / (2 * Math.PI), k = Math.max(1e-4, P.bend) * 2 * Math.PI / L;
  const pos = new Float32Array((NS + 1) * NC * 3 + 6), heat = new Float32Array((NS + 1) * NC + 2);
  const ex = P.ex ?? (P.round ? 1 : 2 / 3);
  for (let i = 0; i <= NS; i++) {
    const s = -L / 2 + (L * i) / NS, th = k * s;
    let cx = Math.sin(th) / k, cy = (Math.cos(th) - 1) / k + R0;
    const nx = Math.sin(th), ny = Math.cos(th);
    const h = Math.exp(-(L / 2 - Math.abs(s)) / (L * 0.07));
    const sl = (P.slump || 0) * h; // an overheated seam slumps and fattens
    cy -= sl * R0 * 0.32; cx *= 1 - sl * 0.15;
    if (P.kink) { cx += P.kink * R0 * 0.18 * Math.sin(th * 2 + 0.7); cy += P.kink * R0 * 0.1 * Math.cos(th * 3); } // a bad blow leaves a kink
    cx *= P.ovalX; cy *= P.ovalY;
    const tt = P.t * (1 + sl * 0.9), ww = P.w * (1 + sl * 0.5);
    for (let j = 0; j < NC; j++) {
      const ph = (2 * Math.PI * j) / NC, c = Math.cos(ph), sn = Math.sin(ph);
      let u = Math.sign(c) * Math.abs(c) ** ex * tt / 2; const v = Math.sign(sn) * Math.abs(sn) ** ex * ww / 2;
      if (P.twist) u += tt * 0.22 * Math.max(0, Math.cos(ph * 2 + (s / L) * 70));
      const o = (i * NC + j) * 3;
      pos[o] = cx + nx * u; pos[o + 1] = cy + ny * u; pos[o + 2] = v;
      heat[i * NC + j] = h;
    }
  }
  const e0 = (NS + 1) * NC, e1 = e0 + 1;
  const end = (i) => { let x = 0, y = 0; for (let j = 0; j < NC; j++) { x += pos[(i * NC + j) * 3]; y += pos[(i * NC + j) * 3 + 1]; } return [x / NC, y / NC]; };
  const a = end(0), b = end(NS);
  pos.set([a[0], a[1], 0], e0 * 3); pos.set([b[0], b[1], 0], e1 * 3); heat[e0] = heat[e1] = 1;
  if (!geo || geo.userData.NC !== NC) {
    geo = new THREE.BufferGeometry(); geo.userData.NC = NC;
    const idx = [];
    for (let i = 0; i < NS; i++) for (let j = 0; j < NC; j++) { const j2 = (j + 1) % NC, p = i * NC; idx.push(p + j, p + NC + j, p + NC + j2, p + j, p + NC + j2, p + j2); }
    for (let j = 0; j < NC; j++) { const j2 = (j + 1) % NC; idx.push(e0, j2, j, e1, NS * NC + j, NS * NC + j2); }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aHeat', new THREE.BufferAttribute(heat, 1));
  } else { geo.attributes.position.array.set(pos); geo.attributes.position.needsUpdate = true; geo.attributes.aHeat.array.set(heat); geo.attributes.aHeat.needsUpdate = true; }
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  return geo;
}
const gemSrc = named(PROPS.solitaire, 'stone'); // round brilliant, girdle 6.6 mm, culet at the origin
const GEM_D = 0.0066;
function gemMesh(stone) {
  const g = GEMS[stone.kind] || GEMS.cz;
  if (stone.kind === 'pearl') {
    const m = new THREE.Mesh(new THREE.SphereGeometry(GEM_D * 0.5, 32, 20).translate(0, GEM_D * 0.45, 0), new THREE.MeshPhysicalMaterial({ color: g.color, roughness: 0.25, sheen: 1, sheenColor: new THREE.Color(0xffe8f0), clearcoat: 1, clearcoatRoughness: 0.15 }));
    m.castShadow = true; return m;
  }
  const mat = gemTint(gemSrc.material.clone(), g.color); mat.envMap = scene.environment; mat.envMapIntensity = 2.6; mat.ior = g.ior;
  const m = new THREE.Mesh(gemSrc.geometry, mat); m.castShadow = false; return m;
}
function chippedGeometry(src) {
  // shear one side of the crown off: project the vertices beyond a cutting plane onto it
  const g = src.clone().toNonIndexed(), p = g.attributes.position;
  g.computeBoundingBox(); const bb = g.boundingBox, d = bb.max.x - bb.min.x;
  const n = new THREE.Vector3(0.75, 0.62, 0.25).normalize(), p0 = new THREE.Vector3(d * 0.2, bb.max.y - d * 0.12, 0), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const s = v.clone().sub(p0).dot(n); if (s > 0) { v.addScaledVector(n, -s); p.setXYZ(i, v.x, v.y, v.z); } }
  g.computeVertexNormals(); g.computeBoundingBox();
  return { geo: g, n, p0 };
}
// one setting (cup + prongs or bezel + stone), modelled at the 6.6 mm basis and scaled to the stone's diameter.
// Returns pusher targets: { world(), out(), apply(f), stone }
function makeSetting(parent, stone, { prongs = 4, bezel = false, d = GEM_D, seat = false }) {
  const h = new THREE.Group(); h.scale.setScalar(d / GEM_D); parent.add(h);
  const plain = piece.plain;
  const cup = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.0012, 0], [0.0028, 0.0022], [0.003, 0.0024], [0.0026, 0.0026], [0, 0.0012]].map(([a, b]) => new THREE.Vector2(a, b)), 24), plain);
  cup.castShadow = true; h.add(cup);
  const gm = gemMesh(stone); gm.position.y = 0.0004; h.add(gm);
  const set = { h, stone: gm, targets: [] };
  const center = () => h.localToWorld(V(0, 0.003, 0));
  const seatIt = (f) => { if (seat) gm.position.y = 0.0004 + (1 - f) * 0.0018; };
  if (bezel) {
    const fold = [0, 0, 0, 0];
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), plain); mesh.castShadow = true; h.add(mesh);
    const rebuild = () => {
      const f = fold.reduce((a, b) => a + b, 0) / 4, rt = lerp(0.00385, 0.0029, f), yt = lerp(0.0043, 0.0044, f);
      const prof = [[0.0012, 0], [0.0035, 0.0001], [0.0037, 0.0026], [rt + 0.00045, yt], [rt, yt + 0.0001], [rt - 0.0001, yt - 0.0003], [0.0033, 0.0028], [0.0031, 0.0026]].map(([a, b]) => new THREE.Vector2(a, b));
      mesh.geometry.dispose(); mesh.geometry = new THREE.LatheGeometry(prof, 40); mesh.geometry.computeVertexNormals();
    };
    rebuild();
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      set.targets.push({ stone: gm, world: () => h.localToWorld(V(Math.cos(a) * 0.0036, 0.0044, Math.sin(a) * 0.0036)), out: () => h.localToWorld(V(Math.cos(a), 0.003, Math.sin(a))).sub(center()).setY(0).normalize(), apply: (f) => { fold[i] = Math.max(fold[i], f); rebuild(); } });
    }
    return set;
  }
  const prongGeoA = new THREE.CylinderGeometry(0.00052, 0.0006, 0.0029, 8).translate(0, 0.00145, 0);
  const prongGeoB = new THREE.CylinderGeometry(0.00048, 0.00052, 0.0016, 8).translate(0, 0.0008, 0);
  const tipGeo = new THREE.SphereGeometry(0.00062, 10, 8);
  const items = [];
  for (let i = 0; i < prongs; i++) {
    const a = Math.PI / prongs + (i * 2 * Math.PI) / prongs;
    const arm = new THREE.Group(); arm.rotation.y = -a; h.add(arm); // arm local +x points outward
    const lower = new THREE.Mesh(prongGeoA, plain); lower.position.set(0.003, 0.0003, 0); lower.rotation.z = -0.19; arm.add(lower);
    const hinge = new THREE.Group(); hinge.position.set(0.00355, 0.0031, 0); arm.add(hinge);
    const upper = new THREE.Mesh(prongGeoB, plain); hinge.add(upper);
    const tip = new THREE.Mesh(tipGeo, plain); tip.position.y = 0.0016; hinge.add(tip);
    [lower, upper, tip].forEach((m) => { m.castShadow = true; });
    const it = { hinge, fold: 0 }; items.push(it);
    hinge.rotation.z = 0.42;
    const apply = (f) => { it.fold = Math.max(it.fold, f); hinge.rotation.z = 0.42 - 1.2 * it.fold; seatIt(Math.max(...items.map((x) => x.fold))); };
    if (!seat) set.targets.push({ stone: gm, world: () => tip.getWorldPosition(new THREE.Vector3()), out: () => tip.getWorldPosition(new THREE.Vector3()).sub(center()).setY(0).normalize(), apply });
  }
  if (seat) {
    // tiny accent: one target per stone, both beads go over together
    set.targets.push({ stone: gm, world: () => h.localToWorld(V(0, 0.0046, 0)), out: () => h.localToWorld(V(1, 0.003, 0)).sub(center()).setY(0).normalize(), apply: (f) => { items.forEach((it) => { it.fold = Math.max(it.fold, f); it.hinge.rotation.z = 0.42 - 1.2 * it.fold; }); seatIt(f); } });
    seatIt(0);
  }
  return set;
}

const work = put(new THREE.Group(), PIN.x, PIN.y, PIN.z); // piece root at the work spot
const pose = new THREE.Group(); work.add(pose);
const piece = {};
function buildPiece(design) {
  pose.clear(); Object.keys(piece).forEach((k) => delete piece[k]);
  if (!design) return;
  const kind = TYPE_KIND[design.type] || 'ring', K0 = KIND[kind], metal = METALS[design.metal] || METALS.silver925;
  const prof = PROFILE[design.profile] || PROFILE.comfort;
  const w = kind === 'ring' ? (design.width || 3) / 1000 : kind === 'cuff' ? Math.max(0.009, (design.width || 10) / 1000) : K0.w;
  const t = kind === 'ring' || kind === 'cuff' ? prof.t : K0.t;
  const K = { ...K0, kind, w, t, pair: design.type === 'earrings' };
  const stones = designStones(design, game.s);
  const groupStones = (g) => stones[g].map((s) => s || { kind: 'cz', carat: 0.05 }).filter(Boolean);
  const D = stones.center.length ? caratToD(groupStones('center')[0].carat) : 0;
  const accents = groupStones('accent'), dA = accents.length ? caratToD(accents[0].carat || 0.02) : 0;
  K.plateR = kind === 'plate' ? Math.max(0.0096, D / 2 + 0.003 + (accents.length && D ? dA + 0.001 : 0)) * (K.pair ? 0.75 : 1) : 0;
  if (kind === 'plate' && K.pair) K.scale = 4.4;
  if (D > 0.008 && kind === 'ring') K.scale = 3.6;
  Object.assign(piece, { design, K, metalColor: metal.color, P: { L: K.L, w: K.w, t: K.t, bend: K.startBend, ovalX: K.ovalX, ovalY: K.ovalY, round: K.round, ex: kind === 'ring' || kind === 'cuff' ? prof.ex : 1, twist: kind === 'ring' && prof.twist, slump: 0, kink: 0 }, groups: { center: [], side: [], accent: [] }, chips: 0, finishRough: FINISH_ROUGH[design.finish] ?? 0.035, finish: design.finish || 'high' });
  const g = new THREE.Group(); g.scale.setScalar(K.scale); pose.add(g); piece.g = g;
  piece.metal = metalMat(metal.color);
  piece.plain = new THREE.MeshStandardMaterial({ color: metal.color, metalness: 1, roughness: 0.5, envMapIntensity: 1.5 }); piece.plain.envMap = scene.environment;
  piece.band = new THREE.Mesh(bandGeometry(piece.P), piece.metal); piece.band.castShadow = piece.band.receiveShadow = true;
  const bandHolder = new THREE.Group(); g.add(bandHolder); bandHolder.add(piece.band); piece.bandHolder = bandHolder;
  const R0 = K.L / (2 * Math.PI); piece.R0 = R0;
  // solder: a pallion (chip) at the seam, the bead it balls into, and the fillet that closes the joint
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xeef0f2, metalness: 1, roughness: 0.2, envMapIntensity: 2 }); solderMat.envMap = scene.environment;
  piece.pallion = new THREE.Mesh(new THREE.BoxGeometry(K.w * 0.8, K.t * 0.45, K.w * 0.55), solderMat);
  piece.bead = new THREE.Mesh(new THREE.SphereGeometry(K.w * 0.42, 16, 12), solderMat);
  piece.fillet = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), solderMat);
  [piece.pallion, piece.bead, piece.fillet].forEach((m) => { m.visible = false; bandHolder.add(m); });
  // where the stones go: 'mount' is a frame whose +y is "up out of the metal"
  const mounts = [];
  if (kind === 'plate') {
    const units = K.pair ? [-1, 1] : [0];
    units.forEach((u, ui) => {
      const ug = new THREE.Group(); ug.position.x = u * (K.plateR + 0.0025); g.add(ug);
      const pr = K.plateR;
      const lp = [[0, -0.0006], [pr - 0.0008, -0.0006], [pr, 0.0], [pr, 0.0009], [pr - 0.001, 0.0011], [pr - 0.0016, 0.0004], [0, 0.0004]].map(([a, b]) => new THREE.Vector2(a, b));
      const plate = new THREE.Mesh(new THREE.LatheGeometry(lp, 48), piece.plain); plate.rotation.x = Math.PI / 2; plate.castShadow = plate.receiveShadow = true;
      ug.add(plate); (piece.plates ||= []).push(plate);
      const nb = Math.round(pr * 2900);
      for (let k = 0; k < nb; k++) { const a = (k / nb) * Math.PI * 2, b = new THREE.Mesh(new THREE.SphereGeometry(0.00045, 8, 6), piece.plain); b.position.set(Math.cos(a) * (pr - 0.0004), Math.sin(a) * (pr - 0.0004), 0.0011); ug.add(b); }
      const m = new THREE.Group(); m.rotation.x = Math.PI / 2; m.position.z = 0.0006; ug.add(m); mounts.push(m);
      if (ui === 0) { bandHolder.rotation.z = Math.PI; bandHolder.position.set(ug.position.x, pr + R0 + K.t * 0.2, 0); }
      else { const hoop = piece.band.clone(); hoop.material = piece.plain; hoop.rotation.z = Math.PI; hoop.position.set(ug.position.x, pr + R0 + K.t * 0.2, 0); g.add(hoop); piece.hoop2 = hoop; }
    });
  } else {
    const m = new THREE.Group(); m.position.set(0, R0 * K.ovalY + K.t / 2 - 0.0002, 0); g.add(m); mounts.push(m);
  }
  const setting = design.setting;
  mounts.forEach((mount, mi) => {
    const own = (list, i) => list.slice(i);
    // centre stone (earrings: the pair shares the design's centre stone(s))
    if (stones.center.length) {
      const st = groupStones('center')[K.pair ? Math.min(mi, stones.center.length - 1) : 0];
      const s = makeSetting(mount, st, { prongs: setting === 'solitaire6' ? 6 : 4, bezel: setting === 'bezel', d: D });
      piece.groups.center.push(...s.targets);
    }
    if (stones.side.length && mi === 0 || (stones.side.length && K.pair)) {
      groupStones('side').slice(0, 2).forEach((st, i) => {
        const dS = caratToD(st.carat), sgn = i ? 1 : -1;
        const holder = new THREE.Group(); holder.position.set(sgn * (D / 2 + dS / 2 + 0.0006), -(D - dS) * 0.28, 0); holder.rotation.z = -sgn * 0.28; mount.add(holder);
        piece.groups.side.push(...makeSetting(holder, st, { prongs: 4, d: dS }).targets);
      });
    }
    if (accents.length && (mi === 0 || K.pair)) {
      const n = accents.length;
      if (D) {
        // halo: ring of accents round the centre, on a thin frame at the girdle
        const gy = 0.0004 * (D / GEM_D) + 0.43 * D, rH = D / 2 + dA / 2 + 0.00045;
        const frame = new THREE.Mesh(new THREE.TorusGeometry(rH, dA * 0.32, 8, 48), piece.plain); frame.rotation.x = Math.PI / 2; frame.position.y = gy - dA * 0.35; mount.add(frame);
        accents.forEach((st, k) => { const a = (k / n) * Math.PI * 2; const hd = new THREE.Group(); hd.position.set(Math.cos(a) * rH, gy - dA * 0.45, Math.sin(a) * rH); mount.add(hd); piece.groups.accent.push(...makeSetting(hd, st, { prongs: 2, d: dA, seat: true }).targets); });
      } else if (kind === 'plate') {
        const rr = K.plateR - dA / 2 - 0.0012;
        accents.forEach((st, k) => { const a = (k / n) * Math.PI * 2; const hd = new THREE.Group(); hd.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr); mount.add(hd); piece.groups.accent.push(...makeSetting(hd, st, { prongs: 2, d: dA, seat: true }).targets); });
      } else {
        // pavé / channel along the top of the band
        const Rb = R0 + K.t / 2, step = (dA + 0.00035) / Rb;
        accents.forEach((st, k) => {
          const th = (k - (n - 1) / 2) * step;
          const hd = new THREE.Group(); hd.position.set(Math.sin(th) * Rb * K.ovalX, Math.cos(th) * Rb * K.ovalY - dA * 0.35, 0); hd.rotation.z = -th; g.add(hd);
          piece.groups.accent.push(...makeSetting(hd, st, { prongs: setting === 'channel' ? 0 : 2, d: dA, seat: true }).targets);
        });
        if (setting === 'channel') [-1, 1].forEach((sgn) => { const rail = new THREE.Mesh(new THREE.TorusGeometry(Rb + dA * 0.15, dA * 0.18, 6, 40, step * n + 0.05), piece.plain); rail.rotation.z = Math.PI / 2 - (step * n + 0.05) / 2; rail.position.z = sgn * (dA / 2 + 0.0002); g.add(rail); });
      }
    }
  });
  if (kind === 'chain') {
    // the link being made joins the end of a chain lying on the bench
    const tail = prop('chain', 0, 0, 0, g); tail.scale.setScalar(0.55); tail.position.set(-0.011, -0.004, -0.003); tail.rotation.set(0.2, 0.6, 1.2); piece.tail = tail;
  }
  updateBand();
}
function updateBand() { bandGeometry(piece.P, piece.band.geometry); }
function seamWorld() { piece.band.updateMatrixWorld(true); return piece.band.localToWorld(new THREE.Vector3(0, -piece.R0 * piece.K.ovalY - piece.K.t * 0.3, piece.K.w * 0.3)); }
function setMetal({ rough, dull = 0, glow = 0, glowColor, scorch = 0, wide = 0 }) {
  const base = new THREE.Color(piece.metalColor), dark = base.clone().multiplyScalar(0.25).lerp(new THREE.Color(0x221c19), 0.6);
  [piece.metal, piece.plain].forEach((m) => { m.roughness = rough; m.color.copy(base).lerp(dark, dull); m.envMapIntensity = 1.5 * (1 - 0.8 * Math.max(0, dull - 0.3) / 0.7); });
  const u = piece.metal.userData.u; u.uGlow.value = glow; u.uScorch.value = scorch; u.uWide.value = wide; if (glowColor) u.uGlowColor.value.copy(glowColor);
}

// ---------- tools ----------
// Each tool tweens between a parking spot on the bench and an active pose near the piece.
const tools = {};
function tool(name, obj, park) {
  scene.add(obj);
  const t = { obj, park: { p: park.p.clone(), q: park.q.clone() }, goal: null, k: 7 };
  obj.position.copy(park.p); obj.quaternion.copy(park.q);
  tools[name] = t; return t;
}
const Q = (x = 0, y = 0, z = 0, order = 'XYZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function goTo(name, p, q, k = 7) { const t = tools[name]; t.goal = { p: p.clone(), q: q.clone() }; t.k = k; }
function park(name, k = 6) { const t = tools[name]; if (name === 'mandrel') mandrelModel.scale.set(1, 1, 1); t.goal = { p: t.park.p.clone(), q: t.park.q.clone() }; t.k = k; }
// hammer: yaw group at the grip, swing pivot about its X axis
// toy scale: the stage tools are enlarged to match the enlarged piece (as the counter scales jewelry x6)
const TOOL = { hammer: 1.9, torch: 1.6, pusher: 2.1, polisher: 1.25, mandrel: 1.1, block: 1.8 };
solderBlock.scale.setScalar(TOOL.block);
const hammerG = new THREE.Group(); const hammerSwing = new THREE.Group(); hammerG.add(hammerSwing);
const hammerModel = prop('hammer', 0, 0, 0, hammerSwing); hammerModel.scale.setScalar(TOOL.hammer);
tool('hammer', hammerG, { p: V(0.12, 0.03, -0.24), q: Q(0, 1.45, Math.PI / 2, 'YXZ') });
// torch with a three.js flame at its nozzle
const torchG = new THREE.Group(); const torchModel = prop('torch', 0, 0, 0, torchG); torchModel.scale.setScalar(TOOL.torch);
tool('torch', torchG, { p: V(-0.37, 0, -0.2), q: Q(0, 0.9, 0) });
const flame = new THREE.Group(); named(torchModel, 'flame_origin').add(flame);
const flameMats = [];
[[0.009, 0.06, 0x3a5cff, 0.55, 0], [0.005, 0.026, 0xcfe8ff, 0.95, 0], [0.013, 0.08, 0xff9a40, 0.3, 1]].forEach(([r, h, c, o, add], i) => {
  // normal blending for the core so it reads over the white block; a faint additive halo
  const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, toneMapped: false, fog: false });
  const geo = new THREE.ConeGeometry(r, h, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, h / 2);
  // flip so the cone's wide base sits at the nozzle and it tapers away
  geo.rotateY(Math.PI).translate(0, 0, h);
  const mesh = new THREE.Mesh(geo, m); flame.add(mesh); flameMats.push({ m, o, mesh });
});
flame.visible = false;
const pusherG = new THREE.Group(); const pusherModel = prop('pusher', 0, 0, 0, pusherG); pusherModel.scale.setScalar(TOOL.pusher);
tool('pusher', pusherG, { p: V(0.1, 0.012, 0.06), q: Q(Math.PI / 2, 0, -1.2, 'YXZ') });
const mandrelG = new THREE.Group(); const mandrelModel = prop('mandrel', 0, 0, 0, mandrelG);
tool('mandrel', mandrelG, { p: V(-0.42, 0.0136, -0.04), q: Q(0, Math.PI - 0.25, 0) });
const polisherG = new THREE.Group(); const polisherModel = prop('polisher', 0, 0, 0, polisherG); polisherModel.scale.setScalar(TOOL.polisher);
tool('polisher', polisherG, { p: V(0.46, 0, -0.12), q: Q(0, -1.2, 0) });
const wheel = named(polisherModel, 'wheel');
tool('block', solderBlock, { p: solderBlock.position.clone(), q: solderBlock.quaternion.clone() });

// ---------- particles: sparks / embers / buffing fluff ----------
const NP = 260;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const parts = Array.from({ length: NP }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color(), g: 0 }));
const sparkTex = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.009, map: sparkTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
pts.frustumCulled = false; scene.add(pts);
const smokeMat = new THREE.SpriteMaterial({ map: sparkTex, color: 0x2a2420, transparent: true, opacity: 0.0, depthWrite: false });
const smokes = Array.from({ length: 10 }, () => { const s = new THREE.Sprite(smokeMat.clone()); s.visible = false; scene.add(s); return { s, life: 0, v: new THREE.Vector3() }; });
let pi = 0;
function emit(n, at, fn) { for (let k = 0; k < n; k++) { const q = parts[pi++ % NP]; q.p.copy(at); fn(q, k); } }
function sparks(at, n = 26, power = 1) {
  emit(n, at, (q) => { q.life = 0.35 + Math.random() * 0.35; q.v.set((Math.random() - 0.5) * 1.6, Math.random() * 1.2 + 0.3, (Math.random() - 0.5) * 1.6).multiplyScalar(power); q.c.setHSL(0.09 + Math.random() * 0.05, 1, 0.6 + Math.random() * 0.3); q.g = 5; });
}
function smoke(at) { const s = smokes.find((x) => x.life <= 0) || smokes[0]; s.life = 1.6; s.s.position.copy(at); s.v.set((Math.random() - 0.5) * 0.02, 0.06, 0); s.s.visible = true; s.s.scale.setScalar(0.02); }

// ---------- comic text pops (in the world) ----------
function popTex(text, fill) {
  return canvasTex(512, 200, (g, w, h) => { g.font = '800 120px Jost, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 22; g.strokeStyle = INK; g.strokeText(text, w / 2, h / 2); g.fillStyle = fill; g.fillText(text, w / 2, h / 2); });
}
const POPS = { ping: popTex('PING!', '#ffe27a'), krak: popTex('KRAK!', '#ff7a5a'), tink: popTex('tink', '#fbf5e6'), fsss: popTex('FSSS', '#ffb050'), shine: popTex('SHINE!', '#fff6c8') };
const popSprites = [];
function pop(kind, at, size = 0.07) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: POPS[kind], transparent: true, depthTest: false, toneMapped: false, fog: false }));
  s.position.copy(at); s.renderOrder = 10; scene.add(s); popSprites.push({ s, t: 0, size, rz: (Math.random() - 0.5) * 0.5 });
}

// ---------- sound cues (WebAudio, only after a user gesture) ----------
let audio = null;
function initAudio() { if (!audio) try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; } }
function noise(dur, f, q, gain) {
  if (!audio) return; const n = audio.sampleRate * dur, b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  const s = audio.createBufferSource(); s.buffer = b; const bp = audio.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
  const gn = audio.createGain(); gn.gain.value = gain * fxVol(); s.connect(bp).connect(gn).connect(audio.destination); s.start();
}
function fxVol() { const p = getPrefs(); return p.muted ? 0 : p.sfx; }
function tone(f, dur, gain) { if (!audio) return; gain *= fxVol(); if (!gain) return; const o = audio.createOscillator(), gn = audio.createGain(); o.frequency.value = f; gn.gain.setValueAtTime(gain, audio.currentTime); gn.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur); o.connect(gn).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur); }
const sfx = { ping: () => { tone(2600, 0.35, 0.12); tone(3900, 0.2, 0.05); noise(0.05, 3000, 1, 0.3); }, crack: () => { noise(0.18, 2200, 0.8, 0.9); tone(180, 0.12, 0.2); }, click: () => noise(0.03, 4000, 2, 0.25), hiss: () => noise(0.5, 1200, 0.6, 0.15) };

// ---------- the timing gauge: a paper strip in a brass frame, propped at the front of the bench ----------
const STRIP_W = 1024, STRIP_H = 210;
const stripTex = canvasTex(STRIP_W, STRIP_H, () => {});
const gauge = new THREE.Group(); scene.add(gauge);
const GW = 0.2, GH = GW * STRIP_H / STRIP_W;
const stripMesh = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), new THREE.MeshStandardMaterial({ map: stripTex, roughness: 0.9, transparent: true, alphaTest: 0.02 }));
stripMesh.receiveShadow = false; gauge.add(stripMesh);
const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, GW + 0.03, 16).rotateZ(Math.PI / 2), M.brass); rail.position.set(0, GH / 2 + 0.003, 0.002); gauge.add(rail);
const rail2 = rail.clone(); rail2.position.y = -GH / 2 - 0.003; gauge.add(rail2);
[-1, 1].forEach((s) => { const k = new THREE.Mesh(new THREE.SphereGeometry(0.006, 16, 12), M.brass); k.position.set(s * (GW / 2 + 0.016), GH / 2 + 0.003, 0.002); gauge.add(k); const k2 = k.clone(); k2.position.y = -GH / 2 - 0.003; gauge.add(k2); const post = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, GH + 0.006, 12), M.brass); post.position.set(s * (GW / 2 + 0.016), 0, 0.002); gauge.add(post); });
// brass slider riding the top rail = the marker
const slider = new THREE.Group(); gauge.add(slider);
{
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.011, 0.012, 0.009, 3, 0.002), M.brass); body.position.set(0, -GH / 2 - 0.003, 0.004); slider.add(body);
  const needle = new THREE.Mesh(new THREE.ConeGeometry(0.003, GH * 0.5, 12), new THREE.MeshStandardMaterial({ color: 0xb8322a, roughness: 0.4 })); needle.position.set(0, -GH / 2 + GH * 0.25 - 0.002, 0.006); slider.add(needle);
}
gauge.visible = false;
function placeGauge() {
  // propped in front of the pin, facing the camera
  // pinned to the bottom of the close-up framing, propped over the front of the catch tray
  const c = new THREE.PerspectiveCamera(camera.fov, camera.aspect, 0.01, 10); c.position.copy(CAMS.work.pos); c.lookAt(CAMS.work.look); c.updateMatrixWorld(true);
  const d = 0.25, halfH = d * Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
  gauge.position.copy(V(0, -halfH + GH / 2 + 0.016, -d).applyMatrix4(c.matrixWorld));
  gauge.quaternion.copy(c.quaternion);
  gauge.scale.setScalar(Math.min(1, 2 * halfH * camera.aspect * 0.94 / (GW + 0.045))); // an upright iPad is narrower than the strip
}
let stripState = '';
function drawStrip(st, pos, struck) {
  redraw(stripTex, (g, w, h) => {
    const r = rand(7);
    // deckled paper
    g.fillStyle = PAPER; g.beginPath(); g.moveTo(6, 8); for (let x = 6; x <= w - 6; x += 16) g.lineTo(x, 6 + r() * 5); for (let y = 8; y <= h - 8; y += 16) g.lineTo(w - 4 - r() * 4, y); for (let x = w - 6; x >= 6; x -= 16) g.lineTo(x, h - 6 - r() * 5); for (let y = h - 8; y >= 8; y -= 16) g.lineTo(4 + r() * 4, y); g.closePath(); g.fill();
    const X0 = 40, X1 = w - 40, Y0 = 74, Y1 = 156, X = (v) => X0 + (X1 - X0) * v / 100;
    g.fillStyle = '#22181a'; g.font = '40px ' + HAND; g.textBaseline = 'alphabetic'; g.fillText(st.label.toUpperCase() + ' · ' + st.meter.toLowerCase(), X0, 52);
    g.textAlign = 'right'; g.font = '30px ' + HAND; g.fillStyle = '#7a2e1e'; g.fillText(st.verb + '  (space / click)', X1, 50); g.textAlign = 'left';
    if (st.type === 'gauge') {
      // heat fill: dull red -> orange -> white
      const gr = g.createLinearGradient(X0, 0, X1, 0); gr.addColorStop(0, '#5a1a10'); gr.addColorStop(0.45, '#b8321a'); gr.addColorStop(0.7, '#f07a20'); gr.addColorStop(0.9, '#ffd060'); gr.addColorStop(1, '#fff6d8');
      g.fillStyle = gr; g.globalAlpha = 0.85; g.fillRect(X0, Y0 + 10, X(Math.min(100, pos)) - X0, Y1 - Y0 - 20); g.globalAlpha = 1;
    }
    // zone wash + perfect band, pencil hatching
    g.fillStyle = 'rgba(232,184,62,.42)'; g.fillRect(X(st.zone[0]), Y0, X(st.zone[1]) - X(st.zone[0]), Y1 - Y0);
    g.fillStyle = 'rgba(232,184,62,.95)'; g.fillRect(X(st.perfect[0]), Y0, X(st.perfect[1]) - X(st.perfect[0]), Y1 - Y0);
    g.strokeStyle = 'rgba(120,80,10,.55)'; g.lineWidth = 2;
    for (let x = X(st.perfect[0]) - 80; x < X(st.perfect[1]); x += 9) { g.beginPath(); g.moveTo(Math.max(x, X(st.perfect[0])), Y1 - Math.max(0, X(st.perfect[0]) - x)); g.lineTo(Math.min(x + (Y1 - Y0), X(st.perfect[1])), Y1 - Math.min(Y1 - Y0, X(st.perfect[1]) - x)); g.stroke(); }
    g.strokeStyle = INK; g.lineWidth = 3; handRect(g, X0, Y0, X1 - X0, Y1 - Y0, 11);
    // ruler ticks
    g.lineWidth = 2; for (let v = 0; v <= 100; v += 5) { g.beginPath(); g.moveTo(X(v), Y1); g.lineTo(X(v), Y1 + (v % 25 ? 8 : 16)); g.stroke(); }
    g.font = '26px ' + HAND; g.fillStyle = '#5a4a40';
    if (st.type === 'gauge') { g.fillText('cold', X0, Y1 + 42); g.textAlign = 'center'; g.fillText('flows', X((st.zone[0] + st.zone[1]) / 2), Y1 + 42); g.textAlign = 'right'; g.fillStyle = '#a8221a'; g.fillText('melts!', X1, Y1 + 42); g.textAlign = 'left'; }
    else { g.textAlign = 'center'; g.fillText('perfect', X((st.perfect[0] + st.perfect[1]) / 2), Y1 + 42); g.textAlign = 'left'; }
    if (struck != null) { g.strokeStyle = '#a8221a'; g.lineWidth = 5; const x = X(struck); g.beginPath(); g.moveTo(x - 14, Y0 + 14); g.lineTo(x + 14, Y1 - 14); g.moveTo(x + 14, Y0 + 14); g.lineTo(x - 14, Y1 - 14); g.stroke(); }
  });
}
function setSlider(pos) { slider.position.x = -GW / 2 + 0.04 * GW / (STRIP_W / STRIP_W) * 0 + (40 / STRIP_W) * GW + ((STRIP_W - 80) / STRIP_W) * GW * pos / 100; }

// ---------- the pattern book: one closed book on the bench; click it to open the recipe book overlay ----------
const hex = (c) => '#' + new THREE.Color(c).getHexString();
const TAB_COLORS = ['#c8432f', '#2f6b4f', '#2f5fb8', '#8a4fd0', '#a8621a', '#1e7a8a'];
const BOOK = { w: 0.15, d: 0.2, h: 0.028 };
const bookCoverTex = canvasTex(512, 660, (g, w, h) => {
  g.fillStyle = '#143229'; g.fillRect(0, 0, w, h);
  const r = rand(5); for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(0,0,0,${r() * 0.12})`; g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3); } // leather grain
  g.strokeStyle = '#d9b25a'; g.lineWidth = 6; g.strokeRect(34, 34, w - 68, h - 68); g.lineWidth = 2; g.strokeRect(48, 48, w - 96, h - 96);
  g.fillStyle = '#e8c56a'; g.textAlign = 'center'; g.font = '78px Limelight, Georgia, serif'; g.fillText('Patterns', w / 2, 230);
  g.font = '500 34px Jost, sans-serif'; g.fillText('& commissions', w / 2, 284);
  gemIcon(g, w / 2, 400, 44, '#e8c56a');
});
const bookG = put(new THREE.Group(), 0, 0, 0.2);
bookG.rotation.y = 0.1;
const leather = new THREE.MeshStandardMaterial({ color: 0x143229, roughness: 0.7 });
const coverTop = new THREE.MeshStandardMaterial({ map: bookCoverTex, roughness: 0.65 });
const pagesMat = new THREE.MeshStandardMaterial({ color: 0xf3e9cf, roughness: 0.95 });
const bookParts = [];
{
  const cover = (y) => { const m = new THREE.Mesh(new RoundedBoxGeometry(BOOK.w, 0.004, BOOK.d, 2, 0.0015), [leather, leather, coverTop, leather, leather, leather]); m.position.y = y; m.castShadow = m.receiveShadow = true; bookG.add(m); bookParts.push(m); return m; };
  cover(0.002); cover(BOOK.h - 0.002);
  const block = new THREE.Mesh(new THREE.BoxGeometry(BOOK.w - 0.008, BOOK.h - 0.007, BOOK.d - 0.008), pagesMat); block.position.set(0.003, BOOK.h / 2, 0); block.castShadow = block.receiveShadow = true; bookG.add(block); bookParts.push(block);
  const spine = new THREE.Mesh(new RoundedBoxGeometry(0.008, BOOK.h, BOOK.d, 2, 0.003), leather); spine.position.set(-BOOK.w / 2 + 0.002, BOOK.h / 2, 0); spine.castShadow = true; bookG.add(spine); bookParts.push(spine);
}
// coloured tabs sticking out of the fore edge: gold for all patterns, one per open commission
let bookTabs = [];
function buildBookTabs() {
  bookTabs.forEach((t) => bookG.remove(t)); bookTabs = [];
  const orders = openOrders(game.s).slice(0, 6), cols = ['#e8b83e', ...orders.map((_, i) => TAB_COLORS[i % TAB_COLORS.length])];
  cols.forEach((c, i) => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0012, 0.022), new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: 0.6 }));
    t.position.set(BOOK.w / 2 + 0.004, BOOK.h * 0.25 + (i % 3) * 0.006, -BOOK.d / 2 + 0.03 + i * 0.03); t.castShadow = true; bookG.add(t); bookTabs.push(t); bookParts.push(t);
  });
}
const book3d = { lift: 0, hover: false, awayT: 0, away: false };
function stoneLine(s) { const g = GEMS[s.kind] || GEMS.cz; return (s.claimed ? GEMS[s.claimed]?.name || g.name : g.name) + ' ' + (s.carat ?? 0).toFixed(2) + ' ct' + (s.grade ? ' ' + s.grade : s.color ? ' ' + s.color : ''); }
function sketchPiece(g, d, x, y) {
  // a quick pencil sketch of the design
  const stones = designStones(d, game.s), col = (s) => (s ? hex((GEMS[s.kind] || GEMS.cz).color) : '#ccc');
  g.save(); g.translate(x, y); g.strokeStyle = '#3a2e44'; g.lineWidth = 3; g.fillStyle = hex(METALS[d.metal]?.color ?? 0xcccccc);
  const c = stones.center[0], acc = stones.accent;
  if (d.type === 'pendant' || d.type === 'earrings') {
    const pair = d.type === 'earrings' ? [-34, 34] : [0];
    pair.forEach((px) => { g.beginPath(); g.ellipse(px, 6, pair.length > 1 ? 24 : 34, pair.length > 1 ? 24 : 34, 0, 0, 7); g.globalAlpha = 0.45; g.fill(); g.globalAlpha = 1; g.stroke(); g.beginPath(); g.ellipse(px, pair.length > 1 ? -24 : -34, 7, 8, 0, 0, 7); g.stroke(); if (c) gemIcon(g, px, 6, 12, col(c)); acc.slice(0, 10).forEach((s, k) => { const a = k / Math.min(10, acc.length) * 6.28; gemIcon(g, px + Math.cos(a) * 22, 6 + Math.sin(a) * 22, 4, col(s)); }); });
  } else {
    g.beginPath(); g.ellipse(0, 10, 44, 28, 0, 0, 7); g.lineWidth = 9; g.strokeStyle = g.fillStyle; g.stroke(); g.lineWidth = 2.5; g.strokeStyle = '#3a2e44'; g.beginPath(); g.ellipse(0, 10, 49, 33, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(0, 10, 39, 23, 0, 0, 7); g.stroke();
    if (c) { gemIcon(g, 0, -22, 13, col(c)); stones.side.forEach((s, k) => gemIcon(g, k ? 22 : -22, -16, 8, col(s))); acc.slice(0, 12).forEach((s, k) => { const a = k / Math.min(12, acc.length) * 6.28; gemIcon(g, Math.cos(a) * 18, -22 + Math.sin(a) * 12, 3.5, col(s)); }); }
    else acc.slice(0, 9).forEach((s, k) => gemIcon(g, -28 + k * 7, -16 - Math.sin(k / 8 * 3.14) * 6, 3.5, col(s)));
  }
  g.restore();
}
let picked = null;
// ---------- the recipe book overlay: tabs for all patterns and for each open commission ----------
const bookEl = document.getElementById('book');
const escH = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const BK = { open: false, tab: 'all', sel: null };
const bookOpen = () => BK.open;
function bookTabsList() {
  const orders = openOrders(game.s);
  return [{ id: 'all', label: 'All patterns', color: '#e8b83e' }, ...orders.map((c, i) => {
    const st = orderStatus(game.s, c);
    return { id: c.id, label: c.client.replace(/^(Mr|Mrs|Ms|Dr)\.? /, ''), sub: st.ready ? 'ready' : st.daysLeft <= 0 ? 'today!' : st.daysLeft + 'd', color: TAB_COLORS[i % TAB_COLORS.length], order: c, st };
  })];
}
function tabDesigns(tab) {
  const ds = game.designs();
  if (tab.id === 'all') return ds;
  return ds.filter((d) => fitsOrder(game.s, d, tab.order));
}
function sketchCanvas(d) {
  const c = document.createElement('canvas'); c.width = 260; c.height = 170; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(120,150,170,.25)'; g.lineWidth = 1; for (let x = 0; x < 260; x += 20) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 170); g.stroke(); } for (let y = 0; y < 170; y += 20) { g.beginPath(); g.moveTo(0, y); g.lineTo(260, y); g.stroke(); }
  g.save(); g.translate(130, 92); g.scale(1.6, 1.6); sketchPiece(g, d, 0, 0); g.restore();
  return c;
}
function renderBook() {
  const tabs = bookTabsList();
  let tab = tabs.find((t) => t.id === BK.tab); if (!tab) { tab = tabs[0]; BK.tab = 'all'; }
  const list = tabDesigns(tab);
  if (BK.sel && !list.some((d) => d.id === BK.sel)) BK.sel = null;
  if (!BK.sel) BK.sel = (list.find((d) => game.check(d.id).ok) || list[0])?.id || null;
  // left page: the order (on a commission tab) and the list of patterns
  let left = '';
  if (tab.order) {
    const st = tab.st, c = tab.order;
    left += `<h2 style="color:${tab.color}">${escH(st.title)}</h2><div class="due${st.urgent ? ' urgent' : ''}">${escH(st.due)} · budget $${c.budget.toLocaleString()}</div>`
      + `<div class="brief">${escH(st.what)}${c.likes?.length ? ' · likes ' + escH(c.likes.join(', ')) : ''}</div>`
      + `<div class="lab">Still needed</div>` + st.needs.map((n) => `<div class="need${n.done ? ' done' : ''}"><b>${icon(n.done ? 'check' : 'todo', 18)}</b><span>${escH(n.label)}${n.note ? `<small>${escH(n.note)}</small>` : ''}</span></div>`).join('')
      + `<div class="lab">Patterns that fit</div>`;
  } else left += `<h2>All patterns</h2><div class="brief">${list.length} pattern${list.length === 1 ? '' : 's'} · ${game.hoursLeft()} of ${game.hoursMax()} bench hours left tonight</div>`;
  left += `<button type="button" class="sketchnew" data-sketch="${tab.order ? tab.order.id : ''}">${icon('pencil')}${tab.order ? 'Design one for ' + escH(tab.order.client) : 'Design a new piece'}</button>`;
  if (!tab.order && list.length) left += `<div class="lab">Or pick a pattern to make</div>`;
  left += list.map((d) => {
    const chk = game.check(d.id), forC = d.commissionId && openOrders(game.s).find((c) => c.id === d.commissionId);
    return `<button type="button" class="pat${BK.sel === d.id ? ' on' : ''}" data-pat="${d.id}"><span class="nm">${escH(d.name)}</span>`
      + `<span class="meta">${escH(d.type)} · ${escH((METALS[d.metal]?.name ?? d.metal).replace('Sterling silver', 'silver'))} · ${chk.plan?.hours ?? '?'} h${forC ? ' · for ' + escH(forC.client) : ''}</span>`
      + `<span class="chip ${chk.ok ? 'ok' : 'no'}">${chk.ok ? 'ready' : 'missing'}</span></button>`;
  }).join('') || `<div class="none">${tab.order ? 'No pattern fits this order yet. Design one above.' : 'No patterns yet. Design one above.'}</div>`;
  // right page: the selected pattern
  let right = '';
  const d = BK.sel && game.design(BK.sel);
  if (tab.order && tab.st.ready) {
    // the piece is made: hand it over from here
    const p = tab.st.piece, c = tab.order, pay = orderPay(c, p), rv = reviewOrder(c, p);
    right += `<h2>${escH(p.name)}</h2><div class="brief">${escH(p.grade)} · worth $${p.value}${p.chipped ? ' · chipped' : ''}</div>`
      + `<div class="row"><span>Agreed</span><span>$${c.budget}</span></div><div class="row"><span>Deposit paid</span><span>$${c.deposit}</span></div>`
      + `<div class="row big"><span>Balance</span><span>$${pay - c.deposit}</span></div>`
      + `<div class="note">${rv.happy ? escH(c.client) + ' pays in full' + (rv.tip ? ', plus a $' + rv.tip + ' tip (' + escH(rv.notes.join(', ')) + ')' : '') + '. Rep +' + rv.rep + '.' : escH(c.client) + ' pays only $' + pay + ': ' + escH(rv.notes.join(', ')) + '.'}</div>`
      + `<button type="button" class="craft" id="bookDeliver">${icon('gift')}Deliver to ${escH(c.client)} · collect $${pay - c.deposit}</button>`;
  } else if (d) {
    const chk = game.check(d.id), plan = chk.plan, stones = GROUPS.flatMap((k) => plan.stones[k]);
    const order = tab.order || (d.commissionId && openOrders(game.s).find((c) => c.id === d.commissionId)) || null;
    right += `<h2>${escH(d.name)}</h2><div class="sketch"></div>`
      + `<div class="row"><span>Metal</span><span>${escH(METALS[d.metal]?.name ?? d.metal)} · ${plan.metalGrams} g</span></div>`
      + `<div class="row"><span>Setting</span><span>${escH(SETTINGS[d.setting]?.name ?? 'Plain metal')} · ${escH({ high: 'high polish', brushed: 'brushed', hammered: 'hammered' }[d.finish] || 'high polish')}</span></div>`
      + `<div class="row"><span>Stones</span><span>${stones.length ? escH(stones.filter(Boolean).slice(0, 2).map(stoneLine).join(', ')) + (stones.length > 2 ? ' +' + (stones.length - 2) : '') + (stones.some((x) => !x) ? ' <em>(missing)</em>' : '') : 'none'}</span></div>`
      + `<div class="row"><span>Steps</span><span>${escH(plan.stages.map((x) => x.label).join(', '))}</span></div>`
      + `<div class="row"><span>Bench time</span><span>${plan.hours} h · difficulty ×${plan.difficulty}</span></div>`
      + `<div class="row big"><span>Base value</span><span>$${plan.baseValue.toLocaleString()}</span></div>`
      + (order ? `<div class="note">${escH(order.client)} pays the full $${order.budget} if the finished piece is worth at least $${Math.round(order.budget * 0.7)}${order.minGrade ? ' and is ' + order.minGrade.toLowerCase() + ' work or better' : ''}.</div>` : '')
      + (d.made ? `<div class="note">Made ${d.made} time${d.made === 1 ? '' : 's'}.</div>` : '')
      + (!chk.ok && stones.some((x) => !x) && refill(d, game.s) ? `<button type="button" class="craft" id="bookFit">${icon('gem')}Fit stones from stock</button>` : '')
      + `<div class="btnrow"><button type="button" class="craft" id="bookCraft"${chk.ok ? '' : ' disabled'}>${chk.ok ? (order ? 'Craft for ' + escH(order.client) : 'Craft it') + ' · ' + plan.hours + ' h' : escH(chk.reason)}</button>`
      + `<button type="button" class="craft edit" data-edit="${d.id}" title="Change this pattern on the sketch pad">${icon('pencil', 18)}Edit</button></div><div class="btnrow small"><button type="button" data-copy="${d.id}">Copy this pattern</button><button type="button" class="${BK.del === d.id ? 'loss' : ''}" data-del="${d.id}">${BK.del === d.id ? 'Really throw it out?' : 'Throw out'}</button></div>`;
  } else right += `<h2>&nbsp;</h2><div class="none">${list.length ? 'Pick a pattern on the left.' : tab.order ? 'Design a piece for this order on the left, and craft it right away.' : 'Design a piece on the left, and craft it right away.'}</div>`;
  bookEl.innerHTML = `<div class="spread"><button type="button" class="shut" id="bookShut" aria-label="Close the book">${icon('close')}</button>`
    + `<div class="page l">${left}</div><div class="page r">${right}</div>`
    + `<div class="tabs">${tabs.map((t) => `<button type="button" class="tab${t.id === tab.id ? ' on' : ''}" data-tab="${t.id}" style="--c:${t.color}">${escH(t.label)}${t.sub ? `<small>${escH(t.sub)}</small>` : ''}</button>`).join('')}</div></div>`;
  const sk = bookEl.querySelector('.sketch'); if (sk && d) sk.appendChild(sketchCanvas(d));
}
function openBook(tabId) {
  if (mode !== 'pick') return;
  if (tabId) BK.tab = tabId;
  BK.open = true; renderBook(); bookEl.classList.add('on'); play('page'); syncUI();
}
function closeBook() { if (!BK.open) return; BK.open = false; bookEl.classList.remove('on'); play('click'); syncUI(); }
bookEl.addEventListener('click', (e) => {
  e.stopPropagation();
  const t = e.target.closest('[data-tab]'), p = e.target.closest('[data-pat]');
  if (e.target === bookEl || e.target.closest('#bookShut')) return closeBook();
  if (t) { BK.tab = t.dataset.tab; BK.sel = null; play('page'); renderBook(); return; }
  const cp = e.target.closest('[data-copy]'), del = e.target.closest('[data-del]');
  if (cp) { const d = game.design(cp.dataset.copy), n = { ...structuredClone(d), id: 'd' + Math.random().toString(36).slice(2, 8), name: d.name.replace(/ copy( \d+)?$/, '') + ' copy', made: 0 }; delete n.commissionId; game.s.designs.push(n); BK.sel = n.id; save(game.s); play('page'); renderBook(); return; }
  if (del) {
    const id = del.dataset.del; if (BK.del !== id) { BK.del = id; play('click'); renderBook(); return; }
    const d = game.design(id); game.s.pieces.forEach((x) => { if (x.designId === id) x.tags = [...new Set([...(x.tags || []), ...(d.est?.tags || [])])]; }); // pieces already made keep their style
    game.s.designs = game.s.designs.filter((x) => x.id !== id); BK.del = BK.sel = null; save(game.s); play('page'); renderBook(); syncUI(); return;
  }
  BK.del = null;
  if (e.target.closest('#bookFit')) { const d = game.design(BK.sel), st = d && refill(d, game.s); if (st) { d.stones = st; save(game.s); play('good', { vol: 0.5 }); renderBook(); syncUI(); } return; }
  if (p) { BK.sel = p.dataset.pat; picked = BK.sel; play('click'); renderBook(); syncUI(); return; }
  const sk = e.target.closest('[data-sketch]'), ed = e.target.closest('[data-edit]');
  if (sk) return openStudio({ for: sk.dataset.sketch || null });
  if (ed) return openStudio({ design: ed.dataset.edit });
  if (e.target.closest('#bookDeliver')) {
    const r = deliverOrder(game.s, BK.tab); if (!r) return;
    save(game.s); play(r.happy ? 'good' : 'buy'); R().log = 'Delivered ' + r.c.client + '’s ' + r.c.type + '. Collected $' + r.bal + (r.tip ? ', with a $' + r.tip + ' tip' : '') + (r.rep ? '. Rep +' + r.rep : '') + '.';
    BK.tab = 'all'; BK.sel = null; buildBookTabs(); renderBook(); syncUI(); return;
  }
  if (e.target.closest('#bookCraft')) {
    const id = BK.sel, tab = BK.tab;
    if (!id || !game.check(id).ok) return;
    BK.open = false; bookEl.classList.remove('on');
    startPiece(id, tab !== 'all' ? tab : null);
  }
});
for (const t of ['pointerdown', 'pointerup', 'pointermove', 'wheel']) bookEl.addEventListener(t, (e) => e.stopPropagation());
addEventListener('keydown', (e) => { if (e.key === 'Escape' && BK.open) { e.preventDefault(); e.stopImmediatePropagation(); closeBook(); } }, true);

// ---------- job ticket (sketch pad prop on the right) ----------
function drawTicket() {
  const r = R(), d = game.design();
  redraw(ticketTex, (g, w, h) => {
    g.fillStyle = PAPER; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#cfe0ee'; g.lineWidth = 2; for (let y = 96; y < h; y += 46) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = '#e8a8a0'; g.beginPath(); g.moveTo(56, 0); g.lineTo(56, h); g.stroke();
    g.fillStyle = '#22181a'; g.font = '46px ' + HAND;
    if (!d || !r.plan) { g.fillText('Tonight’s bench', 66, 74); g.font = '34px ' + HAND; g.fillStyle = '#5a4a40'; ['Design a new piece,', 'or pick a pattern', 'from the book.', 'Hours left: ' + game.hoursLeft() + ' / ' + game.hoursMax(), 'In the case: $' + game.caseValue()].forEach((t, k) => g.fillText(t, 66, 132 + k * 46)); return; }
    g.fillText(d.name, 66, 74);
    let y = 132;
    r.plan.stages.forEach((st, i) => {
      const res = r.results[i], cur = r.phase === 'run' && i === r.stage && !res;
      g.font = '34px ' + HAND; g.fillStyle = cur ? '#a8621a' : '#5a4a40'; g.fillText((cur ? '› ' : '') + st.label, 66, y);
      if (res) { g.textAlign = 'right'; g.fillStyle = res.p >= 2 ? '#1e5a3e' : '#a8221a'; g.fillText(PTS[res.p], w - 20, y); g.textAlign = 'left'; }
      y += 46;
    });
    const a = r.results.length ? appraise(r.plan, r.results) : null;
    g.fillStyle = '#22181a'; g.fillRect(60, h - 124, w - 80, 3);
    g.font = '34px ' + HAND; g.fillText('Grade', 66, h - 82); g.fillText('Sells for', 66, h - 30);
    g.textAlign = 'right'; g.fillStyle = '#1e5a3e'; g.font = '42px ' + HAND;
    g.fillText(a ? a.grade : '—', w - 20, h - 82); g.fillText('$' + (a ? a.value : r.plan.baseValue), w - 20, h - 28); g.textAlign = 'left';
    if (r.phase === 'done' && a) { g.save(); g.translate(w / 2 + 40, 330); g.rotate(-0.22); g.strokeStyle = g.fillStyle = '#a8221a'; g.globalAlpha = 0.8; g.lineWidth = 6; g.font = '800 46px Jost, sans-serif'; g.textAlign = 'center'; const tw = g.measureText(a.grade.toUpperCase()).width + 36; g.strokeRect(-tw / 2, -44, tw, 62); g.fillText(a.grade.toUpperCase(), 0, 6); g.restore(); }
  });
}

// ---------- stage animations ----------
const CLOCK = { t: 0 };
let mode = 'pick'; // pick | intro | live | result | done
let modeT = 0, fx = null, lastRes = null;
const tmpV = new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t, clamp01 = (x) => Math.min(1, Math.max(0, x)), ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
function poseTo(q, y = 0, x = 0, z = 0) { pose.userData.goal = { q, p: V(x, y, z) }; }
const isPlate = () => piece.K.kind === 'plate';
function outerR() { return isPlate() ? piece.K.plateR * piece.K.scale : (piece.R0 * Math.max(piece.K.ovalX, piece.K.ovalY) + piece.K.t / 2) * piece.K.scale; }
function hammerAt(hit) {
  const q = Q(0, 1.25, 0, 'YXZ'), faceOff = V(0, -0.0456 * TOOL.hammer, -0.235 * TOOL.hammer).applyQuaternion(q);
  goTo('hammer', hit.clone().sub(faceOff), q, 6);
}
const FX = {
  shape: {
    dur: 1.7,
    enter() {
      const K = piece.K, sc = K.scale;
      this.blows = 0; this.bend0 = piece.P.bend;
      if (isPlate()) {
        // pendant / earrings: dome and true the plate flat on the pin, bail already formed
        poseTo(Q(-Math.PI / 2, 0, 0), 0.0006 * sc + 0.002);
        (piece.plates || []).forEach((p) => p.scale.set(0.92, 0.92, 0.45));
        pose.updateMatrixWorld(true);
        this.hit = PIN.clone().add(V(K.plateR * sc * 0.45, 0.0016 * sc + 0.002, K.plateR * sc * 0.4));
      } else {
        const rin = (piece.R0 - K.t / 2) * sc, yaw = -0.8, cy = outerR() + 0.012;
        poseTo(Q(0, yaw, 0), cy);
        // mandrel along the ring axis, scaled so its taper matches the ring's inside 18 cm from the tip
        const sr = rin / (0.0075 + 0.006 * 0.07 / 0.28);
        mandrelModel.scale.set(TOOL.mandrel, sr, sr);
        const axis = V(0, 0, 1).applyAxisAngle(V(0, 1, 0), yaw);
        goTo('mandrel', PIN.clone().add(V(0, cy, 0)).addScaledVector(axis, 0.07 * TOOL.mandrel), new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), axis.clone().negate()));
        this.hit = PIN.clone().add(V(0, cy + piece.R0 * K.ovalY * sc + K.t * sc * 0.5, 0));
      }
      hammerAt(this.hit); hammerSwing.rotation.x = 0.12;
      setMetal({ rough: 0.45, dull: 0.25 });
    },
    idle(dt, t) { hammerSwing.rotation.x = lerp(hammerSwing.rotation.x, 0.07 + 0.04 * Math.sin(t * 5), 1 - Math.exp(-dt * 8)); },
    tap(res) { // one blow of several
      const K = piece.K, fin = [0.93, 0.97, 1, 1][res.p] * K.endBend, f = ++this.blows / res.total;
      if (isPlate()) (piece.plates || []).forEach((p) => p.scale.set(lerp(0.92, 1, f), lerp(0.92, 1, f), lerp(0.45, 1, f)));
      else { piece.P.bend = lerp(this.bend0, fin, f); piece.P.kink = [0.3, 0.12, 0.03, 0][res.p]; updateBand(); }
      hammerSwing.rotation.x = 0; sparks(this.hit, res.p >= 2 ? 18 : 28, res.p === 0 ? 1.3 : 0.9); sfx.ping(); addDent(this.blows, res.p); work.userData.kick = 1;
    },
    strike(res) { this.res = res; this.pre = this.blows; this.final = { bend: [0.88, 0.95, 1, 1][res.p] * piece.K.endBend, kink: [0.55, 0.28, 0.06, 0][res.p] }; this.blowsAt = this.pre ? [0] : [0, 0.4, 0.8]; },
    play(dt, t) {
      // three quick blows; each one bends the strip further round the mandrel (or domes the plate)
      const blowT = this.blowsAt.reduce((acc, b) => (t >= b ? b : acc), 0), local = t - blowT, n = this.pre + this.blowsAt.filter((b) => t >= b).length;
      hammerSwing.rotation.x = local < 0.07 ? lerp(0.3, 0, local / 0.07) : lerp(0, 0.3, ease((local - 0.07) / 0.25));
      if (n > this.blows && local >= 0.07) {
        this.blows = n;
        const f = n / 3, fin = this.final;
        if (isPlate()) (piece.plates || []).forEach((p) => p.scale.set(lerp(0.92, 1, f), lerp(0.92, 1, f) * (1 - fin.kink * 0.1), lerp(0.45, 1, f)));
        else { piece.P.bend = lerp(this.bend0, fin.bend, f); piece.P.kink = fin.kink * f; updateBand(); }
        sparks(this.hit, this.res.p >= 2 ? 22 : 34, this.res.p === 0 ? 1.4 : 1);
        if (n === this.pre + 1) pop(this.res.p >= 2 ? 'ping' : 'tink', this.hit.clone().add(V(0.05, 0.05, 0)), 0.075);
        sfx.ping(); addDent(n, this.res.p);
        if (piece.finish === 'hammered') for (let k = 0; k < 4; k++) addDent(n + k * 0.7 - 1.5, 3, true);
        work.userData.kick = 1;
      }
      if (t > (this.pre ? 0.45 : 1.1)) hammerSwing.rotation.x = lerp(hammerSwing.rotation.x, 0.35, 0.1);
      return t >= (this.pre ? 0.95 : this.dur);
    },
    exit() { park('hammer'); park('mandrel'); }
  },
  solder: {
    dur: 2.1,
    enter() {
      const K = piece.K, sc = K.scale, plate = isPlate();
      const y = 0.014 * TOOL.block + (plate ? 0.0006 * sc : K.w * sc / 2);
      goTo('block', PIN.clone().add(V(0, -0.001, plate ? -0.012 : 0)), Q(0, 0.12, 0), 8);
      poseTo(Q(-Math.PI / 2, 0, 0).premultiply(Q(0, plate ? 0 : 0.25, 0)), y + 0.001);
      // a gap at the seam until the solder flows into it
      piece.P.bend = Math.min(piece.P.bend, K.endBend) * 0.985; updateBand();
      piece.pallion.visible = true; piece.pallion.position.set(0, -piece.R0 * K.ovalY, K.w * 0.6);
      piece.bead.visible = false; piece.fillet.visible = false;
      this.flowed = false; this.smokeT = 0; this.torchIn = true;
      setMetal({ rough: 0.5, dull: 0.3 });
    },
    aim() {
      // hold the torch so the flame's hot tip plays over the seam, coming in from the left
      pose.updateMatrixWorld(true);
      const seam = seamWorld(), q = Q(0, Math.PI / 2 - 0.15, 0);
      torchG.updateMatrixWorld(true);
      const fo = named(torchModel, 'flame_origin');
      const local = fo.getWorldPosition(new THREE.Vector3()).applyMatrix4(new THREE.Matrix4().copy(torchG.matrixWorld).invert());
      const dir = V(0, 0, 1).applyQuaternion(fo.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(torchG.quaternion.clone().invert()).applyQuaternion(q);
      return { p: seam.clone().sub(local.applyQuaternion(q)).addScaledVector(dir, -0.045 * TOOL.torch), q, seam };
    },
    idle(dt) {
      const st = game.stage(), pos = R().pos;
      if (this.torchIn) { const a = this.aim(); goTo('torch', a.p, a.q, 6); }
      flame.visible = tools.torch.obj.position.distanceTo(tools.torch.goal.p) < 0.03;
      heatLook(pos);
      // the solder chip balls up, then flows into the seam
      const K = piece.K, seamY = -piece.R0 * K.ovalY;
      if (pos > st.zone[0] - 10 && !this.flowed) { piece.pallion.visible = false; piece.bead.visible = true; const b = clamp01((pos - (st.zone[0] - 10)) / 10); piece.bead.scale.setScalar(0.7 + 0.3 * b); piece.bead.position.set(0, seamY, K.w * (0.6 - 0.25 * b)); }
      if (pos >= st.zone[0]) this.flowed = true;
      if (this.flowed) { const f = clamp01((pos - st.zone[0]) / 5); piece.bead.scale.setScalar(Math.max(0.01, 1 - f)); piece.bead.visible = f < 1; piece.fillet.visible = true; piece.fillet.scale.set(K.w * 0.5, K.t * 0.9, K.w * 0.55).multiplyScalar(0.4 + 0.6 * f); piece.fillet.position.set(0, seamY, 0); if (piece.P.bend < K.endBend) { piece.P.bend = lerp(piece.P.bend, K.endBend, f); updateBand(); } }
      // overheating: slump + smoke past the zone
      if (pos > st.zone[1] + 4) { piece.P.slump = clamp01((pos - st.zone[1] - 4) / (100 - st.zone[1] - 4)) ** 1.6; updateBand(); this.smokeT += dt; if (this.smokeT > 0.25) { this.smokeT = 0; smoke(seamWorld()); } }
      if (Math.random() < 0.3) emit(1, seamWorld(), (q) => { q.life = 0.3; q.v.set((Math.random() - 0.5) * 0.1, 0.15, (Math.random() - 0.5) * 0.1); q.c.setHSL(0.08, 1, 0.55); q.g = -0.2; });
    },
    strike(res) {
      this.res = res; this.torchIn = false; this.cool = R().pos;
      const a = this.aim(); goTo('torch', a.p.clone().add(V(-0.1, 0.12, 0.02)), a.q, 4);
      flame.visible = false;
      if (res.overheat) { piece.P.slump = 1; piece.P.bend = piece.K.endBend; updateBand(); pop('fsss', seamWorld().add(V(0.03, 0.05, 0)), 0.08); for (let k = 0; k < 4; k++) smoke(seamWorld()); piece.fillet.visible = true; piece.fillet.scale.set(piece.K.w * 0.9, piece.K.t * 1.6, piece.K.w * 0.9); piece.bead.visible = false; }
      else if (res.cold) { piece.bead.visible = true; piece.fillet.visible = false; }
      else sfx.hiss();
    },
    play(dt, t) { heatLook(this.cool * Math.exp(-t * 1.6), this.res.overheat ? 1 : 0); if (t > 1.5) park('block', 5); return t >= this.dur; },
    exit() { park('torch'); park('block'); flame.visible = false; flameLight.intensity = 0; }
  },
  set: {
    dur: 1.75,
    enter() {
      if (isPlate()) poseTo(Q(-Math.PI / 2 + 0.55, 0, 0), 0.016);
      else poseTo(Q(0.15, -0.35, 0), outerR() - 0.003);
      this.group = game.stage().group; this.targets = [...(piece.groups[this.group] || [])]; this.res = null; this.sparkled = false;
      setMetal({ rough: 0.48, dull: 0.18 });
    },
    center() { return piece.g.getWorldPosition(new THREE.Vector3()); },
    pusherAt(tg, push = 0) {
      // the pusher leans in from the right, tip just outside the prong, pressing toward the stone
      pose.updateMatrixWorld(true);
      const tip = tg.world(), out = tg.out();
      const axis = out.clone().multiplyScalar(0.55).add(V(0.35, 1, 0.25)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), axis);
      return { p: tip.clone().addScaledVector(out, 0.006 * (1 - push)).add(V(0, 0.004 + 0.003 * (1 - push), 0)), q };
    },
    idle(dt, t) { if (!this.targets.length) return; const a = this.pusherAt(this.targets[0], 0); a.p.y += 0.006 + 0.004 * Math.sin(t * 9); goTo('pusher', a.p, a.q, 10); },
    tap(res) { // press the first half down; the second blow does the rest
      const half = Math.floor(this.targets.length / 2); if (!half) return;
      this.targets.splice(0, half).forEach((tg) => tg.apply([0.7, 0.85, 1, 1][res.p])); sfx.click();
      if (res.p === 3) glint(this.center().add(V(0, 0.012, 0)));
    },
    strike(res) { this.res = res; this.step = -1; this.per = Math.min(0.3, 1.2 / Math.max(1, this.targets.length)); },
    play(dt, t) {
      const n = this.targets.length, T = this.per, botch = this.res.p === 0, rough = this.res.p === 1;
      const failAt = botch ? Math.min(n - 1, Math.max(0, Math.floor(n * 0.6))) : -1;
      if (t < n * T) {
        const i = Math.min(n - 1, Math.floor(t / T)), f = (t - i * T) / T, push = f < 0.45 ? 0 : (f - 0.45) / 0.55, tg = this.targets[i];
        // catch up anything skipped by a long frame
        for (let k = 0; k < i; k++) if (k !== failAt) this.targets[k].apply(botch && k > failAt ? 0.75 : rough && k === n - 1 ? 0.55 : 1);
        const a = this.pusherAt(tg, push); goTo('pusher', a.p, a.q, 26);
        if (i !== failAt) tg.apply(ease(push) * (rough && i === n - 1 ? 0.55 : botch && i > failAt ? 0.75 : 1));
        else if (f > 0.6 && !tg.chipped) { tg.chipped = true; chipStone(tg.stone); }
        if (i !== this.step) { this.step = i; sfx.click(); }
      }
      // a long frame can skip the botched prong's window; never lose the chip
      if (failAt >= 0 && t >= (failAt + 0.6) * T && !this.targets[failAt].chipped) { this.targets[failAt].chipped = true; chipStone(this.targets[failAt].stone); }
      if (t < n * T) { /* pressing */ } else if (t < n * T + 0.15) {
        this.targets.forEach((tg, k) => { if (k !== failAt) tg.apply(botch && k > failAt ? 0.75 : rough && k === n - 1 ? 0.55 : 1); });
        if (!this.sparkled && this.res.p === 3) { this.sparkled = true; glint(this.targets[0].stone.getWorldPosition(new THREE.Vector3()).add(V(0, 0.012, 0))); }
        goTo('pusher', tools.pusher.obj.position.clone().add(V(0.03, 0.06, 0)), tools.pusher.obj.quaternion, 6);
      }
      return t >= Math.max(this.dur, n * T + 0.55);
    },
    exit() { park('pusher'); }
  },
  polish: {
    dur: 2.0,
    enter() {
      const r = outerR(), cy = 0.095 * TOOL.polisher - 0.01;
      if (isPlate()) poseTo(Q(0.15, 0, 0), cy, -0.03);
      else poseTo(Q(0.1, 0.05, 0), cy - (outerR() - (piece.R0 * piece.K.ovalY + piece.K.t / 2) * piece.K.scale), -0.03);
      // motor to the right, buff facing the camera, its rim touching the piece's right side
      const wheelR = 0.058 * TOOL.polisher, q = Q(0, -Math.PI / 2, 0), wheelLocal = V(0.135, 0.095, 0).multiplyScalar(TOOL.polisher).applyQuaternion(q);
      goTo('polisher', PIN.clone().add(V(-0.03 + r + wheelR - 0.006, cy + 0.01, 0)).sub(wheelLocal), q, 5);
      this.shine = 0; this.res = null; this.fluff = 0; this.lifted = false;
      setMetal({ rough: 0.5, dull: 0.15 });
    },
    idle(dt) {
      wheel.rotation.x -= dt * 22;
      this.shine = Math.max(this.shine, Math.min(0.55, this.shine + dt * 0.18)); shineLook(this.shine);
      this.fluff += dt;
      if (this.fluff > 0.03 && tools.polisher.obj.position.distanceTo(tools.polisher.goal.p) < 0.01) { this.fluff = 0; buffParticles(); }
      work.userData.jiggle = 1;
    },
    tap(res) { this.shine = Math.max(this.shine, 0.3) + [0, 0.08, 0.16, 0.24][res.p]; shineLook(this.shine); buffParticles(); buffParticles(); },
    strike(res) { this.res = res; this.from = this.shine; this.to = [0.25, 0.55, 0.82, 1][res.p]; },
    play(dt, t) {
      wheel.rotation.x -= dt * 22 * Math.max(0, 1 - t / 1.4);
      this.shine = lerp(this.from, this.to, ease(t / 0.6)); shineLook(this.shine);
      if (t > 0.15 && !this.lifted) {
        this.lifted = true; pose.userData.goal.p.y += 0.02; pose.userData.goal.p.x -= 0.02;
        if (this.res.p === 3) { const c = piece.g.getWorldPosition(new THREE.Vector3()); glint(c.clone().add(V(0.015, 0.03, 0.02))); pop('shine', c.add(V(-0.06, 0.06, 0.02)), 0.08); }
      }
      return t >= this.dur;
    },
    exit() { park('polisher', 4); }
  }
};
function heatLook(pos, burnt = 0) {
  // dull red (~40) -> cherry -> orange (~75) -> yellow-white (100)
  const h = clamp01((pos - 30) / 70);
  const c = new THREE.Color().setHSL(0.005 + 0.07 * h * h, 1, 0.5);
  setMetal({ rough: 0.7, dull: 0.4 + 0.6 * h, glow: h < 0.01 ? 0 : 0.3 + 1.4 * h * h, glowColor: c, scorch: Math.max(burnt, clamp01((pos - 84) / 16) * 0.9), wide: 0.25 + 0.35 * h });
  if (flame.visible) { flameLight.intensity = 0.15; flame.getWorldPosition(flameLight.position); flameLight.color.setHSL(0.62, 0.6, 0.7); } else flameLight.intensity = 0;
}
function shineLook(s) {
  const scorched = R().results.some((r) => r.overheat);
  setMetal({ rough: lerp(0.5, piece.finishRough, s), dull: lerp(0.15, 0, s) + (scorched ? 0.25 : 0), scorch: scorched ? 0.55 * (1 - s * 0.5) : 0 });
  piece.shine = s;
}
function buffParticles() {
  const wp = wheel.getWorldPosition(new THREE.Vector3());
  emit(2, wp.clone().add(V(-0.058, -0.02, 0.01)), (q) => { q.life = 0.5; q.v.set(-0.2 - Math.random() * 0.2, -0.1 + Math.random() * 0.25, 0.1 * (Math.random() - 0.5)); q.c.set(Math.random() < 0.5 ? 0xa84a30 : 0x8a6a4a).multiplyScalar(0.6); q.g = 0.6; });
}
function glint(at) { emit(16, at, (q, k) => { q.life = 0.6; const a = (k / 16) * Math.PI * 2; q.v.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0); q.c.set(0xfff4d0); q.g = 0; }); }
function addDent(n, p, small = false) {
  // bright hammer-flat marks on the metal where the blows land
  const K = piece.K, rough = p < 2, r = K.w * (small ? 0.22 : rough ? 0.45 : 0.3);
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: rough ? 0.55 : 0.05, envMap: scene.environment, envMapIntensity: 2, polygonOffset: true, polygonOffsetFactor: -2 }));
  if (isPlate()) {
    const pl = piece.plates[0]; m.scale.setScalar(2.2); m.position.set((Math.random() - 0.5) * K.plateR * 1.2, (Math.random() - 0.5) * K.plateR * 1.2, 0.00045); pl.parent.add(m);
  } else {
    const a = (n - 2) * 0.22 + (Math.random() - 0.5) * (small ? 1.6 : 0.1), R = piece.R0 + K.t / 2 + 0.00003;
    m.position.set(Math.sin(a) * R, Math.cos(a) * R, (Math.random() - 0.5) * K.w * 0.5);
    m.lookAt(m.position.clone().multiplyScalar(2).setZ(m.position.z)); piece.bandHolder.add(m);
  }
}
function chipStone(st) {
  const { geo, n, p0 } = chippedGeometry(st.geometry);
  st.geometry = geo; piece.chips++;
  // chalky scar on the cut face + crack lines
  const scar = new THREE.Mesh(new THREE.CircleGeometry(0.0013, 7), new THREE.MeshStandardMaterial({ color: 0xf2f4ff, roughness: 1, transparent: true, opacity: 0.92 }));
  scar.position.copy(p0).addScaledVector(n, 0.00005); scar.lookAt(scar.position.clone().add(n)); st.add(scar);
  const yT = geo.boundingBox.max.y + 0.00005;
  st.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0.0012, yT, 0.0004), V(0.0002, yT, -0.0002), V(-0.0007, yT, 0.0009), V(0.0002, yT, -0.0002), V(-0.0004, yT, -0.0014)]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })));
  // a shard flies off
  const at = st.getWorldPosition(new THREE.Vector3()), ws = st.getWorldScale(new THREE.Vector3()).x;
  const shard = new THREE.Mesh(new THREE.TetrahedronGeometry(0.0013 * ws), st.material); shard.position.copy(at).add(V(0.006, 0.01, 0)); scene.add(shard);
  shard.userData.v = V(0.35, 0.6, 0.25); shard.userData.life = 1.6; flying.push(shard);
  pop('krak', at.clone().add(V(0.05, 0.05, 0.01)), 0.09); sparks(at, 14, 0.5); sfx.crack();
  flash = 1;
}
const flying = [];
// ---------- the sketch pad: design a piece right here at the bench, then craft it straight away ----------
// The design studio runs in an overlay frame (design.html?embed). It saves into the shared save and posts back
// { craft: id } to start crafting, { close: true } to put the pad down, or { saved: id } after each save.
const studioEl = document.getElementById('studio');
const ST = { open: false, saved: null, from: null };
const studioOpen = () => ST.open;
function openStudio({ design = null, for: forId = null } = {}) {
  if (mode !== 'pick' || ST.open) return;
  save(game.s); // the studio reads the save fresh
  ST.from = BK.open ? BK.tab : null; ST.saved = null;
  if (BK.open) { BK.open = false; bookEl.classList.remove('on'); }
  const q = new URLSearchParams({ embed: '1' }); if (design) q.set('design', design); else if (forId) q.set('for', forId);
  studioEl.innerHTML = `<iframe title="Sketch pad" src="design.html?${q}"></iframe>`;
  ST.open = true; studioEl.classList.add('on'); play('page'); syncUI();
}
function closeStudio({ craft = null, commissionId = null } = {}) {
  if (!ST.open) return;
  ST.open = false; studioEl.classList.remove('on'); studioEl.innerHTML = '';
  // pick up what the studio saved (new or changed patterns)
  game.attach(load()); buildBookTabs();
  if (craft) {
    if (game.check(craft).ok) { picked = null; startPiece(craft, commissionId); return; }
    BK.tab = 'all'; BK.sel = craft; openBook(); return; // can't make it tonight: show why in the book
  }
  if (ST.saved || ST.from !== null) { if (ST.saved) { BK.tab = ST.from || 'all'; BK.sel = ST.saved; } openBook(); } // back to the book, on what was just saved
  else syncUI();
}
addEventListener('message', (e) => {
  const m = e.data;
  if (e.origin !== location.origin || !m || m.dd !== 'studio' || !ST.open) return;
  if (m.saved) ST.saved = m.saved;
  if (m.craft) closeStudio({ craft: m.craft, commissionId: m.commissionId || null });
  else if (m.close) { play('click'); closeStudio(); }
});

let flash = 0;

// ---------- flow ----------
function beginStage() {
  const st = game.stage();
  fx = FX[st.key]; mode = 'intro'; modeT = 0; lastRes = null;
  fx.enter(); frameCam(st.key === 'polish' ? 'polish' : 'work');
  gauge.visible = true; drawStrip(st, 0); setSlider(0);
  syncUI();
}
function startPiece(id, commissionId = null) {
  if (!game.start(id, commissionId)) { syncUI(); return; }
  picked = null; buildPiece(game.design());
  work.visible = true;
  book3d.away = true;
  beginStage();
}
let lastTap = -1; // a double tap must not land two blows
const strikeNow = () => { if (CLOCK.t - lastTap < 0.16) return null; lastTap = CLOCK.t; return game.strike(); };
function onStrike(res) {
  if (!res) return;
  if (res.partial) { fx.tap?.(res); frozen = false; drawStrip(game.stage(), R().pos); showVerdict(res, true); syncUI(); return; }
  lastRes = res; mode = 'result'; modeT = 0; frozen = false;
  fx.strike(res);
  drawStrip(game.stage(), R().pos, res.at);
  showVerdict(res);
  syncUI();
}
function finishStage() {
  fx.exit && fx.exit();
  const r = game.advance();
  if (r === 'stage') beginStage();
  else if (r === 'done') showEnd();
}
function showEnd() {
  mode = 'done'; modeT = 0; gauge.visible = false; frameCam('done');
  poseTo(isPlate() ? Q(0.35, 0, 0) : Q(0.25, 0, 0), isPlate() ? outerR() + 0.02 : outerR() + 0.02);
  syncUI(); renderCard();
  const f = R().final;
  play(f.grade === 'Masterwork' ? 'masterwork' : f.grade === 'Rough' || f.chipped ? 'botch' : 'good', { duck: f.grade === 'Masterwork' });
}
function nextPiece() {
  game.next(); mode = 'pick'; buildPiece(null); work.visible = false; $('card').style.display = 'none';
  buildBookTabs(); book3d.away = false; frameCam('pick'); syncUI();
}

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
function syncUI() {
  const s = game.s, r = R();
  const st = (v, l, c = '') => `<span class="st ${c}"><b>${v}</b><i>${l}</i></span>`;
  const metals = Object.entries(s.metals).filter(([, g]) => g > 0).sort((a, b) => b[1] - a[1]), more = metals.length - 4;
  $('hud').innerHTML = `<span class="st"><span class="shop">Workbench</span><i>${dayName(s.day)}, day ${s.day}</i></span>` + st(`${game.hoursLeft()} of ${game.hoursMax()}`, 'bench hours left', 'cash')
    + metals.slice(0, 4).map(([k, g]) => st(`<span class="mt" style="--c:${hex(METALS[k]?.color ?? 0xcccccc)}">${Math.round(g * 10) / 10}g</span>`, (METALS[k]?.name ?? k).replace('Sterling silver', 'silver').replace(' yellow gold', ' yellow').replace(' white gold', ' white').replace(' rose gold', ' rose').toLowerCase())).join('')
    + (more > 0 ? st('+' + more, 'more metals') : '') + st(s.stones.length, 'stones') + st('$' + game.caseValue().toLocaleString(), 'on display');
  const act = $('act');
  if (mode === 'live' || mode === 'intro') { act.style.display = ''; act.disabled = mode !== 'live'; act.innerHTML = game.stage().verb + pips(game.stage(), r.hits) + '<kbd>Space</kbd>'; }
  else if (mode === 'pick' && !bookOpen()) { act.style.display = ''; act.disabled = false; act.innerHTML = icon('book') + 'Open the pattern book<kbd>Space</kbd>'; }
  else act.style.display = 'none';
  $('sketch').style.display = mode === 'pick' && !bookOpen() && !studioOpen() ? '' : 'none';
  let log = r.log;
  if (mode === 'pick') {
    const any = game.designs().some((d) => game.check(d.id).ok);
    log = bookOpen() ? 'Pick a pattern, or a commission tab to see what that order still needs.' : !game.designs().length ? 'No patterns yet. Design a piece right here, then craft it.' : any ? 'Design a new piece, or open the pattern book to make a saved one.' : 'Nothing saved can be made with this stock. Design something new, or get supplies at the counter.';
  } else if (mode === 'intro' || mode === 'live') { const st = game.stage(); log = st.how + (r.streak >= 3 ? ' You’re in the groove: the gold is wider.' : st.hits > 1 && !r.hits.length ? ` ${st.hits} blows, and the gold moves after each.` : ''); }
  $('log').textContent = log;
  if (bookOpen()) renderBook(); drawTicket();
  teach();
}
// ---------- tutorial tips ----------
const tutV = new THREE.Vector3();
function bookOnScreen() { bookG.getWorldPosition(tutV); tutV.y += BOOK.h; tutV.project(camera); return tutV.z > 1 || book3d.away ? null : { x: (tutV.x + 1) / 2 * innerWidth, y: (1 - tutV.y) / 2 * innerHeight }; }
function teach() {
  const T = tutorial, crafting = () => mode === 'intro' || mode === 'live' || mode === 'result';
  T.placeAt(bookOpen() ? [{ left: 14, bottom: 18 }, { right: 14, top: 96 }] : [{ left: 14, bottom: 18 }, { left: 14, below: 14 }]); // open book: bottom-left, clear of the Craft button
  if (studioOpen()) return; // the sketch pad has its own tips
  if (mode === 'pick' && !bookOpen()) {
    if (!game.designs().length) T.tip('benchEmpty', { at: '#sketch', stale: () => mode !== 'pick' || bookOpen() || studioOpen() });
    else T.tip('bench', { at: () => ['#sketch', '#act', bookOnScreen()], stale: () => mode !== 'pick' || bookOpen() || studioOpen() });
  }
  if (mode === 'pick' && bookOpen()) T.tip('benchBook', { at: () => [bookEl.querySelector('.sketchnew'), bookEl.querySelector('.pat .chip'), bookEl.querySelector('.tabs')], stale: () => !bookOpen() });
  if (mode === 'intro' || mode === 'live') T.tip('benchStage', { at: '#act', stale: () => !crafting() });
  if (mode === 'done') T.tip('benchDone', { at: '#card', stale: () => mode !== 'done' });
}
// the timing game waits while a tip about it is on screen
const tipPause = () => tutorial.current === 'benchStage' && (mode === 'intro' || mode === 'live');
addEventListener('tutorial:on', () => { if (window.__ready) syncUI(); });
let verdictT = 0;
/** The blows of a stage as little diamonds, filled in by how well each landed. */
const HIT_COL = ['#c8473c', '#d9a24a', '#5fae86', '#f0c95e'];
const pips = (st, hits) => (st.hits > 1 ? `<span class="pips">${Array.from({ length: st.hits }, (_, i) => `<i${hits[i] == null ? '' : ` style="background:${HIT_COL[hits[i]]}"`}></i>`).join('')}</span>` : '');
function showVerdict(res, small = false) {
  const v = $('verdict'), col = ['#ff9d92', '#f0c27a', '#a5e0bd', '#f0d08a'][res.p];
  const sub = small ? (res.streak >= 3 ? res.streak + ' perfect in a row' : (res.total - res.n) + ' to go') : res.overheat ? 'the joint melted' : res.chipped ? 'stone chipped!' : res.cold ? 'cold joint' : game.stage().label;
  v.innerHTML = `<small>${sub}</small><span style="color:${col}">${PTS[res.p]}${res.p === 3 ? '!' : ''}</span>`;
  v.classList.add('on'); verdictT = small ? 0.6 : 1.3; if (small) play(res.p === 3 ? 'good' : 'click', { vol: 0.35 });
}
function renderCard() {
  const r = R(), f = r.final, plan = r.plan, d = game.design(), card = $('card');
  const col = { Masterwork: '#1e5a3e', Fine: '#2f5fb8', Standard: '#7a5a20', Rough: '#a8221a' }[f.grade];
  const rows = plan.stages.map((st, i) => { const x = r.results[i]; return `<div class="row"><span>${st.label}${x.overheat ? ' <span style="color:#a8221a">(melted)</span>' : x.chipped ? ' <span style="color:#a8221a">(chipped)</span>' : ''}</span><span style="color:${x.p >= 2 ? '#1e5a3e' : '#a8221a'}">${pips(st, x.hits || [])}${PTS[x.p]}</span></div>`; }).join('');
  const mname = (METALS[d.metal]?.name ?? d.metal).toLowerCase();
  const math = `<div>Stones $${plan.stoneValue.toLocaleString()} + ${mname} ${plan.metalGrams} g $${plan.metalValue.toLocaleString()} + design $${plan.premium.toLocaleString()} = <u>$${plan.baseValue.toLocaleString()}</u></div>`
    + `<div>$${plan.baseValue.toLocaleString()} × ${f.grade} ×${f.mult}` + (f.chipped ? ` × chipped ×${CHIP_MULT}` : '') + ` ≈ <b>$${f.value.toLocaleString()}</b></div>`;
  const notes = f.learned?.length ? ['<b>You’re getting better.</b> ' + f.learned.join('. ') + '.'] : [], fans = f.piece.commissionId ? [] : admirers(game.s, [...f.piece.tags, f.piece.type, ...(f.piece.stoneKinds || [])], f.grade, f.value).slice(0, 2);
  if (f.piece.commissionId) { const o = game.s.commissions.find((c) => c.id === f.piece.commissionId), v = o && reviewOrder(o, f.piece); if (v) notes.push(v.happy ? `${escH(o.client)} will love it${v.tip ? ' and tip $' + v.tip : ''}.` : `${escH(o.client)} will pay $${v.pay}: ${v.notes.join(', ')}.`); }
  else if (fans.length) notes.push('Should suit ' + fans.map((x) => escH(CHARS[x.who].name) + ' (' + x.why.slice(0, 2).join(', ') + ')').join(' and ') + '.');
  if (!f.piece.commissionId && trendMult(game.s, f.piece.tags) > 1) notes.push('In fashion right now: buyers pay more for it.');
  card.innerHTML = `<h2>${d.name}</h2><div class="sub">Craftsmanship ${Math.round(f.q * 100)}% · ${Math.round(r.results.reduce((a, x) => a + (x.pts ?? x.p), 0) * 10) / 10} of ${3 * r.results.length} points</div>
    <div class="stamp pre" id="stamp" style="color:${col}">${f.grade}</div>${rows}
    <div class="math">${math}</div>
    ${notes.map((n) => `<div class="sub">${n}</div>`).join('')}
    <div class="btns"><button class="go" id="caseBtn" type="button">${f.piece.commissionId ? 'Set aside for ' + (game.s.commissions.find((c) => c.id === f.piece.commissionId)?.client ?? 'the client') : 'Put in display case'}</button><button class="back" id="backBtn" type="button">Back to counter</button></div>`;
  card.style.display = 'flex';
  $('caseBtn').onclick = (e) => { e.stopPropagation(); play('buy'); nextPiece(); };
  $('backBtn').onclick = (e) => { e.stopPropagation(); play('click'); setTimeout(() => { location.href = 'index.html'; }, 120); };
  setTimeout(() => { if ($('stamp')) { $('stamp').classList.remove('pre'); play('stamp'); } }, 250);
}
$('sketch').onclick = (e) => { e.stopPropagation(); if (menuOpen()) return; initAudio(); openStudio(); };
$('act').onclick = (e) => { e.stopPropagation(); if (menuOpen()) return; initAudio(); if (mode === 'live') onStrike(strikeNow()); else if (mode === 'pick') openBook(); };

// ---------- input ----------
// shared in-game menu (top-left button + Esc); the camera never follows the mouse
const menu = installMenu({ scene: 'bench', onChange: () => syncUI(), beforeLeave: () => save(game.s), getState: () => game.s });
const menuOpen = () => (menu && menu.isOpen) || bookOpen() || studioOpen() || tipPause();
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
function bookAt(e) { mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera); return !!ray.intersectObjects(bookParts, false)[0]; }
renderer.domElement.addEventListener('pointermove', (e) => { if (mode !== 'pick') { book3d.hover = false; renderer.domElement.style.cursor = mode === 'live' ? 'crosshair' : 'default'; return; } book3d.hover = bookAt(e); renderer.domElement.style.cursor = book3d.hover ? 'pointer' : 'default'; });
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (menuOpen() || e.button !== 0) return;
  initAudio();
  if (mode === 'live') { onStrike(strikeNow()); return; }
  if (mode === 'pick' && bookAt(e)) openBook();
});
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  if (studioOpen()) return;
  if (tipPause() && !(menu && menu.isOpen)) { e.preventDefault(); tutorial.dismiss(); return; } // Space closes the tip, then the next Space strikes
  if (menuOpen() || (e.target && e.target.closest && e.target.closest('button, a'))) return;
  e.preventDefault(); initAudio();
  if (mode === 'live') onStrike(strikeNow());
  else if (mode === 'pick') openBook();
  else if (mode === 'done') nextPiece();
});

// ---------- loop ----------
const clk = new THREE.Clock();
let timeScale = 1, frozen = false;
function frame() {
  const dt = Math.min(clk.getDelta(), 0.05) * (menuOpen() ? 0 : timeScale); CLOCK.t += dt; const t = CLOCK.t;
  modeT += dt;
  if (mode === 'intro') { fx.idle && fx.idle(dt, t); if (modeT > 0.8) { mode = 'live'; syncUI(); } }
  else if (mode === 'live') {
    fx.idle && fx.idle(dt, t);
    const res = frozen ? null : game.tick(dt);
    if (res) onStrike(res);
    else { setSlider(R().pos); if (game.stage().type === 'gauge') drawStrip(game.stage(), R().pos); }
  } else if (mode === 'result') {
    if (fx.play(dt, modeT)) finishStage();
  } else if (mode === 'done') {
    pose.rotation.y += dt * 0.6; pose.userData.goal = null;
    if (Math.random() < 0.06 && piece.shine > 0.7) glint(piece.g.getWorldPosition(new THREE.Vector3()).add(V((Math.random() - 0.5) * 0.04, 0.03, 0.02)));
  }
  // tools + piece pose tweening
  Object.values(tools).forEach((tl) => { if (!tl.goal) return; const a = 1 - Math.exp(-dt * tl.k); tl.obj.position.lerp(tl.goal.p, a); tl.obj.quaternion.slerp(tl.goal.q, a); });
  const pg = pose.userData.goal; if (pg) { const a = 1 - Math.exp(-dt * 7); pose.position.lerp(pg.p, a); pose.quaternion.slerp(pg.q, a); }
  if (work.userData.kick) { work.userData.kick = Math.max(0, work.userData.kick - dt * 6); work.position.y = PIN.y - 0.003 * Math.sin(work.userData.kick * Math.PI); }
  if (work.userData.jiggle) { work.position.x = PIN.x + Math.sin(t * 70) * 0.0004; work.userData.jiggle = 0; } else work.position.x = PIN.x;
  // pattern book: lifts on hover, slides off the bench while crafting
  book3d.lift += ((book3d.hover && !bookOpen() ? 1 : 0) - book3d.lift) * Math.min(1, dt * 10);
  book3d.awayT += ((book3d.away ? 1 : 0) - book3d.awayT) * Math.min(1, dt * 5);
  bookG.position.set(-book3d.awayT * 0.5, book3d.lift * 0.012, 0.2 - book3d.awayT * 0.3);
  bookG.visible = book3d.awayT < 0.98;
  if (flame.visible) flameMats.forEach(({ m, o, mesh }, i) => { m.opacity = o * (0.85 + 0.15 * Math.sin(t * 40 + i * 2)); mesh.scale.set(1, 1, 0.92 + 0.1 * Math.sin(t * 33 + i)); });
  // particles
  for (let k = 0; k < NP; k++) {
    const q = parts[k];
    if (q.life > 0) { q.life -= dt; q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt * 0.12); }
    const vis = q.life > 0 ? Math.min(1, q.life * 4) : 0;
    pPos[k * 3] = q.p.x; pPos[k * 3 + 1] = q.p.y; pPos[k * 3 + 2] = q.p.z;
    pCol[k * 3] = q.c.r * vis; pCol[k * 3 + 1] = q.c.g * vis; pCol[k * 3 + 2] = q.c.b * vis;
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  smokes.forEach((sm) => { if (sm.life <= 0) { sm.s.visible = false; return; } sm.life -= dt; sm.s.position.addScaledVector(sm.v, dt); sm.s.scale.setScalar(0.02 + (1.6 - sm.life) * 0.05); sm.s.material.opacity = Math.min(0.55, sm.life * 0.5); });
  flying.forEach((f) => { f.userData.life -= dt; f.userData.v.y -= 2.5 * dt; f.position.addScaledVector(f.userData.v, dt * 0.3); f.rotation.x += dt * 12; f.rotation.y += dt * 9; if (f.userData.life <= 0) f.visible = false; });
  for (let k = popSprites.length - 1; k >= 0; k--) { const p = popSprites[k]; p.t += dt; const sc = p.size * (p.t < 0.12 ? p.t / 0.12 * 1.2 : 1.2 - 0.2 * Math.min(1, (p.t - 0.12) / 0.2)); p.s.scale.set(sc * 2.56, sc, 1); p.s.material.rotation = p.rz; p.s.material.opacity = 1 - clamp01((p.t - 0.8) / 0.3); p.s.position.y += dt * 0.02; if (p.t > 1.1) { scene.remove(p.s); popSprites.splice(k, 1); } }
  if (flash > 0) flash = Math.max(0, flash - dt * 3);
  stageEl.style.filter = flash > 0 ? `brightness(${1 + flash * 0.5}) saturate(${1 - flash * 0.3})` : '';
  if (verdictT > 0) { verdictT -= dt; if (verdictT <= 0) $('verdict').classList.remove('on'); }
  if (work.visible) { tmpV.copy(work.position).add(V(-0.09, 0.1, 0)).project(camera); const v = $('verdict'); v.style.left = ((tmpV.x + 1) / 2) * innerWidth + 'px'; v.style.top = ((1 - tmpV.y) / 2) * innerHeight + 'px'; }
  camera.position.lerp(camGoal.pos, 1 - Math.exp(-dt * 3)); camLook.lerp(camGoal.look, 1 - Math.exp(-dt * 3)); camera.lookAt(camLook);
  lampLight.intensity = 9 + Math.sin(t * 7) * 0.08;
  motes.userData.update(t);
  if (!studioOpen()) fx3.render(scene, camera); // the sketch pad covers the bench: let it have the GPU
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); fx3.resize(); placeGauge(); });

// ---------- test hook ----------
window.__bench = {
  state: () => { const r = R(), s = game.s; return { mode, modeT, log: r.log, phase: r.phase, designId: r.designId, stage: r.stage, key: game.stageKey(), group: game.stage()?.group ?? null, stageInfo: game.stage() ? { ...game.stage() } : null, pos: r.pos, results: r.results.map((x) => ({ ...x })), final: r.final ? { ...r.final } : null, plan: r.plan ? { hours: r.plan.hours, metalGrams: r.plan.metalGrams, baseValue: r.plan.baseValue, stages: r.plan.stages.map((x) => x.label) } : null, hoursLeft: game.hoursLeft(), metals: { ...s.metals }, stones: s.stones.length, pieces: s.pieces.map((p) => ({ ...p })), designs: s.designs.map((d) => d.id), chips: piece.chips || 0, slump: piece.P ? piece.P.slump : 0, roughness: piece.metal ? piece.metal.roughness : null }; },
  isLive: () => mode === 'live',
  plan: (id) => game.plan(id),
  pick: (id) => { if (mode !== 'pick') return false; picked = BK.sel = id; syncUI(); return true; },
  start: (id, commissionId = null) => { if (mode !== 'pick') return false; startPiece(id, commissionId); return mode === 'intro'; },
  openBook: (tab) => { openBook(tab); return BK.open; },
  openStudio: (o) => { openStudio(o); return ST.open; },
  studio: () => ({ open: ST.open, saved: ST.saved }),
  closeBook: () => { closeBook(); return true; },
  book: () => ({ ...BK }),
  strike: (pos) => { if (mode !== 'live') return false; onStrike(game.strike(pos)); return true; },
  perfect: () => { const st = game.stage(); return window.__bench.strike((st.perfect[0] + st.perfect[1]) / 2); },
  hold: (pos) => { if (mode !== 'live') return false; R().pos = pos; frozen = true; setSlider(pos); if (game.stage().type === 'gauge') drawStrip(game.stage(), pos); return true; }, // park the marker (screenshots)
  // merge stock/designs into the shared save (tests; the design studio does this for real)
  release: () => { frozen = false; return true; },
  inject: ({ metals = {}, stones = [], designs = [] } = {}) => { const s = game.s; Object.entries(metals).forEach(([k, g]) => { s.metals[k] = (s.metals[k] || 0) + g; }); s.stones.push(...stones); s.designs.push(...designs); save(s); if (mode === 'pick') { buildBookTabs(); syncUI(); } return true; },
  cam: (p, l) => { camGoal.pos.set(...p); camGoal.look.set(...l); camera.position.set(...p); camLook.set(...l); },
  next: () => nextPiece(),
  reset: () => { game.attach(resetSave()); nextPiece(); return game.s.designs.map((d) => d.id); },
  timeScale: (k) => { timeScale = k; }
};

(async () => {
  try { await fontsReady(); } catch (e) { /* fonts optional */ }
  placeGauge(); work.visible = false;
  redraw(bookCoverTex, bookCoverTex.userData.draw); // now that the hand font is in
  buildBookTabs(); syncUI();
  $('loading').remove();
  { // from the Orders list (?tab=order), the counter's design book (?sketch, optionally &for=order) or a saved design (?design=id)
    const q = new URLSearchParams(location.search), tab = q.get('tab'), d = q.get('design');
    if (q.has('sketch')) openStudio({ for: q.get('for') });
    else if (d && game.design(d)) { BK.sel = d; openBook('all'); }
    else if (tab) openBook(tab);
    if ([...q.keys()].length) history.replaceState(null, '', location.pathname);
  }
  window.__ready = true;
  frame();
})();

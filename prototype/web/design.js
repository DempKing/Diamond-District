// Diamond District: design studio. A live, procedural 3D preview of the piece on a turntable under the bench lamp,
// with the sketch-pad controls (left) and the job ticket readout (right).
// Jewelry is generated in millimetres inside a group scaled 0.001 (the room is in metres).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { load, save, uid, METALS, GEMS, SETTINGS, PIECE_TYPES } from './shared/state.js';
import { canvasTex, woodTex, shopEnvironment, createFx, fontsReady } from './shared/look.js';
import { icon } from './shared/icons.js';
import { installMenu } from './shared/menu.js';
import { tutorial } from './shared/tutorial.js';
import { settable } from './shared/lapidary.js';
import { daysLeftText } from './shared/orders.js';
import { music, sfx, preload } from './shared/audio.js';
// Embedded in the workbench (bench.html opens the sketch pad over the bench): the bench keeps its own music and menu,
// and "Craft it now" hands the saved design back to the bench through postMessage.
const EMBED = new URLSearchParams(location.search).has('embed');
const toBench = (msg) => { if (EMBED && parent !== window) parent.postMessage({ dd: 'studio', ...msg }, location.origin); };
if (!EMBED) music('studio');
preload(['click', 'good', 'page']);
import { PROFILES, FINISHES, CUTS, CHAINS, LENGTHS, settingsFor, slotsFor, normalize, defaultDesign, layout, planDesign, stoneLabel, stoneById, verified, believedKind, BANGLE, autoName, allTags, idea } from './design-logic.js';
import { admirers } from './shared/clients.js';
import { trendOf, trendMult, TREND_BONUS } from './shared/market.js';
import { CHARS } from './counter-data.js';

// The workbench's craft rules, when available (bench-logic.js exports planCraft). Otherwise design-logic estimates.
let planCraft = null;
try { planCraft = (await import('./bench-logic.js')).planCraft || null; } catch (e) { planCraft = null; }

// ---------- state ----------
let state = load();
const params = new URLSearchParams(location.search);
let design = normalize(defaultDesign());
{
  const id = params.get('design'), found = id && (state.designs || []).find((d) => d.id === id);
  const order = !found && params.get('for') && (state.commissions || []).find((c) => c.id === params.get('for') && (!c.status || c.status === 'open'));
  if (found) design = normalize(found);
  else if (order) {
    // sketching for a commission: start from the brief, and tag the design so the pattern book files it under that order
    const st = order.stone && state.stones.find((s) => !s.melee && settable(s) && believedKind(s) === order.stone);
    design = normalize({ ...defaultDesign(), type: order.type, metal: order.metal || defaultDesign().metal, commissionId: order.id, setting: order.stone ? 'solitaire4' : 'none' });
    if (st) design.stones.center = [st.id];
  } else if (state.stones.find((s) => s.kind === 'garnet' && !s.melee && settable(s))) design.stones.center = [state.stones.find((s) => s.kind === 'garnet' && !s.melee && settable(s)).id];
}
let savedSnapshot = design.id ? JSON.stringify(design) : '';

// ---------- renderer (matches the counter: ACES, soft shadows, RoomEnvironment PMREM) ----------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const fx = createFx(renderer, { bloom: 0.42, threshold: 1.1, vignette: 0.55 }); // bloom, grade and vignette (shared/look.js)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1210);
scene.fog = new THREE.Fog(0x0f1916, 0.8, 2.6);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = shopEnvironment(pmrem);
scene.environmentIntensity = 0.5;
const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.004, 6);

// ---------- canvas helpers ----------
function redraw(t, draw) { const { canvas, g } = t.userData; g.clearRect(0, 0, canvas.width, canvas.height); draw(g, canvas.width, canvas.height); t.needsUpdate = true; }
function rand(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const HAND = '"Patrick Hand", cursive';

// ---------- gems (the counter's light box + gemify + star glints) ----------
const gemEnv = (() => {
  const s = new THREE.Scene(); s.background = new THREE.Color(0x0a0706);
  const geo = new THREE.BoxGeometry(1, 1, 1), r = rand(4242);
  const panel = (col, k, dir, dist, w, h) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) }));
    m.position.copy(dir).multiplyScalar(dist); m.lookAt(0, 0, 0); m.scale.set(w, h, 0.05); s.add(m);
  };
  for (let i = 0; i < 70; i++) {
    const y = -0.3 + r() * 1.3, a = r() * Math.PI * 2, rr = Math.sqrt(1 - Math.min(1, y * y));
    const dir = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr).normalize();
    panel(r() < 0.75 ? 0xfff4e0 : 0xffc98a, 3 + r() * 14, dir, 5, 0.25 + r() * 1.1, 0.25 + r() * 1.6);
  }
  panel(0xffd9a8, 10, new THREE.Vector3(0.2, 1, 0.3).normalize(), 5, 1.6, 1.0);
  panel(0xffc98a, 8, new THREE.Vector3(0.8, 0.6, -0.3).normalize(), 5, 1.2, 0.6);
  panel(0x9ab4ff, 3, new THREE.Vector3(-0.6, 0.5, 0.6).normalize(), 5, 1.0, 1.4);
  const tex = pmrem.fromScene(s, 0, 0.1, 20).texture;
  s.traverse((o) => o.material?.dispose()); geo.dispose();
  return tex;
})();
// Metal studio environment: warm room with a few big soft boxes, so polished metal shows bright bands and dark edges.
const metalEnv = (() => {
  const s = new THREE.Scene(); s.background = new THREE.Color(0x5a4636);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const panel = (col, k, dir, w, h) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) })); m.position.copy(dir.normalize()).multiplyScalar(5); m.lookAt(0, 0, 0); m.scale.set(w, h, 0.05); s.add(m); };
  panel(0xffe2b8, 6, new THREE.Vector3(0.6, 0.9, 0.2), 3.5, 2.2); // lamp softbox
  panel(0xfff2e0, 3.2, new THREE.Vector3(-0.7, 0.6, 0.5), 2.5, 3.2);
  panel(0xffd7a0, 2.2, new THREE.Vector3(0.1, 0.3, 1), 5, 1.0);
  panel(0xb8c8ff, 1.4, new THREE.Vector3(-0.3, 0.4, -1), 3, 2);
  panel(0x6a4a30, 1.0, new THREE.Vector3(0, -1, 0), 8, 8); // bench bounce
  panel(0xfff0dc, 4, new THREE.Vector3(0.9, 0.1, -0.4), 0.6, 3);
  panel(0xfff6ea, 5, new THREE.Vector3(-0.1, 1, -0.2), 2.5, 2.5); // overhead
  panel(0xffe8d0, 3, new THREE.Vector3(1, 0.2, 0.6), 1.2, 2.5);
  panel(0x120c08, 1, new THREE.Vector3(-1, 0.1, -0.1), 1.5, 4); // a dark flag for contrast
  const tex = pmrem.fromScene(s, 0.02, 0.1, 20).texture;
  s.traverse((o) => o.material?.dispose()); geo.dispose();
  return tex;
})();
const GEMK = { diamond: { ior: 2.42, dispersion: 0.9, fire: 1.0, spread: 0.06 }, cz: { ior: 2.15, dispersion: 1.4, fire: 0.95, spread: 0.085 }, colour: { ior: 1.77, dispersion: 0.4, fire: 0.6, spread: 0.0 } };
function gemify(m, kind, tint) {
  const g = GEMK[kind];
  Object.assign(m, { flatShading: true, side: THREE.FrontSide, transmission: 1, ior: g.ior, dispersion: g.dispersion, roughness: 0, metalness: 0,
    specularIntensity: 1, envMap: gemEnv, envMapIntensity: 1.6, thickness: 0.6, attenuationDistance: Infinity, emissiveIntensity: 1 });
  m.specularColor?.set(0xffffff); m.emissive.set(0);
  const fireTint = new THREE.Color(1, 1, 1);
  if (kind === 'colour') {
    const c = new THREE.Color(tint), hsl = c.getHSL({});
    const body = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.25 + 0.15), Math.min(0.45, hsl.l));
    m.color.copy(body).lerp(new THREE.Color(1, 1, 1), 0.25); m.attenuationColor.copy(body); m.attenuationDistance = 0.0035; m.thickness = 0.7;
    m.emissive.copy(body).multiplyScalar(0.3); m.envMapIntensity = 0.9; m.specularIntensity = 0.55;
    fireTint.copy(body).lerp(new THREE.Color(1, 1, 1), 0.12).multiplyScalar(2.2);
  } else { m.color.set(0xffffff); m.attenuationColor.set(0xffffff); }
  m.userData.gem = kind;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFire = { value: g.fire }; sh.uniforms.uSpread = { value: g.spread }; sh.uniforms.uFireTint = { value: fireTint }; sh.uniforms.uFireMax = { value: kind === 'colour' ? 0.9 : 50 };
    sh.fragmentShader = 'uniform float uFire; uniform float uSpread; uniform vec3 uFireTint; uniform float uFireMax;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      {
        vec3 vd = normalize( vViewPosition );
        vec3 nW = inverseTransformDirection( normal, viewMatrix );
        vec3 h = sin( nW * vec3( 17.0, 23.0, 29.0 ) + nW.yzx * vec3( 13.0, 11.0, 19.0 ) + nW.zxy * 7.0 );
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
const gemMatCache = {};
/** Gem material for a stone kind. `thick` = transmission thickness in the mesh's local units (~0.6 x stone width). */
function gemMaterial(kind, thick = 0.6, smooth = false) {
  const key = kind + ':' + thick.toFixed(3) + (smooth ? 's' : '');
  if (gemMatCache[key]) return gemMatCache[key];
  let m;
  if (kind === 'pearl') {
    m = new THREE.MeshPhysicalMaterial({ color: 0xe8dccb, roughness: 0.28, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.6, sheenColor: new THREE.Color(0xffc8d8), sheenRoughness: 0.3,
      iridescence: 0.9, iridescenceIOR: 1.5, iridescenceThicknessRange: [300, 700], envMap: metalEnv, envMapIntensity: 1.6 });
  } else {
    const g = GEMS[kind] || GEMS.diamond, col = new THREE.Color(g.color), chroma = Math.max(col.r, col.g, col.b) - Math.min(col.r, col.g, col.b);
    const gk = chroma > 0.25 ? 'colour' : kind === 'cz' ? 'cz' : 'diamond';
    m = gemify(new THREE.MeshPhysicalMaterial(), gk, g.color);
    m.thickness *= thick / 0.6;
    if (smooth) { m.flatShading = false; m.customProgramCacheKey = () => 'gem-' + gk + '-s'; }
  }
  gemMatCache[key] = m;
  return m;
}
const starTex = canvasTex(64, 64, (g, w) => {
  const c = w / 2, grad = g.createRadialGradient(c, c, 0, c, c, c * 0.32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, w, w);
  g.globalCompositeOperation = 'lighter';
  const ray = (ang, len, wid) => { g.save(); g.translate(c, c); g.rotate(ang); const l = g.createLinearGradient(-len, 0, len, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,1)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -wid); g.lineTo(len, 0); g.lineTo(0, wid); g.fill(); g.restore(); };
  ray(0, c, 2.2); ray(Math.PI / 2, c, 2.2); ray(Math.PI / 4, c * 0.5, 1.4); ray(-Math.PI / 4, c * 0.5, 1.4);
}, { linear: true });
const glintMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uMap: { value: starTex }, uViewH: { value: 720 } },
  vertexShader: `attribute vec3 nrm; attribute vec4 seed; attribute float gsize; uniform float uTime; uniform float uViewH; varying float vI; varying vec3 vCol;
    void main() {
      vec4 wp = modelMatrix * vec4( position, 1.0 );
      vec3 n = normalize( mat3( modelMatrix ) * nrm ), v = normalize( cameraPosition - wp.xyz ), r = reflect( - v, n );
      float flash = pow( max( 0.0, 0.5 + 0.5 * sin( dot( r, vec3( 31.0, 47.0, 23.0 ) ) * ( 0.6 + seed.y ) + seed.x * 6.283 ) ), 6.0 );
      float tw = pow( max( 0.0, sin( uTime * ( 0.7 + seed.y * 1.6 ) + seed.x * 40.0 ) ), 8.0 );
      vI = clamp( max( flash, tw ) * ( 0.55 + 0.45 * seed.z ), 0.0, 1.0 ) * step( 0.0, dot( n, v ) );
      vCol = mix( vec3( 1.0 ), 0.55 + 0.45 * cos( 6.283 * ( seed.x * 5.0 + vec3( 0.0, 0.33, 0.67 ) ) ), step( 0.5, seed.w ) * 0.75 );
      gl_Position = projectionMatrix * viewMatrix * wp;
      gl_Position.z -= 0.0005 * gl_Position.w;
      float px = gsize * length( modelMatrix[ 0 ].xyz ) * projectionMatrix[ 1 ][ 1 ] * uViewH * 0.5 / gl_Position.w;
      gl_PointSize = clamp( px * 1.6, 7.0, 34.0 ) * vI * ( 0.65 + 0.35 * seed.z );
    }`,
  fragmentShader: `uniform sampler2D uMap; varying float vI; varying vec3 vCol;
    void main() { if ( vI < 0.02 ) discard; float a = texture2D( uMap, gl_PointCoord ).r; gl_FragColor = vec4( vCol * a * min( 1.0, vI * 1.6 ) * 1.6, 1.0 ); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
});
/** Star glints on the crown facets of stones. `items`: [{ geo (unit stone), matrix }]; points live in the caller's space. */
function glints(items, perStone, fire, seed) {
  const r = rand(seed), P = [], N = [], S = [], G = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  const candCache = new Map();
  items.forEach(({ geo, matrix, size }) => {
    let cand = candCache.get(geo);
    if (!cand) {
      cand = []; const pos = geo.attributes.position;
      for (let t = 0; t < pos.count / 3; t++) {
        a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
        n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
        if (n.y < 0) n.negate();
        if (n.y > 0.55 && a.y > 0) cand.push([a.clone().add(b).add(c).divideScalar(3), n.clone()]);
      }
      candCache.set(geo, cand);
    }
    if (!cand.length) return;
    nm.getNormalMatrix(matrix);
    const k = perStone >= 1 ? perStone : r() < perStone ? 1 : 0;
    for (let i = 0; i < k; i++) {
      const [p, nn] = cand[Math.floor(r() * cand.length)];
      const wp = p.clone().applyMatrix4(matrix), wn = nn.clone().applyMatrix3(nm).normalize();
      P.push(wp.x, wp.y, wp.z); N.push(wn.x, wn.y, wn.z); S.push(r(), r(), r(), r() < fire ? 0.5 + r() * 0.5 : r() * 0.12); G.push(size);
    }
  });
  if (!P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('nrm', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(S, 4)); g.setAttribute('gsize', new THREE.Float32BufferAttribute(G, 1));
  const pts = new THREE.Points(g, glintMat); pts.renderOrder = 5; pts.frustumCulled = false; pts.raycast = () => {};
  return pts;
}

// ---------- metal materials (colour from METALS, finish from the design) ----------
const brushedTex = canvasTex(512, 512, (g, w, h) => {
  const r = rand(77); g.fillStyle = 'rgb(95,95,95)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2200; i++) { const v = 60 + r() * 90; g.fillStyle = `rgba(${v},${v},${v},${0.25 + r() * 0.4})`; const y = r() * h; g.fillRect(0, y, w, 0.6 + r() * 1.4); }
}, { linear: true, repeat: [1, 1] });
const hammerNormal = (() => { // tileable dimples: height field of overlapping spherical dents -> normal map
  const N = 256, H = new Float32Array(N * N), r = rand(913);
  for (let k = 0; k < 90; k++) {
    const cx = r() * N, cy = r() * N, rad = 14 + r() * 16;
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      const d2 = (x * x + y * y) / (rad * rad); if (d2 > 1) continue;
      const ix = ((Math.floor(cx + x) % N) + N) % N, iy = ((Math.floor(cy + y) % N) + N) % N, i = iy * N + ix;
      H[i] = Math.min(H[i], -(1 - d2) * rad * 0.5 + 0) || H[i];
      H[i] = Math.min(H[i], -Math.sqrt(1 - d2) * rad * 0.35);
    }
  }
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N);
  const at = (x, y) => H[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * 0.5, dy = (at(x, y + 1) - at(x, y - 1)) * 0.5, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return t;
})();
const metalCache = {};
/** part 'body' carries the finish; 'detail' (prongs, bails, beads) is always polished. */
function metalMat(key, finish, part = 'body') {
  const id = key + ':' + (part === 'body' ? finish : 'high') + ':' + part;
  if (metalCache[id]) return metalCache[id];
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(METALS[key].color), metalness: 1, roughness: 0.1, envMap: metalEnv, envMapIntensity: 1.25 });
  if (key === 'silver925' || key === 'platinum' || key === 'gold14w') m.color.multiplyScalar(0.92);
  if (key === 'gold14r' || key === 'gold18r') m.color.lerp(new THREE.Color(0xffe6dc), 0.3); // rose reads brown in the warm room otherwise
  const f = part === 'body' ? finish : 'high';
  if (f === 'brushed') { Object.assign(m, { roughness: 1, roughnessMap: brushedTex, anisotropy: 0.75, envMapIntensity: 1.1 }); }
  if (f === 'hammered') { Object.assign(m, { roughness: 0.14, normalMap: hammerNormal, normalScale: new THREE.Vector2(0.7, 0.7) }); }
  metalCache[id] = m;
  return m;
}

// ---------- geometry toolkit (mm) ----------
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
/** Collects geometries per material and merges them into one mesh each (keeps draw calls low). */
class Batch {
  constructor() { this.parts = new Map(); }
  add(mat, geo, matrix = null) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    Object.keys(g.attributes).forEach((k) => { if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); });
    g.morphAttributes = {}; g.clearGroups();
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
  }
  build(parent, shadow = true) {
    (this.extra || []).forEach((m) => parent.add(m));
    this.parts.forEach((list, mat) => {
      const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = shadow; m.receiveShadow = true; parent.add(m);
    });
  }
}
const M4 = () => new THREE.Matrix4();
/** Planar UVs in mm / scale (for lathe discs, so hammered dimples stay jeweller-sized). */
function planarUV(g, sc = 8) { const p = g.attributes.position, uv = []; for (let i = 0; i < p.count; i++) uv.push(p.getX(i) / sc, p.getY(i) / sc); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; }
const compose = (p, q, s = 1) => new THREE.Matrix4().compose(p, q, typeof s === 'number' ? V(s, s, s) : s);
const qFromBasis = (X, Y, Z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));

/** Fillet a closed 2D polygon's corners with quadratic curves. pts: [[u,v]...], r: radius, seg per corner. */
function rounded(pts, r, seg = 4) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const P = pts[i], A = pts[(i + n - 1) % n], B = pts[(i + 1) % n];
    const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
    const t = Math.min(r, la * 0.45, lb * 0.45);
    const p0 = [P[0] + (A[0] - P[0]) / la * t, P[1] + (A[1] - P[1]) / la * t], p2 = [P[0] + (B[0] - P[0]) / lb * t, P[1] + (B[1] - P[1]) / lb * t];
    for (let k = 0; k <= seg; k++) { const s = k / seg, a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, c = s * s; out.push([a * p0[0] + b * P[0] + c * p2[0], a * p0[1] + b * P[1] + c * p2[1]]); }
  }
  return out;
}
/** Sweep a closed 2D profile ([u,v]) along frames {o,U,V}. Closed path or open with end caps. Normals smooth; UVs in mm/8. */
function sweep(profile, frames, closedPath, caps = !closedPath) {
  const np = profile.length, nf = frames.length;
  const rings = closedPath ? nf + 1 : nf, cols = np + 1;
  const pos = [], uv = [], idx = [];
  let sAcc = 0;
  const plen = [0]; for (let j = 1; j <= np; j++) { const a = profile[j - 1], b = profile[j % np]; plen.push(plen[j - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  for (let i = 0; i < rings; i++) {
    const f = frames[i % nf];
    if (i > 0) sAcc += f.o.distanceTo(frames[(i - 1) % nf].o);
    for (let j = 0; j < cols; j++) { const [u, v] = profile[j % np]; const p = f.o.clone().addScaledVector(f.U, u).addScaledVector(f.V, v); pos.push(p.x, p.y, p.z); uv.push(sAcc / 8, plen[j] / 8); }
  }
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < np; j++) { const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1; idx.push(a, c, b, b, c, d); }
  if (caps) {
    [0, rings - 1].forEach((ri, e) => {
      const f = frames[ri % nf], cu = profile.reduce((s, p) => s + p[0], 0) / np, cv = profile.reduce((s, p) => s + p[1], 0) / np;
      const base = pos.length / 3, c = f.o.clone().addScaledVector(f.U, cu).addScaledVector(f.V, cv);
      for (let j = 0; j < np; j++) { const [u, v] = profile[j]; const p = f.o.clone().addScaledVector(f.U, u).addScaledVector(f.V, v); pos.push(p.x, p.y, p.z); uv.push(0, 0); }
      pos.push(c.x, c.y, c.z); uv.push(0, 0);
      for (let j = 0; j < np; j++) e ? idx.push(base + np, base + j, base + (j + 1) % np) : idx.push(base + np, base + (j + 1) % np, base + j);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  if (signedVolume(g) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } }
  g.computeVertexNormals();
  // average the duplicated seam normals so the seams don't show
  const nr = g.attributes.normal, avg = (a, b) => { const x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b), l = Math.hypot(x, y, z) || 1; nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l); };
  for (let i = 0; i < rings; i++) avg(i * cols, i * cols + np);
  if (closedPath) for (let j = 0; j < cols; j++) avg(j, (rings - 1) * cols + j);
  return g;
}
function signedVolume(g) {
  const p = g.attributes.position, ix = g.index ? g.index.array : null, n = ix ? ix.length : p.count;
  let v = 0; const a = V(), b = V(), c = V();
  for (let k = 0; k < n; k += 3) { a.fromBufferAttribute(p, ix ? ix[k] : k); b.fromBufferAttribute(p, ix ? ix[k + 1] : k + 1); c.fromBufferAttribute(p, ix ? ix[k + 2] : k + 2); v += a.dot(b.cross(c)); }
  return v / 6;
}
/** Tube with radius tapering r0 -> r1 along a curve. */
function taperTube(curve, r0, r1, seg = 24, rad = 10) {
  const fr = curve.computeFrenetFrames(seg, false), frames = [];
  for (let i = 0; i <= seg; i++) frames.push({ o: curve.getPointAt(i / seg), U: fr.normals[i], V: fr.binormals[i], r: r0 + (r1 - r0) * (i / seg) });
  const prof = []; for (let k = 0; k < rad; k++) prof.push([Math.cos((k / rad) * TAU), Math.sin((k / rad) * TAU)]);
  const scaled = frames.map((f) => ({ o: f.o, U: f.U.clone().multiplyScalar(f.r), V: f.V.clone().multiplyScalar(f.r) }));
  return sweep(prof, scaled, false, false);
}
const sphereGeo = new THREE.SphereGeometry(1, 16, 12);
const circleProfile = (r, n = 10) => Array.from({ length: n }, (_, k) => [Math.cos((k / n) * TAU) * r, Math.sin((k / n) * TAU) * r]);
/** Closed tube through points (a wire loop). */
function loopTube(pts, r, seg = 96, rad = 8) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), seg, r, rad, true); }

// ---------- gem cuts (unit width: girdle width 1 across the short axis, long axis along +X; girdle centre y = 0) ----------
const GT = 0.015, CH = 0.15, PAV = 0.43, TABLE = 0.6;
function radialOf(poly) { // polygon [[x,z]] around the origin -> R(theta) by ray casting, sampled
  const N = 720, tab = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const th = (i / N) * TAU, dx = Math.cos(th), dz = Math.sin(th); let best = 0;
    for (let k = 0; k < poly.length; k++) {
      const [ax, az] = poly[k], [bx, bz] = poly[(k + 1) % poly.length], ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (ax * ez - az * ex) / den, s = (ax * dz - az * dx) / den;
      if (t > 0 && s >= 0 && s <= 1) best = Math.max(best, t);
    }
    tab[i] = best;
  }
  return (th) => { let f = ((th % TAU) + TAU) % TAU / TAU * N; const i = Math.floor(f); f -= i; return tab[i % N] * (1 - f) + tab[(i + 1) % N] * f; };
}
const pearPoly = (ratio) => { const pts = []; for (let i = 0; i < 160; i++) { const t = (i / 160) * TAU; pts.push([Math.cos(t), Math.sin(t) * Math.sin(t / 2)]); } const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]); const wz = Math.max(...zs) - Math.min(...zs), cx = 0.15; return pts.map(([x, z]) => [(x + cx) / 2 * ratio * (2 / (Math.max(...xs) - Math.min(...xs))) * 1, z / wz]); };
const octagon = (a, b, c) => [[a, -(b - c)], [a, b - c], [a - c, b], [-(a - c), b], [-a, b - c], [-a, -(b - c)], [-(a - c), -b], [a - c, -b]];
const OUTLINES = {
  round: () => () => 0.5,
  oval: (r) => (th) => 1 / Math.sqrt((Math.cos(th) / (0.5 * r)) ** 2 + (Math.sin(th) / 0.5) ** 2),
  cushion: (r) => (th) => { const c = Math.abs(Math.cos(th)) / r, s = Math.abs(Math.sin(th)), p = 3.2; return 0.5 / Math.pow(c ** p + s ** p, 1 / p); },
  pear: (r) => radialOf(pearPoly(r)),
  emerald: (r) => radialOf(octagon(0.5 * r, 0.5, 0.14)),
  cabochon: (r) => (th) => 1 / Math.sqrt((Math.cos(th) / (0.5 * r)) ** 2 + (Math.sin(th) / 0.5) ** 2),
  pearl: () => () => 0.5
};
function triList(tris) {
  const pos = [], o = V(), ab = V(), ac = V(), n = V();
  tris.forEach(([a, b, c]) => {
    ab.subVectors(b, a); ac.subVectors(c, a); n.crossVectors(ab, ac);
    o.copy(a).add(b).add(c).divideScalar(3);
    if (n.dot(o) < 0) pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z); else pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
function brilliantGeo(R) {
  const Q = Math.PI / 4, at = (th, f, y) => V(Math.cos(th) * R(th) * f, y, Math.sin(th) * R(th) * f);
  const crownY = (f) => GT + Math.min(1, Math.max(0, (1 - f) / (1 - 0.554))) * (CH - GT);
  const T = (k) => at(k * Q + Q / 2, TABLE, CH), S = (k) => at(k * Q, 0.777, crownY(0.777));
  const G = (j) => at(j * Q / 4, 1, GT), B = (j) => at(j * Q / 4, 1, -GT);
  const L = (k) => at(k * Q, 0.22, -GT - 0.78 * PAV), C = V(0, -GT - PAV, 0), top = V(0, CH, 0);
  const t = [];
  for (let k = 0; k < 8; k++) {
    t.push([top, T(k), T(k + 1)], [T(k - 1), T(k), S(k)], [T(k), S(k), G(4 * k + 2)], [T(k), G(4 * k + 2), S(k + 1)]);
    for (let j = 4 * k - 2; j < 4 * k + 2; j++) t.push([S(k), G(j), G(j + 1)], [L(k), B(j), B(j + 1)]);
    t.push([B(4 * k + 2), L(k), C], [B(4 * k + 2), C, L(k + 1)]);
  }
  for (let j = 0; j < 32; j++) t.push([G(j), G(j + 1), B(j + 1)], [G(j), B(j + 1), B(j)]);
  return triList(t);
}
function emeraldGeo(ratio) {
  const a = 0.5 * ratio, b = 0.5, c = 0.14;
  const ring = (s, y) => octagon(a - s, b - s, c * (b - s) / b).map(([x, z]) => V(x, y, z));
  const crown = [[0, GT], [0.07, GT + 0.05], [0.14, GT + 0.09], [0.2, 0.12]].map(([s, y]) => ring(s, y));
  const pav = [[0, -GT], [0.1, -GT - 0.13], [0.2, -GT - 0.25], [0.32, -GT - 0.36], [0.485, -GT - 0.43]].map(([s, y]) => ring(s, y));
  const t = [];
  const stitch = (r1, r2) => { for (let k = 0; k < 8; k++) { const k2 = (k + 1) % 8; t.push([r1[k], r1[k2], r2[k2]], [r1[k], r2[k2], r2[k]]); } };
  const fan = (r) => { const c0 = r.reduce((s, p) => s.add(p), V()).divideScalar(8); for (let k = 0; k < 8; k++) t.push([c0, r[k], r[(k + 1) % 8]]); };
  for (let i = 0; i < crown.length - 1; i++) stitch(crown[i], crown[i + 1]);
  fan(crown[crown.length - 1]); stitch(crown[0], pav[0]);
  for (let i = 0; i < pav.length - 1; i++) stitch(pav[i], pav[i + 1]);
  fan(pav[pav.length - 1]);
  return triList(t);
}
function cabochonGeo(R) {
  const S = 48, F = 12, H = 0.45, pos = [], idx = [];
  for (let i = 0; i <= F; i++) { const f = Math.cos((i / F) * Math.PI / 2), y = H * Math.sin((i / F) * Math.PI / 2); for (let k = 0; k < S; k++) { const th = (k / S) * TAU; pos.push(Math.cos(th) * R(th) * f, y, Math.sin(th) * R(th) * f); } }
  for (let i = 0; i < F; i++) for (let k = 0; k < S; k++) { const a = i * S + k, b = i * S + (k + 1) % S, c = a + S, d = b + S; idx.push(a, c, b, b, c, d); }
  const base = pos.length / 3;
  for (let k = 0; k < S; k++) { const th = (k / S) * TAU; pos.push(Math.cos(th) * R(th), -0.02, Math.sin(th) * R(th)); }
  pos.push(0, -0.02, 0);
  for (let k = 0; k < S; k++) idx.push(base + S, base + k, base + (k + 1) % S);
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  if (signedVolume(g) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } }
  g.computeVertexNormals();
  return g;
}
const gemGeoCache = {};
/** Unit-width stone geometry and its outline R(theta) for a cut. */
function cutGeo(cut) {
  if (gemGeoCache[cut]) return gemGeoCache[cut];
  const ratio = (CUTS[cut] || CUTS.round).ratio, R = (OUTLINES[cut] || OUTLINES.round)(ratio);
  let geo;
  if (cut === 'pearl') { geo = new THREE.SphereGeometry(0.5, 48, 32); }
  else if (cut === 'emerald') geo = emeraldGeo(ratio);
  else if (cut === 'cabochon') geo = cabochonGeo(R);
  else geo = brilliantGeo(cut === 'round' ? OUTLINES.round() : R);
  const crownAt = cut === 'cabochon' ? (f) => 0.45 * Math.sqrt(Math.max(0, 1 - f * f)) : cut === 'pearl' ? (f) => 0.5 * Math.sqrt(Math.max(0, 1 - f * f)) : cut === 'emerald' ? (f) => GT + Math.min(1, (1 - f) / 0.4) * (0.12 - GT) : (f) => GT + Math.min(1, Math.max(0, (1 - f) / (1 - 0.554))) * (CH - GT);
  return (gemGeoCache[cut] = { geo, R, crownAt, pav: cut === 'pearl' ? 0.5 : cut === 'cabochon' ? 0.02 : PAV });
}

// ---------- settings: heads are built in "stone frame": girdle centre at the origin, crown +Y, long axis +X ----------
/** A stone of width w (mm) + its metal head, added to batches. Returns { extent info } for placement. */
function stoneInfo(stone, cut, w) {
  const cg = cutGeo(cut), Rmm = (th) => cg.R(th) * w;
  return { stone, cut, w, cg, R: Rmm, pav: cg.pav * w, crownAt: (f) => cg.crownAt(f) * w, maxR: Math.max(...Array.from({ length: 36 }, (_, i) => Rmm((i / 36) * TAU))) };
}
function prongAngles(info, n) {
  const c = info.cut;
  if (c === 'emerald') { const a = 0.5 * CUTS.emerald.ratio * info.w, b = 0.5 * info.w, k = 0.14 * info.w * 0.55; return [Math.atan2(b - k, a - k), Math.PI - Math.atan2(b - k, a - k), Math.PI + Math.atan2(b - k, a - k), -Math.atan2(b - k, a - k)]; }
  if (c === 'pear') return n === 6 ? [0, 0.95, 1.95, Math.PI, -1.95, -0.95].map((x) => x) : [0, 1.75, Math.PI + 0.5, Math.PI - 0.5, -1.75].slice(0, 5);
  if (c === 'oval' || c === 'cushion' || c === 'cabochon') return n === 6 ? [0, 1.05, 2.1, Math.PI, -2.1, -1.05] : [0.62, Math.PI - 0.62, Math.PI + 0.62, -0.62];
  return Array.from({ length: n }, (_, k) => (k / n) * TAU + (n === 4 ? Math.PI / 4 : 0));
}
const prongR = (w) => Math.min(0.7, Math.max(0.2, 0.045 * w + 0.14));
/**
 * Prong basket: prongs rise from a small base under the culet, pass a gallery rail, hug the girdle and curl over the crown edge.
 * opts.baseY: base height (stone frame), opts.clampZ: keep the base inside a band of half-width clampZ.
 */
function prongHead(B, mat, info, n, frame, opts = {}) {
  const pr = prongR(info.w), w = info.w, pav = info.pav;
  const baseY = opts.baseY ?? -(pav + 0.75), bR = Math.min(0.32 * info.maxR, (opts.clampZ ?? 99) - pr * 0.6);
  const midY = -0.5 * pav;
  const angles = prongAngles(info, n);
  angles.forEach((th) => {
    const d = V(Math.cos(th), 0, Math.sin(th)), R = info.R(th);
    const tipF = Math.max(0.6, (R - 0.55 * pr) / R);
    const pts = [
      V(d.x * bR, baseY, d.z * bR), V(d.x * 0.72 * R, midY, d.z * 0.72 * R), V(d.x * (R + 0.5 * pr), 0, d.z * (R + 0.5 * pr)),
      V(d.x * (R + 0.3 * pr), info.crownAt(1) + 0.6 * pr, d.z * (R + 0.3 * pr)), V(d.x * R * tipF, info.crownAt(tipF) + 0.38 * pr, d.z * R * tipF)
    ];
    if (opts.clampZ) pts[0].z = Math.max(-opts.clampZ + pr, Math.min(opts.clampZ - pr, pts[0].z));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    B.add(mat, taperTube(curve, pr * 1.15, pr * 0.95, 28, 10), frame);
    B.add(mat, sphereGeo, frame.clone().multiply(compose(pts[4], new THREE.Quaternion(), pr * 0.98)));
  });
  // gallery rails: one at mid pavilion, one low around the base
  const rail = (k, y, wire, rr) => { const pts = []; for (let i = 0; i < 64; i++) { const th = (i / 64) * TAU; const R = rr ?? info.R(th) * k; pts.push(V(Math.cos(th) * R, y, Math.sin(th) * R)); } return loopTube(pts, wire, 96, 8); };
  B.add(mat, rail(0.72, midY, Math.max(0.22, pr * 0.55)), frame);
  if (!opts.noLowRail) B.add(mat, rail(0, baseY + 0.15, Math.max(0.2, pr * 0.5), bR), frame);
  return { top: info.crownAt(1) + pr * 1.4, pr, back: -baseY };
}
/** Bezel cup following the stone outline: a thin wall burnished over the crown edge, open seat underneath. */
function bezelHead(B, mat, info, frame) {
  const w = info.w, pav = info.pav, wall = Math.max(0.45, 0.07 * w);
  const yLip = info.crownAt(Math.max(0.5, 1 - 0.32 / (info.maxR))) + 0.06;
  const bottom = -Math.max(pav * 0.75, 0.6);
  const prof = rounded([[-0.32, yLip - 0.04], [-0.1, yLip + 0.2], [wall, yLip + 0.02], [wall, bottom + 0.4], [wall * 0.4, bottom], [-Math.min(0.55 * info.maxR, 2.5), bottom], [-0.04, -GT * w - 0.12], [-0.04, GT * w]], 0.12, 3);
  const frames = [];
  for (let i = 0; i < 96; i++) { const th = (i / 96) * TAU, d = V(Math.cos(th), 0, Math.sin(th)), R = info.R(th); frames.push({ o: d.clone().multiplyScalar(R), U: d, V: V(0, 1, 0) }); }
  B.add(mat, sweep(prof, frames, true), frame);
  return { top: yLip + 0.25, pr: wall, back: -bottom };
}
/** Peg cup for a pearl (glued on a post). */
function pegHead(B, mat, info, frame) {
  const r = info.w / 2, cupR = r * 0.42;
  const prof = [[0, -r * 0.72], [cupR * 0.4, -r * 0.98], [cupR, -r * 0.86], [cupR * 1.06, -r * 0.8], [cupR * 0.6, -r * 0.8]];
  const lathe = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)).concat([new THREE.Vector2(0.01, -r * 1.25)]).reverse(), 32);
  B.add(mat, lathe, frame);
  return { top: r, pr: 0.3, back: r * 1.25 };
}
/** Halo of melee around the centre stone: seat frame + shared bead prongs. Returns melee transforms (stone frame). */
function haloRing(B, mat, info, m, count, frame) {
  const pr = prongR(info.w), off = pr * 1.1 + 0.15 + m / 2, yh = -0.22 * m;
  const N = 720, pts = []; let len = 0; const cum = [0];
  for (let i = 0; i <= N; i++) { const th = (i / N) * TAU, R = info.R(th) + off; pts.push(V(Math.cos(th) * R, yh, Math.sin(th) * R)); if (i) { len += pts[i].distanceTo(pts[i - 1]); cum.push(len); } }
  const atS = (s) => { s = ((s % len) + len) % len; let i = cum.findIndex((c) => c >= s); i = Math.max(1, i); const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return pts[i - 1].clone().lerp(pts[i], f); };
  const stones = [];
  for (let k = 0; k < count; k++) stones.push(atS((k / count) * len));
  // frame
  const hw = m / 2 + 0.22, prof = rounded([[-hw, -0.02], [hw, -0.02], [hw, -0.55 * m], [0, -0.75 * m], [-hw - pr * 0.9, -0.62 * m]], 0.14, 3);
  const frames = [];
  for (let i = 0; i < 128; i++) { const th = (i / 128) * TAU, d = V(Math.cos(th), 0, Math.sin(th)); frames.push({ o: d.clone().multiplyScalar(info.R(th) + off).setY(yh), U: d, V: V(0, 1, 0) }); }
  B.add(mat, sweep(prof, frames, true), frame);
  // beads between neighbours, on the inner and outer edge
  for (let k = 0; k < count; k++) {
    const a = stones[k], b = stones[(k + 1) % count], mid = a.clone().add(b).multiplyScalar(0.5), out = V(mid.x, 0, mid.z).normalize();
    [-1, 1].forEach((sd) => B.add(mat, sphereGeo, frame.clone().multiply(compose(mid.clone().addScaledVector(out, sd * m * 0.4).setY(yh + 0.06 * m), new THREE.Quaternion(), 0.13 * m + 0.02))));
  }
  return { stones: stones.map((p) => compose(p, new THREE.Quaternion(), m)), extra: off + m / 2 + 0.25, yBottom: yh - 0.75 * m };
}

/**
 * One centre head of any setting, in stone frame (long axis +X). Adds metal to batch, returns
 * { stones: [{info, matrix}], melee: [matrix], top, back, extent }.
 */
function centreHead(B, d, metalKey, info, setting, frame, opts = {}) {
  const det = metalMat(metalKey, d.finish, 'detail');
  const out = { stones: [{ info, matrix: frame.clone().multiply(compose(V(), new THREE.Quaternion(), info.w)) }], melee: [], top: 0, back: 0, extent: info.maxR };
  let h;
  if (info.cut === 'pearl') h = pegHead(B, det, info, frame);
  else if (setting === 'bezel') h = bezelHead(B, det, info, frame);
  else h = prongHead(B, det, info, setting === 'solitaire6' ? 6 : 4, frame, opts);
  out.top = h.top; out.back = h.back; out.extent = info.maxR + h.pr;
  if (setting === 'halo' && opts.melee && info.cut !== 'pearl') {
    const hr = haloRing(B, det, info, opts.melee.m, opts.melee.count, frame);
    out.melee = hr.stones.map((mx) => frame.clone().multiply(mx));
    out.extent = info.maxR + hr.extra; out.back = Math.max(out.back, -hr.yBottom);
  }
  return out;
}

// ---------- piece builders ----------
const Q0 = new THREE.Quaternion();
const qAxis = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);
const ROT_LONG = qAxis(V(0, 1, 0), Math.PI / 2); // stone long axis X -> -Z ... used to point long axes along a finger / vertically
/** Ring or bangle band path: inner surface point, outward normal, tangent for angle phi (top = pi/2). Ring axis = Z. */
function bandPath(a, b) {
  return (phi) => { const p = V(a * Math.cos(phi), b * Math.sin(phi), 0), n = V(b * Math.cos(phi), a * Math.sin(phi), 0).normalize(), t = V(-a * Math.sin(phi), b * Math.cos(phi), 0).normalize(); return { p, n, t }; };
}
function bandProfile(d, w, t) {
  const hw = w / 2;
  if (d.profile === 'comfort' || d.setting === 'pave' || d.setting === 'channel') {
    if (d.setting === 'pave' || d.setting === 'channel') return rounded([[-hw, 0], [hw, 0], [hw, t], [-hw, t]], 0.3, 4);
    const pts = []; const N = 10;
    for (let i = 0; i <= N; i++) { const x = -1 + (2 * i) / N; pts.push([x * hw, 0.18 * t * x * x]); }
    pts.push([hw, 0.55 * t]);
    for (let i = 0; i <= N; i++) { const x = 1 - (2 * i) / N; pts.push([x * hw * 0.97, t * (0.62 + 0.38 * (1 - x * x))]); }
    pts.push([-hw, 0.55 * t]);
    return rounded(pts, 0.25, 3);
  }
  if (d.profile === 'knife') return rounded([[-hw, 0], [hw, 0], [hw, 0.5 * t], [0, t * 1.08], [-hw, 0.5 * t]], 0.22, 4);
  return rounded([[-hw, 0], [hw, 0], [hw, t], [-hw, t]], Math.min(0.4, t * 0.25), 4);
}
/** Twisted band: two round wires twisting around the band's centre line. */
function twistedBand(B, mat, path, w, t, perim) {
  const r = w / 4 + 0.08, hlx = r * 0.92, turns = Math.max(8, Math.round(perim / (r * 7.5)));
  [0, Math.PI].forEach((ph) => {
    const pts = [];
    for (let i = 0; i < turns * 20; i++) {
      const phi = -Math.PI / 2 + (i / (turns * 20)) * TAU, f = path(phi), a = (i / 20) * TAU + ph;
      const c = f.p.clone().addScaledVector(f.n, hlx + r * 0.95);
      pts.push(c.addScaledVector(V(0, 0, 1), Math.cos(a) * hlx).addScaledVector(f.n, Math.sin(a) * hlx * 0.75));
    }
    B.add(mat, loopTube(pts, r, turns * 40, 10));
  });
  return hlx * 1.75 + r * 1.9; // outer height above the inner path
}
/** Ring (or upright bangle): band + setting. Returns group (ring centre at origin, axis Z) and extents. */
function buildBand(L, d, opts) {
  const B = new THREE.Group(), batch = new Batch(), body = metalMat(d.metal, d.finish, 'body'), det = metalMat(d.metal, d.finish, 'detail');
  const a = opts.a, b = opts.b, w = d.width, t = d.thickness, path = bandPath(a, b);
  const perim = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  let outerH = t;
  if (d.profile === 'twisted' && !['pave', 'channel'].includes(d.setting)) outerH = twistedBand(batch, body, path, w, t, perim);
  else {
    const prof = bandProfile(d, w, t), frames = [];
    for (let i = 0; i < 160; i++) { const f = path(-Math.PI / 2 + (i / 160) * TAU); frames.push({ o: f.p, U: V(0, 0, 1), V: f.n }); }
    const rot = prof.findIndex((p) => p[1] < 0.05 && Math.abs(p[0]) < w * 0.15); // seam on the inside
    batch.add(body, sweep(rot > 0 ? prof.slice(rot).concat(prof.slice(0, rot)) : prof, frames, true));
  }
  const stones = [], melee = [];
  const top = path(Math.PI / 2), outerTop = top.p.clone().addScaledVector(top.n, outerH);
  const headAt = (phi, info, lift) => { const f = path(phi), o = f.p.clone().addScaledVector(f.n, outerH + lift); return compose(o, qFromBasis(f.t, f.n, V(0, 0, 1)).multiply(ROT_LONG)); };
  const lift = (info) => (info.cut === 'pearl' ? info.w * 0.5 + 0.9 : d.setting === 'bezel' ? Math.max(info.pav * 0.75, 0.6) - 0.3 : info.pav + 0.45);
  const clampZ = info => (info.cut === 'pearl' ? 99 : w / 2);
  let headTop = outerTop.y;
  const meleeOpt = L.pack ? { m: L.m, count: L.accent } : null;
  if (L.cdim && L.center[0]) {
    const info = stoneInfo(L.center[0], L.cdim.cut, L.cdim.w);
    const fr = headAt(Math.PI / 2, info, lift(info));
    const h = centreHead(batch, d, d.metal, info, d.setting === 'threeStone' ? 'solitaire4' : d.setting, fr, { clampZ: w / 2 + 0.2, melee: meleeOpt });
    stones.push(...h.stones); melee.push(...h.melee);
    headTop = outerTop.y + lift(info) + h.top;
    if (d.setting === 'threeStone') {
      const rc = info.maxR + prongR(info.w);
      L.side.forEach((s, i) => {
        const sd = L.sdims[i]; if (!sd) return;
        const si = stoneInfo(s, sd.cut, sd.w), rs = si.maxR + prongR(si.w), need = rc + rs + 0.25;
        let al = 0.05; const pc = path(Math.PI / 2).p.clone().addScaledVector(path(Math.PI / 2).n, outerH + lift(info));
        for (let it = 0; it < 200; it++) { const f = path(Math.PI / 2 + (i ? -al : al)), ps = f.p.clone().addScaledVector(f.n, outerH + lift(si)); if (ps.distanceTo(pc) >= need) break; al += 0.01; }
        const sh = centreHead(batch, d, d.metal, si, 'solitaire4', headAt(Math.PI / 2 + (i ? -al : al), si, lift(si)), { clampZ: w / 2 + 0.2 });
        stones.push(...sh.stones);
      });
    }
  }
  // pavé / channel along the top of the band
  if ((d.setting === 'pave' || d.setting === 'channel') && L.accent) {
    const m = L.m, N = 2048, outer = []; let len = 0; const cum = [0];
    for (let i = 0; i <= N; i++) { const phi = (i / N) * Math.PI; const f = path(phi); outer.push(f); if (i) { len += f.p.distanceTo(outer[i - 1].p) * ((a + outerH) / a); cum.push(len); } }
    const phiAt = (s) => { let i = cum.findIndex((c) => c >= s); i = Math.max(1, i); return ((i - 1 + (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)) / N) * Math.PI; };
    const mid = len / 2;
    if (d.setting === 'pave') {
      const rows = L.rows, per = Math.ceil(L.accent / rows), pitch = m + 0.18;
      for (let r = 0; r < rows; r++) {
        const u = rows === 1 ? 0 : (r ? 1 : -1) * (m / 2 + 0.1), stag = rows === 2 && r ? pitch / 2 : 0;
        for (let k = 0; k < per && melee.length < L.accent; k++) {
          const s = mid + (k - (per - 1) / 2) * pitch + stag - (rows === 2 ? pitch / 4 : 0), f = path(phiAt(s));
          const o = f.p.clone().addScaledVector(f.n, t + 0.1).add(V(0, 0, u));
          melee.push(compose(o, qFromBasis(f.t, f.n, V(0, 0, 1)), m));
          [-1, 1].forEach((sd) => { const fb = path(phiAt(s + pitch / 2)); batch.add(det, sphereGeo, compose(fb.p.clone().addScaledVector(fb.n, t + 0.07 * m).add(V(0, 0, u + sd * m * 0.42)), Q0, 0.13 * m + 0.03)); });
          if (k === 0) [-1, 1].forEach((sd) => { const fb = path(phiAt(s - pitch / 2)); batch.add(det, sphereGeo, compose(fb.p.clone().addScaledVector(fb.n, t + 0.07 * m).add(V(0, 0, u + sd * m * 0.42)), Q0, 0.13 * m + 0.03)); });
        }
      }
    } else {
      const pitch = m + 0.06, n = L.accent, span = n * pitch, top2 = t + 0.55 * m;
      for (let k = 0; k < n; k++) { const s = mid + (k - (n - 1) / 2) * pitch, f = path(phiAt(s)); melee.push(compose(f.p.clone().addScaledVector(f.n, top2 - 0.3), qFromBasis(f.t, f.n, V(0, 0, 1)), m)); }
      const uin = m / 2 - 0.06, uout = Math.max(w / 2, m / 2 + 0.5);
      [-1, 1].forEach((sd) => {
        const prof = rounded([[uin - 0.14, top2], [uout, top2], [uout, t - 0.3], [uin, t - 0.3], [uin, top2 - 0.3], [uin - 0.14, top2 - 0.26]].map(([u, v]) => [u * sd, v]), 0.1, 3);
        const frames = []; for (let i = 0; i <= 60; i++) { const f = path(phiAt(mid - span / 2 - 0.5 + (i / 60) * (span + 1))); frames.push({ o: f.p, U: V(0, 0, 1), V: f.n }); }
        batch.add(det, sweep(prof, frames, false, true));
      });
    }
  }
  batch.build(B);
  addStones(B, stones, melee, L);
  // engraving inside the band (left side, reads along the band)
  if (d.engraving) {
    const tex = canvasTex(512, 64, (g, W, H) => { g.fillStyle = '#fff'; g.font = '40px "Patrick Hand", cursive'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.engraving.slice(0, 28), W / 2, H / 2 + 2); });
    const span = Math.min(2.2, (d.engraving.length * 0.55 * w * 0.5) / a + 0.4), pos = [], uv = [], idx = [], S = 40;
    for (let i = 0; i <= S; i++) for (let j = 0; j <= 1; j++) { const phi = Math.PI - span / 2 + (i / S) * span, f = path(phi), p = f.p.clone().addScaledVector(f.n, -0.03).setZ((j - 0.5) * w * 0.62); pos.push(p.x, p.y, p.z); uv.push(i / S, 1 - j); }
    for (let i = 0; i < S; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const em = new THREE.MeshStandardMaterial({ color: new THREE.Color(METALS[d.metal].color).multiplyScalar(0.35), metalness: 1, roughness: 0.6, alphaMap: tex, transparent: false, alphaTest: 0.4, side: THREE.DoubleSide, envMap: metalEnv, polygonOffset: true, polygonOffsetFactor: -2 });
    B.add(new THREE.Mesh(g, em));
  }
  return { group: B, outerH, headTop };
}
/** Stones (centre/side as their own meshes, melee merged) + glints. matrices are in the group's space. */
function addStones(group, stones, melee, L) {
  const items = [];
  stones.forEach(({ info, matrix }) => {
    const cg = info.cg, kind = info.stone.kind;
    const mesh = new THREE.Mesh(cg.geo, gemMaterial(kind, 0.6, info.cut === 'cabochon' || info.cut === 'pearl'));
    mesh.applyMatrix4(matrix); mesh.castShadow = info.cut === 'pearl'; mesh.receiveShadow = info.cut === 'pearl'; group.add(mesh);
    if (info.cut !== 'pearl' && info.cut !== 'cabochon') items.push({ geo: cg.geo, matrix, size: info.w, kind });
  });
  if (items.length) { const g = glints(items, Math.max(6, Math.round(items[0].size * 1.4)), items[0].kind === 'diamond' ? 0.35 : 0, 17); if (g) group.add(g); }
  if (melee.length && L.pack) {
    const cg = cutGeo('round'), list = melee.map((mx) => { const g = cg.geo.clone(); g.applyMatrix4(mx); return g; });
    const mesh = new THREE.Mesh(mergeGeometries(list), gemMaterial(L.pack.kind, 0.6 * L.m)); mesh.castShadow = false; group.add(mesh);
    const g = glints(melee.map((mx) => ({ geo: cg.geo, matrix: mx, size: L.m * 1.6 })), 0.45, L.pack.kind === 'diamond' ? 0.4 : 0, 29); if (g) group.add(g);
  }
}

/** A pendant / earring / necklace "jewel" in face frame: face +Z, up +Y, girdle centre at origin. */
function buildJewel(L, d, kind, B, stones, melee, opts = {}) {
  const det = metalMat(d.metal, d.finish, 'detail'), body = metalMat(d.metal, d.finish, 'body');
  const faceQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)).multiply(qAxis(V(0, 1, 0), Math.PI / 2)); // stone frame -> face frame, long axis up
  const meleeOpt = L.pack ? { m: L.m, count: L.accent } : null;
  let top = 3, back = 1.5, bottom = -3, sideX = 3;
  const setting = opts.setting ?? d.setting;
  const centre = opts.stone !== undefined ? opts.stone : L.center[0], cdim = opts.dim ?? L.cdim;
  if (setting === 'none' || !centre) {
    if (kind === 'earring') { // polished ball stud / teardrop drop
      if (d.style === 'drop') { const g = new THREE.SphereGeometry(1, 32, 24); B.add(body, g, compose(V(0, -1.2, 1.3), Q0, V(2.3, 3.4, 1.3))); top = 2.2; back = 0; bottom = -4.6; sideX = 2.3; }
      else { B.add(body, new THREE.SphereGeometry(1, 32, 24), compose(V(0, 0, 2.4), Q0, 2.5)); top = 2.5; back = 0; bottom = -2.5; sideX = 2.5; }
      return { top, back, bottom, sideX };
    }
    if (setting === 'pave' || setting === 'channel') return buildPlaque(L, d, B, melee, setting);
    // disc pendant with a domed bevel
    const R = 7, th = 1.4, prof = [[0.001, -th / 2], [R - 0.5, -th / 2], [R, -th / 2 + 0.35], [R, th / 2 - 0.35], [R - 0.6, th / 2], [0.001, th / 2 + 0.12]];
    const g = planarUV(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 64).rotateX(Math.PI / 2), 7);
    B.add(body, g, compose(V(0, 0, th / 2), Q0));
    if (d.engraving && kind === 'pendant') {
      const tex = canvasTex(256, 256, (c, W, H) => { c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; let fs = 70; c.font = fs + 'px "Patrick Hand", cursive'; while (c.measureText(d.engraving).width > 200 && fs > 24) { fs -= 4; c.font = fs + 'px "Patrick Hand", cursive'; } c.fillText(d.engraving.slice(0, 28), W / 2, H / 2 + 4); });
      const em = new THREE.MeshStandardMaterial({ color: new THREE.Color(METALS[d.metal].color).multiplyScalar(0.3), metalness: 1, roughness: 0.6, alphaMap: tex, alphaTest: 0.4, envMap: metalEnv, polygonOffset: true, polygonOffsetFactor: -2 });
      const dm = new THREE.Mesh(new THREE.CircleGeometry(R * 0.78, 48), em); dm.position.z = th + 0.125; B.extra = (B.extra || []).concat(dm);
    }
    return { top: R, back: 0, bottom: -R, sideX: R, front: th + 0.12, disc: R };
  }
  const info = stoneInfo(centre, cdim.cut, cdim.w);
  if (setting === 'threeStone' && kind !== 'earring') {
    // vertical journey: two side stones above the centre, joined by a back bar
    const list = [{ info, y: 0 }];
    let y = 0, prevR = info.maxR + prongR(info.w);
    L.side.forEach((s, i) => { const sd = L.sdims[i]; if (!sd) return; const si = stoneInfo(s, sd.cut, sd.w), rs = si.maxR + prongR(si.w); y += prevR + rs + 0.15; prevR = rs; list.push({ info: si, y }); });
    let maxBack = 0;
    list.forEach(({ info: si, y: yy }) => {
      const h = centreHead(B, d, d.metal, si, 'solitaire4', compose(V(0, yy, si.pav + 0.75), faceQ), {});
      stones.push(...h.stones); maxBack = Math.max(maxBack, h.back);
    });
    const last = list[list.length - 1];
    B.add(det, new RoundedBoxGeometry(1.2, y + 1.2, 0.9, 2, 0.4), compose(V(0, y / 2, 0.45), Q0));
    return { top: last.y + last.info.maxR + prongR(last.info.w), back: 0, bottom: -(info.maxR + prongR(info.w)), sideX: info.maxR + 1 };
  }
  const h = centreHead(B, d, d.metal, info, setting, compose(V(0, 0, 0), faceQ), { melee: meleeOpt, noLowRail: false });
  stones.push(...h.stones); melee.push(...h.melee);
  // shift so the back of the head is at z = 0
  const lift = h.back;
  B.parts.forEach((list) => list.forEach((g) => { if (!g.userData.lifted) { g.translate(0, 0, lift); g.userData.lifted = true; } }));
  stones.forEach((s) => { if (!s.lifted) { s.matrix.premultiply(new THREE.Matrix4().makeTranslation(0, 0, lift)); s.lifted = true; } });
  melee.forEach((mx, i) => { if (!mx.lifted) { mx.premultiply(new THREE.Matrix4().makeTranslation(0, 0, lift)); mx.lifted = true; } });
  return { top: h.extent, back: 0, bottom: -h.extent, sideX: h.extent, front: lift + h.top, girdleZ: lift };
}
/** Pavé disc or channel bar pendant (accent stones only). */
function buildPlaque(L, d, B, melee, setting) {
  const det = metalMat(d.metal, d.finish, 'detail'), body = metalMat(d.metal, d.finish, 'body'), m = L.m;
  if (setting === 'pave') {
    const R = 6.2, th = 1.8, prof = [[0.001, 0], [R - 0.5, 0], [R, 0.4], [R, th - 0.2], [R - 0.3, th], [0.001, th]];
    const g = planarUV(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 64).rotateX(Math.PI / 2), 7); B.add(body, g);
    const p = m + 0.22, q = qAxis(V(1, 0, 0), Math.PI / 2);
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      const x = (i + (j % 2) / 2) * p, y = j * p * 0.866; if (Math.hypot(x, y) > R - 0.6 - m / 2) continue;
      melee.push(compose(V(x, y, th + 0.04), q, m));
      B.add(det, sphereGeo, compose(V(x + p / 2, y + p * 0.29, th + 0.1 * m), Q0, 0.18 * m + 0.03));
    }
    const rim = []; for (let i = 0; i < 96; i++) { const a = (i / 96) * TAU; rim.push(V(Math.cos(a) * (R - 0.3), Math.sin(a) * (R - 0.3), th)); } B.add(det, loopTube(rim, 0.3, 128, 8));
    return { top: R, back: 0, bottom: -R, sideX: R, front: th + 0.3 };
  }
  const n = L.accent, pitch = m + 0.06, len = n * pitch + 1.4, wd = m + 1.0, th = 1.5, q = qAxis(V(1, 0, 0), Math.PI / 2);
  B.add(body, new RoundedBoxGeometry(wd, len, th, 3, 0.4), compose(V(0, 0, th / 2), Q0));
  [-1, 1].forEach((sd) => B.add(det, new RoundedBoxGeometry(0.55, len, 0.75 * m, 3, 0.2), compose(V(sd * (m / 2 + 0.2), 0, th + 0.3 * m), Q0)));
  for (let k = 0; k < n; k++) melee.push(compose(V(0, (k - (n - 1) / 2) * pitch, th + 0.55 * m - 0.3), q, m));
  return { top: len / 2, back: 0, bottom: -len / 2, sideX: wd / 2, front: th + 0.75 * m };
}
/** Bail loop above a jewel (axis X so a chain runs through it). Returns bail centre. */
function addBail(B, mat, top, front, r = 1.5, wire = 0.45) {
  const c = V(0, top + 0.35 + r, Math.max(0.6, front * 0.35));
  const tor = new THREE.TorusGeometry(r, wire, 12, 40); tor.rotateY(Math.PI / 2);
  B.add(mat, tor, compose(c, Q0));
  B.add(mat, new THREE.CylinderGeometry(wire * 0.9, wire * 1.1, 1.0, 12), compose(V(0, top + 0.25, c.z), Q0));
  return c;
}

// ---------- chains ----------
const linkGeos = {
  cable: (() => { const g = new THREE.TorusGeometry(0.62, 0.2, 8, 20); g.scale(1, 1.45, 1); g.rotateZ(Math.PI / 2); return g; })(), // long axis X
  box: (() => { const g = new RoundedBoxGeometry(1.25, 1.05, 1.05, 2, 0.25); return g; })()
};
/** Lay a chain along a CatmullRom path. `normalAt(t)` gives the surface normal for link orientation. */
function buildChain(group, d, curve, normalAt) {
  const mat = metalMat(d.metal, 'high', 'detail'), len = curve.getLength();
  if (d.chain === 'rope') {
    const N = Math.round(len / 2.1) * 14, rr = 0.55, pts = [[], []];
    for (let i = 0; i < N; i++) {
      const t = i / N, p = curve.getPointAt(t), T = curve.getTangentAt(t), n = normalAt(t).clone().projectOnPlane(T).normalize(), b = T.clone().cross(n);
      [0, Math.PI].forEach((ph, s) => { const a = (i / 14) * TAU + ph; pts[s].push(p.clone().addScaledVector(n, Math.cos(a) * rr).addScaledVector(b, Math.sin(a) * rr)); });
    }
    pts.forEach((ps) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ps, true), ps.length * 2, 0.42, 6, true), mat); m.castShadow = true; group.add(m); });
    return;
  }
  const pitch = d.chain === 'box' ? 1.25 : 1.75, n = Math.floor(len / pitch), geo = linkGeos[d.chain] || linkGeos.cable;
  const inst = new THREE.InstancedMesh(geo, mat, n), mx = M4();
  for (let i = 0; i < n; i++) {
    const t = i / n, p = curve.getPointAt(t), T = curve.getTangentAt(t), nn = normalAt(t).clone().projectOnPlane(T).normalize(), b = T.clone().cross(nn);
    const q = qFromBasis(T, nn, b).multiply(qAxis(V(1, 0, 0), (i % 2) * Math.PI / 2 + (d.chain === 'box' ? 0 : Math.PI / 2)));
    inst.setMatrixAt(i, mx.compose(p, q, V(1, 1, 1)));
  }
  inst.castShadow = true; inst.receiveShadow = true; group.add(inst);
}

// ---------- displays ----------
const velvet = new THREE.MeshPhysicalMaterial({ color: 0x02241f, roughness: 0.97, specularIntensity: 0.15, sheen: 0.3, sheenColor: new THREE.Color(0x0a4a40), sheenRoughness: 0.45 });
const velvetDark = new THREE.MeshPhysicalMaterial({ color: 0x1d1a22, roughness: 0.95, sheen: 0.6, sheenColor: new THREE.Color(0x6a6474), sheenRoughness: 0.5 });
const walnut = new THREE.MeshStandardMaterial({ map: woodTex('#53301c', '30,14,6', 21, 1), roughness: 0.38 });
/** Bust surface (mm): lathe radius r(y) with chest depth squash sz(y). theta = 0 faces +Z. */
const BUST = [[0, 0], [92, 0], [97, 5], [100, 30], [101, 60], [97, 92], [86, 116], [66, 134], [50, 146], [42, 158], [39, 175], [38.5, 235], [34, 250], [18, 258], [0, 260]];
const bustR = (y) => { for (let i = 1; i < BUST.length; i++) if (y <= BUST[i][1]) { const [r0, y0] = BUST[i - 1], [r1, y1] = BUST[i]; return r0 + (r1 - r0) * ((y - y0) / (y1 - y0 || 1)); } return 0; };
const bustSz = (y) => 0.58 + 0.38 * Math.min(1, Math.max(0, (y - 110) / 55));
const bustAt = (th, y) => V(bustR(y) * Math.sin(th), y, bustR(y) * Math.cos(th) * bustSz(y));
function bustNormal(th, y) { const e = 0.01, a = bustAt(th + e, y).sub(bustAt(th - e, y)), b = bustAt(th, y + 0.5).sub(bustAt(th, y - 0.5)); return a.cross(b).normalize(); }
function bustGeo() {
  const S = 96, Y = 120, pos = [], idx = [];
  for (let i = 0; i <= Y; i++) { const y = (i / Y) * 260; for (let k = 0; k <= S; k++) { const p = bustAt((k / S) * TAU, Math.min(259.9, y)); pos.push(p.x, p.y, p.z); } }
  for (let i = 0; i < Y; i++) for (let k = 0; k < S; k++) { const a = i * (S + 1) + k, b = a + 1, c = a + S + 1, dd = c + 1; idx.push(a, b, c, b, dd, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  if (signedVolume(g) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } }
  g.computeVertexNormals(); return g;
}
/** Chain path draped around the bust neck: high at the back, low on the chest at the front, length matched. */
function drapePath(lengthMm, cr) {
  const yBack = 186, mk = (yF) => { const pts = []; for (let i = 0; i < 240; i++) { const th = (i / 240) * TAU, f = Math.pow((1 + Math.cos(th)) / 2, 1.7), y = yBack - (yBack - yF) * f; pts.push(bustAt(th, y).addScaledVector(bustNormal(th, y), cr)); } return new THREE.CatmullRomCurve3(pts, true, 'centripetal'); };
  let lo = 60, hi = yBack - 5, c;
  for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; c = mk(mid); if (c.getLength() > lengthMm) lo = mid; else hi = mid; }
  c = mk((lo + hi) / 2);
  return { curve: c, yFront: (lo + hi) / 2 };
}

// ---------- the scene ----------
const root = new THREE.Group(); root.scale.setScalar(0.001); scene.add(root); // mm space, bench top at y = 0
const spin = new THREE.Group(); root.add(spin);
const benchMat = new THREE.MeshStandardMaterial({ map: woodTex('#5e3821', '30,14,5', 11, 3, 1024, 512, { figure: 0.6 }), color: 0xa09a80, roughness: 0.55, envMapIntensity: 0.35 });
benchMat.map.wrapS = benchMat.map.wrapT = THREE.RepeatWrapping;
const benchTop = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.05, 0.8, 2, 0.008), benchMat); benchTop.position.set(0, -0.025, -0.1); benchTop.receiveShadow = true; scene.add(benchTop);
// behind the piece: the shop at night, far out of focus, so the jewelry is the only sharp thing in the picture
const wall = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshBasicMaterial({ fog: false, map: canvasTex(1024, 600, (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#0c1f1a'); s.addColorStop(0.55, '#173a30'); s.addColorStop(1, '#1a120c'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  const r = rand(311); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const x = r() * w, y = h * (0.12 + r() * 0.62), q = 10 + r() * 34, a = 0.05 + r() * 0.2, c = r() < 0.7 ? '255,196,112' : r() < 0.5 ? '255,120,110' : '120,210,190';
    const b = g.createRadialGradient(x, y, q * 0.2, x, y, q); b.addColorStop(0, `rgba(${c},${a * 0.75})`); b.addColorStop(0.82, `rgba(${c},${a})`); b.addColorStop(1, `rgba(${c},0)`); g.fillStyle = b; g.fillRect(x - q, y - q, q * 2, q * 2);
  }
}) })); wall.position.set(0, 0.55, -0.62); scene.add(wall);
let PROPS = {};
{
  const gltf = new GLTFLoader();
  const want = [['task_lamp', 'bench'], ['sketch_pad', 'bench'], ['tweezers', 'bench'], ['ring_sizer', 'bench'], ['files', 'bench'], ['bur_jar', 'bench'], ['loupe', 'props'], ['ringbox_blue', 'props']];
  await Promise.all(want.map(async ([n, dir]) => {
    try { const s = (await gltf.loadAsync(`assets/${dir}/${n}.gltf.json`)).scene; s.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material.metalness > 0.9) o.material.envMap = metalEnv; if (o.material.transmission > 0) o.castShadow = false; } }); PROPS[n] = s; } catch (e) { /* prop optional */ }
  }));
}
const place = (n, x, z, ry = 0, s = 1) => { if (!PROPS[n]) return null; const o = PROPS[n]; o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s); scene.add(o); return o; };
const lampG = place('task_lamp', 0.17, -0.2, -0.75);
place('tweezers', -0.2, 0.02, 0.5); place('ring_sizer', 0.22, 0.04, -0.4); place('files', -0.22, -0.14, 0.3); place('bur_jar', 0.12, -0.24); place('ringbox_blue', -0.2, -0.24, 0.5, 1.2);
const loupe = place('loupe', 0.2, -0.1, 2.2); if (loupe) { loupe.position.y = 0.0; const lens = loupe.getObjectByName('lens'); if (lens) lens.material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, roughness: 0, thickness: 0.01, ior: 1.5, envMap: gemEnv }); }
const padTex = canvasTex(512, 640, () => {});
const pad3d = place('sketch_pad', -0.2, -0.06, 0.35);
if (pad3d) { const p = pad3d.getObjectByName('paper'); if (p) { padTex.flipY = false; p.material = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.9 }); } }
// lights
scene.add(new THREE.HemisphereLight(0xc8dcd8, 0x2a1a10, 0.42));
const lampLight = new THREE.SpotLight(0xffc98a, 7, 1.4, 0.55, 0.6, 1.2);
lampLight.position.set(0.14, 0.34, 0.06);
if (lampG) { lampG.updateMatrixWorld(true); const bulb = lampG.getObjectByName('bulb'); if (bulb) { bulb.getWorldPosition(lampLight.position); bulb.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd890).multiplyScalar(2.6) }); } lampG.traverse((o) => { if (o.isMesh && /^(bulb|shade|cap|spring|knuckle)/.test(o.name)) o.castShadow = false; }); }
lampLight.target.position.set(0, 0.01, 0); lampLight.castShadow = true; lampLight.shadow.mapSize.set(2048, 2048); lampLight.shadow.bias = -0.00015; lampLight.shadow.normalBias = 0.0004;
lampLight.shadow.camera.near = 0.08; lampLight.shadow.camera.far = 1.0; lampLight.shadow.radius = 3;
scene.add(lampLight, lampLight.target);
const rim = new THREE.DirectionalLight(0xd4dcd0, 0.3); rim.position.set(-0.4, 0.35, -0.5); scene.add(rim);
const front = new THREE.PointLight(0xffe0c0, 0.25, 1.2, 2); front.position.set(-0.05, 0.12, 0.3); scene.add(front);

// ---------- build the piece ----------
let pieceGroup = null, focus = { c: V(0, 10, 0), r: 15 }, display = '';
function dispose(o) { o.traverse((c) => { if (c.isMesh || c.isPoints) { if (c.geometry !== sphereGeo && !Object.values(linkGeos).includes(c.geometry) && !Object.values(gemGeoCache).some((g) => g.geo === c.geometry)) c.geometry.dispose(); } }); }
function turntable(R) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R, R + 2, 9, 64), walnut); base.position.y = 4.5; base.castShadow = base.receiveShadow = true; g.add(base);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(R - 2.5, R - 2.5, 2, 64), velvet); top.position.y = 10; top.receiveShadow = true; top.castShadow = true; g.add(top);
  return { g, y: 11 };
}
function buildPiece() {
  if (pieceGroup) { spin.remove(pieceGroup); dispose(pieceGroup); }
  const d = design, L = layout(d, state);
  const G = new THREE.Group(); pieceGroup = G; spin.add(G);
  const bracelet = d.type === 'bracelet';
  if (d.type === 'ring' || (bracelet && d.bracelet === 'bangle')) {
    const a = d.type === 'ring' ? L.Rin : BANGLE.a, b = d.type === 'ring' ? L.Rin : BANGLE.b;
    const band = buildBand(L, d, { a, b });
    const tt = turntable(d.type === 'ring' ? 34 : 52); G.add(tt.g);
    // velvet slot cushion: two pillows, the band drops into the slit
    const rp = d.type === 'ring' ? 4.6 : 8, len = 2 * a + d.thickness * 2 + 10, gap = Math.max(d.width, d.profile === 'twisted' ? d.width : 0) + 0.5;
    const baseH = 3, cushion = new THREE.Group(); cushion.position.y = tt.y; G.add(cushion);
    const blk = new THREE.Mesh(new RoundedBoxGeometry(len + 4, baseH, 2 * (2 * rp) + gap + 2, 3, 1.2), velvet); blk.position.y = baseH / 2; blk.castShadow = blk.receiveShadow = true; cushion.add(blk);
    [-1, 1].forEach((sd) => { const p = new THREE.Mesh(new THREE.CapsuleGeometry(rp, len - 2 * rp, 8, 24), velvet); p.rotation.z = Math.PI / 2; p.scale.set(1, 1, 1); p.position.set(0, baseH + rp * 0.78, sd * (gap / 2 + rp)); p.castShadow = p.receiveShadow = true; cushion.add(p); });
    const ringBottom = tt.y + baseH + 0.4;
    band.group.position.y = ringBottom + b; G.add(band.group);
    const yc = ringBottom + b, top = Math.max(b + band.outerH, band.headTop);
    focus = { c: V(0, yc + (top - b) * 0.5 - 1.5, 0), r: (top + b + band.outerH) / 2 + 1, h: V(0, yc + top - 3.5, 0), hr: 6.5 };
    display = 'cushion';
  } else if (d.type === 'earrings') {
    const tt = turntable(34); G.add(tt.g);
    const cardW = 40, cardH = 32, cardT = 2.4, stand = new THREE.Group(); stand.position.y = tt.y; G.add(stand);
    const foot = new THREE.Mesh(new RoundedBoxGeometry(cardW + 4, 5, 10, 3, 1.5), walnut); foot.position.set(0, 2.5, -2); foot.castShadow = foot.receiveShadow = true; stand.add(foot);
    const card = new THREE.Mesh(new RoundedBoxGeometry(cardW, cardH, cardT, 3, 1), velvetDark); card.position.set(0, 4 + cardH / 2, -2); card.castShadow = card.receiveShadow = true; stand.add(card);
    const faceZ = -2 + cardT / 2;
    [-1, 1].forEach((sd) => {
      const B = new Batch(), stones = [], melee = [], E = new THREE.Group();
      const j = buildJewel(L, d, 'earring', B, stones, melee, { stone: L.center[sd < 0 ? 0 : 1] ?? L.center[0] ?? null, dim: L.center[sd < 0 ? 0 : 1] ? layout({ ...d, stones: { center: [L.center[sd < 0 ? 0 : 1].id] } }, state).cdim : L.cdim });
      const det = metalMat(d.metal, d.finish, 'detail');
      if (d.style === 'drop') {
        const bc = addBail(B, det, j.top, j.front ?? 1, 0.9, 0.32);
        const cardTopLocal = 4 + cardH + 0.4, x = sd * 10, baseY = cardTopLocal - 9 - bc.y;
        // French hook: through the bail, up and over the card's top edge, down the back
        const hook = new THREE.CatmullRomCurve3([V(0, bc.y - 0.2, bc.z), V(0, bc.y + 2.2, bc.z + 0.4), V(0, cardTopLocal - baseY - 1.5, 1.4), V(0, cardTopLocal - baseY + 1.6, 0.3), V(0, cardTopLocal - baseY + 1.2, -cardT - 0.7), V(0, cardTopLocal - baseY - 6, -cardT - 0.9)], false, 'centripetal');
        B.add(det, taperTube(hook, 0.36, 0.33, 60, 8)); B.add(det, sphereGeo, compose(hook.getPointAt(1), Q0, 0.42));
        E.position.set(x, baseY, faceZ + 0.05);
      } else {
        const post = new THREE.CylinderGeometry(0.42, 0.42, 11, 12); post.rotateX(Math.PI / 2); B.add(det, post, compose(V(0, 0, -5), Q0));
        const back = new THREE.Group(); // butterfly back behind the card
        B.add(det, new THREE.CylinderGeometry(2.6, 2.6, 0.5, 24).rotateX(Math.PI / 2), compose(V(0, 0, -cardT - 1.2), Q0));
        E.position.set(sd * 10, 4 + cardH * 0.55, faceZ + 0.02);
      }
      B.build(E); addStones(E, stones, melee, L); stand.add(E);
    });
    focus = { c: V(0, tt.y + 4 + cardH * 0.5, 0), r: cardW * 0.55, h: V(10, tt.y + 4 + cardH * 0.55, faceZ + 2), hr: 7 };
    display = 'card';
  } else if (bracelet) { // tennis, laid flat on the turntable
    const tt = turntable(52); G.add(tt.g);
    const B = new Batch(), melee = [], det = metalMat(d.metal, d.finish, 'detail'), m = L.m, n = Math.max(8, L.accent);
    const pitch = m + 0.75, P = n * pitch + 7.5, bb = P / (Math.PI * (3 * (2.15) - Math.sqrt((3 * 1.15 + 1) * (1.15 + 3)))), aa = bb * 1.15;
    const ell = (phi) => V(aa * Math.cos(phi), 0, bb * Math.sin(phi));
    const N = 2000, pts = []; let len = 0; const cum = [0];
    for (let i = 0; i <= N; i++) { pts.push(ell(-Math.PI / 2 + (i / N) * TAU)); if (i) { len += pts[i].distanceTo(pts[i - 1]); cum.push(len); } }
    const at = (s) => { let i = cum.findIndex((c) => c >= s); i = Math.max(1, i); const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return { p: pts[i - 1].clone().lerp(pts[i], f), t: pts[i].clone().sub(pts[i - 1]).normalize() }; };
    const info = stoneInfo(L.pack || { kind: 'diamond' }, 'round', m), plateH = 0.7, y0 = tt.y + plateH / 2;
    for (let k = 0; k < n; k++) {
      const s = 3.75 + (k + 0.5) * (len - 7.5) / n, f = at(s), out = V(f.t.z, 0, -f.t.x);
      const q = qFromBasis(f.t, V(0, 1, 0), f.t.clone().cross(V(0, 1, 0)));
      const gy = y0 + plateH / 2 + info.pav + 0.35;
      const fr = compose(V(f.p.x, gy, f.p.z), q);
      B.add(det, new RoundedBoxGeometry(m + 0.5, plateH, m * 0.9, 2, 0.25), compose(V(f.p.x, y0, f.p.z), q));
      B.add(det, new THREE.CylinderGeometry(0.32, 0.32, m * 0.75, 10).rotateX(Math.PI / 2), compose(at(s + pitch / 2).p.setY(y0 + 0.1), qFromBasis(f.t, V(0, 1, 0), f.t.clone().cross(V(0, 1, 0)))));
      if (d.setting === 'bezel') bezelHead(B, det, info, fr); else prongHead(B, det, info, 4, fr, { baseY: -(info.pav + 0.35) + 0.05, noLowRail: true });
      melee.push(fr.clone().multiply(compose(V(), Q0, m)));
    }
    const cf = at(0.5), cq = qFromBasis(cf.t, V(0, 1, 0), cf.t.clone().cross(V(0, 1, 0)));
    B.add(metalMat(d.metal, d.finish, 'body'), new RoundedBoxGeometry(7, 2.4, m + 0.8, 3, 0.6), compose(V(cf.p.x, tt.y + 1.2, cf.p.z), cq));
    B.build(G); addStones(G, [], melee, L);
    focus = { c: V(0, tt.y + 2, 0), r: aa + 2, h: V(0, tt.y + 2, bb), hr: 8 };
    display = 'flat';
  } else { // pendant / necklace on a bust
    const bust = new THREE.Mesh(bustGeo(), velvetDark); bust.castShadow = bust.receiveShadow = true; G.add(bust);
    const cr = d.chain === 'rope' ? 1.0 : 0.65;
    const { curve, yFront } = drapePath((d.length || 18) * 25.4, cr);
    const normalAt = (t) => { const p = curve.getPointAt(t); const th = Math.atan2(p.x, p.z / Math.max(0.1, bustSz(p.y))); return bustNormal(th, p.y); };
    buildChain(G, d, curve, normalAt);
    const B = new Batch(), stones = [], melee = [], J = new THREE.Group();
    const placeOnChest = (grp, yTop, depth) => { // jewel hangs with its top at yTop on the centre line, face along the chest normal
      const yc = yTop - depth, n = bustNormal(0, yc), up = V(0, 1, 0).projectOnPlane(n).normalize(), x = up.clone().cross(n);
      grp.quaternion.copy(qFromBasis(x, up, n)); grp.position.copy(bustAt(0, yc)).addScaledVector(n, 0.15);
    };
    let fy = yFront;
    if (d.type === 'pendant' || d.setting !== 'none') {
      if (d.type === 'necklace' && d.setting === 'threeStone' && L.center[0]) {
        // three stations along the chain
        const list = [{ s: L.center[0], dim: L.cdim, off: 0 }];
        L.side.forEach((s, i) => list.push({ s, dim: L.sdims[i], off: i ? -1 : 1 }));
        list.forEach(({ s, dim, off }) => {
          if (!dim) return;
          const Bs = new Batch(), st = [], E = new THREE.Group(), j = buildJewel(L, { ...d }, 'station', Bs, st, [], { setting: 'solitaire4', stone: s, dim });
          Bs.build(E); addStones(E, st, [], L);
          const t = ((off * (L.cdim.w * 0.9 + dim.w * 0.9 + 1.5)) / curve.getLength() + 1) % 1, p = curve.getPointAt(t), n = normalAt(t), T = curve.getTangentAt(t);
          const up = T.clone().cross(n).normalize(); if (up.y < 0) up.negate();
          E.quaternion.copy(qFromBasis(up.clone().cross(n), up, n)); E.position.copy(p).addScaledVector(n, -cr + 0.2).addScaledVector(up, -j.top * 0.45); G.add(E);
        });
      } else {
        const j = buildJewel(L, d, 'pendant', B, stones, melee);
        const det = metalMat(d.metal, d.finish, 'detail');
        if (d.type === 'pendant') {
          const bc = addBail(B, det, j.top, j.front ?? 1, 1.6, 0.45);
          B.build(J); addStones(J, stones, melee, L);
          placeOnChest(J, yFront - cr * 0.2, bc.y); J.position.addScaledVector(V(0, 0, 1), -bc.z * 0.0);
          fy = yFront - j.top;
        } else {
          B.build(J); addStones(J, stones, melee, L);
          placeOnChest(J, yFront + j.top * 0.35, j.top);
        }
        G.add(J);
      }
    }
    const fc = bustAt(0, fy - 6); fc.z += 4;
    focus = { c: fc, r: d.type === 'pendant' ? 18 : d.setting === 'none' ? 45 : 26, h: fc.clone(), hr: d.type === 'pendant' ? 10 : 14 };
    display = 'bust';
  }
  G.traverse((o) => { if (o.isMesh && o.material && o.material.transmission > 0) o.castShadow = false; });
  lampLight.target.position.copy(focus.c).multiplyScalar(0.001);
  frameCamera(false);
  drawPad3d();
}

// ---------- camera: slow orbit around the piece ----------
const VIEW = { az: 0.42, el: 0.3, dist: 0.09, spin: 0, auto: true, target: V(), distK: 1 };
const DEFAULTS = { cushion: [0.42, 0.3, 0.62], card: [0.3, 0.18, 0.7], flat: [0.25, 0.82, 0.72], bust: [0.32, 0.12, 0.62] }; // az, el, fill (focus radius / half view height)
function frameCamera(reset = true) {
  const [az, el, k] = DEFAULTS[display] || DEFAULTS.cushion;
  const close = VIEW.close && focus.h, c = close ? focus.h : focus.c, r = close ? focus.hr : focus.r;
  VIEW.local = c.clone();
  VIEW.base = (r * 0.001) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * k * (innerHeight > innerWidth ? 0.67 : 1)); // the panels take the lower half when upright
  if (reset || VIEW.az === undefined) Object.assign(VIEW, { az, el, distK: 1 });
}
function applyCamera() {
  VIEW.target.copy(VIEW.local || focus.c).applyAxisAngle(V(0, 1, 0), VIEW.close ? spin.rotation.y : 0).multiplyScalar(0.001);
  const dist = VIEW.base * VIEW.distK, ce = Math.cos(VIEW.el);
  camera.position.set(VIEW.target.x + Math.sin(VIEW.az) * ce * dist, VIEW.target.y + Math.sin(VIEW.el) * dist, VIEW.target.z + Math.cos(VIEW.az) * ce * dist);
  camera.lookAt(VIEW.target);
  // keep the piece centred in the space the panels leave: between them, or above them on an upright iPad
  const W = innerWidth, H = innerHeight, tall = W <= H, offX = tall ? 0 : 16, offY = tall ? H * 0.17 : -18;
  camera.setViewOffset(W, H, -offX, offY, W, H);
}
let drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, az: VIEW.az, el: VIEW.el }; renderer.domElement.setPointerCapture(e.pointerId); VIEW.auto = false; });
renderer.domElement.addEventListener('pointermove', (e) => { if (!drag) return; VIEW.az = drag.az - (e.clientX - drag.x) * 0.008; VIEW.el = Math.max(-0.05, Math.min(1.35, drag.el + (e.clientY - drag.y) * 0.006)); });
renderer.domElement.addEventListener('pointerup', () => { drag = null; setTimeout(() => { if (!drag) VIEW.auto = true; }, 2500); });
renderer.domElement.addEventListener('wheel', (e) => { e.preventDefault(); VIEW.distK = Math.max(0.45, Math.min(4, VIEW.distK * Math.exp(e.deltaY * 0.001))); }, { passive: false });

// ---------- sketch on the 3D pad (seen when you zoom out) ----------
function drawPad3d() {
  redraw(padTex, (g, w, h) => {
    g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#cfe0ee'; g.lineWidth = 2; for (let y = 96; y < h; y += 52) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = '#22181a'; g.font = '46px ' + HAND; g.fillText(design.name.slice(0, 18), 30, 70);
    g.strokeStyle = '#3a3330'; g.lineWidth = 4; g.beginPath(); g.ellipse(256, 380, 120, 120, 0, 0, TAU); g.stroke(); g.beginPath(); g.ellipse(256, 380, 96, 96, 0, 0, TAU); g.stroke();
    g.fillStyle = '#a8221a'; g.beginPath(); g.moveTo(256, 220); g.lineTo(296, 250); g.lineTo(256, 300); g.lineTo(216, 250); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#5a4a40'; g.font = '30px ' + HAND; g.fillText(METALS[design.metal].name, 30, 600);
  });
}

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TYPE_NAME = { ring: 'Ring', pendant: 'Pendant', earrings: 'Earrings', bracelet: 'Bracelet', necklace: 'Necklace' };
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const chip = (act, val, label, on, dis = false) => `<button class="chip${on ? ' on' : ''}" data-act="${act}" data-val="${esc(val)}" type="button"${dis ? ' disabled' : ''}>${label}</button>`;
function renderPad() {
  const d = design, sc = $('pad').scrollTop, L = layout(d, state);
  const band = d.type === 'ring' || (d.type === 'bracelet' && d.bracelet === 'bangle'), chainy = d.type === 'pendant' || d.type === 'necklace';
  const usedIds = Object.values(d.stones).flat();
  const pearl = L.center.some((s) => s.kind === 'pearl');
  const slotHtml = slotsFor(d).map((sl) => {
    const rows = [];
    for (let i = 0; i < sl.count; i++) {
      const cur = (d.stones[sl.key] || [])[i] || '';
      const opts = state.stones.filter((s) => (sl.melee ? s.melee : !s.melee) && settable(s) && (s.id === cur || !usedIds.includes(s.id)))
        .map((s) => `<option value="${s.id}"${s.id === cur ? ' selected' : ''}>${esc(stoneLabel(s))}</option>`).join('');
      rows.push(`<select data-slot="${sl.key}" data-i="${i}"><option value="">${sl.melee ? '— no pack —' : '— empty —'}</option>${opts}</select>`);
    }
    const note = sl.melee ? ` <i>${L.accent} stones</i>` : '';
    return `<div class="slot"><div class="lab">${sl.label}${note}</div>${rows.join('')}</div>`;
  }).join('') || '<div>No stones in this setting.</div>';
  const saved = (state.designs || []).map((x) => `<button type="button" data-load="${x.id}" class="${x.id === d.id ? 'on' : ''}">${esc(x.name)} · ${TYPE_NAME[x.type] || x.type}</button>`).join('');
  $('pad').innerHTML = `
    <h1>Sketch pad</h1>
    <input class="name" id="dname" maxlength="32" value="${esc(d.name)}" placeholder="${esc(d.name)}" title="Named from the metal and stones until you type your own. Clear it to go back." aria-label="Design name">
    <button type="button" class="ideabtn" data-idea="1">${icon('bulb', 19)}Give me an idea</button>
    <div class="sec"><div class="lab">Piece</div><div class="chips">${PIECE_TYPES.map((t) => chip('type', t, TYPE_NAME[t], d.type === t)).join('')}</div></div>
    ${d.type === 'earrings' ? `<div class="sec"><div class="chips">${chip('style', 'stud', 'Studs', d.style !== 'drop')}${chip('style', 'drop', 'Drops', d.style === 'drop')}</div></div>` : ''}
    ${d.type === 'bracelet' ? `<div class="sec"><div class="chips">${chip('bracelet', 'tennis', 'Tennis', d.bracelet === 'tennis')}${chip('bracelet', 'bangle', 'Bangle', d.bracelet === 'bangle')}</div></div>` : ''}
    <div class="sec"><div class="lab">Metal <i>${METALS[d.metal].name}</i></div><div class="chips">${Object.entries(METALS).map(([k, m]) => `<button class="sw${d.metal === k ? ' on' : ''}" data-act="metal" data-val="${k}" title="${m.name}" aria-label="${m.name}" style="background:${hex(m.color)}" type="button"></button>`).join('')}</div></div>
    ${band ? `<div class="sec"><div class="lab">Band</div><div class="chips">${Object.entries(PROFILES).map(([k, p]) => chip('profile', k, p.name, d.profile === k, ['pave', 'channel'].includes(d.setting) && k !== 'flat')).join('')}</div>
      <div class="range">width <input type="range" id="width" min="1.5" max="${d.type === 'ring' ? 8 : 12}" step="0.1" value="${d.width}"><span id="wv">${d.width.toFixed(1)} mm</span></div>
      <div class="range">thick <input type="range" id="thick" min="1.2" max="2.6" step="0.1" value="${d.thickness}"><span id="tv">${d.thickness.toFixed(1)} mm</span></div>
      ${d.type === 'ring' ? `<div class="range">size <input type="range" id="size" min="4" max="12" step="0.5" value="${d.size}"><span id="sv">US ${d.size}</span></div>` : ''}</div>` : ''}
    ${chainy ? `<div class="sec"><div class="lab">Chain</div><div class="chips">${Object.entries(CHAINS).map(([k, c]) => chip('chain', k, c.name, d.chain === k)).join('')} ${LENGTHS.map((n) => chip('length', n, n + '″', d.length === n)).join('')}</div></div>` : ''}
    <div class="sec"><div class="lab">Setting</div><div class="chips">${settingsFor(d).map((k) => chip('setting', k, SETTINGS[k].name.replace(' solitaire', '').replace('Plain metal', 'None'), d.setting === k)).join('')}</div></div>
    ${SETTINGS[d.setting].slots.center ? `<div class="sec"><div class="lab">Cut${pearl ? ' <i>pearl: round, on a peg</i>' : ''}</div><div class="chips">${Object.entries(CUTS).map(([k, c]) => chip('cut', k, c.name, d.cut === k && !pearl, pearl)).join('')}</div></div>` : ''}
    <div class="sec"><div class="lab">Stones from stock</div>${slotHtml}</div>
    <div class="sec"><div class="lab">Finish</div><div class="chips">${Object.entries(FINISHES).map(([k, f]) => chip('finish', k, f.name, d.finish === k)).join('')}</div></div>
    ${band || (d.type === 'pendant' && d.setting === 'none') ? `<div class="sec"><div class="lab">Engraving</div><input class="txt" id="engr" maxlength="28" placeholder="${band ? 'inside the band' : 'on the disc'}" value="${esc(d.engraving)}"></div>` : ''}
    <div class="sec"><div class="lab">Saved designs</div><div class="saved">${saved || '<span style="font-size:16px;color:var(--ink-2)">None yet.</span>'}</div>${d.id ? '<button type="button" class="ideabtn" data-copy="1">Start a copy of this one</button>' : ''}</div>`;
  $('pad').scrollTop = sc;
}
const HAMMER = (on) => `<svg width="18" height="18" viewBox="0 0 24 24"><g fill="${on ? '#3a2a20' : 'none'}" stroke="#3a2a20" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="3" width="12" height="6" rx="1.2" transform="rotate(-30 9 6)"/><path d="M10.5 9.5 L19 20" stroke-width="3" stroke-linecap="round"/></g></svg>`;
let lastPlan = null;
function renderTicket() {
  const p = planDesign(design, state, planCraft); lastPlan = p;
  const short = p.metalGrams > p.metalHave;
  const stg = p.stages.map((s) => (s.key === 'set' ? (s.label || 'Set ' + s.group) : (s.label || s.key))).join(' · ');
  $('ticket').innerHTML = `
    <h2>${esc(design.name)}</h2>
    <div class="sub">${TYPE_NAME[design.type]} · ${SETTINGS[design.setting].name} · ${FINISHES[design.finish].name.toLowerCase()}</div>
    <div class="row"><span class="k">Metal</span><span class="v ${short ? 'bad' : 'ok'}">${p.metalGrams} g <span style="color:var(--ink-2)">/ ${p.metalHave} g in stock</span></span></div>
    <div class="row"><span class="k">Materials</span><span class="v">$${p.materialCost.toLocaleString()} <span style="color:var(--ink-2);font-size:15px">(metal $${p.metalCost.toLocaleString()} + stones $${p.stoneCost.toLocaleString()})</span></span></div>
    <div class="row"><span class="k">Bench</span><span class="v">${p.hours} h · <span class="hammers" title="Difficulty ${p.hammers} of 5">${[1, 2, 3, 4, 5].map((i) => HAMMER(i <= p.hammers)).join('')}</span></span></div>
    <div style="font-size:15px;color:var(--ink-2);margin:2px 0 4px">${esc(stg)}</div>
    <div class="k" style="color:var(--ink-2)">Worth when finished</div>
    <div class="vals">${p.values.map((v) => `<div><span>${v.grade}</span><b>$${v.value.toLocaleString()}</b></div>`).join('')}</div>
    <div class="tags">${p.tags.map((t) => `<span>${t}</span>`).join('') || '<span style="background:#eee4cc">no clear style</span>'}</div>
    ${fansHTML(p)}
    ${p.warnings.length ? `<ul class="warns">${p.warnings.map((w) => `<li class="${w.level === 'bad' ? 'bad' : 'warn'}">${esc(w.text)}</li>`).join('')}</ul>` : '<div class="ok" style="font-size:15px">Everything you need is in stock.</div>'}`;
  const forOrder = design.commissionId && (state.commissions || []).find((c) => c.id === design.commissionId);
  const st = (v, l, c = '') => `<span class="st ${c}"><b>${v}</b><i>${l}</i></span>`;
  $('hud').innerHTML = `<span class="st"><span class="shop">Sketch pad</span><i>day ${state.day}</i></span>` + (forOrder ? `<span class="st"><b>For ${esc(forOrder.client)}: ${esc(forOrder.type)}${forOrder.stone ? ', ' + esc(forOrder.stone) : ''}</b><i>${daysLeftText(state, forOrder).toLowerCase()}</i></span>` + st('$' + forOrder.budget.toLocaleString(), 'budget') : '')
    + st(state.stones.length, 'stones') + st((state.designs || []).length, 'designs') + st('$' + Math.round(state.cash).toLocaleString(), 'cash', 'cash');
  const tb = $('tobench');
  if (EMBED) { tb.innerHTML = `${icon('hammer')}Craft it · ${p.hours} h`; tb.classList.toggle('off', !p.ok); tb.title = p.ok ? '' : 'Something on the ticket is missing'; }
  else { tb.href = design.id ? 'bench.html?design=' + design.id : 'bench.html'; tb.classList.toggle('off', !design.id); tb.title = design.id ? '' : 'Save the design first'; }
  $('save').textContent = design.id && JSON.stringify(design) === savedSnapshot ? 'Saved' : design.id ? 'Save changes' : 'Save design';
  teach(forOrder);
}
// tutorial tips for the studio, in the order a new player needs them
tutorial.placeAt([{ center: true, bottom: 44 }]);
function teach(forOrder) {
  tutorial.tip('studio', { at: '.pad' });
  if (forOrder) tutorial.tip('studioOrder', { at: '#hud' });
  tutorial.tip('studioTicket', { at: '#ticket' });
  tutorial.tip(EMBED ? 'studioCraft' : 'studioSave', { at: EMBED ? '#tobench' : '.actions .btns' });
}
addEventListener('tutorial:on', () => renderTicket());
let rebuildQueued = false;
function update(full = true) {
  design = normalize(design);
  if (design.autoName) design.name = autoName(design, state) || 'Untitled piece';
  if (full) renderPad();
  renderTicket();
  if (!rebuildQueued) { rebuildQueued = true; requestAnimationFrame(() => { rebuildQueued = false; buildPiece(); }); }
}
function setDesign(patch, full = true) {
  const prevType = design.type;
  design = normalize({ ...design, ...patch });
  if (patch.type && patch.type !== prevType) { // sensible defaults per piece
    if (patch.type === 'bracelet' && design.bracelet === 'tennis') design.stones = { ...design.stones, accent: design.stones.accent.length ? design.stones.accent : (state.stones.find((s) => s.melee) ? [state.stones.find((s) => s.melee).id] : []) };
    if (patch.type === 'ring') { design.width = Math.min(design.width, 8); }
    if (patch.type === 'bracelet' && design.bracelet === 'bangle') design.width = Math.max(design.width, 4);
    VIEW.distK = 1;
  }
  // drop stones from slots the setting no longer has, and duplicates
  const keep = new Set(slotsFor(design).map((s) => s.key)), st = {};
  ['center', 'side', 'accent'].forEach((k) => { const cap = (slotsFor(design).find((s) => s.key === k) || { count: 0 }).count; st[k] = keep.has(k) ? (design.stones[k] || []).slice(0, cap) : []; });
  design.stones = st;
  update(full);
  if (patch.type || patch.bracelet) setTimeout(() => frameCamera(true), 0);
}
$('pad').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'), ld = e.target.closest('[data-load]');
  if (ld) { sfx('page'); const x = state.designs.find((q) => q.id === ld.dataset.load); if (x) { design = normalize(x); savedSnapshot = JSON.stringify(design); history.replaceState(null, '', '?design=' + x.id); update(); setTimeout(() => frameCamera(true), 0); } return; }
  if (e.target.closest('[data-idea]')) return giveIdea();
  if (e.target.closest('[data-copy]')) { sfx('page'); design = normalize({ ...structuredClone(design), id: null, commissionId: null, name: design.name + ' 2' }); savedSnapshot = ''; history.replaceState(null, '', location.pathname + (EMBED ? '?embed=1' : '')); update(); toast('A fresh copy. Change it and save.'); return; }
  if (!b || b.disabled) return;
  sfx('click');
  const v = b.dataset.val, act = b.dataset.act;
  setDesign({ [act]: act === 'length' ? +v : v });
});
$('pad').addEventListener('change', (e) => {
  const s = e.target.closest('select[data-slot]'); if (!s) return;
  const arr = [...(design.stones[s.dataset.slot] || [])]; arr[+s.dataset.i] = s.value;
  setDesign({ stones: { ...design.stones, [s.dataset.slot]: arr.filter(Boolean) } });
});
$('pad').addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'dname') { // typing a name keeps it; clearing the box goes back to the automatic name
    design.autoName = !t.value.trim(); design.name = design.autoName ? autoName(design, state) || 'Untitled piece' : t.value; t.placeholder = design.name; renderTicket(); drawPad3d();
  }
  else if (t.id === 'engr') { design.engraving = t.value; renderTicket(); if (!rebuildQueued) { rebuildQueued = true; requestAnimationFrame(() => { rebuildQueued = false; buildPiece(); }); } }
  else if (t.id === 'width' || t.id === 'thick' || t.id === 'size') {
    const k = { width: 'width', thick: 'thickness', size: 'size' }[t.id];
    design[k] = +t.value;
    if ($('wv')) $('wv').textContent = design.width.toFixed(1) + ' mm'; if ($('tv')) $('tv').textContent = design.thickness.toFixed(1) + ' mm'; if ($('sv')) $('sv').textContent = 'US ' + design.size;
    update(false);
  }
});
const orderFor = () => design.commissionId && (state.commissions || []).find((c) => c.id === design.commissionId);
/** Sketch something that can be made tonight, leaning towards the order, what's in fashion, and what regulars like. */
function giveIdea() {
  const o = orderFor(), fans = Object.values(state.clients || {}).flatMap((c) => c.known || []), want = o ? o.likes || [] : [trendOf(state)?.tag, ...fans].filter(Boolean);
  const d = idea(state, planCraft, { want, stone: o?.stone || null, usable: settable, keep: o ? { type: o.type, ...(o.metal ? { metal: o.metal } : {}) } : {} });
  if (!d) { sfx('click'); toast(o?.stone ? 'You need ' + GEMS[o.stone].name.toLowerCase() + ' and enough metal for that.' : 'Not enough in stock for an idea. Get some metal first.'); return; }
  sfx('page'); design = normalize({ ...d, id: design.id, commissionId: design.commissionId, name: '', autoName: true }); update(); setTimeout(() => frameCamera(true), 0);
}
/** Ticket lines on who the piece would suit. */
function fansHTML(p) {
  const o = orderFor(), tags = allTags(design, state, p.tags), out = [], tick = (ok, t) => out.push(`<div class="fan${ok ? ' ok' : ''}">${icon(ok ? 'check' : 'todo', 17)}<span>${t}</span></div>`);
  if (o) {
    tick(design.type === o.type, 'A' + (/^[aeiou]/.test(o.type) ? 'n ' : ' ') + o.type); if (o.stone) tick(tags.includes(o.stone), 'With ' + GEMS[o.stone].name.toLowerCase()); if (o.metal) tick(design.metal === o.metal, 'In ' + METALS[o.metal].name.toLowerCase());
    for (const t of (o.likes || []).filter((t) => t !== o.type && t !== o.stone)) tick(tags.includes(t), esc(t) + ', worth a tip');
    if (o.minGrade) tick(false, 'Made to ' + o.minGrade.toLowerCase() + ' or better');
  } else {
    if (trendMult(state, tags) > 1) tick(true, `In fashion: buyers pay ${Math.round(TREND_BONUS * 100)}% more`);
    const std = p.values.find((v) => v.grade === 'Fine')?.value || 0;
    admirers(state, tags, 'Fine', std).slice(0, 3).forEach((x) => tick(true, `${esc(CHARS[x.who].name)} (${x.why.slice(0, 2).map(esc).join(', ')})`));
  }
  return out.length ? `<div class="k" style="color:var(--ink-2);margin-top:8px">${o ? 'What ' + esc(o.client) + ' asked for' : 'Who’d like it'}</div>${out.join('')}` : '';
}
function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(toast.h); toast.h = setTimeout(() => { t.style.opacity = 0; }, 2200); }
function saveDesign(quiet = false) {
  const L = layout(design, state), p = planDesign(design, state, planCraft);
  if (!design.id) design.id = uid('d');
  const rec = { ...design, accentCount: L.accent, est: { metalGrams: p.metalGrams, hours: p.hours, hammers: p.hammers, baseValue: p.baseValue, tags: p.tags } };
  state = load(); // pick up changes other scenes made
  state.designs = state.designs || [];
  const i = state.designs.findIndex((x) => x.id === design.id);
  if (i >= 0) state.designs[i] = rec; else state.designs.push(rec);
  save(state);
  savedSnapshot = JSON.stringify(design);
  history.replaceState(null, '', '?design=' + design.id);
  renderPad(); renderTicket();
  sfx(p.ok ? 'good' : 'click');
  if (!quiet) toast(p.ok ? (EMBED ? 'Saved to the pattern book.' : 'Saved. Take it to the bench when you’re ready.') : 'Saved, but some materials are missing.');
  toBench({ saved: design.id });
  return design.id;
}
$('save').onclick = () => saveDesign();
if (EMBED) {
  // at the bench: save and start crafting straight away, or put the pad down and go back to the bench
  document.body.classList.add('embed');
  document.querySelector('.hint').textContent = 'Drag to turn the piece · scroll to zoom · Esc puts the pad down';
  $('tobench').removeAttribute('href');
  $('tobench').onclick = (e) => { e.preventDefault(); if (!planDesign(design, state, planCraft).ok) return; const id = saveDesign(true); toBench({ craft: id, commissionId: design.commissionId || null }); };
  $('back').removeAttribute('href'); $('back').textContent = 'Back to the bench';
  $('back').onclick = (e) => { e.preventDefault(); sfx('click'); toBench({ close: true }); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !tutorial.current) { e.preventDefault(); toBench({ close: true }); } });
}
$('newd').onclick = () => { sfx('page'); design = normalize(defaultDesign()); savedSnapshot = ''; history.replaceState(null, '', location.pathname); update(); setTimeout(() => frameCamera(true), 0); };

// ---------- loop ----------
const clk = new THREE.Clock();
let frozen = false;
function frame() {
  const dt = Math.min(clk.getDelta(), 0.05), t = clk.elapsedTime;
  if (!frozen && VIEW.auto) spin.rotation.y += dt * 0.22;
  glintMat.uniforms.uTime.value = frozen ? 1.3 : t; glintMat.uniforms.uViewH.value = renderer.domElement.height;
  applyCamera();
  fx.render(scene, camera);
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { frameCamera(false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); fx.resize(); });

// ---------- test hook ----------
window.__design = {
  set(patch) { setDesign(patch); buildPiece(); return this.readout(); },
  get: () => JSON.parse(JSON.stringify(design)),
  readout() { const p = planDesign(design, state, planCraft); return { metalGrams: p.metalGrams, metalHave: p.metalHave, materialCost: p.materialCost, metalCost: p.metalCost, stoneCost: p.stoneCost, hours: p.hours, hammers: p.hammers, difficulty: p.difficulty, values: p.values, tags: p.tags, warnings: p.warnings, accent: p.accent, stages: p.stages.map((s) => s.label || s.key), source: p.source, ok: p.ok }; },
  state: () => JSON.parse(JSON.stringify(state)),
  setState(s) { state = s; save(state); update(); buildPiece(); },
  load(id) { const x = state.designs.find((q) => q.id === id); if (x) { design = normalize(x); savedSnapshot = JSON.stringify(design); update(); buildPiece(); frameCamera(true); } return !!x; },
  save: () => saveDesign(),
  view(v = {}) { if (v.close !== undefined) { VIEW.close = v.close; frameCamera(false); } if (v.spin !== undefined) spin.rotation.y = v.spin; if (v.frozen !== undefined) frozen = v.frozen; if (v.reset) frameCamera(true); ['az', 'el', 'distK'].forEach((k) => { if (v[k] !== undefined) VIEW[k] = v[k]; }); VIEW.auto = !frozen; return { ...VIEW, target: VIEW.target.toArray() }; }
};

(async () => {
  try { await fontsReady(); } catch (e) { /* fonts optional */ }
  redraw(benchMat.map, benchMat.map.userData.draw);
  update(); buildPiece(); frameCamera(true);
  if (EMBED) { const b = document.createElement('header'); b.className = 'dd-top'; b.append($('hud')); document.body.append(b); document.documentElement.style.setProperty('--top', b.offsetHeight + 'px'); }
  else installMenu({ scene: 'design', beforeLeave: () => save(state), getState: () => state });
  $('loading').remove();
  frame();
  window.__ready = true;
})();

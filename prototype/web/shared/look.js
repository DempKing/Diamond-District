// The shared look of every 3D scene: textures, surfaces, the reflection environment, time-of-day light,
// drifting dust, and the final picture pass (soft bloom, warm grade, vignette) with automatic quality.
// Style: a prewar New York jeweler. Bottle green enamel, dark walnut, aged brass, oxblood, ivory paper.
import * as THREE from 'three';

export const COL = {
  ink: '#0d1512', enamel: '#143229', enamelLight: '#1f4a3c', brass: '#cfa04a', brassLight: '#f0d08a', oxblood: '#6d1f2b',
  ivory: '#f5edda', paper: '#f8f1e0', walnut: '#4a2c1b', ink2: '#2a211b',
};
/** Lettering used on canvases: SIGN for shop signs and titles, TYPE for print, HAND only for real handwriting. */
export const SIGN = 'Limelight, Georgia, serif', TYPE = 'Jost, system-ui, sans-serif', HAND = '"Patrick Hand", cursive';
export const fontsReady = () => Promise.all(['30px Limelight', '500 30px Jost', '700 30px Jost', '900 30px Jost', '30px "Patrick Hand"', '20px VT323'].map((f) => document.fonts.load(f).catch(() => null)));

// ---------- source images (greyscale, tileable; tinted when used) ----------
const base = new URL('../assets/textures/', import.meta.url).href;
const image = (n) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = base + n + '.webp'; });
const [WOOD, MARBLE, PLASTER, LEATHER_N, ROCK, ROCK_N] = await Promise.all(['wood', 'marble', 'plaster', 'leather_n', 'rock', 'rock_n'].map(image));
const rng = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };

export function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...opts.repeat); }
  t.userData = { canvas: c, g, draw };
  return t;
}
function imageTex(img, linear, repeat = [1, 1]) {
  const t = new THREE.Texture(img || undefined); t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8; if (img) t.needsUpdate = true;
  return t;
}

/** Boards of real-looking timber. `base` is the wood colour, `dark` its grain ('r,g,b'); `figure` is how strong the grain is. */
export function woodTex(base, dark, seed, planks = 6, w = 512, h = 512, { figure = 0.5, seam = 0.6 } = {}) {
  return canvasTex(w, h, (g) => {
    const r = rng(seed), ph = h / planks;
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let p = 0; p < planks; p++) {
      const y0 = Math.round(p * ph), hh = Math.round((p + 1) * ph) - y0;
      if (WOOD) { // each board is its own cut from the sheet
        const sh = Math.min(WOOD.height, 170 + r() * 170), sy = r() * (WOOD.height - sh);
        g.globalCompositeOperation = 'soft-light'; g.globalAlpha = figure; g.drawImage(WOOD, 0, sy, WOOD.width, sh, 0, y0, w, hh);
        g.globalCompositeOperation = 'multiply'; g.globalAlpha = figure * 0.5; g.drawImage(WOOD, 0, sy, WOOD.width, sh, 0, y0, w, hh);
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      }
      const v = r(); g.fillStyle = v < 0.5 ? `rgba(${dark},${v * 0.36})` : `rgba(255,214,160,${(v - 0.5) * 0.12})`; g.fillRect(0, y0, w, hh);
      if (planks > 1 && seam) {
        g.fillStyle = `rgba(0,0,0,${seam})`; g.fillRect(0, y0, w, Math.max(1.5, h / 340));
        g.fillStyle = 'rgba(255,230,190,.10)'; g.fillRect(0, y0 + Math.max(1.5, h / 340), w, Math.max(1, h / 512));
      }
    }
  });
}
/** Painted beadboard: upright boards with a bead between them, slightly worn. */
export function beadboardTex(color, seed = 5, boards = 8, w = 512, h = 512) {
  return canvasTex(w, h, (g) => {
    const r = rng(seed), bw = w / boards;
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    if (PLASTER) { g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.55; g.drawImage(PLASTER, 0, 0, w, h); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    for (let b = 0; b < boards; b++) {
      const x = b * bw; g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '210,240,220'},${r() * 0.07})`; g.fillRect(x, 0, bw, h);
      const s = g.createLinearGradient(x, 0, x + bw * 0.16, 0);
      s.addColorStop(0, 'rgba(0,0,0,.62)'); s.addColorStop(0.28, 'rgba(0,0,0,.18)'); s.addColorStop(0.45, 'rgba(220,255,235,.20)'); s.addColorStop(0.7, 'rgba(0,0,0,.28)'); s.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = s; g.fillRect(x, 0, bw * 0.16, h);
    }
  });
}
/** Smooth painted or limewashed wall. */
export function plasterTex(color, strength = 0.5) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    if (PLASTER) { g.globalCompositeOperation = 'soft-light'; g.globalAlpha = strength; g.drawImage(PLASTER, 0, 0, w, h); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  });
}
export const marbleTex = () => imageTex(MARBLE, false);

// ---------- surfaces ----------
export const leatherMat = (color, repeat = [3, 2], extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.52, normalMap: imageTex(LEATHER_N, true, repeat), normalScale: new THREE.Vector2(0.45, 0.45), clearcoat: 0.18, clearcoatRoughness: 0.5, ...extra });
export const velvetMat = (color, sheen = 0xffffff, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, sheen: 0.7, sheenColor: new THREE.Color(sheen), sheenRoughness: 0.42, ...extra });
export const rockMaps = (repeat = [1, 1]) => ({ map: imageTex(ROCK, false, repeat), normalMap: imageTex(ROCK_N, true, repeat) });

/**
 * Texture a static object by its place in the room instead of its own UVs, so boards keep one size on every wall
 * and counter whatever the box behind them. `size` is how many metres one copy of the texture covers [across, up].
 * `turn` runs the grain up instead of across on upright faces.
 */
export function roomMapped(mat, size = [1, 1], turn = false) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        vec3 rmP = ( modelMatrix * vec4( position, 1.0 ) ).xyz, rmN = abs( normalize( mat3( modelMatrix ) * normal ) );
        vec2 rmU = rmN.y > 0.6 ? rmP.xz : rmN.x > rmN.z ? rmP.zy : rmP.xy;
        ${turn ? 'if ( rmN.y <= 0.6 ) rmU = rmU.yx;' : ''}
        rmU /= vec2( ${size[0].toFixed(3)}, ${size[1].toFixed(3)} );
        #ifdef USE_MAP
          vMapUv = rmU;
        #endif
        #ifdef USE_BUMPMAP
          vBumpMapUv = rmU;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = rmU;
        #endif
      }`);
  };
  mat.customProgramCacheKey = () => 'room-' + size.join('x') + turn;
  if (mat.map) mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping;
  return mat;
}

// ---------- reflections: a dark shop with warm lamps, a cool window and long strip lights ----------
export function shopEnvironment(pmrem, { warm = 0xffc58a, cool = 0x8fb4e8 } = {}) {
  const s = new THREE.Scene(); s.background = new THREE.Color(0x14110f);
  const geo = new THREE.BoxGeometry(1, 1, 1), mats = [];
  const panel = (c, k, x, y, z, w, h) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }); mats.push(m); const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.lookAt(0, 0, 0); o.scale.set(w, h, 0.05); s.add(o); };
  panel(warm, 7, 0, 5, 0.5, 3.4, 1.6); panel(0xfff0d8, 11, 1.4, 4.4, 1.8, 1.8, 0.35); panel(0xfff0d8, 9, -1.8, 4.2, 1.4, 0.35, 2.0);
  panel(cool, 3.2, 0, 1.4, -5, 4.2, 2.4); panel(warm, 4.5, 4.6, 1.2, -0.8, 1.1, 1.8); panel(0x2f6a55, 1.0, -4.8, 1.0, 0, 5, 3); panel(0x5a3620, 0.7, 0, -4, 0, 9, 9);
  panel(0xfff4e4, 5, -2.4, 2.4, 4.2, 2.6, 0.5); panel(0xffb0a0, 1.6, 3.2, 2.2, 3.8, 1.2, 1.2);
  const t = pmrem.fromScene(s, 0.03).texture; mats.forEach((m) => m.dispose()); geo.dispose();
  return t;
}

// ---------- the light through the day ----------
/** street: tint of the view outside; sun: colour, strength; sky: hemisphere strength; lamp: how much the lamps matter; neon: signs outside. */
export const DAYLIGHT = {
  morning: { street: 0xfff4e2, sun: 0xffdcae, sunK: 2.5, sky: 0xcfe0e6, skyK: 0.62, lamp: 0.72, neon: 0.25 },
  midday: { street: 0xffffff, sun: 0xfff0d6, sunK: 2.7, sky: 0xd8e4ea, skyK: 0.72, lamp: 0.62, neon: 0.15 },
  afternoon: { street: 0xffd9b0, sun: 0xffa866, sunK: 2.5, sky: 0xe8c8a8, skyK: 0.5, lamp: 0.92, neon: 0.7 },
  evening: { street: 0x7f8fd0, sun: 0x6f86d8, sunK: 0.8, sky: 0x8a98c8, skyK: 0.32, lamp: 1.2, neon: 2.0 },
};
/** Ease the current light toward a phase of the day. `cur` is a plain object this fills in. */
export function easeDaylight(cur, phase, k) {
  const d = DAYLIGHT[phase] || DAYLIGHT.midday;
  if (!cur.ready) { Object.assign(cur, { ready: true, street: new THREE.Color(d.street), sun: new THREE.Color(d.sun), sky: new THREE.Color(d.sky), sunK: d.sunK, skyK: d.skyK, lamp: d.lamp, neon: d.neon }); return cur; }
  for (const c of ['street', 'sun', 'sky']) cur[c].lerp(tmpC.set(d[c]), k);
  for (const n of ['sunK', 'skyK', 'lamp', 'neon']) cur[n] += (d[n] - cur[n]) * k;
  return cur;
}
const tmpC = new THREE.Color();

// ---------- dust drifting in the light ----------
export function dustMotes({ n = 90, box = [1.6, 1, 1.2], at = [0, 1.4, 0], size = 0.008, color = 0xffe2b4, opacity = 0.5 } = {}) {
  const r = rng(77), P = [], S = [];
  for (let i = 0; i < n; i++) { P.push((r() - 0.5) * 2 * box[0], (r() - 0.5) * 2 * box[1], (r() - 0.5) * 2 * box[2]); S.push(r(), r()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('seed', new THREE.Float32BufferAttribute(S, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, c: { value: new THREE.Color(color) }, o: { value: opacity }, s: { value: size }, b: { value: new THREE.Vector3(...box) }, vh: { value: 800 } },
    vertexShader: `attribute vec2 seed; uniform float t, s, vh; uniform vec3 b; varying float a;
      void main() { vec3 p = position + vec3( sin( t * 0.13 + seed.x * 40.0 ) * 0.12, mod( t * ( 0.008 + seed.y * 0.012 ) + seed.x * 9.0, 2.0 * b.y ), cos( t * 0.11 + seed.y * 30.0 ) * 0.1 );
        p.y = mod( p.y + b.y, 2.0 * b.y ) - b.y; a = ( 0.35 + 0.65 * sin( t * ( 0.3 + seed.x ) + seed.y * 20.0 ) ) * smoothstep( 1.0, 0.7, abs( p.y ) / b.y );
        vec4 v = modelViewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * v; gl_PointSize = clamp( s * ( 0.5 + seed.y ) * projectionMatrix[1][1] * vh * 0.5 / -v.z, 1.0, 14.0 ); }`,
    fragmentShader: 'uniform vec3 c; uniform float o; varying float a; void main() { float d = length( gl_PointCoord - 0.5 ) * 2.0; gl_FragColor = vec4( c * o * max( 0.0, a ) * pow( max( 0.0, 1.0 - d ), 2.0 ), 1.0 ); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(g, m); p.position.set(...at); p.raycast = () => {}; p.frustumCulled = false;
  p.userData.update = (t) => { m.uniforms.t.value = t; m.uniforms.vh.value = innerHeight * Math.min(devicePixelRatio, 2); };
  return p;
}

// ---------- the picture pass ----------
const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
/**
 * Draws the scene through a soft bloom, a warm grade and a vignette. Use fx.render(scene, camera) instead of
 * renderer.render, and fx.resize() on window resize. Watches the frame rate and steps quality down (never back up
 * within a visit) on slower tablets, so the look never costs smoothness.
 */
export function createFx(renderer, { bloom = 0.55, threshold = 0.92, vignette = 0.42, lift = 0x0b1f1a, warmth = 0.05 } = {}) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const LEVELS = [{ px: Math.min(dpr, 1.75), aa: 4, bloom: true }, { px: Math.min(dpr, 1.4), aa: 4, bloom: true }, { px: Math.min(dpr, 1.15), aa: 2, bloom: true }, { px: Math.min(dpr, 1.15), aa: 0, bloom: false }];
  let level = 0, main, half, blurs;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const mat = (uniforms, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false, ...extra });
  const bright = mat({ t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: threshold } }, `uniform sampler2D t; uniform vec2 px; uniform float th; varying vec2 vUv;
    vec3 s( vec2 o ) { vec3 c = min( texture2D( t, vUv + o * px ).rgb, vec3( 9.0 ) ); float l = max( c.r, max( c.g, c.b ) ); return c * smoothstep( th, th + 0.9, l ) / ( 1.0 + l * 0.18 ); }
    void main() { gl_FragColor = vec4( ( s( vec2( -1.0, -1.0 ) ) + s( vec2( 1.0, -1.0 ) ) + s( vec2( -1.0, 1.0 ) ) + s( vec2( 1.0, 1.0 ) ) ) * 0.25, 1.0 ); }`);
  const blur = mat({ t: { value: null }, d: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 d; varying vec2 vUv;
    void main() { vec3 c = texture2D( t, vUv ).rgb * 0.227; c += ( texture2D( t, vUv + d * 1.385 ).rgb + texture2D( t, vUv - d * 1.385 ).rgb ) * 0.316; c += ( texture2D( t, vUv + d * 3.231 ).rgb + texture2D( t, vUv - d * 3.231 ).rgb ) * 0.0703; gl_FragColor = vec4( c, 1.0 ); }`);
  const final = mat({ t: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null }, k: { value: bloom }, v: { value: vignette }, lift: { value: new THREE.Color(lift) }, w: { value: warmth }, asp: { value: 1 } }, `
    uniform sampler2D t, b1, b2, b3; uniform float k, v, w, asp; uniform vec3 lift; varying vec2 vUv;
    void main() {
      vec3 c = texture2D( t, vUv ).rgb;
      c += ( texture2D( b1, vUv ).rgb * 0.45 + texture2D( b2, vUv ).rgb * 0.35 + texture2D( b3, vUv ).rgb * 0.45 ) * k;
      float l = dot( c, vec3( 0.3, 0.59, 0.11 ) );
      c += lift * 0.16 * exp( - l * 14.0 );                       // shadows fall to bottle green, not black
      c *= mix( vec3( 1.0 ), vec3( 1.0 + w, 1.0, 1.0 - w ), smoothstep( 0.1, 0.9, l ) ); // lamps stay warm
      vec2 q = ( vUv - vec2( 0.5, 0.52 ) ) * vec2( min( asp, 1.5 ) / 1.25, 1.0 ); c *= 1.0 - v * smoothstep( 0.32, 0.86, length( q ) );
      gl_FragColor = vec4( max( c, 0.0 ), 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 255.0;
    }`, { toneMapped: true });
  const pass = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(scene, cam); };
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  function resize() {
    const L = LEVELS[level], w = innerWidth, h = innerHeight; renderer.setPixelRatio(L.px); renderer.setSize(w, h);
    main?.dispose(); blurs?.flat().forEach((x) => x.dispose()); main = blurs = null;
    if (!L.bloom) return;
    const W = w * L.px, H = h * L.px;
    main = rt(W, H, { samples: L.aa, depthBuffer: true });
    blurs = [4, 8, 16].map((d) => [rt(W / d, H / d), rt(W / d, H / d)]);
    final.uniforms.asp.value = w / h;
  }
  // frame-rate watch: only judges steady runs of frames, and only ever steps down
  let last = 0, sum = 0, count = 0, calm = 0;
  function watch() {
    const now = performance.now(), d = now - last; last = now;
    if (d > 250 || document.hidden) { sum = count = 0; calm = 0; return; }
    if (calm < 40) { calm++; return; }
    sum += d; if (++count < 75) return;
    const ms = sum / count; sum = count = 0;
    if (ms > 25 && level < LEVELS.length - 1) { level++; calm = 0; resize(); }
  }
  resize();
  return {
    resize, get level() { return level; }, set level(n) { level = n; resize(); }, uniforms: final.uniforms,
    render(sc, camera) {
      watch();
      if (!main) { renderer.setRenderTarget(null); renderer.render(sc, camera); return; }
      renderer.setRenderTarget(main); renderer.render(sc, camera);
      const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      bright.uniforms.t.value = main.texture; bright.uniforms.px.value.set(1 / main.width, 1 / main.height); pass(bright, blurs[0][0]);
      blurs.forEach(([a, b], i) => {
        if (i) { blur.uniforms.t.value = blurs[i - 1][0].texture; blur.uniforms.d.value.set(1 / a.width, 0); pass(blur, a); }
        blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(1 / a.width, 0); pass(blur, b);
        blur.uniforms.t.value = b.texture; blur.uniforms.d.value.set(0, 1 / a.height); pass(blur, a);
      });
      Object.assign(final.uniforms.t, { value: main.texture }); [final.uniforms.b1, final.uniforms.b2, final.uniforms.b3].forEach((u, i) => { u.value = blurs[i][0].texture; });
      pass(final, null); renderer.shadowMap.autoUpdate = auto;
    },
  };
}

/* Diamond District character rig.
 * Turns a character spec (plain JSON) into a layered SVG string.
 * No DOM needed, no build step. Loads three ways:
 *   - classic <script src="rig.js">  -> window.DDRig   (works from file://)
 *   - ES module: import { render } from './rig.mjs'  (re-exports this file)
 *   - Playwright: page.addScriptTag({ path: 'rig.js' }) -> window.DDRig
 * Canvas: viewBox 0 0 260 320 (same frame as the 3D customer plane).
 * The window sill hides everything below y ~ 265.
 */
(function (G) {
  'use strict';

  // ---------------------------------------------------------------- constants
  const VB_W = 260, VB_H = 320, SILL_Y = 265;
  const INK = '#22181A';
  const W = { sil: 6.4, main: 2.5, mid: 1.9, fine: 1.3 };
  const LAMP = '#FFB866';          // warm rim light colour
  const WHITE = '#FFF8EC';
  const MOUTH_DARK = '#5E1C26', TONGUE = '#D4625E';

  // ---------------------------------------------------------------- utilities
  const f = (n) => Math.round(n * 100) / 100;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function hx(h) {
    h = String(h || '#888888').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) || 0);
  }
  const toHex = (r) => '#' + r.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const A = hx(a), B = hx(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
  const shadeOf = (c) => { const [r, g, b] = hx(c); return toHex([r * 0.78, g * 0.71, b * 0.77]); };
  const deepOf = (c) => { const [r, g, b] = hx(c); return toHex([r * 0.55, g * 0.48, b * 0.55]); };
  const lightOf = (c, t = 0.45) => mix(c, '#FFF6E8', t);
  const rimOf = (c) => mix(c, LAMP, 0.5);
  const lum = (c) => { const [r, g, b] = hx(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const P = (x, y, c) => (c ? [x, y, 1] : [x, y]);
  const mirX = (cx) => (pts) => pts.map((p) => (p.length > 2 ? [2 * cx - p[0], p[1], p[2]] : [2 * cx - p[0], p[1]]));

  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) {
    let a = (typeof seed === 'string' ? hashStr(seed) : Number(seed) || 1) >>> 0;
    return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---- turn warp. While WARP is set (x, y) -> x', every shape built from points (crPath, taperD, ellD, wD)
  // is bent through it. render() sets it per layer: head surface map for the head, a gentler one for the body,
  // null for local-coordinate parts (eyes, mouth, hands, items).
  let WARP = null;
  const X = (x, y) => (WARP ? WARP(x, y) : x);
  const wp = (p) => (WARP ? (p.length > 2 ? [WARP(p[0], p[1]), p[1], p[2]] : [WARP(p[0], p[1]), p[1]]) : p);
  function withWarp(w, fn) { const o = WARP; WARP = w; try { return fn(); } finally { WARP = o; } }
  // Warp a raw path string (absolute M L C Q S T H V; relative m l h v c q s t keep their offsets; A maps its end point).
  function wD(d) {
    if (!WARP || !d) return d;
    const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
    let i = 0, cmd = '', out = '', x = 0, y = 0, ox = 0, oy = 0, sx = 0, sy = 0;
    const num = () => parseFloat(toks[i++]);
    const isNum = () => i < toks.length && !/[a-zA-Z]/.test(toks[i]);
    const pt = (px, py) => `${f(WARP(px, py))} ${f(py)}`;
    while (i < toks.length) {
      if (!isNum()) cmd = toks[i++];
      const C = cmd.toUpperCase(), rel = cmd !== C;
      if (C === 'Z') { out += 'Z'; x = sx; y = sy; ox = WARP(x, y); oy = y; continue; }
      if (C === 'H') { const v = num(); x = rel ? x + v : v; out += 'L' + pt(x, y); continue; }
      if (C === 'V') { const v = num(); y = rel ? y + v : v; out += 'L' + pt(x, y); continue; }
      if (C === 'A') { const a = [num(), num(), num(), num(), num()]; let ex = num(), ey = num(); if (rel) { ex += x; ey += y; } x = ex; y = ey; out += `A${a.join(' ')} ${pt(x, y)}`; continue; }
      const n = { M: 1, L: 1, T: 1, Q: 2, S: 2, C: 3 }[C] || 1;
      const ps = [];
      for (let k = 0; k < n; k++) { let px = num(), py = num(); if (rel) { px += x; py += y; } ps.push([px, py]); }
      out += C + ps.map(([px, py]) => pt(px, py)).join(' ');
      [x, y] = ps[ps.length - 1];
      if (C === 'M') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
    }
    return out;
  }
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // Catmull-Rom through points -> cubic bezier path. A point [x,y,1] is a sharp corner.
  function bez(pts, closed) {
    const n = pts.length;
    const at = (i) => (closed ? pts[((i % n) + n) % n] : pts[clamp(i, 0, n - 1)]);
    const segs = [];
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      const c1 = p1[2] ? [p1[0], p1[1]] : [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = p2[2] ? [p2[0], p2[1]] : [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      segs.push([p1, c1, c2, p2]);
    }
    return segs;
  }
  function crPath(pts, closed = true) {
    if (pts.length < 2) return '';
    if (WARP) pts = pts.map(wp);
    const segs = bez(pts, closed);
    let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (const [, c1, c2, p2] of segs) d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
    return closed ? d + 'Z' : d;
  }
  function sampleCR(pts, closed, per = 10) {
    const out = [];
    const segs = bez(pts, closed);
    segs.forEach(([p1, c1, c2, p2], si) => {
      for (let k = 0; k < per; k++) {
        const t = k / per, u = 1 - t;
        out.push([u * u * u * p1[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p2[0],
          u * u * u * p1[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p2[1], si]);
      }
    });
    if (!closed) { const l = pts[pts.length - 1]; out.push([l[0], l[1], segs.length]); }
    return out;
  }
  // Tapered ink stroke along a smooth curve, returned as a filled path.
  function taperD(pts, w, w0 = 0.25, w1 = 0.25, n = 26) {
    const s = sampleCR(pts, false, Math.ceil(n / Math.max(1, pts.length - 1)));
    if (WARP) s.forEach((p) => { p[0] = WARP(p[0], p[1]); });
    const L = [], R = [];
    for (let i = 0; i < s.length; i++) {
      const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1]; const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
      const t = i / (s.length - 1);
      const base = lerp(w0, w1, t);
      const ww = (base + (w - base) * Math.pow(Math.sin(Math.PI * t), 0.6)) / 2;
      L.push([s[i][0] - ty * ww, s[i][1] + tx * ww]); R.push([s[i][0] + ty * ww, s[i][1] - tx * ww]);
    }
    const all = L.concat(R.reverse());
    return 'M' + all.map((p) => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z';
  }
  const taper = (pts, w, col = INK, w0, w1, op) => `<path d="${taperD(pts, w, w0, w1)}" fill="${col}"${op != null ? ` opacity="${op}"` : ''}/>`;
  const line = (d, sw = W.mid, col = INK, extra = '') => `<path d="${wD(d)}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const ellPts = (x, y, rx, ry, n = 16) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * rx, y + Math.sin((i / n) * Math.PI * 2) * ry]);
  const ellD = (x, y, rx, ry) => WARP ? crPath(ellPts(x, y, rx, ry), true) : `M${f(x - rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 1 0 ${f(x + rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 1 0 ${f(x - rx)} ${f(y)}Z`;
  const capsuleD = (x1, y1, x2, y2, r) => {
    const a = Math.atan2(y2 - y1, x2 - x1), nx = -Math.sin(a) * r, ny = Math.cos(a) * r;
    return `M${f(x1 + nx)} ${f(y1 + ny)}L${f(x2 + nx)} ${f(y2 + ny)}A${f(r)} ${f(r)} 0 0 0 ${f(x2 - nx)} ${f(y2 - ny)}L${f(x1 - nx)} ${f(y1 - ny)}A${f(r)} ${f(r)} 0 0 0 ${f(x1 + nx)} ${f(y1 + ny)}Z`;
  };
  const sparkle = (x, y, r, col = '#FFFFFF') => `<path d="M${f(x)} ${f(y - r)}Q${f(x + r * 0.16)} ${f(y - r * 0.16)} ${f(x + r)} ${f(y)}Q${f(x + r * 0.16)} ${f(y + r * 0.16)} ${f(x)} ${f(y + r)}Q${f(x - r * 0.16)} ${f(y + r * 0.16)} ${f(x - r)} ${f(y)}Q${f(x - r * 0.16)} ${f(y - r * 0.16)} ${f(x)} ${f(y - r)}Z" fill="${col}" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`;

  // ---------------------------------------------------------------- drawing context
  class Ctx {
    constructor(uid) { this.uid = uid; this.n = 0; this.defs = []; this.sil = []; this.rimW = 2.2; }
    id(p) { return `${this.uid}-${p}${this.n++}`; }
    clip(d) { const id = this.id('c'); this.defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`); return id; }
    // A material shape: flat base + one shadow tone (light from the upper left) + warm rim on the right.
    lit(d, o) {
      const base = o.fill, sh = o.shade || shadeOf(base), off = o.off || [6, 5];
      const id = this.clip(d);
      let s = `<g clip-path="url(#${id})">`;
      if (o.flat) s += `<path d="${d}" fill="${base}"/>`;
      else {
        if (o.rim !== false) s += `<path d="${d}" fill="${o.rimColor || rimOf(base)}"/><path d="${d}" fill="${sh}" transform="translate(${-this.rimW} ${f(this.rimW * 0.4)})"/>`;
        else s += `<path d="${d}" fill="${sh}"/>`;
        s += `<path d="${d}" fill="${base}" transform="translate(${-off[0]} ${-off[1]})"/>`;
      }
      if (o.pattern) s += `<path d="${d}" fill="url(#${o.pattern})"/>`;
      if (o.extra) s += o.extra;
      s += '</g>';
      if (o.stroke !== false) s += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${o.sw || W.main}" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (o.sil !== false && this.sil) this.sil.push(`<path d="${d}"${this.silT ? ` transform="${this.silT}"` : ''}/>`);
      return s;
    }
  }

  // ---------------------------------------------------------------- tables
  const HEADS = {
    oval: { top: 52, eyeY: 122, chinY: 193, T: 43, C: 45, J: 37, Ch: 15 },
    round: { top: 56, eyeY: 124, chinY: 191, T: 46, C: 50, J: 43, Ch: 21 },
    long: { top: 46, eyeY: 119, chinY: 201, T: 39, C: 41, J: 34, Ch: 14 },
    square: { top: 54, eyeY: 122, chinY: 191, T: 45, C: 47, J: 45, Ch: 24 },
    heart: { top: 52, eyeY: 121, chinY: 193, T: 48, C: 46, J: 31, Ch: 9 },
    pear: { top: 58, eyeY: 125, chinY: 193, T: 40, C: 47, J: 47, Ch: 22 },
  };
  const JAWS = {
    soft: { J: 0, Ch: 0, dy: 0 }, square: { J: 5, Ch: 8, dy: 0, sq: 1 }, pointed: { J: -4, Ch: -6, dy: 4 },
    round: { J: 3, Ch: 5, dy: -1 }, double: { J: 5, Ch: 7, dy: 1, dbl: 1 }, strong: { J: 4, Ch: 6, dy: 3, cleft: 1, sq: 1 },
    weak: { J: -2, Ch: -3, dy: -5 },
  };
  const NOSES = {
    button: { len: 0.82, tip: 6, wing: 9, bridge: 0, droop: 0 },
    broad: { len: 0.98, tip: 8, wing: 14, bridge: 0, droop: 1 },
    hook: { len: 1.12, tip: 7, wing: 10, bridge: 5, droop: 5 },
    long: { len: 1.18, tip: 6.5, wing: 10, bridge: 1.5, droop: 3 },
    pointy: { len: 1.0, tip: 4.5, wing: 9, bridge: 0, droop: -2 },
    bulb: { len: 1.0, tip: 11, wing: 12, bridge: 0, droop: 2 },
    snub: { len: 0.8, tip: 7, wing: 11, bridge: -1, droop: -4 },
  };
  const BUILDS = { slim: { S: 80, n: 15 }, average: { S: 92, n: 17 }, broad: { S: 106, n: 21 }, heavy: { S: 104, n: 22, heavy: 1 } };
  const EYE_SHAPES = { round: { w: 9, h: 8.2, tilt: 0 }, almond: { w: 10, h: 7, tilt: -1.2 }, narrow: { w: 10.5, h: 5.4, tilt: -0.6 }, droopy: { w: 10, h: 7, tilt: 2.4 }, wide: { w: 11, h: 7.6, tilt: -0.4 } };

  const EXPRESSIONS = {
    neutral: { brow: { in: 0, out: 0, arch: 1 }, lid: { o: 0.82, l: 0.06, t: 0 }, pupil: 1, look: [0, 0], mouth: 'neutral', tilt: 0, dy: 0 },
    happy: { brow: { in: -4, out: -2, arch: 1.6 }, lid: { o: 0.72, l: 0.62, t: 0 }, pupil: 1, look: [0, 0], mouth: 'smile', tilt: 3, dy: -1, blush: 1, lines: ['smile'] },
    nervous: { brow: { in: -8, out: 3, arch: 0.2 }, lid: { o: 1.04, l: 0.12, t: -0.5 }, pupil: 0.62, look: [3, 1], mouth: 'grimace', tilt: -2, dy: 2, sweat: 1, lines: ['worry'] },
    annoyed: { brow: { in: 6, out: -3, arch: 0.15 }, lid: { o: 0.56, l: 0.3, t: 2.6 }, pupil: 1, look: [0, 0], mouth: 'frown', tilt: 1, dy: 0, lines: ['furrow'] },
    proud: { brow: { in: -2, out: -5, arch: 1.3 }, lid: { o: 0.5, l: 0.12, t: -1.2 }, pupil: 1, look: [0, -1], mouth: 'smirk', tilt: -3, dy: -3, lines: ['smile1'] },
    surprised: { brow: { in: -10, out: -8, arch: 1.9 }, lid: { o: 1.18, l: 0, t: 0 }, pupil: 0.66, look: [0, 0], mouth: 'o', tilt: 0, dy: -3, lines: ['forehead'], pop: 1 },
    shifty: { browL: { in: 5, out: 1, arch: 0.3 }, browR: { in: -2, out: -4, arch: 1.1 }, lid: { o: 0.52, l: 0.34, t: 1.2 }, pupil: 1, look: [-6.5, 0.5], mouth: 'side', tilt: -3, dy: 1 },
  };

  const HAIR_STYLES = ['bald', 'sides', 'buzz', 'crop', 'messy', 'slick', 'quiff', 'long', 'curly', 'bob', 'bun', 'afro', 'ponytail', 'braid', 'locs'];
  const TOPS = ['coat', 'suit', 'jacket', 'track', 'hoodie', 'sweater', 'cardigan', 'tshirt', 'blouse', 'puffer', 'dress'];
  const HATS = ['none', 'cap', 'beanie', 'flatcap', 'fedora', 'bucket', 'beret', 'hood', 'headscarf'];
  const GLASSES = ['none', 'round', 'square', 'cat', 'half', 'shades'];
  const POSES = ['down', 'clasped', 'sill', 'raise', 'point', 'hold', 'present'];
  const HAND_STYLES = ['auto', 'normal', 'chunky', 'slender', 'knobbly'];
  const ITEMS = ['none', 'ring', 'chain', 'stone', 'bracelet', 'box', 'watch', 'coin', 'pouch', 'loupe', 'parcel'];
  const BEARDS = ['none', 'stubble', 'goatee', 'short', 'full'];
  const MUSTACHES = ['none', 'mustache', 'pencil', 'walrus', 'handlebar'];

  // ---------------------------------------------------------------- spec defaults
  const DEFAULT = {
    id: 'customer', name: 'Customer', role: '',
    build: 'average', height: 0, scale: 1, neck: 1,
    skin: '#E0AA84', skinShade: null, blushColor: '#E46A66',
    head: { shape: 'oval', width: 1, jaw: 'soft', nose: 'button', noseSize: 1, ears: 1, age: 0, freckles: false, cheeks: 0, mole: false, gaunt: false },
    eyes: { color: '#5A3A26', size: 1, spacing: 1, shape: 'almond', lashes: false, bags: false, sleepy: 0 },
    brows: { thick: 1, y: 0, color: null, bushy: false },
    mouth: { width: 1, lips: 'thin', lipColor: null, goldTooth: false, braces: false },
    hair: { style: 'crop', color: '#3E2622', shade: null, temples: null, hairline: 0, volume: 1 },
    facialHair: { beard: 'none', mustache: 'none', color: null },
    outfit: { top: 'coat', color: '#4F8A72', shade: null, shirt: '#F2E6D0', collar: 'shirt', tie: null, bowtie: false, scarf: null, pattern: 'none', patternColor: null, trim: null, pocketSquare: null, brooch: null },
    acc: { glasses: 'none', glassesColor: '#3A2A22', glassesOnHead: false, glassesCord: false, hat: 'none', hatColor: '#33507A', hatShade: null, hatTrim: null, hatPom: false, earrings: 'none', necklace: 'none', metal: '#E8B83E', gem: '#B83A48', rings: 0, watch: false, strap: null, headphones: null },
    pose: { hands: 'down', handStyle: 'auto', handSize: 1, item: 'none', itemMetal: '#E8B83E', itemGem: '#B83A48', itemColor: '#3A2440' },
    turn: 0, lean: 0, bodyTurn: null,
    shadow: 0, lookSide: 1, expression: 'neutral',
  };
  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function deepMerge(a, b) { const o = Array.isArray(a) ? a.slice() : { ...a }; if (!b) return o; for (const k of Object.keys(b)) { if (b[k] === undefined) continue; o[k] = isObj(a[k]) && isObj(b[k]) ? deepMerge(a[k], b[k]) : b[k]; } return o; }
  function normalize(spec) { return deepMerge(DEFAULT, spec || {}); }

  // ---------------------------------------------------------------- head model
  function headModel(s) {
    const sh = HEADS[s.head.shape] || HEADS.oval, jw = JAWS[s.head.jaw] || JAWS.soft;
    const k = s.head.width || 1, cx = 130;
    const top = sh.top, eyeY = sh.eyeY, chinY = sh.chinY + jw.dy;
    const T = sh.T * k, C = sh.C * k, J = (sh.J + jw.J) * k, Ch = Math.max(5, (sh.Ch + jw.Ch) * k);
    const R = [P(cx, top), P(cx + T * 0.72, top + 7), P(cx + T, top + 38), P(cx + C, eyeY + 12), P(cx + J, chinY - 27)];
    if (jw.sq) R.push(P(cx + (J + Ch) / 2 + 3, chinY - 9));
    R.push(P(cx + Ch, chinY - 2.5), P(cx, chinY));
    const L = mirX(cx)(R.slice(1, -1)).reverse();
    const pts = R.concat(L);
    const d = crPath(pts, true);
    const dense = sampleCR(pts, true, 14).filter((p) => p[2] < R.length - 1);
    dense.push([cx, chinY, R.length - 1]);
    const hw = (y) => {
      if (y <= top) return 0;
      for (let i = 1; i < dense.length; i++) { const a = dense[i - 1], b = dense[i]; if (y >= a[1] && y <= b[1]) return lerp(a[0], b[0], (y - a[1]) / ((b[1] - a[1]) || 1)) - cx; }
      return Ch;
    };
    // outward-offset contour of the right side of the head, top -> down, between y0 and y1
    const contour = (v, y0, y1, step = 7, jit) => {
      const out = []; let acc = step, idx = 0;
      for (let i = 0; i < dense.length; i++) {
        const p = dense[i];
        if (p[1] < y0 - 0.01 || p[1] > y1) continue;
        const a = dense[Math.max(0, i - 1)], b = dense[Math.min(dense.length - 1, i + 1)];
        let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        const prev = out.length ? out[out.length - 1].src : null;
        if (prev) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        if (acc >= step || !out.length) {
          const vv = v + (jit ? jit(idx, p) : 0); idx++;
          out.push({ x: p[0] + ty * vv, y: p[1] - tx * vv, src: p }); acc = 0;
        }
      }
      // make sure we end exactly at y1
      const yEnd = Math.min(y1, chinY);
      if (out.length && out[out.length - 1].src[1] < yEnd - 2) out.push({ x: cx + hw(yEnd) + v, y: yEnd, src: [0, yEnd] });
      return out.map((o) => [o.x, o.y]);
    };
    const tY = top + 38, hl = top + 24 + (s.hair.hairline || 0);
    return { cx, top, eyeY, chinY, T, C, J, Ch, d, hw, contour, tY, hl, jaw: jw, pts };
  }

  // ---------------------------------------------------------------- 3/4 turn
  // The head is built symmetric (front view) and then bent through a surface map S(x, y, depth):
  //  - near the outline it is an outline warp W: the far side (the side the face turns to) narrows and gets a
  //    brow / eye-socket / cheekbone profile, the near side widens (more skull), the jaw swings toward the turn;
  //  - on the face (eyes, nose, mouth, hairline) it is a rotation F on a flattened cylinder, so features slide
  //    toward the turn side and the far half compresses. `depth` pushes things that stick out (nose tip) further.
  function turnModel(s, m) {
    const t = clamp(Number(s.turn) || 0, -1, 1), a = Math.abs(t), sg = t < 0 ? -1 : 1;
    const phi = t * 0.62, sinp = Math.sin(phi);
    const Rf = 46 * (s.head.width || 1);
    const cx = m.cx, top = m.top, chin = m.chinY, eye = m.eyeY;
    const g = (y, c, w) => Math.exp(-(((y - c) / w) ** 2));
    const shY = (y) => { const q = clamp((y - top) / (chin - top), 0, 1.5); const p = q <= 1 ? lerp(-0.14, 0.9, Math.pow(q, 1.25)) : lerp(0.9, 0.6, (q - 1) / 0.5); return Rf * sinp * p; };
    const hw0 = (y) => Math.max(8, m.hw(clamp(y, top + 2, chin - 1)));
    const Wu = (u, y) => {
      if (!a) return u;
      const far = u * sg > 0, qy = clamp((y - top) / (chin - top), 0, 1);
      let x = u * (far ? 1 - 0.13 * a : 1 + a * lerp(0.17, 0.05, qy)) + shY(y);
      if (far) x += sg * a * (1.4 * g(y, eye - 15, 7) - 3.8 * g(y, eye + 4, 7) + 2.6 * g(y, eye + 21, 8)) * smooth(0.55, 1.0, Math.abs(u) / hw0(y));
      return x;
    };
    const th = (u) => Math.asin(clamp(u / Rf, -0.985, 0.985));
    const Fu = (u, dep = 0) => Rf * Math.sin(th(u) + phi) + dep * sinp;
    const kx = (u) => (a ? clamp(Math.cos(th(u) + phi) / Math.cos(th(u)), 0.22, 1.08) : 1);
    const faceW = (y) => smooth(top + 6, m.hl + 6, y) * (1 - smooth(chin + 6, chin + 34, y));
    const S = (x, y, dep = 0) => {
      if (!a) return x;
      const u = x - cx, r = Math.abs(u) / hw0(y), wF = (1 - smooth(0.5, 1.0, r)) * faceW(y);
      return cx + lerp(Wu(u, y), Fu(u, dep), wF);
    };
    // the warped head outline
    const dense = sampleCR(m.pts, true, 10).map((p) => [S(p[0], p[1]), p[1]]);
    const dW = a ? crPath(dense.filter((_, i) => i % 2 === 0), true) : m.d;
    const hwSide = (y, side) => S(cx + side * m.hw(y), y) - cx;   // signed x offset of the outline on one side
    const outlineD = (dx) => withWarp(null, () => crPath(dense.filter((_, i) => i % 2 === 0).map(([x, y]) => [x + dx, y]), true));
    return { t, a, sg, phi, sinp, Rf, outlineD, S, W: (x, y) => cx + Wu(x - cx, y), F: (u, dep) => cx + Fu(u, dep), kx, hwSide, dW, shY };
  }

  // ---------------------------------------------------------------- hair styles
  // Each returns { back: [pts|{d}], front: [pts|{d}], strands: [[pts,w]], shine }
  const M = (H) => mirX(H.cx);
  const both = (H, R) => [...M(H)(R).reverse(), ...R.slice(1)];

  const HAIR = {
    bald(H) { return { back: [], front: [], shine: true }; },
    sides(H) {
      const y0 = H.top + 30, y1 = H.eyeY - 1;
      const out = H.contour(6, y0, y1, 5, (i) => (i % 2 ? 4.5 : 0));
      out.forEach((p, i) => { if (!(i % 2)) out[i] = P(p[0], p[1], 0); });
      const inner = [P(H.cx + H.hw(y1) - 4, y1 + 1, 1), P(H.cx + H.hw(y1 - 6) - 9, y1 - 8), P(H.cx + H.hw(y0 + 10) - 7, y0 + 10), P(H.cx + H.hw(y0) - 1, y0 - 2, 1)];
      const R = [...out, ...inner];
      const strands = [[[[H.cx + H.hw(y0 + 8) + 1, y0 + 8], [H.cx + H.hw(y0 + 16) + 4, y0 + 16]], 1.1], [[[H.cx - H.hw(y0 + 8) - 1, y0 + 8], [H.cx - H.hw(y0 + 16) - 4, y0 + 16]], 1.1]];
      const bk = H.contour(6, y0 + 4, H.eyeY + 22, 7, (i) => (i % 2 ? 3 : 0));
      const back = [...M(H)(bk).reverse(), ...bk.slice(1), P(H.cx, H.eyeY + 30)];
      return { back: [back], front: [R, M(H)(R)], shine: true, strands };
    },
    buzz(H) {
      const yb = H.eyeY - 4;
      const R = H.contour(1.6, H.top, yb, 7);
      const outer = both(H, R);
      const inner = [P(H.cx + H.hw(yb) - 5, yb), P(H.cx + H.hw(H.tY) - 4, H.tY), P(H.cx + H.T * 0.6, H.hl + 6), P(H.cx, H.hl + 2), P(H.cx - H.T * 0.6, H.hl + 6), P(H.cx - H.hw(H.tY) + 4, H.tY), P(H.cx - H.hw(yb) + 5, yb)];
      return { back: [], front: [[...outer, ...inner]], buzz: true };
    },
    crop(H, hs) {
      const v = 5 * hs.volume, yb = H.eyeY - 1;
      const R = H.contour(v, H.top, yb, 7);
      R[R.length - 1] = P(...R[R.length - 1].slice(0, 2), 1);
      const outer = both(H, R); outer[0] = P(outer[0][0], outer[0][1], 1);
      const hl = H.hl;
      const inner = [P(H.cx + H.hw(yb) - 6, yb, 1), P(H.cx + H.hw(H.tY + 8) - 5, H.tY + 6), P(H.cx + H.T * 0.66, hl + 8), P(H.cx + H.T * 0.28, hl + 1), P(H.cx, hl + 3), P(H.cx - H.T * 0.28, hl + 1), P(H.cx - H.T * 0.66, hl + 8), P(H.cx - H.hw(H.tY + 8) + 5, H.tY + 6), P(H.cx - H.hw(yb) + 6, yb, 1)];
      const st = [[[H.cx - H.T * 0.3, hl + 2], [H.cx - H.T * 0.2, H.top + 6]], [[H.cx + H.T * 0.4, hl + 3], [H.cx + H.T * 0.5, H.top + 10]]];
      return { back: [], front: [[...outer, ...inner]], strands: st.map((p) => [p, 1.2]) };
    },
    messy(H, hs) {
      const v = 7 * hs.volume, yb = H.eyeY - 2, hl = H.hl;
      const R = H.contour(v, H.top, yb, 6, (i, p) => (p[1] < H.tY + 4 && i % 2 ? 9 * hs.volume : 0));
      R.forEach((p, i) => { if (i % 2 && p[1] < H.tY + 4) R[i] = P(p[0], p[1], 1); });
      R[R.length - 1] = P(...R[R.length - 1].slice(0, 2), 1);
      const outer = both(H, R); outer[0] = P(outer[0][0], outer[0][1], 1);
      const inner = [P(H.cx + H.hw(yb) - 6, yb, 1), P(H.cx + H.hw(H.tY) - 5, H.tY)];
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const x = H.cx + H.T * 0.82 - (i / n) * H.T * 1.64;
        inner.push(P(x, i % 2 ? hl + 2 : hl + 17 - Math.abs(i - n / 2) * 1.2, 1));
      }
      inner.push(P(H.cx - H.hw(H.tY) + 5, H.tY), P(H.cx - H.hw(yb) + 6, yb, 1));
      return { back: [], front: [[...outer, ...inner]], strands: [[[[H.cx - 6, hl + 6], [H.cx - 2, H.top + 4]], 1.2], [[[H.cx + 14, hl + 4], [H.cx + 16, H.top + 6]], 1.2]] };
    },
    slick(H, hs) {
      const v = 7 * hs.volume, yb = H.eyeY - 2, hl = H.hl - 3;
      const R = H.contour(v, H.top, yb, 7);
      R[R.length - 1] = P(...R[R.length - 1].slice(0, 2), 1);
      const outer = both(H, R).map((p) => (p[0] < H.cx - 4 && p[1] < H.tY - 6 ? P(p[0] - 2, p[1] - 7 * Math.sin(((p[1] - H.top) / 38) * Math.PI) - 2, p[2]) : p));
      outer[0] = P(outer[0][0], outer[0][1], 1);
      const inner = [P(H.cx + H.hw(yb) - 6, yb, 1), P(H.cx + H.hw(H.tY + 6) - 4, H.tY + 4), P(H.cx + H.T * 0.62, hl + 4), P(H.cx, hl - 1), P(H.cx - H.T * 0.5, hl + 1), P(H.cx - H.T * 0.86, hl + 12), P(H.cx - H.hw(H.tY + 6) + 4, H.tY + 4), P(H.cx - H.hw(yb) + 6, yb, 1)];
      const px = H.cx - H.T * 0.42;
      const strands = [
        [[[px, hl + 1], [px + 2, H.top + 10], [px + 10, H.top - 2]], 1.6],
        [[[px + 10, hl + 0], [H.cx + H.T * 0.2, H.top + 6], [H.cx + H.T * 0.8, H.top + 22]], 1.2],
        [[[px + 24, hl + 2], [H.cx + H.T * 0.4, H.top + 14], [H.cx + H.T * 0.95, H.tY - 2]], 1.1],
        [[[px - 8, hl + 6], [px - 10, H.top + 10], [px - 2, H.top - 4]], 1.1],
      ];
      return { back: [], front: [[...outer, ...inner]], strands, temples: true };
    },
    quiff(H, hs) {
      const v = 5, yb = H.eyeY - 2, hl = H.hl + 1;
      const R = H.contour(v, H.top, yb, 7);
      R[R.length - 1] = P(...R[R.length - 1].slice(0, 2), 1);
      const outer = both(H, R).map((p) => { const t = (p[0] - (H.cx - H.T)) / (H.T * 1.8); return p[1] < H.top + 20 && t > 0 && t < 1 ? P(p[0] - 4, p[1] - 22 * hs.volume * Math.sin(t * Math.PI) * (1 - t * 0.35), p[2]) : p; });
      outer[0] = P(outer[0][0], outer[0][1], 1);
      const inner = [P(H.cx + H.hw(yb) - 6, yb, 1), P(H.cx + H.hw(H.tY + 6) - 5, H.tY + 4), P(H.cx + H.T * 0.6, hl + 6), P(H.cx + 4, hl), P(H.cx - H.T * 0.45, hl + 3), P(H.cx - H.T * 0.8, hl + 10), P(H.cx - H.hw(H.tY + 6) + 5, H.tY + 4), P(H.cx - H.hw(yb) + 6, yb, 1)];
      const strands = [[[[H.cx - H.T * 0.6, hl + 4], [H.cx - H.T * 0.5, H.top - 12], [H.cx + H.T * 0.1, H.top - 20]], 1.5], [[[H.cx - H.T * 0.2, hl + 1], [H.cx, H.top - 8], [H.cx + H.T * 0.5, H.top - 12]], 1.2]];
      return { back: [], front: [[...outer, ...inner]], strands };
    },
    long(H, hs) {
      const v = 8 * hs.volume, hem = 250 + (hs.length || 0), hl = H.hl;
      const sideX = H.C + 14 * hs.volume;
      // under a brimmed hat the hair puffs out a little right below the brim, then falls
      const puff = hs.hat && !['none', 'hood', 'headscarf', 'beret'].includes(hs.hat) && hs.brimY ? (p) => (p[1] > hs.brimY - 4 && p[1] < hs.brimY + 34 ? P(p[0] + 3.5 * Math.sin(((p[1] - hs.brimY + 4) / 38) * Math.PI), p[1], p[2]) : p) : (p) => p;
      const Rb = H.contour(v + 2, H.top, H.eyeY + 30, 8).map(puff);
      const backR = [...Rb, P(H.cx + sideX + 5, 214), P(H.cx + sideX + 6, hem - 20), P(H.cx + sideX + 2, hem, 1), P(H.cx + sideX - 6, hem - 10), P(H.cx + sideX - 12, hem + 5, 1), P(H.cx + 34, hem - 6)];
      const back = [...M(H)(backR).reverse(), ...backR.slice(1)];
      const Rf = H.contour(v, H.top, H.eyeY + 26, 8).map(puff);
      const fr = [...Rf, P(H.cx + sideX + 1, H.eyeY + 52), P(H.cx + sideX + 4, 214), P(H.cx + sideX + 1, hem - 22),
        P(H.cx + sideX + 3, hem - 2, 1), P(H.cx + sideX - 4, hem - 13), P(H.cx + sideX - 7, hem + 4, 1), P(H.cx + sideX - 11, hem - 11), P(H.cx + H.C - 3, hem - 4, 1),
        P(H.cx + H.C - 4, hem - 26), P(H.cx + H.C - 1, 214), P(H.cx + H.hw(H.chinY - 14) + 3, H.chinY - 14), P(H.cx + H.hw(H.eyeY + 30) - 4, H.eyeY + 30), P(H.cx + H.T - 3, H.eyeY - 10), P(H.cx + H.T * 0.5, hl + 4), P(H.cx + 3, hl - 4, 1)];
      // right half closed through the top centre, mirrored for the left
      const rightHalf = [P(H.cx - 2, H.top - v - 0.5), ...fr.slice(1)];
      const strands = [];
      [1, -1].forEach((sg) => {
        const x = (k) => H.cx + sg * k;
        strands.push([[[x(H.T * 0.3), hl], [x(H.T * 0.9), H.eyeY - 14], [x(H.C + 5), H.eyeY + 38], [x(H.C + 9), 214], [x(H.C + 5), hem - 16]], 1.2]);
        strands.push([[[x(H.C + 10), H.eyeY + 14], [x(sideX - 1), H.eyeY + 60], [x(sideX + 1), 226], [x(sideX - 3), hem - 8]], 1.0]);
      });
      return { back: [back], front: [rightHalf, M(H)(rightHalf)], strands, part: !hs.hat || hs.hat === 'none' };
    },
    curly(H, hs) {
      const v = 11 * hs.volume, hem = 238 + (hs.length || 0), hl = H.hl + 2;
      const bump = (i) => (i % 2 ? 6 : 0);
      const sideX = H.C + 20 * hs.volume;
      const Rb = H.contour(v + 4, H.top, H.eyeY + 34, 8, bump);
      const backR = [...Rb, P(H.cx + sideX + 8, 200), P(H.cx + sideX + 2, 216), P(H.cx + sideX + 8, 230), P(H.cx + sideX - 4, hem + 4), P(H.cx + 30, hem - 6)];
      const back = [...M(H)(backR).reverse(), ...backR.slice(1)];
      const Rf = H.contour(v, H.top, H.eyeY + 22, 8, bump);
      const fr = [...Rf, P(H.cx + sideX - 2, 196), P(H.cx + sideX + 4, 214), P(H.cx + sideX - 4, hem - 4), P(H.cx + H.C, hem - 12), P(H.cx + H.C - 4, 200), P(H.cx + H.hw(H.eyeY + 26) - 2, H.eyeY + 24), P(H.cx + H.T - 4, H.eyeY - 14), P(H.cx + H.T * 0.6, hl + 8), P(H.cx + H.T * 0.3, hl - 1), P(H.cx + 4, hl + 6)];
      const rightHalf = [P(H.cx - 4, H.top - v - 2), ...fr.slice(1)];
      const L = M(H)(rightHalf);
      const curls = [];
      [[0.55, 0.15], [0.9, 0.55], [1.12, 1.0], [1.2, 1.5], [0.25, -0.2]].forEach(([kx, ky]) => {
        [1, -1].forEach((sg) => { const x = H.cx + sg * H.T * kx, y = H.hl + ky * 40; curls.push([[[x - 3 * sg, y + 3], [x + 2 * sg, y - 3], [x + 5 * sg, y + 2]], 1.3]); });
      });
      return { back: [back], front: [rightHalf, L], strands: curls };
    },
    bob(H, hs) {
      const v = 9 * hs.volume, hem = H.chinY + 4, hl = H.hl;
      const Rb = H.contour(v + 1, H.top, H.chinY - 6, 8);
      const backR = [...Rb, P(H.cx + H.hw(H.chinY - 10) + v + 2, hem, 1), P(H.cx, hem + 4)];
      const back = [...M(H)(backR).reverse(), ...backR.slice(1)];
      const Rf = H.contour(v, H.top, H.chinY - 12, 8);
      const bang = H.eyeY - 22;
      const fr = [...Rf, P(H.cx + H.hw(H.chinY - 12) + v + 1, hem, 1), P(H.cx + H.hw(H.chinY - 10) - 5, hem - 3, 1), P(H.cx + H.hw(H.eyeY + 20) - 6, H.eyeY + 16), P(H.cx + H.hw(bang) - 4, bang + 2, 1), P(H.cx + H.T * 0.5, bang + 1), P(H.cx, bang + 3)];
      const rightHalf = [P(H.cx, H.top - v), ...fr.slice(1)];
      // join halves into one closed shape: right half path then mirrored left half reversed
      const Lh = M(H)(rightHalf).reverse();
      const shape = [...rightHalf, ...Lh.slice(1, -1)];
      const strands = [];
      for (let i = -2; i <= 2; i++) { const x = H.cx + i * H.T * 0.33; strands.push([[[x + i * 2, bang - 2], [x + i * 1, H.hl - 4], [x - i * 2, H.top + 4]], 1.1]); }
      return { back: [back], front: [shape], strands };
    },
    bun(H, hs) {
      const v = 5 * hs.volume, yb = H.eyeY - 4, hl = H.hl - 1;
      const R = H.contour(v, H.top, yb, 7);
      R[R.length - 1] = P(...R[R.length - 1].slice(0, 2), 1);
      const outer = both(H, R); outer[0] = P(outer[0][0], outer[0][1], 1);
      const inner = [P(H.cx + H.hw(yb) - 4, yb, 1), P(H.cx + H.hw(H.tY + 4) - 4, H.tY + 2), P(H.cx + H.T * 0.66, hl + 6), P(H.cx + H.T * 0.25, hl), P(H.cx, hl + 2), P(H.cx - H.T * 0.25, hl), P(H.cx - H.T * 0.66, hl + 6), P(H.cx - H.hw(H.tY + 4) + 4, H.tY + 2), P(H.cx - H.hw(yb) + 4, yb, 1)];
      const br = 20 * hs.volume, by = H.top - br * 0.55;
      const bunD = ellD(H.cx, by, br * 1.05, br * 0.9);
      const strands = [];
      [-0.75, -0.4, 0, 0.4, 0.75].forEach((k) => strands.push([[[H.cx + k * H.T, hl + 4 - Math.abs(k) * 2], [H.cx + k * H.T * 0.6, H.top + 8], [H.cx + k * 6, H.top - 2]], 1.1]));
      const bunLines = [[[[H.cx - br * 0.6, by + 2], [H.cx, by - br * 0.5], [H.cx + br * 0.7, by - 2]], 1.2], [[[H.cx - br * 0.5, by + 8], [H.cx + 2, by + 2], [H.cx + br * 0.6, by + 8]], 1.1]];
      return { back: [{ d: bunD, sw: W.main }], front: [[...outer, ...inner]], strands, backStrands: bunLines, wisps: true };
    },
    afro(H, hs) {
      const vol = hs.volume, cy = H.top + 36, rx = (H.T + 24) * vol, ry = 58 * vol;
      const n = 18, pts = [];
      for (let i = 0; i < n; i++) {
        const a = Math.PI * 0.62 + (i / (n - 1)) * Math.PI * 1.76;
        const r = i % 2 ? 1 : 0.93;
        pts.push(P(H.cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r));
      }
      const back = [...pts, P(H.cx + H.C - 4, H.eyeY + 20), P(H.cx - H.C + 4, H.eyeY + 20)];
      // front: hairline fringe of small bumps over the forehead, covering the dome
      const R = H.contour(8 * vol, H.top, H.eyeY - 4, 6, (i) => (i % 2 ? 4 : 0));
      const outer = both(H, R);
      const hl = H.hl + 2, inner = [P(H.cx + H.hw(H.eyeY - 4) - 5, H.eyeY - 4)];
      for (let i = 0; i <= 8; i++) { const t = i / 8; inner.push(P(H.cx + H.T * (0.85 - 1.7 * t), hl + 7 * Math.abs(t - 0.5) * 2 + (i % 2 ? 3 : 0))); }
      inner.push(P(H.cx - H.hw(H.eyeY - 4) + 5, H.eyeY - 4));
      const curls = [];
      for (let i = 0; i < 16; i++) { const a = Math.PI * 1.05 + (i / 15) * Math.PI * 0.9, r = 0.55 + (i % 3) * 0.13; const x = H.cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r * 0.9; curls.push([[[x - 3, y], [x, y - 3], [x + 3, y]], 1.2]); }
      return { back: [back], front: [[...outer, ...inner]], backStrands: curls };
    },
    ponytail(H, hs) {
      const v = 6, yb = H.eyeY - 4, hl = H.hl;
      const R = H.contour(v, H.top, yb, 7);
      R[R.length - 1] = P(...R[R.length - 1].slice(0, 2), 1);
      const outer = both(H, R); outer[0] = P(outer[0][0], outer[0][1], 1);
      const inner = [P(H.cx + H.hw(yb) - 4, yb, 1), P(H.cx + H.T - 5, H.tY + 4), P(H.cx + H.T * 0.6, hl + 8), P(H.cx + 3, hl - 2, 1), P(H.cx - H.T * 0.6, hl + 8), P(H.cx - H.T + 5, H.tY + 4), P(H.cx - H.hw(yb) + 4, yb, 1)];
      const tx = H.cx + H.T * 0.7, ty = H.top + 26;
      const tail = [P(tx - 6, ty), P(tx + 14, ty - 6), P(tx + 26, ty + 20), P(H.cx + H.C + 22, 200), P(H.cx + H.C + 16, 246), P(H.cx + H.C + 8, 260, 1), P(H.cx + H.C + 2, 232), P(H.cx + H.C + 6, 190), P(tx + 2, ty + 26)];
      const strands = [[[[H.cx - 2, hl - 1], [H.cx - H.T * 0.5, H.top + 10], [H.cx - H.T * 0.95, H.tY + 4]], 1.2], [[[H.cx + 4, hl - 1], [H.cx + H.T * 0.5, H.top + 10], [H.cx + H.T * 0.9, H.tY]], 1.2]];
      const tailStr = [[[[tx + 14, ty + 10], [H.cx + H.C + 14, 210], [H.cx + H.C + 10, 248]], 1.1]];
      return { back: [tail], front: [[...outer, ...inner]], strands, backStrands: tailStr, tie: [tx + 8, ty + 6] };
    },
    braid(H, hs) {
      const v = 6, yb = H.eyeY + 6, hl = H.hl;
      const R = H.contour(v, H.top, yb, 7);
      R[R.length - 1] = P(...R[R.length - 1].slice(0, 2), 1);
      const outer = both(H, R); outer[0] = P(outer[0][0], outer[0][1], 1);
      const inner = [P(H.cx + H.hw(yb) - 3, yb, 1), P(H.cx + H.hw(H.eyeY - 10) - 6, H.eyeY - 12), P(H.cx + H.T * 0.6, hl + 8), P(H.cx - 6, hl - 2, 1), P(H.cx - H.T * 0.66, hl + 10), P(H.cx - H.hw(H.eyeY - 10) + 6, H.eyeY - 12), P(H.cx - H.hw(yb) + 3, yb, 1)];
      const back = [...M(H)(H.contour(v + 2, H.top, H.eyeY + 24, 8)).reverse(), ...H.contour(v + 2, H.top, H.eyeY + 24, 8).slice(1), P(H.cx, H.eyeY + 40)];
      // braid hangs over the character's left shoulder (viewer right), in front
      const segs = [];
      let x = H.cx + H.C - 2, y = H.eyeY + 34;
      for (let i = 0; i < 6; i++) { const w = 11 - i * 0.6; segs.push({ d: ellD(x + (i % 2 ? 3 : -1), y, w, 8.5), sw: W.mid }); x += 3.2; y += 12.5; }
      const strands = [[[[H.cx - 6, hl - 1], [H.cx - H.T * 0.6, H.top + 10], [H.cx - H.T * 1.0, H.tY + 8]], 1.2], [[[H.cx - 4, hl - 1], [H.cx + H.T * 0.5, H.top + 6], [H.cx + H.T * 1.0, H.tY + 10]], 1.2]];
      return { back: [back], front: [[...outer, ...inner]], strands, extraFront: segs, tie: [x - 1, y - 6] };
    },
    locs(H, hs) {
      const v = 7, yb = H.eyeY - 6, hl = H.hl;
      const R = H.contour(v, H.top, yb, 7, (i) => (i % 2 ? 2 : 0));
      R[R.length - 1] = P(...R[R.length - 1].slice(0, 2), 1);
      const outer = both(H, R); outer[0] = P(outer[0][0], outer[0][1], 1);
      const inner = [P(H.cx + H.hw(yb) - 4, yb, 1), P(H.cx + H.T * 0.7, hl + 8), P(H.cx, hl + 1), P(H.cx - H.T * 0.7, hl + 8), P(H.cx - H.hw(yb) + 4, yb, 1)];
      const locsBack = [], locsFront = [];
      const len = 244 + (hs.length || 0);
      for (let i = 0; i < 7; i++) {
        [1, -1].forEach((sg) => {
          const x0 = H.cx + sg * (H.T * 0.35 + i * 6.5), y0 = H.top + 22 + i * 7;
          const x1 = H.cx + sg * (H.C + 2 + i * 3.2), y1 = len - (i % 3) * 8;
          (i >= 5 ? locsFront : locsBack).push({ d: taperD([[x0, y0], [lerp(x0, x1, 0.6) + sg * 4, lerp(y0, y1, 0.45)], [x1, y1]], 8.5, 7.5, 5.5), sw: W.mid });
        });
      }
      return { back: locsBack, front: [[...outer, ...inner]], extraFront: locsFront, strands: [] };
    },
  };

  // Short hair under a brimmed hat: replace the clipped side blocks with tapered sideburns in front of the ear
  // and a little hair at the back behind the ear.
  const SHORT_UNDER_HAT = ['crop', 'messy', 'slick', 'quiff', 'buzz', 'bun', 'ponytail', 'braid', 'locs'];
  function underHat(H, hs, base, style) {
    if (!hs.hat || ['none', 'hood', 'headscarf', 'beret'].includes(hs.hat) || !SHORT_UNDER_HAT.includes(style) || !hs.brimY) return base;
    const by = hs.brimY, v = style === 'buzz' ? 1.6 : style === 'messy' ? 5.5 : 4.2, ey = H.eyeY;
    const x = (y, d) => H.cx + H.hw(y) + d;
    const tipY = ey + (style === 'buzz' ? 4 : 11);
    const sb = [P(x(by - 10, v), by - 10), P(x(by + 4, v), by + 4), P(x(ey - 12, v * 0.8), ey - 12), P(x(ey + 1, 1.6), ey + 1),
      P(x(tipY - 2, -2.2), tipY, 1), P(x(ey - 1, -6.5), ey - 3), P(x(ey - 15, -9), ey - 17), P(x(by + 2, -11), by + 1), P(x(by - 10, -13), by - 10, 1)];
    const nape = [P(H.cx, by - 12), P(x(by - 8, v + 1), by - 8), P(x(ey - 10, v + 2), ey - 10), P(x(ey + 6, v), ey + 8), P(x(ey + 14, -3), ey + 16), P(H.cx, ey + 22)];
    const napeAll = [...M(H)(nape.slice(1, -1)).reverse(), P(H.cx, by - 12), ...nape.slice(1)];
    const st = [];
    [1, -1].forEach((sg) => { const xx = (y, d) => H.cx + sg * (H.hw(y) + d); st.push([[[xx(by + 6, -3), by + 6], [xx(ey - 8, -3.5), ey - 8], [xx(ey + 2, -2), ey + 3]], 1]); st.push([[[xx(by + 4, -7), by + 4], [xx(ey - 12, -7), ey - 12]], 0.9]); });
    const out = { ...base, front: [sb, M(H)(sb)], strands: st, back: [...(base.back || []), napeAll], wisps: false, part: false, temples: false };
    if (style === 'buzz') out.buzzSides = true;
    return out;
  }

  // ---------------------------------------------------------------- patterns
  function patternDef(ctx, kind, col) {
    const id = ctx.id('pt');
    const c = col || 'rgba(255,248,236,0.55)';
    let body = '';
    if (kind === 'stripes') body = `<pattern id="${id}" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="3" height="9" fill="${c}"/></pattern>`;
    else if (kind === 'pinstripe') body = `<pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="0.9" height="7" fill="${c}"/></pattern>`;
    else if (kind === 'plaid') body = `<pattern id="${id}" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="4" fill="${c}" opacity="0.6"/><rect width="4" height="16" fill="${c}" opacity="0.6"/><rect y="10" width="16" height="1" fill="${c}"/><rect x="10" width="1" height="16" fill="${c}"/></pattern>`;
    else if (kind === 'dots') body = `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.6" fill="${c}"/><circle cx="8" cy="8" r="1.6" fill="${c}"/></pattern>`;
    else if (kind === 'floral') body = `<pattern id="${id}" width="22" height="22" patternUnits="userSpaceOnUse"><g fill="${c}"><circle cx="5" cy="5" r="2.2"/><circle cx="8.5" cy="5" r="2.2"/><circle cx="6.8" cy="2" r="2.2"/><circle cx="6.8" cy="8" r="2.2"/><circle cx="16" cy="15" r="2"/><circle cx="19" cy="17" r="2"/><circle cx="15" cy="18.5" r="2"/></g><circle cx="6.8" cy="5" r="1.2" fill="#E8B83E"/></pattern>`;
    else if (kind === 'tweed') body = `<pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0M-1 1L1 -1M5 7L7 5" stroke="${c}" stroke-width="0.9"/></pattern>`;
    else if (kind === 'knit') body = `<pattern id="${id}" width="6" height="8" patternUnits="userSpaceOnUse"><path d="M0 0L3 4L6 0M0 4L3 8L6 4" fill="none" stroke="${c}" stroke-width="0.8"/></pattern>`;
    else return null;
    ctx.defs.push(body);
    return id;
  }

  // ---------------------------------------------------------------- face parts
  function eyePaths(ew, eh, tilt, o, l, t) {
    const topY = lerp(eh * 1.05, -eh * 1.38, clamp(o, 0, 1.25));
    let c1y = topY + t * 1.6, c2y = topY - t * 0.6;
    const by = lerp(eh * 1.18, -eh * 0.35, clamp(l, 0, 1));
    c1y = Math.min(c1y, by - 0.6); c2y = Math.min(c2y, by - 0.6);
    const top = `M${f(-ew)} 0C${f(-ew * 0.5)} ${f(c1y)} ${f(ew * 0.5)} ${f(c2y)} ${f(ew)} ${f(tilt)}`;
    const bot = `C${f(ew * 0.5)} ${f(by)} ${f(-ew * 0.5)} ${f(by)} ${f(-ew)} 0Z`;
    return { open: top + bot, topPts: [[-ew, 0], [-ew * 0.5 * 0.9, 0.75 * (c1y)], [ew * 0.5 * 0.9, 0.75 * c2y], [ew, tilt]], botPts: [[ew, tilt], [ew * 0.4, by * 0.75], [-ew * 0.4, by * 0.75], [-ew, 0]], closedness: by - Math.min(c1y, c2y) };
  }

  function drawEye(ctx, s, m, ex, side, E, look, kx = 1) {
    // side: -1 = viewer-left eye, +1 = viewer-right eye. Local +x points away from the nose.
    const sh = EYE_SHAPES[s.eyes.shape] || EYE_SHAPES.almond, k = s.eyes.size;
    const ew = sh.w * k, eh = sh.h * k;
    const lid = E.lid;
    const sleepy = s.eyes.sleepy || 0;
    const o = lid.o - sleepy * 0.25 - (s.head.age > 0.6 ? 0.05 : 0);
    const P2 = eyePaths(ew, eh, sh.tilt, o, lid.l, lid.t);
    const sx = side;
    const r = 6.1 * k * (sh.h < 6 ? 0.9 : 1);
    const lx = clamp(look[0] * sx, -ew + r * 0.7, ew - r * 0.7), ly = clamp(look[1] + 0.6, -eh * 0.6, eh * 0.5);
    let g = `<g transform="translate(${f(ex)} ${f(m.eyeY)}) scale(${f(sx * kx)} 1)">`;
    const cid = ctx.clip(P2.open);
    const pr = r * 0.5 * E.pupil;
    g += `<path d="${P2.open}" fill="${WHITE}"/>`;
    g += `<g clip-path="url(#${cid})">`;
    g += `<circle cx="${f(lx)}" cy="${f(ly)}" r="${f(r)}" fill="${s.eyes.color}"/>`;
    g += `<circle cx="${f(lx + 1.4)}" cy="${f(ly + 1.6)}" r="${f(r * 0.72)}" fill="${lightOf(s.eyes.color, 0.22)}" opacity="0.7"/>`;
    g += `<circle cx="${f(lx)}" cy="${f(ly)}" r="${f(r)}" fill="none" stroke="${deepOf(s.eyes.color)}" stroke-width="1.1"/>`;
    g += `<circle cx="${f(lx)}" cy="${f(ly)}" r="${f(pr)}" fill="${INK}"/>`;
    g += `<path d="${P2.open}" fill="#7A5A6A" opacity="0.28" transform="translate(0 ${f(eh * 0.55)})" />`.replace('/>', '/>');
    // lid shadow band
    g += `<path d="M${f(-ew - 2)} ${f(-eh * 3)}L${f(ew + 2)} ${f(-eh * 3)}L${f(ew + 2)} ${f(sh.tilt)}C${f(ew * 0.5)} ${f(P2.topPts[2][1] / 0.75 + 2.6)} ${f(-ew * 0.5)} ${f(P2.topPts[1][1] / 0.75 + 2.6)} ${f(-ew - 2)} 0Z" fill="#8C6A70" opacity="0.32"/>`;
    const hlx = lx + (-0.38 * r) * sx, hly = ly - 0.4 * r;
    g += `<circle cx="${f(hlx)}" cy="${f(hly)}" r="${f(r * 0.3)}" fill="#FFFFFF"/><circle cx="${f(lx + 0.35 * r * sx)}" cy="${f(ly + 0.35 * r)}" r="${f(r * 0.13)}" fill="#FFFFFF"/>`;
    g += `</g>`;
    // lash line (upper lid): heavy ink; lower lid thin
    g += taper(P2.topPts.map((p, i) => (i === 1 || i === 2 ? [p[0], p[1] / 0.75] : p)), 3.4, INK, 1.4, 2.4);
    g += taper([[ew - 0.5, sh.tilt + 0.5], [ew * 0.2, P2.botPts[1][1] / 0.75], [-ew * 0.55, P2.botPts[2][1] / 0.75 * 0.9]], 1.3, INK, 1.0, 0.2, 0.85);
    // crease above lid
    if (o > 0.35) g += taper([[-ew * 0.7, -eh * 1.05 - 1.5], [0, -eh * 1.55 - 2], [ew * 0.9, -eh * 0.9 - 1]], 1.2, INK, 0.2, 0.4, 0.45);
    if (s.eyes.lashes) g += taper([[ew - 0.5, sh.tilt], [ew + 3, sh.tilt - 2], [ew + 5, sh.tilt - 5]], 1.8, INK, 2, 0.3) + taper([[ew - 3, sh.tilt - 2.5], [ew, sh.tilt - 5], [ew + 1, sh.tilt - 8]], 1.4, INK, 1.6, 0.3);
    if (s.eyes.bags || s.head.age > 0.45) g += taper([[-ew * 0.6, eh * 1.25 + 2], [0, eh * 1.7 + 2.5], [ew * 0.8, eh * 1.15 + 2]], 1.1, INK, 0.2, 0.2, 0.45);
    g += '</g>';
    const gx = clamp(hlx, -ew * 0.7, ew * 0.7), gy = clamp(hly, -eh * 0.6, eh * 0.5);
    return { svg: g, ew, eh, glint: [ex + gx * sx * kx, m.eyeY + gy, r * 0.3 * Math.min(1, kx + 0.15)] };
  }

  function drawBrow(s, m, ex, side, b, col, ew, eh, kx = 1) {
    const th = s.brows.thick;
    const by = -eh - 9.5 + (s.brows.y || 0);
    const inner = [-ew - 1.5, by + 1 + b.in], mid = [ew * 0.15, by - 3.5 - b.arch * 2.4 + (b.in + b.out) * 0.45], outer = [ew + 4, by + 2.5 + b.out];
    let g = `<g transform="translate(${f(ex)} ${f(m.eyeY)}) scale(${f(side * kx)} 1)">`;
    const d = taperD([inner, mid, outer], 5.2 * th, 4.2 * th, 1.4);
    if (lum(col) > 0.5) g += `<path d="${d}" fill="${col}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
    else g += `<path d="${d}" fill="${col}"/>`;
    if (s.brows.bushy) {
      for (let i = 0; i < 4; i++) { const t = 0.15 + i * 0.22; const x = lerp(inner[0], outer[0], t), y = lerp(inner[1], outer[1], t) - Math.sin(t * Math.PI) * (3.5 + b.arch * 2.4); g += taper([[x, y + 1], [x + 3, y - 3], [x + 6, y - 4]], 1.6 * th, col, 1.6, 0.3); }
    }
    return g + '</g>';
  }

  function drawNose(ctx, s, m, skin, skinSh, TM) {
    const N = NOSES[s.head.nose] || NOSES.button, k = s.head.noseSize || 1;
    const cx = m.cx + 1, top = m.eyeY + 3, tipY = m.noseY;
    const tr = N.tip * k, wing = N.wing * k, dr = N.droop * k;
    const a = TM.a, pr = a > 0.04 ? TM.sg : 1;          // pr: the profile / bridge side (the far side when turned)
    const U = (u) => cx + pr * u;                        // mirror the asymmetric parts to the far side
    // depth grows down the bridge; the tip sticks out most
    const dep = (y) => lerp(2, 9 + 5 * N.len * k, smooth(top, tipY + 2, y));
    return withWarp(a ? (x, y) => TM.S(x, y, dep(y)) : null, () => {
      let g = '';
      const kx = (u) => TM.kx(u);
      // shade on the far flank of the bridge; a turned nose shows its side plane, so the shade widens
      // shade on the right flank (away from the upper-left light) whichever way the head turns; turned left
      // (t < 0) that flank is the visible side plane of the nose, so it widens
      const sw = TM.t < 0 ? 1 + a * 0.8 : 1 - a * 0.3;
      g += `<path d="${crPath([[cx + 2, top + 4], [cx + (5 + N.bridge * k) * sw, (top + tipY) / 2], [cx + tr + 1.5 + (TM.t < 0 ? a * 3 : 0), tipY - 2], [cx + 2 - (TM.t < 0 ? 0 : a), tipY - tr * 0.6]], true)}" fill="${skinSh}" opacity="0.9"/>`;
      // tip blob
      const tipD = crPath([[cx - tr * 0.95, tipY - tr * 0.35], [cx - tr * 0.2, tipY - tr * 1.05], [cx + tr * 0.95, tipY - tr * 0.5], [cx + tr * 0.85, tipY + tr * 0.45 + dr * 0.4], [cx + 1, tipY + tr * 0.8 + dr], [cx - tr * 0.7, tipY + tr * 0.55 + dr * 0.4]], true);
      g += ctx.lit(tipD, { fill: skin, shade: skinSh, off: [2.6, 2.2], stroke: false, sil: false, rim: false });
      // nostril wings + underside line (the far wing tucks behind the tip when turned)
      const fw = 1 - 0.5 * a;
      const bottom = [[U(-wing), tipY - 3], [U(-wing - 1), tipY + 3], [U(-wing * 0.45), tipY + 5.5 + dr * 0.3], [cx + 1, tipY + tr * 0.8 + dr + 0.5], [U(wing * 0.5 * fw), tipY + 5.5 + dr * 0.3], [U((wing + 1) * fw), tipY + 2], [U((wing - 0.5) * fw), tipY - 3.5]];
      g += taper(bottom, 2.5, INK, 0.3, 0.4);
      // bridge / profile line on the far side. Turned, it runs up toward the brow so the nose profile reads.
      const bl = [[U(3 + a * 2), top + 6 - a * 10], [U(5.5 + N.bridge * k + a * 2.5), (top + tipY) / 2 + 2], [U(tr * 0.9 + a * 2.5), tipY - tr * 0.45]];
      g += taper(bl, 1.9 + a * 0.5, INK, 0.2, 0.9);
      if (a > 0.15) g += taper([[U(tr * 0.9 + a * 2.5), tipY - tr * 0.45], [U(tr * 1.05 + a * 2), tipY + tr * 0.1], [U(tr * 0.7), tipY + tr * 0.6 + dr * 0.6]], 1.8, INK, 0.9, 0.3, Math.min(1, a * 2));
      // nostrils
      [[-1, 1 + 0.1 * a], [1, fw]].forEach(([sd, kk]) => {
        const u = pr * sd * wing * (sd < 0 ? 0.42 : 0.45) * kk, x0 = cx + u, y0 = tipY + 3.4 + dr * 0.25;
        if (kk < 0.62 && sd > 0) return;
        const xx = X(x0, y0), rx = 2.6 * k * (a ? kx(u + cx - m.cx) * (pr * sd === TM.sg ? 0.8 : 1) : 1);
        g += `<ellipse cx="${f(xx)}" cy="${f(y0)}" rx="${f(rx)}" ry="1.4" fill="${deepOf(skinSh)}" transform="rotate(${-14 * pr * sd * -1} ${f(xx)} ${f(tipY + 3.4)})"/>`;
      });
      // highlight
      g += `<ellipse cx="${f(X(cx - tr * 0.35, tipY - tr * 0.45))}" cy="${f(tipY - tr * 0.45)}" rx="${f(tr * 0.32)}" ry="${f(tr * 0.22)}" fill="#FFF4E8" opacity="0.6"/>`;
      return g;
    });
  }

  function drawMouth(ctx, s, m, kind, skinSh, look) {
    const w = 14.5 * s.mouth.width, cx = m.cx + 1, y = m.mouthY;
    const lipC = s.mouth.lipColor || mix(skinSh, '#B84A56', 0.3);
    const full = s.mouth.lips === 'full';
    let g = '';
    const lowerLip = (x0, x1, yy, h) => (full ? `<path d="${wD(`M${f(x0)} ${f(yy)}C${f(x0 + 3)} ${f(yy + h)} ${f(x1 - 3)} ${f(yy + h)} ${f(x1)} ${f(yy)}Z`)}" fill="${lipC}"/>` : '') + taper([[x0 + 4, yy + h * 0.9 + 1.5], [(x0 + x1) / 2, yy + h + 2], [x1 - 4, yy + h * 0.9 + 1.5]], full ? 1.4 : 1.6, INK, 0.2, 0.2, full ? 0.55 : 0.5);
    const teethWithClip = (d, ty1, ty2, extra = '') => {
      const id = ctx.id('mc');
      d = wD(d);
      return `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="${MOUTH_DARK}"/><g clip-path="url(#${id})">${extra}<path d="${wD(`M${f(cx - w - 6)} ${f(ty1 - 10)}H${f(cx + w + 6)}V${f(ty2)}Q${f(cx)} ${f(ty2 + 2)} ${f(cx - w - 6)} ${f(ty2)}Z`)}" fill="#FFFDF5"/>${s.mouth.goldTooth ? `<rect x="${f(X(f(cx + w * 0.3), f(ty1 - 8)))}" y="${f(ty1 - 8)}" width="5" height="${f(ty2 - ty1 + 8)}" fill="#E8B83E"/><rect x="${f(X(f(cx + w * 0.3 + 1), f(ty1 - 6)))}" y="${f(ty1 - 6)}" width="1.4" height="${f(ty2 - ty1 + 4)}" fill="#FFF2B0"/>` : ''}${s.mouth.braces ? `<path d="${wD(`M${f(cx - w)} ${f(ty2 - 2.5)}H${f(cx + w)}`)}" stroke="#9AA4AE" stroke-width="1.6"/>` : ''}</g><path d="${d}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`;
    };
    if (kind === 'neutral') {
      if (full) g += `<path d="${wD(`M${f(cx - w * 0.75)} ${f(y)}Q${f(cx - 4)} ${f(y - 5)} ${f(cx)} ${f(y - 2.6)}Q${f(cx + 4)} ${f(y - 5)} ${f(cx + w * 0.75)} ${f(y)}Z`)}" fill="${lipC}" opacity="0.8"/>`;
      g += lowerLip(cx - w * 0.7, cx + w * 0.7, y + 1, 5.5);
      g += taper([[cx - w, y + 0.5], [cx - 3, y + 2.3], [cx + w, y - 0.5]], 2.8, INK, 1.4, 1.2);
    } else if (kind === 'smile') {
      const d = `M${f(cx - w - 3)} ${f(y - 3)}C${f(cx - w * 0.4)} ${f(y + 1.5)} ${f(cx + w * 0.4)} ${f(y + 1.5)} ${f(cx + w + 3)} ${f(y - 3)}C${f(cx + w * 0.75)} ${f(y + 16)} ${f(cx - w * 0.75)} ${f(y + 16)} ${f(cx - w - 3)} ${f(y - 3)}Z`;
      g += teethWithClip(d, y, y + 4.2, `<ellipse cx="${f(X(f(cx + 1), f(y + 13)))}" cy="${f(y + 13)}" rx="${f(w * 0.6)}" ry="5" fill="${TONGUE}"/>`);
      g += taper([[cx - w - 6, y - 6], [cx - w - 3, y - 3], [cx - w - 3.5, y + 1]], 1.6, INK, 0.3, 0.3);
      g += taper([[cx + w + 6, y - 6], [cx + w + 3, y - 3], [cx + w + 3.5, y + 1]], 1.6, INK, 0.3, 0.3);
      g += taper([[cx - 6, y + 17], [cx, y + 18.2], [cx + 6, y + 17]], 1.5, INK, 0.2, 0.2, 0.5);
    } else if (kind === 'grimace') {
      const d = `M${f(cx - w - 1)} ${f(y - 2)}Q${f(cx - w * 0.5)} ${f(y - 5)} ${f(cx)} ${f(y - 3)}Q${f(cx + w * 0.5)} ${f(y - 1)} ${f(cx + w + 1)} ${f(y - 3)}L${f(cx + w + 2)} ${f(y + 4)}Q${f(cx + w * 0.4)} ${f(y + 8)} ${f(cx)} ${f(y + 6)}Q${f(cx - w * 0.5)} ${f(y + 5)} ${f(cx - w - 2)} ${f(y + 6)}Z`;
      let extra = '';
      [-0.6, -0.2, 0.2, 0.6].forEach((t) => { extra += `<path d="${wD(`M${f(cx + t * w)} ${f(y - 6)}V${f(y + 9)}`)}" stroke="${INK}" stroke-width="1"/>`; });
      g += teethWithClip(d, y + 1.2, y + 12, extra).replace(`<path d="${wD(`M${f(cx - w - 6)}`, `<path d=`)}"M${f(cx - w - 6)}`);
      g += `<path d="${wD(`M${f(cx - w)} ${f(y + 1.4)}Q${f(cx)} ${f(y + 2.6)} ${f(cx + w)} ${f(y + 0.6)}`)}" fill="none" stroke="${INK}" stroke-width="1.1"/>`;
      g += taper([[cx - 5, y + 11], [cx, y + 12], [cx + 5, y + 11]], 1.4, INK, 0.2, 0.2, 0.5);
    } else if (kind === 'frown') {
      g += lowerLip(cx - w * 0.6, cx + w * 0.6, y + 1, 4);
      g += taper([[cx - w, y + 3.5], [cx - w * 0.3, y - 1.2], [cx + w * 0.4, y - 1], [cx + w, y + 3]], 2.9, INK, 1.3, 1.3);
      g += taper([[cx - w - 1, y + 3], [cx - w - 2, y + 7]], 1.4, INK, 1.2, 0.2, 0.7) + taper([[cx + w + 1, y + 2.5], [cx + w + 2, y + 6.5]], 1.4, INK, 1.2, 0.2, 0.7);
      g += taper([[cx - 6, y + 12], [cx, y + 9.5], [cx + 6, y + 12]], 1.4, INK, 0.2, 0.2, 0.55);
    } else if (kind === 'smirk') {
      g += lowerLip(cx - w * 0.5, cx + w * 0.8, y + 1, 4.5);
      g += taper([[cx - w * 0.85, y + 1], [cx, y + 3], [cx + w * 0.75, y - 1.5], [cx + w + 3, y - 6]], 2.8, INK, 1.2, 1.2);
      g += taper([[cx + w + 4, y - 9], [cx + w + 5, y - 5], [cx + w + 3, y - 1]], 1.4, INK, 0.2, 0.2, 0.8);
    } else if (kind === 'o') {
      const d = ellD(cx, y + 4, 6.5 * s.mouth.width, 8.5);
      g += `<path d="${d}" fill="${MOUTH_DARK}" stroke="${INK}" stroke-width="2.4"/><ellipse cx="${f(X(f(cx + 0.5), f(y + 9.5)))}" cy="${f(y + 9.5)}" rx="4" ry="2.6" fill="${TONGUE}"/>`;
      g += `<path d="${wD(`M${f(cx - 4.4)} ${f(y - 1.6)}Q${f(cx)} ${f(y - 3)} ${f(cx + 4.4)} ${f(y - 1.6)}L${f(cx + 3.6)} ${f(y + 0.4)}Q${f(cx)} ${f(y - 0.6)} ${f(cx - 3.6)} ${f(y + 0.4)}Z`)}" fill="#FFFDF5"/>`;
      g += taper([[cx - 5, y + 16], [cx, y + 17.4], [cx + 5, y + 16]], 1.4, INK, 0.2, 0.2, 0.5);
    } else if (kind === 'side') {
      const o = look < 0 ? -1 : 1, sx = cx + o * 5;
      g += lowerLip(sx - w * 0.5, sx + w * 0.5, y + 1.5, 4);
      g += taper([[sx - o * w * 0.55, y + 1], [sx - o * w * 0.1, y + 2.2], [sx + o * w * 0.3, y - 0.4], [sx + o * w * 0.75, y + 1.8]], 2.7, INK, 1.2, 1.3);
      g += taper([[sx + o * (w * 0.75 + 1), y + 0.5], [sx + o * (w * 0.75 + 3), y + 4]], 1.3, INK, 1, 0.2, 0.7);
    }
    return g;
  }

  // facial hair ---------------------------------------------------------------
  function beardShape(m, kind, v) {
    const cx = m.cx, y0 = m.eyeY + 20, my = m.mouthY;
    if (kind === 'goatee') {
      return crPath([[cx - 12, my - 6], [cx - 15, my + 6], [cx - 9, m.chinY + 4 + v], [cx, m.chinY + 8 + v], [cx + 9, m.chinY + 4 + v], [cx + 15, my + 6], [cx + 12, my - 6], [cx + 8, my + 8], [cx, my + 9.5], [cx - 8, my + 8]], true);
    }
    const ext = kind === 'full' ? 9 : 4;
    const R = [];
    for (let y = y0; y <= m.chinY - 3; y += 7) R.push([cx + m.hw(y) + (kind === 'full' ? 3 : 1), y + (y > m.chinY - 30 ? ext * ((y - (m.chinY - 30)) / 30) : 0)]);
    R.push([cx + m.Ch + ext * 0.7, m.chinY + ext * 0.7], [cx, m.chinY + ext + 2]);
    const outerR = R;
    const inner = [[cx + m.hw(y0) - 7, y0, 1], [cx + m.C - 12, m.noseY + 4], [cx + 18, my - 4], [cx + 10, m.noseY + 7], [cx, m.noseY + 8], [cx - 10, m.noseY + 7], [cx - 18, my - 4], [cx - m.C + 12, m.noseY + 4], [cx - m.hw(y0) + 7, y0, 1]];
    const L = mirX(cx)(outerR.slice(0, -1)).reverse();
    return crPath([...outerR.map((p, i) => (i === 0 ? [p[0], p[1], 1] : p)), ...L.map((p, i, a) => (i === a.length - 1 ? [p[0], p[1], 1] : p)), ...inner.slice().reverse()].reverse(), true);
  }
  function mustacheShape(m, kind) {
    const cx = m.cx + 1, ny = m.noseY + 5, my = m.mouthY;
    if (kind === 'pencil') return taperD([[cx - 13, my - 3], [cx - 5, my - 6], [cx, my - 5], [cx + 5, my - 6], [cx + 13, my - 3]], 2.6, 0.6, 0.6);
    if (kind === 'walrus') return crPath([[cx, ny - 1], [cx + 12, ny - 2], [cx + 21, my - 2], [cx + 20, my + 8, 1], [cx + 14, my + 3], [cx + 6, my + 5], [cx, my + 2], [cx - 6, my + 5], [cx - 14, my + 3], [cx - 20, my + 8, 1], [cx - 21, my - 2], [cx - 12, ny - 2]], true);
    if (kind === 'handlebar') return crPath([[cx, ny], [cx + 10, ny - 1], [cx + 19, my - 4], [cx + 25, my - 11], [cx + 23, my - 14, 1], [cx + 22, my - 7], [cx + 15, my - 1], [cx + 5, my - 2], [cx, my - 4], [cx - 5, my - 2], [cx - 15, my - 1], [cx - 22, my - 7], [cx - 23, my - 14, 1], [cx - 25, my - 11], [cx - 19, my - 4], [cx - 10, ny - 1]], true);
    return crPath([[cx, ny], [cx + 10, ny - 1.5], [cx + 17, my - 2], [cx + 18, my + 2, 1], [cx + 9, my - 1], [cx, my - 3], [cx - 9, my - 1], [cx - 18, my + 2, 1], [cx - 17, my - 2], [cx - 10, ny - 1.5]], true);
  }

  // ---------------------------------------------------------------- hands & items
  // Cartoon hands: four fingers + thumb, each a tapered tube with knuckle creases and (where the back of the
  // finger shows) a fingernail. Everything is in hand-local units (wrist at 0,0) and placed with a transform.
  // Size and shape come from build, age and pose.handStyle: chunky (heavy), slender, knobbly (elderly).
  function handMetrics(s, skin, ss) {
    const age = s.head.age || 0;
    let style = s.pose.handStyle || 'auto';
    if (style === 'auto') style = age > 0.6 ? 'knobbly' : s.build === 'heavy' ? 'chunky' : s.build === 'slim' && s.eyes.lashes ? 'slender' : 'normal';
    const size = ({ slim: 0.97, average: 1, broad: 1.06, heavy: 1.1 }[s.build] || 1) * (s.pose.handSize || 1);
    const [kw, kl, knob, kp] = { normal: [1, 1, 0, 1], chunky: [1.3, 0.86, 0, 1.12], slender: [0.82, 1.12, 0, 0.93], knobbly: [0.92, 1.03, 1, 0.97] }[style] || [1, 1, 0, 1];
    const nail = mix(skin, '#F6DCD2', lum(skin) < 0.45 ? 0.55 : 0.5);
    return { style, size, fw: 8.8 * size * kw, fl: 27.5 * size * kl, pw: 32.5 * size * kp, knob, skin, ss, nail, nailSh: mix(nail, ss, 0.45), metal: s.acc.metal, gem: s.acc.gem, rings: s.acc.rings || 0 };
  }
  const v2 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1]], add: (a, b) => [a[0] + b[0], a[1] + b[1]], mul: (a, k) => [a[0] * k, a[1] * k], len: (a) => Math.hypot(a[0], a[1]), norm: (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; } };
  // closed outline of a tapered finger through joint points (base -> tip), rounded tip, flat base
  function fingerOutline(pts, w0, w1, knob) {
    const s = sampleCR(pts, false, 8), n = s.length, segs = pts.length - 1;
    const L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = s[Math.max(0, i - 1)], b = s[Math.min(n - 1, i + 1)];
      const [tx, ty] = v2.norm([b[0] - a[0], b[1] - a[1]]);
      const t = i / (n - 1);
      let w = lerp(w0, w1, Math.pow(t, 1.4)) / 2;
      if (knob) for (let j = 1; j < segs; j++) w *= 1 + knob * 0.13 * Math.exp(-(((t - j / segs) * segs * 2.6) ** 2));
      L.push([s[i][0] - ty * w, s[i][1] + tx * w]); R.push([s[i][0] + ty * w, s[i][1] - tx * w]);
    }
    const e = s[n - 1], p = s[n - 2], [tx, ty] = v2.norm([e[0] - p[0], e[1] - p[1]]), r = w1 / 2;
    const cap = [];
    for (let k = 1; k < 6; k++) { const an = (k / 6) * Math.PI; const nx = -ty, ny = tx; cap.push([e[0] + (nx * Math.cos(an) + tx * Math.sin(an)) * r * 1.02, e[1] + (ny * Math.cos(an) + ty * Math.sin(an)) * r * 1.02]); }
    const out = [P(L[0][0], L[0][1], 1), ...L.slice(1, -1), L[n - 1], ...cap, R[n - 1], ...R.slice(1, -1).reverse(), P(R[0][0], R[0][1], 1)];
    return { pts: out, samples: s };
  }
  // point + tangent at fraction t of the finger polyline
  function along(samples, t) {
    const n = samples.length, i = clamp(Math.round(t * (n - 1)), 1, n - 2);
    const a = samples[i - 1], b = samples[i + 1];
    return { p: [samples[i][0], samples[i][1]], d: v2.norm([b[0] - a[0], b[1] - a[1]]) };
  }
  // o: { w, tip (tip width ratio), nail: 'top'|'side'|false, crease: 'back'|'palm'|false, ring: bool, sw }
  function finger(ctx, H, pts, o = {}) {
    const w = o.w || H.fw, w1 = w * (o.tip || 0.86);
    const { pts: outl, samples } = fingerOutline(pts, w, w1, H.knob);
    // the base is left open (no ink across it) so the finger grows out of whatever it sits on
    let g = ctx.lit(crPath(outl, true), { fill: H.skin, shade: H.ss, off: o.off || [1.6, 1.3], stroke: false });
    g += `<path d="${crPath(outl, false)}" fill="none" stroke="${INK}" stroke-width="${o.sw || W.mid}" stroke-linejoin="round" stroke-linecap="round"/>`;
    const segs = pts.length - 1;
    // knuckle creases at the joints
    if (o.crease) for (let j = 1; j < segs; j++) {
      const { p, d } = along(samples, j / segs + (o.crease === 'back' ? 0.02 : 0)), nx = -d[1], ny = d[0], hw = w * 0.3;
      if (o.crease === 'back') {
        g += taper([[p[0] - nx * hw - d[0] * 0.8, p[1] - ny * hw - d[1] * 0.8], [p[0] + d[0] * 0.7, p[1] + d[1] * 0.7], [p[0] + nx * hw - d[0] * 0.8, p[1] + ny * hw - d[1] * 0.8]], 1.0, INK, 0.2, 0.2, 0.55);
        if (H.knob) g += taper([[p[0] - nx * hw * 0.7 + d[0] * 2, p[1] - ny * hw * 0.7 + d[1] * 2], [p[0] + d[0] * 3, p[1] + d[1] * 3], [p[0] + nx * hw * 0.7 + d[0] * 2, p[1] + ny * hw * 0.7 + d[1] * 2]], 0.8, INK, 0.2, 0.2, 0.4);
      } else g += taper([[p[0] - nx * hw * 1.1, p[1] - ny * hw * 1.1], [p[0] + d[0] * 0.5, p[1] + d[1] * 0.5], [p[0] + nx * hw * 1.1, p[1] + ny * hw * 1.1]], 0.9, INK, 0.2, 0.2, 0.5);
    }
    // ring on the base segment
    if (o.ring) {
      const { p, d } = along(samples, o.ringT || 0.24), nx = -d[1], ny = d[0], hw = w * 0.5 + 0.9, bw = 1.6;
      const q = (u, v) => [p[0] + nx * u + d[0] * v, p[1] + ny * u + d[1] * v];
      const band = [q(-hw, -bw), q(0, -bw + 1.1), q(hw, -bw), P(...q(hw, bw), 1), q(0, bw + 1.1), P(...q(-hw, bw), 1)];
      band[0] = P(...band[0], 1); band[2] = P(...band[2], 1);
      g += `<path d="${crPath(band, true)}" fill="${H.metal}" stroke="${INK}" stroke-width="1"/>`;
      g += `<path d="M${f(q(-hw * 0.6, -0.2)[0])} ${f(q(-hw * 0.6, -0.2)[1])}L${f(q(hw * 0.1, 0.4)[0])} ${f(q(hw * 0.1, 0.4)[1])}" stroke="${lightOf(H.metal, 0.6)}" stroke-width="0.8" stroke-linecap="round"/>`;
      if (o.ring === 'gem') { const c = q(0, 0.6); g += `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="2" fill="${H.gem}" stroke="${INK}" stroke-width="0.8"/><circle cx="${f(c[0] - 0.6)}" cy="${f(c[1] - 0.6)}" r="0.6" fill="#FFFFFF"/>`; }
    }
    // fingernail near the tip
    if (o.nail) {
      const { p, d } = along(samples, 1), nx = -d[1], ny = d[0];
      const side = o.nail === 'side' ? (o.nailSide || 1) : 0;
      const c = [p[0] - d[0] * w1 * 0.36 + nx * side * w1 * 0.22, p[1] - d[1] * w1 * 0.36 + ny * side * w1 * 0.22];
      const hl = w1 * 0.36, hw = w1 * (side ? 0.2 : 0.31);
      const q = (u, v) => [c[0] + nx * u + d[0] * v, c[1] + ny * u + d[1] * v];
      const nailP = [P(...q(-hw, -hl), 1), q(-hw * 1.05, hl * 0.35), q(-hw * 0.6, hl * 0.95), q(0, hl * 1.08), q(hw * 0.6, hl * 0.95), q(hw * 1.05, hl * 0.35), P(...q(hw, -hl), 1), q(0, -hl * 0.8)];
      g += `<path d="${crPath(nailP, true)}" fill="${H.nail}" stroke="${INK}" stroke-width="0.85" stroke-linejoin="round"/>`;
      g += `<path d="M${f(q(-hw * 0.5, -hl * 0.3)[0])} ${f(q(-hw * 0.5, -hl * 0.3)[1])}L${f(q(-hw * 0.4, hl * 0.5)[0])} ${f(q(-hw * 0.4, hl * 0.5)[1])}" stroke="#FFFFFF" stroke-width="0.8" stroke-linecap="round" opacity="0.8"/>`;
    }
    return g;
  }
  // a finger as joint list: start point, direction angle (deg, 0 = up, + = clockwise), length, curl per joint (deg)
  function chain(x, y, ang, len, curl = 0, parts = [0.44, 0.31, 0.25]) {
    const pts = [[x, y]]; let a = ang, px = x, py = y;
    parts.forEach((k, i) => { if (i) a += curl; const r = ((a - 90) * Math.PI) / 180; px += Math.cos(r) * len * k; py += Math.sin(r) * len * k; pts.push([px, py]); });
    return pts;
  }
  const palm = (ctx, H, pts, o = {}) => ctx.lit(crPath(pts, true), { fill: o.fill || H.skin, shade: H.ss, off: o.off || [4, 3], sw: W.mid, extra: o.extra || '' });
  // back-of-hand detail: knuckle bumps and (knobbly) tendons
  function backDetail(H, knuckles, wrist) {
    let g = '';
    knuckles.forEach(([x, y]) => { g += taper([[x - 2.4, y + 1.2], [x, y - 0.6], [x + 2.4, y + 1.2]], 1, INK, 0.2, 0.2, 0.5); });
    if (H.knob) knuckles.slice(0, 3).forEach(([x, y], i) => { g += taper([[lerp(x, wrist[0], 0.18), lerp(y, wrist[1], 0.18)], [lerp(x, wrist[0], 0.4), lerp(y, wrist[1], 0.4) + 0.5], [lerp(x, wrist[0], 0.6), lerp(y, wrist[1], 0.6)]], 0.9, INK, 0.2, 0.2, 0.28); });
    return g;
  }
  // rings: slot list in order of preference -> { 'A2': 'gem', 'B2': true ... }
  function ringSlots(H, order) { const out = {}; order.slice(0, H.rings).forEach((k, i) => { out[k] = i === 0 ? 'gem' : true; }); return out; }

  // Open hand, palm to the viewer, fingers up and spread (a wave). Thumb toward -x.
  function handWave(ctx, H) {
    const pw = H.pw, fw = H.fw, fl = H.fl, ww = pw * 0.34;
    const rs = ringSlots(H, ['A2', 'A1', 'A3']);
    let g = '';
    const spread = [-13, -3, 7, 18], lens = [0.92, 1, 0.95, 0.76], wid = [1, 1.03, 0.97, 0.85];
    for (let i = 3; i >= 0; i--) {
      const x = (-0.36 + 0.245 * i) * pw, y = -pw * (0.86 + (i === 1 || i === 2 ? 0.05 : 0));
      g += finger(ctx, H, chain(x, y + 3, spread[i], fl * lens[i] + 3, -5), { w: fw * wid[i], crease: 'palm', ring: rs['A' + i], ringT: 0.4 });
    }
    g += finger(ctx, H, [[-pw * 0.3, -pw * 0.22], [-pw * 0.66, -pw * 0.5], [-pw * 0.9, -pw * 0.76], [-pw * 1.0, -pw * 0.98]], { w: fw * 1.16, tip: 0.84, crease: 'palm' });
    const pp = [P(-ww, 2, 1), P(-pw * 0.52, -pw * 0.36), P(-pw * 0.5, -pw * 0.82), P(-pw * 0.2, -pw * 0.97), P(pw * 0.22, -pw * 0.98), P(pw * 0.5, -pw * 0.86), P(pw * 0.5, -pw * 0.4), P(ww, 2, 1)];
    g += palm(ctx, H, pp, { extra: taper([[-pw * 0.18, -pw * 0.8], [-pw * 0.32, -pw * 0.45], [-pw * 0.14, -pw * 0.08]], 1.2, INK, 0.2, 0.2, 0.45) + taper([[pw * 0.46, -pw * 0.66], [pw * 0.1, -pw * 0.72], [-pw * 0.14, -pw * 0.62]], 1.1, INK, 0.2, 0.2, 0.4) });
    // finger bases shade where they meet the palm
    return g;
  }
  // Fist seen from the finger side: four curled fingers stacked as rolls, tips (with nails) tucked toward the
  // thumb side, thumb wrapped over the top. point=true extends the index finger upward.
  function handFist(ctx, H, o = {}) {
    const pw = H.pw, fw = H.fw;
    const rs = ringSlots(H, ['A2', 'A1', 'A3']);
    let g = '';
    // heel of the hand behind the rolls
    g += palm(ctx, H, [P(-pw * 0.32, 2, 1), P(-pw * 0.5, -pw * 0.4), P(-pw * 0.4, -pw * 0.92), P(pw * 0.2, -pw * 1.0), P(pw * 0.55, -pw * 0.72), P(pw * 0.5, -pw * 0.2), P(pw * 0.32, 2, 1)]);
    if (o.item) g += o.item;
    const rows = [-0.8, -0.58, -0.36, -0.15];
    for (let i = 3; i >= (o.point ? 1 : 0); i--) {
      const y = rows[i] * pw, x0 = pw * (0.5 - (i === 3 ? 0.05 : 0)), x1 = -pw * (0.16 - i * 0.04);
      g += finger(ctx, H, [[x0, y + 1], [lerp(x0, x1, 0.55), y - 1.2], [x1, y + 0.6]], { w: fw * (i === 3 ? 0.86 : 1), tip: 0.9, nail: 'top', crease: 'back', ring: rs['A' + i], off: [1.4, 2] });
    }
    if (o.point) g += finger(ctx, H, [[pw * 0.3, -pw * 0.78], [pw * 0.12, -pw * 1.12], [-pw * 0.02, -pw * 1.48], [-pw * 0.1, -pw * 1.8]], { w: fw, tip: 0.86, nail: 'side', nailSide: -1, crease: 'palm', ring: rs.A0 });
    // thumb over the top roll
    g += finger(ctx, H, [[-pw * 0.5, -pw * 0.3], [-pw * 0.48, -pw * 0.7], [-pw * 0.22, -pw * 0.93], [pw * 0.1, -pw * 0.96]], { w: fw * 1.15, tip: 0.86, nail: 'top', crease: 'back' });
    return g;
  }
  // Hands clasped with the fingers interlaced, kept simple: two hand backs, one shared mass of folded fingers
  // in the middle, three fingertips (nails up) curling over the far hand on each side, and both thumbs on top.
  function handsClasped(ctx, H) {
    const pw = H.pw, fw = H.fw;
    const rs = ringSlots(H, ['A1', 'B1', 'A0']);
    let g = '';
    const pitch = fw * 1.18, top = -pitch * 1.75, bot = top + pitch * 3.3;
    [-1, 1].forEach((sd) => {
      const M = (pts) => pts.map((p) => (p.length > 2 ? [p[0] * sd, p[1], p[2]] : [p[0] * sd, p[1]]));
      g += palm(ctx, H, M([P(-pw * 1.25, top + 3, 1), P(-pw * 0.95, top - 2), P(-pw * 0.55, top - 4), P(-pw * 0.3, top + pitch * 0.5), P(-pw * 0.28, top + pitch * 2), P(-pw * 0.36, bot + 2), P(-pw * 0.66, bot + 6), P(-pw * 1.02, bot + 3), P(-pw * 1.25, top + pitch * 3.1, 1)]),
        { extra: backDetail(H, M([[-pw * 0.42, top + pitch * 0.4], [-pw * 0.42, top + pitch * 1.5]]), M([[-pw * 0.9, top + pitch * 1.8]])[0]) });
    });
    // the folded fingers read as one rounded block with two soft grooves
    const mass = [P(-pw * 0.5, top + 1), P(0, top - 3), P(pw * 0.5, top + 1), P(pw * 0.56, top + pitch * 1.6), P(pw * 0.46, bot + 3), P(0, bot + 6), P(-pw * 0.46, bot + 3), P(-pw * 0.56, top + pitch * 1.6)];
    const groove = (y, dir) => taper([[-dir * pw * 0.36, y], [0, y + 1.4], [dir * pw * 0.32, y + 0.4]], 1.3, INK, 0.2, 0.2, 0.55);
    g += palm(ctx, H, mass, { off: [3, 4], extra: groove(top + pitch * 1.05, 1) + groove(top + pitch * 2.15, -1) });
    // fingertips: A's (from the left) curl down over B's back on the right, B's over A's on the left
    [[1, 'A', 0], [-1, 'B', 0.5]].forEach(([dir, key, off]) => {
      for (let i = 0; i < 3; i++) {
        const y = top + (i + off) * pitch + 1, x0 = dir * pw * 0.38, x1 = dir * pw * (0.68 - i * 0.03);
        g += finger(ctx, H, [[x0, y], [lerp(x0, x1, 0.6), y - 1.2], [x1, y + 6]], { w: fw * (i === 2 ? 1 : 1.12), tip: 0.94, nail: 'top', off: [1.4, 2], ring: rs[key + i], ringT: 0.3 });
      }
    });
    // thumbs side by side on top, right over left
    g += finger(ctx, H, [[-pw * 0.84, top + 1], [-pw * 0.52, top - pitch * 0.55], [-pw * 0.22, top - pitch * 0.8], [pw * 0.04, top - pitch * 0.85]], { w: fw * 1.2, tip: 0.86, nail: 'top' });
    g += finger(ctx, H, [[pw * 0.84, top + 2], [pw * 0.52, top - pitch * 0.4], [pw * 0.22, top - pitch * 0.62], [-pw * 0.02, top - pitch * 0.6]], { w: fw * 1.2, tip: 0.86, nail: 'top', crease: 'back' });
    return g;
  }
  // One hand lying flat (back up), pointing toward +x: fingers side by side, nails showing, thumb behind.
  function handFlat(ctx, H, key, rs, o = {}) {
    const pw = H.pw, fw = H.fw, fl = H.fl;
    let g = '';
    g += finger(ctx, H, [[-pw * 0.2, -pw * 0.38], [pw * 0.1, -pw * 0.56], [pw * 0.36, -pw * 0.6]], { w: fw * 1.12, tip: 0.86, nail: 'top', crease: 'back' });
    g += palm(ctx, H, [P(-pw * 0.62, -pw * 0.3, 1), P(-pw * 0.3, -pw * 0.44), P(pw * 0.12, -pw * 0.4), P(pw * 0.2, pw * 0.18), P(-pw * 0.25, pw * 0.32), P(-pw * 0.62, pw * 0.24, 1)],
      { extra: backDetail(H, [[pw * 0.1, -pw * 0.3], [pw * 0.13, -pw * 0.12], [pw * 0.13, pw * 0.05], [pw * 0.1, pw * 0.2]], [-pw * 0.6, 0]) });
    const lens = [0.92, 1, 0.95, 0.78];
    for (let i = 0; i < 4; i++) {
      const y = (-0.3 + 0.17 * i) * pw, x0 = pw * 0.06, L = fl * lens[i] * (o.short || 1);
      g += finger(ctx, H, [[x0, y], [x0 + L * 0.45, y + 0.5 + i * 0.4], [x0 + L * 0.78, y + 2 + i * 0.5], [x0 + L, y + 4.5 + i * 0.6]], { w: fw * (i === 3 ? 0.86 : 1), tip: 0.88, nail: 'top', crease: 'back', ring: rs[key + i] });
    }
    return g;
  }
  // Cupped hands, palms up, offering what sits in them. Returns { back, front } so the item goes between:
  // palms behind, the item, then the eight fingertips (pads up, curled toward the viewer) and the thumbs.
  function handsCupped(ctx, H) {
    const pw = H.pw, fw = H.fw, fl = H.fl;
    const rs = ringSlots(H, ['A1', 'B1']);
    let back = '', front = '';
    [-1, 1].forEach((sd) => {
      const M = (pts) => pts.map((p) => (p.length > 2 ? [p[0] * sd, p[1], p[2]] : [p[0] * sd, p[1]]));
      back += palm(ctx, H, M([P(-pw * 1.28, -pw * 0.02, 1), P(-pw * 1.0, -pw * 0.3), P(-pw * 0.5, -pw * 0.2), P(-pw * 0.03, -pw * 0.12), P(-pw * 0.03, pw * 0.36), P(-pw * 0.6, pw * 0.5), P(-pw * 1.2, pw * 0.36, 1)]));
      // thumbs up the outside of the item
      front += finger(ctx, H, M([[-pw * 0.98, -pw * 0.1], [-pw * 0.96, -pw * 0.45], [-pw * 0.84, -pw * 0.72]]), { w: fw * 1.12, tip: 0.86, nail: 'side', nailSide: -sd, crease: 'palm' });
    });
    // fingertips: index at the outside, little fingers touching in the middle
    const xs = [0.8, 0.56, 0.33, 0.11], ls = [0.5, 0.56, 0.52, 0.42];
    [-1, 1].forEach((sd) => xs.forEach((x, i) => {
      const bx = sd * x * pw, by = pw * 0.36;
      front += finger(ctx, H, [[bx, by], [bx - sd * 0.8, by - fl * ls[i] * 0.55], [bx - sd * 1.6, by - fl * ls[i]]], { w: fw * (i === 3 ? 0.88 : 1), tip: 0.9, crease: 'palm', ring: rs[(sd < 0 ? 'A' : 'B') + i], off: [1.2, 1.6] });
    }));
    return { back, front };
  }

  function sleeveD(x0, y0, x1, y1, w0, w1) {
    const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a);
    return crPath([P(x0 + nx * w0, y0 + ny * w0, 1), P(lerp(x0, x1, 0.55) + nx * (w0 + w1) * 0.55, lerp(y0, y1, 0.55) + ny * (w0 + w1) * 0.55), P(x1 + nx * w1, y1 + ny * w1, 1), P(x1 - nx * w1, y1 - ny * w1, 1), P(lerp(x0, x1, 0.5) - nx * (w0 + w1) * 0.5, lerp(y0, y1, 0.5) - ny * (w0 + w1) * 0.5), P(x0 - nx * w0, y0 - ny * w0, 1)], true);
  }
  function cuffD(x0, y0, x1, y1, w1, len) {
    const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a), ux = Math.cos(a), uy = Math.sin(a);
    const bx = x1 - ux * len, by = y1 - uy * len;
    return `M${f(bx + nx * (w1 + 1))} ${f(by + ny * (w1 + 1))}L${f(x1 + nx * (w1 + 1.5))} ${f(y1 + ny * (w1 + 1.5))}L${f(x1 - nx * (w1 + 1.5))} ${f(y1 - ny * (w1 + 1.5))}L${f(bx - nx * (w1 + 1))} ${f(by - ny * (w1 + 1))}Z`;
  }

  function drawItem(ctx, kind, p) {
    const metal = p.itemMetal || '#E8B83E', gem = p.itemGem || '#B83A48', col = p.itemColor || '#3A2440';
    const mSh = shadeOf(metal), mHi = lightOf(metal, 0.6);
    switch (kind) {
      case 'ring': return `<ellipse cx="0" cy="2" rx="8.5" ry="6" fill="none" stroke="${INK}" stroke-width="5.6"/><ellipse cx="0" cy="2" rx="8.5" ry="6" fill="none" stroke="${metal}" stroke-width="3"/><path d="M-6.5 -1.5Q-3 -3.8 1 -3.8" fill="none" stroke="${mHi}" stroke-width="1.3" stroke-linecap="round"/><path d="M0 -10L5.2 -6.2L3.4 -1.4L-3.4 -1.4L-5.2 -6.2Z" fill="${gem}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/><path d="M-5.2 -6.2L5.2 -6.2M0 -10L-1.4 -1.4M0 -10L1.4 -1.4" stroke="${mix(gem, '#FFFFFF', 0.5)}" stroke-width="0.7"/>${sparkle(6, -11, 4.5)}`;
      case 'chain': {
        let s = `<path d="M-2 -2C-10 14 -12 40 2 46C14 42 10 14 3 -2" fill="none" stroke="${INK}" stroke-width="5.4" stroke-linecap="round"/><path d="M-2 -2C-10 14 -12 40 2 46C14 42 10 14 3 -2" fill="none" stroke="${metal}" stroke-width="3" stroke-dasharray="3.2 1.4" stroke-linecap="round"/>`;
        return s + `<path d="M-7 18C-8 26 -6 36 -2 40" fill="none" stroke="${mHi}" stroke-width="1" stroke-linecap="round"/>${sparkle(-8, 30, 4.5)}`;
      }
      case 'stone': return `<path d="M-9 -6L-2 -13L8 -10L11 -1L5 7L-6 6L-11 0Z" fill="${gem}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-2 -13L0 -3L8 -10M0 -3L5 7M0 -3L-11 0M0 -3L-6 6" fill="none" stroke="${deepOf(gem)}" stroke-width="0.9"/><path d="M-7 -6L-2 -11L-1 -5Z" fill="${mix(gem, '#FFFFFF', 0.55)}"/>${sparkle(9, -13, 4.5)}`;
      case 'bracelet': {
        let s = `<path d="M-3 -2C-14 12 -14 34 0 40C14 36 12 12 4 -2" fill="none" stroke="${INK}" stroke-width="6.4" stroke-linecap="round"/><path d="M-3 -2C-14 12 -14 34 0 40C14 36 12 12 4 -2" fill="none" stroke="${metal}" stroke-width="4" stroke-linecap="round"/>`;
        s += `<path d="M-3 -2C-14 12 -14 34 0 40C14 36 12 12 4 -2" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-dasharray="1.8 2.6"/>`;
        return s + sparkle(-10, 18, 4.5) + sparkle(9, 30, 3.5);
      }
      case 'box': return `<path d="M-15 -8L-13 -24L13 -24L15 -8Z" fill="${shadeOf(col)}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-11 -10L-10 -21L10 -21L11 -10Z" fill="${mix(col, '#FFFFFF', 0.25)}"/><path d="M-16 -8H16V8Q0 10 -16 8Z" fill="${col}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-12 -8Q0 -3 12 -8" fill="${deepOf(col)}"/><ellipse cx="0" cy="-10" rx="5.5" ry="3.6" fill="none" stroke="${INK}" stroke-width="3.6"/><ellipse cx="0" cy="-10" rx="5.5" ry="3.6" fill="none" stroke="${metal}" stroke-width="1.8"/><path d="M0 -19L3.6 -16L2.2 -12.6H-2.2L-3.6 -16Z" fill="${gem}" stroke="${INK}" stroke-width="1"/>${sparkle(5, -20, 4.5)}`;
      case 'watch': return `<path d="M-5 -18H5V18H-5Z" fill="#5A3A2A" stroke="${INK}" stroke-width="1.6"/><circle cx="0" cy="0" r="9" fill="${metal}" stroke="${INK}" stroke-width="2"/><circle cx="0" cy="0" r="6.4" fill="#FFF8EC" stroke="${INK}" stroke-width="0.8"/><path d="M0 0V-4.5M0 0L3 1.5" stroke="${INK}" stroke-width="1" stroke-linecap="round"/>${sparkle(7, -8, 3.5)}`;
      case 'coin': return `<circle cx="0" cy="-4" r="9" fill="${metal}" stroke="${INK}" stroke-width="2"/><circle cx="0" cy="-4" r="6.2" fill="none" stroke="${mSh}" stroke-width="1.2"/><path d="M-2 -7L0 -9L2 -7L2 -1L-2 -1Z" fill="${mSh}"/><path d="M-6 -9Q-3 -11.5 0 -11.6" fill="none" stroke="${mHi}" stroke-width="1.2" stroke-linecap="round"/>${sparkle(7, -12, 4)}`;
      case 'pouch': return `<path d="M-6 -16Q-14 -8 -14 2Q-13 12 0 12Q13 12 14 2Q14 -8 6 -16Q0 -12 -6 -16Z" fill="#B88A5A" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-6 -15Q0 -11 6 -15" fill="none" stroke="#6A4A2A" stroke-width="2"/><path d="M5 2Q12 -2 11 6Q6 11 1 9Z" fill="#8C6440"/><circle cx="-1" cy="-17" r="3" fill="${metal}" stroke="${INK}" stroke-width="1.2"/>${sparkle(-4, -21, 3.5)}`;
      case 'loupe': return `<path d="M-6 -2L-8 -16L8 -16L6 -2Z" fill="#2A2630" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><ellipse cx="0" cy="-16" rx="8" ry="3.2" fill="#BFE0EA" stroke="${INK}" stroke-width="1.6"/><path d="M-4 -16.5Q0 -18 3 -17" stroke="#FFFFFF" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M-5 -6H5" stroke="#5A5664" stroke-width="1.2"/>${sparkle(8, -20, 3.5)}`;
      case 'parcel': return `<path d="M-15 -18L15 -18L16 6L-16 6Z" fill="#C89A64" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-15.5 -6L15.5 -6" stroke="#E8D6A8" stroke-width="4"/><rect x="-11" y="-15" width="12" height="7" fill="#FFF8EC" stroke="${INK}" stroke-width="0.8"/><path d="M-9 -12.5H-1M-9 -10.5H-3" stroke="${INK}" stroke-width="0.7"/><path d="M8 -18L10 6" stroke="#A07848" stroke-width="1"/>`;
      default: return '';
    }
  }

  // ---------------------------------------------------------------- the body
  function torsoModel(s, m) {
    const b = BUILDS[s.build] || BUILDS.average;
    // leaning on the sill: shoulders hunch up a little and round forward (slightly narrower)
    const sill = s.pose && s.pose.hands === 'sill', sd = sill ? -4 : 0;
    const cx = 130, nb = 212, S = b.S * (sill ? 0.97 : 1), nw = b.n * (s.neck || 1);
    const R = [P(cx, nb - 4), P(cx + nw + 3, nb - 7), P(cx + nw + 22, nb + 1 + sd * 0.6), P(cx + S - 16, nb + 9 + sd), P(cx + S - 2, nb + 25 + sd), P(cx + S + 4, nb + 52 + sd * 0.4)];
    if (b.heavy) R.push(P(cx + S + 12, nb + 92));
    R.push(P(cx + S + 6, 346, 1), P(cx, 352));
    const pts = [...R, ...mirX(cx)(R.slice(1, -1)).reverse()];
    return { cx, nb, S, nw, heavy: !!b.heavy, d: crPath(pts, true), pts };
  }

  function drawBody(ctx, s, m, B, col) {
    const o = s.outfit, cx = B.cx, nb = B.nb, nw = B.nw, S = B.S;
    const coat = o.color, coatSh = o.shade || shadeOf(coat), shirt = o.shirt, shirtSh = shadeOf(shirt);
    const trim = o.trim || mix(coat, '#FFF6E8', 0.15);
    const pat = o.pattern && o.pattern !== 'none' ? patternDef(ctx, o.pattern, o.patternColor) : null;
    const top = o.top;
    let g = '';
    // hoodie hood roll and headphone band sit behind the neck
    let behindNeck = '';
    if (top === 'hoodie' && s.acc.hat !== 'hood') {
      const d = crPath([P(cx - nw - 26, nb + 10), P(cx - nw - 22, nb - 18), P(cx - nw - 6, nb - 30), P(cx, nb - 32), P(cx + nw + 6, nb - 30), P(cx + nw + 22, nb - 18), P(cx + nw + 26, nb + 10), P(cx, nb + 16)], true);
      behindNeck += ctx.lit(d, { fill: coatSh, shade: deepOf(coat), off: [6, 4] });
      behindNeck += `<path d="${wD(`M${f(cx - nw - 4)} ${f(nb - 22)}Q${f(cx)} ${f(nb - 30)} ${f(cx + nw + 4)} ${f(nb - 22)}L${f(cx + nw + 2)} ${f(nb)}L${f(cx - nw - 2)} ${f(nb)}Z`)}" fill="${deepOf(coat)}"/>`;
    }
    if (s.acc.headphones) behindNeck += line(`M${f(cx - nw - 12)} ${f(nb + 2)}Q${f(cx)} ${f(nb - 36)} ${f(cx + nw + 12)} ${f(nb + 2)}`, 5.5, INK) + line(`M${f(cx - nw - 12)} ${f(nb + 2)}Q${f(cx)} ${f(nb - 36)} ${f(cx + nw + 12)} ${f(nb + 2)}`, 3, s.acc.headphones);
    // torso
    const torsoExtra = `<ellipse cx="${f(X(f(cx + 8), f(nb + 2)))}" cy="${f(nb + 2)}" rx="${f(nw + 22)}" ry="15" fill="${coatSh}"/>` +
      `<path d="${wD(`M${f(cx + S - 22)} ${f(nb + 34)}C${f(cx + S - 18)} ${f(nb + 60)} ${f(cx + S - 16)} ${f(nb + 90)} ${f(cx + S - 14)} 340L${f(cx + S + 20)} 340L${f(cx + S + 20)} ${f(nb + 20)}Z`)}" fill="${coatSh}"/>`;
    g += ctx.lit(B.d, { fill: coat, shade: coatSh, off: [10, 4], pattern: pat, extra: torsoExtra, sw: W.main });
    // arm seams + folds (arms hang at the sides)
    [-1, 1].forEach((sg) => {
      g += taper([[cx + sg * (S - 20), nb + 32], [cx + sg * (S - 18), nb + 70], [cx + sg * (S - 15), 336]], 2.2, INK, 0.4, 1.6);
      g += taper([[cx + sg * (S - 24), nb + 40], [cx + sg * (S - 34), nb + 54], [cx + sg * (S - 36), nb + 70]], 1.4, INK, 0.2, 0.2, 0.6);
      g += taper([[cx + sg * (S - 6), nb + 40], [cx + sg * (S - 8), nb + 64]], 1.2, INK, 0.2, 0.2, 0.5);
    });
    if (top === 'track') [-1, 1].forEach((sg) => { g += `<path d="${wD(`M${f(cx + sg * (S - 2))} ${f(nb + 28)}L${f(cx + sg * (S + 5))} 340M${f(cx + sg * (S - 8))} ${f(nb + 24)}L${f(cx + sg * (S - 2))} 340`)}" stroke="${trim}" stroke-width="3.2"/>`; });
    if (top === 'puffer') { for (let i = 0; i < 4; i++) { const y = nb + 26 + i * 28; g += taper([[cx - S - 2, y + 4], [cx - S * 0.5, y - 2], [cx, y], [cx + S * 0.5, y - 2], [cx + S + 2, y + 4]], 1.6, INK, 0.3, 0.3, 0.8); } }
    g = behindNeck + g;
    // neck (open-bottom outline) + head cast shadow
    const NW = ctx.neckWarp || WARP;
    const neckD = withWarp(NW, () => crPath([P(cx - nw, m.chinY - 34), P(cx - nw - 1, nb - 6), P(cx - nw - 4, nb + 14, 1), P(cx + nw + 4, nb + 14, 1), P(cx + nw + 1, nb - 6), P(cx + nw, m.chinY - 34)], true));
    const neckX = withWarp(NW, () => `<path d="${m.d}" fill="${col.skinSh}" transform="translate(3 9)"/>` + (s.head.age > 0.55 ? taper([[cx - 6, m.chinY + 6], [cx - 7, nb - 6]], 1.1, INK, 0.2, 0.2, 0.45) + taper([[cx + 7, m.chinY + 6], [cx + 6, nb - 8]], 1.1, INK, 0.2, 0.2, 0.45) : ''));
    g += ctx.lit(neckD, { fill: col.skin, shade: col.skinSh, off: [5, 0], stroke: false, extra: neckX });
    g += withWarp(NW, () => line(`M${f(cx - nw)} ${f(m.chinY - 20)}Q${f(cx - nw - 1)} ${f(nb - 8)} ${f(cx - nw - 3)} ${f(nb + 2)}`, W.main) + line(`M${f(cx + nw)} ${f(m.chinY - 20)}Q${f(cx + nw + 1)} ${f(nb - 8)} ${f(cx + nw + 3)} ${f(nb + 2)}`, W.main));
    // ---- inner layer (shirt / neckline)
    const vOpen = ['coat', 'suit', 'cardigan'].includes(top);
    let inner = '', outer = '';
    const shirtCollar = (spread) => {
      let c = '';
      [-1, 1].forEach((sg) => {
        const d = crPath([P(cx + sg * (nw + 1), nb - 12, 1), P(cx + sg * 2, nb + 10 + spread, 1), P(cx + sg * (nw + 12 + spread), nb + 8, 1)], true);
        c += ctx.lit(d, { fill: shirt, shade: shirtSh, off: [2, 2], sw: W.mid, sil: false });
      });
      return c;
    };
    if (vOpen) {
      const vd = crPath([P(cx - nw - 8, nb - 9, 1), P(cx + nw + 8, nb - 9, 1), P(cx + 22, nb + 32), P(cx, nb + 80, 1), P(cx - 22, nb + 32)], true);
      inner += ctx.lit(vd, { fill: o.collar === 'turtleneck' ? o.trim || '#2E2A33' : shirt, shade: o.collar === 'turtleneck' ? shadeOf(o.trim || '#2E2A33') : shirtSh, off: [4, 3], sw: W.mid, sil: false });
      if (o.collar === 'shirt' || o.collar === 'open') {
        if (o.collar === 'open' || (!o.tie && !o.bowtie)) inner += ctx.lit(crPath([P(cx - nw + 2, nb - 10, 1), P(cx, nb + 16, 1), P(cx + nw - 2, nb - 10, 1)], true), { fill: col.skin, shade: col.skinSh, off: [3, 0], sw: W.fine, sil: false });
        if (o.tie && o.collar === 'shirt') inner += ctx.lit(crPath([P(cx - 5, nb + 4, 1), P(cx + 5, nb + 4, 1), P(cx + 9, nb + 62, 1), P(cx, nb + 74, 1), P(cx - 9, nb + 62, 1)], true), { fill: o.tie, off: [4, 2], sw: W.mid, sil: false, pattern: null, extra: `<path d="${wD(`M${f(cx - 10)} ${f(nb + 20)}L${f(cx + 10)} ${f(nb + 30)}M${f(cx - 10)} ${f(nb + 34)}L${f(cx + 10)} ${f(nb + 44)}`)}" stroke="${mix(o.tie, '#FFF6E8', 0.35)}" stroke-width="2.2"/>` });
        inner += shirtCollar(o.collar === 'open' ? 4 : 0);
        if (o.tie && o.collar === 'shirt') inner += ctx.lit(crPath([P(cx - 6, nb - 3, 1), P(cx + 6, nb - 3, 1), P(cx + 4, nb + 7, 1), P(cx - 4, nb + 7, 1)], true), { fill: o.tie, off: [2, 1], sw: W.mid, sil: false });
        if (o.bowtie) inner += ctx.lit(crPath([P(cx - 14, nb - 4, 1), P(cx, nb + 2), P(cx + 14, nb - 4, 1), P(cx + 13, nb + 9, 1), P(cx, nb + 4), P(cx - 13, nb + 9, 1)], true), { fill: o.bowtie === true ? '#7A2A3A' : o.bowtie, off: [2, 2], sw: W.mid, sil: false }) + `<rect x="${f(X(f(cx - 3.5), f(nb - 2)))}" y="${f(nb - 2)}" width="7" height="8" rx="2" fill="${shadeOf(o.bowtie === true ? '#7A2A3A' : o.bowtie)}" stroke="${INK}" stroke-width="1.4"/>`;
      } else if (o.collar === 'turtleneck') {
        inner += ctx.lit(crPath([P(cx - nw - 3, m.chinY - 8), P(cx + nw + 3, m.chinY - 8), P(cx + nw + 8, nb + 4), P(cx - nw - 8, nb + 4)], true), { fill: o.trim || '#2E2A33', off: [5, 2], sw: W.mid, sil: false });
      } else if (o.collar === 'crew') {
        inner += ctx.lit(crPath([P(cx - nw - 6, nb - 7), P(cx, nb + 14), P(cx + nw + 6, nb - 7), P(cx + nw + 1, nb - 9), P(cx, nb + 6), P(cx - nw - 1, nb - 9)], true), { fill: shirt, shade: shirtSh, off: [2, 2], sw: W.mid, sil: false });
      }
    } else if (top === 'dress') {
      const chest = crPath([P(cx - nw - 16, nb - 8, 1), P(cx - nw - 10, nb + 14), P(cx, nb + 34), P(cx + nw + 10, nb + 14), P(cx + nw + 16, nb - 8, 1)], true);
      inner += ctx.lit(chest, { fill: col.skin, shade: col.skinSh, off: [4, 2], stroke: false, sil: false, extra: `<path d="${neckD}" fill="${col.skinSh}" transform="translate(0 12)" opacity="0.5"/>` });
      inner += line(`M${f(cx - nw - 16)} ${f(nb - 7)}Q${f(cx - nw - 12)} ${f(nb + 18)} ${f(cx)} ${f(nb + 34)}Q${f(cx + nw + 12)} ${f(nb + 18)} ${f(cx + nw + 16)} ${f(nb - 7)}`, W.main);
      inner += taper([[cx - 18, nb + 6], [cx - 8, nb + 8], [cx - 3, nb + 5]], 1.1, INK, 0.2, 0.2, 0.45) + taper([[cx + 18, nb + 6], [cx + 8, nb + 8], [cx + 3, nb + 5]], 1.1, INK, 0.2, 0.2, 0.45);
    } else {
      // crew-type necklines: tshirt, sweater, hoodie, jacket, track, puffer, blouse
      const deep = top === 'hoodie' ? 4 : 0;
      const band = crPath([P(cx - nw - 7, nb - 7), P(cx, nb + 16 + deep), P(cx + nw + 7, nb - 7), P(cx + nw + 1, nb - 9), P(cx, nb + 7 + deep), P(cx - nw - 1, nb - 9)], true);
      const bandCol = top === 'jacket' || top === 'track' || top === 'puffer' ? shirt : top === 'sweater' ? trim : top === 'blouse' ? shirt : coat;
      inner += ctx.lit(band, { fill: bandCol, shade: shadeOf(bandCol), off: [3, 2], sw: W.mid, sil: false, extra: top === 'sweater' ? [-0.7, -0.35, 0, 0.35, 0.7].map((t) => `<path d="${wD(`M${f(cx + t * (nw + 6))} ${f(nb - 8)}L${f(cx + t * (nw + 5))} ${f(nb + 18)}`)}" stroke="${shadeOf(bandCol)}" stroke-width="1.2"/>`).join('') : '' });
      if (top === 'sweater' && o.collar === 'shirt') inner += shirtCollar(2);
      if (top === 'blouse') {
        [-1, 1].forEach((sg) => { inner += ctx.lit(crPath([P(cx + sg * 2, nb + 8, 1), P(cx + sg * (nw + 2), nb - 9), P(cx + sg * (nw + 18), nb + 2), P(cx + sg * (nw + 10), nb + 18), P(cx + sg * 8, nb + 18)], true), { fill: shirt, shade: shirtSh, off: [3, 3], sw: W.mid, sil: false, extra: `<path d="${wD(`M${f(cx + sg * (nw + 1))} ${f(nb - 4)}Q${f(cx + sg * (nw + 14))} ${f(nb + 4)} ${f(cx + sg * (nw + 8))} ${f(nb + 14)}`)}" fill="none" stroke="${o.trim || shirtSh}" stroke-width="1.4" stroke-dasharray="2 2"/>` }); });
        inner += [nb + 26, nb + 42, nb + 58].map((y) => `<circle cx="${f(X(cx, y))}" cy="${y}" r="2.2" fill="${o.trim || '#FFFFFF'}" stroke="${INK}" stroke-width="1"/>`).join('');
      }
      if (top === 'hoodie') {
        [-1, 1].forEach((sg) => { inner += line(`M${f(cx + sg * 8)} ${f(nb + 8)}Q${f(cx + sg * 10)} ${f(nb + 30)} ${f(cx + sg * 8)} ${f(nb + 48)}`, 3.6, INK) + line(`M${f(cx + sg * 8)} ${f(nb + 8)}Q${f(cx + sg * 10)} ${f(nb + 30)} ${f(cx + sg * 8)} ${f(nb + 48)}`, 1.8, o.trim || '#F2E6D0') + `<rect x="${f(X(f(cx + sg * 8 - 2), f(nb + 46)))}" y="${f(nb + 46)}" width="4" height="7" rx="1" fill="#9AA4AE" stroke="${INK}" stroke-width="1"/>`; });
      }
      if (top === 'jacket' || top === 'track' || top === 'puffer') {
        const open = top === 'puffer' ? 0 : 8;
        // jacket fronts with zipper and stand collar
        [-1, 1].forEach((sg) => {
          const d = crPath([P(cx + sg * (nw + 2), nb - 18, 1), P(cx + sg * (nw + 16), nb - 12, 1), P(cx + sg * (nw + 22), nb + 6, 1), P(cx + sg * (open + 1), nb + 14, 1), P(cx + sg * (open - 1), nb - 2, 1)], true);
          outer += ctx.lit(d, { fill: top === 'track' ? coat : top === 'puffer' ? coat : trim, shade: sg > 0 ? deepOf(coat) : coatSh, off: [3, 3], sw: W.mid, sil: false, extra: top === 'jacket' ? [0.3, 0.6].map((t) => `<path d="${wD(`M${f(cx + sg * (nw + 2 + t * 18))} ${f(nb - 18)}L${f(cx + sg * (open + t * 14))} ${f(nb + 14)}`)}" stroke="${coatSh}" stroke-width="1"/>`).join('') : '' });
          outer += line(`M${f(cx + sg * (open + 1))} ${f(nb + 14)}L${f(cx + sg * (open + 3))} 336`, W.mid);
        });
        outer += line(`M${f(cx - open + 3)} ${f(nb + 18)}L${f(cx - open + 4)} 336`, 1.6, '#9AA4AE', ' stroke-dasharray="1.6 1.8"');
        outer += `<rect x="${f(X(f(cx - open), f(nb + 18)))}" y="${f(nb + 18)}" width="4" height="9" rx="1.2" fill="#BFC6CC" stroke="${INK}" stroke-width="1"/>`;
        if (top !== 'puffer') outer += `<path d="${wD(`M${f(cx - S + 26)} ${f(nb + 46)}h22v4h-22z`)}" fill="${coatSh}" stroke="${INK}" stroke-width="1.2"/>`;
      }
      if (top === 'tshirt' && o.trim) inner += `<path d="${wD(`M${f(cx - 16)} ${f(nb + 36)}l16 -8l16 8l-16 8z`)}" fill="${o.trim}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
    }
    // ---- outer pieces (lapels, cardigan edges)
    if (top === 'coat' || top === 'suit') {
      const wide = top === 'coat' ? 1.2 : 1;
      [-1, 1].forEach((sg) => {
        const d = crPath([P(cx + sg * (nw + 6), nb - 12, 1), P(cx + sg * 4, nb + 70, 1), P(cx + sg * 30 * wide, nb + 40, 1), P(cx + sg * 36 * wide, nb + 20, 1), P(cx + sg * 27 * wide, nb + 17, 1), P(cx + sg * (nw + 22), nb - 2)], true);
        outer += ctx.lit(d, { fill: sg > 0 ? coatSh : coat, shade: sg > 0 ? deepOf(coat) : coatSh, off: [4, 3], sw: W.mid, sil: false, pattern: pat });
        outer += taper([[cx + sg * (nw + 8), nb - 6], [cx + sg * 14, nb + 30], [cx + sg * 6, nb + 64]], 1.2, INK, 0.2, 0.2, 0.4);
      });
      outer += [nb + 82, nb + 104].map((y) => `<circle cx="${f(X(cx - 6, y))}" cy="${y}" r="3.2" fill="${shadeOf(coat)}" stroke="${INK}" stroke-width="1.3"/>`).join('');
      if (o.pocketSquare) outer += `<path d="${wD(`M${f(cx - S + 32)} ${f(nb + 42)}l5 -8l4 5l4 -6l4 9z`)}" fill="${o.pocketSquare}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/><path d="${wD(`M${f(cx - S + 30)} ${f(nb + 42)}h22`)}" stroke="${INK}" stroke-width="1.6"/>`;
    }
    if (top === 'cardigan') {
      [-1, 1].forEach((sg) => {
        const d = crPath([P(cx + sg * (nw + 6), nb - 10, 1), P(cx + sg * (nw + 14), nb - 8, 1), P(cx + sg * 12, nb + 80, 1), P(cx + sg * 3, nb + 80, 1)], true);
        outer += ctx.lit(d, { fill: trim, shade: shadeOf(trim), off: [2, 2], sw: W.mid, sil: false, extra: [0.25, 0.5, 0.75].map((t) => `<path d="${wD(`M${f(cx + sg * lerp(nw + 6, 3, t))} ${f(lerp(nb - 10, nb + 80, t))}l${sg * 9} 0`)}" stroke="${shadeOf(trim)}" stroke-width="1"/>`).join('') });
      });
      outer += [nb + 30, nb + 52].map((y) => `<circle cx="${f(X(cx + 8, y))}" cy="${y}" r="2.6" fill="${o.trim ? shadeOf(o.trim) : '#E8D6A8'}" stroke="${INK}" stroke-width="1.2"/>`).join('');
    }
    if (o.brooch) outer += `<circle cx="${f(X(f(cx - 30), f(nb + 22)))}" cy="${f(nb + 22)}" r="4.5" fill="${o.brooch}" stroke="${INK}" stroke-width="1.4"/><circle cx="${f(X(f(cx - 30), f(nb + 22)))}" cy="${f(nb + 22)}" r="6.5" fill="none" stroke="${s.acc.metal}" stroke-width="1.8"/>${sparkle(cx - 25, nb + 16, 3)}`;
    return { body: g, inner, outer, neckD };
  }

  function drawNecklace(s, B) {
    const cx = B.cx, nb = B.nb, nw = B.nw, kind = s.acc.necklace, metal = s.acc.metal;
    if (!kind || kind === 'none') return '';
    const d = `M${f(cx - nw - 3)} ${f(nb - 4)}Q${f(cx)} ${f(nb + 32)} ${f(cx + nw + 3)} ${f(nb - 4)}`;
    if (kind === 'pearls') {
      let g = '';
      for (let i = 0; i <= 12; i++) { const t = i / 12, x = (1 - t) * (1 - t) * (cx - nw - 3) + 2 * (1 - t) * t * cx + t * t * (cx + nw + 3), y = (1 - t) * (1 - t) * (nb - 4) + 2 * (1 - t) * t * (nb + 32) + t * t * (nb - 4); g += `<circle cx="${f(X(f(x), f(y)))}" cy="${f(y)}" r="2.6" fill="#F4EEE4" stroke="${INK}" stroke-width="0.9"/><circle cx="${f(X(f(x - 0.8), f(y - 0.8)))}" cy="${f(y - 0.8)}" r="0.8" fill="#FFFFFF"/>`; }
      return g;
    }
    let g = line(d, 3.8, INK) + line(d, 2, metal, ' stroke-dasharray="2.4 1.2"');
    if (kind === 'thick') g = line(d.replace(`${f(nb + 32)}`, `${f(nb + 38)}`), 6.4, INK) + line(d.replace(`${f(nb + 32)}`, `${f(nb + 38)}`), 4, metal, ' stroke-dasharray="3.4 1.4"') + sparkle(cx + 10, nb + 16, 4);
    if (kind === 'pendant') g += `<path d="${wD(`M${f(cx)} ${f(nb + 12)}l5 6l-5 8l-5 -8z`)}" fill="${s.acc.gem}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>` + sparkle(cx + 6, nb + 14, 3);
    if (kind === 'loupe') g = line(`M${f(cx - nw - 3)} ${f(nb - 4)}Q${f(cx - 4)} ${f(nb + 44)} ${f(cx + nw + 3)} ${f(nb - 4)}`, 2.4, INK) + `<g transform="translate(${f(X(cx + 4, nb + 34))} ${nb + 34})"><path d="${wD(`M-6 -4L6 -4L7 8L-7 8Z`)}" fill="#2A2630" stroke="${INK}" stroke-width="1.6"/><ellipse cx="0" cy="8" rx="7" ry="2.6" fill="#BFE0EA" stroke="${INK}" stroke-width="1.4"/></g>`;
    if (kind === 'cross' || kind === 'locket') g += kind === 'locket' ? `<ellipse cx="${f(X(cx, nb + 18))}" cy="${nb + 18}" rx="5" ry="6" fill="${metal}" stroke="${INK}" stroke-width="1.4"/>` : `<path d="${wD(`M${cx - 1.5} ${nb + 11}h3v4h4v3h-4v7h-3v-7h-4v-3h4z`)}" fill="${metal}" stroke="${INK}" stroke-width="1"/>`;
    return g;
  }

  // ---------------------------------------------------------------- hats
  function hatModel(s, m) {
    const kind = s.acc.hat, cx = m.cx, c = s.acc.hatColor, csh = s.acc.hatShade || shadeOf(c);
    if (!kind || kind === 'none') return null;
    const brimY = m.hl + 7;
    const crownTo = (v, by, bump = 0) => { const R = m.contour(v, m.top, by, 7); R[R.length - 1] = P(R[R.length - 1][0], by, 1); const pts = both(m, R); pts[0] = P(pts[0][0], by, 1); return pts.map((p) => (p[1] < m.top + 10 ? P(p[0], p[1] - bump, p[2]) : p)); };
    if (kind === 'cap') {
      const crown = crPath([...crownTo(7, brimY, 2), P(cx, brimY + 3)], true);
      const bill = crPath([P(cx - m.T - 6, brimY - 3, 1), P(cx, brimY + 22), P(cx + m.T + 6, brimY - 3, 1), P(cx, brimY + 8)], true);
      return { kind, c, csh, crown, front: [{ d: bill, fill: csh, shade: deepOf(c), off: [5, 3] }], brimY, shadowD: bill, details: `<path d="${wD(`M${cx} ${m.top - 7}L${f(cx - m.T * 0.45)} ${brimY}M${cx} ${m.top - 7}L${f(cx + m.T * 0.45)} ${brimY}`)}" stroke="${csh}" stroke-width="1.4" fill="none"/><circle cx="${f(X(cx, m.top - 8))}" cy="${m.top - 8}" r="3.6" fill="${c}" stroke="${INK}" stroke-width="1.4"/>` + (s.acc.hatTrim ? `<circle cx="${f(X(cx, brimY - 15))}" cy="${brimY - 15}" r="7" fill="${s.acc.hatTrim}" stroke="${INK}" stroke-width="1.4"/><path d="${wD(`M${cx - 3} ${brimY - 15}l3 -4l3 4l-3 4z`)}" fill="${c}"/>` : '') };
    }
    if (kind === 'beanie') {
      const by = brimY + 3;
      const crown = crPath(crownTo(9, by, 6), true);
      const cuff = crPath([P(cx - m.hw(by) - 11, by - 14, 1), P(cx, by - 18), P(cx + m.hw(by) + 11, by - 14, 1), P(cx + m.hw(by) + 10, by + 2, 1), P(cx, by - 1), P(cx - m.hw(by) - 10, by + 2, 1)], true);
      let ribs = ''; for (let i = -6; i <= 6; i++) ribs += `<path d="${wD(`M${f(cx + i * (m.T + 10) / 6.5)} ${f(by - 18)}L${f(cx + i * (m.T + 10) / 6.5)} ${f(by + 2)}`)}" stroke="${csh}" stroke-width="1.3"/>`;
      const pom = s.acc.hatPom ? [{ d: ellD(cx, m.top - 16, 11, 9.5), fill: s.acc.hatTrim || c, back: true }] : [];
      return { kind, c, csh, crown, front: [{ d: cuff, fill: c, extra: ribs, off: [4, 3] }], back: pom, brimY: by, shadowD: cuff, details: `<path d="${wD(`M${f(cx - m.T * 0.5)} ${f(m.top)}Q${cx} ${f(m.top - 12)} ${f(cx + m.T * 0.5)} ${f(m.top)}`)}" stroke="${csh}" stroke-width="1.2" fill="none"/>` };
    }
    if (kind === 'flatcap') {
      const crown = crPath([P(cx - m.T - 9, brimY, 1), P(cx - m.T - 7, m.top + 18), P(cx - m.T * 0.3, m.top - 2), P(cx + m.T * 0.6, m.top - 4), P(cx + m.T + 14, m.top + 12), P(cx + m.T + 9, brimY, 1), P(cx, brimY + 3)], true);
      const brim = crPath([P(cx - m.T - 2, brimY - 2, 1), P(cx, brimY + 12), P(cx + m.T + 2, brimY - 2, 1), P(cx, brimY + 4)], true);
      return { kind, c, csh, crown, front: [{ d: brim, fill: csh, shade: deepOf(c), off: [4, 2] }], brimY, shadowD: brim, pattern: 'tweed', details: `<path d="${wD(`M${f(cx - m.T + 2)} ${f(brimY - 2)}Q${f(cx)} ${f(m.top + 18)} ${f(cx + m.T + 6)} ${f(brimY - 4)}`)}" stroke="${csh}" stroke-width="1.4" fill="none"/><circle cx="${f(X(cx + 2, brimY - 6))}" cy="${brimY - 6}" r="2.4" fill="${csh}" stroke="${INK}" stroke-width="1"/>` };
    }
    if (kind === 'fedora') {
      const by = brimY - 2;
      const crown = crPath([P(cx - m.T + 1, by, 1), P(cx - m.T + 2, m.top + 4), P(cx - m.T * 0.4, m.top - 12), P(cx, m.top - 6), P(cx + m.T * 0.4, m.top - 12), P(cx + m.T - 2, m.top + 4), P(cx + m.T - 1, by, 1)], true);
      const band = crPath([P(cx - m.T + 1, by - 11, 1), P(cx + m.T - 1, by - 11, 1), P(cx + m.T - 1, by, 1), P(cx - m.T + 1, by, 1)], true);
      const brim = crPath([P(cx - m.T - 30, by + 2, 1), P(cx, by - 9), P(cx + m.T + 30, by + 2, 1), P(cx, by + 15)], true);
      return { kind, c, csh, crown, front: [{ d: band, fill: s.acc.hatTrim || '#3A2A2A', off: [3, 2] }, { d: brim, fill: c, off: [8, 3] }], brimY: by + 4, shadowD: brim, details: `<path d="${wD(`M${cx} ${m.top - 6}L${cx - 1} ${by - 14}`)}" stroke="${csh}" stroke-width="1.6"/>` };
    }
    if (kind === 'bucket') {
      const crown = crPath(crownTo(8, brimY - 2, -2), true);
      const brim = crPath([P(cx - m.hw(brimY) - 10, brimY - 6, 1), P(cx, brimY - 3), P(cx + m.hw(brimY) + 10, brimY - 6, 1), P(cx + m.hw(brimY) + 24, brimY + 12, 1), P(cx, brimY + 18), P(cx - m.hw(brimY) - 24, brimY + 12, 1)], true);
      return { kind, c, csh, crown, front: [{ d: brim, fill: c, off: [7, 3], extra: `<path d="${wD(`M${f(cx - m.hw(brimY) - 18)} ${f(brimY + 8)}Q${cx} ${f(brimY + 12)} ${f(cx + m.hw(brimY) + 18)} ${f(brimY + 8)}`)}" fill="none" stroke="${csh}" stroke-width="1.1" stroke-dasharray="2 2"/>` }], brimY: brimY + 6, shadowD: brim, details: '' };
    }
    if (kind === 'beret') {
      const crown = crPath([P(cx - m.T - 16, m.top + 16), P(cx - m.T * 0.4, m.top - 10), P(cx + m.T * 0.6, m.top - 12), P(cx + m.T + 18, m.top + 6), P(cx + m.T + 10, m.top + 20), P(cx, m.top + 22)], true);
      return { kind, c, csh, crown, front: [], brimY: m.top + 16, shadowD: crown, partial: true, details: `<path d="${wD(`M${cx + 6} ${m.top - 11}l2 -6`)}" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>` };
    }
    if (kind === 'hood') {
      const back = crPath([...both(m, m.contour(16, m.top, m.eyeY + 28, 8)), P(m.cx + m.C + 30, 214), P(m.cx + m.C + 22, 236), P(m.cx, 226), P(m.cx - m.C - 22, 236), P(m.cx - m.C - 30, 214)].slice(0), true);
      const openR = [P(cx, m.top - 4), P(cx + m.T * 0.55, m.top + 2), P(cx + m.T + 2, m.top + 30), P(cx + m.C + 3, m.eyeY + 14), P(cx + m.hw(m.chinY - 20) + 6, m.chinY - 10), P(cx + m.hw(m.chinY - 20) + 10, 214)];
      const outR = [P(cx, m.top - 15), P(cx + m.T * 0.62, m.top - 9), P(cx + m.T + 13, m.top + 26), P(cx + m.C + 15, m.eyeY + 14), P(cx + m.hw(m.chinY - 20) + 18, m.chinY - 12), P(cx + m.hw(m.chinY - 20) + 24, 216)];
      const rimR = [...outR, ...openR.slice().reverse()];
      rimR[outR.length - 1] = P(...rimR[outR.length - 1].slice(0, 2), 1); rimR[outR.length] = P(...rimR[outR.length].slice(0, 2), 1);
      const rimRight = crPath([P(cx - 2, m.top - 15), ...rimR.slice(1, -1), P(cx - 2, m.top - 4)], true);
      const rimLeft = crPath(mirX(cx)([P(cx - 2, m.top - 15), ...rimR.slice(1, -1), P(cx - 2, m.top - 4)]), true);
      const opening = crPath([...mirX(cx)(openR.slice(1)).reverse(), ...openR], true);
      return { kind, c, csh, hood: true, backD: back, front: [{ d: rimLeft, fill: c, off: [4, 3] }, { d: rimRight, fill: csh, shade: deepOf(c), off: [4, 3] }], opening, brimY: m.top + 12, details: '' };
    }
    if (kind === 'headscarf') {
      const back = crPath([...both(m, m.contour(11, m.top, m.chinY - 14, 8)), P(cx, m.chinY - 4)], true);
      const openR = [P(cx, m.hl - 6), P(cx + m.T * 0.6, m.hl - 2), P(cx + m.T - 1, m.tY + 6), P(cx + m.hw(m.eyeY + 20) - 1, m.eyeY + 22), P(cx + m.hw(m.chinY - 26), m.chinY - 18)];
      const outR = [P(cx, m.top - 11), P(cx + m.T * 0.7, m.top - 4), P(cx + m.T + 11, m.tY), P(cx + m.C + 12, m.eyeY + 22), P(cx + m.hw(m.chinY - 26) + 12, m.chinY - 14)];
      const rim = [...outR, ...openR.slice().reverse()];
      const rd = crPath([P(cx - 2, m.top - 11), ...rim.slice(1, -1), P(cx - 2, m.hl - 6)], true);
      const ld = crPath(mirX(cx)([P(cx - 2, m.top - 11), ...rim.slice(1, -1), P(cx - 2, m.hl - 6)]), true);
      const knot = crPath([P(cx + m.C + 2, m.chinY - 20), P(cx + m.C + 16, m.chinY - 10), P(cx + m.C + 24, m.chinY + 22, 1), P(cx + m.C + 10, m.chinY + 8), P(cx + m.C - 2, m.chinY - 4)], true);
      const opening = crPath([...mirX(cx)(openR.slice(1)).reverse(), ...openR, P(cx, m.chinY + 20)], true);
      return { kind, c, csh, hood: true, backD: back, front: [{ d: ld, fill: c, off: [4, 3] }, { d: rd, fill: c, off: [4, 3] }, { d: knot, fill: csh, off: [3, 3] }], opening, brimY: m.hl, pattern: s.acc.hatTrim ? 'dots' : null, details: '' };
    }
    return null;
  }

  // Glasses follow the head surface map, so the far lens narrows and slides toward the turn side.
  // ears: { '-1': x, '1': x } where each temple arm ends (null = hidden ear: the arm goes behind the head).
  function drawGlasses(s, m, es, onHead, TM, ears) {
    const kind = s.acc.glasses, gc = s.acc.glassesColor || '#3A2A22';
    if (!kind || kind === 'none') return '';
    const y = onHead ? m.hl - 4 : m.eyeY + (kind === 'half' ? 5 : 0.5);
    const lens = (x, side) => {
      let d;
      if (kind === 'round') d = crPath(ellPts(x, y, 12.5, 12), true);
      else if (kind === 'square') d = crPath([P(x - 14, y - 10, 1), P(x, y - 10.5), P(x + 14, y - 10, 1), P(x + 14, y + 9, 1), P(x, y + 9.5), P(x - 14, y + 9, 1)], true);
      else if (kind === 'cat') { const o = side; d = crPath([P(x - 13 * o, y - 7), P(x, y - 9), P(x + 16 * o, y - 14, 1), P(x + 13 * o, y + 3), P(x + 4 * o, y + 10), P(x - 9 * o, y + 8)], true); }
      else if (kind === 'half') d = crPath([P(x - 13, y - 2, 1), P(x, y - 2.5), P(x + 13, y - 2, 1), P(x + 11, y + 6), P(x, y + 10), P(x - 11, y + 6)], true);
      else if (kind === 'shades') d = crPath([P(x - 14, y - 8), P(x + 14 * 0.2, y - 9), P(x + 15, y - 6), P(x + 11, y + 9), P(x - 2, y + 11), P(x - 13, y + 5)].map((p) => (side < 0 ? [2 * x - p[0], p[1]] : p)), true);
      return d;
    };
    const lx = m.cx - es, rx = m.cx + es;
    const dark = kind === 'shades';
    return withWarp(TM.a ? (x, yy) => TM.S(x, yy, 1.5) : null, () => {
      let g = '';
      // temple arms to the ears (only the visible ones)
      if (!onHead) [[lx, -1], [rx, 1]].forEach(([x, side]) => {
        const far = TM.a > 0.05 && side === TM.sg;
        const x0 = x + side * 13, y0 = y - 3;
        const ex = ears && ears[side] != null ? ears[side] : null;
        if (far && (ex == null || TM.a > 0.32)) return;
        const xs = X(x0, y0), xe = ex != null ? ex : X(m.cx + side * (m.C - 1), m.eyeY - 1);
        if ((xe - xs) * side < 1.5) return;
        g += withWarp(null, () => line(`M${f(xs)} ${f(y0)}L${f(xe)} ${f(m.eyeY - 1)}`, 2.2, INK));
      });
      [[lx, -1], [rx, 1]].forEach(([x, side]) => {
        // the far lens is squeezed toward its inner edge so it never leaves the face outline
        let lw = WARP;
        if (TM.a > 0.05 && side === TM.sg) {
          const base = WARP, xi = base(x - side * 13, y), xo = base(x + side * 16, y);
          const lim = m.cx + TM.hwSide(Math.min(m.eyeY, y), side) - side * 2.5;
          if ((xo - lim) * side > 0) { const k = clamp((lim - xi) / (xo - xi), 0.15, 1); lw = (xx, yy) => xi + (base(xx, yy) - xi) * k; }
        }
        const d = withWarp(lw, () => lens(x, side));
        g += `<path d="${d}" fill="${dark ? '#2A2630' : '#DDF0F4'}" fill-opacity="${dark ? 0.92 : 0.16}"/>`;
        g += `<path d="${withWarp(lw, () => wD(`M${f(x - 8)} ${f(y + 5)}L${f(x + 1)} ${f(y - 7)}L${f(x + 5)} ${f(y - 7)}L${f(x - 4)} ${f(y + 5)}Z`))}" fill="#FFFFFF" opacity="${dark ? 0.35 : 0.5}"/>`;
        g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${kind === 'half' ? 3.4 : 4.2}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${gc}" stroke-width="${kind === 'half' ? 1.4 : 2}" stroke-linejoin="round"/>`;
      });
      const by = kind === 'half' ? y - 1 : y - 3;
      const br = `M${f(lx + 12)} ${f(by)}Q${m.cx} ${f(by - 4)} ${f(rx - 12)} ${f(by)}`;
      g += line(br, 3.6, INK).replace('stroke-linejoin', 'stroke-linejoin') + line(br, 1.6, gc);
      if (s.acc.glassesCord && !onHead) [-1, 1].forEach((sg) => {
        if (TM.a > 0.32 && sg === TM.sg) return;
        const ex = ears && ears[sg] != null ? ears[sg] : X(m.cx + sg * (m.C - 1), m.eyeY);
        const dd = withWarp(null, () => `M${f(ex)} ${f(m.eyeY)}C${f(ex + sg * 8)} ${f(m.eyeY + 22)} ${f(ex + sg * 3)} ${f(m.chinY - 10)} ${f(ex + sg * 2)} ${f(m.chinY - 16)}`);
        g += withWarp(null, () => line(dd, 2.4, INK) + line(dd, 1.0, s.acc.metal));
      });
      return g;
    });
  }

  // ---------------------------------------------------------------- main render
  function render(specIn, opts = {}) {
    const s = normalize(specIn);
    const exprName = opts.expression || s.expression || 'neutral';
    const E0 = EXPRESSIONS[exprName] || EXPRESSIONS.neutral;
    const E = { ...E0, ...(s.expressions && s.expressions[exprName] ? s.expressions[exprName] : {}) };
    const grain = opts.grain != null ? opts.grain : s.grain !== false;
    const uid = (opts.uid || (s.id || 'c') + '-' + exprName).replace(/[^a-zA-Z0-9_-]/g, '');
    const ctx = new Ctx(uid);
    WARP = null;
    const m = headModel(s);
    const N = NOSES[s.head.nose] || NOSES.button;
    m.noseY = m.eyeY + 27 * N.len * (s.head.noseSize || 1) * 0.92 + 3;
    m.mouthY = Math.max(m.noseY + 15, lerp(m.noseY, m.chinY, 0.42));
    // ---- turn + lean
    const TM = turnModel(s, m);
    const turn = TM.t, ta = TM.a, tsg = TM.sg;
    m.d = TM.dW;
    const HS = ta ? (x, y) => TM.S(x, y) : null;
    const B = torsoModel(s, m);
    const tb = s.bodyTurn != null ? clamp(Number(s.bodyTurn) || 0, -1, 1) : turn * 0.5, tba = Math.abs(tb), tbs = tb < 0 ? -1 : 1;
    const Bm = tba ? (x, y) => { const u = x - B.cx; const c = clamp(1 - (u / (B.S + 12)) ** 2, 0, 1); return B.cx + u * (u * tbs > 0 ? 1 - 0.14 * tba : 1 + 0.07 * tba) + tb * 20 * c; } : null;
    if (Bm) B.d = withWarp(Bm, () => crPath(B.pts, true));
    const bodyDx = tb * 20;
    const chinDx = TM.S(m.cx, m.chinY) - m.cx;
    ctx.neckWarp = ta || tba ? (x, y) => { const k = smooth(m.chinY - 26, B.nb + 6, y); return lerp(x + chinDx, Bm ? Bm(x, y) : x, k); } : null;
    const leanDeg = clamp(Number(s.lean) || 0, -1, 1) * 7;

    const skin = s.skin, skinSh = s.skinShade || shadeOf(skin);
    const col = { skin, skinSh };
    const hairC = s.hair.color, hairSh = s.hair.shade || shadeOf(hairC), hairHi = lightOf(hairC, lum(hairC) < 0.25 ? 0.32 : 0.5);
    const fhC = s.facialHair.color || hairC;
    const look = [E.look[0] * (s.lookSide || 1) + turn * 2.5, E.look[1]];
    const es = 19 * (s.eyes.spacing || 1);
    const hat = withWarp(HS, () => hatModel(s, m));
    const hairFn = HAIR[s.hair.style] || HAIR.crop;
    const hs = { volume: s.hair.volume || 1, length: s.hair.length || 0, hat: hat ? hat.kind : 'none', brimY: hat ? hat.brimY : null };
    const hair = withWarp(HS, () => underHat(m, hs, hairFn(m, hs), s.hair.style));
    const toD = (x) => (typeof x === 'string' ? x : x.d ? x.d : crPath(x.pts || x, true));
    const ageK = s.head.age || 0;

    // hair masking under hats / hoods
    let hairMask = '';
    if (hat) {
      const id = ctx.id('hm');
      if (hat.hood) ctx.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-50" y="-50" width="360" height="420"><path d="${hat.opening}" fill="#fff"/></mask>`);
      else if (hat.partial) ctx.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-50" y="-50" width="360" height="420"><rect x="-50" y="-50" width="360" height="420" fill="#fff"/><path d="${hat.crown}" fill="#000" transform="translate(0 2)"/></mask>`);
      else ctx.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-50" y="-50" width="360" height="420"><rect x="-50" y="-50" width="360" height="420" fill="#fff"/><rect x="-50" y="-50" width="360" height="${f(hat.brimY + 49)}" fill="#000"/><path d="${hat.crown}" fill="#000" stroke="#000" stroke-width="4"/></mask>`);
      hairMask = ` mask="url(#${id})"`;
    }

    // ---------- head back (hair back, hood back): parallax toward the near side when turned
    const sil = { headBack: [], body: [], head: [], front: [] };
    let headBack = '', head = '', front = '';
    ctx.sil = sil.headBack;
    WARP = HS;
    if (hat && hat.hood) headBack += ctx.lit(hat.backD, { fill: hat.csh, shade: deepOf(hat.c), off: [10, 6] });
    if (hat && hat.back) hat.back.forEach((b) => { headBack += ctx.lit(b.d, { fill: b.fill, off: [4, 3] }); });
    {
      const tmp = []; ctx.sil = tmp;
      let hb = '';
      WARP = ta ? (x, y) => TM.S(x, y) - turn * 6 : null;
      if (!(hat && hat.hood)) {
        (hair.back || []).forEach((p) => { hb += ctx.lit(toD(p), { fill: hairSh, shade: deepOf(hairC), off: [8, 5], sw: p.sw || W.main }); });
        (hair.backStrands || []).forEach(([pts, w]) => { hb += taper(pts, w + 0.6, deepOf(hairC), 0.2, 0.2); });
        if (hair.tie) hb += `<circle cx="${f(X(hair.tie[0], hair.tie[1]))}" cy="${f(hair.tie[1])}" r="4.5" fill="${s.acc.hatTrim || '#C04A5A'}" stroke="${INK}" stroke-width="1.6"/>`;
      }
      headBack += hairMask ? `<g${hairMask}>${hb}</g>` : hb;
      sil.headBack.push(hairMask ? `<g${hairMask}>${tmp.join('')}</g>` : tmp.join(''));
    }

    // ---------- body (rotates less than the head)
    ctx.sil = sil.body;
    WARP = Bm;
    const body = drawBody(ctx, s, m, B, col);
    let bodySvg = body.body + body.inner + drawNecklace(s, B) + body.outer;
    if (s.outfit.scarf) {
      const sc = s.outfit.scarf, nb = B.nb, nw = B.nw, cx = B.cx;
      bodySvg += ctx.lit(crPath([P(cx - nw - 14, nb - 14), P(cx, nb - 2), P(cx + nw + 14, nb - 14), P(cx + nw + 18, nb + 4), P(cx, nb + 16), P(cx - nw - 18, nb + 4)], true), { fill: sc, off: [4, 4], sil: false, sw: W.mid });
      bodySvg += ctx.lit(crPath([P(cx - 22, nb + 4, 1), P(cx - 6, nb + 8, 1), P(cx - 9, nb + 64, 1), P(cx - 25, nb + 60, 1)], true), { fill: sc, off: [4, 3], sil: false, sw: W.mid, extra: `<path d="${wD(`M${cx - 24} ${nb + 50}L${cx - 8} ${nb + 54}`)}" stroke="${shadeOf(sc)}" stroke-width="3"/>` });
    }
    if (s.acc.strap) { const cx = B.cx, nb = B.nb; bodySvg += ctx.lit(crPath([P(cx - B.S + 6, nb + 6, 1), P(cx - B.S + 24, nb + 2, 1), P(cx + B.S - 4, 300, 1), P(cx + B.S - 22, 310, 1)], true), { fill: s.acc.strap, off: [3, 3], sil: false, sw: W.mid }) + `<rect x="${f(X(cx, nb + 59) - 6)}" y="${f(nb + 54)}" width="13" height="10" rx="2" fill="#BFC6CC" stroke="${INK}" stroke-width="1.4" transform="rotate(38 ${f(X(cx, nb + 59))} ${nb + 59})"/>`; }
    if (s.acc.headphones) { const cx = B.cx, nb = B.nb, nw = B.nw; [-1, 1].forEach((sg) => { bodySvg += ctx.lit(ellD(cx + sg * (nw + 12), nb + 2, 9, 11), { fill: s.acc.headphones, off: [3, 2], sil: false, sw: W.mid, extra: `<ellipse cx="${f(X(cx + sg * (nw + 12) - 1, nb))}" cy="${nb}" rx="4" ry="5" fill="${shadeOf(s.acc.headphones)}"/>` }); }); }
    WARP = null;

    // ---------- head
    ctx.sil = sil.head;
    WARP = HS;
    if (m.jaw.dbl || B.heavy) head += ctx.lit(crPath([P(m.cx - m.Ch - 12, m.chinY - 12), P(m.cx, m.chinY + 9), P(m.cx + m.Ch + 12, m.chinY - 12)], true), { fill: skin, shade: skinSh, off: [3, 3] });
    // ears: the far ear narrows and hides behind the head; the near ear slides onto the side of the head
    const earK = s.head.ears || 1;
    const earD = withWarp(null, () => crPath([P(0, m.eyeY - 3), P(9 * earK, m.eyeY - 8 * earK), P(14 * earK, m.eyeY + 3), P(11 * earK, m.eyeY + 17 * earK), P(4 * earK, m.eyeY + 25 * earK), P(-1, m.eyeY + 22)], true));
    const earIn = withWarp(null, () => taper([[8 * earK, m.eyeY - 2], [10.5 * earK, m.eyeY + 8], [4 * earK, m.eyeY + 16 * earK]], 1.6, INK, 0.3, 0.3) + `<path d="M2 ${f(m.eyeY + 2)}Q${f(8 * earK)} ${f(m.eyeY + 4)} 4 ${f(m.eyeY + 14 * earK)}Z" fill="${skinSh}"/>`);
    const ears = {}, lobes = {};
    let earsBehind = '', earsFront = '', earsTop = '';
    const coverHat = hat && (hat.hood || ['hood', 'headscarf'].includes(hs.hat));
    const sideburnHat = hs.hat !== 'none' && hs.brimY && SHORT_UNDER_HAT.includes(s.hair.style) && !['hood', 'headscarf', 'beret'].includes(hs.hat);
    const earMode = coverHat || sideburnHat ? 'front' : ['bald', 'sides', 'buzz', 'crop', 'slick', 'quiff', 'messy', 'bun', 'ponytail', 'braid'].includes(s.hair.style) ? 'top' : ['long', 'bob', 'curly', 'locs'].includes(s.hair.style) ? 'tuck' : 'front';
    [-1, 1].forEach((side) => {
      const far = ta > 0.04 && side === tsg;
      let xa = X(m.cx + side * (m.hw(m.eyeY + 8) - 3), m.eyeY + 8), kE = 1;
      if (far) kE = 1 - ta * 2.3; else if (ta > 0.04) { kE = 1 + 0.28 * ta; xa -= side * ta * 13; }
      if (kE < 0.3) { ears[side] = null; return; }
      const T = `translate(${f(xa)} 0) scale(${f(side * kE)} 1)`;
      ctx.silT = T;
      const svg = `<g transform="${T}">${ctx.lit(earD, { fill: skin, shade: skinSh, off: side > 0 ? [3, 2] : [-1, 2], rim: side > 0 })}${earIn}</g>`;
      ctx.silT = null;
      if (!far && ta >= 0.15) {
        // near ear: over short or pulled-back hair, tucked behind long hair, hidden only by big hair / covering hats
        if (earMode === 'top') earsTop += svg;
        else if (earMode === 'tuck') earsTop += svg + taper([[xa - side * 3, m.eyeY - 9], [xa + side * 6 * kE * earK, m.eyeY - 12], [xa + side * 13 * kE * earK, m.eyeY - 4], [xa + side * 15 * kE * earK, m.eyeY + 12]], 3.6, hairC, 0.5, 0.3) + taper([[xa + side * 4 * kE, m.eyeY - 11], [xa + side * 12 * kE * earK, m.eyeY - 6]], 1.1, deepOf(hairC), 0.3, 0.3, 0.7);
        else earsFront += svg;
      } else earsBehind += svg;
      ears[side] = xa + side * kE * 1.5;
      lobes[side] = [xa + side * kE * 5 * earK, m.eyeY + 23 * earK];
    });
    head += earsBehind;
    // face skin with cast shadows from hair / hat
    let faceX = '';
    (hair.front || []).forEach((p) => { if (!(hat && hat.hood)) faceX += `<path d="${toD(p)}" fill="${skinSh}" transform="translate(3 6)"${hairMask}/>`; });
    if (hat && hat.shadowD) faceX += `<path d="${hat.shadowD}" fill="${skinSh}" transform="translate(2 8)"/>`;
    if (hat && hat.hood) faceX += `<path d="${wD(`M0 0H260V${f(m.hl + 4)}Q${m.cx} ${f(m.hl + 16)} 0 ${f(m.hl + 4)}Z`)}" fill="${skinSh}"/>`;
    const cheekAt = (sg, dx, y, rx, ry, colr, op) => { const u = sg * dx; return `<ellipse cx="${f(X(m.cx + u, y))}" cy="${f(y)}" rx="${f(rx * TM.kx(u))}" ry="${f(ry)}" fill="${colr}" opacity="${op}"/>`; };
    if (s.head.cheeks) faceX += cheekAt(-1, es + 4, m.eyeY + 22, 12, 7, s.blushColor, 0.3 * s.head.cheeks) + cheekAt(1, es + 4, m.eyeY + 22, 12, 7, s.blushColor, 0.3 * s.head.cheeks);
    if (s.head.gaunt) faceX += `<path d="${crPath([P(m.cx - m.C + 6, m.eyeY + 18), P(m.cx - m.C + 11, m.mouthY - 4), P(m.cx - m.J + 8, m.chinY - 22), P(m.cx - m.C + 2, m.chinY - 30)], true)}" fill="${skinSh}" opacity="0.7"/>`;
    // the turned-away side of the face falls into shade
    if (ta > 0.04) {
      // light comes from the upper left in world space, so the right-hand side of the head is the shaded one
      // whichever way it turns: turned right it is the far cheek, turned left it is the side of the head
      const dx = -(2 + (tsg > 0 ? 6 : 4) * ta);
      faceX += `<path d="${m.d} ${TM.outlineD(dx)}" fill="${skinSh}" fill-rule="evenodd" opacity="${tsg > 0 ? 0.6 : 0.45}"/>`;
    }
    head += ctx.lit(m.d, { fill: skin, shade: skinSh, off: [9, 6], extra: faceX, sw: 2.7 });
    head += earsFront;
    if (hair.shine) head += taper([[m.cx - m.T * 0.6, m.top + 18], [m.cx - m.T * 0.35, m.top + 8], [m.cx - m.T * 0.05, m.top + 5]], 4.5, '#FFF6EC', 0.4, 0.4, 0.55) + `<circle cx="${f(X(m.cx + m.T * 0.15, m.top + 6))}" cy="${f(m.top + 6)}" r="1.8" fill="#FFF6EC" opacity="0.55"/>`;
    // stubble: a soft tinted shadow plus fine short strokes, not a dot pattern
    if (s.facialHair.beard === 'stubble') head += drawStubble(ctx, s, m, fhC, skinSh);
    // wrinkles & age lines
    const lines = E.lines || [];
    if (ageK > 0.5 || lines.includes('forehead') || lines.includes('worry')) {
      const n = ageK > 0.7 || lines.includes('forehead') ? 3 : 2;
      for (let i = 0; i < n; i++) { const y = m.hl + 6 + i * 6.5, wv = lines.includes('worry') ? 4 : 1.5; head += taper([[m.cx - 18 + i * 2, y + 1], [m.cx - 6, y - wv * 0.3], [m.cx, y + (lines.includes('worry') ? -wv : 0)], [m.cx + 7, y - wv * 0.3], [m.cx + 18 - i * 2, y + 1]], 1.3, INK, 0.2, 0.2, 0.45); }
    }
    if (lines.includes('furrow')) head += taper([[m.cx - 4, m.eyeY - 19], [m.cx - 3, m.eyeY - 12]], 1.4, INK, 0.2, 0.2, 0.6) + taper([[m.cx + 4, m.eyeY - 19], [m.cx + 3.5, m.eyeY - 12]], 1.4, INK, 0.2, 0.2, 0.6);
    if (ageK > 0.3) [-1, 1].forEach((sg) => { if (ta > 0.45 && sg === tsg) return; for (let i = 0; i < (ageK > 0.6 ? 3 : 2); i++) head += taper([[m.cx + sg * (es + 13), m.eyeY - 2 + i * 4], [m.cx + sg * (es + 18), m.eyeY - 3 + i * 6]], 1.1, INK, 0.2, 0.2, 0.45); });
    const wingX = (N.wing * (s.head.noseSize || 1));
    if (ageK > 0.35 || lines.includes('smile') || lines.includes('smile1')) {
      [-1, 1].forEach((sg) => { if (lines.includes('smile1') && sg < 0 && ageK <= 0.35) return; head += taper([[m.cx + sg * (wingX + 3), m.noseY - 2], [m.cx + sg * (wingX + 8), m.noseY + 8], [m.cx + sg * (14.5 * s.mouth.width + 5), m.mouthY + 6]], 1.5, INK, 0.2, 0.3, 0.55); });
    }
    if (ageK > 0.7) [-1, 1].forEach((sg) => { head += taper([[m.cx + sg * (m.J - 6), m.mouthY + 2], [m.cx + sg * (m.J - 8), m.chinY - 16]], 1.2, INK, 0.2, 0.2, 0.4); });
    if (m.jaw.cleft) head += taper([[m.cx + 1, m.chinY - 10], [m.cx + 1, m.chinY - 3]], 1.5, INK, 0.2, 0.6, 0.6);
    if (s.head.freckles) { const r = rng((s.id || 'x') + 'fr'); for (let i = 0; i < 18; i++) { const sg = i % 2 ? 1 : -1; const u = sg * (8 + r() * 26), y = m.eyeY + 12 + r() * 14; head += `<circle cx="${f(X(m.cx + u, y))}" cy="${f(y)}" r="${f(0.8 + r() * 0.7)}" fill="${deepOf(skinSh)}" opacity="0.55"/>`; } }
    if (s.head.mole) head += `<circle cx="${f(X(m.cx + 21, m.mouthY - 5))}" cy="${f(m.mouthY - 5)}" r="1.6" fill="${deepOf(skinSh)}"/>`;
    // beards behind the mouth
    if (['goatee', 'short', 'full'].includes(s.facialHair.beard)) head += ctx.lit(beardShape(m, s.facialHair.beard, s.facialHair.beard === 'goatee' ? 2 : 0), { fill: fhC, shade: shadeOf(fhC), off: [5, 4], sw: W.mid, sil: s.facialHair.beard === 'full', extra: [-12, -4, 4, 12].map((x) => taper([[m.cx + x, m.mouthY + 12], [m.cx + x * 1.1, m.chinY]], 1, shadeOf(fhC), 0.2, 0.2)).join('') });
    // eyes (foreshortened on the far side)
    const eyeAt = (sd) => ({ x: TM.S(m.cx + sd * es, m.eyeY), k: TM.kx(sd * es) });
    const eL = eyeAt(-1), eR = eyeAt(1);
    const eyeL = withWarp(null, () => drawEye(ctx, s, m, eL.x, -1, E, look, eL.k)), eyeR = withWarp(null, () => drawEye(ctx, s, m, eR.x, 1, E, look, eR.k));
    head += eyeL.svg + eyeR.svg;
    // mouth (drawn front-on, then slid and narrowed), mustache, nose
    {
      // 3/4 mouth: drawn front-on, then wrapped around a small cylinder so the far half shortens more than the
      // near half; the far corner gets a fold that curves round the face
      const mx = TM.S(m.cx + 1, m.mouthY, 4), Rm = 30, ph = TM.phi * 0.95, sp = Math.sin(ph);
      const MW = ta ? (x) => mx + Rm * (Math.sin(Math.asin(clamp((x - m.cx - 1) / Rm, -0.98, 0.98)) + ph) - sp) : null;
      head += withWarp(MW, () => drawMouth(ctx, s, m, E.mouth, skinSh, look[0]));
      if (ta > 0.12) {
        const w = 14.5 * s.mouth.width, y = m.mouthY, open = ['smile', 'grimace', 'o'].includes(E.mouth);
        const cxF = MW(m.cx + 1 + tsg * (w + (open ? 4 : 1))), k = Math.min(1, ta * 1.4);
        head += withWarp(null, () => taper([[cxF - tsg * 1, y - (open ? 4 : 2)], [cxF + tsg * 1.6, y + 1], [cxF + tsg * 0.6, y + (open ? 8 : 5)]], 1.3, INK, 0.2, 0.2, 0.35 * k));
        // lip / chin shading stays on the side away from the upper-left light
        head += `<ellipse cx="${f(MW(m.cx + 1 + w * 0.45))}" cy="${f(y + 9)}" rx="${f(w * 0.45)}" ry="3.2" fill="${skinSh}" opacity="${f(0.35 * k)}"/>`;
      }
    }
    if (s.facialHair.mustache && s.facialHair.mustache !== 'none') head += withWarp(ta ? (x, y) => TM.S(x, y, 3) : null, () => ctx.lit(mustacheShape(m, s.facialHair.mustache), { fill: fhC, shade: shadeOf(fhC), off: [3, 3], sw: W.mid, sil: false, extra: taper([[m.cx - 8, m.noseY + 7], [m.cx - 13, m.mouthY - 2]], 1, shadeOf(fhC)) + taper([[m.cx + 9, m.noseY + 7], [m.cx + 14, m.mouthY - 2]], 1, shadeOf(fhC)) }));
    head += drawNose(ctx, s, m, skin, skinSh, TM);
    // hair front
    {
      const tmp = []; ctx.sil = tmp;
      let hf = '';
      const hairPat = s.hair.style === 'buzz';
      (hair.front || []).forEach((p) => {
        const d = toD(p);
        const hlx = taper([[m.cx - m.T * 0.75, m.top + 22], [m.cx - m.T * 0.45, m.top + 6], [m.cx - m.T * 0.05, m.top + 1]], 4.2, hairHi, 0.4, 0.4);
        const hl2 = taper([[m.cx - m.T * 0.5, m.top + 24], [m.cx - m.T * 0.3, m.top + 14], [m.cx - m.T * 0.02, m.top + 10]], 2.4, hairHi, 0.3, 0.3);
        let tmpl = '';
        if (hair.temples && s.hair.temples) {
          // silvering: a tapered grey patch hugging the temple inside the hair shape, plus a few sleek strokes swept back
          const tc = s.hair.temples, hiC = mix(tc, '#FFFFFF', 0.35);
          [-1, 1].forEach((sg) => {
            const far = ta > 0.04 && sg === tsg, kw = far ? Math.max(0.25, 1 - ta * 1.1) : 1 + ta * 0.2;
            const e = (y, d) => m.cx + sg * (m.hw(y) + d);
            const y0 = m.tY - 14, y1 = m.eyeY + 2;
            if (far && ta > 0.55) return;
            tmpl += `<path d="${crPath([[e(y0 + 4, 0), y0 + 4], [e(m.tY, 1), m.tY], [e(y1, 0.5), y1], [e(y1 - 6, -2.5 * kw), y1 - 8], [e(m.tY + 2, -3.5 * kw), m.tY + 2], [e(y0 + 6, -1.5 * kw), y0 + 8]], true)}" fill="${tc}" opacity="0.8"/>`;
            [[-2, 0], [-5, 5], [-8, 10]].forEach(([d, dy], k) => {
              tmpl += taper([[e(y1 - dy, d * kw + 1), y1 - dy - 2], [e(m.tY - dy * 0.3, d * kw), m.tY - dy * 0.5], [e(y0 - 6, d * kw - 8), y0 - 10 - dy]], 1.5 - k * 0.3, k ? hiC : tc, 0.3, 0.2, 0.9);
            });
          });
        }
        if (hairPat) hf += ctx.lit(d, { fill: hairC, shade: hairSh, off: [4, 3], stroke: false, sil: false, rim: false, extra: '' }).replace('<g clip-path', '<g opacity="0.75" clip-path');
        else hf += ctx.lit(d, { fill: p.fill === 'shade' ? hairSh : hairC, shade: hairSh, off: [7, 5], sw: p.sw || W.main, extra: p.noHi ? '' : tmpl + hlx + hl2 });
      });
      (hair.strands || []).forEach(([pts, w]) => { hf += taper(pts, w + 0.4, deepOf(hairC), 0.2, 0.2, 0.8); });
      (hair.extraFront || []).forEach((p) => { hf += ctx.lit(toD(p), { fill: hairC, shade: hairSh, off: [3, 3], sw: p.sw || W.mid }); });
      (hair.frontStrands || []).forEach(([pts, w]) => { hf += taper(pts, w + 0.4, deepOf(hairC), 0.2, 0.2, 0.8); });
      if (hair.wisps) [-1, 1].forEach((sg) => { hf += taper([[m.cx + sg * (m.T - 2), m.tY + 4], [m.cx + sg * (m.T + 1), m.eyeY + 4], [m.cx + sg * (m.T - 3), m.eyeY + 16]], 1.5, hairC === '#FFFFFF' ? INK : shadeOf(hairC), 0.3, 0.3); });
      if (hair.part) hf += taper([[m.cx + 1, m.hl - 3], [m.cx, m.top + 4], [m.cx - 1, m.top - 2]], 1.5, deepOf(hairC), 0.4, 0.2);
      if (s.hair.style === 'buzz') { const r = rng((s.id || 'b') + 'bz'); for (let i = 0; i < 70; i++) { const x = m.cx + (r() * 2 - 1) * m.T * 0.95, y = m.top + 3 + r() * (m.hl - m.top); if (Math.abs(x - m.cx) < m.hw(y) - 3) hf += `<circle cx="${f(X(x, y))}" cy="${f(y)}" r="0.7" fill="${deepOf(hairC)}" opacity="0.6"/>`; } }
      head += hairMask ? `<g${hairMask}>${hf}</g>` : hf;
      sil.head.push(hairMask ? `<g${hairMask}>${tmp.join('')}</g>` : tmp.join(''));
      ctx.sil = sil.head;
    }
    head += earsTop;
    // brows over the hair (comic convention), then glasses
    const browC = s.brows.color || (lum(hairC) > 0.55 ? mix(hairC, INK, 0.25) : mix(hairC, INK, 0.55));
    const bL = E.browL || E.brow, bR = E.browR || E.brow;
    head += withWarp(null, () => drawBrow(s, m, TM.S(m.cx - es, m.eyeY - 14, 1), -1, bL, browC, eyeL.ew, eyeL.eh, eL.k) + drawBrow(s, m, TM.S(m.cx + es, m.eyeY - 14, 1), 1, bR, browC, eyeR.ew, eyeR.eh, eR.k));
    // half-in-shadow overlay (hood / mysterious)
    if (s.shadow > 0) {
      const id = ctx.clip(m.d);
      const gv = ctx.id('sg'), gh = ctx.id('sh'), fx0 = X(m.cx, m.eyeY);
      ctx.defs.push(`<linearGradient id="${gv}" x1="0" y1="${m.top}" x2="0" y2="${m.mouthY}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1A1026" stop-opacity="${f(0.7 * s.shadow)}"/><stop offset="0.55" stop-color="#1A1026" stop-opacity="${f(0.5 * s.shadow)}"/><stop offset="0.75" stop-color="#1A1026" stop-opacity="${f(0.12 * s.shadow)}"/><stop offset="1" stop-color="#1A1026" stop-opacity="0"/></linearGradient><linearGradient id="${gh}" x1="${f(fx0 - 10)}" y1="0" x2="${f(fx0 + 40)}" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1A1026" stop-opacity="0"/><stop offset="1" stop-color="#1A1026" stop-opacity="${f(0.35 * s.shadow)}"/></linearGradient>`);
      head += `<g clip-path="url(#${id})"><rect x="0" y="0" width="260" height="320" fill="url(#${gv})"/><rect x="0" y="0" width="260" height="320" fill="url(#${gh})"/></g>`;
      [eyeL, eyeR].forEach((e) => { head += `<circle cx="${f(e.glint[0])}" cy="${f(e.glint[1])}" r="${f(e.glint[2] * 1.1)}" fill="#FFFFFF"/>`; });
    }
    if (!s.acc.glassesOnHead) head += drawGlasses(s, m, es, false, TM, ears);
    // earrings (on the visible lobes)
    const er = s.acc.earrings;
    if (er && er !== 'none') {
      [-1, 1].forEach((sg) => {
        if (!lobes[sg]) return;
        const [x, y] = lobes[sg];
        if (er === 'studs') head += `<circle cx="${f(x)}" cy="${f(y)}" r="3.4" fill="${s.acc.gem}" stroke="${INK}" stroke-width="1.4"/><circle cx="${f(x - 1)}" cy="${f(y - 1)}" r="1" fill="#FFFFFF"/>`;
        else if (er === 'pearls') head += `<circle cx="${f(x)}" cy="${f(y)}" r="3.8" fill="#F4EEE4" stroke="${INK}" stroke-width="1.4"/><circle cx="${f(x - 1.2)}" cy="${f(y - 1.2)}" r="1.2" fill="#FFFFFF"/>`;
        else if (er === 'hoops') head += `<circle cx="${f(x + sg * 1)}" cy="${f(y + 7)}" r="7.5" fill="none" stroke="${INK}" stroke-width="4"/><circle cx="${f(x + sg * 1)}" cy="${f(y + 7)}" r="7.5" fill="none" stroke="${s.acc.metal}" stroke-width="2"/><path d="M${f(x - 5)} ${f(y + 4)}Q${f(x - 4)} ${f(y + 1)} ${f(x - 1)} ${f(y)}" stroke="#FFF6D8" stroke-width="1" fill="none"/>`;
        else if (er === 'drops') head += withWarp(null, () => line(`M${f(x)} ${f(y)}L${f(x)} ${f(y + 7)}`, 1.6, s.acc.metal)) + `<path d="M${f(x)} ${f(y + 6)}Q${f(x + 5)} ${f(y + 13)} ${f(x)} ${f(y + 16)}Q${f(x - 5)} ${f(y + 13)} ${f(x)} ${f(y + 6)}Z" fill="${s.acc.gem}" stroke="${INK}" stroke-width="1.3"/>` + sparkle(x + 4, y + 8, 2.6);
        else if (er === 'stud1' && sg > 0) head += `<circle cx="${f(x)}" cy="${f(y)}" r="3.4" fill="${s.acc.gem}" stroke="${INK}" stroke-width="1.4"/>` + sparkle(x + 3, y - 3, 3);
      });
    }
    // hat
    if (hat) {
      const pat = hat.pattern ? patternDef(ctx, hat.pattern, hat.pattern === 'tweed' ? 'rgba(40,24,20,0.35)' : 'rgba(255,248,236,0.6)') : null;
      if (hat.crown) head += ctx.lit(hat.crown, { fill: hat.c, shade: hat.csh, off: [9, 5], pattern: pat, extra: hat.details });
      hat.front.forEach((p) => { head += ctx.lit(p.d, { fill: p.fill, shade: p.shade, off: p.off || [5, 3], extra: p.extra || '', pattern: hat.kind === 'headscarf' ? pat : null }); });
      if (hat.hood) head += line(`M${f(m.cx - 15)} 212Q${f(m.cx - 16)} 232 ${f(m.cx - 13)} 250M${f(m.cx + 15)} 212Q${f(m.cx + 17)} 232 ${f(m.cx + 14)} 248`, 2.6, INK) + line(`M${f(m.cx - 15)} 212Q${f(m.cx - 16)} 232 ${f(m.cx - 13)} 250M${f(m.cx + 15)} 212Q${f(m.cx + 17)} 232 ${f(m.cx + 14)} 248`, 1.2, '#C8C0B4');
    }
    if (s.acc.glassesOnHead) head += drawGlasses({ ...s, acc: { ...s.acc, glasses: s.acc.glasses === 'none' ? 'shades' : s.acc.glasses } }, m, es, true, TM, ears);
    // expression effects
    if (E.blush) head += [-1, 1].map((sg) => cheekAt(sg, es + 5, m.eyeY + 21, 10, 5.5, s.blushColor, 0.42) + [0, 1, 2].map((i) => taper([[m.cx + sg * (es + 5) - 5 + i * 4, m.eyeY + 24], [m.cx + sg * (es + 5) - 2 + i * 4, m.eyeY + 18]], 1, mix(s.blushColor, INK, 0.3), 0.3, 0.3, 0.7)).join('')).join('');
    if (E.sweat) {
      const sd = ta > 0.04 ? -tsg : 1;   // on the near temple
      const sx = X(m.cx + sd * (m.T + 6), m.top + 42), sy = m.top + 42;
      head += withWarp(null, () => `<path d="M${f(sx)} ${f(sy - 9)}Q${f(sx + 8)} ${f(sy + 3)} ${f(sx)} ${f(sy + 6)}Q${f(sx - 8)} ${f(sy + 3)} ${f(sx)} ${f(sy - 9)}Z" fill="#A9DDF0" stroke="${INK}" stroke-width="1.8"/><path d="M${f(sx - 2)} ${f(sy - 1)}Q${f(sx - 3)} ${f(sy + 2)} ${f(sx - 1)} ${f(sy + 3)}" stroke="#FFFFFF" stroke-width="1.2" fill="none"/>` +
        `<path d="M${f(sx - 4 * sd)} ${f(sy + 14)}Q${f(sx - 4 * sd + 4)} ${f(sy + 20)} ${f(sx - 4 * sd)} ${f(sy + 22)}Q${f(sx - 4 * sd - 4)} ${f(sy + 20)} ${f(sx - 4 * sd)} ${f(sy + 14)}Z" fill="#A9DDF0" stroke="${INK}" stroke-width="1.4"/>`);
    }
    if (E.pop) { const ty = m.top - (hat ? 26 : 16) - (['afro', 'bun', 'quiff'].includes(s.hair.style) && !hat ? 22 : 0); [[-34, -2, -44, -12], [0, -8, 0, -20], [34, -2, 44, -12]].forEach(([x1, y1, x2, y2]) => { head += taper([[m.cx + x1, ty + y1], [m.cx + x2, ty + y2]], 3, INK, 2.6, 0.6); }); }
    WARP = null;

    // ---------- front: arms, hands, items
    ctx.sil = sil.front;
    const pose = s.pose.hands === 'wave' ? 'raise' : s.pose.hands;
    const HM = handMetrics(s, skin, skinSh);
    const sleeve = s.outfit.color, slSh = s.outfit.shade || shadeOf(sleeve);
    const cuffCol = ['coat', 'suit'].includes(s.outfit.top) ? s.outfit.shirt : s.outfit.top === 'track' ? s.outfit.trim || '#FFFFFF' : mix(sleeve, '#22181A', 0.15);
    const bare = ['tshirt', 'dress'].includes(s.outfit.top);
    const ak = Math.sqrt(HM.size);
    const arm = (x0, y0, x1, y1, w0 = 19, w1 = 12) => {
      w0 *= ak; w1 *= ak;
      if (bare) {
        // short tee sleeve at the shoulder end, bare forearm to the wrist
        const sl = s.outfit.top === 'tshirt' && y0 > 300 ? '' : '';
        return sl + ctx.lit(sleeveD(x0, y0, x1, y1, w0 - 6, w1 - 2.5), { fill: skin, shade: skinSh, off: [6, 3], sw: W.main });
      }
      return ctx.lit(sleeveD(x0, y0, x1, y1, w0, w1), { fill: sleeve, shade: slSh, off: [7, 3], sw: W.main, extra: taper([[lerp(x0, x1, 0.45) - 8, lerp(y0, y1, 0.45)], [lerp(x0, x1, 0.5), lerp(y0, y1, 0.5) + 4], [lerp(x0, x1, 0.55) + 8, lerp(y0, y1, 0.5)]], 1.3, INK, 0.2, 0.2, 0.5) }) + ctx.lit(cuffD(x0, y0, x1, y1, w1, 7), { fill: cuffCol, off: [3, 2], sw: W.mid, sil: false });
    };
    // sleeves cover the wrist; bare forearms go under the hand
    const limb = (handSvg, armSvg) => (bare ? armSvg() + handSvg() : handSvg() + armSvg());
    const item = s.pose.item && s.pose.item !== 'none' ? drawItem(ctx, s.pose.item, s.pose) : '';
    const ITEM_BOTTOM = { pouch: 12, parcel: 6, box: 8, ring: 9, coin: 5, watch: 18, stone: 7, chain: 46, bracelet: 40, loupe: -2 };
    const tg = (t, fn) => { ctx.silT = t; const out = fn(); ctx.silT = null; return `<g transform="${t}">${out}</g>`; };
    const ang = (x0, y0, x1, y1) => (Math.atan2(x1 - x0, y0 - y1) * 180) / Math.PI;   // 0 = up, + = clockwise
    const hcx = B.cx + bodyDx * 0.8, pw = HM.pw;
    let frontPivot = [B.cx, 345];
    if (pose === 'raise') {
      const wx = Math.min(m.cx + m.C + 40, 216), wy = m.eyeY + 84, sx0 = B.cx + B.S - 4, sy0 = 345;
      const rot = ang(sx0, sy0, wx, wy) + 6;
      front += limb(() => tg(`translate(${f(wx)} ${f(wy)}) rotate(${f(rot)})`, () => handWave(ctx, HM)), () => arm(sx0, sy0, wx, wy + 3, 20, 12));
    } else if (pose === 'point') {
      const wx = hcx + 50, wy = 258, sx0 = B.cx + B.S - 6, sy0 = 345;
      const rot = ang(sx0, sy0, wx, wy) - 8;
      front += limb(() => tg(`translate(${f(wx)} ${f(wy)}) rotate(${f(rot)})`, () => handFist(ctx, HM, { point: true })), () => arm(sx0, sy0, wx, wy + 3, 20, 12));
    } else if (pose === 'hold') {
      const wx = hcx - 46, wy = 262, sx0 = B.cx - B.S + 6, sy0 = 345;
      const rot = ang(sx0, sy0, wx, wy);
      const ib = ITEM_BOTTOM[s.pose.item] != null ? ITEM_BOTTOM[s.pose.item] : 8, isc = 1.15;
      const it = item ? `<g transform="translate(${f(pw * 0.1)} ${f(-pw * 0.5 - (ib + 2) * isc)}) scale(${-isc} ${isc})">${item}</g>` : '';
      front += limb(() => tg(`translate(${f(wx)} ${f(wy)}) rotate(${f(rot)}) scale(-1 1)`, () => handFist(ctx, HM, { item: it })), () => arm(sx0, sy0, wx, wy + 3, 20, 12));
    } else if (pose === 'clasped') {
      const cy = 240, wxo = pw * 1.22;
      front += limb(() => tg(`translate(${f(hcx)} ${cy})`, () => handsClasped(ctx, HM)), () => arm(B.cx - B.S + 8, 345, hcx - wxo, cy + 4, 20, 12) + arm(B.cx + B.S - 8, 345, hcx + wxo, cy + 4, 20, 12));
      if (item) front += `<g transform="translate(${f(hcx + 2)} ${cy - pw * 0.7}) scale(0.9)">${item}</g>`;
    } else if (pose === 'sill') {
      // leaning on the counter: elbows tucked in at the sides, forearms coming forward and inward (foreshortened),
      // hands resting flat on the ledge near the centre, fingers pointing in, apart or just touching
      const rs = ringSlots(HM, ['A2', 'B2', 'A3']), fx = 0.82, fy = 0.78, hr = 16;
      const cy = SILL_Y - 8, gap = pw * 0.98, ax = hcx - gap, bx = hcx + gap;
      // one bent-arm shape per side: upper arm hanging down the torso side, elbow resting back on the ledge,
      // forearm running forward and inward to the wrist
      const bentArm = (sg) => {
        const ak = Math.sqrt(HM.size), w1 = (bare ? 10 : 12.5) * ak, S = B.S;
        const Wr = [hcx + sg * (gap + pw * 0.5), cy + 2];
        const X0 = (d) => B.cx + bodyDx * 0.5 + sg * d;
        const outl = [P(X0(S - 30), B.nb + 22, 1), P(X0(S - 4), B.nb + 26), P(X0(S + 2), SILL_Y - 30), P(X0(S - 4), SILL_Y - 10), P(X0(S - 18), SILL_Y - 3),
          P(Wr[0] + sg * 6, Wr[1] + w1, 1), P(Wr[0], Wr[1] - w1, 1), P(X0(S - 30), SILL_Y - 24), P(X0(S - 32), SILL_Y - 40)];
        const fill = bare ? skin : sleeve, sh = bare ? skinSh : slSh;
        let g = ctx.lit(crPath(sg > 0 ? outl : outl.slice().reverse(), true), { fill, shade: sh, off: [-sg * 5, 4], sw: W.main,
          extra: taper([[X0(S - 22), SILL_Y - 30], [X0(S - 14), SILL_Y - 20], [X0(S - 18), SILL_Y - 10]], 1.4, INK, 0.2, 0.2, 0.5) });
        if (!bare) g += ctx.lit(cuffD(X0(S - 20), SILL_Y - 8, Wr[0], Wr[1], w1, 7), { fill: cuffCol, off: [3, 2], sw: W.mid, sil: false });
        return g;
      };
      const armA = () => bentArm(-1), armB = () => bentArm(1);
      front += limb(() => tg(`translate(${f(ax)} ${f(cy)}) rotate(${hr}) scale(${fx} ${fy})`, () => handFlat(ctx, HM, 'A', rs, { short: 0.9 })), armA);
      front += limb(() => tg(`translate(${f(bx)} ${f(cy)}) rotate(${-hr}) scale(${-fx} ${fy})`, () => handFlat(ctx, HM, 'B', rs, { short: 0.9 })), armB);
      if (item) front += `<g transform="translate(${f(hcx)} ${f(SILL_Y - 14)}) scale(0.85)">${item}</g>`;
      frontPivot = [B.cx, SILL_Y];
    } else if (pose === 'present') {
      const cy = 250, wxo = pw * 1.24;
      const sc = 1.1, bot = ITEM_BOTTOM[s.pose.item] != null ? ITEM_BOTTOM[s.pose.item] : 8;
      const it = item ? `<g transform="translate(0 ${f(-pw * 0.12 - bot * sc)}) scale(${sc})">${item}</g>` : '';
      front += limb(() => tg(`translate(${f(hcx)} ${cy})`, () => { const c = handsCupped(ctx, HM); return c.back + it + c.front; }), () => arm(B.cx - B.S + 8, 345, hcx - wxo, cy + 2, 20, 12) + arm(B.cx + B.S - 8, 345, hcx + wxo, cy + 2, 20, 12));
    }

    // ---------- assemble
    const tilt = E.tilt || 0, dy = E.dy || 0;
    const rot = (p, deg, c) => { const r = (deg * Math.PI) / 180, x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * Math.cos(r) - y * Math.sin(r), c[1] + x * Math.sin(r) + y * Math.cos(r)]; };
    const neckTop = [B.cx + bodyDx, B.nb - 16], nt = rot(neckTop, leanDeg, [B.cx, 345]);
    const bodyT = leanDeg ? `rotate(${f(leanDeg)} ${B.cx} 345)` : '';
    const frontT = leanDeg ? `rotate(${f(frontPivot[1] < 300 ? leanDeg * 0.35 : leanDeg)} ${f(frontPivot[0])} ${frontPivot[1]})` : '';
    const headT = `translate(${f(nt[0] - neckTop[0])} ${f(nt[1] - neckTop[1] + dy)}) rotate(${f(tilt - leanDeg * 0.55)} ${f(m.cx + chinDx)} ${m.chinY + 6})`;
    const fig = `translate(130 320) scale(${s.scale || 1}) translate(-130 ${-320 + (s.height || 0)})`;
    const gid = ctx.id('grain');
    const grainDef = `<filter id="${gid}" x="0" y="0" width="260" height="320" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="4" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.12  0 0 0 0 0.07  0 0 0 0 0.08  1.5 0 0 0 -0.88" result="dark"/><feComposite in="dark" in2="SourceGraphic" operator="in" result="d2"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 0.96  0 0 0 0 0.88  -1.3 0 0 0 0.48" result="lite"/><feComposite in="lite" in2="SourceGraphic" operator="in" result="l2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="d2"/><feMergeNode in="l2"/></feMerge></filter>`;
    const silSvg = `<g fill="${INK}" stroke="${INK}" stroke-width="${W.sil}" stroke-linejoin="round"><g transform="${headT}">${sil.headBack.join('')}</g><g transform="${bodyT}">${sil.body.join('')}</g><g transform="${headT}">${sil.head.join('')}</g><g transform="${frontT}">${sil.front.join('')}</g></g>`;
    const width = opts.width || (opts.height ? (opts.height * VB_W) / VB_H : VB_W * 2), height = opts.height || (width * VB_H) / VB_W;
    let guide = '';
    if (opts.sill) guide = `<rect x="0" y="${SILL_Y}" width="260" height="${VB_H - SILL_Y}" fill="#3A2416" opacity="0.55"/><path d="M0 ${SILL_Y}H260" stroke="#E8B83E" stroke-width="1.2" stroke-dasharray="4 3"/>`;
    const bg = opts.background ? `<rect width="260" height="320" fill="${opts.background}"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}" height="${f(height)}" viewBox="0 0 ${VB_W} ${VB_H}" data-character="${s.id}" data-expression="${exprName}">` +
      `<defs>${grain ? grainDef : ''}${ctx.defs.join('')}</defs>${bg}` +
      `<g id="${uid}-figure" transform="${fig}"${grain ? ` filter="url(#${gid})"` : ''}>` +
      `<g id="${uid}-silhouette">${silSvg}</g>` +
      `<g id="${uid}-head-back" transform="${headT}">${headBack}</g>` +
      `<g id="${uid}-body" transform="${bodyT}">${bodySvg}</g>` +
      `<g id="${uid}-head" transform="${headT}">${head}</g>` +
      `<g id="${uid}-hands" transform="${frontT}">${front}</g>` +
      `</g>${guide}</svg>`;
  }

  // Stubble: a soft-edged tint over the beard zone plus many fine, short, slightly angled strokes.
  function drawStubble(ctx, s, m, fhC, skinSh) {
    const sd = beardShape(m, 'short', 0);
    const cid = ctx.clip(sd), bid = ctx.id('sb');
    ctx.defs.push(`<filter id="${bid}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>`);
    const tint = mix(skinSh, fhC, 0.55);
    let g = `<g clip-path="url(#${cid})"><path d="${sd}" fill="${tint}" opacity="0.45" filter="url(#${bid})"/>`;
    const r = rng((s.id || 's') + 'stb'), dk = deepOf(fhC);
    let strokes = '';
    const y0 = m.eyeY + 18, y1 = m.chinY + 6;
    for (let y = y0; y < y1; y += 2.3) {
      const half = m.hw(Math.min(y, m.chinY - 1)) + 2;
      for (let x = m.cx - half; x < m.cx + half; x += 2.4) {
        const jx = x + (r() - 0.5) * 2, jy = y + (r() - 0.5) * 2;
        // thin out the upper cheeks so the edge fades
        const dens = smooth(y0, y0 + 16, jy) * (0.55 + 0.45 * smooth(m.cx + half, m.cx + half - 14, Math.abs(jx - m.cx) + m.cx));
        if (r() > dens * 0.9) continue;
        const a = (Math.atan2(jy - (m.mouthY - 20), jx - m.cx) * 180) / Math.PI + (r() - 0.5) * 50;   // hair grows away from the mouth
        const L = 1.3 + r() * 1.1, ar = (a * Math.PI) / 180;
        const xa = X(jx, jy), xb = X(jx + Math.cos(ar) * L, jy + Math.sin(ar) * L);
        strokes += `M${f(xa)} ${f(jy)}L${f(xb)} ${f(jy + Math.sin(ar) * L)}`;
      }
    }
    g += `<path d="${strokes}" stroke="${dk}" stroke-width="0.55" stroke-linecap="round" opacity="0.6" fill="none"/></g>`;
    return g;
  }

  // ---------------------------------------------------------------- random characters
  const SKINS = [['#FBE0CB', '#E3B79A'], ['#F4D6C0', '#DDB298'], ['#F0C9A6', '#D6A47E'], ['#E0AA84', '#C08A64'], ['#D8A880', '#B88A64'], ['#C99A72', '#A87A54'], ['#B97A55', '#97603F'], ['#9A6646', '#7E4F35'], ['#8E5C3E', '#6E4430'], ['#6E4430', '#543222'], ['#5C3A28', '#45291B']];
  const HAIRS = ['#22202A', '#3E2622', '#6A3E22', '#7A4A2A', '#A8642E', '#C98A3E', '#E2C07A', '#D9D2C7', '#E6E0EC', '#B8B0A8', '#8A2E2A', '#2A2430'];
  const CLOTHES = ['#4F8A72', '#C4503E', '#33507A', '#7E5588', '#8A6E52', '#4E5468', '#D8A03A', '#2F6B4F', '#B8566E', '#5A7AA0', '#6E4328', '#3A3A44', '#9C3A3A', '#D9796A', '#E8C468'];
  const SHIRTS = ['#F2E6D0', '#FFF4E6', '#2A2530', '#DCE6EE', '#F4D8D0', '#E8D6A8'];
  const EYES = ['#5A3A26', '#4A2E1A', '#2F5F8A', '#4F7FA8', '#3A4A3A', '#6B8A4A', '#7A5A3A', '#3A2A22'];
  function randomSpec(seed = 1) {
    const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], chance = (p) => r() < p, rr = (a, b) => a + r() * (b - a);
    const sk = pick(SKINS), age = Math.round(r() * r() * 100) / 100;
    const hairStyles = age > 0.6 ? ['bald', 'sides', 'crop', 'bun', 'bob', 'slick', 'afro', 'buzz'] : HAIR_STYLES;
    const style = pick(hairStyles);
    const hairC = age > 0.6 ? pick(['#D9D2C7', '#E6E0EC', '#B8B0A8', '#8A8078']) : pick(HAIRS.slice(0, 8));
    const masc = chance(0.5);
    const hatOk = chance(0.3);
    return normalize({
      id: 'random-' + seed, name: 'Walk-in #' + seed, role: 'Random customer', seed,
      build: pick(Object.keys(BUILDS)), height: Math.round(rr(-8, 8)), skin: sk[0], skinShade: sk[1],
      head: { shape: pick(Object.keys(HEADS)), width: Math.round(rr(0.92, 1.08) * 100) / 100, jaw: pick(Object.keys(JAWS)), nose: pick(Object.keys(NOSES)), noseSize: Math.round(rr(0.85, 1.2) * 100) / 100, ears: Math.round(rr(0.85, 1.2) * 100) / 100, age, freckles: chance(0.15), cheeks: chance(0.3) ? 0.6 : 0 },
      eyes: { color: pick(EYES), size: Math.round(rr(0.9, 1.12) * 100) / 100, spacing: Math.round(rr(0.94, 1.06) * 100) / 100, shape: pick(Object.keys(EYE_SHAPES)), lashes: !masc && chance(0.7) },
      brows: { thick: Math.round(rr(0.75, 1.35) * 100) / 100, bushy: age > 0.6 && chance(0.5) },
      mouth: { width: Math.round(rr(0.85, 1.15) * 100) / 100, lips: chance(0.4) ? 'full' : 'thin' },
      hair: { style, color: hairC, volume: Math.round(rr(0.9, 1.15) * 100) / 100 },
      facialHair: masc ? { beard: pick(['none', 'none', 'stubble', 'goatee', 'short', 'full']), mustache: pick(['none', 'none', 'mustache', 'pencil', 'walrus']) } : {},
      outfit: { top: pick(TOPS), color: pick(CLOTHES), shirt: pick(SHIRTS), collar: pick(['shirt', 'open', 'crew', 'turtleneck']), tie: chance(0.25) ? pick(CLOTHES) : null, scarf: chance(0.15) ? pick(CLOTHES) : null, pattern: chance(0.25) ? pick(['stripes', 'plaid', 'dots', 'pinstripe', 'tweed']) : 'none' },
      acc: { glasses: chance(0.35) ? pick(GLASSES.slice(1)) : 'none', hat: hatOk ? pick(HATS.slice(1)) : 'none', hatColor: pick(CLOTHES), earrings: chance(0.35) ? pick(['studs', 'hoops', 'drops', 'pearls']) : 'none', necklace: chance(0.3) ? pick(['chain', 'pearls', 'pendant']) : 'none', metal: pick(['#E8B83E', '#DCE3EA', '#D8946A']), gem: pick(['#B83A48', '#4F7FD0', '#3FA36A', '#EAF6FB']), rings: chance(0.4) ? 1 + Math.floor(r() * 2) : 0 },
      turn: Math.round(rr(-0.5, 0.5) * 20) / 20, lean: chance(0.3) ? Math.round(rr(-0.4, 0.4) * 20) / 20 : 0,
      pose: { hands: pick(POSES), item: pick(ITEMS.slice(1)) },
    });
  }

  // ---------------------------------------------------------------- editor schema
  const SCHEMA = [
    { group: 'Identity', fields: [['id', 'text'], ['name', 'text'], ['role', 'text']] },
    { group: 'Body', fields: [['turn', 'range', -1, 1, 0.05], ['lean', 'range', -1, 1, 0.05], ['build', 'select', Object.keys(BUILDS)], ['height', 'range', -20, 20, 1], ['scale', 'range', 0.85, 1.15, 0.01], ['neck', 'range', 0.7, 1.4, 0.01], ['skin', 'color'], ['skinShade', 'color'], ['blushColor', 'color'], ['shadow', 'range', 0, 1, 0.05]] },
    { group: 'Head', fields: [['head.shape', 'select', Object.keys(HEADS)], ['head.width', 'range', 0.85, 1.15, 0.01], ['head.jaw', 'select', Object.keys(JAWS)], ['head.nose', 'select', Object.keys(NOSES)], ['head.noseSize', 'range', 0.7, 1.4, 0.01], ['head.ears', 'range', 0.7, 1.4, 0.01], ['head.age', 'range', 0, 1, 0.05], ['head.cheeks', 'range', 0, 1, 0.05], ['head.freckles', 'bool'], ['head.mole', 'bool'], ['head.gaunt', 'bool']] },
    { group: 'Eyes & brows', fields: [['eyes.shape', 'select', Object.keys(EYE_SHAPES)], ['eyes.color', 'color'], ['eyes.size', 'range', 0.8, 1.25, 0.01], ['eyes.spacing', 'range', 0.85, 1.15, 0.01], ['eyes.sleepy', 'range', 0, 1, 0.05], ['eyes.lashes', 'bool'], ['eyes.bags', 'bool'], ['brows.thick', 'range', 0.5, 1.8, 0.05], ['brows.y', 'range', -5, 5, 0.5], ['brows.color', 'color'], ['brows.bushy', 'bool'], ['lookSide', 'select', [1, -1]]] },
    { group: 'Mouth', fields: [['mouth.width', 'range', 0.75, 1.3, 0.01], ['mouth.lips', 'select', ['thin', 'full']], ['mouth.lipColor', 'color'], ['mouth.goldTooth', 'bool'], ['mouth.braces', 'bool']] },
    { group: 'Hair', fields: [['hair.style', 'select', HAIR_STYLES], ['hair.color', 'color'], ['hair.shade', 'color'], ['hair.temples', 'color'], ['hair.volume', 'range', 0.8, 1.3, 0.01], ['hair.length', 'range', -20, 20, 1], ['hair.hairline', 'range', -6, 16, 1], ['facialHair.beard', 'select', BEARDS], ['facialHair.mustache', 'select', MUSTACHES], ['facialHair.color', 'color']] },
    { group: 'Outfit', fields: [['outfit.top', 'select', TOPS], ['outfit.color', 'color'], ['outfit.shade', 'color'], ['outfit.shirt', 'color'], ['outfit.collar', 'select', ['shirt', 'open', 'crew', 'turtleneck']], ['outfit.trim', 'color'], ['outfit.tie', 'color'], ['outfit.bowtie', 'color'], ['outfit.scarf', 'color'], ['outfit.pocketSquare', 'color'], ['outfit.brooch', 'color'], ['outfit.pattern', 'select', ['none', 'stripes', 'pinstripe', 'plaid', 'dots', 'floral', 'tweed', 'knit']], ['outfit.patternColor', 'color']] },
    { group: 'Accessories', fields: [['acc.hat', 'select', HATS], ['acc.hatColor', 'color'], ['acc.hatTrim', 'color'], ['acc.hatPom', 'bool'], ['acc.glasses', 'select', GLASSES], ['acc.glassesColor', 'color'], ['acc.glassesOnHead', 'bool'], ['acc.glassesCord', 'bool'], ['acc.earrings', 'select', ['none', 'studs', 'stud1', 'pearls', 'hoops', 'drops']], ['acc.necklace', 'select', ['none', 'chain', 'thick', 'pearls', 'pendant', 'locket', 'cross', 'loupe']], ['acc.metal', 'color'], ['acc.gem', 'color'], ['acc.rings', 'range', 0, 3, 1], ['acc.strap', 'color'], ['acc.headphones', 'color']] },
    { group: 'Pose', fields: [['pose.hands', 'select', POSES], ['pose.handStyle', 'select', HAND_STYLES], ['pose.handSize', 'range', 0.8, 1.3, 0.01], ['pose.item', 'select', ITEMS], ['pose.itemMetal', 'color'], ['pose.itemGem', 'color'], ['pose.itemColor', 'color']] },
  ];

  G.DDRig = { render, normalize, randomSpec, rng, mix, shadeOf, EXPRESSIONS, EXPRESSION_NAMES: Object.keys(EXPRESSIONS), HAIR_STYLES, HAIR, TOPS, HATS, GLASSES, POSES, HAND_STYLES, ITEMS, BEARDS, MUSTACHES, HEADS, JAWS, NOSES, BUILDS, EYE_SHAPES, SCHEMA, DEFAULT, VB_W, VB_H, SILL_Y };
})(typeof globalThis !== 'undefined' ? globalThis : window);

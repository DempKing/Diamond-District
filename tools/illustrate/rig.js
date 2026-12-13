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
  const line = (d, sw = W.mid, col = INK, extra = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const ellD = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 1 0 ${f(x + rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 1 0 ${f(x - rx)} ${f(y)}Z`;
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
  const POSES = ['down', 'raise', 'clasped', 'hold', 'present'];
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
    pose: { hands: 'down', item: 'none', itemMetal: '#E8B83E', itemGem: '#B83A48', itemColor: '#3A2440' },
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
      const Rb = H.contour(v + 2, H.top, H.eyeY + 30, 8);
      const backR = [...Rb, P(H.cx + sideX + 4, 214), P(H.cx + sideX + 6, hem - 4), P(H.cx + sideX - 6, hem + 2, 1)];
      const back = [...M(H)(backR).reverse(), ...backR.slice(1)];
      const Rf = H.contour(v, H.top, H.eyeY + 26, 8);
      const fr = [...Rf, P(H.cx + sideX, 212), P(H.cx + sideX + 2, hem - 6), P(H.cx + sideX - 4, hem, 1), P(H.cx + H.C - 4, hem - 6, 1), P(H.cx + H.C - 2, 212), P(H.cx + H.hw(H.eyeY + 30) - 4, H.eyeY + 30), P(H.cx + H.T - 3, H.eyeY - 10), P(H.cx + H.T * 0.5, hl + 4), P(H.cx + 3, hl - 4, 1)];
      // right half closed through the top centre, mirrored for the left
      const rightHalf = [P(H.cx - 2, H.top - v - 0.5), ...fr.slice(1)];
      const strands = [
        [[[H.cx + H.T * 0.3, hl], [H.cx + H.T * 0.9, H.eyeY - 14], [H.cx + H.C + 4, H.eyeY + 40], [H.cx + H.C + 6, hem - 14]], 1.2],
        [[[H.cx - H.T * 0.3, hl], [H.cx - H.T * 0.9, H.eyeY - 14], [H.cx - H.C - 4, H.eyeY + 40], [H.cx - H.C - 6, hem - 14]], 1.2],
      ];
      return { back: [back], front: [rightHalf, M(H)(rightHalf)], strands, part: true };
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

  function drawEye(ctx, s, m, ex, side, E, look) {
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
    let g = `<g transform="translate(${f(ex)} ${f(m.eyeY)}) scale(${sx} 1)">`;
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
    return { svg: g, ew, eh, glint: [ex + hlx * sx, m.eyeY + hly, r * 0.3] };
  }

  function drawBrow(s, m, ex, side, b, col, ew, eh) {
    const th = s.brows.thick;
    const by = -eh - 9.5 + (s.brows.y || 0);
    const inner = [-ew - 1.5, by + 1 + b.in], mid = [ew * 0.15, by - 3.5 - b.arch * 2.4 + (b.in + b.out) * 0.45], outer = [ew + 4, by + 2.5 + b.out];
    let g = `<g transform="translate(${f(ex)} ${f(m.eyeY)}) scale(${side} 1)">`;
    const d = taperD([inner, mid, outer], 5.2 * th, 4.2 * th, 1.4);
    if (lum(col) > 0.5) g += `<path d="${d}" fill="${col}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
    else g += `<path d="${d}" fill="${col}"/>`;
    if (s.brows.bushy) {
      for (let i = 0; i < 4; i++) { const t = 0.15 + i * 0.22; const x = lerp(inner[0], outer[0], t), y = lerp(inner[1], outer[1], t) - Math.sin(t * Math.PI) * (3.5 + b.arch * 2.4); g += taper([[x, y + 1], [x + 3, y - 3], [x + 6, y - 4]], 1.6 * th, col, 1.6, 0.3); }
    }
    return g + '</g>';
  }

  function drawNose(ctx, s, m, skin, skinSh) {
    const N = NOSES[s.head.nose] || NOSES.button, k = s.head.noseSize || 1;
    const cx = m.cx + 1, top = m.eyeY + 3, tipY = m.noseY;
    const tr = N.tip * k, wing = N.wing * k, dr = N.droop * k;
    let g = '';
    // shade on the right flank of the bridge
    g += `<path d="${crPath([[cx + 2, top + 4], [cx + 5 + N.bridge * k, (top + tipY) / 2], [cx + tr + 1.5, tipY - 2], [cx + 2, tipY - tr * 0.6]], true)}" fill="${skinSh}" opacity="0.9"/>`;
    // tip blob
    const tipD = crPath([[cx - tr * 0.95, tipY - tr * 0.35], [cx - tr * 0.2, tipY - tr * 1.05], [cx + tr * 0.95, tipY - tr * 0.5], [cx + tr * 0.85, tipY + tr * 0.45 + dr * 0.4], [cx + 1, tipY + tr * 0.8 + dr], [cx - tr * 0.7, tipY + tr * 0.55 + dr * 0.4]], true);
    g += ctx.lit(tipD, { fill: skin, shade: skinSh, off: [2.6, 2.2], stroke: false, sil: false, rim: false });
    // nostril wings + underside line
    const bottom = [[cx - wing, tipY - 3], [cx - wing - 1, tipY + 3], [cx - wing * 0.45, tipY + 5.5 + dr * 0.3], [cx + 1, tipY + tr * 0.8 + dr + 0.5], [cx + wing * 0.5, tipY + 5.5 + dr * 0.3], [cx + wing + 1, tipY + 2], [cx + wing - 0.5, tipY - 3.5]];
    g += taper(bottom, 2.5, INK, 0.3, 0.4);
    // bridge line on the right
    g += taper([[cx + 3, top + 6], [cx + 5.5 + N.bridge * k, (top + tipY) / 2 + 2], [cx + tr * 0.9, tipY - tr * 0.45]], 1.9, INK, 0.2, 0.9);
    // nostrils
    g += `<ellipse cx="${f(cx - wing * 0.42)}" cy="${f(tipY + 3.4 + dr * 0.25)}" rx="${f(2.6 * k)}" ry="1.4" fill="${deepOf(skinSh)}" transform="rotate(-14 ${f(cx - wing * 0.42)} ${f(tipY + 3.4)})"/>`;
    g += `<ellipse cx="${f(cx + wing * 0.45)}" cy="${f(tipY + 3.4 + dr * 0.25)}" rx="${f(2.6 * k)}" ry="1.4" fill="${deepOf(skinSh)}" transform="rotate(14 ${f(cx + wing * 0.45)} ${f(tipY + 3.4)})"/>`;
    // highlight
    g += `<ellipse cx="${f(cx - tr * 0.35)}" cy="${f(tipY - tr * 0.45)}" rx="${f(tr * 0.32)}" ry="${f(tr * 0.22)}" fill="#FFF4E8" opacity="0.6"/>`;
    return g;
  }

  function drawMouth(ctx, s, m, kind, skinSh, look) {
    const w = 14.5 * s.mouth.width, cx = m.cx + 1, y = m.mouthY;
    const lipC = s.mouth.lipColor || mix(skinSh, '#B84A56', 0.3);
    const full = s.mouth.lips === 'full';
    let g = '';
    const lowerLip = (x0, x1, yy, h) => (full ? `<path d="M${f(x0)} ${f(yy)}C${f(x0 + 3)} ${f(yy + h)} ${f(x1 - 3)} ${f(yy + h)} ${f(x1)} ${f(yy)}Z" fill="${lipC}"/>` : '') + taper([[x0 + 4, yy + h * 0.9 + 1.5], [(x0 + x1) / 2, yy + h + 2], [x1 - 4, yy + h * 0.9 + 1.5]], full ? 1.4 : 1.6, INK, 0.2, 0.2, full ? 0.55 : 0.5);
    const teethWithClip = (d, ty1, ty2, extra = '') => {
      const id = ctx.id('mc');
      return `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="${MOUTH_DARK}"/><g clip-path="url(#${id})">${extra}<path d="M${f(cx - w - 6)} ${f(ty1 - 10)}H${f(cx + w + 6)}V${f(ty2)}Q${f(cx)} ${f(ty2 + 2)} ${f(cx - w - 6)} ${f(ty2)}Z" fill="#FFFDF5"/>${s.mouth.goldTooth ? `<rect x="${f(cx + w * 0.3)}" y="${f(ty1 - 8)}" width="5" height="${f(ty2 - ty1 + 8)}" fill="#E8B83E"/><rect x="${f(cx + w * 0.3 + 1)}" y="${f(ty1 - 6)}" width="1.4" height="${f(ty2 - ty1 + 4)}" fill="#FFF2B0"/>` : ''}${s.mouth.braces ? `<path d="M${f(cx - w)} ${f(ty2 - 2.5)}H${f(cx + w)}" stroke="#9AA4AE" stroke-width="1.6"/>` : ''}</g><path d="${d}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`;
    };
    if (kind === 'neutral') {
      if (full) g += `<path d="M${f(cx - w * 0.75)} ${f(y)}Q${f(cx - 4)} ${f(y - 5)} ${f(cx)} ${f(y - 2.6)}Q${f(cx + 4)} ${f(y - 5)} ${f(cx + w * 0.75)} ${f(y)}Z" fill="${lipC}" opacity="0.8"/>`;
      g += lowerLip(cx - w * 0.7, cx + w * 0.7, y + 1, 5.5);
      g += taper([[cx - w, y + 0.5], [cx - 3, y + 2.3], [cx + w, y - 0.5]], 2.8, INK, 1.4, 1.2);
    } else if (kind === 'smile') {
      const d = `M${f(cx - w - 3)} ${f(y - 3)}C${f(cx - w * 0.4)} ${f(y + 1.5)} ${f(cx + w * 0.4)} ${f(y + 1.5)} ${f(cx + w + 3)} ${f(y - 3)}C${f(cx + w * 0.75)} ${f(y + 16)} ${f(cx - w * 0.75)} ${f(y + 16)} ${f(cx - w - 3)} ${f(y - 3)}Z`;
      g += teethWithClip(d, y, y + 4.2, `<ellipse cx="${f(cx + 1)}" cy="${f(y + 13)}" rx="${f(w * 0.6)}" ry="5" fill="${TONGUE}"/>`);
      g += taper([[cx - w - 6, y - 6], [cx - w - 3, y - 3], [cx - w - 3.5, y + 1]], 1.6, INK, 0.3, 0.3);
      g += taper([[cx + w + 6, y - 6], [cx + w + 3, y - 3], [cx + w + 3.5, y + 1]], 1.6, INK, 0.3, 0.3);
      g += taper([[cx - 6, y + 17], [cx, y + 18.2], [cx + 6, y + 17]], 1.5, INK, 0.2, 0.2, 0.5);
    } else if (kind === 'grimace') {
      const d = `M${f(cx - w - 1)} ${f(y - 2)}Q${f(cx - w * 0.5)} ${f(y - 5)} ${f(cx)} ${f(y - 3)}Q${f(cx + w * 0.5)} ${f(y - 1)} ${f(cx + w + 1)} ${f(y - 3)}L${f(cx + w + 2)} ${f(y + 4)}Q${f(cx + w * 0.4)} ${f(y + 8)} ${f(cx)} ${f(y + 6)}Q${f(cx - w * 0.5)} ${f(y + 5)} ${f(cx - w - 2)} ${f(y + 6)}Z`;
      let extra = '';
      [-0.6, -0.2, 0.2, 0.6].forEach((t) => { extra += `<path d="M${f(cx + t * w)} ${f(y - 6)}V${f(y + 9)}" stroke="${INK}" stroke-width="1"/>`; });
      g += teethWithClip(d, y + 1.2, y + 12, extra).replace(`<path d="M${f(cx - w - 6)}`, `<path d="M${f(cx - w - 6)}`);
      g += `<path d="M${f(cx - w)} ${f(y + 1.4)}Q${f(cx)} ${f(y + 2.6)} ${f(cx + w)} ${f(y + 0.6)}" fill="none" stroke="${INK}" stroke-width="1.1"/>`;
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
      g += `<path d="${d}" fill="${MOUTH_DARK}" stroke="${INK}" stroke-width="2.4"/><ellipse cx="${f(cx + 0.5)}" cy="${f(y + 9.5)}" rx="4" ry="2.6" fill="${TONGUE}"/>`;
      g += `<path d="M${f(cx - 4.4)} ${f(y - 1.6)}Q${f(cx)} ${f(y - 3)} ${f(cx + 4.4)} ${f(y - 1.6)}L${f(cx + 3.6)} ${f(y + 0.4)}Q${f(cx)} ${f(y - 0.6)} ${f(cx - 3.6)} ${f(y + 0.4)}Z" fill="#FFFDF5"/>`;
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
  function fingerD(x, y, len, w, ang) { const a = ((ang - 90) * Math.PI) / 180; return capsuleD(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, w / 2); }
  function handOpen(ctx, sk, ss, rings, metal) {
    let g = '';
    [[-9.5, -8, 16, -10], [-3, -10, 20, -3], [3.6, -10, 19.5, 3], [10, -8, 15, 10]].forEach(([x, y, l, a]) => { g += ctx.lit(fingerD(x, y, l, 7.2, a), { fill: sk, shade: ss, off: [2, 1.6], sw: W.mid }); });
    g += ctx.lit(crPath([[-13.5, -9], [-4, -12], [8, -11.5], [14, -7], [14.5, 5], [9, 15], [-6, 16], [-14, 6]], true), { fill: sk, shade: ss, off: [4, 3], sw: W.mid });
    g += taper([[-8, 2], [-2, 5], [7, 3]], 1.1, INK, 0.2, 0.2, 0.5) + taper([[-6, 9], [0, 7], [6, 10]], 1, INK, 0.2, 0.2, 0.35);
    g += ctx.lit(fingerD(-12, 5, 15, 8, -55), { fill: sk, shade: ss, off: [2, 2], sw: W.mid });
    if (rings > 0) g += `<rect x="1" y="-14.5" width="5.4" height="3" rx="1" fill="${metal}" stroke="${INK}" stroke-width="0.9" transform="rotate(3 3.6 -13)"/>`;
    if (rings > 1) g += `<rect x="7.4" y="-12.5" width="5.2" height="3" rx="1" fill="${metal}" stroke="${INK}" stroke-width="0.9" transform="rotate(10 10 -11)"/><circle cx="10" cy="-12.4" r="1.6" fill="#BFE8F5" stroke="${INK}" stroke-width="0.6"/>`;
    return g;
  }
  function handFistUp(ctx, sk, ss, rings, metal, item) {
    let g = '';
    g += ctx.lit(capsuleD(-6, -6, -4, -24, 3.7), { fill: sk, shade: ss, off: [2, 1.5], sw: W.mid });
    g += ctx.lit(crPath([[-13, -6], [-2, -11], [10, -9], [14, 2], [10, 14], [-7, 14], [-14, 5]], true), { fill: sk, shade: ss, off: [4, 3], sw: W.mid });
    g += [-2, 4, 10].map((yy) => taper([[-14, yy], [-9, yy - 1.2], [-4, yy + 0.2]], 1.2, INK, 0.3, 0.3, 0.75)).join('');
    if (item) g += item;
    g += ctx.lit(capsuleD(9, -1, 3.5, -22, 4), { fill: sk, shade: ss, off: [2, 1.5], sw: W.mid });
    if (rings > 0) g += `<path d="M-13.5 -1.5L-8.5 -2.6L-8 0.6L-13.2 1.6Z" fill="${metal}" stroke="${INK}" stroke-width="0.9"/>`;
    return g;
  }
  function handsClasped(ctx, sk, ss, rings, metal) {
    let g = '';
    g += ctx.lit(crPath([[0, -11], [16, -13], [25, -4], [22, 11], [6, 14], [-2, 6]], true), { fill: sk, shade: ss, off: [4, 3], sw: W.mid });
    g += [[-18, -12], [-11, -13], [-4, -12]].map(([x, y]) => ctx.lit(capsuleD(x, y + 18, x + 6, y, 3.6), { fill: sk, shade: ss, off: [1.8, 1.6], sw: W.fine })).join('');
    g += ctx.lit(crPath([[-24, -2], [-14, -8], [2, -7], [6, 4], [2, 14], [-18, 15], [-25, 8]], true), { fill: sk, shade: ss, off: [4, 3], sw: W.mid });
    g += [-16, -9, -2].map((x) => taper([[x, -5], [x + 1, 2], [x + 0.5, 8]], 1.1, INK, 0.3, 0.3, 0.7)).join('');
    g += ctx.lit(capsuleD(-8, -8, 8, -15, 3.8), { fill: sk, shade: ss, off: [1.6, 1.6], sw: W.mid });
    if (rings > 0) g += `<path d="M-11.5 -2.5L-6.5 -2.5L-6.5 0.5L-11.5 0.5Z" fill="${metal}" stroke="${INK}" stroke-width="0.9"/><circle cx="-9" cy="-3" r="1.7" fill="#BFE8F5" stroke="${INK}" stroke-width="0.6"/>`;
    if (rings > 1) g += `<path d="M-18.5 -1.5L-13.5 -1.5L-13.5 1.5L-18.5 1.5Z" fill="${metal}" stroke="${INK}" stroke-width="0.9"/>`;
    if (rings > 2) g += `<path d="M10 -9L14 -10L14.5 -7L10.5 -6Z" fill="${metal}" stroke="${INK}" stroke-width="0.9"/>`;
    return g;
  }
  function handCup(ctx, sk, ss, rings, metal) {
    let g = '';
    g += ctx.lit(crPath([[-17, -3], [-4, -7], [12, -8], [19, -3], [14, 6], [-2, 12], [-15, 9]], true), { fill: sk, shade: ss, off: [4, 3], sw: W.mid });
    g += [-4, 0, 4].map((yy) => taper([[2, yy - 4], [10, yy - 5], [16, yy - 3]], 1.1, INK, 0.3, 0.3, 0.7)).join('');
    g += ctx.lit(capsuleD(-11, -4, 3, -9, 3.6), { fill: sk, shade: ss, off: [1.6, 1.6], sw: W.mid });
    if (rings > 0) g += `<path d="M7 -2L10 -2.5L10.5 1L7.5 1.5Z" fill="${metal}" stroke="${INK}" stroke-width="0.9"/>`;
    return g;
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
    const cx = 130, nb = 212, S = b.S, nw = b.n * (s.neck || 1);
    const R = [P(cx, nb - 4), P(cx + nw + 3, nb - 7), P(cx + nw + 22, nb + 1), P(cx + S - 16, nb + 9), P(cx + S - 2, nb + 25), P(cx + S + 4, nb + 52)];
    if (b.heavy) R.push(P(cx + S + 12, nb + 92));
    R.push(P(cx + S + 6, 346, 1), P(cx, 352));
    const pts = [...R, ...mirX(cx)(R.slice(1, -1)).reverse()];
    return { cx, nb, S, nw, heavy: !!b.heavy, d: crPath(pts, true) };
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
      behindNeck += `<path d="M${f(cx - nw - 4)} ${f(nb - 22)}Q${f(cx)} ${f(nb - 30)} ${f(cx + nw + 4)} ${f(nb - 22)}L${f(cx + nw + 2)} ${f(nb)}L${f(cx - nw - 2)} ${f(nb)}Z" fill="${deepOf(coat)}"/>`;
    }
    if (s.acc.headphones) behindNeck += line(`M${f(cx - nw - 12)} ${f(nb + 2)}Q${f(cx)} ${f(nb - 36)} ${f(cx + nw + 12)} ${f(nb + 2)}`, 5.5, INK) + line(`M${f(cx - nw - 12)} ${f(nb + 2)}Q${f(cx)} ${f(nb - 36)} ${f(cx + nw + 12)} ${f(nb + 2)}`, 3, s.acc.headphones);
    // torso
    const torsoExtra = `<ellipse cx="${f(cx + 8)}" cy="${f(nb + 2)}" rx="${f(nw + 22)}" ry="15" fill="${coatSh}"/>` +
      `<path d="M${f(cx + S - 22)} ${f(nb + 34)}C${f(cx + S - 18)} ${f(nb + 60)} ${f(cx + S - 16)} ${f(nb + 90)} ${f(cx + S - 14)} 340L${f(cx + S + 20)} 340L${f(cx + S + 20)} ${f(nb + 20)}Z" fill="${coatSh}"/>`;
    g += ctx.lit(B.d, { fill: coat, shade: coatSh, off: [10, 4], pattern: pat, extra: torsoExtra, sw: W.main });
    // arm seams + folds (arms hang at the sides)
    [-1, 1].forEach((sg) => {
      g += taper([[cx + sg * (S - 20), nb + 32], [cx + sg * (S - 18), nb + 70], [cx + sg * (S - 15), 336]], 2.2, INK, 0.4, 1.6);
      g += taper([[cx + sg * (S - 24), nb + 40], [cx + sg * (S - 34), nb + 54], [cx + sg * (S - 36), nb + 70]], 1.4, INK, 0.2, 0.2, 0.6);
      g += taper([[cx + sg * (S - 6), nb + 40], [cx + sg * (S - 8), nb + 64]], 1.2, INK, 0.2, 0.2, 0.5);
    });
    if (top === 'track') [-1, 1].forEach((sg) => { g += `<path d="M${f(cx + sg * (S - 2))} ${f(nb + 28)}L${f(cx + sg * (S + 5))} 340M${f(cx + sg * (S - 8))} ${f(nb + 24)}L${f(cx + sg * (S - 2))} 340" stroke="${trim}" stroke-width="3.2"/>`; });
    if (top === 'puffer') { for (let i = 0; i < 4; i++) { const y = nb + 26 + i * 28; g += taper([[cx - S - 2, y + 4], [cx - S * 0.5, y - 2], [cx, y], [cx + S * 0.5, y - 2], [cx + S + 2, y + 4]], 1.6, INK, 0.3, 0.3, 0.8); } }
    g = behindNeck + g;
    // neck (open-bottom outline) + head cast shadow
    const neckD = crPath([P(cx - nw, m.chinY - 34), P(cx - nw - 1, nb - 6), P(cx - nw - 4, nb + 14, 1), P(cx + nw + 4, nb + 14, 1), P(cx + nw + 1, nb - 6), P(cx + nw, m.chinY - 34)], true);
    const neckX = `<path d="${m.d}" fill="${col.skinSh}" transform="translate(3 9)"/>` + (s.head.age > 0.55 ? taper([[cx - 6, m.chinY + 6], [cx - 7, nb - 6]], 1.1, INK, 0.2, 0.2, 0.45) + taper([[cx + 7, m.chinY + 6], [cx + 6, nb - 8]], 1.1, INK, 0.2, 0.2, 0.45) : '');
    g += ctx.lit(neckD, { fill: col.skin, shade: col.skinSh, off: [5, 0], stroke: false, extra: neckX });
    g += line(`M${f(cx - nw)} ${f(m.chinY - 20)}Q${f(cx - nw - 1)} ${f(nb - 8)} ${f(cx - nw - 3)} ${f(nb + 2)}`, W.main) + line(`M${f(cx + nw)} ${f(m.chinY - 20)}Q${f(cx + nw + 1)} ${f(nb - 8)} ${f(cx + nw + 3)} ${f(nb + 2)}`, W.main);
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
        if (o.tie && o.collar === 'shirt') inner += ctx.lit(crPath([P(cx - 5, nb + 4, 1), P(cx + 5, nb + 4, 1), P(cx + 9, nb + 62, 1), P(cx, nb + 74, 1), P(cx - 9, nb + 62, 1)], true), { fill: o.tie, off: [4, 2], sw: W.mid, sil: false, pattern: null, extra: `<path d="M${f(cx - 10)} ${f(nb + 20)}L${f(cx + 10)} ${f(nb + 30)}M${f(cx - 10)} ${f(nb + 34)}L${f(cx + 10)} ${f(nb + 44)}" stroke="${mix(o.tie, '#FFF6E8', 0.35)}" stroke-width="2.2"/>` });
        inner += shirtCollar(o.collar === 'open' ? 4 : 0);
        if (o.tie && o.collar === 'shirt') inner += ctx.lit(crPath([P(cx - 6, nb - 3, 1), P(cx + 6, nb - 3, 1), P(cx + 4, nb + 7, 1), P(cx - 4, nb + 7, 1)], true), { fill: o.tie, off: [2, 1], sw: W.mid, sil: false });
        if (o.bowtie) inner += ctx.lit(crPath([P(cx - 14, nb - 4, 1), P(cx, nb + 2), P(cx + 14, nb - 4, 1), P(cx + 13, nb + 9, 1), P(cx, nb + 4), P(cx - 13, nb + 9, 1)], true), { fill: o.bowtie === true ? '#7A2A3A' : o.bowtie, off: [2, 2], sw: W.mid, sil: false }) + `<rect x="${f(cx - 3.5)}" y="${f(nb - 2)}" width="7" height="8" rx="2" fill="${shadeOf(o.bowtie === true ? '#7A2A3A' : o.bowtie)}" stroke="${INK}" stroke-width="1.4"/>`;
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
      inner += ctx.lit(band, { fill: bandCol, shade: shadeOf(bandCol), off: [3, 2], sw: W.mid, sil: false, extra: top === 'sweater' ? [-0.7, -0.35, 0, 0.35, 0.7].map((t) => `<path d="M${f(cx + t * (nw + 6))} ${f(nb - 8)}L${f(cx + t * (nw + 5))} ${f(nb + 18)}" stroke="${shadeOf(bandCol)}" stroke-width="1.2"/>`).join('') : '' });
      if (top === 'sweater' && o.collar === 'shirt') inner += shirtCollar(2);
      if (top === 'blouse') {
        [-1, 1].forEach((sg) => { inner += ctx.lit(crPath([P(cx + sg * 2, nb + 8, 1), P(cx + sg * (nw + 2), nb - 9), P(cx + sg * (nw + 18), nb + 2), P(cx + sg * (nw + 10), nb + 18), P(cx + sg * 8, nb + 18)], true), { fill: shirt, shade: shirtSh, off: [3, 3], sw: W.mid, sil: false, extra: `<path d="M${f(cx + sg * (nw + 1))} ${f(nb - 4)}Q${f(cx + sg * (nw + 14))} ${f(nb + 4)} ${f(cx + sg * (nw + 8))} ${f(nb + 14)}" fill="none" stroke="${o.trim || shirtSh}" stroke-width="1.4" stroke-dasharray="2 2"/>` }); });
        inner += [nb + 26, nb + 42, nb + 58].map((y) => `<circle cx="${cx}" cy="${y}" r="2.2" fill="${o.trim || '#FFFFFF'}" stroke="${INK}" stroke-width="1"/>`).join('');
      }
      if (top === 'hoodie') {
        [-1, 1].forEach((sg) => { inner += line(`M${f(cx + sg * 8)} ${f(nb + 8)}Q${f(cx + sg * 10)} ${f(nb + 30)} ${f(cx + sg * 8)} ${f(nb + 48)}`, 3.6, INK) + line(`M${f(cx + sg * 8)} ${f(nb + 8)}Q${f(cx + sg * 10)} ${f(nb + 30)} ${f(cx + sg * 8)} ${f(nb + 48)}`, 1.8, o.trim || '#F2E6D0') + `<rect x="${f(cx + sg * 8 - 2)}" y="${f(nb + 46)}" width="4" height="7" rx="1" fill="#9AA4AE" stroke="${INK}" stroke-width="1"/>`; });
      }
      if (top === 'jacket' || top === 'track' || top === 'puffer') {
        const open = top === 'puffer' ? 0 : 8;
        // jacket fronts with zipper and stand collar
        [-1, 1].forEach((sg) => {
          const d = crPath([P(cx + sg * (nw + 2), nb - 18, 1), P(cx + sg * (nw + 16), nb - 12, 1), P(cx + sg * (nw + 22), nb + 6, 1), P(cx + sg * (open + 1), nb + 14, 1), P(cx + sg * (open - 1), nb - 2, 1)], true);
          outer += ctx.lit(d, { fill: top === 'track' ? coat : top === 'puffer' ? coat : trim, shade: sg > 0 ? deepOf(coat) : coatSh, off: [3, 3], sw: W.mid, sil: false, extra: top === 'jacket' ? [0.3, 0.6].map((t) => `<path d="M${f(cx + sg * (nw + 2 + t * 18))} ${f(nb - 18)}L${f(cx + sg * (open + t * 14))} ${f(nb + 14)}" stroke="${coatSh}" stroke-width="1"/>`).join('') : '' });
          outer += line(`M${f(cx + sg * (open + 1))} ${f(nb + 14)}L${f(cx + sg * (open + 3))} 336`, W.mid);
        });
        outer += line(`M${f(cx - open + 3)} ${f(nb + 18)}L${f(cx - open + 4)} 336`, 1.6, '#9AA4AE', ' stroke-dasharray="1.6 1.8"');
        outer += `<rect x="${f(cx - open)}" y="${f(nb + 18)}" width="4" height="9" rx="1.2" fill="#BFC6CC" stroke="${INK}" stroke-width="1"/>`;
        if (top !== 'puffer') outer += `<path d="M${f(cx - S + 26)} ${f(nb + 46)}h22v4h-22z" fill="${coatSh}" stroke="${INK}" stroke-width="1.2"/>`;
      }
      if (top === 'tshirt' && o.trim) inner += `<path d="M${f(cx - 16)} ${f(nb + 36)}l16 -8l16 8l-16 8z" fill="${o.trim}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
    }
    // ---- outer pieces (lapels, cardigan edges)
    if (top === 'coat' || top === 'suit') {
      const wide = top === 'coat' ? 1.2 : 1;
      [-1, 1].forEach((sg) => {
        const d = crPath([P(cx + sg * (nw + 6), nb - 12, 1), P(cx + sg * 4, nb + 70, 1), P(cx + sg * 30 * wide, nb + 40, 1), P(cx + sg * 36 * wide, nb + 20, 1), P(cx + sg * 27 * wide, nb + 17, 1), P(cx + sg * (nw + 22), nb - 2)], true);
        outer += ctx.lit(d, { fill: sg > 0 ? coatSh : coat, shade: sg > 0 ? deepOf(coat) : coatSh, off: [4, 3], sw: W.mid, sil: false, pattern: pat });
        outer += taper([[cx + sg * (nw + 8), nb - 6], [cx + sg * 14, nb + 30], [cx + sg * 6, nb + 64]], 1.2, INK, 0.2, 0.2, 0.4);
      });
      outer += [nb + 82, nb + 104].map((y) => `<circle cx="${cx - 6}" cy="${y}" r="3.2" fill="${shadeOf(coat)}" stroke="${INK}" stroke-width="1.3"/>`).join('');
      if (o.pocketSquare) outer += `<path d="M${f(cx - S + 32)} ${f(nb + 42)}l5 -8l4 5l4 -6l4 9z" fill="${o.pocketSquare}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/><path d="M${f(cx - S + 30)} ${f(nb + 42)}h22" stroke="${INK}" stroke-width="1.6"/>`;
    }
    if (top === 'cardigan') {
      [-1, 1].forEach((sg) => {
        const d = crPath([P(cx + sg * (nw + 6), nb - 10, 1), P(cx + sg * (nw + 14), nb - 8, 1), P(cx + sg * 12, nb + 80, 1), P(cx + sg * 3, nb + 80, 1)], true);
        outer += ctx.lit(d, { fill: trim, shade: shadeOf(trim), off: [2, 2], sw: W.mid, sil: false, extra: [0.25, 0.5, 0.75].map((t) => `<path d="M${f(cx + sg * lerp(nw + 6, 3, t))} ${f(lerp(nb - 10, nb + 80, t))}l${sg * 9} 0" stroke="${shadeOf(trim)}" stroke-width="1"/>`).join('') });
      });
      outer += [nb + 30, nb + 52].map((y) => `<circle cx="${cx + 8}" cy="${y}" r="2.6" fill="${o.trim ? shadeOf(o.trim) : '#E8D6A8'}" stroke="${INK}" stroke-width="1.2"/>`).join('');
    }
    if (o.brooch) outer += `<circle cx="${f(cx - 30)}" cy="${f(nb + 22)}" r="4.5" fill="${o.brooch}" stroke="${INK}" stroke-width="1.4"/><circle cx="${f(cx - 30)}" cy="${f(nb + 22)}" r="6.5" fill="none" stroke="${s.acc.metal}" stroke-width="1.8"/>${sparkle(cx - 25, nb + 16, 3)}`;
    return { body: g, inner, outer, neckD };
  }

  function drawNecklace(s, B) {
    const cx = B.cx, nb = B.nb, nw = B.nw, kind = s.acc.necklace, metal = s.acc.metal;
    if (!kind || kind === 'none') return '';
    const d = `M${f(cx - nw - 3)} ${f(nb - 4)}Q${f(cx)} ${f(nb + 32)} ${f(cx + nw + 3)} ${f(nb - 4)}`;
    if (kind === 'pearls') {
      let g = '';
      for (let i = 0; i <= 12; i++) { const t = i / 12, x = (1 - t) * (1 - t) * (cx - nw - 3) + 2 * (1 - t) * t * cx + t * t * (cx + nw + 3), y = (1 - t) * (1 - t) * (nb - 4) + 2 * (1 - t) * t * (nb + 32) + t * t * (nb - 4); g += `<circle cx="${f(x)}" cy="${f(y)}" r="2.6" fill="#F4EEE4" stroke="${INK}" stroke-width="0.9"/><circle cx="${f(x - 0.8)}" cy="${f(y - 0.8)}" r="0.8" fill="#FFFFFF"/>`; }
      return g;
    }
    let g = line(d, 3.8, INK) + line(d, 2, metal, ' stroke-dasharray="2.4 1.2"');
    if (kind === 'thick') g = line(d.replace(`${f(nb + 32)}`, `${f(nb + 38)}`), 6.4, INK) + line(d.replace(`${f(nb + 32)}`, `${f(nb + 38)}`), 4, metal, ' stroke-dasharray="3.4 1.4"') + sparkle(cx + 10, nb + 16, 4);
    if (kind === 'pendant') g += `<path d="M${f(cx)} ${f(nb + 12)}l5 6l-5 8l-5 -8z" fill="${s.acc.gem}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>` + sparkle(cx + 6, nb + 14, 3);
    if (kind === 'loupe') g = line(`M${f(cx - nw - 3)} ${f(nb - 4)}Q${f(cx - 4)} ${f(nb + 44)} ${f(cx + nw + 3)} ${f(nb - 4)}`, 2.4, INK) + `<g transform="translate(${cx + 4} ${nb + 34})"><path d="M-6 -4L6 -4L7 8L-7 8Z" fill="#2A2630" stroke="${INK}" stroke-width="1.6"/><ellipse cx="0" cy="8" rx="7" ry="2.6" fill="#BFE0EA" stroke="${INK}" stroke-width="1.4"/></g>`;
    if (kind === 'cross' || kind === 'locket') g += kind === 'locket' ? `<ellipse cx="${cx}" cy="${nb + 18}" rx="5" ry="6" fill="${metal}" stroke="${INK}" stroke-width="1.4"/>` : `<path d="M${cx - 1.5} ${nb + 11}h3v4h4v3h-4v7h-3v-7h-4v-3h4z" fill="${metal}" stroke="${INK}" stroke-width="1"/>`;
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
      return { kind, c, csh, crown, front: [{ d: bill, fill: csh, shade: deepOf(c), off: [5, 3] }], brimY, shadowD: bill, details: `<path d="M${cx} ${m.top - 7}L${f(cx - m.T * 0.45)} ${brimY}M${cx} ${m.top - 7}L${f(cx + m.T * 0.45)} ${brimY}" stroke="${csh}" stroke-width="1.4" fill="none"/><circle cx="${cx}" cy="${m.top - 8}" r="3.6" fill="${c}" stroke="${INK}" stroke-width="1.4"/>` + (s.acc.hatTrim ? `<circle cx="${cx}" cy="${brimY - 15}" r="7" fill="${s.acc.hatTrim}" stroke="${INK}" stroke-width="1.4"/><path d="M${cx - 3} ${brimY - 15}l3 -4l3 4l-3 4z" fill="${c}"/>` : '') };
    }
    if (kind === 'beanie') {
      const by = brimY + 3;
      const crown = crPath(crownTo(9, by, 6), true);
      const cuff = crPath([P(cx - m.hw(by) - 11, by - 14, 1), P(cx, by - 18), P(cx + m.hw(by) + 11, by - 14, 1), P(cx + m.hw(by) + 10, by + 2, 1), P(cx, by - 1), P(cx - m.hw(by) - 10, by + 2, 1)], true);
      let ribs = ''; for (let i = -6; i <= 6; i++) ribs += `<path d="M${f(cx + i * (m.T + 10) / 6.5)} ${f(by - 18)}L${f(cx + i * (m.T + 10) / 6.5)} ${f(by + 2)}" stroke="${csh}" stroke-width="1.3"/>`;
      const pom = s.acc.hatPom ? [{ d: ellD(cx, m.top - 16, 11, 9.5), fill: s.acc.hatTrim || c, back: true }] : [];
      return { kind, c, csh, crown, front: [{ d: cuff, fill: c, extra: ribs, off: [4, 3] }], back: pom, brimY: by, shadowD: cuff, details: `<path d="M${f(cx - m.T * 0.5)} ${f(m.top)}Q${cx} ${f(m.top - 12)} ${f(cx + m.T * 0.5)} ${f(m.top)}" stroke="${csh}" stroke-width="1.2" fill="none"/>` };
    }
    if (kind === 'flatcap') {
      const crown = crPath([P(cx - m.T - 9, brimY, 1), P(cx - m.T - 7, m.top + 18), P(cx - m.T * 0.3, m.top - 2), P(cx + m.T * 0.6, m.top - 4), P(cx + m.T + 14, m.top + 12), P(cx + m.T + 9, brimY, 1), P(cx, brimY + 3)], true);
      const brim = crPath([P(cx - m.T - 2, brimY - 2, 1), P(cx, brimY + 12), P(cx + m.T + 2, brimY - 2, 1), P(cx, brimY + 4)], true);
      return { kind, c, csh, crown, front: [{ d: brim, fill: csh, shade: deepOf(c), off: [4, 2] }], brimY, shadowD: brim, pattern: 'tweed', details: `<path d="M${f(cx - m.T + 2)} ${f(brimY - 2)}Q${f(cx)} ${f(m.top + 18)} ${f(cx + m.T + 6)} ${f(brimY - 4)}" stroke="${csh}" stroke-width="1.4" fill="none"/><circle cx="${cx + 2}" cy="${brimY - 6}" r="2.4" fill="${csh}" stroke="${INK}" stroke-width="1"/>` };
    }
    if (kind === 'fedora') {
      const by = brimY - 2;
      const crown = crPath([P(cx - m.T + 1, by, 1), P(cx - m.T + 2, m.top + 4), P(cx - m.T * 0.4, m.top - 12), P(cx, m.top - 6), P(cx + m.T * 0.4, m.top - 12), P(cx + m.T - 2, m.top + 4), P(cx + m.T - 1, by, 1)], true);
      const band = crPath([P(cx - m.T + 1, by - 11, 1), P(cx + m.T - 1, by - 11, 1), P(cx + m.T - 1, by, 1), P(cx - m.T + 1, by, 1)], true);
      const brim = crPath([P(cx - m.T - 30, by + 2, 1), P(cx, by - 9), P(cx + m.T + 30, by + 2, 1), P(cx, by + 15)], true);
      return { kind, c, csh, crown, front: [{ d: band, fill: s.acc.hatTrim || '#3A2A2A', off: [3, 2] }, { d: brim, fill: c, off: [8, 3] }], brimY: by + 4, shadowD: brim, details: `<path d="M${cx} ${m.top - 6}L${cx - 1} ${by - 14}" stroke="${csh}" stroke-width="1.6"/>` };
    }
    if (kind === 'bucket') {
      const crown = crPath(crownTo(8, brimY - 2, -2), true);
      const brim = crPath([P(cx - m.hw(brimY) - 10, brimY - 6, 1), P(cx, brimY - 3), P(cx + m.hw(brimY) + 10, brimY - 6, 1), P(cx + m.hw(brimY) + 24, brimY + 12, 1), P(cx, brimY + 18), P(cx - m.hw(brimY) - 24, brimY + 12, 1)], true);
      return { kind, c, csh, crown, front: [{ d: brim, fill: c, off: [7, 3], extra: `<path d="M${f(cx - m.hw(brimY) - 18)} ${f(brimY + 8)}Q${cx} ${f(brimY + 12)} ${f(cx + m.hw(brimY) + 18)} ${f(brimY + 8)}" fill="none" stroke="${csh}" stroke-width="1.1" stroke-dasharray="2 2"/>` }], brimY: brimY + 6, shadowD: brim, details: '' };
    }
    if (kind === 'beret') {
      const crown = crPath([P(cx - m.T - 16, m.top + 16), P(cx - m.T * 0.4, m.top - 10), P(cx + m.T * 0.6, m.top - 12), P(cx + m.T + 18, m.top + 6), P(cx + m.T + 10, m.top + 20), P(cx, m.top + 22)], true);
      return { kind, c, csh, crown, front: [], brimY: m.top + 16, shadowD: crown, partial: true, details: `<path d="M${cx + 6} ${m.top - 11}l2 -6" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>` };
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

  function drawGlasses(s, m, es, onHead) {
    const kind = s.acc.glasses, gc = s.acc.glassesColor || '#3A2A22';
    if (!kind || kind === 'none') return '';
    const y = onHead ? m.hl - 4 : m.eyeY + (kind === 'half' ? 5 : 0.5);
    const lens = (x, side) => {
      let d;
      if (kind === 'round') d = ellD(x, y, 12.5, 12);
      else if (kind === 'square') d = crPath([P(x - 14, y - 10, 1), P(x + 14, y - 10, 1), P(x + 14, y + 9, 1), P(x - 14, y + 9, 1)], true);
      else if (kind === 'cat') { const o = side; d = crPath([P(x - 13 * o, y - 7), P(x, y - 9), P(x + 16 * o, y - 14, 1), P(x + 13 * o, y + 3), P(x + 4 * o, y + 10), P(x - 9 * o, y + 8)], true); }
      else if (kind === 'half') d = `M${f(x - 13)} ${f(y - 2)}L${f(x + 13)} ${f(y - 2)}Q${f(x + 13)} ${f(y + 10)} ${f(x)} ${f(y + 10)}Q${f(x - 13)} ${f(y + 10)} ${f(x - 13)} ${f(y - 2)}Z`;
      else if (kind === 'shades') d = crPath([P(x - 14, y - 8), P(x + 14 * 0.2, y - 9), P(x + 15, y - 6), P(x + 11, y + 9), P(x - 2, y + 11), P(x - 13, y + 5)].map((p) => (side < 0 ? [2 * x - p[0], p[1]] : p)), true);
      return d;
    };
    const lx = m.cx - es, rx = m.cx + es;
    const dark = kind === 'shades';
    let g = '';
    // temples to the ears
    if (!onHead) g += line(`M${f(lx - 13)} ${f(y - 3)}L${f(m.cx - m.C + 1)} ${f(m.eyeY - 1)}M${f(rx + 13)} ${f(y - 3)}L${f(m.cx + m.C - 1)} ${f(m.eyeY - 1)}`, 2.2, INK);
    [[lx, -1], [rx, 1]].forEach(([x, side]) => {
      const d = lens(x, side);
      g += `<path d="${d}" fill="${dark ? '#2A2630' : '#DDF0F4'}" fill-opacity="${dark ? 0.92 : 0.16}"/>`;
      g += `<path d="M${f(x - 8)} ${f(y + 5)}L${f(x + 1)} ${f(y - 7)}L${f(x + 5)} ${f(y - 7)}L${f(x - 4)} ${f(y + 5)}Z" fill="#FFFFFF" opacity="${dark ? 0.35 : 0.5}"/>`;
      g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${kind === 'half' ? 3.4 : 4.2}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${gc}" stroke-width="${kind === 'half' ? 1.4 : 2}" stroke-linejoin="round"/>`;
    });
    const by = kind === 'half' ? y - 1 : y - 3;
    g += `<path d="M${f(lx + 12)} ${f(by)}Q${m.cx} ${f(by - 4)} ${f(rx - 12)} ${f(by)}" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/><path d="M${f(lx + 12)} ${f(by)}Q${m.cx} ${f(by - 4)} ${f(rx - 12)} ${f(by)}" fill="none" stroke="${gc}" stroke-width="1.6" stroke-linecap="round"/>`;
    if (s.acc.glassesCord && !onHead) [-1, 1].forEach((sg) => { const dd = `M${f(m.cx + sg * (m.C - 1))} ${f(m.eyeY)}C${f(m.cx + sg * (m.C + 7))} ${f(m.eyeY + 22)} ${f(m.cx + sg * (m.C + 2))} ${f(m.chinY - 10)} ${f(m.cx + sg * (m.C + 1))} ${f(m.chinY - 16)}`; g += line(dd, 2.4, INK) + line(dd, 1.0, s.acc.metal); });
    return g;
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
    const m = headModel(s);
    const N = NOSES[s.head.nose] || NOSES.button;
    m.noseY = m.eyeY + 27 * N.len * (s.head.noseSize || 1) * 0.92 + 3;
    m.mouthY = Math.max(m.noseY + 15, lerp(m.noseY, m.chinY, 0.42));
    const B = torsoModel(s, m);
    const skin = s.skin, skinSh = s.skinShade || shadeOf(skin);
    const col = { skin, skinSh };
    const hairC = s.hair.color, hairSh = s.hair.shade || shadeOf(hairC), hairHi = lightOf(hairC, lum(hairC) < 0.25 ? 0.32 : 0.5);
    const fhC = s.facialHair.color || hairC;
    const look = [E.look[0] * (s.lookSide || 1), E.look[1]];
    const es = 19 * (s.eyes.spacing || 1);
    const hat = hatModel(s, m);
    const hairFn = HAIR[s.hair.style] || HAIR.crop;
    const hs = { volume: s.hair.volume || 1, length: s.hair.length || 0 };
    const hair = hairFn(m, hs);
    const toD = (x) => (typeof x === 'string' ? x : x.d ? x.d : crPath(x, true));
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

    // ---------- head layers (rotated with expression)
    const sil = { headBack: [], body: [], head: [], front: [] };
    let headBack = '', head = '', front = '', fx = '';
    // hair back + hood back
    ctx.sil = sil.headBack;
    if (hat && hat.hood) headBack += ctx.lit(hat.backD, { fill: hat.csh, shade: deepOf(hat.c), off: [10, 6] });
    if (hat && hat.back) hat.back.forEach((b) => { headBack += ctx.lit(b.d, { fill: b.fill, off: [4, 3] }); });
    {
      const tmp = []; ctx.sil = tmp;
      let hb = '';
      if (!(hat && hat.hood)) {
        (hair.back || []).forEach((p) => { hb += ctx.lit(toD(p), { fill: hairSh, shade: deepOf(hairC), off: [8, 5], sw: p.sw || W.main }); });
        (hair.backStrands || []).forEach(([pts, w]) => { hb += taper(pts, w + 0.6, deepOf(hairC), 0.2, 0.2); });
        if (hair.tie) hb += `<circle cx="${f(hair.tie[0])}" cy="${f(hair.tie[1])}" r="4.5" fill="${s.acc.hatTrim || '#C04A5A'}" stroke="${INK}" stroke-width="1.6"/>`;
      }
      headBack += hairMask ? `<g${hairMask}>${hb}</g>` : hb;
      sil.headBack.push(hairMask ? `<g${hairMask}>${tmp.join('')}</g>` : tmp.join(''));
    }

    // ---------- body
    ctx.sil = sil.body;
    const body = drawBody(ctx, s, m, B, col);
    let bodySvg = body.body + body.inner + drawNecklace(s, B) + body.outer;
    if (s.outfit.scarf) {
      const sc = s.outfit.scarf, nb = B.nb, nw = B.nw, cx = B.cx;
      bodySvg += ctx.lit(crPath([P(cx - nw - 14, nb - 14), P(cx, nb - 2), P(cx + nw + 14, nb - 14), P(cx + nw + 18, nb + 4), P(cx, nb + 16), P(cx - nw - 18, nb + 4)], true), { fill: sc, off: [4, 4], sil: false, sw: W.mid });
      bodySvg += ctx.lit(crPath([P(cx - 22, nb + 4, 1), P(cx - 6, nb + 8, 1), P(cx - 9, nb + 64, 1), P(cx - 25, nb + 60, 1)], true), { fill: sc, off: [4, 3], sil: false, sw: W.mid, extra: `<path d="M${cx - 24} ${nb + 50}L${cx - 8} ${nb + 54}" stroke="${shadeOf(sc)}" stroke-width="3"/>` });
    }
    if (s.acc.strap) { const cx = B.cx, nb = B.nb; bodySvg += ctx.lit(crPath([P(cx - B.S + 6, nb + 6, 1), P(cx - B.S + 24, nb + 2, 1), P(cx + B.S - 4, 300, 1), P(cx + B.S - 22, 310, 1)], true), { fill: s.acc.strap, off: [3, 3], sil: false, sw: W.mid }) + `<rect x="${f(cx - 6)}" y="${f(nb + 54)}" width="13" height="10" rx="2" fill="#BFC6CC" stroke="${INK}" stroke-width="1.4" transform="rotate(38 ${cx} ${nb + 59})"/>`; }
    if (s.acc.headphones) { const cx = B.cx, nb = B.nb, nw = B.nw; [-1, 1].forEach((sg) => { bodySvg += ctx.lit(ellD(cx + sg * (nw + 12), nb + 2, 9, 11), { fill: s.acc.headphones, off: [3, 2], sil: false, sw: W.mid, extra: `<ellipse cx="${cx + sg * (nw + 12) - 1}" cy="${nb}" rx="4" ry="5" fill="${shadeOf(s.acc.headphones)}"/>` }); }); }

    // ---------- head
    ctx.sil = sil.head;
    // double chin sits under the head outline
    if (m.jaw.dbl || B.heavy) head += ctx.lit(crPath([P(m.cx - m.Ch - 12, m.chinY - 12), P(m.cx, m.chinY + 9), P(m.cx + m.Ch + 12, m.chinY - 12)], true), { fill: skin, shade: skinSh, off: [3, 3] });
    // ears
    const earK = s.head.ears || 1;
    const earX = m.cx + m.hw(m.eyeY + 8) - 3;
    const earD = crPath([P(earX, m.eyeY - 3), P(earX + 9 * earK, m.eyeY - 8 * earK), P(earX + 14 * earK, m.eyeY + 3), P(earX + 11 * earK, m.eyeY + 17 * earK), P(earX + 4 * earK, m.eyeY + 25 * earK), P(earX - 1, m.eyeY + 22)], true);
    const earIn = taper([[earX + 8 * earK, m.eyeY - 2], [earX + 10.5 * earK, m.eyeY + 8], [earX + 4 * earK, m.eyeY + 16 * earK]], 1.6, INK, 0.3, 0.3) + `<path d="M${f(earX + 2)} ${f(m.eyeY + 2)}Q${f(earX + 8 * earK)} ${f(m.eyeY + 4)} ${f(earX + 4)} ${f(m.eyeY + 14 * earK)}Z" fill="${skinSh}"/>`;
    const earR = ctx.lit(earD, { fill: skin, shade: skinSh, off: [3, 2], extra: '' }) + earIn;
    ctx.silT = `translate(${2 * m.cx} 0) scale(-1 1)`;
    const earLsvg = ctx.lit(earD, { fill: skin, shade: skinSh, off: [-1, 2], rim: false }); ctx.silT = null;
    head += `<g transform="translate(${2 * m.cx} 0) scale(-1 1)">${earLsvg}${earIn}</g>` + earR;
    const lobe = [earX + 5 * earK, m.eyeY + 23 * earK];
    // face skin with cast shadows from hair / hat
    let faceX = '';
    (hair.front || []).forEach((p) => { if (!(hat && hat.hood)) faceX += `<path d="${toD(p)}" fill="${skinSh}" transform="translate(3 6)"${hairMask}/>`; });
    if (hat && hat.shadowD) faceX += `<path d="${hat.shadowD}" fill="${skinSh}" transform="translate(2 8)"/>`;
    if (hat && hat.hood) faceX += `<path d="M0 0H260V${f(m.hl + 4)}Q${m.cx} ${f(m.hl + 16)} 0 ${f(m.hl + 4)}Z" fill="${skinSh}"/>`;
    if (s.head.cheeks) faceX += `<ellipse cx="${m.cx - es - 4}" cy="${m.eyeY + 22}" rx="12" ry="7" fill="${s.blushColor}" opacity="${0.3 * s.head.cheeks}"/><ellipse cx="${m.cx + es + 4}" cy="${m.eyeY + 22}" rx="12" ry="7" fill="${s.blushColor}" opacity="${0.3 * s.head.cheeks}"/>`;
    if (s.head.gaunt) faceX += `<path d="M${m.cx - m.C + 6} ${m.eyeY + 18}Q${m.cx - m.C + 12} ${m.mouthY} ${m.cx - m.J + 8} ${m.chinY - 22}L${m.cx - m.C + 2} ${m.chinY - 30}Z" fill="${skinSh}" opacity="0.7"/>`;
    head += ctx.lit(m.d, { fill: skin, shade: skinSh, off: [9, 6], extra: faceX, sw: 2.7 });
    if (hair.shine) head += taper([[m.cx - m.T * 0.6, m.top + 18], [m.cx - m.T * 0.35, m.top + 8], [m.cx - m.T * 0.05, m.top + 5]], 4.5, '#FFF6EC', 0.4, 0.4, 0.55) + `<circle cx="${f(m.cx + m.T * 0.15)}" cy="${f(m.top + 6)}" r="1.8" fill="#FFF6EC" opacity="0.55"/>`;
    // stubble / beard shadow
    if (s.facialHair.beard === 'stubble') {
      const sd = beardShape(m, 'short', 0);
      const id = ctx.id('st');
      ctx.defs.push(`<pattern id="${id}" width="3.4" height="3.4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.55" fill="${deepOf(fhC)}"/><circle cx="2.7" cy="2.6" r="0.5" fill="${deepOf(fhC)}"/></pattern>`);
      head += `<path d="${sd}" fill="${fhC}" opacity="0.2"/><path d="${sd}" fill="url(#${id})" opacity="0.6"/>`;
    }
    // wrinkles & age lines
    const lines = E.lines || [];
    if (ageK > 0.5 || lines.includes('forehead') || lines.includes('worry')) {
      const n = ageK > 0.7 || lines.includes('forehead') ? 3 : 2;
      for (let i = 0; i < n; i++) { const y = m.hl + 6 + i * 6.5, wv = lines.includes('worry') ? 4 : 1.5; head += taper([[m.cx - 18 + i * 2, y + 1], [m.cx - 6, y - wv * 0.3], [m.cx, y + (lines.includes('worry') ? -wv : 0)], [m.cx + 7, y - wv * 0.3], [m.cx + 18 - i * 2, y + 1]], 1.3, INK, 0.2, 0.2, 0.45); }
    }
    if (lines.includes('furrow')) head += taper([[m.cx - 4, m.eyeY - 19], [m.cx - 3, m.eyeY - 12]], 1.4, INK, 0.2, 0.2, 0.6) + taper([[m.cx + 4, m.eyeY - 19], [m.cx + 3.5, m.eyeY - 12]], 1.4, INK, 0.2, 0.2, 0.6);
    if (ageK > 0.3) [-1, 1].forEach((sg) => { for (let i = 0; i < (ageK > 0.6 ? 3 : 2); i++) head += taper([[m.cx + sg * (es + 13), m.eyeY - 2 + i * 4], [m.cx + sg * (es + 18), m.eyeY - 3 + i * 6]], 1.1, INK, 0.2, 0.2, 0.45); });
    const wingX = (N.wing * (s.head.noseSize || 1));
    if (ageK > 0.35 || lines.includes('smile') || lines.includes('smile1')) {
      [-1, 1].forEach((sg) => { if (lines.includes('smile1') && sg < 0 && ageK <= 0.35) return; head += taper([[m.cx + sg * (wingX + 3), m.noseY - 2], [m.cx + sg * (wingX + 8), m.noseY + 8], [m.cx + sg * (14.5 * s.mouth.width + 5), m.mouthY + 6]], 1.5, INK, 0.2, 0.3, 0.55); });
    }
    if (ageK > 0.7) [-1, 1].forEach((sg) => { head += taper([[m.cx + sg * (m.J - 6), m.mouthY + 2], [m.cx + sg * (m.J - 8), m.chinY - 16]], 1.2, INK, 0.2, 0.2, 0.4); });
    if (m.jaw.cleft) head += taper([[m.cx + 1, m.chinY - 10], [m.cx + 1, m.chinY - 3]], 1.5, INK, 0.2, 0.6, 0.6);
    if (s.head.freckles) { const r = rng((s.id || 'x') + 'fr'); for (let i = 0; i < 18; i++) { const sg = i % 2 ? 1 : -1; head += `<circle cx="${f(m.cx + sg * (8 + r() * 26))}" cy="${f(m.eyeY + 12 + r() * 14)}" r="${f(0.8 + r() * 0.7)}" fill="${deepOf(skinSh)}" opacity="0.55"/>`; } }
    if (s.head.mole) head += `<circle cx="${f(m.cx + 21)}" cy="${f(m.mouthY - 5)}" r="1.6" fill="${deepOf(skinSh)}"/>`;
    // beards behind the mouth
    if (['goatee', 'short', 'full'].includes(s.facialHair.beard)) head += ctx.lit(beardShape(m, s.facialHair.beard, s.facialHair.beard === 'goatee' ? 2 : 0), { fill: fhC, shade: shadeOf(fhC), off: [5, 4], sw: W.mid, sil: s.facialHair.beard === 'full', extra: [-12, -4, 4, 12].map((x) => taper([[m.cx + x, m.mouthY + 12], [m.cx + x * 1.1, m.chinY]], 1, shadeOf(fhC), 0.2, 0.2)).join('') });
    // eyes
    const eyeL = drawEye(ctx, s, m, m.cx - es, -1, E, look), eyeR = drawEye(ctx, s, m, m.cx + es, 1, E, look);
    head += eyeL.svg + eyeR.svg;
    // mouth, mustache, nose
    head += drawMouth(ctx, s, m, E.mouth, skinSh, look[0]);
    if (s.facialHair.mustache && s.facialHair.mustache !== 'none') head += ctx.lit(mustacheShape(m, s.facialHair.mustache), { fill: fhC, shade: shadeOf(fhC), off: [3, 3], sw: W.mid, sil: false, extra: taper([[m.cx - 8, m.noseY + 7], [m.cx - 13, m.mouthY - 2]], 1, shadeOf(fhC)) + taper([[m.cx + 9, m.noseY + 7], [m.cx + 14, m.mouthY - 2]], 1, shadeOf(fhC)) });
    head += drawNose(ctx, s, m, skin, skinSh);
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
        if (hairPat) tmpl = '';
        if (hair.temples && s.hair.temples) { const tc = s.hair.temples; [-1, 1].forEach((sg) => { tmpl += `<path d="${crPath([[m.cx + sg * (m.hw(m.tY - 8) + 12), m.tY - 10], [m.cx + sg * (m.hw(m.eyeY) + 12), m.eyeY + 4], [m.cx + sg * (m.hw(m.eyeY) - 3), m.eyeY + 4], [m.cx + sg * (m.hw(m.tY) - 2), m.tY]], true)}" fill="${tc}"/>` + taper([[m.cx + sg * (m.hw(m.tY - 4) + 2), m.tY - 4], [m.cx + sg * (m.hw(m.tY + 10) + 2), m.tY + 10]], 1.2, shadeOf(tc)); }); }
        if (hairPat) hf += ctx.lit(d, { fill: hairC, shade: hairSh, off: [4, 3], stroke: false, sil: false, rim: false, extra: '' }).replace('<g clip-path', '<g opacity="0.75" clip-path');
        else hf += ctx.lit(d, { fill: hairC, shade: hairSh, off: [7, 5], sw: p.sw || W.main, extra: tmpl + hlx + hl2 });
      });
      (hair.strands || []).forEach(([pts, w]) => { hf += taper(pts, w + 0.4, deepOf(hairC), 0.2, 0.2, 0.8); });
      (hair.extraFront || []).forEach((p) => { hf += ctx.lit(toD(p), { fill: hairC, shade: hairSh, off: [3, 3], sw: p.sw || W.mid }); });
      if (hair.wisps) [-1, 1].forEach((sg) => { hf += taper([[m.cx + sg * (m.T - 2), m.tY + 4], [m.cx + sg * (m.T + 1), m.eyeY + 4], [m.cx + sg * (m.T - 3), m.eyeY + 16]], 1.5, hairC === '#FFFFFF' ? INK : shadeOf(hairC), 0.3, 0.3); });
      if (hair.part) hf += taper([[m.cx + 1, m.hl - 3], [m.cx, m.top + 4], [m.cx - 1, m.top - 2]], 1.5, deepOf(hairC), 0.4, 0.2);
      if (s.hair.style === 'buzz') { const r = rng((s.id || 'b') + 'bz'); for (let i = 0; i < 70; i++) { const x = m.cx + (r() * 2 - 1) * m.T * 0.95, y = m.top + 3 + r() * (m.hl - m.top); if (Math.abs(x - m.cx) < m.hw(y) - 3) hf += `<circle cx="${f(x)}" cy="${f(y)}" r="0.7" fill="${deepOf(hairC)}" opacity="0.6"/>`; } }
      head += hairMask ? `<g${hairMask}>${hf}</g>` : hf;
      sil.head.push(hairMask ? `<g${hairMask}>${tmp.join('')}</g>` : tmp.join(''));
      ctx.sil = sil.head;
    }
    // brows over the hair (comic convention), then glasses
    const browC = s.brows.color || (lum(hairC) > 0.55 ? mix(hairC, INK, 0.25) : mix(hairC, INK, 0.55));
    const bL = E.browL || E.brow, bR = E.browR || E.brow;
    head += drawBrow(s, m, m.cx - es, -1, bL, browC, eyeL.ew, eyeL.eh) + drawBrow(s, m, m.cx + es, 1, bR, browC, eyeR.ew, eyeR.eh);
    // half-in-shadow overlay (hood / mysterious)
    if (s.shadow > 0) {
      const id = ctx.clip(m.d);
      const gv = ctx.id('sg'), gh = ctx.id('sh');
      ctx.defs.push(`<linearGradient id="${gv}" x1="0" y1="${m.top}" x2="0" y2="${m.mouthY}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1A1026" stop-opacity="${f(0.7 * s.shadow)}"/><stop offset="0.55" stop-color="#1A1026" stop-opacity="${f(0.5 * s.shadow)}"/><stop offset="0.75" stop-color="#1A1026" stop-opacity="${f(0.12 * s.shadow)}"/><stop offset="1" stop-color="#1A1026" stop-opacity="0"/></linearGradient><linearGradient id="${gh}" x1="${m.cx - 10}" y1="0" x2="${m.cx + 40}" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1A1026" stop-opacity="0"/><stop offset="1" stop-color="#1A1026" stop-opacity="${f(0.35 * s.shadow)}"/></linearGradient>`);
      head += `<g clip-path="url(#${id})"><rect x="0" y="0" width="260" height="320" fill="url(#${gv})"/><rect x="0" y="0" width="260" height="320" fill="url(#${gh})"/></g>`;
      [eyeL, eyeR].forEach((e) => { head += `<circle cx="${f(e.glint[0])}" cy="${f(e.glint[1])}" r="${f(e.glint[2] * 1.1)}" fill="#FFFFFF"/>`; });
    }
    if (!s.acc.glassesOnHead) head += drawGlasses(s, m, es, false);
    // earrings
    const er = s.acc.earrings;
    if (er && er !== 'none') {
      [[2 * m.cx - lobe[0], -1], [lobe[0], 1]].forEach(([x, sg]) => {
        const y = lobe[1];
        if (er === 'studs') head += `<circle cx="${f(x)}" cy="${f(y)}" r="3.4" fill="${s.acc.gem}" stroke="${INK}" stroke-width="1.4"/><circle cx="${f(x - 1)}" cy="${f(y - 1)}" r="1" fill="#FFFFFF"/>`;
        else if (er === 'pearls') head += `<circle cx="${f(x)}" cy="${f(y)}" r="3.8" fill="#F4EEE4" stroke="${INK}" stroke-width="1.4"/><circle cx="${f(x - 1.2)}" cy="${f(y - 1.2)}" r="1.2" fill="#FFFFFF"/>`;
        else if (er === 'hoops') head += `<circle cx="${f(x + sg * 1)}" cy="${f(y + 7)}" r="7.5" fill="none" stroke="${INK}" stroke-width="4"/><circle cx="${f(x + sg * 1)}" cy="${f(y + 7)}" r="7.5" fill="none" stroke="${s.acc.metal}" stroke-width="2"/><path d="M${f(x - 5)} ${f(y + 4)}Q${f(x - 4)} ${f(y + 1)} ${f(x - 1)} ${f(y)}" stroke="#FFF6D8" stroke-width="1" fill="none"/>`;
        else if (er === 'drops') head += line(`M${f(x)} ${f(y)}L${f(x)} ${f(y + 7)}`, 1.6, s.acc.metal) + `<path d="M${f(x)} ${f(y + 6)}Q${f(x + 5)} ${f(y + 13)} ${f(x)} ${f(y + 16)}Q${f(x - 5)} ${f(y + 13)} ${f(x)} ${f(y + 6)}Z" fill="${s.acc.gem}" stroke="${INK}" stroke-width="1.3"/>` + sparkle(x + 4, y + 8, 2.6);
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
    if (s.acc.glassesOnHead) head += drawGlasses({ ...s, acc: { ...s.acc, glasses: s.acc.glasses === 'none' ? 'shades' : s.acc.glasses } }, m, es, true);
    // expression effects
    if (E.blush) head += [-1, 1].map((sg) => `<ellipse cx="${f(m.cx + sg * (es + 5))}" cy="${f(m.eyeY + 21)}" rx="10" ry="5.5" fill="${s.blushColor}" opacity="0.42"/>` + [0, 1, 2].map((i) => taper([[m.cx + sg * (es + 5) - 5 + i * 4, m.eyeY + 24], [m.cx + sg * (es + 5) - 2 + i * 4, m.eyeY + 18]], 1, mix(s.blushColor, INK, 0.3), 0.3, 0.3, 0.7)).join('')).join('');
    if (E.sweat) {
      const sx = m.cx + m.T + 6, sy = m.top + 42;
      head += `<path d="M${f(sx)} ${f(sy - 9)}Q${f(sx + 8)} ${f(sy + 3)} ${f(sx)} ${f(sy + 6)}Q${f(sx - 8)} ${f(sy + 3)} ${f(sx)} ${f(sy - 9)}Z" fill="#A9DDF0" stroke="${INK}" stroke-width="1.8"/><path d="M${f(sx - 2)} ${f(sy - 1)}Q${f(sx - 3)} ${f(sy + 2)} ${f(sx - 1)} ${f(sy + 3)}" stroke="#FFFFFF" stroke-width="1.2" fill="none"/>`;
      head += `<path d="M${f(sx - 4)} ${f(sy + 14)}Q${f(sx)} ${f(sy + 20)} ${f(sx - 4)} ${f(sy + 22)}Q${f(sx - 8)} ${f(sy + 20)} ${f(sx - 4)} ${f(sy + 14)}Z" fill="#A9DDF0" stroke="${INK}" stroke-width="1.4"/>`;
    }
    if (E.pop) { const ty = m.top - (hat ? 26 : 16) - (['afro', 'bun', 'quiff'].includes(s.hair.style) && !hat ? 22 : 0); [[-34, -2, -44, -12], [0, -8, 0, -20], [34, -2, 44, -12]].forEach(([x1, y1, x2, y2]) => { head += taper([[m.cx + x1, ty + y1], [m.cx + x2, ty + y2]], 3, INK, 2.6, 0.6); }); }

    // ---------- front: hands + items
    ctx.sil = sil.front;
    const pose = s.pose.hands, rings = s.acc.rings || 0, metal = s.acc.metal, sleeve = s.outfit.color, slSh = s.outfit.shade || shadeOf(sleeve);
    const cuffCol = ['coat', 'suit'].includes(s.outfit.top) ? s.outfit.shirt : s.outfit.top === 'track' ? s.outfit.trim || '#FFFFFF' : mix(sleeve, '#22181A', 0.15);
    const bare = ['tshirt', 'dress'].includes(s.outfit.top);
    const arm = (x0, y0, x1, y1, w0 = 19, w1 = 12) => bare ? ctx.lit(sleeveD(x0, y0, x1, y1, w0 - 5, w1 - 2), { fill: skin, shade: skinSh, off: [6, 3], sw: W.main }) : ctx.lit(sleeveD(x0, y0, x1, y1, w0, w1), { fill: sleeve, shade: slSh, off: [7, 3], sw: W.main, extra: taper([[lerp(x0, x1, 0.45) - 8, lerp(y0, y1, 0.45)], [lerp(x0, x1, 0.5), lerp(y0, y1, 0.5) + 4], [lerp(x0, x1, 0.55) + 8, lerp(y0, y1, 0.5)]], 1.3, INK, 0.2, 0.2, 0.5) }) + ctx.lit(cuffD(x0, y0, x1, y1, w1, 7), { fill: cuffCol, off: [3, 2], sw: W.mid, sil: false });
    const item = s.pose.item && s.pose.item !== 'none' ? drawItem(ctx, s.pose.item, s.pose) : '';
    const tg = (t, fn) => { ctx.silT = t; const out = fn(); ctx.silT = null; return `<g transform="${t}">${out}</g>`; };
    if (pose === 'raise') {
      const hx0 = Math.min(m.cx + m.C + 42, 222), hy = m.eyeY + 52;
      front += arm(m.cx + B.S - 4, 345, hx0 + 4, hy + 17, 20, 11);
      front += tg(`translate(${f(hx0)} ${f(hy)}) rotate(8) scale(1.18)`, () => handOpen(ctx, skin, skinSh, rings, metal));
    } else if (pose === 'clasped') {
      front += arm(m.cx - B.S + 8, 345, m.cx - 22, 254, 20, 12) + arm(m.cx + B.S - 8, 345, m.cx + 22, 254, 20, 12);
      front += tg(`translate(${m.cx} 240) scale(1.15)`, () => handsClasped(ctx, skin, skinSh, rings, metal));
      if (item) front += `<g transform="translate(${m.cx + 2} 224) scale(0.9)">${item}</g>`;
    } else if (pose === 'hold') {
      const hx0 = m.cx - 46, hy = 236;
      front += arm(m.cx - B.S + 6, 345, hx0 - 2, hy + 22, 20, 12);
      front += tg(`translate(${hx0} ${hy}) rotate(-6) scale(1.15)`, () => handFistUp(ctx, skin, skinSh, rings, metal, item ? `<g transform="translate(0 -28)">${item}</g>` : ''));
    } else if (pose === 'present') {
      front += arm(m.cx - B.S + 8, 345, m.cx - 26, 256, 20, 12) + arm(m.cx + B.S - 8, 345, m.cx + 26, 256, 20, 12);
      if (item) front += `<g transform="translate(${m.cx} 226)">${item}</g>`;
      front += tg(`translate(${m.cx - 14} 244) scale(1.12)`, () => handCup(ctx, skin, skinSh, rings, metal)) + tg(`translate(${m.cx + 14} 244) scale(-1.12 1.12)`, () => handCup(ctx, skin, skinSh, rings > 1 ? 1 : 0, metal));
    }

    // ---------- assemble
    const tilt = E.tilt || 0, dy = E.dy || 0;
    const headT = `translate(0 ${dy}) rotate(${tilt} ${m.cx} ${m.chinY + 6})`;
    const fig = `translate(130 320) scale(${s.scale || 1}) translate(-130 ${-320 + (s.height || 0)})`;
    const gid = ctx.id('grain');
    const grainDef = `<filter id="${gid}" x="0" y="0" width="260" height="320" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="4" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.12  0 0 0 0 0.07  0 0 0 0 0.08  1.5 0 0 0 -0.88" result="dark"/><feComposite in="dark" in2="SourceGraphic" operator="in" result="d2"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 0.96  0 0 0 0 0.88  -1.3 0 0 0 0.48" result="lite"/><feComposite in="lite" in2="SourceGraphic" operator="in" result="l2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="d2"/><feMergeNode in="l2"/></feMerge></filter>`;
    const silSvg = `<g fill="${INK}" stroke="${INK}" stroke-width="${W.sil}" stroke-linejoin="round"><g transform="${headT}">${sil.headBack.join('')}</g>${sil.body.join('')}<g transform="${headT}">${sil.head.join('')}</g>${sil.front.join('')}</g>`;
    const width = opts.width || (opts.height ? (opts.height * VB_W) / VB_H : VB_W * 2), height = opts.height || (width * VB_H) / VB_W;
    let guide = '';
    if (opts.sill) guide = `<rect x="0" y="${SILL_Y}" width="260" height="${VB_H - SILL_Y}" fill="#3A2416" opacity="0.55"/><path d="M0 ${SILL_Y}H260" stroke="#E8B83E" stroke-width="1.2" stroke-dasharray="4 3"/>`;
    const bg = opts.background ? `<rect width="260" height="320" fill="${opts.background}"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}" height="${f(height)}" viewBox="0 0 ${VB_W} ${VB_H}" data-character="${s.id}" data-expression="${exprName}">` +
      `<defs>${grain ? grainDef : ''}${ctx.defs.join('')}</defs>${bg}` +
      `<g id="${uid}-figure" transform="${fig}"${grain ? ` filter="url(#${gid})"` : ''}>` +
      `<g id="${uid}-silhouette">${silSvg}</g>` +
      `<g id="${uid}-head-back" transform="${headT}">${headBack}</g>` +
      `<g id="${uid}-body">${bodySvg}</g>` +
      `<g id="${uid}-head" transform="${headT}">${head}</g>` +
      `<g id="${uid}-hands">${front}${fx}</g>` +
      `</g>${guide}</svg>`;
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
      pose: { hands: pick(POSES), item: pick(ITEMS.slice(1)) },
    });
  }

  // ---------------------------------------------------------------- editor schema
  const SCHEMA = [
    { group: 'Identity', fields: [['id', 'text'], ['name', 'text'], ['role', 'text']] },
    { group: 'Body', fields: [['build', 'select', Object.keys(BUILDS)], ['height', 'range', -20, 20, 1], ['scale', 'range', 0.85, 1.15, 0.01], ['neck', 'range', 0.7, 1.4, 0.01], ['skin', 'color'], ['skinShade', 'color'], ['blushColor', 'color'], ['shadow', 'range', 0, 1, 0.05]] },
    { group: 'Head', fields: [['head.shape', 'select', Object.keys(HEADS)], ['head.width', 'range', 0.85, 1.15, 0.01], ['head.jaw', 'select', Object.keys(JAWS)], ['head.nose', 'select', Object.keys(NOSES)], ['head.noseSize', 'range', 0.7, 1.4, 0.01], ['head.ears', 'range', 0.7, 1.4, 0.01], ['head.age', 'range', 0, 1, 0.05], ['head.cheeks', 'range', 0, 1, 0.05], ['head.freckles', 'bool'], ['head.mole', 'bool'], ['head.gaunt', 'bool']] },
    { group: 'Eyes & brows', fields: [['eyes.shape', 'select', Object.keys(EYE_SHAPES)], ['eyes.color', 'color'], ['eyes.size', 'range', 0.8, 1.25, 0.01], ['eyes.spacing', 'range', 0.85, 1.15, 0.01], ['eyes.sleepy', 'range', 0, 1, 0.05], ['eyes.lashes', 'bool'], ['eyes.bags', 'bool'], ['brows.thick', 'range', 0.5, 1.8, 0.05], ['brows.y', 'range', -5, 5, 0.5], ['brows.color', 'color'], ['brows.bushy', 'bool'], ['lookSide', 'select', [1, -1]]] },
    { group: 'Mouth', fields: [['mouth.width', 'range', 0.75, 1.3, 0.01], ['mouth.lips', 'select', ['thin', 'full']], ['mouth.lipColor', 'color'], ['mouth.goldTooth', 'bool'], ['mouth.braces', 'bool']] },
    { group: 'Hair', fields: [['hair.style', 'select', HAIR_STYLES], ['hair.color', 'color'], ['hair.shade', 'color'], ['hair.temples', 'color'], ['hair.volume', 'range', 0.8, 1.3, 0.01], ['hair.length', 'range', -20, 20, 1], ['hair.hairline', 'range', -6, 16, 1], ['facialHair.beard', 'select', BEARDS], ['facialHair.mustache', 'select', MUSTACHES], ['facialHair.color', 'color']] },
    { group: 'Outfit', fields: [['outfit.top', 'select', TOPS], ['outfit.color', 'color'], ['outfit.shade', 'color'], ['outfit.shirt', 'color'], ['outfit.collar', 'select', ['shirt', 'open', 'crew', 'turtleneck']], ['outfit.trim', 'color'], ['outfit.tie', 'color'], ['outfit.bowtie', 'color'], ['outfit.scarf', 'color'], ['outfit.pocketSquare', 'color'], ['outfit.brooch', 'color'], ['outfit.pattern', 'select', ['none', 'stripes', 'pinstripe', 'plaid', 'dots', 'floral', 'tweed', 'knit']], ['outfit.patternColor', 'color']] },
    { group: 'Accessories', fields: [['acc.hat', 'select', HATS], ['acc.hatColor', 'color'], ['acc.hatTrim', 'color'], ['acc.hatPom', 'bool'], ['acc.glasses', 'select', GLASSES], ['acc.glassesColor', 'color'], ['acc.glassesOnHead', 'bool'], ['acc.glassesCord', 'bool'], ['acc.earrings', 'select', ['none', 'studs', 'stud1', 'pearls', 'hoops', 'drops']], ['acc.necklace', 'select', ['none', 'chain', 'thick', 'pearls', 'pendant', 'locket', 'cross', 'loupe']], ['acc.metal', 'color'], ['acc.gem', 'color'], ['acc.rings', 'range', 0, 3, 1], ['acc.strap', 'color'], ['acc.headphones', 'color']] },
    { group: 'Pose', fields: [['pose.hands', 'select', POSES], ['pose.item', 'select', ITEMS], ['pose.itemMetal', 'color'], ['pose.itemGem', 'color'], ['pose.itemColor', 'color']] },
  ];

  G.DDRig = { render, normalize, randomSpec, rng, mix, shadeOf, EXPRESSIONS, EXPRESSION_NAMES: Object.keys(EXPRESSIONS), HAIR_STYLES, HAIR, TOPS, HATS, GLASSES, POSES, ITEMS, BEARDS, MUSTACHES, HEADS, JAWS, NOSES, BUILDS, EYE_SHAPES, SCHEMA, DEFAULT, VB_W, VB_H, SILL_Y };
})(typeof globalThis !== 'undefined' ? globalThis : window);

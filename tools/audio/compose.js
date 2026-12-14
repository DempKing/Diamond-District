// Diamond District: the score and sound effects, written as code and rendered offline with WebAudio.
// Every piece here is original: chord changes, melodies and drum parts are written out below.
// render.cjs opens render.html in headless Chromium, calls renderItem(name) and encodes the result to MP3.
'use strict';
const SR = 44100;
const TAIL = 4; // seconds rendered past the loop point (reverb and release tails); the game overlaps it with the next pass

// ---------- small helpers ----------
let rng = mkRng(1);
let PROBE = false; // true while measuring a piece's length: skip the costly sample generation
function mkRng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const R = (a, b) => a + (b - a) * rng();
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const PCN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function nm(s) { const m = /^([A-G])(#|b)?(-?\d)$/.exec(s); if (!m) throw new Error('bad note ' + s); return 12 * (+m[3] + 1) + PCN[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); }

// ---------- the mixing desk ----------
function Desk(ctx) {
  const X = { ctx };
  X.master = ctx.createGain(); X.master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 2.5; comp.attack.value = 0.02; comp.release.value = 0.3;
  X.master.connect(comp); comp.connect(ctx.destination);
  X.rev = ctx.createConvolver(); X.rev.buffer = impulse(ctx, 3.2, 3.2);
  const rr = ctx.createGain(); rr.gain.value = 0.5; X.rev.connect(rr); rr.connect(X.master);
  X.noise = (() => { const b = ctx.createBuffer(1, SR * 2, SR), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1; return b; })();
  X.bus = (gain = 1, o = {}) => {
    const inp = ctx.createGain(); let node = inp;
    const filt = (type, f, q = 0.5) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; node.connect(b); node = b; };
    if (o.lp) filt('lowpass', o.lp, o.lpq ?? 0.5);
    if (o.hp) filt('highpass', o.hp);
    if (o.trem) { const g = ctx.createGain(); g.gain.value = 1 - o.trem; const l = ctx.createOscillator(); l.frequency.value = o.tremRate || 5; const lg = ctx.createGain(); lg.gain.value = o.trem; l.connect(lg); lg.connect(g.gain); l.start(0); node.connect(g); node = g; }
    const p = ctx.createStereoPanner(); p.pan.value = o.pan || 0;
    if (o.autopan) { const l = ctx.createOscillator(); l.frequency.value = o.panRate || 0.25; const lg = ctx.createGain(); lg.gain.value = o.autopan; l.connect(lg); lg.connect(p.pan); l.start(0); }
    node.connect(p);
    const out = ctx.createGain(); out.gain.value = gain; p.connect(out); out.connect(X.master);
    if (o.send) { const s = ctx.createGain(); s.gain.value = o.send; out.connect(s); s.connect(X.rev); }
    return inp;
  };
  return X;
}
function impulse(ctx, len, decay) {
  const n = Math.floor(len * SR), b = ctx.createBuffer(2, n, SR);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / n; lp += (rng() * 2 - 1 - lp) * (0.85 - 0.72 * t); d[i] = i < SR * 0.012 ? 0 : lp * Math.pow(1 - t, decay); }
  }
  return b;
}
function env(g, t, peak, att, tau, end, rel = 0.08) {
  const p = g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + att); p.setTargetAtTime(0, t + att, tau);
  if (end != null) p.setTargetAtTime(0, Math.max(end, t + att), rel);
}
function osc(ctx, type, f, t, stop) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(stop); return o; }

// ---------- instruments: (X, out, time, midi, duration seconds, velocity 0..1) ----------
const I = {};
I.ep = (X, dst, t, m, dur, v = 0.6) => { // FM electric piano
  const c = X.ctx, f = mtof(m), stop = t + dur + 1.5;
  const car = osc(c, 'sine', f, t, stop), mod = osc(c, 'sine', f, t, stop), mg = c.createGain();
  car.detune.value = R(-3, 3);
  mg.gain.setValueAtTime(f * (0.7 + 1.5 * v), t); mg.gain.setTargetAtTime(f * 0.16, t, 0.13);
  mod.connect(mg); mg.connect(car.frequency);
  const a = c.createGain(); env(a, t, 0.2 * v, 0.003, 1.9 * Math.pow(2, -(m - 60) / 24), t + dur, 0.09); car.connect(a); a.connect(dst);
  const tine = osc(c, 'sine', f * 7.02, t, t + 0.4), tg = c.createGain(); env(tg, t, 0.025 * v, 0.001, 0.035); tine.connect(tg); tg.connect(dst);
};
I.vib = (X, dst, t, m, dur, v = 0.6) => { // vibraphone (bus adds the motor tremolo)
  const c = X.ctx, f = mtof(m), k = Math.pow(2, -(m - 72) / 24);
  [[1, 1, 2.4 * k], [4, 0.22, 0.3 * k], [10.1, 0.05, 0.05]].forEach(([r, amp, tau]) => {
    const o = osc(c, 'sine', f * r, t, t + dur + 3), g = c.createGain(); env(g, t, 0.2 * v * amp, 0.002, tau, t + dur + 0.05, 0.25); o.connect(g); g.connect(dst);
  });
};
I.mar = (X, dst, t, m, dur, v = 0.6) => { // marimba-ish mallet
  const c = X.ctx, f = mtof(m);
  [[1, 1, 0.32], [3.93, 0.18, 0.06], [9.4, 0.05, 0.02]].forEach(([r, amp, tau]) => {
    const o = osc(c, 'sine', f * r, t, t + 1.4), g = c.createGain(); env(g, t, 0.24 * v * amp, 0.002, tau); o.connect(g); g.connect(dst);
  });
};
I.box = (X, dst, t, m, dur, v = 0.6) => { // celesta / music box
  const c = X.ctx, f = mtof(m);
  [[1, 1, 0.9], [2, 0.22, 0.3], [3, 0.07, 0.15], [5.43, 0.05, 0.05]].forEach(([r, amp, tau]) => {
    const o = osc(c, 'sine', f * r, t, t + 3.5), g = c.createGain(); env(g, t, 0.16 * v * amp, 0.0015, tau); o.connect(g); g.connect(dst);
  });
};
const RISSET = [[0.56, 0, 1, 1], [0.56, 1, 0.67, 0.9], [0.92, 0, 1, 0.65], [0.92, 1.7, 1.8, 0.55], [1.19, 0, 2.67, 0.325], [1.7, 0, 1.67, 0.35], [2, 0, 1.46, 0.25], [2.74, 0, 1.33, 0.2], [3, 0, 1.33, 0.15], [3.76, 0, 1, 0.1], [4.07, 0, 1.33, 0.075]];
I.bell = (X, dst, t, f, len = 2, v = 0.5) => { // inharmonic bell; f in Hz
  const c = X.ctx;
  RISSET.forEach(([r, off, amp, d]) => { const o = osc(c, 'sine', f * r + off, t, t + len * d * 2.2 + 0.1), g = c.createGain(); env(g, t, 0.022 * v * amp, 0.001, len * d / 3.5); o.connect(g); g.connect(dst); });
};
I.flute = (X, dst, t, m, dur, v = 0.5) => {
  const c = X.ctx, f = mtof(m), stop = t + dur + 0.6;
  const o1 = osc(c, 'sine', f, t, stop), o2 = osc(c, 'sine', f * 2, t, stop), o3 = osc(c, 'sine', f * 3, t, stop);
  const vib = osc(c, 'sine', 5.1, t, stop), vg = c.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.5, dur * 0.7)); vib.connect(vg);
  vg.connect(o1.frequency); const vg2 = c.createGain(); vg2.gain.value = 2; vg.connect(vg2); vg2.connect(o2.frequency); const vg3 = c.createGain(); vg3.gain.value = 3; vg.connect(vg3); vg3.connect(o3.frequency);
  const a = c.createGain(), p = a.gain, pk = 0.13 * v;
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(pk, t + 0.05); p.setTargetAtTime(pk * 0.78, t + 0.05, 0.6); p.setTargetAtTime(0, t + dur, 0.06);
  const h2 = c.createGain(); h2.gain.value = 0.16; const h3 = c.createGain(); h3.gain.value = 0.05;
  o1.connect(a); o2.connect(h2); h2.connect(a); o3.connect(h3); h3.connect(a); a.connect(dst);
  const n = c.createBufferSource(); n.buffer = X.noise; n.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(f * 2, 6000); bp.Q.value = 1.2;
  const ng = c.createGain(); ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.05 * v, t + 0.02); ng.gain.setTargetAtTime(0.008 * v, t + 0.02, 0.05); ng.gain.setTargetAtTime(0, t + dur, 0.05);
  n.connect(bp); bp.connect(ng); ng.connect(dst); n.start(t, rng()); n.stop(stop);
};
I.pad = (X, dst, t, m, dur, v = 0.5) => {
  const c = X.ctx, f = mtof(m), stop = t + dur + 3;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400 + f * 0.6; lp.Q.value = 0.3;
  const a = c.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.035 * v, t + 0.9); a.gain.setTargetAtTime(0, t + dur, 0.55);
  [-8, 8].forEach((d) => { const o = osc(c, 'sawtooth', f, t, stop); o.detune.value = d; o.connect(lp); });
  const s = osc(c, 'sine', f, t, stop), sg = c.createGain(); sg.gain.value = 0.6; s.connect(sg); sg.connect(a);
  lp.connect(a); a.connect(dst);
};
// Karplus-Strong plucked strings, computed in JS and cached as buffers
const KS = new Map();
function ksBuffer(ctx, f, T60, bright, len, pick = 0) {
  const key = [f.toFixed(2), T60, bright, len.toFixed(2), pick].join('|');
  if (KS.has(key)) return KS.get(key);
  const n = Math.floor(len * SR), y = new Float32Array(n), p = SR / f - 0.5, P = Math.ceil(p) + 2;
  const g = Math.pow(10, -3 / (f * T60)), exc = new Float32Array(P); let lp = 0, mean = 0;
  for (let i = 0; i < P; i++) { lp += (rng() * 2 - 1 - lp) * bright; exc[i] = lp; mean += lp; }
  mean /= P; let pk = 0; for (let i = 0; i < P; i++) { exc[i] -= mean; pk = Math.max(pk, Math.abs(exc[i])); }
  for (let i = 0; i < P; i++) exc[i] /= pk || 1;
  if (pick) { const d = Math.floor(P * pick); for (let i = P - 1; i >= d; i--) exc[i] -= exc[i - d]; }
  for (let i = 0; i < n; i++) {
    let s = i < P ? exc[i] : 0; const r = i - p;
    if (r >= 1) { const i0 = Math.floor(r), fr = r - i0; const a = y[i0] * (1 - fr) + y[i0 + 1] * fr, b = y[i0 - 1] * (1 - fr) + y[i0] * fr; s += g * 0.5 * (a + b); }
    y[i] = s;
  }
  const b = ctx.createBuffer(1, n, SR); b.getChannelData(0).set(y); KS.set(key, b); return b;
}
function pluck(X, dst, t, m, dur, v, { T60, bright, amp, rel = 0.08, pick = 0, maxLen = 4 }) {
  if (PROBE) return;
  const c = X.ctx, f = mtof(m), len = Math.min(dur + 0.6, maxLen);
  const src = c.createBufferSource(); src.buffer = ksBuffer(c, f, T60, bright, len, pick);
  const a = c.createGain(); a.gain.setValueAtTime(amp * v, t); a.gain.setTargetAtTime(0, t + dur, rel);
  src.connect(a); a.connect(dst); src.start(t); src.stop(t + len);
}
I.guitar = (X, dst, t, m, dur, v = 0.5) => pluck(X, dst, t, m, dur, v, { T60: 2.4, bright: 0.45, amp: 0.3, rel: 0.06, pick: 0.17 });
I.harp = (X, dst, t, m, dur, v = 0.5) => pluck(X, dst, t, m, Math.max(dur, 2.5), v, { T60: 3.6, bright: 0.3, amp: 0.28, rel: 0.4, pick: 0.12, maxLen: 4.5 });
I.bass = (X, dst, t, m, dur, v = 0.6) => {
  pluck(X, dst, t, m, dur, v, { T60: 1.6, bright: 0.16, amp: 0.55, rel: 0.07, pick: 0.2 });
  const c = X.ctx, o = osc(c, 'sine', mtof(m), t, t + dur + 0.5), g = c.createGain(); env(g, t, 0.3 * v, 0.006, 0.45, t + dur, 0.06); o.connect(g); g.connect(dst);
};

// ---------- drums ----------
const D = {};
function noiseHit(X, dst, t, v, { type = 'bandpass', f = 3000, q = 0.7, att = 0.002, tau = 0.05, len = 0.5, sweep }) {
  const c = X.ctx, s = c.createBufferSource(); s.buffer = X.noise; s.loop = true; len = Math.max(len, att + 7 * tau);
  const bf = c.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q; if (sweep) { bf.frequency.setValueAtTime(f, t); bf.frequency.exponentialRampToValueAtTime(sweep, t + len); }
  const g = c.createGain(); env(g, t, v, att, tau); s.connect(bf); bf.connect(g); g.connect(dst); s.start(t, rng() * 1.4); s.stop(t + len);
}
D.kick = (X, dst, t, v = 0.6) => { const c = X.ctx, o = osc(c, 'sine', 120, t, t + 0.7); o.frequency.setValueAtTime(125, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.13); const g = c.createGain(); env(g, t, 0.9 * v, 0.002, 0.17); o.connect(g); g.connect(dst); };
D.tap = (X, dst, t, v = 0.5) => noiseHit(X, dst, t, 0.3 * v, { f: 2600, q: 0.6, tau: 0.07 });
D.swirl = (X, dst, t, v = 0.5, len = 0.9) => noiseHit(X, dst, t, 0.07 * v, { f: 3600, q: 0.45, att: len * 0.45, tau: len * 0.22, len: len * 1.5, sweep: 4600 });
D.shaker = (X, dst, t, v = 0.5) => noiseHit(X, dst, t, 0.17 * v, { type: 'highpass', f: 6500, q: 0.4, att: 0.012, tau: 0.028, len: 0.2 });
D.rim = (X, dst, t, v = 0.5) => { noiseHit(X, dst, t, 0.45 * v, { f: 2100, q: 6, tau: 0.012, len: 0.1 }); const c = X.ctx, o = osc(c, 'triangle', 540, t, t + 0.1), g = c.createGain(); env(g, t, 0.22 * v, 0.001, 0.018); o.connect(g); g.connect(dst); };
D.metal = (X, dst, t, v, tau) => {
  const c = X.ctx, sum = c.createGain(); sum.gain.value = 0.18;
  [205.3, 304.4, 369.6, 522.7, 540, 800].forEach((f) => { const o = osc(c, 'square', f * 2.2, t, t + tau * 6 + 0.1); o.connect(sum); });
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 8200; bp.Q.value = 0.6;
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5500;
  const g = c.createGain(); env(g, t, v, 0.001, tau); sum.connect(bp); bp.connect(hp); hp.connect(g); g.connect(dst);
};
D.ride = (X, dst, t, v = 0.5) => { D.metal(X, dst, t, 0.09 * v, 0.5); noiseHit(X, dst, t, 0.02 * v, { type: 'highpass', f: 9000, tau: 0.25, len: 1.2 }); };
D.chick = (X, dst, t, v = 0.5) => D.metal(X, dst, t, 0.08 * v, 0.025);
D.tick = (X, dst, t, v = 0.5, hi = true) => { const c = X.ctx; [[hi ? 1250 : 900, 1], [hi ? 2950 : 2150, 0.3]].forEach(([f, a]) => { const o = osc(c, 'sine', f, t, t + 0.2), g = c.createGain(); env(g, t, 0.22 * v * a, 0.001, 0.022); o.connect(g); g.connect(dst); }); };

// ---------- harmony ----------
const QUAL = {
  maj7: [4, 7, 11, 14], maj9: [4, 7, 11, 14], '6/9': [4, 7, 9, 14], 'maj7#11': [4, 11, 14, 18], 6: [4, 7, 9, 12],
  m7: [3, 7, 10, 14], m9: [3, 7, 10, 14], m11: [3, 10, 14, 17], m7b5: [0, 3, 6, 10], m6: [3, 7, 9, 14],
  7: [4, 7, 10, 14], 9: [4, 7, 10, 14], 13: [4, 10, 14, 21], '7b9': [4, 7, 10, 13], '7sus4': [5, 7, 10, 14],
};
function chord(sym) {
  const m = /^([A-G])(#|b)?(.*)$/.exec(sym); const q = QUAL[m[3]]; if (!q) throw new Error('chord ' + sym);
  const root = (PCN[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const third = q.includes(3) ? 3 : q.includes(5) ? 5 : 4, seventh = q.includes(10) ? 10 : q.includes(11) ? 11 : q.includes(9) ? 9 : 12, fifth = q.includes(6) && third === 3 && seventh === 10 ? 6 : 7;
  return { sym, root, iv: q, third, fifth, seventh };
}
function voice(ch, prev, lo = 53, hi = 77) {
  const pcs = [...new Set(ch.iv.map((i) => (ch.root + i) % 12))];
  let best = null, bestScore = 1e9;
  for (let rot = 0; rot < pcs.length; rot++) {
    const order = pcs.slice(rot).concat(pcs.slice(0, rot));
    for (let base = lo; base < lo + 12; base++) {
      if (base % 12 !== order[0]) continue;
      const v = [base]; for (let i = 1; i < order.length; i++) { let n = v[i - 1] + 1; while (n % 12 !== order[i]) n++; v.push(n); }
      if (v[v.length - 1] > hi) continue;
      const score = prev ? v.reduce((a, n, i) => a + Math.abs(n - (prev[i] ?? prev[prev.length - 1])), 0) : Math.abs(v.reduce((a, b) => a + b, 0) / v.length - 64);
      if (score < bestScore) { bestScore = score; best = v; }
    }
  }
  return best;
}
const bassNote = (pc, lo = 28) => lo + ((pc - lo % 12 + 24) % 12);

// ---------- a song: timeline of chord segments plus helpers to place parts on it ----------
function Song(X, { bpm, beats = 4, swing = 0.5, chords, human = 0.007 }) {
  const S = { X, bpm, beats, spb: 60 / bpm, segs: [] };
  S.t = (beat) => { const b = Math.floor(beat + 1e-9), fr = beat - b; const sb = swing === 0.5 ? fr : fr < 0.5 ? fr * swing / 0.5 : swing + (fr - 0.5) * (1 - swing) / 0.5; return (b + sb) * S.spb; };
  S.hum = () => R(-human, human);
  const bars = chords.split('|').map((b) => b.trim().split(/\s+/));
  let prev = null;
  bars.forEach((syms, bi) => syms.forEach((sym, k) => { const ch = chord(sym), len = beats / syms.length; const v = voice(ch, prev); prev = v; S.segs.push({ bar: bi, beat: bi * beats + k * len, len, ch, v }); }));
  S.bars = bars.length; S.loopLen = S.bars * beats * S.spb;
  S.segsIn = (from, to) => S.segs.filter((s) => s.bar >= from && s.bar < to);
  // play a list of segments repeated: `pass` offsets bars by pass * S.bars
  return S;
}
function melody(S, inst, dst, str, startBar, { oct = 0, vel = 0.6, legato = 1.0 } = {}) {
  let beat = startBar * S.beats; const bars = str.split('|');
  bars.forEach((bar, bi) => {
    let sum = 0;
    bar.trim().split(/\s+/).filter(Boolean).forEach((tok) => {
      const [n, d] = tok.split(':'); const dur = +d;
      if (n !== 'r') { const t0 = S.t(beat) + S.hum(), t1 = S.t(beat + dur); I[inst](S.X, dst, Math.max(0, t0), nm(n) + oct, (t1 - t0) * legato, vel * R(0.85, 1.05)); }
      beat += dur; sum += dur;
    });
    if (Math.abs(sum - S.beats) > 1e-6) throw new Error('melody bar ' + (bi + 1) + ' of "' + str.slice(0, 20) + '" has ' + sum + ' beats');
  });
}
const shift = (S, pass) => pass * S.bars * S.beats;
function comp(S, inst, dst, style, passes, { vel = 0.5, oct = 0, roll = 0.012, from = 0, to = 999 } = {}) {
  passes.forEach((pass) => S.segs.filter((s) => s.bar >= from && s.bar < to).forEach((s) => {
    const b0 = s.beat + shift(S, pass), notes = s.v.map((n) => n + oct);
    const hit = (beat, durBeats, v) => { const t = S.t(beat) + S.hum(), d = S.t(beat + durBeats) - S.t(beat); notes.forEach((n, i) => I[inst](S.X, dst, Math.max(0, t + i * roll), n, d, v * R(0.85, 1.05))); };
    if (style === 'hold') hit(b0, s.len * 0.98, vel);
    else if (style === 'ballad') { hit(b0, s.len * 0.95, vel); if (s.len >= 4 && rng() < 0.45) hit(b0 + 3.5, 0.45, vel * 0.6); }
    else if (style === 'charleston') { hit(b0, 0.7, vel); if (s.len >= 2) hit(b0 + 1.5, 0.4, vel * 0.75); if (s.len >= 4) { if (rng() < 0.5) hit(b0 + 2.5, 0.4, vel * 0.6); hit(b0 + 3.5, 0.45, vel * 0.7); } }
    else if (style === 'bossa') { // two-bar guitar figure in eighths, phrased from even bars
      const pat = s.bar % 2 === 0 ? [0, 3, 6] : [2, 5];
      pat.forEach((e) => { const at = e / 2; if (at < s.len - 1e-6 || s.len === S.beats) hit(b0 + at, 0.4, vel * (e === 0 ? 1 : 0.8)); });
    }
  }));
}
function arp(S, inst, dst, passes, { vel = 0.45, pattern = [0, 1, 2, 3, 4, 3, 2, 1], step = 0.5, oct = 0, from = 0, to = 999, low = true } = {}) {
  passes.forEach((pass) => S.segs.filter((s) => s.bar >= from && s.bar < to).forEach((s) => {
    const r = bassNote(s.ch.root, 40) + 12 * (low ? 0 : 1);
    const pool = [r, ...s.v, s.v[0] + 12, s.v[1] + 12].map((n) => n + oct);
    const n = Math.round(s.len / step);
    for (let i = 0; i < n; i++) { const b = s.beat + shift(S, pass) + i * step; const idx = pattern[i % pattern.length]; I[inst](S.X, dst, Math.max(0, S.t(b) + S.hum()), pool[Math.min(idx, pool.length - 1)], step * S.spb * 2.5, vel * (i % 2 ? 0.8 : 1) * R(0.88, 1.05)); }
  }));
}
function bass(S, dst, style, passes, { vel = 0.6, from = 0, to = 999 } = {}) {
  let last = null;
  passes.forEach((pass) => S.segs.filter((s) => s.bar >= from && s.bar < to).forEach((s, i, arr) => {
    const b0 = s.beat + shift(S, pass), root = bassNote(s.ch.root), fifth = root + s.ch.fifth > 45 ? root + s.ch.fifth - 12 : root + s.ch.fifth;
    const nextSeg = S.segs[(S.segs.indexOf(s) + 1) % S.segs.length], nextRoot = bassNote(nextSeg.ch.root);
    const play = (beat, n, durBeats, v = vel) => { const t = S.t(beat) + S.hum(); I.bass(S.X, dst, Math.max(0, t), n, S.t(beat + durBeats) - S.t(beat) - 0.02, v * R(0.88, 1.05)); last = n; };
    if (style === 'ballad') { play(b0, root, Math.min(2, s.len) * 0.95); if (s.len >= 4) play(b0 + 2, rng() < 0.6 ? fifth : root + 12 <= 45 ? root + 12 : root, 1.9, vel * 0.85); }
    else if (style === 'pedal') play(b0, root, s.len * 0.97);
    else if (style === 'waltz') { play(b0, root, 2.2); if (rng() < 0.5) play(b0 + 2, fifth, 0.9, vel * 0.7); }
    else if (style === 'bossa') {
      play(b0, root, 1.4); play(b0 + 1.5, fifth, 0.45, vel * 0.8);
      if (s.len >= 4) { play(b0 + 2, fifth, 1.4, vel * 0.9); play(b0 + 3.5, root, 0.45, vel * 0.75); }
    } else if (style === 'walk') {
      const tones = [root, root + s.ch.third, root + s.ch.fifth, root + s.ch.seventh % 12, root + 12].map((n) => (n > 45 ? n - 12 : n));
      for (let q = 0; q < s.len; q++) {
        let n;
        if (q === 0) n = root;
        else if (q === s.len - 1) n = nextRoot + (rng() < 0.5 ? 1 : -1);
        else { const cands = tones.filter((x) => x !== last && Math.abs(x - last) <= 7); n = cands.length ? cands[Math.floor(rng() * cands.length)] : tones[2]; }
        play(b0 + q, n, 0.92, vel * (q === 0 ? 1 : 0.85));
      }
    }
  }));
}
function drums(S, dst, style, passes, { vel = 0.6, from = 0, to = 999 } = {}) {
  passes.forEach((pass) => { for (let bar = from; bar < Math.min(to, S.bars); bar++) {
    const b0 = (bar + pass * S.bars) * S.beats, at = (b) => Math.max(0, S.t(b0 + b) + S.hum());
    if (style === 'brushes') { D.swirl(S.X, dst, at(0), vel, S.spb * 1.9); D.swirl(S.X, dst, at(2), vel, S.spb * 1.9); D.tap(S.X, dst, at(1), vel * 0.7); D.tap(S.X, dst, at(3), vel * 0.75); if (rng() < 0.3) D.tap(S.X, dst, at(3.5), vel * 0.3); if (bar % 4 === 0) D.kick(S.X, dst, at(0), vel * 0.35); }
    else if (style === 'swing') {
      [0, 1, 1.5, 2, 3, 3.5].forEach((b) => { if (b % 1 === 0.5 && rng() < 0.15) return; D.ride(S.X, dst, at(b), vel * (b % 1 ? 0.6 : b % 2 ? 1 : 0.8)); });
      D.chick(S.X, dst, at(1), vel); D.chick(S.X, dst, at(3), vel);
      [0, 1, 2, 3].forEach((b) => D.kick(S.X, dst, at(b), vel * 0.18));
      D.tap(S.X, dst, at(1), vel * 0.35); D.tap(S.X, dst, at(3), vel * 0.4);
      for (let k = 0; k < 2; k++) if (rng() < 0.5) D.tap(S.X, dst, at(Math.floor(rng() * 4) + (rng() < 0.6 ? 0.5 : 0)), vel * R(0.15, 0.3));
    } else if (style === 'bossa') {
      for (let e = 0; e < 8; e++) D.shaker(S.X, dst, at(e / 2), vel * (e % 2 ? 0.55 : 0.85));
      (bar % 2 === 0 ? [0, 3, 6] : [2, 4]).forEach((e) => D.rim(S.X, dst, at(e / 2), vel * 0.6));
      [0, 1.5, 2, 3.5].forEach((b, i) => D.kick(S.X, dst, at(b), vel * (i % 2 ? 0.25 : 0.4)));
    } else if (style === 'clock') { for (let b = 0; b < S.beats; b++) D.tick(S.X, dst, at(b), vel * (b % 2 ? 0.7 : 1), b % 2 === 0); if (bar % 2 === 0) D.kick(S.X, dst, at(0), vel * 0.3); }
  } });
}
// continuous ambience that crossfades with itself across the loop point
function ambience(X, dst, loopLen, build) {
  const c = X.ctx, g = c.createGain(), fade = TAIL, steps = 64;
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) curve[i] = Math.sin((i / (steps - 1)) * Math.PI / 2);
  g.gain.setValueAtTime(0, 0); g.gain.setValueCurveAtTime(curve, 0, fade);
  const down = curve.slice().reverse(); g.gain.setValueCurveAtTime(down, loopLen, fade - 0.01);
  build(g); g.connect(dst);
}
function rain(X, dst, len, level = 1) {
  if (PROBE) return;
  const c = X.ctx, n = c.createBufferSource(); n.buffer = X.noise; n.loop = true;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
  const g = c.createGain(); g.gain.value = 0.05 * level; n.connect(lp); lp.connect(hp); hp.connect(g); g.connect(dst); n.start(0); n.stop(len);
  for (let t = 0; t < len; t += R(0.04, 0.2)) { const o = osc(c, 'sine', R(2500, 6000), t, t + 0.05), og = c.createGain(); env(og, t, R(0.002, 0.008) * level, 0.0005, 0.008); o.connect(og); og.connect(dst); }
}

// ================= the tracks =================
const TRACKS = {};

// Main menu and evening: a slow, rainy night ballad in D flat.
TRACKS.night = (X) => {
  const S = Song(X, { bpm: 70, chords: 'Dbmaj9 | Bbm9 | Ebm9 | Ab13 | Dbmaj9 | Gbmaj7#11 | Fm7 Bbm7 | Ebm9 Ab7b9 | Gbmaj9 | Gm7b5 C7b9 | Fm9 | Bb13 | Ebm9 | Ab13 | Dbmaj9 | Ebm7 Ab7' });
  const ep = X.bus(0.65, { lp: 4200, hp: 120, autopan: 0.45, panRate: 0.18, send: 0.35 }), pad = X.bus(0.3, { hp: 160, send: 0.5 }), bs = X.bus(0.9, { lp: 900, send: 0.08 });
  const vib = X.bus(2.2, { trem: 0.22, tremRate: 4.6, pan: 0.15, send: 0.45 }), fl = X.bus(1.9, { lp: 3800, pan: -0.1, send: 0.45 }), dr = X.bus(0.8, { pan: -0.15, send: 0.2 }), amb = X.bus(0.6, { send: 0.1 });
  comp(S, 'ep', ep, 'ballad', [0, 1], { vel: 0.42 });
  comp(S, 'pad', pad, 'hold', [0, 1], { vel: 0.5, oct: -12, roll: 0 });
  bass(S, bs, 'ballad', [0, 1]);
  drums(S, dr, 'brushes', [0, 1], { vel: 0.55 });
  const MEL = 'r:1 F5:0.5 Ab5:0.5 C6:1.5 Bb5:0.5 | Ab5:2 F5:1 Db5:1 | Eb5:0.5 F5:0.5 Gb5:1 Bb5:1.5 Ab5:0.5 | F5:3 r:1 | r:0.5 Ab4:0.5 Db5:0.5 Eb5:0.5 F5:1 Ab5:1 | C6:2 Bb5:1 F5:1 | Ab5:1.5 G5:0.5 F5:1 Db5:1 | Eb5:1 F5:1 Gb5:1 A4:1 | Bb4:1 Db5:1 F5:1.5 Ab5:0.5 | Bb5:1 G5:1 E5:1 Db5:1 | C5:0.5 Eb5:0.5 G5:1 Ab5:2 | G5:1.5 F5:0.5 D5:2 | Gb5:1 F5:0.5 Eb5:0.5 Db5:1 Bb4:1 | C5:1 Eb5:1 F5:2 | Eb5:0.5 F5:3.5 | r:2 Ab4:0.5 Bb4:0.5 C5:0.5 Eb5:0.5';
  melody(S, 'vib', vib, MEL, 0, { vel: 0.7 });
  melody(S, 'flute', fl, MEL, 16, { vel: 0.55, legato: 0.95 });
  const len = S.loopLen * 2; ambience(X, amb, len, (g) => rain(X, g, len + TAIL));
  return len;
};

// Shop, morning: a sunny bossa nova in F.
TRACKS.morning = (X) => {
  const S = Song(X, { bpm: 132, chords: 'Fmaj9 | Fmaj9 | G13 | G13 | Gm9 | C13 | Am7 D7b9 | Gm7 C7 | Fmaj9 | Bb7 | Am7 | D7 | Gm9 | C13 | F6/9 | Gm7 C7' });
  const gt = X.bus(1, { lp: 4200, pan: -0.25, send: 0.22 }), bs = X.bus(0.95, { lp: 1000, send: 0.06 }), dr = X.bus(0.75, { pan: 0.2, send: 0.12 });
  const fl = X.bus(1.9, { lp: 4200, pan: 0.1, send: 0.35 }), vib = X.bus(1.9, { trem: 0.2, tremRate: 5, pan: 0.2, send: 0.35 }), ep = X.bus(0.5, { lp: 3000, autopan: 0.4, send: 0.3 });
  comp(S, 'guitar', gt, 'bossa', [0, 1], { vel: 0.55, roll: 0.016, oct: -12 });
  comp(S, 'ep', ep, 'hold', [1], { vel: 0.3 });
  bass(S, bs, 'bossa', [0, 1]);
  drums(S, dr, 'bossa', [0, 1], { vel: 0.55 });
  const A = 'A4:1.5 C5:0.5 E5:1 D5:1 | E5:3 r:1 | r:0.5 D5:0.5 E5:0.5 F5:0.5 G5:1.5 F5:0.5 | E5:3 r:1 | r:0.5 F5:0.5 A5:1 G5:0.5 F5:0.5 D5:1 | E5:1.5 G5:0.5 A5:1 Bb5:1 | A5:1 G5:1 F#5:1 Eb5:1 | D5:1 F5:1 E5:1 r:1';
  const B = 'A4:0.5 C5:0.5 F5:1 E5:1 C5:1 | D5:1.5 C5:0.5 Ab4:2 | G4:0.5 A4:0.5 C5:1 E5:2 | F#5:1 E5:0.5 D5:0.5 C5:2 | Bb4:1 D5:1 F5:1 A5:1 | G5:2 E5:1 Bb4:1 | A4:4 | r:2 C5:0.5 D5:0.5 E5:0.5 G5:0.5';
  melody(S, 'flute', fl, A + ' | ' + B, 0, { vel: 0.6, legato: 0.92 });
  melody(S, 'vib', vib, B, 24, { vel: 0.6 });
  return S.loopLen * 2;
};

// Shop, afternoon: a medium swing in B flat, AABA.
TRACKS.afternoon = (X) => {
  const A = 'Bbmaj7 G7 | Cm7 F7 | Dm7 G7 | Cm7 F7 | Fm7 Bb7 | Ebmaj7 Ab7 | Dm7 G7 | Cm7 F7';
  const S = Song(X, { bpm: 138, swing: 0.64, chords: A + ' | ' + A + ' | D7 | D7 | G7 | G7 | C7 | C7 | F7 | F7 | ' + A });
  const ep = X.bus(0.9, { lp: 3800, autopan: 0.3, send: 0.25 }), bs = X.bus(1, { lp: 1000, send: 0.06 }), dr = X.bus(0.8, { pan: -0.2, send: 0.15 });
  const vib = X.bus(2.1, { trem: 0.2, tremRate: 5.5, pan: 0.2, send: 0.35 }), lead = X.bus(1.6, { lp: 4500, pan: 0.1, send: 0.3 });
  comp(S, 'ep', ep, 'charleston', [0], { vel: 0.42 });
  bass(S, bs, 'walk', [0], { vel: 0.62 });
  drums(S, dr, 'swing', [0], { vel: 0.55 });
  const MA = 'D5:1 F5:0.5 D5:0.5 B4:1 D5:1 | Eb5:1 G5:0.5 Eb5:0.5 A4:1 C5:1 | F5:0.5 E5:0.5 F5:0.5 A5:0.5 G5:1 F5:1 | Eb5:1.5 D5:0.5 C5:1 r:1 | Ab5:1 F5:0.5 Ab5:0.5 G5:1 F5:1 | G5:1 Eb5:1 Gb5:1 Eb5:1 | D5:0.5 F5:0.5 A5:0.5 C6:0.5 B5:1 G5:1 | Bb5:2 r:2';
  const MB = 'F#5:2 A5:1 F#5:1 | E5:1 D5:1 C5:2 | B4:2 D5:1 F5:1 | E5:1 D5:1 B4:2 | E5:2 G5:1 Bb5:1 | A5:1 G5:1 E5:2 | A5:1 F5:1 Eb5:1 C5:1 | D5:1 Eb5:0.5 E5:0.5 F5:1 r:1';
  melody(S, 'vib', vib, MA + ' | ' + MA, 0, { vel: 0.7 });
  melody(S, 'ep', lead, MB, 16, { vel: 0.7 });
  melody(S, 'vib', vib, MA, 24, { vel: 0.7 });
  return S.loopLen;
};

// Workshop: late night at the bench, D minor, music box and a ticking clock.
TRACKS.workshop = (X) => {
  const S = Song(X, { bpm: 84, chords: 'Dm9 | Dm9 | Bbmaj7 | Bbmaj7 | Gm9 | A7sus4 A7b9 | Dm9 | Em7b5 A7 | Fmaj7 | Cmaj7 | Bbmaj7 | A7 | Dm9 | Gm9 | Bbmaj7 | A7sus4' });
  const box = X.bus(1.1, { pan: -0.2, send: 0.4 }), pad = X.bus(0.32, { hp: 160, send: 0.5 }), bs = X.bus(0.85, { lp: 800, send: 0.08 }), dr = X.bus(0.5, { pan: 0.25, send: 0.15 });
  const vib = X.bus(2.0, { trem: 0.25, tremRate: 4, pan: 0.2, send: 0.45 }), ep = X.bus(0.45, { lp: 3000, autopan: 0.3, send: 0.35 });
  arp(S, 'box', box, [0, 1], { vel: 0.5, oct: 12, low: false });
  comp(S, 'pad', pad, 'hold', [0, 1], { vel: 0.45, oct: -12, roll: 0 });
  comp(S, 'ep', ep, 'hold', [1], { vel: 0.3 });
  bass(S, bs, 'pedal', [0, 1], { vel: 0.55 });
  drums(S, dr, 'clock', [0, 1], { vel: 0.5 });
  const M = 'A5:2 G5:1 F5:1 | E5:3 r:1 | F5:1 D5:1 A5:2 | E5:1.5 C#5:0.5 E5:1 G5:1 | F5:3 E5:1 | D5:2 Bb4:1 A4:1 | D5:4 | E5:2 r:2';
  melody(S, 'box', box, M, 8, { vel: 0.6, oct: 12 });
  melody(S, 'vib', vib, M, 24, { vel: 0.65 });
  return S.loopLen * 2;
};

// Design studio: a dreamy waltz in E flat with harp and glinting bells.
TRACKS.studio = (X) => {
  const S = Song(X, { bpm: 80, beats: 3, chords: 'Ebmaj9 | Abmaj9 | Ebmaj9 | Abmaj7#11 | Cm9 | Fm9 | Bb7sus4 | Bb7 | Ebmaj9 | Gm7 | Abmaj9 | Fm9 | Gm7 | Abmaj7 | Bb7sus4 | Ebmaj9' });
  const hp = X.bus(1, { lp: 5000, pan: -0.15, send: 0.45 }), pad = X.bus(0.32, { hp: 160, send: 0.55 }), bs = X.bus(0.7, { lp: 700, send: 0.1 });
  const vib = X.bus(2.0, { trem: 0.2, tremRate: 4.2, pan: 0.2, send: 0.5 }), gl = X.bus(0.8, { pan: 0.3, send: 0.7 });
  arp(S, 'harp', hp, [0, 1], { vel: 0.55, pattern: [0, 1, 2, 3, 4, 2], step: 0.5 });
  comp(S, 'pad', pad, 'hold', [0, 1], { vel: 0.5, oct: -12, roll: 0 });
  bass(S, bs, 'waltz', [0, 1], { vel: 0.5 });
  const M = 'G5:2 Bb5:1 | C6:1.5 Bb5:0.5 G5:1 | F5:3 | r:1 D5:1 Eb5:1 | G5:2 Bb5:1 | Ab5:2 G5:1 | F5:3 | r:1 D5:1 F5:1 | G5:2 Bb5:1 | D6:2 Bb5:1 | C6:1 Bb5:1 G5:1 | Ab5:2 F5:1 | G5:2 D5:1 | Eb5:1 C5:1 Eb5:1 | F5:3 | Eb5:3';
  melody(S, 'vib', vib, M, 16, { vel: 0.65 });
  // gem glints: little high bell pings now and then
  const len = S.loopLen * 2;
  for (let t = 2; t < len - 1; t += R(3, 7)) I.bell(X, gl, t, R(2200, 3400), 1.6, 0.25);
  return len;
};

// ================= sound effects =================
const SFX = {};
const sfxBus = (X, o = {}) => X.bus(1, { send: 0.25, ...o });
const notes = (X, dst, inst, list, t0, gap, dur, vel = 0.7) => list.forEach((n, i) => I[inst](X, dst, t0 + i * gap, nm(n), dur, vel));
SFX.deal = (X) => { const b = sfxBus(X, { send: 0.35 }), v = X.bus(1, { trem: 0.15, tremRate: 6, send: 0.4 }); notes(X, v, 'vib', ['Bb4', 'D5', 'F5', 'A5', 'C6'], 0, 0.055, 0.9, 0.75); I.bell(X, b, 0.3, 1865, 1.8, 0.4); notes(X, b, 'box', ['F6', 'A6', 'C7'], 0.35, 0.07, 0.4, 0.35); return 2.2; };
SFX.cash = (X) => {
  const b = sfxBus(X, { send: 0.15 });
  noiseHit(X, b, 0, 0.5, { type: 'lowpass', f: 700, tau: 0.05, len: 0.2 }); noiseHit(X, b, 0.01, 0.35, { f: 3200, q: 3, tau: 0.01, len: 0.06 }); noiseHit(X, b, 0.06, 0.3, { f: 2600, q: 3, tau: 0.01, len: 0.06 });
  I.bell(X, b, 0.1, 1760, 1.4, 0.55); I.bell(X, b, 0.2, 2349, 1.2, 0.45);
  for (let i = 0; i < 7; i++) { const t = R(0.18, 0.55), f = R(4200, 8000), o = osc(X.ctx, 'sine', f, t, t + 0.2), g = X.ctx.createGain(); env(g, t, R(0.02, 0.05), 0.0005, 0.04); o.connect(g); g.connect(b); }
  return 1.6;
};
SFX.coins = (X) => { const b = sfxBus(X); for (let i = 0; i < 10; i++) { const t = R(0, 0.35); [1, 2.4].forEach((r, k) => { const f = R(3800, 7500) * r, o = osc(X.ctx, 'sine', f, t, t + 0.3), g = X.ctx.createGain(); env(g, t, (k ? 0.012 : 0.04) * R(0.6, 1), 0.0005, 0.05); o.connect(g); g.connect(b); }); } noiseHit(X, b, 0, 0.06, { type: 'highpass', f: 5000, tau: 0.08, len: 0.4 }); return 0.8; };
SFX.door = (X) => { const b = sfxBus(X, { send: 0.3 }); [[0, 1], [0.11, 0.75], [0.2, 0.55], [0.33, 0.4], [0.5, 0.25]].forEach(([t, v], i) => I.bell(X, b, t, 2050 * (i % 2 ? 1.06 : 1), 1.2, v * 0.7)); return 1.8; };
SFX.haggle = (X) => { const b = sfxBus(X); notes(X, b, 'mar', ['D5', 'G5'], 0, 0.14, 0.3, 0.75); return 0.9; };
SFX.counter = (X) => { const b = sfxBus(X); notes(X, b, 'mar', ['E5', 'C5', 'E5'], 0, 0.12, 0.3, 0.7); return 0.9; };
SFX.walk = (X) => { const b = sfxBus(X, { lp: 3000 }); notes(X, b, 'ep', ['D5', 'Bb4', 'G4'], 0, 0.18, 0.5, 0.45); D.kick(X, b, 0.75, 0.35); noiseHit(X, b, 0.76, 0.08, { f: 1500, q: 2, tau: 0.06, len: 0.3 }); return 1.4; };
SFX.caught = (X) => { const b = sfxBus(X, { send: 0.35 }); I.bass(X, b, 0, nm('D2'), 0.3, 0.8); notes(X, b, 'box', ['C6', 'E6', 'G6', 'B6'], 0.12, 0.06, 0.6, 0.6); I.bell(X, b, 0.34, 2637, 1.2, 0.4); return 1.6; };
SFX.buy = (X) => { const b = sfxBus(X); notes(X, b, 'box', ['G5', 'C6'], 0, 0.09, 0.5, 0.6); return 1.0; };
SFX.key = (X) => { const b = sfxBus(X, { lp: 3000, send: 0 }); const o = osc(X.ctx, 'square', 1200, 0, 0.06), g = X.ctx.createGain(); env(g, 0, 0.05, 0.001, 0.012); o.connect(g); g.connect(b); return 0.12; };
SFX.order = (X) => { const b = sfxBus(X, { lp: 3500, send: 0.05 }); [[0, 880], [0.09, 1320]].forEach(([t, f]) => { const o = osc(X.ctx, 'square', f, t, t + 0.08), g = X.ctx.createGain(); env(g, t, 0.05, 0.001, 0.03); o.connect(g); g.connect(b); }); return 0.35; };
SFX.click = (X) => { const b = sfxBus(X, { send: 0.05 }); const o = osc(X.ctx, 'sine', 1800, 0, 0.05), g = X.ctx.createGain(); env(g, 0, 0.12, 0.0008, 0.008); o.connect(g); g.connect(b); noiseHit(X, b, 0, 0.08, { f: 4200, q: 1, tau: 0.005, len: 0.04 }); return 0.12; };
SFX.page = (X) => { const b = sfxBus(X, { send: 0.08 }); noiseHit(X, b, 0, 0.16, { f: 1800, q: 0.8, att: 0.04, tau: 0.05, len: 0.3, sweep: 5200 }); return 0.4; };
SFX.stamp = (X) => { const b = sfxBus(X, { send: 0.1 }); D.kick(X, b, 0, 0.7); noiseHit(X, b, 0, 0.35, { type: 'lowpass', f: 500, tau: 0.04, len: 0.2 }); noiseHit(X, b, 0.005, 0.12, { type: 'highpass', f: 3000, tau: 0.02, len: 0.1 }); return 0.5; };
SFX.masterwork = (X) => {
  const v = X.bus(1, { trem: 0.15, tremRate: 6, send: 0.45 }), b = sfxBus(X, { send: 0.5 }), p = X.bus(0.8, { send: 0.6 });
  notes(X, v, 'vib', ['Eb5', 'G5', 'Bb5', 'D6', 'F6', 'G6', 'Bb6'], 0, 0.05, 1.4, 0.7);
  [nm('Eb4'), nm('G4'), nm('Bb4'), nm('D5')].forEach((n) => I.pad(X, p, 0, n, 1.6, 0.8));
  I.bell(X, b, 0.38, 2489, 2.4, 0.5);
  for (let i = 0; i < 8; i++) I.box(X, b, 0.4 + i * R(0.06, 0.12), nm('Eb6') + [0, 4, 7, 11, 14, 19][Math.floor(R(0, 6))], 0.5, 0.3);
  return 3.2;
};
SFX.good = (X) => { const v = X.bus(1, { trem: 0.15, tremRate: 6, send: 0.4 }); notes(X, v, 'vib', ['C5', 'E5', 'G5'], 0, 0.07, 0.9, 0.7); I.bell(X, sfxBus(X), 0.2, 2093, 1.4, 0.3); return 1.8; };
SFX.botch = (X) => { const b = sfxBus(X, { lp: 2500 }); ['E4', 'Eb4', 'D4', 'Db4'].forEach((n, i) => I.ep(X, b, i * 0.2, nm(n), i === 3 ? 0.8 : 0.18, 0.5)); D.kick(X, b, 0.6, 0.3); return 1.8; };
SFX.dayend = (X) => {
  const ep = X.bus(0.9, { lp: 4000, autopan: 0.3, send: 0.45 }), v = X.bus(1, { trem: 0.2, tremRate: 4.5, send: 0.5 });
  [nm('Db4'), nm('F4'), nm('Ab4'), nm('C5'), nm('Eb5')].forEach((n, i) => I.ep(X, ep, i * 0.04, n, 2.6, 0.45)); I.bass(X, ep, 0, nm('Db2'), 2.5, 0.5);
  notes(X, v, 'vib', ['Ab5', 'F5', 'Eb5'], 0.25, 0.3, 0.5, 0.6); I.vib(X, v, 1.15, nm('Db5'), 1.8, 0.6);
  return 3.8;
};
SFX.newday = (X) => {
  const g = X.bus(1, { lp: 4500, send: 0.3 }), f = X.bus(0.9, { lp: 4500, send: 0.35 });
  [nm('F3'), nm('C4'), nm('E4'), nm('A4'), nm('G4')].forEach((n, i) => I.guitar(X, g, i * 0.03, n, 2, 0.6)); I.bass(X, g, 0, nm('F2'), 1.8, 0.5);
  [['A5', 0.2, 0.25], ['C6', 0.45, 0.25], ['F6', 0.7, 0.9]].forEach(([n, t, d]) => I.flute(X, f, t, nm(n), d, 0.6));
  return 2.6;
};
SFX.commission = (X) => { const v = X.bus(1, { trem: 0.15, tremRate: 6, send: 0.4 }); [['F5', 'A5'], ['G5', 'C6']].forEach((pair, i) => pair.forEach((n) => I.vib(X, v, i * 0.22, nm(n), 0.8, 0.6))); I.bell(X, sfxBus(X), 0.24, 2093, 1.2, 0.3); return 1.6; };
SFX.open = (X) => { const b = sfxBus(X, { send: 0.1 }); noiseHit(X, b, 0, 0.1, { f: 900, q: 0.9, att: 0.12, tau: 0.06, len: 0.35, sweep: 3200 }); return 0.45; };
SFX.close = (X) => { const b = sfxBus(X, { send: 0.1 }); noiseHit(X, b, 0, 0.1, { f: 3200, q: 0.9, att: 0.1, tau: 0.06, len: 0.35, sweep: 900 }); return 0.45; };

// ================= render entry =================
async function renderItem(name) {
  rng = mkRng([...name].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7));
  KS.clear();
  const isTrack = !!TRACKS[name], fn = TRACKS[name] || SFX[name];
  // dry run to find the length (cheap: only the arithmetic, not the audio)
  PROBE = true; const len = fn(Desk(new OfflineAudioContext(2, SR, SR))); PROBE = false;
  rng = mkRng([...name].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)); KS.clear();
  const total = len + (isTrack ? TAIL : 0.3);
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);
  fn(Desk(ctx));
  const buf = await ctx.startRendering();
  window.__buf = buf;
  return { name, loop: isTrack ? len : 0, duration: buf.duration, length: buf.length };
}
function chunk(start, count) { // interleaved int16 little-endian, base64
  const b = window.__buf, L = b.getChannelData(0), Rr = b.getChannelData(1), n = Math.min(count, b.length - start);
  const out = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) { out[2 * i] = Math.max(-32767, Math.min(32767, L[start + i] * 32767)); out[2 * i + 1] = Math.max(-32767, Math.min(32767, Rr[start + i] * 32767)); }
  const u8 = new Uint8Array(out.buffer); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
window.renderItem = renderItem; window.chunk = chunk; window.ITEMS = { tracks: Object.keys(TRACKS), sfx: Object.keys(SFX) };

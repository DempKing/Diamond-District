// Music and sound effects for every scene.
//   import { music, sfx } from './shared/audio.js';
//   music('morning');      // crossfades to a looping track: night, morning, afternoon, workshop, studio
//   sfx('deal');           // one-shot effect (see assets/audio/manifest.json for names)
// Browsers only allow sound after the player clicks or presses a key; until then calls are remembered and play on the first gesture.
// Volumes live in localStorage (not in a save slot), so they apply to every game.
const BASE = new URL('../assets/audio/', import.meta.url).href;
const PREF = 'diamond-district-audio';
const POS = 'diamond-district-music-pos';
// effects are mastered to the same peak; these trims set how loud each one sits in the game
const TRIM = { click: 0.35, key: 0.25, order: 0.4, page: 0.45, open: 0.4, close: 0.4, coins: 0.6, door: 0.55, cash: 0.7, buy: 0.6, stamp: 0.7, haggle: 0.6, counter: 0.6, walk: 0.6, caught: 0.75, deal: 0.8, good: 0.75, masterwork: 0.9, botch: 0.65, dayend: 0.8, newday: 0.75, commission: 0.75 };
const MUSIC_LEVEL = 0.55; // the tracks are mastered loud; this keeps them under dialogue and effects

const prefs = Object.assign({ music: 0.5, sfx: 0.8, muted: false }, (() => { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch { return {}; } })());
let ctx = null, musicBus = null, sfxBus = null, manifest = null;
const buffers = new Map(); // name -> Promise<AudioBuffer>
let current = null; // { name, gain, sources:[], loop, t0, next, timer }
let wanted = null;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC();
  musicBus = ctx.createGain(); sfxBus = ctx.createGain();
  musicBus.connect(ctx.destination); sfxBus.connect(ctx.destination);
  applyVolumes();
  const unlock = () => { if (ctx.state !== 'running') ctx.resume(); };
  for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, { capture: true });
  addEventListener('pagehide', rememberPosition);
  return ctx;
}
function applyVolumes() {
  if (!ctx) return;
  musicBus.gain.setTargetAtTime(prefs.muted ? 0 : prefs.music * MUSIC_LEVEL, ctx.currentTime, 0.05);
  sfxBus.gain.setTargetAtTime(prefs.muted ? 0 : prefs.sfx, ctx.currentTime, 0.05);
}
async function getManifest() { return (manifest ??= fetch(BASE + 'manifest.json').then((r) => r.json()).catch(() => ({ tracks: {}, sfx: {} }))); }
function buffer(name) {
  if (!buffers.has(name)) buffers.set(name, fetch(BASE + name + '.mp3').then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }).then((a) => ctx.decodeAudioData(a)).catch((e) => { console.warn('audio', name, e.message); buffers.delete(name); return null; }));
  return buffers.get(name);
}

/** Crossfade to a looping track. Calling it with the track already playing does nothing. */
export async function music(name, { fade = 1.6 } = {}) {
  if (!ensure()) return;
  wanted = name;
  if (current?.name === name) return;
  const m = await getManifest(); const info = m.tracks?.[name];
  const buf = name && info ? await buffer(name) : null;
  if (wanted !== name) return; // another call won the race
  stopCurrent(fade);
  if (!buf) return;
  const gain = ctx.createGain(); gain.connect(musicBus);
  const now = ctx.currentTime + 0.05;
  gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(1, now + fade);
  // carry on where we left off if this same track was playing a moment ago (page change or reload)
  let offset = 0;
  try { const p = JSON.parse(sessionStorage.getItem(POS)); if (p?.name === name && Date.now() - p.at < 15000) offset = (p.pos + (Date.now() - p.at) / 1000) % info.loop; } catch {}
  const cur = { name, gain, sources: [], loop: info.loop, buf, t0: now - offset };
  const play = (when, from) => { const s = ctx.createBufferSource(); s.buffer = buf; s.connect(gain); s.start(when, from); cur.sources.push(s); s.onended = () => { cur.sources = cur.sources.filter((x) => x !== s); }; };
  play(now, offset);
  // each pass starts exactly one loop length after the previous; the rendered tail rings over the next pass's start
  cur.next = cur.t0 + info.loop;
  cur.timer = setInterval(() => { while (ctx.currentTime > cur.next - 2) { play(Math.max(cur.next, ctx.currentTime), Math.max(0, ctx.currentTime - cur.next)); cur.next += info.loop; } }, 400);
  current = cur;
}
function stopCurrent(fade) {
  if (!current) return;
  const c = current; current = null; clearInterval(c.timer);
  const t = ctx.currentTime; c.gain.gain.cancelScheduledValues(t); c.gain.gain.setValueAtTime(c.gain.gain.value, t); c.gain.gain.linearRampToValueAtTime(0, t + fade);
  c.sources.forEach((s) => { try { s.stop(t + fade + 0.05); } catch {} });
}
export function stopMusic(fade = 1) { wanted = null; if (ctx) stopCurrent(fade); }
function rememberPosition() {
  if (!current || !ctx) return;
  try { sessionStorage.setItem(POS, JSON.stringify({ name: current.name, pos: (ctx.currentTime - current.t0) % current.loop, at: Date.now() })); } catch {}
}

/** Play a one-shot effect. `duck` dips the music under it (for jingles). */
export async function sfx(name, { vol = 1, rate = 1, delay = 0, duck = false } = {}) {
  if (!ensure()) return;
  if (ctx.state !== 'running') { // inside the first click: resume, but never play a stale sound much later
    buffer(name);
    await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 120))]);
    if (ctx.state !== 'running') return;
  }
  const buf = await buffer(name); if (!buf) return;
  const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = vol * (TRIM[name] ?? 0.7);
  s.connect(g); g.connect(sfxBus); const t = ctx.currentTime + delay; s.start(t);
  if (duck && current) { const p = current.gain.gain; p.cancelScheduledValues(t); p.setTargetAtTime(0.35, t, 0.08); p.setTargetAtTime(1, t + buf.duration * 0.8, 0.6); }
}
/** Fetch and decode effects ahead of time so the first play is instant. */
export async function preload(names) { if (!ensure()) return; (names || Object.keys((await getManifest()).sfx || {})).forEach((n) => buffer(n)); }

export function getPrefs() { return { ...prefs }; }
export function setPrefs(p) { Object.assign(prefs, p); try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch {} applyVolumes(); }
export const TRACK_NAMES = { night: 'Neon Window (main menu, evening)', morning: 'Corner Counter (morning)', afternoon: 'Window Shopping (afternoon)', workshop: 'Night Bench (workbench)', studio: 'Facets (design studio)' };

/** A little block of two sliders and a mute box, used in both menus. */
export function soundControls(doc = document) {
  const wrap = doc.createElement('div'); wrap.className = 'dd-sound';
  const row = (label, key) => {
    const l = doc.createElement('label'); l.textContent = label;
    const r = doc.createElement('input'); r.type = 'range'; r.min = 0; r.max = 1; r.step = 0.05; r.value = prefs[key];
    r.oninput = () => { setPrefs({ [key]: +r.value, muted: false }); mute.checked = false; if (key === 'sfx') sfx('click'); };
    l.append(r); return l;
  };
  const ml = doc.createElement('label'); ml.className = 'mute'; const mute = doc.createElement('input'); mute.type = 'checkbox'; mute.checked = prefs.muted; mute.onchange = () => setPrefs({ muted: mute.checked }); ml.append(mute, doc.createTextNode(' Mute all'));
  wrap.append(row('Music', 'music'), row('Effects', 'sfx'), ml);
  return wrap;
}
export const SOUND_CSS = `.dd-sound{display:flex;flex-direction:column;gap:6px;font:800 14px Nunito,system-ui,sans-serif}
.dd-sound label{display:flex;align-items:center;justify-content:space-between;gap:12px}
.dd-sound input[type=range]{flex:1;max-width:190px;accent-color:#c8962e}
.dd-sound .mute{justify-content:flex-start;font-weight:700}`;

window.__audio = { get state() { return ctx?.state || 'none'; }, get track() { return current?.name || null; }, get wanted() { return wanted; }, prefs };

/** Short synthesised sounds with no audio file: 'pick' (pick on rock), 'clink' (pick on crystal), 'rubble' (falling stones).
 *  Plays on the effects bus, so the sound settings apply. */
export function synth(kind) {
  if (!ensure() || ctx.state !== 'running') return;
  const t = ctx.currentTime, out = ctx.createGain(); out.connect(sfxBus);
  const noise = (dur, f, q, vol, at = 0) => {
    const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = b; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; g.gain.value = vol;
    src.connect(bp); bp.connect(g); g.connect(out); src.start(t + at);
  };
  const ping = (f, dur, vol, at = 0) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.001, t + at + dur);
    o.connect(g); g.connect(out); o.start(t + at); o.stop(t + at + dur);
  };
  if (kind === 'pick') { noise(0.18, 900, 0.8, 0.9); noise(0.4, 220, 0.6, 0.6, 0.02); ping(1900, 0.12, 0.08); }
  else if (kind === 'clink') { noise(0.12, 1600, 1.2, 0.6); ping(2600, 0.5, 0.18); ping(3900, 0.35, 0.1, 0.01); }
  else if (kind === 'rubble') { for (let k = 0; k < 6; k++) noise(0.15 + Math.random() * 0.2, 300 + Math.random() * 900, 1, 0.35, 0.05 + k * 0.06 + Math.random() * 0.05); }
}

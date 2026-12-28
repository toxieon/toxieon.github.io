// All sound is made on the spot with WebAudio. No files.
let c = null, out = null, noise = null, eng = null, musicOn = true, wind = null; export let muted = false;
export const ctx = () => c || init();
export function init() {
  if (c) { if (c.state === 'suspended') c.resume(); return c; }
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; c = new A(); out = c.createDynamicsCompressor(); const g = c.createGain(); g.gain.value = .75; out.connect(g); g.connect(c.destination); out.master = g;
  noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), eg = c.createGain(); o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 300; eg.gain.value = 0; o.connect(f); o2.connect(f); f.connect(eg); eg.connect(out); o.start(); o2.start(); eng = { o, o2, f, g: eg };
  const w = c.createBufferSource(), wf = c.createBiquadFilter(), wg = c.createGain(); w.buffer = noise; w.loop = true; wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = .6; wg.gain.value = .02; w.connect(wf); wf.connect(wg); wg.connect(out); w.start(); wind = { f: wf, g: wg }; return c;
}
export function mute(m) { muted = m; if (out) out.master.gain.value = m ? 0 : .75; }
export function music(on) { musicOn = on; }
export function engine(sp, boost, wet) { if (!eng) return; const t = c.currentTime, f = 42 + sp * 4.6 + (boost ? 34 : 0) + (wet ? 0 : 42); eng.o.frequency.setTargetAtTime(f, t, .08); eng.o2.frequency.setTargetAtTime(f * .501, t, .08); eng.f.frequency.setTargetAtTime(220 + sp * 26 + (boost ? 500 : 0), t, .1); eng.g.gain.setTargetAtTime(sp < .3 ? .018 : .04 + (boost ? .025 : 0), t, .1); }
export function engineOff() { if (eng) eng.g.gain.setTargetAtTime(0, c.currentTime, .1); }
export function weather(k) { if (wind) { wind.g.gain.setTargetAtTime(.02 + k * .14, c.currentTime, .5); wind.f.frequency.setTargetAtTime(420 + k * 500 + Math.sin(c.currentTime * .7) * 150 * k, c.currentTime, .3); } }
function tone(f, d, { type = 'square', v = .12, to, at = 0, a = .004 } = {}) { if (!c) return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + .02); }
function hiss(d, { f = 900, to = 200, v = .25, q = .7, at = 0, type = 'lowpass' } = {}) { if (!c) return; const t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + d); }
export const near = d => Math.max(0, 1 - d / 150) ** 1.6;
export const play = {
  shot(k = 1) { hiss(.35, { f: 1800, to: 120, v: .5 * k }); tone(150, .28, { type: 'sine', to: 38, v: .5 * k }); },
  boom(k = 1) { hiss(1.1, { f: 1300, to: 50, v: .8 * k }); tone(90, .8, { type: 'sine', to: 24, v: .7 * k }); },
  splash(k = 1) { hiss(.4, { f: 2600, to: 500, v: .22 * k, type: 'bandpass' }); },
  slam(k = 1) { hiss(.5, { f: 1200, to: 200, v: .4 * k }); tone(70, .25, { type: 'sine', to: 35, v: .4 * k }); },
  hurt() { hiss(.25, { f: 900, to: 150, v: .5 }); tone(190, .22, { type: 'sawtooth', to: 60, v: .25 }); },
  hook() { tone(340, .06, { v: .14 }); tone(680, .09, { v: .14, at: .06 }); }, cut() { tone(420, .1, { to: 140, v: .14 }); }, no() { tone(150, .1, { v: .13 }); tone(120, .14, { v: .13, at: .09 }); },
  coin(n = 1) { const s = 1 + (n - 1) * .12; [880, 1174, 1568, 2093].forEach((f, i) => tone(f * s, .16, { type: 'triangle', v: .16, at: i * .06 })); hiss(.1, { f: 6000, to: 3000, v: .1, type: 'highpass' }); },
  quota() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => { tone(f, .22, { v: .12, at: i * .1 }); tone(f / 2, .22, { type: 'triangle', v: .14, at: i * .1 }); }); },
  horn(p = 0, big) { const f = [185, 233, 147, 277, 311, 208][p % 6] * (big ? .5 : 1), d = big ? 1.2 : .5, v = big ? .34 : .16; tone(f, d, { type: 'sawtooth', v, a: .02 }); tone(f * 1.26, d, { type: 'sawtooth', v: v * .8, a: .02 }); if (big) hiss(1, { f: 700, to: 90, v: .5 }); },
  ping() { tone(1250, 1.1, { type: 'sine', v: .2, to: 1180 }); tone(1250, .8, { type: 'sine', v: .07, at: .35, to: 1180 }); },
  spot() { tone(311, .16, { type: 'sawtooth', v: .14 }); tone(311, .3, { type: 'sawtooth', v: .14, at: .2 }); },
  warn() { [0, .2, .4].forEach(a => tone(740, .12, { v: .1, at: a })); },
  moo(k = 1) { tone(155, .9, { type: 'sawtooth', to: 112, v: .2 * k, a: .12 }); }, quack(k = 1) { [0, .13].forEach(a => tone(620, .1, { type: 'sawtooth', to: 330, v: .14 * k, at: a })); },
  piano(k = 1) { [0, 1, 2, 3].forEach(i => tone([131, 147, 185, 208, 262, 277, 370, 415][Math.floor(Math.random() * 8)], .9, { type: 'triangle', v: .22 * k, at: i * .03 })); },
  thunk(k = 1) { tone(120, .14, { type: 'triangle', to: 55, v: .35 * k }); hiss(.08, { f: 1500, to: 400, v: .2 * k }); }, clink(k = 1) { tone(1900, .16, { type: 'triangle', to: 1300, v: .12 * k }); hiss(.12, { f: 5000, to: 2500, v: .14 * k, type: 'highpass' }); },
  chomp() { tone(90, .2, { type: 'square', to: 40, v: .4 }); hiss(.3, { f: 700, to: 100, v: .5 }); }, thunder() { hiss(2.4, { f: 380, to: 40, v: .9 }); },
  storm() { [98, 92, 82, 65].forEach((f, i) => { tone(f, 1.6, { type: 'sawtooth', v: .22, at: i * .55, a: .1 }); tone(f * 1.5, 1.6, { type: 'sawtooth', v: .12, at: i * .55, a: .1 }); }); hiss(3, { f: 400, to: 60, v: .5 }); },
  ui() { tone(520, .05, { type: 'triangle', v: .1 }); }, buy() { tone(392, .08, { v: .1 }); tone(784, .14, { v: .1, at: .07 }); }, lose() { [392, 370, 349, 233].forEach((f, i) => tone(f, i === 3 ? 1.2 : .3, { type: 'sawtooth', v: .14, at: i * .32 })); }, tick() { tone(1400, .04, { v: .08 }); },
  air(n) { tone(400, .3, { type: 'triangle', to: 1200, v: .13 }); }, bump(ty, k) { if (ty === 'cow') this.moo(k); else if (ty === 'duck') this.quack(k); else if (ty === 'piano') this.piano(k); else if (ty === 'gnome' || ty === 'dunny' || ty === 'gold' || ty === 'esky') this.clink(k); else this.thunk(k); },
};
// a small original jig that speeds up as the clock runs down
const MEL = [7, 9, 11, 14, 11, 9, 7, 4, 7, 9, 7, 4, 2, 4, 7, 4, 2, 0, 4, 7, 9, 11, 9, 7, 9, 11, 14, 16, 14, 11, 9, 7, 9, 7, 4, 2, 7, 11, 14, 16, 14, 11, 9, 11, 9, 7, 4, 7], BAS = [0, 0, 5, 7, 0, 5, 7, 0]; let mt = 0, mi = 0;
export function tune(urg, mood) { // urg 0..1, mood: 0 calm/menu, 1 at sea, 2 storm
  if (!c || !musicOn || muted) { mt = 0; return; } const now = c.currentTime; if (mt < now - .3) mt = now + .05; const st = (mood === 0 ? .235 : .185 - urg * .07);
  while (mt < now + .25) { const i = mi % MEL.length, at = mt - now, tr = mood === 2 ? -3 : 0; const f = n => 220 * 2 ** ((n + tr) / 12); const bar = Math.floor(mi / 6) % 8;
    if (i % 6 === 0) tone(f(BAS[bar] - 12), st * 2.2, { type: 'triangle', v: .13, at }); if (i % 6 === 3) { tone(f(BAS[bar]), st, { type: 'triangle', v: .06, at }); tone(f(BAS[bar] + 7), st, { type: 'triangle', v: .05, at }); }
    if (Math.floor(mi / 48) % 3 !== 2 || mood) tone(f(MEL[i] + (mood === 2 && (MEL[i] % 12 === 4 || MEL[i] % 12 === 11) ? -1 : 0)), st * 1.3, { type: mood === 2 ? 'sawtooth' : 'square', v: mood === 2 ? .034 : .03, at, a: .012 }); if (mood && i % 3 === 0) hiss(.04, { f: 7000, to: 4000, v: .035, at, type: 'highpass' }); mt += st; mi++; }
}

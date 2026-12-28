// Runs the match: your boat, everyone else's boat, cannonballs, and talking to the host.
import { TAU, clamp, lerp, damp, angDiff, hyp, pick, smooth, sea, waveAt, statsOf, stepBoat, makeIslands, LOOT, LOOT_IDS, FOES, FORECASTS, ZONE, HARBOUR, SHIFT, MAXP, COLORS, BOATS } from './core.js';
import { Sim, brain, GARY, SAFE } from './sim.js';
import { HostNet, join, newCode, Voice } from './net.js';

export const BUILD = '1.0.1';
const NAMES = ['Shazza', 'Davo', 'Kev', 'Bazza', 'Tina', 'Muz'];
const blank = () => ({ loot: new Map(), foes: new Map(), shark: null, rec: null, phase: 'lobby', day: 0, cash: 0, quota: 0, T: SHIFT, fc: 'normal', order: 'cow', islands: [] });

export class Game {
  constructor(hooks) { this.h = hooks; this.reset(); }
  reset() { this.players = new Map(); this.me = null; this.host = false; this.sim = null; this.w = blank(); this.shots = []; this.strikes = []; this.net = null; this.link = null; this.code = ''; this.title = true; this.sn = 0; this.st = 0; this.voice = null; this.inp = { steer: 0, thr: 0, boost: false }; this.stale = 0; this.w.islands = [{ x: 0, z: -40, r: 19, home: 1 }]; }
  mk(o) { const p = { id: o.id, name: o.name, boat: o.boat, color: o.color, bot: o.bot || false, up: o.up || {}, st: {}, mode: 'boat', x: 0, y: 0, z: 6, yaw: 0, vx: 0, vz: 0, vy: 0, yr: 0, pitch: 0, roll: 0, hp: 100, juice: 2.6, tow: [], tb: 0, cd: 0, sx: 0, sy: 0, sz: 6, syaw: 0 }; p.hp = statsOf(p).hp; this.players.set(p.id, p); this.place(p); return p; }
  place(p) { const i = [...this.players.keys()].indexOf(p.id); p.x = p.sx = (i - 1.5) * 5; p.z = p.sz = 5; p.yaw = p.syaw = 0; p.vx = p.vz = p.vy = 0; p.y = p.sy = waveAt(p.x, p.z); p.lh = undefined; p.mode = 'boat'; p.hp = statsOf(p).hp; p.juice = statsOf(p).juice; }

  // ---- starting ----
  startHost(prof, { solo, gary }) {
    this.reset(); this.title = false; this.host = true; this.sim = this.w = new Sim(this); this.w.islands = [{ x: 0, z: -40, r: 19, home: 1 }]; this.me = this.mk({ id: 1, ...prof }); this.nid = 2; if (gary) this.addGary();
    if (solo) { this.sim.startRun(); return; }
    this.code = newCode(); this.net = new HostNet(this.code, MAXP - 1, l => this.welcome(l), s => this.h.net && this.h.net(s)); this.h.lobby();
  }
  addGary() { if (this.players.size >= MAXP || [...this.players.values()].some(p => p.bot)) return; const used = [...this.players.values()].map(p => p.color); this.mk({ id: this.nid++, name: 'Gary', boat: 'tinny', color: COLORS.find(c => !used.includes(c)), bot: true }); this.roster(); }
  dropGary() { for (const p of this.players.values()) if (p.bot) { this.sim.leave(p); this.players.delete(p.id); } this.roster(); }
  welcome(l) {
    l.on = m => {
      if (m.t === 'join' && !l.pid) {
        if (this.players.size >= MAXP) this.dropGary(); const used = [...this.players.values()].map(p => p.color); const name = String(m.name || pick(NAMES)).slice(0, 12), color = COLORS.includes(m.color) && !used.includes(m.color) ? m.color : COLORS.find(c => !used.includes(c)); const p = this.mk({ id: this.nid++, name, boat: BOATS[m.boat] ? m.boat : 'tinny', color }); l.pid = p.id; p.link = l;
        l.send({ t: 'init', id: p.id, code: this.code, seed: this.sim.seed, ph: this.sim.phase, day: this.sim.day, b: BUILD }); this.roster(); l.send(this.sim.snap()); if (this.sim.phase === 'sea') l.send({ t: 'ev', e: 'day', day: this.sim.day, seed: this.sim.seed, fc: this.sim.fc, order: this.sim.order, quota: this.sim.quota, late: 1 }); if (this.sim.phase === 'shop') l.send({ t: 'ev', e: 'paid', day: this.sim.day, quota: this.sim.quota, earn: 0, left: this.sim.cash });
        this.emit({ e: 'msg', t: `${p.name} joined the crew`, s: 1 }); if (this.voice && this.voice.stream) this.voice.call(p.id);
      } else if (l.pid) this.fromGuest(this.players.get(l.pid), m);
    };
    l.gone = () => { const p = this.players.get(l.pid); if (!p) return; this.sim.leave(p); this.players.delete(p.id); if (this.voice) this.voice.drop(p.id); this.roster(); this.emit({ e: 'msg', t: `${p.name} abandoned ship`, s: 1 }); if (this.sim.phase === 'shop' && this.sim.humans().length && this.sim.humans().every(q => q.ready)) this.sim.nextDay(); };
  }
  roster() { this.bcast({ t: 'ros', R: [...this.players.values()].map(p => ({ id: p.id, name: p.name, boat: p.boat, color: p.color, bot: p.bot, up: p.up })) }); this.h.roster(); }
  bcast(o, fast, not) { if (this.net) for (const l of this.net.links) if (l.pid && l.pid !== not) l.send(o, fast); }
  emit(o) { if (this.host) this.bcast({ t: 'ev', ...o }); this.on(o); if (o.e === 'bought') this.roster(); }
  async joinCrew(code, prof) {
    const l = await join(code, MAXP - 1); this.reset(); this.title = false; this.link = l; this.code = code; const early = [];
    return new Promise((ok, no) => { const tm = setTimeout(() => { l.close(); no(new Error('nobody')); }, 9000);
      l.gone = () => { clearTimeout(tm); if (!this.me) no(new Error('nobody')); else this.h.lost(); };
      l.on = m => { if (m.t === 'init') { clearTimeout(tm); this.myId = m.id; this.w.day = m.day; this.w.phase = m.ph; if (m.day) this.w.islands = makeIslands(m.seed); early.forEach(q => this.fromHost(q)); l.on = q => this.fromHost(q); if (m.b !== BUILD) this.h.toast('Different game version to the host. Refresh both if it plays up.'); this.wait = () => { if (this.me) { this.wait = null; if (m.ph === 'lobby') this.h.lobby(); ok(); } }; this.wait(); } else early.push(m); };
      l.send({ t: 'join', name: prof.name, boat: prof.boat, color: prof.color }); });
  }

  // ---- messages ----
  fromGuest(p, m) {
    if (!p) return; const S = this.sim; const fin = v => Number.isFinite(v) ? v : 0;
    switch (m.t) {
      case 's': { const a = m.a; if (!Array.isArray(a)) return; p.sx = fin(a[0]); p.sy = fin(a[1]); p.sz = fin(a[2]); p.syaw = fin(a[3]); p.vx = clamp(fin(a[4]), -60, 60); p.vz = clamp(fin(a[5]), -60, 60); p.pitch = fin(a[6]); p.roll = fin(a[7]); p.hp = fin(a[8]); p.boosting = !!a[9]; break; }
      case 'hook': S.hook(p); break; case 'ping': S.ping(p); break; case 'horn': S.horn(p); break; case 'buy': S.buy(p, String(m.id)); break; case 'reroll': S.reroll(p); break; case 'ready': S.ready(p); break; case 'off': S.clockOff(p); break;
      case 'say': S.say(p, String(m.x).slice(0, 40)); break; case 'air': this.airPay(p, clamp(fin(m.a), 0, 4)); break;
      case 'mode': if (m.m !== p.mode) { const was = p.mode; p.mode = m.m === 'duck' ? 'duck' : 'boat'; S.modeChange(p, was, String(m.w || '')); } break;
      case 'fire': { const s = m.s; if (s && [s.x, s.y, s.z, s.vx, s.vy, s.vz].every(Number.isFinite)) { const q = { i: String(s.i), k: 'c', o: p.id, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, d: statsOf(p).dmg, age: 0 }; this.shots.push(q); this.bcast({ t: 'ev', e: 'shot', s: q }, false, p.id); this.h.on({ e: 'shot', s: q }); } break; }
      case 'v': if (m.to === this.me.id) { this.voice = this.voice || this.mkVoice(); this.voice.got({ ...m, from: p.id }); } else { const o = this.players.get(m.to); if (o && o.link) o.link.send({ ...m, from: p.id }); } break;
    }
  }
  fromHost(m) {
    this.stale = 0; if (m.t === 'ev') return this.on(m);
    if (m.t === 'v') { this.voice = this.voice || this.mkVoice(); return this.voice.got(m); }
    if (m.t === 'ros') { const ids = new Set(); for (const r of m.R) { ids.add(r.id); let p = this.players.get(r.id); if (!p) { const isNew = !!this.me; p = this.mk(r); if (isNew && this.voice && this.voice.stream && !r.bot) this.voice.call(r.id); } Object.assign(p, { name: r.name, boat: r.boat, color: r.color, bot: r.bot, up: r.up }); } for (const id of [...this.players.keys()]) if (!ids.has(id)) { this.players.delete(id); if (this.voice) this.voice.drop(id); } this.me = this.players.get(this.myId); if (this.wait) this.wait(); return this.h.roster(); }
    if (m.t === 'snap') this.applySnap(m);
  }
  applySnap(m) {
    const w = this.w; if (m.st < (this.lastSnap || 0) - 0 && m.st > (this.lastSnap || 0) - 5) return; this.lastSnap = m.st; if (Math.abs(sea.t - m.st) > .6) sea.t = m.st; else this.slew = m.st - sea.t;
    w.phase = m.ph; w.day = m.d; w.T = m.T; w.cash = m.c; w.quota = m.q; w.fc = m.fc; w.order = m.o;
    for (const a of m.P) { const p = this.players.get(a[0]); if (!p) continue; p.tow = a[11]; p.tb = a[12]; p.ready = !!a[14]; if (p === this.me) continue; p.sx = a[1]; p.sy = a[2]; p.sz = a[3]; p.syaw = a[4]; p.vx = a[5]; p.vz = a[6]; p.pitch = a[7]; p.roll = a[8]; p.mode = a[9] ? 'duck' : 'boat'; p.hp = a[10]; p.boosting = !!a[13]; }
    const sync = (map, list, f) => { const seen = new Set(); for (const a of list) { seen.add(a[0]); let o = map.get(a[0]); const n = !o; if (n) { o = { id: a[0] }; map.set(a[0], o); } f(o, a); o.sx = a[2]; o.sz = a[3]; o.syaw = a[4]; o.vx = a[5]; o.vz = a[6]; if (n) { o.x = a[2]; o.z = a[3]; o.yaw = a[4]; } } for (const k of [...map.keys()]) if (!seen.has(k)) map.delete(k); };
    sync(w.loot, m.L, (o, a) => { o.ty = LOOT_IDS[a[1]]; o.v = a[7]; o.by = a[8]; o.fuse = a[9]; }); sync(w.foes, m.F, (o, a) => { o.ty = a[1]; o.hits = a[7]; o.up = !!a[8]; o.al = a[9]; });
    const one = (k, a, f) => { if (!a) { w[k] = null; return; } const o = w[k] || (w[k] = { x: a[0], z: a[1], yaw: a[2] }); o.sx = a[0]; o.sz = a[1]; o.syaw = a[2]; f(o); }; one('shark', m.S, o => { o.has = m.S[3]; o.vx = m.S[4]; o.vz = m.S[5]; }); one('rec', m.R, o => { o.vx = m.R[3]; o.vz = m.R[4]; });
  }
  tell(o) { if (this.host) { const m = o; if (m.t !== 'mode' && m.t !== 'fire') this.fromGuest(this.me, m); } else if (this.link) this.link.send(o); }

  // ---- what you do ----
  hook() { this.tell({ t: 'hook' }); }
  horn() { if ((this.me.hc || 0) > 0) return; this.me.hc = statsOf(this.me).horn ? 5 : .6; this.tell({ t: 'horn' }); }
  ping() { if ((this.me.pc || 0) > 0 || this.me.mode === 'duck') return; this.me.pc = 7; this.tell({ t: 'ping' }); }
  say(x) { this.tell({ t: 'say', x }); }
  taxi() { const p = this.me; if (p.mode !== 'duck') return; this.place(p); this.setMode(p, 'boat', 'taxi'); }
  setMode(p, m, why) { const was = p.mode === m ? (m === 'boat' ? 'duck' : 'boat') : p.mode; p.mode = m; if (this.host) this.sim.modeChange(p, was, why); else this.link.send({ t: 'mode', m, w: why }); }
  lockOn(p, yaw, cone = .62, range = 78) { let b = null, bs = 1e9; const c = (o, r = 1) => { const dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz); if (d > range || d < 3) return; const a = Math.abs(angDiff(yaw, Math.atan2(dx, dz))); if (a > cone) return; const s = d * .6 + a * 55 * r; if (s < bs) { bs = s; b = o; } }; for (const f of this.w.foes.values()) if (f.up) c(f); if (this.w.shark) c(this.w.shark, .8); for (const l of this.w.loot.values()) if (l.ty === 'mine' && !l.by && hyp(l.x - p.x, l.z - p.z) > 11) c(l, 2.2); return b; }
  fire(yaw) { const p = this.me; if (p.cd > 0 || p.mode === 'duck' || !['sea', 'lobby'].includes(this.w.phase)) return false; p.cd = statsOf(p).reload; const t = this.lockOn(p, yaw); if (t) this.fireAt(p, t, 0); else this.fireAt(p, { x: p.x + Math.sin(yaw) * 48, z: p.z + Math.cos(yaw) * 48, vx: 0, vz: 0 }, 0); return true; }
  fireAt(p, t, err) {
    const S = statsOf(p), n = S.triple ? [0, -.13, .13] : [0]; const y0 = p.y + 1.6; let first = 1; for (const off of n) { let d = hyp(t.x - p.x, t.z - p.z), ti = d / 42; const e = err * (1 + d * .04), tx = t.x + (t.vx || 0) * ti + (Math.random() - .5) * e * 2, tz = t.z + (t.vz || 0) * ti + (Math.random() - .5) * e * 2; const a = Math.atan2(tx - p.x, tz - p.z) + off; d = Math.max(6, hyp(tx - p.x, tz - p.z)); ti = d / 42; const s = { i: p.id + '-' + (++this.sn), k: 'c', o: p.id, x: p.x + Math.sin(a) * 2.6, y: y0, z: p.z + Math.cos(a) * 2.6, vx: Math.sin(a) * 42, vz: Math.cos(a) * 42, vy: (waveAt(t.x, t.z) + 1 - y0 + 6 * ti * ti) / ti, d: S.dmg, age: 0, q: first ? 0 : 1 }; first = 0;
      this.shots.push(s); if (this.host) this.bcast({ t: 'ev', e: 'shot', s }); else this.link.send({ t: 'fire', s }); this.h.on({ e: 'shot', s }); }
    const a = Math.atan2(t.x - p.x, t.z - p.z); p.vx -= Math.sin(a) * 1.6; p.vz -= Math.cos(a) * 1.6;
  }
  addShot(s) { s.i = 'h' + (++this.sn); s.age = 0; this.emit({ e: 'shot', s }); }
  airPay(p, a) { const c = Math.round(a * 10 / 5) * 5; if (c > 0 && this.w.phase === 'sea' && this.sim) { this.sim.cash += c; this.sim.dayEarn += c; this.sim.stat(p, 'air', a); } }

  // ---- taking damage (each player's own device decides what hit them) ----
  hurt(p, d, kx = 0, kz = 0, why = '') {
    if (p.mode === 'duck') { p.vx += kx; p.vz += kz; return; } if (p.inv > 0 && d < 500) return; const w = this.w; if (w.phase !== 'sea') { p.vx += kx; p.vz += kz; return; } p.inv = .35; p.hp -= d; p.vx += kx; p.vz += kz; p.vy += Math.min(5, d * .12);
    if (p === this.me) this.h.hurt(d); else if (Math.random() < .3) this.sim.say(p, pick(GARY.hit));
    if (p.hp <= 0) { p.hp = 0; p.mode = 'duck'; p.vy = 8; p.juice = 2.6; this.setMode(p, 'duck', why); if (p.bot) { this.sim.say(p, pick(GARY.sunk)); p.back = 11; } }
  }
  get mine() { return this.host ? [this.me, ...[...this.players.values()].filter(p => p.bot)] : [this.me]; }

  // ---- events from the host ----
  on(o) {
    const w = this.w;
    switch (o.e) {
      case 'day': if (!this.host) { w.day = o.day; w.fc = o.fc; w.order = o.order; w.quota = o.quota; w.phase = 'sea'; w.loot.clear(); w.foes.clear(); w.shark = w.rec = null; w.islands = makeIslands(o.seed); } this.shots = []; this.strikes = []; for (const p of this.mine) this.place(p); break;
      case 'paid': if (!this.host) { w.phase = 'shop'; w.cash = o.left; } break; case 'over': if (!this.host) w.phase = 'over'; break;
      case 'shot': if (o.s.o < 0 || !this.shots.some(s => s.i === o.s.i)) this.shots.push({ ...o.s }); break;
      case 'sh': this.shots = this.shots.filter(s => s.i !== o.i); break;
      case 'strike': this.strikes.push({ p: o.p, t: o.w }); break;
      case 'boom': for (const p of this.mine) { const dx = p.x - o.x, dz = p.z - o.z, d = hyp(dx, dz); if (d < o.r + 2) { const k = 1 - d / (o.r + 3); this.hurt(p, Math.round(o.d * (.35 + .65 * k)), dx / (d || 1) * k * 20, dz / (d || 1) * k * 20, 'boom'); p.vy += 7 * k; } } break;
      case 'shove': for (const p of this.mine) if (p.id !== o.pid) { const dx = p.x - o.x, dz = p.z - o.z, d = hyp(dx, dz); if (d < 24) { p.vx += dx / (d || 1) * 18 * (1 - d / 24); p.vz += dz / (d || 1) * 18 * (1 - d / 24); p.vy += 3; } } break;
    }
    this.h.on(o);
  }

  // ---- every frame ----
  frame(dt) {
    dt = Math.min(dt, .1); const w = this.w; sea.t += dt; if (this.slew) { const k = clamp(this.slew, -dt * .3, dt * .3); sea.t += k; this.slew -= k; }
    const base = w.phase === 'sea' ? Math.min(1.25, .82 + w.day * .055) * ((FORECASTS[w.fc] || {}).amp || 1) * (1 + smooth(25, -6, w.T) * .75) : .6; sea.amp = lerp(sea.amp, base, damp(.7, dt));
    if (!this.me) return; const steps = Math.max(1, Math.ceil(dt / .021)), h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h);
    if (this.voice) for (const p of this.players.values()) if (p !== this.me) this.voice.vol(p.id, w.phase === 'sea' ? clamp(1.25 - hyp(p.x - this.me.x, p.z - this.me.z) / 95, .04, 1) : 1);
    this.st -= dt; const relay = this.host ? 1 / 12 : this.link && !this.link.direct ? 1 / 10 : 1 / 15;
    if (this.st <= 0) { this.st = relay; if (this.host) { if (this.net && this.net.links.length) { this.tk = (this.tk || 0) + 1; const s = this.sim.snap(); for (const l of this.net.links) if (l.pid && (l.direct || this.tk % 2)) l.send(s, true); } } else if (this.link) { const p = this.me, n = v => Math.round(v * 100) / 100; this.link.send({ t: 's', a: [n(p.x), n(p.y), n(p.z), n(p.yaw), n(p.vx), n(p.vz), n(p.pitch), n(p.roll), Math.round(p.hp), p.boosting ? 1 : 0] }, true); } }
    if (!this.host && this.link) this.stale += dt;
  }
  step(dt) {
    const w = this.w, live = w.phase === 'sea' || w.phase === 'lobby';
    for (const p of this.mine) {
      for (const k of ['cd', 'hc', 'pc', 'inv']) if (p[k] > 0) p[k] -= dt; const S = statsOf(p), duck = p.mode === 'duck'; let inp = p === this.me ? (this.auto && this.host ? brain(p, this.sim, this, dt) : this.inp) : brain(p, this.sim, this, dt); if (!live) inp = { steer: 0, thr: 0, boost: false };
      let mass = 0; for (const id of p.tow) { const l = w.loot.get(id); if (l) mass += LOOT[l.ty].m; } for (const o of this.players.values()) if (o.tb === p.id) mass += o.mode === 'duck' ? 1 : 3;
      const ev = stepBoat(p, inp, S, dt, w.islands, mass, duck);
      if (ev.land && ev.slam > 2) { this.h.land(p, ev.land, ev.slam); if (ev.land > .95 && p === this.me && !duck) { if (this.host) this.airPay(p, ev.land); else this.link.send({ t: 'air', a: +ev.land.toFixed(2) }); } }
      if (ev.crash) { if (p === this.me) this.h.crash(ev.crash); if (ev.crash > 8) this.hurt(p, Math.round((ev.crash - 6) * 1.6), 0, 0, 'rock'); }
      const o = p.tb && this.players.get(p.tb); if (o) { const ax = o.x - Math.sin(o.yaw) * 2.4, az = o.z - Math.cos(o.yaw) * 2.4, dx = ax - p.x, dz = az - p.z, d = hyp(dx, dz); if (d > 5) { const k = (d - 5) * 9 * dt; p.vx += dx / d * k; p.vz += dz / d * k; if (d > 9) { p.x += dx / d * (d - 9) * .3; p.z += dz / d * (d - 9) * .3; } } }
      for (const q of this.players.values()) if (q !== p) { const dx = p.x - q.x, dz = p.z - q.z, d = hyp(dx, dz), m = duck || q.mode === 'duck' ? 2.2 : 3.1; if (d < m && d > 0) { const nx = dx / d, nz = dz / d, rv = (p.vx - q.vx) * nx + (p.vz - q.vz) * nz; p.x += nx * (m - d) * .6; p.z += nz * (m - d) * .6; if (rv < 0) { p.vx -= nx * rv * 1.1; p.vz -= nz * rv * 1.1; if (rv < -4) { this.h.crash(-rv, p, q); if (rv < -9) this.hurt(p, 5, 0, 0, 'mate'); } } } }
      if (!duck) for (const f of w.foes.values()) { if (!f.up) continue; const F = FOES[f.ty], c = Math.cos(f.yaw), s = Math.sin(f.yaw), dx = p.x - f.x, dz = p.z - f.z, al = clamp(dx * s + dz * c, -F.L / 2, F.L / 2), px = f.x + s * al, pz = f.z + c * al, ex = p.x - px, ez = p.z - pz, d = hyp(ex, ez), m = 3.4; if (d < m) { const nx = ex / (d || 1), nz = ez / (d || 1), rv = (p.vx - f.vx) * nx + (p.vz - f.vz) * nz; p.x = px + nx * m; p.z = pz + nz * m; if (rv < 0) { p.vx -= nx * rv * 1.6; p.vz -= nz * rv * 1.6; if (rv < -5) { this.hurt(p, 14, 0, 0, 'ram'); this.h.crash(-rv); } } } }
      const r = w.rec; if (r && live && w.phase === 'sea' && hyp(p.x, p.z) > SAFE) { const c = Math.cos(r.yaw), s = Math.sin(r.yaw), dx = p.x - r.x, dz = p.z - r.z, al = clamp(dx * s + dz * c, -17, 17); if (hyp(p.x - r.x - s * al, p.z - r.z - c * al) < 7) this.hurt(p, 999, r.vx, r.vz, 'reckoning'); }
      const home = hyp(p.x, p.z) < ZONE + 3; if (home) { if (duck) { p.hp = S.hp; this.setMode(p, 'boat', 'paddle'); } else if (p.hp < S.hp) p.hp = Math.min(S.hp, p.hp + 30 * dt); }
      if (p.bot && duck) { p.back = (p.back || 11) - dt; if (p.back <= 0) { this.place(p); this.setMode(p, 'boat', 'taxi'); } }
      for (const s of this.shots) { if (s.o === p.id || s.dead) continue; const d = hyp(s.x - p.x, s.z - p.z); if (d < 2.4 && (s.k === 't' || Math.abs(s.y - p.y) < 2.4)) { s.dead = 1; const v = hyp(s.vx, s.vz) || 1; this.hurt(p, s.o > 0 ? 7 : s.k === 't' ? 28 : 13, s.vx / v * (s.k === 't' ? 9 : 5), s.vz / v * (s.k === 't' ? 9 : 5), s.o > 0 ? 'mate' : 'shell'); this.h.hit(s, p); if (this.host && s.o > 0) this.sim.stat(this.players.get(s.o), 'ff'); } }
    }
    for (const q of this.strikes) { q.t -= dt; if (q.t <= 0) { for (const [x, z] of q.p) { this.h.on({ e: 'land', x, z }); for (const p of this.mine) { const dx = p.x - x, dz = p.z - z, d = hyp(dx, dz); if (d < 4.6) this.hurt(p, 22, dx / (d || 1) * 9, dz / (d || 1) * 9, 'strike'); } } } } this.strikes = this.strikes.filter(q => q.t > 0);
    // other people's boats glide towards where they were last seen
    const own = new Set(this.mine); const k = damp(11, dt); const glide = o => { o.sx += (o.vx || 0) * dt; o.sz += (o.vz || 0) * dt; if (hyp(o.sx - o.x, o.sz - o.z) > 25) { o.x = o.sx; o.z = o.sz; } o.x += (o.sx - o.x) * k; o.z += (o.sz - o.z) * k; o.yaw += angDiff(o.yaw, o.syaw) * k; };
    for (const p of this.players.values()) if (!own.has(p)) { glide(p); p.y += (Math.max(p.sy, waveAt(p.x, p.z) - .5) - p.y) * k; }
    if (this.host) this.sim.step(dt); else { w.T -= w.phase === 'sea' ? dt : 0; for (const l of w.loot.values()) glide(l); for (const f of w.foes.values()) glide(f); if (w.shark) glide(w.shark); if (w.rec) glide(w.rec); }
    for (const s of this.shots) { s.age += dt; if (s.k === 'c') s.vy -= 12 * dt; s.x += s.vx * dt; s.z += s.vz * dt; if (s.k === 'c') s.y += s.vy * dt; if (!s.dead && this.host && s.age > .04 && this.sim.shotHit(s)) { s.dead = 1; this.emit({ e: 'sh', i: s.i, x: s.x, z: s.z }); } if (s.k === 'c' ? s.y < waveAt(s.x, s.z) - .2 : s.age > 6) { if (!s.dead) this.h.splash(s); s.dead = 1; } for (const o of w.islands) if (!s.dead && s.y < 5 && hyp(o.x - s.x, o.z - s.z) < o.r) { s.dead = 1; this.h.splash(s); } }
    this.shots = this.shots.filter(s => !s.dead);
  }
  mkVoice() { return new Voice(m => { if (this.host) { const o = this.players.get(m.to); if (o && o.link) o.link.send({ ...m, from: this.me.id }); } else this.link.send(m); }, this.h.audio); }
  async mic(on) { this.voice = this.voice || this.mkVoice(); if (!on) { this.voice.stop(); return false; } await this.voice.start([...this.players.values()].filter(p => p !== this.me && !p.bot).map(p => p.id)); return true; }
  quit() { if (this.voice) this.voice.close(); if (this.net) this.net.close(); if (this.link) this.link.close(); this.reset(); }
}

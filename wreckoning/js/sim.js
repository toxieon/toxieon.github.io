// The host's world: cargo, warships, the shark, money and the clock. Guests only see snapshots of this.
import { TAU, clamp, damp, angDiff, hyp, pick, rng, WORLD, ZONE, HARBOUR, SHIFT, OVERTIME, sea, waveAt, LOOT, LOOT_IDS, FOES, FORECASTS, UPS, quota, makeIslands, statsOf } from './core.js';

const R = Math.random;
export const SAFE = HARBOUR - 12;

export class Sim {
  constructor(game) {
    this.g = game; this.loot = new Map(); this.foes = new Map(); this.shark = null; this.rec = null;
    this.phase = 'lobby'; this.day = 0; this.cash = 0; this.nid = 1; this.seed = 1; this.islands = []; this.T = SHIFT; this.quota = 0;
    this.fc = 'normal'; this.order = 'cow'; this.dayEarn = 0; this.total = 0; this.combo = { n: 0, t: 0 }; this.refill = 8; this.said = {};
  }
  get players() { return this.g.players; }
  humans() { return [...this.players.values()].filter(p => !p.bot); }
  ev(o) { this.g.emit(o); }

  startRun() { this.day = 0; this.cash = 0; this.total = 0; this.hist = []; for (const p of this.players.values()) { p.up = {}; p.st = {}; } this.nextDay(); }
  nextDay() {
    this.bank = this.day ? this.cash : 0; this.cash = 0; this.day++; this.phase = 'sea'; this.seed = Math.floor(R() * 1e9); this.islands = makeIslands(this.seed);
    this.T = SHIFT; this.dayEarn = 0; this.said = {}; this.quota = quota(this.day, this.humans().length + (this.players.size - this.humans().length) * .4);
    const opts = ['normal', 'king', 'soup', 'cows', 'ducks', 'mines', 'fleet'].filter(f => f !== this.fc && (f !== 'fleet' || this.day > 2));
    this.fc = this.day === 1 ? 'normal' : pick(opts);
    this.order = pick(['crate', 'esky', 'gnome', 'fridge', 'dunny', 'cow', 'bin', ...(this.day > 1 ? ['duck', 'piano'] : [])]);
    this.loot.clear(); this.foes.clear(); this.rec = null; this.shark = null; this.sharkIn = this.day >= 2 ? 25 : 1e9;
    const n = 26 + this.day * 2 + this.players.size * 4;
    for (let i = 0; i < n; i++) this.spawnLoot(); 
    for (let i = 0; i < 3; i++) this.spawnLoot(pick(['crate', 'esky', 'bin']), 40, 75);
    for (let i = 0; i < 3; i++) this.spawnLoot(this.order, 80, 240);
    if (this.fc === 'cows') for (let i = 0; i < 12; i++) this.spawnLoot('cow', 70, 260);
    if (this.fc === 'ducks') for (let i = 0; i < 8; i++) this.spawnLoot('duck', 70, 200);
    const mines = 5 + this.day * 2 + (this.fc === 'mines' ? 22 : 0);
    for (let i = 0; i < mines; i++) this.spawnLoot('mine', 95, WORLD - 20);
    const types = ['destroyer', 'cruiser', 'sub', 'battleship', 'carrier'].slice(0, clamp(this.day, 1, 5));
    let f = Math.min(2 + this.day, 9) * (this.fc === 'fleet' ? 2 : 1);
    if (this.day <= 5 && this.day > 1) { this.spawnFoe(types[types.length - 1]); f--; }
    while (f-- > 0) this.spawnFoe(pick(types));
    let k = 0; for (const p of this.players.values()) { p.tow = []; p.tb = 0; p.ready = false; p.slot = k++; }
    this.ev({ e: 'day', day: this.day, seed: this.seed, fc: this.fc, order: this.order, quota: this.quota });
  }
  spot(a, b, pad = 8) {
    for (let i = 0; i < 60; i++) { const an = R() * TAU, d = Math.sqrt(a * a + R() * (b * b - a * a)), x = Math.cos(an) * d, z = Math.sin(an) * d; if (!this.islands.some(o => hyp(o.x - x, o.z - z) < o.r + pad)) return [x, z]; }
    return [0, a];
  }
  spawnLoot(ty, a, b) {
    if (!ty) {
      const q = R(), tier = q < .4 ? 1 : q < .74 ? 2 : 3; const bag = []; LOOT_IDS.forEach(k => { if (LOOT[k].tier === tier) for (let i = 0; i < LOOT[k].w; i++) bag.push(k); }); ty = pick(bag);
      [a, b] = [[60, 170], [125, 280], [225, WORLD - 15]][tier - 1];
    }
    const [x, z] = this.spot(a, b); return this.addLoot(ty, x, z);
  }
  addLoot(ty, x, z, vx = 0, vz = 0, val) { const L = LOOT[ty], v = val || Math.round(L.val * (.85 + R() * .35)); const o = { id: this.nid++, ty, x, z, vx, vz, yaw: R() * TAU, v, max: v, by: 0, rx: x, rz: z }; this.loot.set(o.id, o); return o; }
  spawnFoe(ty) { const [x, z] = this.spot(this.day === 1 ? 185 : 150, WORLD - 30, 26); const F = FOES[ty]; const f = { id: this.nid++, ty, x, z, vx: 0, vz: 0, yaw: R() * TAU, hits: 0, hx: x, hz: z, cd: 2 + R() * 3, al: 0, wx: x, wz: z, up: ty !== 'sub' }; this.foes.set(f.id, f); return f; }

  // ---- things players ask for ----
  hook(p) {
    if (this.phase !== 'sea') return;
    if (p.tb) { p.tb = 0; this.ev({ e: 'cut', pid: p.id }); return; }
    if (p.mode === 'duck') return;
    const S = statsOf(p); let best = null, bd = 1e9;
    for (const l of this.loot.values()) { if (l.eat || p.tow.includes(l.id)) continue; const d = hyp(l.x - p.x, l.z - p.z) - LOOT[l.ty].r + (l.by ? 5 : 0); if (d < 10.5 && d < bd) { bd = d; best = l; } }
    const full = p.tow.length >= S.tow;
    if (best && !full) {
      if (best.by) { const o = this.players.get(best.by); if (o) { o.tow = o.tow.filter(i => i !== best.id); this.say(o, pick(['OI!', 'THAT WAS MINE', 'thief!!'])); } }
      best.by = p.id; p.tow.push(best.id); if (LOOT[best.ty].fuse && !best.fuse) { best.fuse = LOOT[best.ty].fuse; this.ev({ e: 'msg', t: "It's ticking. Why is it ticking?", s: 1 }); }
      this.ev({ e: 'hook', pid: p.id, id: best.id, ty: best.ty, v: best.v }); return;
    }
    for (const o of this.players.values()) if (o !== p && !o.tb && hyp(o.x - p.x, o.z - p.z) < 9 && o.tb !== p.id && p.tb !== o.id) { if (best && full && o.mode !== 'duck') break; o.tb = p.id; this.ev({ e: 'hook', pid: p.id, vic: o.id }); return; }
    if (best && full) { this.ev({ e: 'full', pid: p.id }); return; }
    const v = [...this.players.values()].find(o => o.tb === p.id); if (v) { v.tb = 0; this.ev({ e: 'cut', pid: p.id }); return; }
    if (p.tow.length) { const id = p.tow.pop(), l = this.loot.get(id); if (l) l.by = 0; this.ev({ e: 'cut', pid: p.id }); }
  }
  drop(p, all = true) { for (const id of p.tow) { const l = this.loot.get(id); if (l) l.by = 0; } p.tow = []; }
  ping(p) {
    const r = statsOf(p).ping; this.ev({ e: 'ping', pid: p.id, x: p.x, z: p.z, r });
    for (const f of this.foes.values()) if (hyp(f.x - p.x, f.z - p.z) < r * .75) { f.al = 14; f.up = true; }
  }
  horn(p) {
    this.ev({ e: 'horn', pid: p.id, big: statsOf(p).horn });
    if (!statsOf(p).horn) return;
    for (const l of this.loot.values()) { const dx = l.x - p.x, dz = l.z - p.z, d = hyp(dx, dz); if (d < 24 && l.by !== p.id) { const k = 16 * (1 - d / 24) / Math.sqrt(LOOT[l.ty].m); l.vx += dx / (d || 1) * k; l.vz += dz / (d || 1) * k; } }
    for (const f of this.foes.values()) { const dx = f.x - p.x, dz = f.z - p.z, d = hyp(dx, dz); if (d < 24) { f.x += dx / d * 3; f.z += dz / d * 3; f.cd += 1.5; } }
    this.ev({ e: 'shove', pid: p.id, x: p.x, z: p.z });
  }
  buy(p, id) { const U = UPS[id]; if (this.phase !== 'shop' || !U) return; const lv = (p.up || {})[id] || 0, c = Math.round(U.c * (1 + lv * .6)); if (lv >= U.max || this.cash < c) return; this.cash -= c; p.up = { ...p.up, [id]: lv + 1 }; this.ev({ e: 'bought', pid: p.id, id, c }); }
  reroll(p) { if (this.phase === 'shop' && this.cash >= 25) { this.cash -= 25; this.ev({ e: 'reroll', pid: p.id }); } }
  ready(p) { if (this.phase !== 'shop') return; p.ready = true; if (this.humans().every(q => q.ready)) this.nextDay(); }
  clockOff(p) {
    if (this.phase !== 'sea' || this.cash < this.quota) return;
    const out = this.humans().filter(q => hyp(q.x, q.z) > SAFE); if (out.length) { this.ev({ e: 'msg', t: 'Waiting on ' + out.map(q => q.name).join(' and '), s: 1 }); return; }
    this.endDay();
  }
  say(p, t) { this.ev({ e: 'say', pid: p.id, t }); }
  stat(p, k, v = 1) { if (p) { p.st = p.st || {}; p.st[k] = (p.st[k] || 0) + v; } }
  // a player's boat state changed between boat and duck
  modeChange(p, was, why) {
    if (p.mode === 'duck') { this.drop(p); this.stat(p, 'sunk'); this.ev({ e: 'sunk', pid: p.id, why }); }
    else if (was === 'duck') { const o = this.players.get(p.tb); p.tb = 0;
      if (o) { this.cash += 50; this.dayEarn += 50; this.stat(o, 'rescue'); this.ev({ e: 'msg', t: `${o.name} dragged ${p.name} home. +$50`, s: 1 }); }
      else if (why === 'taxi') { const c = Math.min(this.cash, 60); this.cash -= c; this.ev({ e: 'msg', t: `${p.name} took the water taxi. -$${c}`, s: 1 }); }
      else this.ev({ e: 'msg', t: `${p.name} paddled home. Free boat!`, s: 1 }); }
  }
  leave(p) { this.drop(p); for (const o of this.players.values()) if (o.tb === p.id) o.tb = 0; }

  // ---- explosions and cannon hits ----
  boom(x, z, r = 9, d = 45, by = 0) {
    this.ev({ e: 'boom', x: +x.toFixed(1), z: +z.toFixed(1), r, d, by });
    for (const l of [...this.loot.values()]) { if (l.eat) continue; const dx = l.x - x, dz = l.z - z, q = hyp(dx, dz); if (q > r + 3) continue; const k = 1 - q / (r + 4); l.vx += dx / (q || 1) * k * 17; l.vz += dz / (q || 1) * k * 17;
      if (LOOT[l.ty].boom) { if (!l.lit) l.lit = .18 + R() * .25; } else this.dent(l, k * 14, by); }
    for (const f of [...this.foes.values()]) if (hyp(f.x - x, f.z - z) < r + 4) this.hitFoe(f, 2, by);
    if (this.shark && hyp(this.shark.x - x, this.shark.z - z) < r + 2) this.hitShark(3);
  }
  dent(l, v, by) {
    const L = LOOT[l.ty]; if (v < 4.4) return; if (L.boom) { if (v > 12.5 || (l.ty === 'mine' && v > 7)) this.blow(l, by); return; }
    const o = this.players.get(l.by), S = o ? statsOf(o).noodle : 1; const c = Math.min(l.v - Math.ceil(l.max * .1), Math.round((v - 3.4) * L.frag * l.max * .015 * S)); if (l.bt > sea.t) return; l.bt = sea.t + .45;
    if (c > 0) { l.v -= c; this.stat(o, 'broke', c); } this.ev({ e: 'bump', x: +l.x.toFixed(1), z: +l.z.toFixed(1), ty: l.ty, c: Math.max(0, c) });
  }
  free(l) { const o = this.players.get(l.by); if (o) o.tow = o.tow.filter(i => i !== l.id); this.loot.delete(l.id); }
  blow(l, by) { if (!this.loot.has(l.id)) return; const o = l.by; this.free(l); this.boom(l.x, l.z, LOOT[l.ty].boom, l.ty === 'notbomb' ? 90 : 45, by || o); }
  hitFoe(f, n, by) {
    if (!this.foes.has(f.id)) return; const F = FOES[f.ty]; f.hits += n; f.al = 14; f.up = true; const p = this.players.get(by); this.stat(p, 'hits', n);
    if (f.hits >= F.len) {
      this.foes.delete(f.id); this.stat(p, 'kills'); this.ev({ e: 'foedown', x: f.x, z: f.z, ty: f.ty, by, yaw: f.yaw });
      const k = Math.max(1, F.len - 1); for (let i = 0; i < k; i++) { const a = R() * TAU; this.addLoot('scrap', f.x + Math.cos(a) * 3, f.z + Math.sin(a) * 3, Math.cos(a) * 5, Math.sin(a) * 5, Math.round(F.val / k * (.9 + R() * .3)) + 20); }
    } else this.ev({ e: 'foehit', id: f.id, x: f.x, z: f.z });
  }
  hitShark(n) {
    const s = this.shark; if (!s) return; s.hp -= n; this.ev({ e: 'foehit', x: s.x, z: s.z });
    if (s.hp <= 0) { const l = this.loot.get(s.has); if (l) { l.eat = 0; l.x = s.x; l.z = s.z; l.vx = R() * 6 - 3; l.vz = R() * 6 - 3; this.ev({ e: 'msg', t: `MEGALODON coughed up the ${LOOT[l.ty].n.toLowerCase()}`, s: 1 }); } this.shark = null; this.sharkIn = 45; }
  }
  // called for every cannonball each step on the host. true = it hit something
  shotHit(s) {
    const own = s.o;
    if (own > 0) {
      for (const f of this.foes.values()) { if (!f.up) continue; const F = FOES[f.ty], c = Math.cos(f.yaw), q = Math.sin(f.yaw), dx = s.x - f.x, dz = s.z - f.z, along = dx * q + dz * c, side = dx * c - dz * q; if (Math.abs(along) < F.L / 2 + 1.2 && Math.abs(side) < 3 && s.y < waveAt(f.x, f.z) + 7) { this.hitFoe(f, s.d || 1, own); return true; } }
      if (this.shark && hyp(this.shark.x - s.x, this.shark.z - s.z) < 4 && s.y < 4) { this.hitShark(s.d || 1); return true; }
      if (this.rec && hyp(this.rec.x - s.x, this.rec.z - s.z) < 9) { this.ev({ e: 'bump', x: s.x, z: s.z, ty: 'scrap', c: 0 }); return true; }
    }
    for (const l of this.loot.values()) { if (l.eat || (l.by === own && s.age < .5)) continue; const L = LOOT[l.ty]; if (hyp(l.x - s.x, l.z - s.z) < L.r + .7 && s.y < waveAt(l.x, l.z) + L.r * 2) { l.vx += s.vx * .22 / L.m; l.vz += s.vz * .22 / L.m; if (L.boom) this.blow(l, own); else { this.dent(l, 13, own); this.stat(this.players.get(own), 'oops'); } return true; } }
    return false;
  }

  // ---- one step ----
  step(dt) {
    if (this.phase !== 'sea') return;
    const oT = this.T; this.T -= dt;
    for (const s of [60, 30, 10]) if (oT > s && this.T <= s) this.ev({ e: 'msg', t: s === 60 ? 'One minute till the storm' : s === 30 ? '30 seconds! Head home!' : 'TEN SECONDS', s: s === 10 ? 0 : 1 });
    if (oT > 0 && this.T <= 0) { this.ev({ e: 'storm' }); let cx = 0, cz = 0; for (const p of this.players.values()) { cx += p.x; cz += p.z; } const d = hyp(cx, cz) || 1; this.rec = { x: cx / d * (WORLD + 5), z: cz / d * (WORLD + 5), yaw: 0, vx: 0, vz: 0 }; }
    if (this.T <= -OVERTIME) return this.endDay();
    if (this.combo.t > 0 && (this.combo.t -= dt) <= 0) this.combo.n = 0;
    if ((this.refill -= dt) < 0) { this.refill = 9; if (this.loot.size < 60) this.spawnLoot(); }
    this.stepLoot(dt); if (this.phase !== 'sea') return; this.stepFoes(dt); this.stepShark(dt); this.stepRec(dt);
  }
  endDay() {
    const ok = this.cash >= this.quota; this.hist = [...(this.hist || []), this.dayEarn];
    for (const p of this.players.values()) { this.drop(p); p.tb = 0; p.ready = false; }
    if (ok) { this.cash = this.bank + this.cash - this.quota; this.phase = 'shop'; this.ev({ e: 'paid', day: this.day, quota: this.quota, earn: this.dayEarn, left: this.cash }); }
    else { this.phase = 'over'; this.ev({ e: 'over', day: this.day, quota: this.quota, cash: this.cash, total: this.total, st: [...this.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, bot: !!p.bot, st: p.st || {} })) }); }
  }
  stepLoot(dt) {
    const arr = [...this.loot.values()].filter(l => !l.eat);
    const wind = this.fc === 'king' ? 1.4 : .6;
    for (const l of arr) {
      const L = LOOT[l.ty];
      if (l.lit && (l.lit -= dt) <= 0) { this.blow(l); continue; }
      if (l.fuse) { l.fuse -= dt; if (l.fuse <= 0) { this.ev({ e: 'msg', t: 'It was a bomb.', s: 1 }); this.blow(l); continue; } }
      const hx = (waveAt(l.x + 1, l.z) - waveAt(l.x - 1, l.z)) / 2, hz = (waveAt(l.x, l.z + 1) - waveAt(l.x, l.z - 1)) / 2;
      l.vx -= hx * 5 * dt; l.vz -= hz * 5 * dt; if (l.ty === 'duck') { l.vx += wind * dt; l.vz += wind * .6 * dt; }
      if (l.ty === 'cow' && !l.by) { l.wa = (l.wa || R() * TAU) + (R() - .5) * 2 * dt; l.vx += Math.cos(l.wa) * .9 * dt; l.vz += Math.sin(l.wa) * .9 * dt; }
      const p = this.players.get(l.by);
      if (p) {
        const i = p.tow.indexOf(l.id); if (i < 0) l.by = 0; else {
          const a = i ? this.loot.get(p.tow[i - 1]) : null; let ax, az, len;
          if (a) { ax = a.x; az = a.z; len = 2.2 + L.r + LOOT[a.ty].r; } else { ax = p.x - Math.sin(p.yaw) * 2.4; az = p.z - Math.cos(p.yaw) * 2.4; len = 3.2 + L.r; }
          const dx = ax - l.x, dz = az - l.z, d = hyp(dx, dz) || .01;
          if (d > len) { const nx = dx / d, nz = dz / d, o = d - len; l.vx += nx * o * 26 * dt / Math.sqrt(L.m) + nx * o * 14 * dt; l.vz += nz * o * 26 * dt / Math.sqrt(L.m) + nz * o * 14 * dt; if (o > 2.2) { l.x += nx * (o - 2.2) * .5; l.z += nz * (o - 2.2) * .5; } if (o > 30) { p.tow.splice(i); l.by = 0; this.ev({ e: 'cut', pid: p.id }); } l.yaw += angDiff(l.yaw, Math.atan2(dx, dz)) * damp(3, dt); }
        }
      } else l.yaw += (l.ys || 0) * dt;
      const dr = Math.exp(-(l.by ? .75 : .9) * dt); l.vx *= dr; l.vz *= dr; const sp = hyp(l.vx, l.vz); if (sp > 34) { l.vx *= 34 / sp; l.vz *= 34 / sp; }
      l.x += l.vx * dt; l.z += l.vz * dt;
      for (const o of this.islands) { const dx = l.x - o.x, dz = l.z - o.z, d = hyp(dx, dz), m = o.r + L.r * .8; if (d < m) { const nx = dx / (d || 1), nz = dz / (d || 1), vn = l.vx * nx + l.vz * nz; l.x = o.x + nx * m; l.z = o.z + nz * m; if (vn < 0) { l.vx -= nx * vn * 1.6; l.vz -= nz * vn * 1.6; l.ys = R() * 2 - 1; this.dent(l, -vn); } } }
      const rr = hyp(l.x, l.z); if (rr > WORLD) { l.vx -= l.x / rr * 4 * dt; l.vz -= l.z / rr * 4 * dt; }
      for (const q of this.players.values()) { if (l.by === q.id && q.tow[0] !== l.id && q.mode !== 'duck') continue; const dx = l.x - q.x, dz = l.z - q.z, d = hyp(dx, dz), m = L.r + (q.mode === 'duck' ? .8 : 1.5); if (d < m) { const nx = dx / (d || 1), nz = dz / (d || 1), rv = (l.vx - q.vx) * nx + (l.vz - q.vz) * nz; l.x = q.x + nx * m; l.z = q.z + nz * m; if (rv < 0) { l.vx -= nx * rv * 1.1; l.vz -= nz * rv * 1.1; if (l.by !== q.id || l.ty === 'mine') this.dent(l, -rv * .8, q.id); } } }
      if (l.ty === 'mine' && this.loot.has(l.id)) for (const f of this.foes.values()) if (hyp(f.x - l.x, f.z - l.z) < FOES[f.ty].L * .4 + 1.5 && (l.by || hyp(l.vx, l.vz) > 3)) { this.blow(l, l.by || l.last); break; }
      if (l.by) l.last = l.by;
      if (l.ty !== 'mine' && this.loot.has(l.id) && rr < ZONE) this.sell(l);
    }
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) { const a = arr[i], b = arr[j], A = LOOT[a.ty], B = LOOT[b.ty], dx = b.x - a.x, m = A.r + B.r; if (dx > m || dx < -m) continue; const dz = b.z - a.z, d = hyp(dx, dz); if (d >= m || !this.loot.has(a.id) || !this.loot.has(b.id)) continue;
      const nx = dx / (d || 1), nz = dz / (d || 1), o = (m - d) / 2; a.x -= nx * o; a.z -= nz * o; b.x += nx * o; b.z += nz * o; const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv < 0) { const k = -rv * 1.4 / (A.m + B.m); a.vx -= nx * k * B.m; a.vz -= nz * k * B.m; b.vx += nx * k * A.m; b.vz += nz * k * A.m; const q = a.by && a.by === b.by ? .45 : 1; this.dent(a, -rv * q); if (this.loot.has(b.id)) this.dent(b, -rv * q); } }
  }
  sell(l) {
    const p = this.players.get(l.by || l.last); this.combo.n++; this.combo.t = 5; const k = this.combo.n;
    let v = l.v * (FORECASTS[this.fc].pay || 1) * (p ? statsOf(p).scales : 1) * (1 + (k - 1) * .15); const ord = l.ty === this.order; if (ord) v *= 2; if (this.T < 0) v *= 1.5; v = Math.round(v / 5) * 5;
    const was = this.cash; this.cash += v; this.dayEarn += v; this.total += v; this.stat(p, 'earn', v); this.stat(p, 'items'); this.free(l);
    this.ev({ e: 'sold', x: l.x, z: l.z, v, ty: l.ty, by: p ? p.id : 0, k, ord: ord ? 1 : 0 });
    if (was < this.quota && this.cash >= this.quota) this.ev({ e: 'quota' });
  }
  target(f, range) { let b = null, bd = range; for (const p of this.players.values()) { if (p.mode === 'duck' || hyp(p.x, p.z) < HARBOUR + 14) continue; const d = hyp(p.x - f.x, p.z - f.z); if (d < bd) { bd = d; b = p; } } return b; }
  steerTo(f, tx, tz, sp, dt, turn = .8) {
    let ax = tx - f.x, az = tz - f.z; const d = hyp(ax, az) || 1; ax /= d; az /= d;
    for (const o of this.islands) { const dx = f.x - o.x, dz = f.z - o.z, q = hyp(dx, dz), m = o.r + 22; if (q < m) { const k = (m - q) / 22 * 2.4; ax += dx / q * k + -dz / q * k * .5; az += dz / q * k + dx / q * k * .5; } }
    const hd = hyp(f.x, f.z); if (hd < HARBOUR + 25) { ax += f.x / hd * 2; az += f.z / hd * 2; }
    f.yaw += clamp(angDiff(f.yaw, Math.atan2(ax, az)), -turn * dt, turn * dt); f.vx += (Math.sin(f.yaw) * sp - f.vx) * damp(1.2, dt); f.vz += (Math.cos(f.yaw) * sp - f.vz) * damp(1.2, dt); f.x += f.vx * dt; f.z += f.vz * dt;
    for (const o of this.islands) { const dx = f.x - o.x, dz = f.z - o.z, q = hyp(dx, dz), m = o.r + 4; if (q < m) { f.x = o.x + dx / q * m; f.z = o.z + dz / q * m; } }
  }
  stepFoes(dt) {
    const mad = this.T < 0 ? 1.5 : 1;
    for (const f of this.foes.values()) {
      const F = FOES[f.ty]; f.al = Math.max(0, f.al - dt); const t = this.target(f, (f.al ? 150 : 66) * mad);
      if (t) {
        const dx = t.x - f.x, dz = t.z - f.z, d = hyp(dx, dz); if (!f.saw) { f.saw = 1; this.ev({ e: 'spot', id: f.id, ty: f.ty, x: f.x, z: f.z, pid: t.id }); }
        const want = f.ty === 'battleship' || f.ty === 'carrier' ? 55 : 30; const s = f.id % 2 ? 1 : -1;
        if (d > want) this.steerTo(f, t.x, t.z, F.sp, dt); else this.steerTo(f, f.x - dz * s + dx * .15, f.z + dx * s + dz * .15, F.sp * .8, dt);
        if (f.ty === 'sub') f.up = f.al > 0 || d < 42;
        f.cd -= dt * mad; if (f.cd <= 0 && d < 95) { f.cd = F.gap * (.85 + R() * .4) * (this.day === 1 ? 1.5 : 1); this.fire(f, t, d); }
      } else { f.saw = 0; f.wt = (f.wt || 0) - dt; if (f.wt <= 0 || hyp(f.wx - f.x, f.wz - f.z) < 12) { f.wt = 14; const a = R() * TAU; f.wx = f.hx + Math.cos(a) * 45; f.wz = f.hz + Math.sin(a) * 45; } this.steerTo(f, f.wx, f.wz, F.sp * .45, dt, .5); if (f.ty === 'sub' && !f.al) f.up = false; }
    }
  }
  fire(f, t, d) {
    const h = waveAt(f.x, f.z);
    if (f.ty === 'sub') { const ti = d / 16, ax = t.x + t.vx * ti * .7 - f.x, az = t.z + t.vz * ti * .7 - f.z, q = hyp(ax, az) || 1; this.g.addShot({ k: 't', o: -f.id, x: f.x + ax / q * 7, y: 0, z: f.z + az / q * 7, vx: ax / q * 16, vy: 0, vz: az / q * 16 }); return; }
    if (f.ty === 'battleship') { const pts = []; for (let i = 0; i < 4; i++) { const a = R() * TAU, q = i ? 4 + R() * 9 : 1; pts.push([+(t.x + t.vx * 1.6 + Math.cos(a) * q).toFixed(1), +(t.z + t.vz * 1.6 + Math.sin(a) * q).toFixed(1)]); } this.ev({ e: 'strike', p: pts, w: 2.1, fx: f.x, fz: f.z }); this.strikeLoot(pts, 2.1); return; }
    if (f.ty === 'carrier') { const a = Math.atan2(t.x - f.x, t.z - f.z), pts = []; for (let i = -2; i < 5; i++) pts.push([+(t.x + t.vx * 1.9 + Math.sin(a) * i * 6.5).toFixed(1), +(t.z + t.vz * 1.9 + Math.cos(a) * i * 6.5).toFixed(1)]); this.ev({ e: 'strike', p: pts, w: 2.3, fx: f.x, fz: f.z, plane: 1 }); this.strikeLoot(pts, 2.3); return; }
    const n = f.ty === 'cruiser' ? 2 : 1; for (let i = 0; i < n; i++) { const sp = 27, ti = d / sp, e = 1.1 + d * .042, tx = t.x + t.vx * ti * .8 + (R() - .5) * e * 2, tz = t.z + t.vz * ti * .8 + (R() - .5) * e * 2, dx = tx - f.x, dz = tz - f.z; this.g.addShot({ k: 'c', o: -f.id, x: f.x, y: h + 3.4, z: f.z, vx: dx / ti, vz: dz / ti, vy: (0.8 - h - 3.4 + 6 * ti * ti) / ti }); }
  }
  strikeLoot(pts, w) { (this.pend = this.pend || []).push({ pts, t: w }); }
  stepShark(dt) {
    if (this.pend) { for (const q of this.pend) { q.t -= dt; if (q.t <= 0) for (const [x, z] of q.pts) for (const l of [...this.loot.values()]) if (!l.eat && hyp(l.x - x, l.z - z) < 4.5) { if (LOOT[l.ty].boom) this.blow(l); else this.dent(l, 12); } } this.pend = this.pend.filter(q => q.t > 0); }
    if (!this.shark) { this.sharkIn -= dt; if (this.sharkIn <= 0) { const [x, z] = this.spot(200, WORLD - 20); this.shark = { x, z, vx: 0, vz: 0, yaw: 0, hp: 2, st: 0, t: 6, has: 0 }; } return; }
    const s = this.shark; s.t -= dt;
    if (s.has) { const q = hyp(s.x, s.z) || 1; this.steerTo(s, s.x / q * (WORLD + 40), s.z / q * (WORLD + 40), 9.5, dt, 1.2); const l = this.loot.get(s.has); if (l) { l.x = s.x; l.z = s.z; } if (s.t <= 0) { if (l) this.free(l); this.ev({ e: 'msg', t: 'MEGALODON got away with it', s: 1 }); this.shark = null; this.sharkIn = 40; } return; }
    let tl = this.loot.get(s.tl); if (!tl || tl.eat || !tl.by || hyp(tl.x, tl.z) < HARBOUR) { tl = null; if (s.t <= 0) { const c = [...this.loot.values()].filter(l => l.by && !l.eat && hyp(l.x, l.z) > HARBOUR + 25); if (c.length) { tl = c[c.length - 1]; s.tl = tl.id; this.ev({ e: 'shark', x: s.x, z: s.z, pid: tl.by }); } else s.t = 4; } }
    if (tl) { this.steerTo(s, tl.x, tl.z, 17.5, dt, 2.6); if (hyp(tl.x - s.x, tl.z - s.z) < 3.2) { const o = this.players.get(tl.by); if (LOOT[tl.ty].boom) { this.ev({ e: 'msg', t: 'MEGALODON ate the ' + LOOT[tl.ty].n.toLowerCase() + '. Bad call.', s: 1 }); this.shark = null; this.sharkIn = 60; this.blow(tl, tl.by); return; } if (o) { const i = o.tow.indexOf(tl.id), cut = o.tow.splice(i); cut.forEach(id => { const l = this.loot.get(id); if (l) l.by = 0; }); } tl.eat = 1; s.has = tl.id; s.t = 22; this.ev({ e: 'bite', x: s.x, z: s.z, ty: tl.ty, pid: o ? o.id : 0 }); } }
    else { s.wt = (s.wt || 0) - dt; if (s.wt <= 0) { s.wt = 9;[s.wx, s.wz] = this.spot(120, WORLD - 20); } this.steerTo(s, s.wx, s.wz, 7, dt, 1); }
  }
  stepRec(dt) {
    const r = this.rec; if (!r) return; let b = null, bd = 1e9; for (const p of this.players.values()) { if (hyp(p.x, p.z) < SAFE) continue; const d = hyp(p.x - r.x, p.z - r.z); if (d < bd) { bd = d; b = p; } }
    const sp = 11 + Math.min(8, -this.T * .16); const tx = b ? b.x : r.x * .6, tz = b ? b.z : r.z * .6; const dx = tx - r.x, dz = tz - r.z, d = hyp(dx, dz) || 1; r.yaw += angDiff(r.yaw, Math.atan2(dx, dz)) * damp(1.5, dt); if (!b && hyp(r.x, r.z) < HARBOUR + 20) return; r.vx = Math.sin(r.yaw) * sp; r.vz = Math.cos(r.yaw) * sp; r.x += r.vx * dt; r.z += r.vz * dt;
  }

  snap() {
    const n = v => Math.round(v * 10) / 10;
    return { t: 'snap', st: +sea.t.toFixed(3), ph: this.phase, d: this.day, T: +this.T.toFixed(1), c: this.cash, q: this.quota, fc: this.fc, o: this.order,
      P: [...this.players.values()].map(p => [p.id, n(p.x), n(p.y), n(p.z), +p.yaw.toFixed(2), n(p.vx), n(p.vz), +p.pitch.toFixed(2), +p.roll.toFixed(2), p.mode === 'duck' ? 1 : 0, Math.round(p.hp), p.tow, p.tb || 0, p.boosting ? 1 : 0, p.ready ? 1 : 0]),
      L: [...this.loot.values()].filter(l => !l.eat).map(l => [l.id, LOOT_IDS.indexOf(l.ty), n(l.x), n(l.z), +l.yaw.toFixed(1), n(l.vx), n(l.vz), l.v, l.by, l.fuse ? n(l.fuse) : 0]),
      F: [...this.foes.values()].map(f => [f.id, f.ty, n(f.x), n(f.z), +f.yaw.toFixed(2), n(f.vx), n(f.vz), f.hits, f.up ? 1 : 0, f.al > 0 ? 1 : 0]),
      S: this.shark ? [n(this.shark.x), n(this.shark.z), +this.shark.yaw.toFixed(2), this.shark.has ? 1 : 0, n(this.shark.vx), n(this.shark.vz)] : 0,
      R: this.rec ? [n(this.rec.x), n(this.rec.z), +this.rec.yaw.toFixed(2), n(this.rec.vx), n(this.rec.vz)] : 0 };
  }
}

// ---- Gary. He tries. ----
export const GARY = { got: ['got one!', 'this looks expensive', 'mine now', 'is this legal'], hit: ['OW', 'who put that there', 'my insurance!!'], sunk: ['blub', 'tell my mum', 'i meant to do that'], sold: ['KA-CHING', 'smoko?', 'buying a jetski'], fire: ['PEW', 'take that!', 'was that you?'], idle: ['you ever just look at the ocean', 'i can see my house', "i don't have a licence", 'what does this button do'] };
export function brain(p, sim, g, dt) {
  const inp = { steer: 0, thr: 0, boost: false }; const S = statsOf(p); p.bt = (p.bt || 0) - dt; p.bs = (p.bs || 6) - dt;
  if (sim.phase !== 'sea') return inp; const lazy = p.bot; if (lazy) { if (p.tow.length < (p.had || 0) && hyp(p.x, p.z) < 25) { p.smoko = 9 + R() * 8; if (R() < .6) sim.say(p, pick(['smoko', 'five minutes', 'back in a sec', 'just having a pie'])); } p.had = p.tow.length; if (p.smoko > 0 && sim.T > 0) { p.smoko -= dt; return inp; } }
  if (p.bs <= 0) { p.bs = 26 + R() * 25; sim.say(p, pick(GARY.idle)); }
  const home = hyp(p.x, p.z); let tx, tz, slow = false;
  const late = sim.T < home / 9 + 6 || sim.T < 0;
  if (p.mode === 'duck') { tx = 0; tz = 0; }
  else if (late || p.tow.length >= S.tow || (p.tow.length && (p.hp < 45 || (p.fuse && p.fuse < 40)))) { if (home < 9 && !p.tow.length) return inp; tx = 0; tz = 0; }
  else {
    let l = sim.loot.get(p.bl); if (!l || l.by || l.eat || p.bt <= 0) { p.bt = 14; l = null; let bs = -1; for (const c of sim.loot.values()) { if (c.by || c.eat || c.ty === 'mine' || (c.ty === 'notbomb' && R() < .8) || c.id === p.skip) continue; const d = hyp(c.x - p.x, c.z - p.z), sc = c.v * (c.ty === sim.order ? 2 : 1) / (d + hyp(c.x, c.z) * .7 + 45) * (.7 + R() * .5); if (sc > bs) { bs = sc; l = c; } } if (l) { if (p.bl === l.id) p.skip = l.id; p.bl = l.id; } }
    if (!l) { tx = 0; tz = 0; } else { tx = l.x; tz = l.z; const d = hyp(tx - p.x, tz - p.z); slow = d < 16; if (d < 8) { sim.hook(p); if (R() < .35) sim.say(p, pick(GARY.got)); } }
  }
  let ax = tx - p.x, az = tz - p.z; const d = hyp(ax, az) || 1; ax /= d; az /= d;
  const avoid = (x, z, m, w) => { const dx = p.x - x, dz = p.z - z, q = hyp(dx, dz) || 1; if (q < m) { const k = (m - q) / m * w, s = (ax * -dz + az * dx) > 0 ? 1 : -1; ax += dx / q * k + -dz / q * k * s * .8; az += dz / q * k + dx / q * k * s * .8; } };
  for (const o of sim.islands) avoid(o.x, o.z, o.r + 14, 3.2);
  for (const l of sim.loot.values()) if (LOOT[l.ty].boom && !l.by && l.id !== p.bl) avoid(l.x, l.z, 9, 2.5);
  for (const q of sim.players.values()) if (q !== p) avoid(q.x, q.z, 6, 1.2);
  const a = angDiff(p.yaw, Math.atan2(ax, az)); inp.steer = clamp(a * 1.8, -1, 1); inp.thr = Math.abs(a) > 1.4 ? .45 : slow ? .55 : 1; if (lazy) inp.thr *= .72; inp.boost = !lazy && Math.abs(a) < .3 && !slow && (p.juice > 1.2 || p.boosting) && d > 40;
  p.cd = (p.cd || 0) - dt; if (p.cd <= 0 && p.mode !== 'duck') { for (const f of sim.foes.values()) if (f.up && hyp(f.x - p.x, f.z - p.z) < 62 && (f.saw || f.al)) { p.cd = S.reload * 1.5; g.fireAt(p, f, 1.3); if (R() < .12) sim.say(p, pick(GARY.fire)); break; } }
  return inp;
}

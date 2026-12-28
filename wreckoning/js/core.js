// Dead Wreckoning: shared numbers, waves and boat handling. Same code runs on every player's device.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const damp = (k, dt) => 1 - Math.exp(-k * dt);
export const hyp = Math.hypot;
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];

export const WORLD = 380, ZONE = 17, HARBOUR = 62, SHIFT = 210, OVERTIME = 60, MAXP = 4;

// ---- sea ----  [dirX, dirZ, wavenumber, speed, height]
export const WAVES = [
  [0.80, 0.60, TAU / 64, 0.95, 0.95],
  [-0.45, 0.89, TAU / 39, 1.25, 0.55],
  [0.98, -0.20, TAU / 24, 1.70, 0.27],
  [0.20, -0.98, TAU / 14, 2.30, 0.10],
];
export const sea = { amp: 0.8, t: 0 };
export function shelter(x, z) { return 0.22 + 0.78 * smooth(18, 100, hyp(x, z)); }
export function waveAt(x, z) {
  let h = 0; for (const w of WAVES) h += w[4] * Math.sin(w[2] * (w[0] * x + w[1] * z) + w[3] * sea.t);
  return h * sea.amp * shelter(x, z);
}

// ---- cargo ----
// val: dollars, m: weight, r: size, frag: how easily it loses value, tier: how far out it spawns
export const LOOT = {
  tyre:   { n: 'Old tyre',        val: 35,  m: .5,  r: .9,  frag: .1, tier: 1, w: 3 },
  crate:  { n: 'Mystery crate',   val: 60,  m: 1,   r: 1,   frag: .8, tier: 1, w: 5 },
  esky:   { n: 'Full esky',       val: 75,  m: .8,  r: .9,  frag: .5, tier: 1, w: 4 },
  bin:    { n: 'Wheelie bin',     val: 50,  m: .8,  r: .9,  frag: .2, tier: 1, w: 3 },
  gnome:  { n: 'Garden gnome',    val: 120, m: .5,  r: .8,  frag: 2,  tier: 2, w: 3 },
  fridge: { n: 'Fridge',          val: 135, m: 1.8, r: 1.2, frag: .7, tier: 2, w: 3 },
  dunny:  { n: 'Porcelain dunny', val: 165, m: 1.3, r: 1,   frag: 1.8, tier: 2, w: 3 },
  boom:   { n: 'Boom barrel',     val: 180, m: 1,   r: 1,   frag: 0,  tier: 2, w: 2, boom: 9 },
  cow:    { n: 'Cow',             val: 220, m: 2,   r: 1.4, frag: .6, tier: 2, w: 2 },
  duck:   { n: 'Giant duck',      val: 300, m: .5,  r: 2.2, frag: .5, tier: 3, w: 2 },
  piano:  { n: 'Grand piano',     val: 420, m: 3,   r: 1.8, frag: 1.6, tier: 3, w: 3 },
  chest:  { n: 'Treasure chest',  val: 480, m: 2.4, r: 1.2, frag: .3, tier: 3, w: 3 },
  ute:    { n: "Someone's ute",   val: 620, m: 4,   r: 2.1, frag: .8, tier: 3, w: 2 },
  gold:   { n: 'Golden dunny',    val: 800, m: 3.4, r: 1.1, frag: .4, tier: 3, w: 1 },
  notbomb:{ n: 'NOT A BOMB',      val: 750, m: 1.6, r: 1.2, frag: 0,  tier: 3, w: 1, boom: 15, fuse: 55 },
  scrap:  { n: 'Battleship scrap',val: 100, m: 1.2, r: 1.2, frag: .2, tier: 0, w: 0 },
  mine:   { n: 'Sea mine',        val: 0,   m: .8,  r: 1.2, frag: 0,  tier: 0, w: 0, boom: 9 },
};
export const LOOT_IDS = Object.keys(LOOT);

// ---- the old Battleship fleet: hits to sink = the pegs from the board game ----
export const FOES = {
  destroyer: { n: 'Destroyer',  len: 2, L: 10, sp: 10.5, gap: 3.4, val: 90 },
  cruiser:   { n: 'Cruiser',    len: 3, L: 13, sp: 8,    gap: 3.6, val: 150 },
  sub:       { n: 'Submarine',  len: 3, L: 12, sp: 7.5,  gap: 5,   val: 190 },
  battleship:{ n: 'Battleship', len: 4, L: 18, sp: 5.5,  gap: 6,   val: 320 },
  carrier:   { n: 'Carrier',    len: 5, L: 24, sp: 4.5,  gap: 8,   val: 480 },
};
export const FOE_IDS = Object.keys(FOES);

export const BOATS = {
  tinny:   { n: 'The Tinny',        need: 0,     sp: 1,    hp: 100, turn: 1,    tow: 0, d: 'Beat-up tin boat. Does the job. Mostly.' },
  tug:     { n: 'Little Tug',       need: 1200,  sp: .93,  hp: 140, turn: .92,  tow: 1, d: 'Slow and stubborn. One extra rope.' },
  bath:    { n: 'Bathtub',          need: 3500,  sp: 1.02, hp: 90,  turn: 1.25, tow: 0, d: 'Turns on a dime. Plug included.' },
  swan:    { n: 'Pedal Swan',       need: 7500,  sp: 1.08, hp: 85,  turn: 1.1,  tow: 0, d: 'Majestic. Angry. Quick.' },
  couch:   { n: 'The Couch',        need: 14000, sp: 1.05, hp: 120, turn: 1.05, tow: 1, d: 'Three-seater with an outboard.' },
};
export const COLORS = ['#ff6a2b', '#37c8e8', '#ffd23e', '#ef5da8', '#8bd450', '#b08cff'];

export const UPS = {
  engine: { n: 'Dodgy Outboard',   i: 'E', c: 160, max: 4, d: 'Go 10% faster. Smells like burning.' },
  hull:   { n: 'Extra Planks',     i: 'H', c: 140,  max: 4, d: '+35 hull. Nailed on by an apprentice.' },
  rope:   { n: 'Another Rope',     i: 'R', c: 200, max: 3, d: 'Tow one more thing at once.' },
  winch:  { n: 'Tow Muscle',       i: 'W', c: 150, max: 3, d: 'Heavy stuff slows you down a lot less.' },
  gun:    { n: 'Bigger Bang',      i: 'B', c: 280, max: 2, d: 'Each cannonball takes one more peg.' },
  reload: { n: 'Coffee for Gunner',i: 'C', c: 160, max: 3, d: 'Reload 25% quicker.' },
  triple: { n: 'Shotgun Cannon',   i: '3', c: 390, max: 1, d: 'Fire three at once. Aim is optional.' },
  juice:  { n: 'Jet Juice',        i: 'J', c: 140,  max: 3, d: 'Boost lasts 40% longer.' },
  noodle: { n: 'Pool Noodles',     i: 'N', c: 180, max: 2, d: 'Your cargo takes half the damage.' },
  scales: { n: 'Dodgy Scales',     i: '$', c: 240, max: 3, d: 'Whatever you deliver sells for 12% more.' },
  horn:   { n: 'Air Horn of Doom', i: '!', c: 210, max: 1, d: 'Your horn now shoves everything away. Everything.' },
  sonar:  { n: 'Loud Sonar',       i: 'S', c: 100,  max: 2, d: 'Ping reaches 50% further.' },
};

export const FORECASTS = {
  normal: { n: 'Average', d: 'Bit of swell. You will be right.' },
  king:   { n: 'King tide', d: 'Huge waves. Huge air. Hold on to your cargo.', amp: 1.5 },
  soup:   { n: 'Pea soup', d: "Can't see a thing. Everything sells for 30% more.", fog: 1.9, pay: 1.3 },
  cows:   { n: 'Cow spill', d: 'A cattle ship tipped over. There are cows. So many cows.' },
  ducks:  { n: 'Duck migration', d: 'Giant ducks close to shore. Light, but they catch the wind.' },
  mines:  { n: 'Mine season', d: 'Somebody left mines everywhere. You can tow them. Think about it.' },
  fleet:  { n: 'Fleet week', d: 'Twice the warships. Twice the scrap.' },
};

export function quota(day, n) { const base = [0, 300, 600, 1000, 1500, 2100, 2800][day] || 2800 + (day - 6) * 800; return Math.round(base * (0.6 + 0.4 * n) / 10) * 10; }

// islands: the same on every device because they come from the seed
export function makeIslands(seed) {
  const r = rng(seed), out = [{ x: 0, z: -40, r: 19, home: 1, s: 1 }]; let guard = 0;
  while (out.length < 18 && guard++ < 900) {
    const a = r() * TAU, d = 85 + r() * (WORLD - 105), x = Math.cos(a) * d, z = Math.sin(a) * d, rad = 6 + r() * r() * 17;
    if (out.some(o => hyp(o.x - x, o.z - z) < o.r + rad + 26)) continue;
    out.push({ x, z, r: rad, s: Math.floor(r() * 1e6), k: Math.floor(r() * 4) });
  }
  return out;
}

export function statsOf(p) {
  const B = BOATS[p.boat] || BOATS.tinny, u = p.up || {}, g = k => u[k] || 0;
  return { sp: 15.5 * B.sp * (1 + .1 * g('engine')), hp: B.hp + 35 * g('hull'), turn: B.turn, tow: 2 + B.tow + g('rope'),
    pull: 1 + .5 * g('winch'), dmg: 1 + g('gun'), reload: 1.25 * Math.pow(.75, g('reload')), triple: g('triple'),
    juice: 2.6 * (1 + .4 * g('juice')), noodle: Math.pow(.5, g('noodle')), scales: 1 + .12 * g('scales'), horn: g('horn'), ping: 130 * (1 + .5 * g('sonar')) };
}

// One boat, one step. b: {x,y,z,yaw,vx,vz,vy,yr,pitch,roll,...}; inp: {steer,thr,boost}. Returns things worth reacting to.
export function stepBoat(b, inp, S, dt, islands, towMass, duck) {
  const ev = {}; const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  const h = waveAt(b.x, b.z), e = 1.2;
  const hx = (waveAt(b.x + e, b.z) - waveAt(b.x - e, b.z)) / (2 * e), hz = (waveAt(b.x, b.z + e) - waveAt(b.x, b.z - e)) / (2 * e);
  const wet = b.y < h + .35;
  let vf = b.vx * fx + b.vz * fz, vs = b.vx * fz - b.vz * fx;
  if (inp.boost && b.juice > 0 && inp.thr > .1) { b.juice = Math.max(0, b.juice - dt); b.boosting = b.juice > 0; b.rest = .7; }
  else { b.boosting = false; b.rest = Math.max(0, (b.rest || 0) - dt); if (!b.rest) b.juice = Math.min(S.juice, b.juice + dt * S.juice / 4.5); }
  const slow = 1 / (1 + towMass * .085 / S.pull);
  const top = (duck ? 7 : S.sp) * slow * (b.boosting ? 1.6 : 1) * (inp.thr < 0 ? .45 : 1);
  if (wet) {
    vf += (inp.thr * top - vf) * damp(inp.thr ? 1.15 : .55, dt); vs *= Math.exp(-1.9 * dt);
    const want = inp.steer * 1.35 * S.turn * (.3 + .7 * clamp(Math.abs(vf) / 7, 0, 1)) * (vf < -1 ? -1 : 1);
    b.yr += (want - b.yr) * damp(5, dt);
  } else b.yr *= Math.exp(-.6 * dt);
  b.yaw += b.yr * dt;
  b.vx = fx * vf + fz * vs; b.vz = fz * vf - fx * vs;
  if (wet) { b.vx -= hx * 7 * dt; b.vz -= hz * 7 * dt; }
  const hr = b.lh === undefined ? 0 : clamp((h - b.lh) / dt, -14, 14); b.lh = h;
  if (b.y < h) { const hit = b.vy - hr; if (b.air > .55) { ev.land = b.air; ev.slam = -hit; } b.vy += ((h - b.y) * 34 - hit * 7) * dt; b.air = 0; }
  else { b.vy -= 11.5 * dt; if (b.y > h + .5) b.air = (b.air || 0) + dt; }
  b.y += b.vy * dt; if (b.y < h - .9) { b.y = h - .9; b.vy = Math.max(b.vy, hr); }
  const sf = hx * fx + hz * fz, ss = hx * fz - hz * fx;
  const pt = wet ? -Math.atan(sf) - clamp(vf / 60, 0, .3) * (b.boosting ? 1.2 : .5) : clamp(-b.vy * .05, -.6, .6);
  b.pitch += (pt - b.pitch) * damp(wet ? 7 : 2.5, dt);
  b.roll += (((wet ? Math.atan(ss) : 0) + b.yr * .16) - b.roll) * damp(6, dt);
  b.x += b.vx * dt; b.z += b.vz * dt;
  for (const i of islands) { const dx = b.x - i.x, dz = b.z - i.z, d = hyp(dx, dz), m = i.r + 1.5; if (d < m) { const nx = dx / (d || 1), nz = dz / (d || 1), vn = b.vx * nx + b.vz * nz; b.x = i.x + nx * m; b.z = i.z + nz * m; if (vn < 0) { b.vx -= nx * vn * 1.5; b.vz -= nz * vn * 1.5; if (vn < -5) ev.crash = -vn; } } }
  const R = hyp(b.x, b.z); if (R > WORLD) { const k = (R - WORLD) * 1.2 * dt; b.vx -= b.x / R * k * 3; b.vz -= b.z / R * k * 3; ev.edge = 1; }
  return ev;
}

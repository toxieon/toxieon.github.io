/* Petrol agent decision logic (pure helpers from Code.gs + Fuel.gs). Mock data only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load() {
  const ctx = vm.createContext({
    console, JSON, Math, Object, String, Number, Array, Date, RegExp, parseFloat, parseInt, isFinite, Intl,
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
    UrlFetchApp: { fetch() { throw new Error('no network in tests'); } },
    Utilities: { getUuid: () => '00000000-0000-4000-8000-000000000000' },
    SpreadsheetApp: {}, ScriptApp: {}
  });
  ctx.globalThis = ctx;
  for (const f of ['Fuel.gs', 'Code.gs']) vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
const P = load();

const AIP_HTML = `<h2>Petrol (ULP, cents per litre, inclusive of GST)</h2><div class="tgptable"><table border="1" class="tgptable">
<tr><th>Location</th><th>Wednesday, 25th November 2026</th><th>Thursday, 26th November 2026</th><th>Friday, 27th November 2026</th><th>Monday, 30th November 2026</th><th>Tuesday, 1st December 2026</th></tr>
<tr><td><a href="#">Sydney</a></td><td>190.0</td><td>190.0</td><td>190.0</td><td>190.0</td><td>190.0</td></tr>
<tr><td><a href="#">Melbourne</a></td><td>170.1</td><td>170.4</td><td>171.0</td><td>173.2</td><td>175.0</td></tr>
</table></div><h2>Diesel (cents per litre, inclusive of GST)</h2><table><tr><th>Location</th><th>Tuesday, 1st December 2026</th></tr><tr><td>Melbourne</td><td>230.0</td></tr></table>`;

const ACCC_HTML = (mel) => `<h2>Petrol prices in Sydney</h2><p>Buying tip (updated on Monday):</p><ul><li>prices appear to be around the lowest point of the cycle</li></ul><p>This chart shows</p>
<h2>Petrol prices in Melbourne</h2><p>Buying tip (updated on Wednesday):</p><ul>${mel.map((l) => `<li>${l}</li>`).join('')}</ul><p>This chart shows daily average</p>
<h2>Petrol prices in Brisbane</h2>`;


const stations = [
  { name: 'Mock Cheap', address: '1 Test St, Testville VIC', lat: -38.001, lng: 145.001, price: 172.9, isAvailable: true, updatedAt: '2026-11-30T04:12:00Z' },
  { name: 'Mock Dear', address: '2 Test St, Testville VIC', lat: -38.002, lng: 145.002, price: 189.9, isAvailable: true, updatedAt: '2026-11-30T05:00:00Z' },
  { name: 'Mock Out', address: '3 Test St, Testville VIC', lat: -38.003, lng: 145.0, price: 160.0, isAvailable: false, updatedAt: '2026-11-30T05:00:00Z' },
  { name: 'Mock Far', address: '9 Far Rd, Elsewhere VIC', lat: -37.5, lng: 144.5, price: 150.0, isAvailable: true, updatedAt: '2026-11-30T05:00:00Z' }
];
const points = [{ lat: -38.0, lng: 145.0, label: 'home' }];
const quietTgp = { ok: true, series: [{ date: '2026-11-27', cpl: 183.4 }, { date: '2026-11-30', cpl: 181.9 }, { date: '2026-12-01', cpl: 181.4 }] };
const quietAccc = { ok: true, tip: { updatedOn: 'Monday', lines: ['prices have decreased'], text: 'prices have decreased' } };

test('AIP: Melbourne ULP row parsed with ISO dates, diesel ignored', () => {
  const s = P.parseAipTgp_(AIP_HTML, 'Melbourne');
  assert.equal(JSON.stringify(s), JSON.stringify([
    { date: '2026-11-25', cpl: 170.1 }, { date: '2026-11-26', cpl: 170.4 }, { date: '2026-11-27', cpl: 171 },
    { date: '2026-11-30', cpl: 173.2 }, { date: '2026-12-01', cpl: 175 }
  ]));
  assert.equal(P.parseAipTgp_('<html>layout changed</html>', 'Melbourne').length, 0);
});

test('TGP history merges, fresh wins, keeps the last N', () => {
  const m = P.mergeTgpHistory_([{ date: '2026-11-20', cpl: 168 }, { date: '2026-11-25', cpl: 999 }], [{ date: '2026-11-25', cpl: 170.1 }], 30);
  assert.equal(m.length, 2);
  assert.equal(m[1].cpl, 170.1);
  assert.equal(P.mergeTgpHistory_([], Array.from({ length: 40 }, (_, i) => ({ date: '2026-10-' + String(i + 1).padStart(2, '0'), cpl: 170 })), 30).length, 30);
});

test('TGP spike: +4.9 c/L over the window and still rising', () => {
  const r = P.tgpSpike_(P.parseAipTgp_(AIP_HTML), { riseCpl: 4, todayIso: '2026-12-01' });
  assert.equal(r.spike, true);
  assert.equal(r.rise, 4.9);
  assert.equal(r.base, 170.1);
});

test('TGP spike: falling or small moves stay quiet; stale data stays quiet', () => {
  assert.equal(P.tgpSpike_(quietTgp.series, { todayIso: '2026-12-01' }).spike, false);
  assert.equal(P.tgpSpike_([{ date: '2026-11-25', cpl: 170 }, { date: '2026-11-26', cpl: 176 }, { date: '2026-11-27', cpl: 175 }], { todayIso: '2026-11-27' }).spike, false);
  assert.equal(P.tgpSpike_([{ date: '2026-11-20', cpl: 170 }, { date: '2026-11-21', cpl: 176 }], { todayIso: '2026-12-01' }).spike, false);
});

test('ACCC: Melbourne block parsed (not Sydney), near-low detection', () => {
  const low = P.parseAcccTip_(ACCC_HTML(['prices appear to be around the lowest point of the cycle', 'now is a good time for motorists to buy petrol']), 'Melbourne');
  assert.equal(low.updatedOn, 'Wednesday');
  assert.equal(low.lines.length, 2);
  assert.equal(P.acccNearLow_(low), true);
  const dec = P.parseAcccTip_(ACCC_HTML(['prices have decreased', 'motorists looking to buy petrol can shop around for lower priced retailers.']), 'Melbourne');
  assert.equal(P.acccNearLow_(dec), false);
  assert.equal(P.acccNearLow_({ text: 'now is not a good time to buy' }), false);
  assert.equal(P.parseAcccTip_('<html>Access Denied</html>', 'Melbourne'), null);
});

test('ACCC: plain-text page (markdown) parses too', () => {
  const md = '## Petrol prices in Melbourne\n\nBuying tip (updated on Monday):\n\n- prices have decreased\n- motorists looking to buy petrol can shop around\n\nThis chart shows daily average';
  const t = P.parseAcccTip_(md, 'Melbourne');
  assert.equal(t.updatedOn, 'Monday');
  assert.equal(t.lines[0], 'prices have decreased');
});

test('Servo Saver JSON -> U91 only, raw price untouched', () => {
  const s = P.parseServoSaver_({ fuelPriceDetails: [{ fuelStation: { id: 's1', name: 'Mock', address: 'x', location: { latitude: -38, longitude: 145 } },
    fuelPrices: [{ fuelType: 'U91', price: 188.8, isAvailable: true, updatedAt: '2026-11-30T01:30:00Z' }, { fuelType: 'P95', price: 195, isAvailable: true }] }] });
  assert.equal(s.length, 1);
  assert.equal(s[0].price, 188.8);
  assert.equal(s[0].updatedAt, '2026-11-30T01:30:00Z');
});

test('station pick: cheapest available within radius, far and unavailable ignored', () => {
  const r = P.pickStation_(stations, points, 3);
  assert.equal(r.name, 'Mock Cheap');
  assert.equal(r.count, 2);
  assert.equal(r.medianCpl, 181.4);
  assert.equal(P.pickStation_(stations, [{ lat: -30, lng: 140, label: 'x' }], 3), null);
});

test('route points: home, depot, recent jobs; dedupe within 1 km; 0,0 ignored', () => {
  const pts = P.routePoints_({ homeLat: -38, homeLng: 145, depotLat: '', depotLng: '' },
    [{ job_name: 'Job A', lat: -38.001, lng: 145.001, last_visit: '2026-11-28' }, { job_name: 'Old', lat: -37, lng: 144, last_visit: '2026-01-01' }, { job_name: 'Zero', lat: 0, lng: 0, last_visit: '2026-11-28' }],
    [{ date: '2026-11-30', job_name: 'Job B', lat_on: -37.9, lng_on: 145.1 }], '2026-12-01', 30);
  assert.deepEqual(Array.from(pts, (p) => p.label), ['home', 'Job B']);
});

function lowFuel() {
  // 48 L after a full fill, 500 km × 8 L/100km (measured) = 40 L → 8 L = 16.7%
  return P.TsFuel.fuelLeft([
    { id: 'f1', date: '2026-11-01', litres: 40, odometer_km: 10000, full: true },
    { id: 'f2', date: '2026-11-21', litres: 40, odometer_km: 10500, full: true }
  ], { tankL: 48, lPer100km: 8.5, todayIso: '2026-12-01', odometerNow: 11000 });
}

test('decide: an ordinary day is silent', () => {
  const d = P.petrolDecide_({ todayIso: '2026-12-01', fuel: P.TsFuel.fuelLeft([{ id: 'x', date: '2026-11-30', litres: 40, odometer_km: 1000, full: true }], { tankL: 48, todayIso: '2026-12-01' }),
    servoSaver: { configured: true, ok: true, stations }, points, tgp: quietTgp, accc: quietAccc, memo: {} });
  assert.equal(d.send, false);
  assert.deepEqual(Array.from(d.reasons), []);
});

test('decide: low fuel + key → station ping with price, updatedAt and the Servo Saver check', () => {
  const fuel = lowFuel();
  assert.equal(fuel.low, true);
  const d = P.petrolDecide_({ todayIso: '2026-12-01', fuel, servoSaver: { configured: true, ok: true, stations }, points, tgp: quietTgp, accc: quietAccc, memo: {} });
  assert.equal(d.send, true);
  assert.deepEqual(Array.from(d.reasons), ['low-fuel']);
  assert.match(d.text, /Mock Cheap, 1 Test St, Testville VIC — 172\.9 c\/L/);
  assert.match(d.text, /updatedAt 30 Nov 2026, 3:12 pm AEDT/);
  assert.match(d.text, /Check the live price \(and tomorrow's cap\) in the Service Victoria app \(Servo Saver\) before you fill/);
  assert.match(d.text, /about a day old/);
  assert.match(d.text, /© State of Victoria accessed via the Victorian Government Service Victoria Platform/);
  assert.match(d.text, /Fuel estimate: 16\.7%/);
  assert.equal(d.memo.lastStationPing.price, 172.9);
  // same fill cycle next day: quiet
  const again = P.petrolDecide_({ todayIso: '2026-12-02', fuel, servoSaver: { configured: true, ok: true, stations }, points, tgp: quietTgp, accc: quietAccc, memo: d.memo });
  assert.equal(again.send, false);
});

test('decide: low fuel without the Servo Saver key stays silent', () => {
  const d = P.petrolDecide_({ todayIso: '2026-12-01', fuel: lowFuel(), servoSaver: { configured: false, ok: false, stations: [] }, points, tgp: quietTgp, accc: quietAccc, memo: {} });
  assert.equal(d.send, false);
});

test('decide: low fuel but no servo on the route stays silent', () => {
  const d = P.petrolDecide_({ todayIso: '2026-12-01', fuel: lowFuel(), servoSaver: { configured: true, ok: true, stations }, points: [{ lat: -30, lng: 140, label: 'x' }], tgp: quietTgp, accc: quietAccc, memo: {} });
  assert.equal(d.send, false);
});

test('decide: TGP spike pings once, says wholesale, then holds for 7 days unless +3 more', () => {
  const tgp = { ok: true, series: P.parseAipTgp_(AIP_HTML) };
  const d = P.petrolDecide_({ todayIso: '2026-12-01', fuel: { known: false }, servoSaver: {}, points, tgp, accc: quietAccc, memo: {} });
  assert.deepEqual(Array.from(d.reasons), ['tgp-spike']);
  assert.match(d.text, /wholesale signal, not today's pump price/);
  assert.match(d.text, /Source: Australian Institute of Petroleum/);
  const next = { ok: true, series: tgp.series.concat([{ date: '2026-12-02', cpl: 175.5 }]) };
  assert.equal(P.petrolDecide_({ todayIso: '2026-12-02', fuel: { known: false }, tgp: next, accc: quietAccc, memo: d.memo }).send, false);
  const jump = { ok: true, series: next.series.concat([{ date: '2026-12-03', cpl: 178.2 }]) };
  assert.equal(P.petrolDecide_({ todayIso: '2026-12-03', fuel: { known: false }, tgp: jump, accc: quietAccc, memo: d.memo }).send, true);
});

test('decide: ACCC near-low pings on the turn only; a failed fetch keeps state', () => {
  const lowTip = { ok: true, tip: P.parseAcccTip_(ACCC_HTML(['prices appear to be around the lowest point of the cycle']), 'Melbourne') };
  const d = P.petrolDecide_({ todayIso: '2026-12-01', fuel: { known: false }, tgp: quietTgp, accc: lowTip, memo: {} });
  assert.deepEqual(Array.from(d.reasons), ['accc-low']);
  assert.match(d.text, /Source: ACCC © Commonwealth of Australia/);
  assert.equal(P.petrolDecide_({ todayIso: '2026-12-02', fuel: { known: false }, tgp: quietTgp, accc: lowTip, memo: d.memo }).send, false);
  const failed = P.petrolDecide_({ todayIso: '2026-12-03', fuel: { known: false }, tgp: quietTgp, accc: { ok: false }, memo: d.memo });
  assert.equal(failed.memo.acccLow, true);
  const reset = P.petrolDecide_({ todayIso: '2026-12-04', fuel: { known: false }, tgp: quietTgp, accc: quietAccc, memo: d.memo });
  assert.equal(reset.memo.acccLow, false);
  assert.equal(P.petrolDecide_({ todayIso: '2026-12-05', fuel: { known: false }, tgp: quietTgp, accc: lowTip, memo: reset.memo }).send, true);
});

test('decide: all sources down is silent, never a guess', () => {
  const d = P.petrolDecide_({ todayIso: '2026-12-01', fuel: lowFuel(), servoSaver: { configured: true, ok: false, stations: [] }, points, tgp: { ok: false, series: [] }, accc: { ok: false }, memo: {} });
  assert.equal(d.send, false);
});

test('settings tab values: numbers, JSON and null parsed', () => {
  const s = P.petrolSettings_([['key', 'value'], ['fuelTankL', '55'], ['fuelLPer100km', '8.5'], ['homeLat', 'null'], ['notifications', '{"a":true}'], ['homeAddress', '']]);
  assert.equal(s.fuelTankL, 55);
  assert.equal(s.homeLat, null);
  assert.equal(s.notifications.a, true);
  assert.equal(s.homeAddress, '');
});

test('accuracy misses: same-name station first, else the pinged station; once per fill', () => {
  const fills = [
    { id: 'm1', date: '2026-11-30', litres: 40, odometer_km: 100, paid_cpl: 175.9, station: 'mock cheap', full: true },
    { id: 'm2', date: '2026-11-30', litres: 40, odometer_km: 600, paid_cpl: 180.0, station: '', full: true },
    { id: 'm3', date: '2026-11-30', litres: 40, odometer_km: 900, paid_cpl: 180.0, station: '', full: true },
    { id: 'old', date: '2026-11-01', litres: 40, odometer_km: 50, paid_cpl: 180.0, full: true }
  ];
  const ping = { date: '2026-11-29', station: 'Mock Dear', price: 189.9, updatedAt: '2026-11-29T00:00:00Z' };
  const out = P.petrolMisses_(fills, ['m3'], stations, ping, '2026-12-01', 3);
  assert.equal(out.length, 2);
  assert.equal(out[0].api_station, 'Mock Cheap');
  assert.equal(out[0].diff_cpl, 3);
  assert.equal(out[1].api_station, 'Mock Dear');
  assert.equal(out[1].diff_cpl, -9.9);
});

test('no secrets or ids in the script files', () => {
  for (const f of ['Code.gs', 'Fuel.gs', 'appsscript.json', 'README.md']) {
    const t = fs.readFileSync(path.join(__dirname, f), 'utf8');
    assert.doesNotMatch(t, /discord(app)?\.com\/api\/webhooks\/\d/i, f);
    assert.doesNotMatch(t, /\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/, f);
    assert.doesNotMatch(t, /AKfyc[A-Za-z0-9_-]{20,}/, f);
  }
});

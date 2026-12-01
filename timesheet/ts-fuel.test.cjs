// 0.8.1 — petrol agent fuel maths (mock data only).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("./ts-fuel.js");

const fills = [
  { id: "a", date: "2026-11-01", litres: 40, odometer_km: 10000, paid_cpl: 185.9, full: true },
  { id: "b", date: "2026-11-11", litres: 36, odometer_km: 10450, paid_cpl: 182.9, full: true },
  { id: "c", date: "2026-11-21", litres: 38.25, odometer_km: 10900, paid_cpl: 179.9, full: "true" }
];

test("Fuel.gs is a byte-for-byte copy of ts-fuel.js", () => {
  const a = fs.readFileSync(path.join(__dirname, "ts-fuel.js"), "utf8");
  const b = fs.readFileSync(path.join(__dirname, "..", "apps-script", "petrol-agent", "Fuel.gs"), "utf8");
  assert.equal(b, a);
});

test("consumption: default 8.5 with fewer than two full fills", () => {
  assert.deepEqual(F.learnLPer100km([], 8.5), { lPer100km: 8.5, source: "default", km: 0, litres: 0, fills: 0 });
  const one = F.learnLPer100km(fills.slice(0, 1), 8.5);
  assert.equal(one.source, "default");
  assert.equal(one.lPer100km, 8.5);
});

test("consumption: full-to-full measured over the whole span", () => {
  const r = F.learnLPer100km(fills, 8.5);
  assert.equal(r.source, "measured");
  assert.equal(r.km, 900);
  assert.equal(r.litres, 74.25);
  assert.equal(r.lPer100km, 8.25); // 74.25 L / 900 km × 100
});

test("consumption: top-ups between full fills count, first fill's litres don't", () => {
  const r = F.learnLPer100km([
    { date: "2026-11-01", litres: 45, odometer_km: 20000, full: true },
    { date: "2026-11-05", litres: 10, odometer_km: 20200, full: false },
    { date: "2026-11-09", litres: 24, odometer_km: 20400, full: true }
  ], 8.5);
  assert.equal(r.lPer100km, 8.5); // 34 L / 400 km
  assert.equal(r.source, "measured");
});

test("consumption: too few km or an impossible figure keeps the default", () => {
  assert.equal(F.learnLPer100km([
    { date: "2026-11-01", litres: 40, odometer_km: 1000, full: true },
    { date: "2026-11-02", litres: 5, odometer_km: 1100, full: true }
  ], 8.5).source, "default");
  const typo = F.learnLPer100km([
    { date: "2026-11-01", litres: 40, odometer_km: 1000, full: true },
    { date: "2026-11-09", litres: 40, odometer_km: 1200, full: true } // 20 L/100km is fine, 40/200 = 20
  ], 8.5);
  assert.equal(typo.source, "measured");
  const bad = F.learnLPer100km([
    { date: "2026-11-01", litres: 40, odometer_km: 1000, full: true },
    { date: "2026-11-09", litres: 60, odometer_km: 1200, full: true } // 30 L/100km: typo
  ], 8.5);
  assert.equal(bad.source, "default");
  assert.equal(bad.rejected, 30);
});

test("rows from the sheet are coerced and junk dropped", () => {
  const n = F.normFillups([
    { id: "x", date: "2026-11-03", litres: "30.5", odometer_km: "1,234", full: "FALSE" },
    { id: "y", date: "", litres: 10, odometer_km: 5 },
    { id: "z", date: "2026-11-04", litres: 0, odometer_km: 2000 }
  ]);
  assert.equal(n.length, 1);
  assert.equal(n[0].odometer_km, 1234);
  assert.equal(n[0].litres, 30.5);
  assert.equal(n[0].full, false);
});

test("fuel left: odometer reading wins, under 25% flagged", () => {
  // after last full fill: 48 L; 450 km × 8.25 = 37.1 L used → 10.9 L = 22.7%
  const r = F.fuelLeft(fills, { tankL: 48, lPer100km: 8.5, todayIso: "2026-11-25", odometerNow: 11350 });
  assert.equal(r.kmMethod, "odometer");
  assert.equal(r.kmSince, 450);
  assert.equal(r.usedL, 37.1);
  assert.equal(r.litresLeft, 10.9);
  assert.equal(r.pct, 22.7);
  assert.equal(r.low, true);
  assert.equal(r.rangeKm, 132);
});

test("fuel left: just above 25% is not low", () => {
  // 48 L − 400 km × 8.25 / 100 = 15 L = 31.25%
  const r = F.fuelLeft(fills, { tankL: 48, todayIso: "2026-11-25", odometerNow: 11300 });
  assert.equal(r.low, false);
  // 48 × 0.25 = 12 L exactly is not "under" 25%
  const edge = F.fuelLeft(fills, { tankL: 48, todayIso: "2026-11-25", odometerNow: 10900 + 36 / 0.0825 });
  assert.equal(edge.pct, 25);
  assert.equal(edge.low, false);
});

test("fuel left: without an odometer, average km/day × days since the fill", () => {
  // 900 km over 20 days = 45 km/day; 4 days → 180 km × 8.25 = 14.85 L → 33.15 L
  const r = F.fuelLeft(fills, { tankL: 48, todayIso: "2026-11-25" });
  assert.equal(r.kmSince, 180);
  assert.equal(r.kmMethod, "average km/day × days");
  assert.equal(r.litresLeft, 33.2);
});

test("fuel left: timesheet work km used when they beat the average", () => {
  const settings = { homeLat: -38.0, homeLng: 145.0, includeCommute: true };
  // home → job 0.1° north (~11.1 km) and back = ~22.2 km straight × 1.25 road factor per day
  const sessions = [
    { date: "2026-11-22", time_on: "07:30", lat_on: -37.9, lng_on: 145.0 },
    { date: "2026-11-21", time_on: "07:30", lat_on: -37.9, lng_on: 145.0 } // same day as fill: excluded
  ];
  const one = [{ id: "a", date: "2026-11-21", litres: 40, odometer_km: 10000, full: true }];
  const r = F.fuelLeft(one, { tankL: 48, todayIso: "2026-11-22", sessions, settings });
  assert.equal(r.kmMethod, "timesheet work km");
  assert.ok(r.kmSince > 27 && r.kmSince < 28.5, String(r.kmSince));
});

test("fuel left: blank or 0,0 pins are ignored", () => {
  const km = F.workKmSince([
    { date: "2026-11-22", time_on: "07:00", lat_on: "", lng_on: "" },
    { date: "2026-11-22", time_on: "09:00", lat_on: 0, lng_on: 0 }
  ], {}, "2026-11-21", "2026-11-22");
  assert.equal(km, 0);
});

test("fuel left: a first top-up assumes it went in near empty and says so", () => {
  const r = F.fuelLeft([{ id: "t", date: "2026-11-20", litres: 20, odometer_km: 5000, full: false }], { tankL: 48, todayIso: "2026-11-20" });
  assert.equal(r.afterFillL, 20);
  assert.equal(r.uncertain, true);
  assert.equal(r.pct, 41.7);
});

test("fuel left: top-up adds to the estimate and caps at the tank", () => {
  const r = F.fuelLeft([
    { date: "2026-11-01", litres: 40, odometer_km: 1000, full: true },
    { date: "2026-11-03", litres: 30, odometer_km: 1100, full: false }
  ], { tankL: 48, lPer100km: 8.5, todayIso: "2026-11-03" });
  assert.equal(r.afterFillL, 48); // 48 − 8.5 + 30 = 69.5 → capped
});

test("fuel left: nothing logged yet", () => {
  const r = F.fuelLeft([], { tankL: 55 });
  assert.equal(r.known, false);
  assert.equal(r.tankL, 55);
});

test("accuracy miss: paid minus official, + means paid more", () => {
  const m = F.fillMiss({ id: "c", date: "2026-11-21", paid_cpl: 179.9, station: "Mock Servo" }, { station: "Mock Servo", price: 176.5, updatedAt: "2026-11-20T03:00:00Z" });
  assert.equal(m.diff_cpl, 3.4);
  assert.equal(m.api_updated_at, "2026-11-20T03:00:00Z");
  assert.equal(F.fillMiss({ paid_cpl: "" }, { price: 170 }), null);
});

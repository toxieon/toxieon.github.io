"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("./pubsheet.js");

const pick = (over) => Object.assign({
  horse: "Pub Demo Colt",
  track: "Demo Meadows",
  race_no: 1,
  price: 2,
  price_stage: "tip",
  stake_units: 1,
  result: "won",
  pl_units: 1,
}, over);

test("adaptPubsheetPayload reads the contracted {ok, range, days:[{date, picks}]} shape", () => {
  const raw = {
    ok: true,
    range: { from: "2026-11-04", to: "2026-11-29" },
    days: [{
      date: "2026-11-14",
      picks: [{
        horse: "Sheet Sample",
        track: "Sample Downs",
        race_no: 3,
        price: 2.4,
        price_stage: "tip",
        stake_units: 1,
        result: "won",
        pl_units: 1.4,
      }],
    }],
  };
  const out = P.adaptPubsheetPayload(raw);
  assert.equal(out.ok, true);
  assert.deepEqual(out.range, { from: "2026-11-04", to: "2026-11-29" });
  assert.equal(out.days.length, 1);
  assert.equal(out.days[0].date, "2026-11-14");
  const p = out.days[0].picks[0];
  assert.equal(p.horse, "Sheet Sample");
  assert.equal(p.track, "Sample Downs");
  assert.equal(p.race_no, 3);
  assert.equal(p.price, 2.4);
  assert.equal(p.price_stage, "tip");
  assert.equal(p.stake_units, 1);
  assert.equal(p.result, "won");
  assert.equal(p.pl_units, 1.4);
  assert.equal(out.days[0].wins, 1);
  assert.equal(out.days[0].pl_units, 1.4);
});

test("adaptPubsheetPayload accepts pubsheet_picks and runner aliases; drops omitted and empty horses", () => {
  const out = P.adaptPubsheetPayload({
    pubsheet_picks: [{
      day: "2026-11-08",
      picks: [
        { runner_name: "Fixture Filly", race_number: 2, odds: 1.8, stage: "tip", result: "W", pl: 0.8 },
        { horse: "  ", result: "won", pl_units: 9 },
        { horse: "Omitted Demo", result: "lost", pl_units: -1, omitted: true },
      ],
    }],
  });
  assert.equal(out.days.length, 1);
  assert.equal(out.days[0].picks.length, 1);
  const p = out.days[0].picks[0];
  assert.equal(p.horse, "Fixture Filly");
  assert.equal(p.race_no, 2);
  assert.equal(p.price, 1.8);
  assert.equal(p.price_stage, "tip");
  assert.equal(p.result, "won");
  assert.equal(p.pl_units, 0.8);
});

test("adaptPubsheetPayload treats a bare array as days and sorts uniquely by date", () => {
  const out = P.adaptPubsheetPayload([
    { date: "2026-11-06", picks: [pick({ horse: "B", result: "lost", pl_units: -1 })] },
    { date: "2026-11-04", picks: [pick({ horse: "A" })] },
    { date: "2026-11-06", picks: [pick({ horse: "C", result: "won", pl_units: 2 })] },
  ]);
  assert.deepEqual(out.days.map((d) => d.date), ["2026-11-04", "2026-11-06"]);
  assert.equal(out.days[1].picks[0].horse, "C");
});

test("pending and scratched picks are excluded from W-L, n, units staked and ROI", () => {
  const days = P.adaptPubsheetPayload({ days: [{
    date: "2026-11-10",
    picks: [
      pick({ horse: "Win One", result: "won", pl_units: 1.5, stake_units: 1 }),
      pick({ horse: "Loss One", result: "lost", pl_units: -1, stake_units: 1 }),
      pick({ horse: "Pending One", result: "pending", pl_units: null, stake_units: 1 }),
      pick({ horse: "Scratch One", result: "scratched", pl_units: 0, stake_units: 1 }),
    ],
  }] }).days;
  const t = P.computePubsheetTotals(days);
  assert.equal(t.wins, 1);
  assert.equal(t.losses, 1);
  assert.equal(t.n, 2);
  assert.equal(t.pending, 1);
  assert.equal(t.scratched, 1);
  assert.equal(t.net_units, 0.5);
  assert.equal(t.staked_units, 2);
  assert.equal(t.roi_pct, 25);
});

test("ROI is net units / units staked; missing stake on a settled pick counts as 1u", () => {
  const days = P.adaptPubsheetPayload({ days: [{
    date: "2026-11-11",
    picks: [
      pick({ result: "won", pl_units: 2, stake_units: 2 }),
      pick({ result: "lost", pl_units: -1, stake_units: null }),
    ],
  }] }).days;
  const t = P.computePubsheetTotals(days);
  assert.equal(t.net_units, 1);
  assert.equal(t.staked_units, 3);
  assert.equal(t.roi_pct, P.round2((1 / 3) * 100));
});

test("empty or invalid payload yields no days and zero totals", () => {
  assert.deepEqual(P.adaptPubsheetPayload(null).days, []);
  assert.deepEqual(P.adaptPubsheetPayload({ ok: true }).days, []);
  const t = P.computePubsheetTotals([]);
  assert.equal(t.wins, 0);
  assert.equal(t.losses, 0);
  assert.equal(t.n, 0);
  assert.equal(t.net_units, 0);
  assert.equal(t.staked_units, 0);
  assert.equal(t.roi_pct, null);
});

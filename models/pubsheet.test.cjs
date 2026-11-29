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
    range: { from: "2026-11-05", to: "2026-11-29" },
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
  assert.equal(out.warming, false);
  assert.deepEqual(out.range, { from: "2026-11-05", to: "2026-11-29" });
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

test("Husker void results (scratched, abandoned, void / no place market) stay distinct and are excluded from W-L, n and staked", () => {
  const days = P.adaptPubsheetPayload({ days: [{
    date: "2026-11-10",
    picks: [
      pick({ horse: "Win One", result: "won", pl_units: 1.5, stake_units: 1 }),
      pick({ horse: "Loss One", result: "lost", pl_units: -1, stake_units: 1 }),
      pick({ horse: "Pending One", result: "pending", pl_units: null, stake_units: 1 }),
      pick({ horse: "Scratch One", result: "scratched", pl_units: 0, stake_units: 1 }),
      pick({ horse: "Abandoned One", result: "abandoned", pl_units: 0, stake_units: 1 }),
      pick({ horse: "No Market", result: "void", pl_units: 0, stake_units: 1 }),
    ],
  }] }).days;
  const results = days[0].picks.map((p) => p.result);
  assert.deepEqual(results, ["won", "lost", "pending", "scratched", "abandoned", "void"]);
  const t = P.computePubsheetTotals(days);
  assert.equal(t.wins, 1);
  assert.equal(t.losses, 1);
  assert.equal(t.n, 2);
  assert.equal(t.pending, 1);
  assert.equal(t.voids, 3);
  assert.equal(t.net_units, 0.5);
  assert.equal(t.staked_units, 2);
  assert.equal(t.staked_units, t.n);
  assert.equal(t.roi_pct, 25);
});

test("void aliases (scratch, called off, no race, no place market) map to void results, not pending or lost", () => {
  const days = P.adaptPubsheetPayload({ days: [{
    date: "2026-11-11",
    picks: [
      pick({ horse: "A", result: "scratch", pl_units: 0 }),
      pick({ horse: "B", result: "called off", pl_units: 0 }),
      pick({ horse: "C", result: "no race", pl_units: 0 }),
      pick({ horse: "D", result: "No place market", pl_units: 0 }),
    ],
  }] }).days;
  assert.deepEqual(days[0].picks.map((p) => p.result), ["scratched", "abandoned", "abandoned", "void"]);
  const t = P.computePubsheetTotals(days);
  assert.equal(t.n, 0);
  assert.equal(t.voids, 4);
  assert.equal(t.staked_units, 0);
  assert.equal(t.net_units, 0);
  assert.equal(t.roi_pct, null);
});

test("place close-call rows are kept (bet_type and price_stage place) and count in the all-picks totals", () => {
  const out = P.adaptPubsheetPayload({
    ok: true,
    days: [{
      date: "2026-11-12",
      picks: [
        pick({ horse: "Win Tip", result: "won", pl_units: 0.7, price: 1.7, price_stage: "tip" }),
        pick({ horse: "Place Hit", result: "won", pl_units: 1.5, price: 2.5, price_stage: "place", bet_type: "place", stake_units: 1 }),
        pick({ horse: "Place Miss", result: "lost", pl_units: -1, price: 2.0, price_stage: "place", bet_type: "place", stake_units: 1 }),
      ],
    }],
  });
  const picks = out.days[0].picks;
  assert.equal(picks[1].bet_type, "place");
  assert.equal(picks[1].price_stage, "place");
  assert.equal(P.stageLabel(picks[1].price_stage, picks[1].bet_type), "place");
  assert.equal(P.stageLabel("tip"), "tip price");
  const t = P.computePubsheetTotals(out.days);
  assert.equal(t.wins, 2);
  assert.equal(t.losses, 1);
  assert.equal(t.n, 3);
  assert.equal(t.staked_units, 3);
  assert.equal(t.staked_units, t.n);
  assert.equal(t.net_units, 1.2);
  assert.equal(t.roi_pct, P.round2((1.2 / 3) * 100));
});

test("ROI uses staked = n at flat 1u; n is settled W+L including place, excluding voids and pending", () => {
  const picks = [];
  for (let i = 0; i < 266; i++) picks.push(pick({ horse: "W" + i, result: "won", pl_units: 0 }));
  for (let i = 0; i < 316; i++) picks.push(pick({ horse: "L" + i, result: "lost", pl_units: -1 }));
  for (let i = 0; i < 16; i++) picks.push(pick({ horse: "V" + i, result: i % 3 === 0 ? "scratched" : i % 3 === 1 ? "abandoned" : "void", pl_units: 0 }));
  for (let i = 0; i < 43; i++) picks.push(pick({ horse: "P" + i, result: "pending", pl_units: null }));
  /* Net matches Husker's all-picks line: 266-316, -13.27u, n=582. First win carries the leftover after 316 losses of -1. */
  picks[0].pl_units = -13.27 + 316;
  const days = P.adaptPubsheetPayload({ days: [{ date: "2026-11-29", picks }] }).days;
  const t = P.computePubsheetTotals(days);
  assert.equal(t.wins, 266);
  assert.equal(t.losses, 316);
  assert.equal(t.n, 582);
  assert.equal(t.n, 266 + 316);
  assert.equal(t.voids, 16);
  assert.equal(t.pending, 43);
  assert.equal(t.net_units, -13.27);
  assert.equal(t.staked_units, 582);
  assert.equal(t.staked_units, t.n);
  assert.equal(t.roi_pct, P.round2((-13.27 / 582) * 100));
});

test("isWarming is true only when the payload flags warming, including an empty day list", () => {
  assert.equal(P.isWarming({ ok: true, warming: true, days: [] }), true);
  assert.equal(P.adaptPubsheetPayload({ ok: true, warming: true, days: [] }).warming, true);
  assert.equal(P.adaptPubsheetPayload({ ok: true, warming: true, days: [] }).days.length, 0);
  assert.equal(P.isWarming({ ok: true, days: [] }), false);
  assert.equal(P.isWarming({ ok: true, warming: false, days: [] }), false);
  assert.equal(P.isWarming(null), false);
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
  assert.equal(t.voids, 0);
});

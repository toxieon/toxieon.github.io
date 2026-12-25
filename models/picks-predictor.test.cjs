"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const PP = require("./picks-predictor.js");

test("adaptPicksPredictorPayload maps external_connector to horsepicks_ai", () => {
  const raw = {
    ok: true,
    range: { from: "2026-12-01", to: "2026-12-25" },
    picks_predictor: {
      picks: [{
        date: "2026-12-15",
        track: "Flemington",
        race_no: 4,
        runner: "Alpha",
        price: 3,
        stance: "agree",
        stance_label: "Agree",
        result: "Won",
        units: 2,
      }],
      summary: { bets: 1, staked: 1, wins: 1, strike_rate: 1, net_units: 2, roi: 2 },
      by_stance: { agree: { bets: 1, wins: 1, net_units: 2, strike_rate: 1, roi: 0.5 } },
      daily: [{ date: "2026-12-15", bets: 1, wins: 1, net_units: 2, cumulative_units: 2 }],
    },
    external_connector: {
      picks: [{
        date: "2026-12-15",
        track: "Flemington",
        race_no: 4,
        runner: "Bravo",
        price: 4,
        result: "Lost",
        units: -1,
      }],
      summary: { bets: 1, staked: 1, wins: 0, strike_rate: 0, net_units: -1, roi: -1 },
      daily: [{ date: "2026-12-15", bets: 1, wins: 0, net_units: -1, cumulative_units: -1 }],
    },
    head_to_head: {
      summary: { races: 1, picks_predictor_wins: 1, external_connector_wins: 0, picks_predictor_units: 2, external_connector_units: -1 },
      races: [{
        date: "2026-12-15",
        track: "Flemington",
        race_no: 4,
        winner: "picks_predictor",
        picks_predictor: { runner: "Alpha", price: 3, result: "Won", units: 2 },
        external_connector: { runner: "Bravo", price: 4, result: "Lost", units: -1 },
      }],
    },
  };
  const out = PP.adaptPicksPredictorPayload(raw);
  assert.equal(out.horsepicks_ai.picks[0].runner, "Bravo");
  assert.equal(out.picks_predictor.summary.strike_pct, 100);
  assert.equal(out.picks_predictor.summary.roi_pct, 2);
  assert.equal(out.head_to_head.races[0].winner_label, PP.WINNER_LABELS.picks_predictor);
  assert.equal(out.head_to_head.summary.races, 1);
});

test("Pending picks keep null units; mergeDailyRows aligns dates", () => {
  const out = PP.adaptPicksPredictorPayload({
    picks_predictor: {
      picks: [{ date: "2026-12-10", track: "Caulfield", race_no: 1, runner: "X", price: 2, result: "Pending" }],
      summary: {},
      daily: [{ date: "2026-12-10", bets: 1, wins: 0, net_units: 0, cumulative_units: 0 }],
    },
    external_connector: {
      picks: [],
      summary: {},
      daily: [{ date: "2026-12-11", bets: 1, wins: 0, net_units: -1, cumulative_units: -1 }],
    },
  });
  assert.equal(out.picks_predictor.picks[0].units, null);
  const rows = PP.mergeDailyRows(out.picks_predictor.daily, out.horsepicks_ai.daily);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].date, "2026-12-10");
  assert.ok(rows[0].pp);
  assert.equal(rows[1].hp.bets, 1);
});

test("demo payload adapts without error", () => {
  const raw = PP.demoPicksPredictor("2026-12-15", "2026-12-25");
  const out = PP.adaptPicksPredictorPayload(raw);
  assert.ok(out.picks_predictor.picks.length >= 1);
  assert.ok(out.horsepicks_ai.daily.length >= 1);
  assert.ok(out.head_to_head.races.length >= 1);
});
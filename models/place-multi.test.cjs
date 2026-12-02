"use strict";
/* Top-2 place multi (official best pick x 7am runner-up, both to place, 1u flat).
 * Fixture: real-shaped best-picks days as TipBot 0.111.1 returns them (date, track and race made
 * generic, no horse names), 4 Nov to 2 Dec 2026. The 11 Nov and 19 Nov best legs are 4-starter
 * fields with no place market, so those days are void. Test-only data, never loaded by the page. */
const test = require("node:test");
const assert = require("node:assert/strict");
const BP = require("./bestpick.js");

/* date, track, race, [finish, placed, place_price, place_source, starters, positions_paid], ru track, ru race, ru leg */
const FIXTURE = [
  ["2026-11-04", "Track 1", 8, [5, false, null, null, null, null], null, null, [null, null, null, null, null, null]],
  ["2026-11-05", "Track 1", 5, [6, false, 1.12, "fixed_close", 13, 3], "Track 1", 4, [2, true, 1.22, "fixed_close", 7, 2]],
  ["2026-11-06", "Track 2", 6, [1, true, 1.09, "fixed_close", 7, 2], "Track 2", 4, [7, false, 1.09, "fixed_close", 9, 3]],
  ["2026-11-07", "Track 1", 7, [1, true, 1.01, "tote", 8, 3], "Track 3", 7, [1, true, 1.04, "tote", 8, 3]],
  ["2026-11-08", "Track 4", 3, [1, true, 1.07, "fixed_close", 8, 3], "Track 5", 1, [1, true, 1.1, "tote", 6, 2]],
  ["2026-11-09", "Track 6", 1, [1, true, 1.1, "tote", 9, 3], "Track 7", 1, [2, true, 1.1, "tote", 11, 3]],
  ["2026-11-10", "Track 8", 4, [5, false, 1.1, "fixed_close", 8, 3], "Track 8", 2, [1, true, 1.04, "tote", 8, 3]],
  ["2026-11-11", "Track 2", 1, [null, false, null, null, 4, 0], "Track 3", 2, [2, true, 1.2, "fixed_close", 9, 3]],
  ["2026-11-12", "Track 9", 1, [1, true, 1.1, "fixed_close", 5, 2], "Track 10", 3, [2, true, 1.04, "tote", 11, 3]],
  ["2026-11-13", "Track 11", 1, [1, true, 1.0, "tote", 7, 2], "Track 11", 6, [2, true, 1.04, "tote", 9, 3]],
  ["2026-11-14", "Track 12", 5, [1, true, 1.01, "fixed_close", 10, 3], "Track 13", 2, [2, true, 1.04, "tote", 8, 3]],
  ["2026-11-15", "Track 14", 1, [1, true, 1.0, "tote", 7, 2], "Track 15", 2, [1, true, 1.1, "tote", 7, 2]],
  ["2026-11-16", "Track 16", 3, [2, true, 1.04, "tote", 13, 3], "Track 17", 6, [2, true, 1.1, "tote", 9, 3]],
  ["2026-11-17", "Track 18", 1, [1, true, 1.04, "tote", 5, 2], "Track 18", 6, [1, true, 1.04, "tote", 8, 3]],
  ["2026-11-18", "Track 19", 2, [3, false, 1.2, "fixed_close", 7, 2], "Track 20", 4, [1, true, 1.1, "tote", 11, 3]],
  ["2026-11-19", "Track 2", 1, [null, false, null, null, 4, 0], "Track 3", 2, [2, true, 1.2, "fixed_close", 9, 3]],
  ["2026-11-20", "Track 21", 4, [3, true, 1.04, "tote", 8, 3], "Track 21", 2, [1, true, 1.0, "tote", 9, 3]],
  ["2026-11-21", "Track 22", 2, [1, true, 1.04, "tote", 8, 3], "Track 23", 1, [1, true, 1.1, "tote", 6, 2]],
  ["2026-11-22", "Track 24", 2, [1, true, 1.04, "tote", 10, 3], "Track 25", 2, [2, true, 1.1, "tote", 11, 3]],
  ["2026-11-23", "Track 11", 3, [1, true, 1.1, "tote", 5, 2], "Track 26", 1, [1, true, 1.2, "tote", 5, 2]],
  ["2026-11-24", "Track 4", 3, [1, true, 1.22, "fixed_close", 7, 2], "Track 27", 1, [1, true, 1.04, "tote", 9, 3]],
  ["2026-11-25", "Track 28", 5, [1, true, 1.04, "tote", 6, 2], "Track 29", 1, [4, false, 1.06, "fixed_close", 10, 3]],
  ["2026-11-26", "Track 30", 4, [1, true, 1.04, "tote", 5, 2], "Track 31", 6, [1, true, 1.06, "fixed_close", 11, 3]],
  ["2026-11-27", "Track 5", 1, [null, false, 1.01, "fixed_close", 12, 3], "Track 8", 8, [3, true, 1.1, "tote", 11, 3]],
  ["2026-11-28", "Track 19", 3, [1, true, 1.04, "tote", 9, 3], "Track 32", 1, [4, false, 1.2, "fixed_close", 7, 2]],
  ["2026-11-29", "Track 33", 7, [1, true, 1.05, "fixed_close", 9, 3], "Track 33", 1, [1, true, 1.1, "tote", 6, 2]],
  ["2026-11-30", "Track 27", 5, [1, true, 1.1, "tote", 7, 2], "Track 34", 1, [2, true, 1.01, "fixed_close", 9, 3]],
  ["2026-12-01", "Track 35", 1, [2, true, 1.07, "fixed_close", 6, 2], "Track 36", 6, [1, true, 1.1, "tote", 7, 2]],
  ["2026-12-02", "Track 37", 3, [1, true, 1.02, "fixed_close", 9, 3], "Track 37", 1, [1, true, 1.04, "tote", 7, 2]],
];

function toPayload(rows) {
  const keys = ["finish", "placed", "place_price", "place_source", "starters", "positions_paid"];
  return {
    ok: true,
    days: rows.map(([date, track, race, leg, ruTrack, ruRace, ruLeg], i) => {
      const day = { date, horse: "Fixture " + i, track, race_no: race, price: 1.5, p_win: 0.6, stake_units: 1, result: "won", pl_units: 0.5, model: "with_price", stage: "t60" };
      keys.forEach((k, j) => { day[k] = leg[j]; });
      day.ru_runner_id = ruTrack ? "r" + i : null;
      day.ru_runner_name = ruTrack ? "Runner Up " + i : null;
      day.ru_track = ruTrack;
      day.ru_race_number = ruRace;
      day.ru_price = ruTrack ? 2 : null;
      keys.forEach((k, j) => { day["ru_" + k] = ruLeg[j]; });
      return day;
    }),
  };
}

const DAYS = BP.normaliseBestPicks(toPayload(FIXTURE));

test("4 Nov to 2 Dec, official legs only: 19 of 26 for -4.48u", () => {
  const r = BP.computePlaceMulti(DAYS);
  assert.equal(r.available, true);
  assert.equal(r.wins, 19);
  assert.equal(r.n, 26);
  assert.equal(r.losses, 7);
  assert.equal(r.voids, 3);
  assert.equal(r.pending, 0);
  assert.equal(r.pl, -4.48);
  assert.equal(Math.round(r.roi * 1000) / 10, -17.2);
  assert.equal(Math.round(r.strike * 1000) / 10, 73.1);
});

test("voids are 4 Nov (no runner-up), 11 Nov and 19 Nov (no place market on the best pick)", () => {
  const r = BP.computePlaceMulti(DAYS);
  assert.deepEqual(r.rows.filter((x) => x.status === "void").map((x) => [x.date, x.why]),
    [["2026-11-04", "no runner-up"], ["2026-11-11", "no place market"], ["2026-11-19", "no place market"]]);
});

const leg = (o) => Object.assign({ finish: 1, placed: true, place_price: 1.2, place_source: "tote", starters: 9, positions_paid: 3 }, o);
function one(a, b, top) {
  const day = Object.assign({ date: "2026-12-01", horse: "A", track: "T", race_no: 1, price: 1.5, result: "won" }, top || {});
  Object.entries(a).forEach(([k, v]) => { day[k] = v; });
  Object.entries(b).forEach(([k, v]) => { day["ru_" + k] = v; });
  if (!("ru_runner_id" in day)) day.ru_runner_id = "r";
  if (!("ru_runner_name" in day)) day.ru_runner_name = "B";
  if (!("ru_track" in day)) day.ru_track = "T";
  if (!("ru_race_number" in day)) day.ru_race_number = 2;
  return BP.computePlaceMulti(BP.normaliseBestPicks([day]));
}

test("both placed pays place_price x ru_place_price - 1; one unplaced loses 1u", () => {
  const w = one(leg({ place_price: 1.25 }), leg({ place_price: 1.4 }));
  assert.equal(w.rows[0].status, "won");
  assert.equal(w.pl, 0.75);
  const l = one(leg(), leg({ finish: 4, placed: false }));
  assert.equal(l.rows[0].status, "lost");
  assert.equal(l.pl, -1);
});

test("void and pending days are excluded from n, strike and P&L", () => {
  const same = one(leg(), leg(), { ru_track: "T", ru_race_number: 1 });
  assert.deepEqual([same.rows[0].status, same.rows[0].why, same.n, same.pl], ["void", "same race", 0, 0]);
  const none = one(leg(), leg(), { ru_runner_id: null, ru_runner_name: null });
  assert.deepEqual([none.rows[0].status, none.rows[0].why], ["void", "no runner-up"]);
  const small = one(leg(), leg({ finish: null, placed: false, place_price: null, place_source: null, starters: 4, positions_paid: 0 }));
  assert.deepEqual([small.rows[0].status, small.rows[0].why, small.n], ["void", "no place market", 0]);
  const scratched = one(leg(), leg({ finish: null, placed: false, place_price: null, place_source: null }));
  assert.deepEqual([scratched.rows[0].status, scratched.rows[0].why], ["void", "scratched or abandoned"]);
  const noPrice = one(leg({ place_price: null }), leg());
  assert.deepEqual([noPrice.rows[0].status, noPrice.rows[0].why], ["void", "no place price"]);
  const pend = one(leg({ placed: null, finish: null, place_price: null, place_source: null }), leg());
  assert.deepEqual([pend.rows[0].status, pend.n, pend.pending, pend.voids], ["pending", 0, 1, 0]);
  assert.equal(pend.strike, null);
  assert.equal(pend.roi, null);
});

test("days without TipBot 0.111.1 place fields are skipped and the line is unavailable", () => {
  const r = BP.computePlaceMulti(BP.normaliseBestPicks([{ date: "2026-12-01", horse: "A", track: "T", race_no: 1, price: 1.5, result: "won" }]));
  assert.equal(r.available, false);
  assert.equal(r.rows.length, 0);
  assert.equal(BP.computePlaceMulti([]).available, false);
});

test("tote and fixed_close sources are both used as sent", () => {
  const r = one(leg({ place_source: "fixed_close", place_price: 1.1 }), leg({ place_source: "tote", place_price: 1.3 }));
  assert.equal(r.pl, 0.43);
});

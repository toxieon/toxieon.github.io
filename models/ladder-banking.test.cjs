"use strict";
/* Ladder banking: the Models ladder must match TipBot's #ladder-challenge ledger to the cent.
 * Fixture: date, locked price and result of each official best pick, 4 Nov to 2 Dec 2026 (no horse
 * names), with the ledger columns Husker's tracker produces. Test-only data, never loaded by the page. */
const test = require("node:test");
const assert = require("node:assert/strict");
const BP = require("./bestpick.js");

const PICKS = [
  ["2026-11-04", 2.6, "lost"],
  ["2026-11-05", 1.7, "lost"],
  ["2026-11-06", 1.35, "won"],
  ["2026-11-07", 1.18, "won"],
  ["2026-11-08", 1.55, "won"],
  ["2026-11-09", 1.45, "won"],
  ["2026-11-10", 1.75, "lost"],
  ["2026-11-11", 1.24, "won"],
  ["2026-11-12", 1.55, "won"],
  ["2026-11-13", 1.28, "won"],
  ["2026-11-14", 1.18, "won"],
  ["2026-11-15", 1.26, "won"],
  ["2026-11-16", 1.3, "lost"],
  ["2026-11-17", 1.2, "won"],
  ["2026-11-18", 1.7, "lost"],
  ["2026-11-19", 1.5, "won"],
  ["2026-11-20", 1.35, "lost"],
  ["2026-11-21", 1.35, "won"],
  ["2026-11-22", 1.14, "won"],
  ["2026-11-23", 1.65, "won"],
  ["2026-11-24", 1.7, "won"],
  ["2026-11-25", 1.4, "won"],
  ["2026-11-26", 1.5, "won"],
  ["2026-11-27", 1.35, "lost"],
  ["2026-11-28", 1.6, "won"],
  ["2026-11-29", 1.4, "won"],
  ["2026-11-30", 1.35, "won"],
  ["2026-12-01", 1.35, "lost"],
  ["2026-12-02", 1.28, "won"],
];

/* date, stake, banked today, working bank after, banked total, cash in (rule: bank profit after 3 wins) */
const BANKING_LEDGER = [
  ["2026-11-04", 100.0, 0.0, 0.0, 0.0, 100.0],
  ["2026-11-05", 100.0, 0.0, 0.0, 0.0, 200.0],
  ["2026-11-06", 100.0, 0.0, 135.0, 0.0, 300.0],
  ["2026-11-07", 135.0, 0.0, 159.3, 0.0, 300.0],
  ["2026-11-08", 159.3, 146.92, 100.0, 146.92, 300.0],
  ["2026-11-09", 100.0, 0.0, 145.0, 146.92, 300.0],
  ["2026-11-10", 145.0, 0.0, 0.0, 146.92, 300.0],
  ["2026-11-11", 100.0, 0.0, 124.0, 146.92, 400.0],
  ["2026-11-12", 124.0, 0.0, 192.2, 146.92, 400.0],
  ["2026-11-13", 192.2, 146.02, 100.0, 292.94, 400.0],
  ["2026-11-14", 100.0, 0.0, 118.0, 292.94, 400.0],
  ["2026-11-15", 118.0, 0.0, 148.68, 292.94, 400.0],
  ["2026-11-16", 148.68, 0.0, 0.0, 292.94, 400.0],
  ["2026-11-17", 100.0, 0.0, 120.0, 292.94, 500.0],
  ["2026-11-18", 120.0, 0.0, 0.0, 292.94, 500.0],
  ["2026-11-19", 100.0, 0.0, 150.0, 292.94, 600.0],
  ["2026-11-20", 150.0, 0.0, 0.0, 292.94, 600.0],
  ["2026-11-21", 100.0, 0.0, 135.0, 292.94, 700.0],
  ["2026-11-22", 135.0, 0.0, 153.9, 292.94, 700.0],
  ["2026-11-23", 153.9, 153.94, 100.0, 446.88, 700.0],
  ["2026-11-24", 100.0, 0.0, 170.0, 446.88, 700.0],
  ["2026-11-25", 170.0, 0.0, 238.0, 446.88, 700.0],
  ["2026-11-26", 238.0, 257.0, 100.0, 703.88, 700.0],
  ["2026-11-27", 100.0, 0.0, 0.0, 703.88, 700.0],
  ["2026-11-28", 100.0, 0.0, 160.0, 703.88, 800.0],
  ["2026-11-29", 160.0, 0.0, 224.0, 703.88, 800.0],
  ["2026-11-30", 224.0, 202.4, 100.0, 906.28, 800.0],
  ["2026-12-01", 100.0, 0.0, 0.0, 906.28, 800.0],
  ["2026-12-02", 100.0, 0.0, 128.0, 906.28, 900.0],
];

/* date, bank after, cash in (no banking) */
const NO_BANKING_LEDGER = [
  ["2026-11-04", 0.0, 100.0],
  ["2026-11-05", 0.0, 200.0],
  ["2026-11-06", 135.0, 300.0],
  ["2026-11-07", 159.3, 300.0],
  ["2026-11-08", 246.92, 300.0],
  ["2026-11-09", 358.03, 300.0],
  ["2026-11-10", 0.0, 300.0],
  ["2026-11-11", 124.0, 400.0],
  ["2026-11-12", 192.2, 400.0],
  ["2026-11-13", 246.02, 400.0],
  ["2026-11-14", 290.3, 400.0],
  ["2026-11-15", 365.78, 400.0],
  ["2026-11-16", 0.0, 400.0],
  ["2026-11-17", 120.0, 500.0],
  ["2026-11-18", 0.0, 500.0],
  ["2026-11-19", 150.0, 600.0],
  ["2026-11-20", 0.0, 600.0],
  ["2026-11-21", 135.0, 700.0],
  ["2026-11-22", 153.9, 700.0],
  ["2026-11-23", 253.94, 700.0],
  ["2026-11-24", 431.7, 700.0],
  ["2026-11-25", 604.38, 700.0],
  ["2026-11-26", 906.57, 700.0],
  ["2026-11-27", 0.0, 700.0],
  ["2026-11-28", 160.0, 800.0],
  ["2026-11-29", 224.0, 800.0],
  ["2026-11-30", 302.4, 800.0],
  ["2026-12-01", 0.0, 800.0],
  ["2026-12-02", 128.0, 900.0],
];

const DAYS = BP.normaliseBestPicks(PICKS.map(([date, price, result]) => ({ date, horse: "Fixture", track: "T", race_no: 1, price, result })));
const BANK3 = { stake: 100, bankAfterWins: 3 };

test("banking after 3 wins reproduces the ledger row by row", () => {
  const r = BP.computeLadder(DAYS, Object.assign({ startDate: "2026-11-04" }, BANK3));
  assert.equal(r.rows.length, BANKING_LEDGER.length);
  r.rows.forEach((row, i) => {
    const [date, stake, bankedToday, bankAfter, bankedTotal] = BANKING_LEDGER[i];
    assert.deepEqual([row.date, row.stake, row.banked, row.bankAfter, row.bankedTotal], [date, stake, bankedToday, bankAfter, bankedTotal], date);
  });
});

test("4 Nov to 2 Dec with banking: banked $906.28, end bank $128, net +$134.28", () => {
  const r = BP.computeLadder(DAYS, Object.assign({ startDate: "2026-11-04" }, BANK3));
  assert.equal(r.banked, 906.28);
  assert.equal(r.currentBank, 128);
  assert.equal(r.cashIn, 900);
  assert.equal(r.laddersStarted, 9);
  assert.equal(r.resets, 8);
  assert.equal(r.netProfit, 134.28);
  assert.equal(Math.round(r.banked), 906);
  assert.equal(Math.round(r.netProfit), 134);
});

test("no-banking view is unchanged and matches the baseline ledger", () => {
  const r = BP.computeLadder(DAYS, { startDate: "2026-11-04", stake: 100 });
  r.rows.forEach((row, i) => {
    const [date, bankAfter] = NO_BANKING_LEDGER[i];
    assert.deepEqual([row.date, row.bankAfter, row.banked], [date, bankAfter, 0], date);
  });
  assert.equal(r.banked, 0);
  assert.equal(r.cashIn, 900);
  assert.equal(r.currentBank, 128);
  assert.equal(r.netProfit, -772);
  assert.equal(r.peakBank, 906.57);
  assert.equal(r.resets, 8);
  assert.equal(r.longestWinStreak, 6);
  const shot = BP.computeLadder(DAYS, { startDate: "2026-11-10", stake: 100 });
  assert.deepEqual([shot.cashIn, shot.laddersStarted, shot.resets, shot.peakBank, shot.currentBank, shot.netProfit],
    [700, 7, 6, 906.57, 128, -572]);
});

test("cash in follows ladders started in the ledger on every row", () => {
  const r = BP.computeLadder(DAYS, Object.assign({ startDate: "2026-11-04" }, BANK3));
  r.rows.forEach((row, i) => assert.equal(row.ladder * 100, BANKING_LEDGER[i][5], row.date));
});

function picks(list) {
  return BP.normaliseBestPicks(list.map(([date, price, result], i) => ({ date, horse: "H" + i, price, result })));
}

test("banking edge cases: scratch carries the streak, a loss resets it, pending stops the ladder", () => {
  const run = (list, extra) => BP.computeLadder(picks(list), Object.assign({ stake: 100, bankAfterWins: 3 }, extra));
  const scratch = run([["2026-12-01", 2, "won"], ["2026-12-02", 2, "scratched"], ["2026-12-03", 2, "won"], ["2026-12-04", 2, "won"]]);
  assert.equal(scratch.banked, 700, "100 → 200 → (scratch) → 400 → 800: bank the $700 above $100");
  assert.equal(scratch.currentBank, 100);
  const lossReset = run([["2026-12-01", 2, "won"], ["2026-12-02", 2, "won"], ["2026-12-03", 2, "lost"], ["2026-12-04", 2, "won"], ["2026-12-05", 2, "won"]]);
  assert.equal(lossReset.banked, 0, "a loss restarts the win count");
  assert.equal(lossReset.cashIn, 200);
  assert.equal(lossReset.currentBank, 400);
  const pend = run([["2026-12-01", 2, "pending"], ["2026-12-02", 2, "won"]]);
  assert.equal(pend.rows[1].stake, null, "nothing after a pending pick is counted");
  assert.equal(pend.cashIn, 0);
  const off = BP.computeLadder(picks([["2026-12-01", 2, "pending"], ["2026-12-02", 2, "won"]]), { stake: 100 });
  assert.equal(off.rows[1].stake, 100, "no-banking view still skips past a pending pick");
  const none = run([["2026-12-01", 2, "won"], ["2026-12-02", 2, "won"]]);
  assert.equal(none.banked, 0);
  assert.equal(none.currentBank, 400);
});

test("banked money survives a later loss and net adds it back", () => {
  const r = BP.computeLadder(picks([["2026-12-01", 2, "won"], ["2026-12-02", 2, "won"], ["2026-12-03", 2, "won"], ["2026-12-04", 2, "lost"]]),
    { stake: 100, bankAfterWins: 3 });
  assert.equal(r.banked, 700);
  assert.equal(r.currentBank, 0);
  assert.equal(r.awaitingNewLadder, true);
  assert.equal(r.netProfit, 600);
});

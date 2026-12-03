"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("./disagree.js");

/* Synthetic fixtures only: invented horses, tracks and prices. */
const hp = (over) => Object.assign({ horse: "Rival Sample", price: 3.4, result: "lost", pl_units: -1, silk_url: "https://silks.example/r.png" }, over);
const pick = (over) => Object.assign({
  horse: "Fixture Colt",
  track: "Demo Meadows",
  race_no: 4,
  price: 3,
  price_stage: "pick_time",
  p_win: 0.34,
  stake_units: 1,
  bet_type: "win",
  result: "won",
  pl_units: 2,
  finish: 1,
  placed: true,
  place_price: 1.5,
  place_source: "tote",
  starters: 10,
  positions_paid: 3,
  place_pl_units: 0.5,
  silk_url: "https://silks.example/c.png",
  runner_number: 5,
  hp: hp(),
  favourite: { name: "Fixture Colt", price: 3 },
  neither_fav: false,
}, over);

function payload() {
  return {
    ok: true,
    range: { from: "2026-11-10", to: "2026-11-15" },
    days: [
      { date: "2026-11-14", picks: [pick({ horse: "No Market", result: "lost", pl_units: -1, finish: 5, placed: false, place_price: null, place_source: null, starters: 4, positions_paid: 0, place_pl_units: null, hp: hp({ horse: "Rival Four" }) })] },
      { date: "2026-11-10", picks: [
        pick(),
        pick({ horse: "Fixture Two", track: "Sample Downs", race_no: 7, price: 4, result: "lost", pl_units: -1, finish: 2, place_price: 1.8, place_source: "fixed_close", place_pl_units: 0.8, hp: hp({ horse: "Rival Won", price: 5, result: "won", pl_units: 4 }) }),
      ] },
      { date: "2026-11-11", picks: [pick({ horse: "Fixture Scratched", result: "scratched", pl_units: 0, finish: null, placed: null, place_price: null, place_source: "", place_pl_units: null })] },
      { date: "2026-11-13", picks: [pick({ horse: "Fixture Pending", result: "pending", pl_units: 3, finish: null, placed: null, place_price: null, place_source: "", place_pl_units: 9, neither_fav: true, favourite: { name: "Other Horse", price: 2.6 }, hp: hp({ result: "pending", pl_units: null }) })] },
    ],
  };
}

test("adaptDisagreePayload reads the contracted shape, sorts days and keeps every field", () => {
  const out = D.adaptDisagreePayload(payload());
  assert.equal(out.ok, true);
  assert.equal(out.warming, false);
  assert.equal(out.stale, false);
  assert.deepEqual(out.range, { from: "2026-11-10", to: "2026-11-15" });
  assert.deepEqual(out.days.map((d) => d.date), ["2026-11-10", "2026-11-11", "2026-11-13", "2026-11-14"]);
  const p = out.days[0].picks[0];
  assert.equal(p.horse, "Fixture Colt");
  assert.equal(p.track, "Demo Meadows");
  assert.equal(p.race_no, 4);
  assert.equal(p.runner_number, 5);
  assert.equal(p.price, 3);
  assert.equal(p.price_stage, "pick_time");
  assert.equal(p.stake_units, 1);
  assert.equal(p.bet_type, "win");
  assert.equal(p.result, "won");
  assert.equal(p.pl_units, 2);
  assert.equal(p.placed, true);
  assert.equal(p.place_price, 1.5);
  assert.equal(p.place_source, "tote");
  assert.equal(p.positions_paid, 3);
  assert.equal(p.place_pl_units, 0.5);
  assert.equal(p.silk_url, "https://silks.example/c.png");
  assert.equal(p.hp.horse, "Rival Sample");
  assert.equal(p.hp.price, 3.4);
  assert.equal(p.hp.result, "lost");
  assert.equal(p.hp.silk_url, "https://silks.example/r.png");
  assert.deepEqual(p.favourite, { name: "Fixture Colt", price: 3 });
  assert.equal(p.neither_fav, false);
  assert.equal(out.days[0].wins, 1);
  assert.equal(out.days[0].losses, 1);
  assert.equal(out.days[0].pl_units, 1);
});

test("totals: win is the main series; void and pending are not counted anywhere", () => {
  const days = D.adaptDisagreePayload(payload()).days;
  const t = D.computeDisagreeTotals(days, { from: "2026-11-10", today: "2026-11-15" });
  assert.equal(t.races, 5);
  assert.equal(t.graded, 3);
  assert.equal(t.pending, 1);
  assert.equal(t.voids, 1);
  assert.deepEqual(t.win, { bets: 3, won: 1, strike_pct: 33.33, net_units: 0, staked_units: 3, roi_pct: 0 });
  assert.equal(t.place.bets, 2, "a pick with no place market is not a place bet");
  assert.equal(t.place.placed, 2);
  assert.equal(t.place.net_units, 1.3);
  assert.equal(t.place.strike_pct, 100);
  assert.equal(t.place.roi_pct, 65);
  assert.equal(t.pick_days, 4);
  assert.equal(t.no_pick_days, 1, "12 Nov has no pick; today (15 Nov) is not counted");
  assert.equal(t.neither_fav, 1);
});

test("pending pick never carries P/L, even if the server sends one", () => {
  const out = D.adaptDisagreePayload(payload());
  const pend = out.days.find((d) => d.date === "2026-11-13").picks[0];
  assert.equal(pend.result, "pending");
  assert.equal(pend.pl_units, null);
  assert.equal(pend.place_pl_units, null);
  assert.equal(D.computeDisagreeTotals(out.days).win.net_units, 0);
  assert.equal(D.dayTone(out.days.find((d) => d.date === "2026-11-13")), "bp-pending");
});

test("HorsePicks compare counts only races where both horses settled, at their tip price", () => {
  const t = D.computeDisagreeTotals(D.adaptDisagreePayload(payload()).days);
  assert.deepEqual(t.hp, { bets: 3, won: 1, strike_pct: 33.33, net_units: 2, roi_pct: 66.67 });
  const days = D.adaptDisagreePayload({ days: [{ date: "2026-11-10", picks: [
    pick({ hp: hp({ result: "scratched", pl_units: 0 }) }),
    pick({ hp: null }),
  ] }] }).days;
  assert.equal(D.computeDisagreeTotals(days).hp.bets, 0);
});

test("days with no disagreement run from the first day up to yesterday", () => {
  const days = D.adaptDisagreePayload({ days: [{ date: "2026-11-05", picks: [pick()] }] }).days;
  assert.equal(D.computeDisagreeTotals(days, { from: "2026-11-04", today: "2026-11-08" }).no_pick_days, 3);
  assert.equal(D.computeDisagreeTotals(days, { from: "2026-11-04", today: "2026-11-05" }).no_pick_days, 1);
  assert.equal(D.computeDisagreeTotals(days, { from: "2026-11-04", today: "2026-11-04" }).no_pick_days, 0);
  assert.equal(D.computeDisagreeTotals(days).no_pick_days, null);
});

test("neither_fav: true only when the server says so; the empty count is zero", () => {
  const out = D.adaptDisagreePayload(payload());
  assert.equal(out.days.find((d) => d.date === "2026-11-13").picks[0].neither_fav, true);
  assert.equal(D.computeDisagreeTotals(out.days).neither_fav, 1);
  const none = D.adaptDisagreePayload({ days: [{ date: "2026-11-10", picks: [pick(), pick({ neither_fav: undefined })] }] });
  assert.equal(D.computeDisagreeTotals(none.days).neither_fav, 0);
});

test("favouriteSide: ours, HorsePicks', a tie, neither, or unknown", () => {
  const base = { horse: "Fixture Colt", price: 3, hp: { horse: "Rival Sample", price: 3.4 }, neither_fav: false };
  assert.equal(D.favouriteSide(Object.assign({}, base, { favourite: { name: "Fixture Colt", price: 3 } })), "ours");
  assert.equal(D.favouriteSide(Object.assign({}, base, { favourite: { name: "Rival Sample", price: 3.4 }, price: 4.5 })), "hp");
  assert.equal(D.favouriteSide(Object.assign({}, base, { favourite: { name: "Rival Sample", price: 3 } })), "both", "a tie at the favourite's price counts for both");
  assert.equal(D.favouriteSide(Object.assign({}, base, { price: 9, hp: { horse: "Rival Sample", price: 12 }, favourite: { name: "Other Horse", price: 3.6 }, neither_fav: true })), "neither");
  assert.equal(D.favouriteSide(Object.assign({}, base, { favourite: null })), null);
  assert.equal(D.favouriteSide(Object.assign({}, base, { favourite: null, neither_fav: true })), "neither");
});

test("placeLine: placed, unplaced, no place market, pending and void", () => {
  const days = D.adaptDisagreePayload(payload()).days;
  const by = (name) => days.flatMap((d) => d.picks).find((p) => p.horse === name);
  assert.deepEqual(D.placeLine(by("Fixture Colt")), { state: "placed", price: 1.5, source: "tote", pl: 0.5 });
  assert.equal(D.placeLine(by("Fixture Two")).source, "fixed_close");
  assert.equal(D.placeLine(by("No Market")).state, "none");
  assert.equal(D.placeLine(by("Fixture Pending")).state, "pending");
  assert.equal(D.placeLine(by("Fixture Scratched")).state, "void");
  const un = D.adaptDisagreePayload({ days: [{ date: "2026-11-10", picks: [pick({ result: "lost", pl_units: -1, placed: false, place_price: 2, place_source: "tote", place_pl_units: -1 })] }] }).days[0].picks[0];
  assert.deepEqual(D.placeLine(un), { state: "unplaced", price: null, source: "", pl: -1 });
});

test("void: a scratched pick is excluded from W-L, units, ROI and place, and the day reads as scratched", () => {
  const days = D.adaptDisagreePayload(payload()).days;
  const scr = days.find((d) => d.date === "2026-11-11");
  assert.equal(scr.voids, 1);
  assert.equal(scr.wins + scr.losses, 0);
  assert.equal(D.dayTone(scr), "bp-void");
  for (const word of ["abandoned", "scratched"]) assert.equal(D.resultCode(word), "scratched");
  assert.equal(D.resultCode("void"), "void");
  assert.equal(D.isVoid("scratched"), true);
  assert.equal(D.isVoid("void"), true);
  assert.equal(D.isVoid("won"), false);
});

test("day tone follows the day's win P/L; a day with no pick is blank", () => {
  const days = D.adaptDisagreePayload(payload()).days;
  assert.equal(D.dayTone(days.find((d) => d.date === "2026-11-10")), "bp-won");
  assert.equal(D.dayTone(days.find((d) => d.date === "2026-11-14")), "bp-lost");
  assert.equal(D.dayTone(null), "bp-none");
  assert.equal(D.dayTone({ picks: [] }), "bp-none");
  assert.deepEqual(D.dataRange(days, "2026-12-01"), { from: "2026-11-10", to: "2026-11-14" });
  assert.deepEqual(D.dataRange([], "2026-12-01"), { from: "2026-12-01", to: "2026-12-01" });
});

test("silk urls: https and inline svg images only; anything else is dropped to the initial-letter fallback", () => {
  const mk = (url) => D.adaptDisagreePayload({ days: [{ date: "2026-11-10", picks: [pick({ silk_url: url, hp: hp({ silk_url: url }) })] }] }).days[0].picks[0];
  assert.equal(mk("https://cdn.example/s.png").silk_url, "https://cdn.example/s.png");
  assert.equal(mk("http://cdn.example/s.png").silk_url, "");
  assert.equal(mk("javascript:alert(1)").silk_url, "");
  assert.equal(mk("data:text/html,<script>1</script>").silk_url, "");
  assert.equal(mk("https://x.example/a b.png").silk_url, "");
  assert.equal(mk(null).hp.silk_url, "");
  assert.match(mk("data:image/svg+xml,%3Csvg%3E%3C%2Fsvg%3E").silk_url, /^data:image\/svg\+xml,/);
});

test("empty and error states: wrong shapes never throw and give an empty series", () => {
  for (const bad of [null, undefined, 0, "x", [], {}, { days: "nope" }, { days: [null, 3, {}, { date: "bad", picks: [pick()] }, { date: "2026-11-10" }, { date: "2026-11-10", picks: [{}] }] }]) {
    const out = D.adaptDisagreePayload(bad);
    assert.deepEqual(out.days, []);
    assert.equal(typeof out.ok, "boolean");
  }
  assert.equal(D.adaptDisagreePayload({ ok: false, days: [] }).ok, false);
  const t = D.computeDisagreeTotals([]);
  assert.equal(t.races, 0);
  assert.equal(t.win.bets, 0);
  assert.equal(t.win.roi_pct, null);
  assert.equal(t.win.strike_pct, null);
  assert.equal(t.place.roi_pct, null);
  assert.equal(t.neither_fav, 0);
  assert.equal(D.computeDisagreeTotals(null).races, 0);
});

test("warming and stale flags come through; a bare array and alternate day keys are accepted", () => {
  assert.equal(D.adaptDisagreePayload({ ok: true, warming: true, days: [] }).warming, true);
  assert.equal(D.isWarming({ warming: true }), true);
  assert.equal(D.isWarming({ warming: "yes" }), false);
  assert.equal(D.adaptDisagreePayload({ ok: true, stale: true, days: [] }).stale, true);
  assert.equal(D.adaptDisagreePayload([{ date: "2026-11-10", picks: [pick()] }]).days.length, 1);
  assert.equal(D.adaptDisagreePayload({ disagree_picks: [{ date: "2026-11-10", picks: [pick()] }] }).days.length, 1);
});

test("a repeated date merges its picks; stake_units other than 1 sets staked and ROI", () => {
  const out = D.adaptDisagreePayload({ days: [
    { date: "2026-11-10", picks: [pick({ stake_units: 2, pl_units: 4, result: "won" })] },
    { date: "2026-11-10", picks: [pick({ result: "lost", pl_units: -1 })] },
  ] });
  assert.equal(out.days.length, 1);
  assert.equal(out.days[0].picks.length, 2);
  const t = D.computeDisagreeTotals(out.days);
  assert.equal(t.win.staked_units, 3);
  assert.equal(t.win.net_units, 3);
  assert.equal(t.win.roi_pct, 100);
});

test("optional jump_time and distance_m are read when sent and absent when not", () => {
  const withJump = D.adaptDisagreePayload({ days: [{ date: "2026-11-10", picks: [pick({ jump_time: "2026-11-10T14:15:00+11:00", distance_m: 1400 })] }] }).days[0].picks[0];
  assert.equal(withJump.jump_time, "2026-11-10T14:15:00+11:00");
  assert.equal(withJump.distance_m, 1400);
  const without = D.adaptDisagreePayload({ days: [{ date: "2026-11-10", picks: [pick()] }] }).days[0].picks[0];
  assert.equal(without.jump_time, "");
  assert.equal(without.distance_m, null);
});

test("result 'void' is treated like scratched: no bet, no W-L, no units, no place, no HorsePicks compare, day reads as void", () => {
  const days = D.adaptDisagreePayload({ days: [
    { date: "2026-11-10", picks: [pick({ result: "void", pl_units: 0, finish: null, placed: null, place_price: null, place_source: "", place_pl_units: null })] },
    { date: "2026-11-11", picks: [pick(), pick({ horse: "Void Mix", result: "void", pl_units: 0, place_pl_units: 0.7, placed: true })] },
  ] }).days;
  const voidDay = days[0];
  assert.equal(voidDay.picks[0].result, "void");
  assert.equal(voidDay.voids, 1);
  assert.equal(voidDay.wins + voidDay.losses, 0);
  assert.equal(D.dayTone(voidDay), "bp-void");
  assert.equal(D.placeLine(voidDay.picks[0]).state, "void");
  const t = D.computeDisagreeTotals(days);
  assert.equal(t.races, 3);
  assert.equal(t.voids, 2);
  assert.equal(t.graded, 1);
  assert.equal(t.win.bets, 1);
  assert.equal(t.win.net_units, 2);
  assert.equal(t.place.bets, 1, "a void pick is never a place bet, even if the server sends place numbers");
  assert.equal(t.hp.bets, 1);
  const hpVoid = D.adaptDisagreePayload({ days: [{ date: "2026-11-10", picks: [pick({ hp: hp({ result: "void", pl_units: 0 }) })] }] }).days[0].picks[0];
  assert.equal(hpVoid.hp.result, "void");
  assert.equal(D.computeDisagreeTotals([{ date: "2026-11-10", picks: [hpVoid] }]).hp.bets, 0);
});

test("empty silk_url strings (early backfill) clean up to no silk on both horses; the hp runner number is read", () => {
  const p = D.adaptDisagreePayload({ days: [{ date: "2026-11-05", picks: [pick({ silk_url: "", hp: hp({ silk_url: "", runner_number: 7 }) })] }] }).days[0].picks[0];
  assert.equal(p.silk_url, "");
  assert.equal(p.hp.silk_url, "");
  assert.equal(p.hp.runner_number, 7);
  const q = D.adaptDisagreePayload({ days: [{ date: "2026-11-05", picks: [pick({ silk_url: undefined, hp: hp({ silk_url: undefined }) })] }] }).days[0].picks[0];
  assert.equal(q.silk_url, "");
  assert.equal(q.hp.silk_url, "");
  assert.equal(q.hp.runner_number, null);
});

test("jump_time in UTC Z is read as sent (the page shows it in Melbourne time)", () => {
  const p = D.adaptDisagreePayload({ days: [{ date: "2026-12-03", picks: [pick({ jump_time: "2026-12-03T03:15:00Z", distance_m: 1400 })] }] }).days[0].picks[0];
  assert.equal(p.jump_time, "2026-12-03T03:15:00Z");
  assert.equal(new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Australia/Melbourne" }).format(new Date(p.jump_time)), "2:15 pm");
});

const win = (over) => Object.assign({ horse: "Winner Sample", runner_number: 8, silk_url: "https://cdn.example/w.png", win_price: 7.4, win_source: "tote", place_price: 2.1 }, over);
const one = (over) => D.adaptDisagreePayload({ days: [{ date: "2026-11-27", picks: [pick(over)] }] }).days[0].picks[0];

test("winner: read when sent, with price, source, place price and dead heat", () => {
  const p = one({ winner: win({ dead_heat: true, win_source: "fixed_close" }) });
  assert.deepEqual(p.winner, { horse: "Winner Sample", runner_number: 8, silk_url: "https://cdn.example/w.png", win_price: 7.4, win_source: "fixed_close", place_price: 2.1, dead_heat: true });
  const q = one({ winner: win() });
  assert.equal(q.winner.win_source, "tote");
  assert.equal(q.winner.dead_heat, false);
});

test("winner: null, missing, wrong shape or no horse name all give no winner (the card hides)", () => {
  for (const w of [undefined, null, 0, "x", [], {}, { horse: "" }, { win_price: 3 }]) assert.equal(one({ winner: w }).winner, null);
  assert.equal(D.winnerSide(one({ winner: null })), null);
});

test("winner: optional fields can be absent and bad values are dropped", () => {
  const p = one({ winner: { horse: "Bare Winner" } });
  assert.deepEqual(p.winner, { horse: "Bare Winner", runner_number: null, silk_url: "", win_price: null, win_source: "", place_price: null, dead_heat: false });
  const q = one({ winner: win({ silk_url: "", place_price: null, win_source: "mystery", win_price: "abc" }) });
  assert.equal(q.winner.silk_url, "");
  assert.equal(q.winner.place_price, null);
  assert.equal(q.winner.win_source, "");
  assert.equal(q.winner.win_price, null);
  assert.equal(one({ winner: win({ silk_url: "javascript:alert(1)" }) }).winner.silk_url, "");
});

test("winnerSide: our pick, HorsePicks, another horse", () => {
  assert.equal(D.winnerSide(one({ result: "won", winner: win({ horse: "Fixture Colt" }) })), "ours");
  assert.equal(D.winnerSide(one({ result: "lost", hp: hp({ result: "won", horse: "Rival Sample" }), winner: win({ horse: "Rival Sample" }) })), "hp");
  assert.equal(D.winnerSide(one({ result: "lost", winner: win() })), "other");
  assert.equal(D.winnerSide(one({ result: "lost", winner: win({ horse: "fixture colt" }) })), "ours", "name match is case-insensitive");
});

test("winner does not change any total", () => {
  const base = D.computeDisagreeTotals(D.adaptDisagreePayload(payload()).days);
  const withW = payload();
  withW.days.forEach((d) => d.picks.forEach((p) => { p.winner = win(); }));
  assert.deepEqual(D.computeDisagreeTotals(D.adaptDisagreePayload(withW).days), base);
});

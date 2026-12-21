"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("./nfltd.js");

const team = (ab) => ({ ab, n: ab, logo: "https://a.espncdn.com/i/teamlogos/nfl/500/" + ab.toLowerCase() + ".png" });
const pick = (id, p, td, base) => ({ id, n: "P" + id, p, j: "1", t: "KC", td, base });
const games = N.adaptPayload({
  games: [
    { id: "1", day: "2026-11-22", kickoff: "2026-11-22T18:00Z", week: 11, away: team("ARI"), home: team("KC"), picks: [pick("a", "RB", 2, 0.5), pick("b", "WR", 0, 0.25)] },
    { id: "2", day: "2026-11-22", kickoff: "2026-11-22T21:00Z", week: 11, away: team("BAL"), home: team("CAR"), picks: [pick("c", "RB", 0, 0.5)] },
    { id: "3", day: "2026-11-22", kickoff: "2026-11-23T01:00Z", week: 11, away: team("NE"), home: team("NYJ"), picks: [] },
    { id: "4", day: "2026-11-27", kickoff: "2026-11-27T20:00Z", week: 12, away: team("DAL"), home: team("NYG"), picks: [pick("d", "TE", 1, 0.2)] },
    { id: "5", day: "2026-11-30", kickoff: "2026-11-30T20:00Z", week: 13, away: team("SF"), home: team("SEA"), graded: false, picks: [pick("e", "RB", null, null)] },
  ],
});

test("totals count hits, misses, net, pending and skipped games", () => {
  const t = N.computeTotals(games);
  assert.equal(t.picks, 5);
  assert.equal(t.hits, 2);
  assert.equal(t.misses, 2);
  assert.equal(t.pending, 1);
  assert.equal(t.net, 0);
  assert.equal(t.strike_pct, 50);
  assert.equal(t.games_seen, 5);
  assert.equal(t.games_picked, 4);
  assert.equal(t.games_skipped, 1);
  assert.equal(t.games_with_hit, 2);
  assert.equal(t.multi_td, 1);
});

test("against chance sums each graded pick's base rate", () => {
  const t = N.computeTotals(games);
  assert.equal(t.expected_hits, 1.45);
  assert.equal(t.edge_hits, 0.55);
  assert.equal(t.expected_pct, 36.3);
});

test("one pick vs several splits by picks in the game", () => {
  const t = N.computeTotals(games);
  assert.equal(t.single_pick.picks, 3);
  assert.equal(t.multi_pick.picks, 2);
  assert.equal(t.multi_pick.hits, 1);
});

test("days group games by US game day with net = hits minus misses", () => {
  const d = N.byDay(games);
  assert.deepEqual(d.map((x) => [x.date, x.hits, x.misses, x.net, x.games.length]), [
    ["2026-11-22", 1, 2, -1, 3],
    ["2026-11-27", 1, 0, 1, 1],
    ["2026-11-30", 0, 0, 0, 1],
  ]);
  assert.equal(N.dayTone(d[0]), "bp-lost");
  assert.equal(N.dayTone(d[1]), "bp-won");
  assert.equal(N.dayTone(d[2]), "bp-pending");
  const bw = N.bestWorst(d);
  assert.equal(bw.best.date, "2026-11-27");
  assert.equal(bw.worst.date, "2026-11-22");
});

test("positions sort QB, RB, WR, TE", () => {
  assert.deepEqual(N.byPosition(games).map((r) => r.pos), ["RB", "WR", "TE"]);
});

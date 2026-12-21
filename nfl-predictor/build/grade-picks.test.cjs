"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("./grade-picks.cjs");

const games = [{
  id: "9", date: "2026-11-23T01:20Z", week: 11,
  away: { ab: "NE", n: "Patriots", logo: "x" }, home: { ab: "NYJ", n: "Jets", logo: "y" },
  players: [
    { id: "1", n: "QB One", p: "QB", j: "10", s: "a" },
    { id: "2", n: "RB Two", p: "RB", j: "22", s: "a" },
    { id: "3", n: "RB Three", p: "RB", j: "30", s: "h" },
    { id: "4", n: "WR Four", p: "WR", j: "4", s: "h" },
  ],
}];

test("parses quoted CSV cells", () => {
  const rows = G.parseCsv('a,b\n"x, y",2\n');
  assert.deepEqual(rows, [{ a: "x, y", b: "2" }]);
});

test("game day is the US Eastern date", () => {
  assert.equal(G.gameDay("2026-11-23T01:20Z"), "2026-11-22");
});

test("grades picks, base rate by position in that game, lists scorers and keeps skipped visited games", () => {
  const picks = G.parseCsv("game_id,player_id,player_name,position,jersey,team,picked\n9,2,RB Two,RB,22,NE,1\n9,4,WR Four,WR,4,NYJ,1\n");
  const out = G.buildGraded(picks, games.concat([{ ...games[0], id: "10" }]), { 9: { 2: 2, 1: 1 }, 10: {} }, new Set(["10"]));
  assert.equal(out.games.length, 2);
  const g = out.games.find((x) => x.id === "9");
  assert.equal(g.day, "2026-11-22");
  assert.deepEqual(g.picks.map((p) => [p.id, p.td, p.base, p.t]), [["2", 2, 0.5, "NE"], ["4", 0, 0, "NYJ"]]);
  assert.deepEqual(g.scorers.map((s) => [s.n, s.td]), [["RB Two", 2], ["QB One", 1]]);
  assert.deepEqual(out.games.find((x) => x.id === "10").picks, []);
});

test("checkCsv rejects an error page or the wrong tab", () => {
  assert.throws(() => G.checkCsv("<!DOCTYPE html><html>", ["game_id"], "Picks tab"), /missing column/);
  assert.throws(() => G.checkCsv("game_id,date\n1,2", ["game_id", "player_id"], "Picks tab"), /player_id/);
  assert.equal(G.checkCsv("saved_at,game_id,player_id,picked\n", ["game_id", "player_id", "picked"], "x").length > 0, true);
});

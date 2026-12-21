#!/usr/bin/env node
/* Grade the TD predictor picks against ESPN results and write the snapshot the Models page reads.
 * Usage: node nfl-predictor/build/grade-picks.cjs <picks.csv> [--visited <games.csv>] [--out models/data/nfl-td-picks.json]
 * picks.csv is the Picks tab / final CSV from the "NFL TD Picks" Sheet. games.csv (optional) is the Games tab: game_id per row = visited.
 * Passing TDs never count (results.json only has rushing, receiving, return and defensive TDs). */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v !== "")) rows.push(row);
  const head = rows.shift() || [];
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || "").trim()])));
}

/** US Eastern calendar date of a kickoff (NFL game day). */
function gameDay(iso) {
  const d = new Date(iso);
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const v = (t) => p.find((x) => x.type === t).value;
  return v("year") + "-" + v("month") + "-" + v("day");
}

function team(t) { return { ab: t.ab, n: t.n, c: t.c, logo: t.logo }; }

/** picks: CSV rows; games: games.json list; results: {gameId: {playerId: tds}}; visited: optional Set of game ids. */
function buildGraded(picks, games, results, visited) {
  const byId = new Map(games.map((g) => [String(g.id), g]));
  const pickMap = new Map();
  for (const r of picks) {
    if (String(r.picked || "1") !== "1") continue;
    const gid = String(r.game_id).replace(/\.0$/, "");
    if (!pickMap.has(gid)) pickMap.set(gid, new Map());
    pickMap.get(gid).set(String(r.player_id).replace(/\.0$/, ""), r);
  }
  const ids = new Set([...pickMap.keys(), ...(visited || [])]);
  const out = [];
  for (const gid of ids) {
    const g = byId.get(gid);
    if (!g) throw new Error("game " + gid + " is not in games.json");
    const res = results[gid];
    const graded = !!res;
    const sideAb = (s) => (s === "h" ? g.home.ab : g.away.ab);
    const pos = {};
    for (const pl of g.players) {
      const k = pl.p || "?";
      pos[k] = pos[k] || [0, 0];
      pos[k][0]++;
      if (graded && res[pl.id]) pos[k][1]++;
    }
    const players = new Map(g.players.map((pl) => [pl.id, pl]));
    const chosen = [...(pickMap.get(gid) || new Map()).entries()].map(([pid, r]) => {
      const pl = players.get(pid) || { n: r.player_name, p: r.position, j: r.jersey, s: r.team === g.home.ab ? "h" : "a" };
      const k = pl.p || "?";
      const base = pos[k] && pos[k][0] ? pos[k][1] / pos[k][0] : null;
      return { id: pid, n: pl.n, p: pl.p || "", j: pl.j || "", t: sideAb(pl.s), td: graded ? res[pid] || 0 : null, base: base == null ? null : Math.round(base * 10000) / 10000 };
    });
    const scorers = graded
      ? Object.entries(res).map(([pid, td]) => {
          const pl = players.get(pid) || { n: "Player " + pid, p: "", s: "" };
          return { id: pid, n: pl.n, p: pl.p || "", t: pl.s ? sideAb(pl.s) : "", td };
        }).sort((a, b) => b.td - a.td || a.n.localeCompare(b.n))
      : [];
    out.push({ id: gid, day: gameDay(g.date), kickoff: g.date, week: g.week, away: team(g.away), home: team(g.home), graded, picks: chosen, scorers });
  }
  out.sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id));
  return { version: 1, games: out };
}

function main(argv) {
  const args = { out: "models/data/nfl-td-picks.json" };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") args.out = argv[++i];
    else if (argv[i] === "--visited") args.visited = argv[++i];
    else pos.push(argv[i]);
  }
  if (!pos[0]) throw new Error("usage: grade-picks.cjs <picks.csv> [--visited games.csv] [--out file]");
  const dataDir = path.join(__dirname, "..", "data");
  const gj = JSON.parse(fs.readFileSync(path.join(dataDir, "games.json"), "utf8"));
  const games = Array.isArray(gj) ? gj : gj.games;
  const results = JSON.parse(fs.readFileSync(path.join(dataDir, "results.json"), "utf8"));
  const visited = args.visited ? new Set(parseCsv(fs.readFileSync(args.visited, "utf8")).map((r) => String(r.game_id).replace(/\.0$/, "")).filter(Boolean)) : null;
  const graded = buildGraded(parseCsv(fs.readFileSync(pos[0], "utf8")), games, results, visited);
  graded.source = "NFL TD Picks sheet";
  graded.graded_at = new Date().toISOString();
  fs.writeFileSync(args.out, JSON.stringify(graded) + "\n");
  const p = graded.games.flatMap((g) => g.picks);
  console.log("games " + graded.games.length + ", picks " + p.length + ", hits " + p.filter((x) => x.td > 0).length + " -> " + args.out);
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { parseCsv, gameDay, buildGraded };

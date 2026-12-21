#!/usr/bin/env node
/* Grade the TD predictor picks against ESPN results and write the snapshot the Models page reads.
 * Usage: node nfl-predictor/build/grade-picks.cjs <picks.csv> [--visited <games.csv>] [--out models/data/nfl-td-picks.json]
 *        node nfl-predictor/build/grade-picks.cjs --from-sources   (downloads the published Sheet tabs listed in nfl-predictor/data/sources.json; used by the nfl-grade workflow)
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

/** A downloaded tab must look like the tab it claims to be, so an error page or empty file can never replace good data. */
function checkCsv(text, requiredHeaders, label) {
  const head = String(text).split(/\r?\n/, 1)[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const missing = requiredHeaders.filter((h) => !head.includes(h));
  if (missing.length) throw new Error(label + " does not look like the right sheet tab (missing column " + missing.join(", ") + ")");
  return text;
}

async function download(url, label) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(label + " download failed: HTTP " + res.status);
  return res.text();
}

async function main(argv) {
  const args = { out: "models/data/nfl-td-picks.json" };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") args.out = argv[++i];
    else if (argv[i] === "--visited") args.visited = argv[++i];
    else if (argv[i] === "--from-sources") args.fromSources = true;
    else pos.push(argv[i]);
  }
  const dataDir = path.join(__dirname, "..", "data");
  let picksText, visitedText = null;
  if (args.fromSources) {
    const src = JSON.parse(fs.readFileSync(path.join(dataDir, "sources.json"), "utf8"));
    if (!src.picks_csv) { console.log("sources.json has no picks_csv yet; nothing to grade."); return; }
    picksText = checkCsv(await download(src.picks_csv, "Picks tab"), ["game_id", "player_id", "picked"], "Picks tab");
    if (src.games_csv) visitedText = checkCsv(await download(src.games_csv, "Games tab"), ["game_id"], "Games tab");
  } else {
    if (!pos[0]) throw new Error("usage: grade-picks.cjs <picks.csv> [--visited games.csv] [--out file]  |  --from-sources");
    picksText = fs.readFileSync(pos[0], "utf8");
    if (args.visited) visitedText = fs.readFileSync(args.visited, "utf8");
  }
  const gj = JSON.parse(fs.readFileSync(path.join(dataDir, "games.json"), "utf8"));
  const games = Array.isArray(gj) ? gj : gj.games;
  const results = JSON.parse(fs.readFileSync(path.join(dataDir, "results.json"), "utf8"));
  const visited = visitedText ? new Set(parseCsv(visitedText).map((r) => String(r.game_id).replace(/\.0$/, "")).filter(Boolean)) : null;
  const graded = buildGraded(parseCsv(picksText), games, results, visited);
  const n = graded.games.flatMap((g) => g.picks).length;
  if (fs.existsSync(args.out)) {
    const prev = JSON.parse(fs.readFileSync(args.out, "utf8"));
    const prevN = (prev.games || []).flatMap((g) => g.picks).length;
    if (n < prevN) throw new Error("refusing to replace " + prevN + " picks with " + n + "; check the Sheet");
    // Keep the old graded_at when nothing changed, so the bot only commits real changes.
    const same = JSON.stringify(prev.games) === JSON.stringify(graded.games);
    if (same) { console.log("no changes (" + n + " picks)"); return; }
  }
  graded.source = "NFL TD Picks sheet";
  graded.graded_at = new Date().toISOString();
  fs.writeFileSync(args.out, JSON.stringify(graded) + "\n");
  const p = graded.games.flatMap((g) => g.picks);
  console.log("games " + graded.games.length + ", picks " + p.length + ", hits " + p.filter((x) => x.td > 0).length + " -> " + args.out);
}

if (require.main === module) main(process.argv.slice(2)).catch((e) => { console.error("grade-picks: " + e.message); process.exit(1); });
module.exports = { parseCsv, gameDay, buildGraded, checkCsv };

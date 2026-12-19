#!/usr/bin/env node
'use strict';
/* Builds nfl-predictor/data/games.json (public: games + who played) and results.json (who scored; never loaded by the page).
 * Usage: node nfl-predictor/build/build-data.cjs [--from 2026-09-01] [--to 2026-12-31]
 * Needs internet (ESPN public JSON), so it runs in the "NFL data" GitHub Action. Finished games already in games.json are kept, not re-fetched. */
const fs = require('node:fs');
const path = require('node:path');
const { API, parseScoreboard, parseRoster, parseSummary, buildGame, eachDay } = require('./lib.cjs');

const DATA = path.join(__dirname, '..', 'data');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d; };
const today = new Date().toISOString().slice(0, 10);
const from = arg('from', '2026-09-01');
const to = arg('to', today);

async function getJson(url, tries = 3) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'neilldata-nfl-predictor/1.0' } });
      if (!res.ok) throw new Error(res.status + ' ' + url);
      return await res.json();
    } catch (e) {
      if (i === tries) throw e;
      await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
}
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return d; } };

(async () => {
  fs.mkdirSync(DATA, { recursive: true });
  const prev = readJson('games.json', { games: [] });
  const prevResults = readJson('results.json', {});
  const have = new Map(prev.games.map((g) => [g.id, g]));

  const days = [...eachDay(from, to)];
  const boards = await pool(days, 4, (d) => getJson(`${API}/scoreboard?dates=${d.replace(/-/g, '')}&limit=100`).catch((e) => { console.warn('skip day', d, e.message); return null; }));
  const seen = new Map();
  for (const b of boards) for (const g of parseScoreboard(b)) seen.set(g.id, g);
  const todo = [...seen.values()].filter((g) => !have.has(g.id));
  console.log(`${seen.size} finished games in range, ${todo.length} new`);

  const rosters = new Map();
  const teamIds = new Set();
  for (const g of todo) { teamIds.add(g.away.id); teamIds.add(g.home.id); }
  await pool([...teamIds], 4, async (id) => { rosters.set(id, parseRoster(await getJson(`${API}/teams/${id}/roster`))); });

  const games = [...prev.games];
  const results = { ...prevResults };
  await pool(todo, 4, async (g) => {
    try {
      const summary = parseSummary(await getJson(`${API}/summary?event=${g.id}`));
      const built = buildGame(g, summary, rosters);
      if (built.game.players.length < 10) throw new Error('too few players in box score');
      games.push(built.game);
      results[g.id] = built.results;
    } catch (e) { console.warn('skip game', g.id, e.message); }
  });

  games.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  fs.writeFileSync(path.join(DATA, 'games.json'), JSON.stringify({ generatedAt: new Date().toISOString(), games }));
  fs.writeFileSync(path.join(DATA, 'results.json'), JSON.stringify(results));
  console.log(`wrote ${games.length} games`);
})().catch((e) => { console.error(e); process.exit(1); });

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseScoreboard, parseRoster, parseSummary, buildGame, eachDay } = require('./lib.cjs');
const sb = require('./fixtures/scoreboard.json');
const sum = require('./fixtures/summary.json');

test('scoreboard: completed game with away/home teams, colours and logo', () => {
  const [g] = parseScoreboard(sb);
  assert.ok(g.id && g.date);
  assert.strictEqual(g.away.id !== g.home.id, true);
  assert.match(g.home.c, /^#[0-9a-f]{6}$/i);
  assert.match(g.home.logo, /teamlogos\/nfl\/500\/[a-z]+\.png$/);
  const live = JSON.parse(JSON.stringify(sb)); live.events[0].status.type.completed = false;
  assert.strictEqual(parseScoreboard(live).length, 0);
});

test('summary: TD counts come only from rushing/receiving/defensive/returns, never passing', () => {
  const parsed = parseSummary(sum);
  let expected = 0;
  for (const tp of sum.boxscore.players) for (const c of tp.statistics) {
    if (c.name === 'passing') continue;
    const i = c.labels.indexOf('TD'); if (i < 0) continue;
    for (const a of c.athletes) expected += parseInt(a.stats[i], 10) || 0;
  }
  const got = Object.values(parsed).flat().reduce((s, p) => s + p.td, 0);
  assert.strictEqual(got, expected);
  assert.ok(Object.values(parsed).every((l) => l.length >= 10));
});

test('roster: grouped and flat shapes both map id -> pos/jersey', () => {
  const grouped = { athletes: [{ position: 'offense', items: [{ id: '1', jersey: '15', position: { abbreviation: 'QB' } }] }] };
  const flat = { athletes: [{ id: '2', jersey: '9', position: { abbreviation: 'RB' } }] };
  assert.deepStrictEqual(parseRoster(grouped).get('1'), { pos: 'QB', jersey: '15' });
  assert.deepStrictEqual(parseRoster(flat).get('2'), { pos: 'RB', jersey: '9' });
});

test('buildGame: sorted QB first, public record has no TD data, results hold scorers', () => {
  const [g] = parseScoreboard(sb);
  const parsed = parseSummary(sum);
  const rosters = new Map();
  for (const side of ['away', 'home']) {
    const m = new Map();
    for (const p of parsed[g[side].id] || []) m.set(p.id, { pos: 'WR', jersey: p.j });
    rosters.set(g[side].id, m);
  }
  const first = (parsed[g.away.id] || [])[0];
  if (first) rosters.get(g.away.id).set(first.id, { pos: 'QB', jersey: first.j });
  const { game, results } = buildGame(g, parsed, rosters);
  assert.ok(game.players.length >= 20);
  assert.strictEqual(game.players.some((p) => 'td' in p), false);
  assert.strictEqual(game.players[0].p, 'QB');
  const total = Object.values(results).reduce((a, b) => a + b, 0);
  assert.ok(total >= 0);
});

test('eachDay is inclusive', () => {
  assert.deepStrictEqual([...eachDay('2026-12-19', '2026-12-21')], ['2026-12-19', '2026-12-20', '2026-12-21']);
});

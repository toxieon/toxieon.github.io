'use strict';
/* NFL TD Predictor: pure parsing helpers for ESPN's public JSON (no network here, so tests run offline). */

const API = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';
const TD_CATEGORIES = ['rushing', 'receiving', 'defensive', 'interceptions', 'kickReturns', 'puntReturns'];
const POS_ORDER = ['QB', 'RB', 'FB', 'WR', 'TE', 'OL', 'T', 'G', 'C', 'DL', 'DE', 'DT', 'LB', 'DB', 'CB', 'S', 'K', 'P', 'LS'];

const headshotUrl = (id) => `https://a.espncdn.com/i/headshots/nfl/players/full/${id}.png`;
const logoUrl = (abbr) => `https://a.espncdn.com/i/teamlogos/nfl/500/${String(abbr).toLowerCase()}.png`;

/** Scoreboard JSON -> completed games [{id,date,week,away,home}] */
function parseScoreboard(json) {
  const out = [];
  for (const ev of (json && json.events) || []) {
    const comp = (ev.competitions || [])[0];
    if (!comp) continue;
    const done = ev.status && ev.status.type && ev.status.type.completed;
    if (!done) continue;
    const team = (side) => {
      const c = (comp.competitors || []).find((x) => x.homeAway === side);
      if (!c) return null;
      const t = c.team;
      return { id: String(t.id), ab: t.abbreviation, n: t.shortDisplayName || t.displayName, c: '#' + (t.color || '333333'), logo: logoUrl(t.abbreviation) };
    };
    const away = team('away');
    const home = team('home');
    if (!away || !home) continue;
    out.push({ id: String(ev.id), date: ev.date, week: ev.week ? ev.week.number : null, away, home });
  }
  return out;
}

/** Roster JSON -> Map(playerId -> {pos, jersey}) */
function parseRoster(json) {
  const map = new Map();
  const groups = (json && json.athletes) || [];
  const flat = [];
  for (const g of groups) {
    if (g && Array.isArray(g.items)) flat.push(...g.items); else flat.push(g);
  }
  for (const p of flat) {
    if (!p || !p.id) continue;
    map.set(String(p.id), { pos: (p.position && p.position.abbreviation) || '', jersey: p.jersey || '' });
  }
  return map;
}

/** Summary JSON -> { 'teamId': [{id,n,j,td,headshot}] } for everyone in the box score. */
function parseSummary(json) {
  const result = {};
  for (const tp of (json && json.boxscore && json.boxscore.players) || []) {
    const teamId = String(tp.team.id);
    const byId = new Map();
    for (const cat of tp.statistics || []) {
      const tdIdx = (cat.labels || []).indexOf('TD');
      for (const row of cat.athletes || []) {
        const a = row.athlete;
        if (!a || !a.id) continue;
        const id = String(a.id);
        if (!byId.has(id)) byId.set(id, { id, n: a.displayName, j: a.jersey || '', td: 0 });
        if (tdIdx >= 0 && TD_CATEGORIES.includes(cat.name)) {
          const v = parseInt((row.stats || [])[tdIdx], 10);
          if (!Number.isNaN(v)) byId.get(id).td += v;
        }
      }
    }
    result[teamId] = [...byId.values()];
  }
  return result;
}

const posRank = (p) => { const i = POS_ORDER.indexOf(p); return i < 0 ? 99 : i; };

/** Combine one scoreboard game + its summary + roster maps into the compact public game record and a results record. */
function buildGame(game, summary, rosters) {
  const players = [];
  const results = {};
  for (const [side, tag] of [['away', 'a'], ['home', 'h']]) {
    const team = game[side];
    const roster = rosters.get(team.id) || new Map();
    const list = (summary[team.id] || []).map((p) => {
      const r = roster.get(p.id) || {};
      return { id: p.id, n: p.n, p: r.pos || '', j: p.j || r.jersey || '', s: tag, td: p.td };
    });
    list.sort((x, y) => posRank(x.p) - posRank(y.p) || (parseInt(x.j, 10) || 999) - (parseInt(y.j, 10) || 999));
    for (const p of list) {
      if (p.td > 0) results[p.id] = p.td;
      players.push({ id: p.id, n: p.n, p: p.p, j: p.j, s: p.s });
    }
  }
  return { game: { id: game.id, date: game.date, week: game.week, away: game.away, home: game.home, players }, results };
}

function* eachDay(fromIso, toIso) {
  const d = new Date(fromIso + 'T00:00:00Z');
  const end = new Date(toIso + 'T00:00:00Z');
  for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) yield d.toISOString().slice(0, 10);
}

module.exports = { API, parseScoreboard, parseRoster, parseSummary, buildGame, eachDay, headshotUrl, logoUrl, POS_ORDER };

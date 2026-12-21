/* NFL anytime-TD picks: totals, per-day and per-position stats from the graded snapshot (data/nfl-td-picks.json). No DOM. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NDModelsNflTd = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const POS_ORDER = ["QB", "RB", "FB", "WR", "TE"];
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const round2 = (n) => Math.round(n * 100) / 100;

  function adaptPayload(payload) {
    const games = payload && Array.isArray(payload.games) ? payload.games : [];
    return games
      .filter((g) => g && g.id && g.day)
      .map((g) => ({
        id: String(g.id),
        day: String(g.day),
        kickoff: String(g.kickoff || ""),
        week: Number(g.week) || null,
        away: g.away || {},
        home: g.home || {},
        graded: g.graded !== false,
        picks: (Array.isArray(g.picks) ? g.picks : []).map((p) => ({
          id: String(p.id),
          n: String(p.n || ""),
          p: String(p.p || ""),
          j: String(p.j || ""),
          t: String(p.t || ""),
          td: p.td == null ? null : Number(p.td) || 0,
          base: Number.isFinite(Number(p.base)) && p.base != null ? Number(p.base) : null,
        })),
        scorers: Array.isArray(g.scorers) ? g.scorers : [],
      }));
  }

  /** A pick is a hit when the player scored at least one (non-passing) TD; ungraded picks are pending. */
  function pickOutcome(p) {
    if (p.td == null) return "pending";
    return p.td > 0 ? "hit" : "miss";
  }

  function tally(picks) {
    let hits = 0, misses = 0, pending = 0, expected = 0, expectedN = 0;
    for (const p of picks) {
      const o = pickOutcome(p);
      if (o === "hit") hits++;
      else if (o === "miss") misses++;
      else pending++;
      if (o !== "pending" && p.base != null) {
        expected += p.base;
        expectedN++;
      }
    }
    const graded = hits + misses;
    return {
      picks: picks.length,
      hits,
      misses,
      pending,
      net: hits - misses,
      strike_pct: pct(hits, graded),
      expected_hits: round2(expected),
      expected_pct: expectedN ? Math.round((expected / expectedN) * 1000) / 10 : null,
      edge_hits: expectedN ? round2(hits - expected) : null,
    };
  }

  function computeTotals(games) {
    const all = games.flatMap((g) => g.picks);
    const t = tally(all);
    const picked = games.filter((g) => g.picks.length);
    const gradedPicked = picked.filter((g) => g.picks.some((p) => p.td != null));
    t.games_seen = games.length;
    t.games_picked = picked.length;
    t.games_skipped = games.length - picked.length;
    t.games_with_hit = gradedPicked.filter((g) => g.picks.some((p) => p.td > 0)).length;
    t.game_hit_pct = pct(t.games_with_hit, gradedPicked.length);
    t.picks_per_game = picked.length ? round2(all.length / picked.length) : null;
    t.multi_td = all.filter((p) => p.td >= 2).length;
    const one = picked.filter((g) => g.picks.length === 1).flatMap((g) => g.picks);
    const many = picked.filter((g) => g.picks.length > 1).flatMap((g) => g.picks);
    t.single_pick = tally(one);
    t.multi_pick = tally(many);
    return t;
  }

  /** One row per US game day that has at least one game he went through. */
  function byDay(games) {
    const map = new Map();
    for (const g of games) {
      if (!map.has(g.day)) map.set(g.day, { date: g.day, games: [] });
      map.get(g.day).games.push(g);
    }
    return [...map.values()]
      .map((d) => {
        const t = tally(d.games.flatMap((g) => g.picks));
        return Object.assign(t, { date: d.date, games: d.games, games_picked: d.games.filter((g) => g.picks.length).length });
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function byPosition(games) {
    const map = new Map();
    for (const p of games.flatMap((g) => g.picks)) {
      const k = p.p || "Other";
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(p);
    }
    const rank = (k) => (POS_ORDER.indexOf(k) < 0 ? 99 : POS_ORDER.indexOf(k));
    return [...map.entries()]
      .map(([pos, picks]) => Object.assign(tally(picks), { pos }))
      .sort((a, b) => rank(a.pos) - rank(b.pos) || b.picks - a.picks);
  }

  function byWeek(games) {
    const map = new Map();
    for (const g of games) {
      const k = g.week || 0;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(...g.picks);
    }
    return [...map.entries()].map(([week, picks]) => Object.assign(tally(picks), { week })).sort((a, b) => a.week - b.week);
  }

  /** Best and worst day by net (hits minus misses); ties go to the earlier day. */
  function bestWorst(days) {
    const scored = days.filter((d) => d.hits + d.misses > 0);
    if (!scored.length) return { best: null, worst: null };
    let best = scored[0], worst = scored[0];
    for (const d of scored) {
      if (d.net > best.net) best = d;
      if (d.net < worst.net) worst = d;
    }
    return { best, worst };
  }

  function dayTone(day) {
    if (!day || !day.picks) return "bp-none";
    if (day.hits + day.misses === 0) return day.pending ? "bp-pending" : "bp-void";
    if (day.net > 0) return "bp-won";
    if (day.net < 0) return "bp-lost";
    return "bp-void";
  }

  function dataRange(days) {
    if (!days.length) return { from: "", to: "" };
    return { from: days[0].date, to: days[days.length - 1].date };
  }

  return { adaptPayload, pickOutcome, tally, computeTotals, byDay, byPosition, byWeek, bestWorst, dayTone, dataRange };
});

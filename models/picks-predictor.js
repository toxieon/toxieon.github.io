/* Picks Predictor vs HorsePicks AI: adapter for GET /api/model-stats/picks-predictor.
 * Pure functions only; UI lives in app.js. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NDModelsPicksPredictor = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const PP_LABEL = "Picks Predictor";
  const HPAI_LABEL = "HorsePicks AI";
  const WINNER_LABELS = Object.freeze({
    picks_predictor: PP_LABEL,
    external_connector: HPAI_LABEL,
    both: "Both",
    neither: "Neither",
  });

  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function text(v) {
    return String(v == null ? "" : v).trim();
  }

  function pctFromRate(v) {
    const n = num(v);
    if (n == null) return null;
    if (Math.abs(n) <= 1) return round2(n * 100);
    return round2(n);
  }

  function isWarming(payload) {
    return !!(payload && typeof payload === "object" && payload.warming === true);
  }

  function normaliseSummary(raw) {
    if (!raw || typeof raw !== "object") {
      return { bets: 0, staked: 0, wins: 0, pending: 0, scratched: 0, strike_pct: null, net_units: 0, roi_pct: null };
    }
    const bets = num(raw.bets) || 0;
    const staked = num(raw.staked);
    const stakedN = staked != null ? staked : bets;
    const wins = num(raw.wins) || 0;
    return {
      bets,
      staked: stakedN,
      wins,
      pending: num(raw.pending) || 0,
      scratched: num(raw.scratched) || 0,
      strike_pct: raw.strike_rate != null ? pctFromRate(raw.strike_rate) : pctFromRate(raw.strike_pct),
      net_units: round2(num(raw.net_units) || 0),
      roi_pct: raw.roi != null ? pctFromRate(raw.roi) : pctFromRate(raw.roi_pct),
    };
  }

  function normaliseDaily(list) {
    const out = [];
    for (const raw of list || []) {
      if (!raw || typeof raw !== "object") continue;
      const date = text(raw.date).slice(0, 10);
      if (!ISO.test(date)) continue;
      out.push({
        date,
        bets: num(raw.bets) || 0,
        wins: num(raw.wins) || 0,
        net_units: round2(num(raw.net_units) || 0),
        cumulative_units: num(raw.cumulative_units),
      });
    }
    out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return out;
  }

  function normalisePick(raw) {
    if (!raw || typeof raw !== "object") return null;
    const date = text(raw.date).slice(0, 10);
    const track = text(raw.track);
    const runner = text(raw.runner);
    if (!ISO.test(date) || !track || !runner) return null;
    const raceNo = num(raw.race_no);
    const result = text(raw.result) || "Pending";
    const units = num(raw.units);
    return {
      date,
      event_id: text(raw.event_id),
      track,
      race_no: raceNo,
      race_start: text(raw.race_start),
      runner,
      runner_id: text(raw.runner_id),
      price: num(raw.price),
      stance: text(raw.stance).toLowerCase(),
      stance_label: text(raw.stance_label) || (text(raw.stance) === "agree" ? "Agree" : text(raw.stance) === "disagree" ? "Disagree" : ""),
      finish: num(raw.finish),
      result,
      units: result === "Pending" ? null : units,
    };
  }

  function normaliseHpPick(raw) {
    const p = normalisePick(raw);
    if (!p) return null;
    delete p.stance;
    delete p.stance_label;
    return p;
  }

  function normaliseH2hSide(raw) {
    if (!raw || typeof raw !== "object") return null;
    const runner = text(raw.runner);
    if (!runner) return null;
    const result = text(raw.result) || "Pending";
    return {
      runner,
      price: num(raw.price),
      stance_label: text(raw.stance_label),
      result,
      units: result === "Pending" ? null : num(raw.units),
    };
  }

  function normaliseH2hRace(raw) {
    if (!raw || typeof raw !== "object") return null;
    const date = text(raw.date).slice(0, 10);
    const track = text(raw.track);
    if (!ISO.test(date) || !track) return null;
    const pp = normaliseH2hSide(raw.picks_predictor);
    const hp = normaliseH2hSide(raw.external_connector);
    if (!pp && !hp) return null;
    const winner = text(raw.winner).toLowerCase();
    return {
      date,
      event_id: text(raw.event_id),
      track,
      race_no: num(raw.race_no),
      race_start: text(raw.race_start),
      winner: WINNER_LABELS[winner] ? winner : winner || "",
      winner_label: WINNER_LABELS[winner] || (winner ? winner : ""),
      picks_predictor: pp,
      external_connector: hp,
    };
  }

  function normaliseBlock(raw, pickFn) {
    const block = raw && typeof raw === "object" ? raw : {};
    const picks = [];
    for (const p of block.picks || []) {
      const n = pickFn(p);
      if (n) picks.push(n);
    }
    picks.sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.track !== b.track) return a.track < b.track ? -1 : 1;
      return (a.race_no || 0) - (b.race_no || 0);
    });
    const byStance = block.by_stance && typeof block.by_stance === "object" ? block.by_stance : {};
    return {
      picks,
      summary: normaliseSummary(block.summary),
      by_stance: {
        agree: normaliseSummary(byStance.agree),
        disagree: normaliseSummary(byStance.disagree),
      },
      daily: normaliseDaily(block.daily),
    };
  }

  /**
   * Adapter for GET /api/model-stats/picks-predictor (TipBot 0.117.0).
   * external_connector in JSON = HorsePicks AI in the UI.
   */
  function adaptPicksPredictorPayload(payload) {
    const data = payload && typeof payload === "object" ? payload : {};
    let range = { from: "", to: "" };
    if (data.range && typeof data.range === "object") {
      const from = text(data.range.from);
      const to = text(data.range.to).slice(0, 10);
      range = { from: from === "all" ? "all" : from.slice(0, 10), to: ISO.test(to) ? to : "" };
    }
    const h2hRaw = data.head_to_head && typeof data.head_to_head === "object" ? data.head_to_head : {};
    const h2hSummary = h2hRaw.summary && typeof h2hRaw.summary === "object" ? h2hRaw.summary : {};
    const races = [];
    for (const r of h2hRaw.races || []) {
      const n = normaliseH2hRace(r);
      if (n) races.push(n);
    }
    return {
      ok: data.ok === undefined ? true : !!data.ok,
      warming: isWarming(data),
      range,
      picks_predictor: normaliseBlock(data.picks_predictor, normalisePick),
      horsepicks_ai: normaliseBlock(data.external_connector, normaliseHpPick),
      head_to_head: {
        summary: {
          races: num(h2hSummary.races) || races.length,
          picks_predictor_wins: num(h2hSummary.picks_predictor_wins) || 0,
          external_connector_wins: num(h2hSummary.external_connector_wins) || 0,
          both_won: num(h2hSummary.both_won) || 0,
          neither_won: num(h2hSummary.neither_won) || 0,
          picks_predictor_units: round2(num(h2hSummary.picks_predictor_units) || 0),
          external_connector_units: round2(num(h2hSummary.external_connector_units) || 0),
        },
        races,
      },
    };
  }

  /** Merge PP and HPAI daily rows for the comparison table. */
  function mergeDailyRows(ppDaily, hpDaily) {
    const map = new Map();
    for (const d of ppDaily || []) map.set(d.date, { date: d.date, pp: d, hp: null });
    for (const d of hpDaily || []) {
      const row = map.get(d.date) || { date: d.date, pp: null, hp: null };
      row.hp = d;
      map.set(d.date, row);
    }
    return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  function addIso(iso, delta) {
    const p = String(iso).split("-").map(Number);
    const t = Date.UTC(p[0], p[1] - 1, p[2] + delta);
    const d = new Date(t);
    return (
      d.getUTCFullYear() +
      "-" +
      String(d.getUTCMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getUTCDate()).padStart(2, "0")
    );
  }

  /** Deterministic demo payload for localhost ?demo=1 (made-up names only). */
  function demoPicksPredictor(from, to) {
    const today = to && ISO.test(String(to).slice(0, 10)) ? String(to).slice(0, 10) : "2026-12-25";
    let start = from === "all" || !from ? "2026-12-15" : String(from).slice(0, 10);
    if (!ISO.test(start)) start = "2026-12-15";
    const ppDaily = [];
    const hpDaily = [];
    let cumPp = 0;
    let cumHp = 0;
    const ppPicks = [];
    const hpPicks = [];
    const h2hRaces = [];
    let ppWins = 0;
    let hpWins = 0;
    let h2hPp = 0;
    let h2hHp = 0;
    for (let i = 0; i < 11; i++) {
      const date = addIso(start, i);
      if (date > today) break;
      const raceNo = 2 + (i % 5);
      const netPp = i % 3 === 0 ? 2 : i % 3 === 1 ? -1 : 0;
      const netHp = i % 4 === 0 ? 3 : i % 5 === 0 ? 0 : -1;
      const winsPp = netPp > 0 ? 1 : 0;
      const winsHp = netHp > 0 ? 1 : 0;
      if (netPp > 0) ppWins++;
      cumPp = round2(cumPp + netPp);
      cumHp = round2(cumHp + netHp);
      ppDaily.push({ date, bets: 1, wins: winsPp, net_units: netPp, cumulative_units: cumPp });
      hpDaily.push({ date, bets: 1, wins: winsHp, net_units: netHp, cumulative_units: cumHp });
      const stance = i % 2 === 0 ? "agree" : "disagree";
      const ppResult = netPp > 0 ? "Won" : netPp < 0 ? "Lost" : "Scratched";
      const hpResult = netHp > 0 ? "Won" : netHp < 0 ? "Lost" : "Pending";
      ppPicks.push({
        date,
        event_id: "demo-pp-" + date + "-" + raceNo,
        track: "Flemington",
        race_no: raceNo,
        runner: "Demo Runner " + String.fromCharCode(65 + (i % 5)),
        price: 2.5 + i * 0.2,
        stance,
        stance_label: stance === "agree" ? "Agree" : "Disagree",
        finish: ppResult === "Won" ? 1 : 4,
        result: ppResult,
        units: ppResult === "Pending" ? null : netPp,
      });
      hpPicks.push({
        date,
        event_id: "demo-hp-" + date + "-" + raceNo,
        track: "Flemington",
        race_no: raceNo,
        runner: "HPAI Pick " + (i + 1),
        price: 3 + i * 0.15,
        finish: hpResult === "Won" ? 1 : 3,
        result: hpResult,
        units: hpResult === "Pending" ? null : netHp,
      });
      if (i < 6) {
        const winner =
          netPp > 0 && netHp <= 0 ? "picks_predictor" : netHp > 0 && netPp <= 0 ? "external_connector" : netPp > 0 && netHp > 0 ? "both" : "neither";
        if (winner === "picks_predictor") h2hPp++;
        if (winner === "external_connector") h2hHp++;
        h2hRaces.push({
          date,
          track: "Flemington",
          race_no: raceNo,
          winner,
          picks_predictor: {
            runner: ppPicks[ppPicks.length - 1].runner,
            price: ppPicks[ppPicks.length - 1].price,
            stance_label: ppPicks[ppPicks.length - 1].stance_label,
            result: ppResult,
            units: ppResult === "Pending" ? null : netPp,
          },
          external_connector: {
            runner: hpPicks[hpPicks.length - 1].runner,
            price: hpPicks[hpPicks.length - 1].price,
            result: hpResult,
            units: hpResult === "Pending" ? null : netHp,
          },
        });
      }
    }
    const bets = ppPicks.length;
    const hpBets = hpPicks.filter((p) => p.result !== "Pending").length;
    const summaryPp = {
      bets,
      staked: bets - 1,
      wins: ppWins,
      pending: 0,
      scratched: 1,
      strike_rate: bets > 1 ? ppWins / (bets - 1) : 0,
      net_units: cumPp,
      roi: bets > 1 ? cumPp / (bets - 1) : 0,
    };
    const summaryHp = {
      bets: hpPicks.length,
      staked: hpBets,
      wins: hpPicks.filter((p) => p.result === "Won").length,
      pending: hpPicks.filter((p) => p.result === "Pending").length,
      scratched: 0,
      strike_rate: hpBets ? hpPicks.filter((p) => p.result === "Won").length / hpBets : 0,
      net_units: cumHp,
      roi: hpBets ? cumHp / hpBets : 0,
    };
    return {
      ok: true,
      range: { from: start, to: today },
      picks_predictor: {
        picks: ppPicks,
        summary: summaryPp,
        by_stance: {
          agree: { bets: Math.ceil(bets / 2), staked: Math.ceil(bets / 2), wins: Math.ceil(ppWins / 2), strike_rate: 0.4, net_units: round2(cumPp * 0.6), roi: 0.1 },
          disagree: { bets: Math.floor(bets / 2), staked: Math.floor(bets / 2), wins: Math.floor(ppWins / 2), strike_rate: 0.25, net_units: round2(cumPp * 0.4), roi: -0.05 },
        },
        daily: ppDaily,
      },
      external_connector: {
        picks: hpPicks,
        summary: summaryHp,
        daily: hpDaily,
      },
      head_to_head: {
        summary: {
          races: h2hRaces.length,
          picks_predictor_wins: h2hPp,
          external_connector_wins: h2hHp,
          both_won: 1,
          neither_won: 0,
          picks_predictor_units: round2(h2hRaces.reduce((s, r) => s + (num(r.picks_predictor.units) || 0), 0)),
          external_connector_units: round2(h2hRaces.reduce((s, r) => s + (num(r.external_connector.units) || 0), 0)),
        },
        races: h2hRaces,
      },
    };
  }

  return {
    PP_LABEL,
    HPAI_LABEL,
    WINNER_LABELS,
    adaptPicksPredictorPayload,
    mergeDailyRows,
    demoPicksPredictor,
    isWarming,
    normaliseSummary,
  };
});
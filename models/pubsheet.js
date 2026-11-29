/* Pub sheet daily units: payload adapter and totals for GET /api/model-stats/pubsheet-picks.
 * Same shape as hybrid-picks, plus warming, place rows, and void results from TipBot 0.108.1. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NDModelsPubsheet = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  /* Husker emits won, lost, pending, scratched, abandoned, and void (no place market). */
  const RESULTS = {
    won: "won", win: "won", winner: "won", w: "won",
    lost: "lost", loss: "lost", lose: "lost", l: "lost", unplaced: "lost",
    pending: "pending", open: "pending",
    scratched: "scratched", scratch: "scratched",
    abandoned: "abandoned", "called off": "abandoned", "no race": "abandoned",
    void: "void", "no place market": "void",
  };
  const VOIDS = { scratched: true, abandoned: true, void: true };

  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function resultCode(raw) {
    if (raw === null || raw === undefined || raw === "") return "pending";
    const key = String(raw).trim().toLowerCase();
    return RESULTS[key] || "pending";
  }

  function isVoid(result) {
    return !!VOIDS[result];
  }

  function isWarming(payload) {
    return !!(payload && typeof payload === "object" && payload.warming === true);
  }

  function dayList(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];
    for (const k of ["days", "pubsheet_picks", "pub_sheet_picks", "pub_sheet", "data"]) {
      if (Array.isArray(payload[k])) return payload[k];
    }
    return [];
  }

  function isOmitted(row) {
    return !!(row && row.omitted === true);
  }

  function normalisePick(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (isOmitted(raw)) return null;
    const horse = String(raw.horse || raw.runner_name || raw.name || "").trim();
    if (!horse) return null;
    const stage = raw.price_stage != null ? raw.price_stage : raw.stage;
    const betType = raw.bet_type != null ? String(raw.bet_type) : "";
    const pick = {
      horse,
      track: String(raw.track || "").trim(),
      race_no: num(raw.race_no != null ? raw.race_no : raw.race_number),
      price: num(raw.price != null ? raw.price : raw.odds),
      price_stage: stage ? String(stage) : "",
      stake_units: num(raw.stake_units),
      result: resultCode(raw.result),
      pl_units: num(raw.pl_units != null ? raw.pl_units : raw.pl),
    };
    if (betType) pick.bet_type = betType;
    if (raw.added === true) pick.added = true;
    return pick;
  }

  function enrichDay(day) {
    let wins = 0, losses = 0, pending = 0, voids = 0, pl = 0, staked = 0;
    const picks = Array.isArray(day && day.picks) ? day.picks : [];
    for (const p of picks) {
      if (p.result === "pending") pending++;
      else if (isVoid(p.result)) voids++;
      else if (p.result === "won" || p.result === "lost") {
        if (p.result === "won") wins++;
        else losses++;
        if (Number.isFinite(p.pl_units)) pl += p.pl_units;
        staked += Number.isFinite(p.stake_units) && p.stake_units > 0 ? p.stake_units : 1;
      }
    }
    return {
      date: day.date,
      picks,
      wins,
      losses,
      pending,
      voids,
      scratched: voids,
      pl_units: round2(pl),
      staked_units: round2(staked),
    };
  }

  function normaliseDay(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (isOmitted(raw)) return null;
    const date = String(raw.date || raw.day || "").slice(0, 10);
    if (!ISO.test(date)) return null;
    const list = Array.isArray(raw.picks) ? raw.picks : [];
    const picks = [];
    for (const p of list) {
      const n = normalisePick(p);
      if (n) picks.push(n);
    }
    if (!picks.length) return null;
    return enrichDay({ date, picks });
  }

  /**
   * Adapter for GET /api/model-stats/pubsheet-picks (TipBot 0.108.1).
   * Contracted shape: {ok, range:{from,to}, days:[{date, picks:[{horse,track,race_no,price,price_stage,stake_units,result,pl_units}]}]}
   * Also accepts pubsheet_picks / pub_sheet_picks / pub_sheet / data, or a bare array.
   * Place close-calls keep bet_type and price_stage "place". Voids stay scratched / abandoned / void.
   */
  function adaptPubsheetPayload(payload) {
    const byDate = new Map();
    for (const raw of dayList(payload)) {
      const d = normaliseDay(raw);
      if (d) byDate.set(d.date, d);
    }
    const days = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    let range = null;
    if (payload && typeof payload === "object" && payload.range && typeof payload.range === "object") {
      const from = String(payload.range.from || "").slice(0, 10);
      const to = String(payload.range.to || "").slice(0, 10);
      range = {
        from: ISO.test(from) ? from : "",
        to: ISO.test(to) ? to : "",
      };
    }
    return {
      ok: !payload || typeof payload !== "object" || payload.ok === undefined ? true : !!payload.ok,
      warming: isWarming(payload),
      range,
      days,
    };
  }

  /**
   * All published picks (win and place). Voids and pending are excluded from W-L, n, staked and ROI.
   * n is settled W+L. Staked is 1u per settled pick (or stake_units when provided), so staked === n at flat 1u.
   * ROI % = net units / units staked × 100.
   */
  function computePubsheetTotals(days) {
    let wins = 0, losses = 0, net = 0, staked = 0, pending = 0, voids = 0;
    for (const day of days || []) {
      if (!day) continue;
      wins += day.wins || 0;
      losses += day.losses || 0;
      pending += day.pending || 0;
      voids += day.voids || 0;
      if (Number.isFinite(day.pl_units)) net += day.pl_units;
      if (Number.isFinite(day.staked_units)) staked += day.staked_units;
    }
    const n = wins + losses;
    return {
      wins,
      losses,
      n,
      net_units: round2(net),
      staked_units: round2(staked),
      roi_pct: staked > 0 ? round2((net / staked) * 100) : null,
      pending,
      voids,
      scratched: voids,
    };
  }

  /** Day cell tone: settled P/L first, then pending, then voids (scratched / abandoned / no place market). */
  function dayTone(day) {
    if (!day || !(day.picks && day.picks.length)) return "bp-none";
    if ((day.wins || 0) + (day.losses || 0) > 0) {
      if (day.pl_units > 0) return "bp-won";
      if (day.pl_units < 0) return "bp-lost";
      return "bp-void";
    }
    if (day.pending > 0) return "bp-pending";
    return "bp-void";
  }

  function dataRange(days, fallbackTo) {
    const withPicks = (days || []).filter((d) => d && d.picks && d.picks.length);
    if (!withPicks.length) {
      const to = ISO.test(String(fallbackTo || "")) ? fallbackTo : "";
      return { from: to, to: to };
    }
    return { from: withPicks[0].date, to: withPicks[withPicks.length - 1].date };
  }

  /** 'tip' → 'tip price'; 'place' (or bet_type place) stays 'place'. */
  function stageLabel(stage, betType) {
    const raw = String(stage == null ? "" : stage).trim();
    if (/^place$/i.test(raw) || String(betType || "").toLowerCase() === "place") return "place";
    if (/^tip$/i.test(raw)) return "tip price";
    return raw;
  }

  /** Synthetic days for localhost ?demo=1 only. Obviously fake names. Not live betting data. */
  function demoPubsheetPicks(from, to) {
    const horses = ["Pub Demo Colt", "Sheet Sample", "Mock Maiden", "Fixture Filly", "Practice Pacer"];
    const tracks = ["Demo Meadows", "Sample Downs", "Fixture Park"];
    const results = ["won", "lost", "won", "lost", "scratched", "won", "pending", "abandoned", "void"];
    const days = [];
    let t = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
    const end = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
    for (let i = 0; t <= end && i < 400; i++, t += 86400000) {
      if (i % 6 === 4) continue;
      const date = new Date(t).toISOString().slice(0, 10);
      const count = 2 + (i % 3);
      const picks = [];
      for (let j = 0; j < count; j++) {
        const res = t === end && j === 0 ? "pending" : results[(i + j) % results.length];
        const place = (i + j) % 7 === 3;
        const price = place ? [1.5, 1.8, 2.1][(i + j) % 3] : [1.7, 2.4, 3.2, 1.9, 2.8][(i + j) % 5];
        const pick = {
          horse: horses[(i + j) % horses.length],
          track: tracks[(i + j) % tracks.length],
          race_no: 1 + ((i + j) % 8),
          price,
          price_stage: place ? "place" : "tip",
          stake_units: 1,
          result: res,
          pl_units: res === "won" ? round2(price - 1) : res === "lost" ? -1 : res === "pending" ? null : 0,
        };
        if (place) pick.bet_type = "place";
        picks.push(pick);
      }
      days.push({ date, picks });
    }
    return { ok: true, range: { from, to }, days };
  }

  return {
    resultCode,
    isVoid,
    isWarming,
    adaptPubsheetPayload,
    computePubsheetTotals,
    demoPubsheetPicks,
    dayTone,
    dataRange,
    stageLabel,
    round2,
  };
});

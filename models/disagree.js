/* Disagree (vs HorsePicks) series: payload adapter and totals for GET /api/model-stats/disagree-picks.
 * On races HorsePicks AI tipped where our With-price rank-1 is a different horse, the pick is our rank-1 runner,
 * win, flat 1u, with place as a second leg. Same envelope as hybrid-picks and pubsheet-picks.
 * Pure functions only. Read only the new endpoint: nothing here is computed from other series. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NDModelsDisagree = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  /* Contracted results are won, lost, scratched, pending. The extra spellings keep a shape change from blanking the tab. */
  const RESULTS = {
    won: "won", win: "won", winner: "won", w: "won",
    lost: "lost", loss: "lost", lose: "lost", l: "lost", unplaced: "lost",
    pending: "pending", open: "pending",
    scratched: "scratched", scratch: "scratched", abandoned: "scratched", void: "void",
    "called off": "scratched", "no race": "scratched",
  };
  /* A runner silk is only ever shown from an https URL (or an inline svg image in demo data); anything else is dropped. */
  const SILK_OK = /^(https:\/\/[^\s"'<>]+|data:image\/svg\+xml[^\s"'<>]*)$/i;
  const SOURCES = { tote: "tote", fixed_close: "fixed_close" };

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
    return RESULTS[String(raw).trim().toLowerCase()] || "pending";
  }

  /** Scratched and void (TipBot's no-result code) are both voids: no bet, excluded from every count. */
  function isVoid(result) {
    return result === "scratched" || result === "void";
  }

  function isWarming(payload) {
    return !!(payload && typeof payload === "object" && payload.warming === true);
  }

  function bool(v) {
    if (v === true || v === 1 || v === "1" || v === "true") return true;
    if (v === false || v === 0 || v === "0" || v === "false") return false;
    return null;
  }

  function silk(v) {
    const s = typeof v === "string" ? v.trim() : "";
    return SILK_OK.test(s) ? s : "";
  }

  function text(v) {
    return String(v == null ? "" : v).trim();
  }

  function dayList(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];
    for (const k of ["days", "disagree_picks", "picks_by_day", "data"]) {
      if (Array.isArray(payload[k])) return payload[k];
    }
    return [];
  }

  function normaliseHp(raw) {
    if (!raw || typeof raw !== "object") return null;
    const horse = text(raw.horse || raw.name);
    if (!horse) return null;
    const result = resultCode(raw.result);
    return {
      horse,
      runner_number: num(raw.runner_number),
      price: num(raw.price),
      result,
      pl_units: result === "pending" ? null : num(raw.pl_units != null ? raw.pl_units : raw.pl),
      silk_url: silk(raw.silk_url),
    };
  }

  function normaliseFavourite(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = text(raw.name || raw.horse);
    if (!name) return null;
    return { name, price: num(raw.price) };
  }

  /** The horse that actually won. Optional: null when the server sends no winner (pending, void, no result), no horse name, or a wrong shape. */
  function normaliseWinner(raw) {
    if (!raw || typeof raw !== "object") return null;
    const horse = text(raw.horse || raw.name);
    if (!horse) return null;
    const src = text(raw.win_source).toLowerCase();
    return {
      horse,
      runner_number: num(raw.runner_number),
      silk_url: silk(raw.silk_url),
      win_price: num(raw.win_price),
      win_source: SOURCES[src] || "",
      place_price: num(raw.place_price),
      dead_heat: raw.dead_heat === true || raw.dead_heat === 1 || raw.dead_heat === "1",
    };
  }

  /** Whose horse won: "ours", "hp", "both" (same name on both, never expected) or "other". Null when there is no winner. Names are compared case-insensitively. */
  function winnerSide(pick) {
    const w = pick && pick.winner;
    if (!w) return null;
    const same = (n) => !!n && n.toLowerCase() === w.horse.toLowerCase();
    const ours = pick.result === "won" || same(pick.horse);
    const theirs = !!pick.hp && (pick.hp.result === "won" || same(pick.hp.horse));
    if (ours && theirs) return "both";
    if (ours) return "ours";
    if (theirs) return "hp";
    return "other";
  }

  function normalisePick(raw) {
    if (!raw || typeof raw !== "object") return null;
    const horse = text(raw.horse || raw.runner_name || raw.name);
    if (!horse) return null;
    const result = resultCode(raw.result);
    const src = text(raw.place_source).toLowerCase();
    const pick = {
      horse,
      track: text(raw.track),
      race_no: num(raw.race_no != null ? raw.race_no : raw.race_number),
      runner_number: num(raw.runner_number),
      price: num(raw.price != null ? raw.price : raw.odds),
      price_stage: text(raw.price_stage != null ? raw.price_stage : raw.stage),
      p_win: num(raw.p_win),
      stake_units: num(raw.stake_units),
      bet_type: text(raw.bet_type),
      result,
      /* A race that has not run has no P/L, whatever the server sends. */
      pl_units: result === "pending" ? null : num(raw.pl_units != null ? raw.pl_units : raw.pl),
      finish: num(raw.finish),
      placed: bool(raw.placed),
      place_price: num(raw.place_price),
      place_source: SOURCES[src] || "",
      starters: num(raw.starters),
      positions_paid: num(raw.positions_paid),
      place_pl_units: result === "pending" ? null : num(raw.place_pl_units),
      silk_url: silk(raw.silk_url),
      hp: normaliseHp(raw.hp),
      winner: normaliseWinner(raw.winner),
      favourite: normaliseFavourite(raw.favourite),
      neither_fav: raw.neither_fav === true || raw.neither_fav === 1 || raw.neither_fav === "1",
      jump_time: text(raw.jump_time != null ? raw.jump_time : raw.jump_at),
      distance_m: num(raw.distance_m != null ? raw.distance_m : raw.distance),
    };
    return pick;
  }

  function enrichDay(date, picks) {
    let wins = 0, losses = 0, pending = 0, voids = 0, pl = 0, staked = 0;
    for (const p of picks) {
      if (p.result === "pending") pending++;
      else if (isVoid(p.result)) voids++;
      else {
        if (p.result === "won") wins++;
        else losses++;
        if (Number.isFinite(p.pl_units)) pl += p.pl_units;
        staked += Number.isFinite(p.stake_units) && p.stake_units > 0 ? p.stake_units : 1;
      }
    }
    return {
      date,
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
    const date = text(raw.date || raw.day).slice(0, 10);
    if (!ISO.test(date)) return null;
    const picks = [];
    for (const p of Array.isArray(raw.picks) ? raw.picks : []) {
      const n = normalisePick(p);
      if (n) picks.push(n);
    }
    if (!picks.length) return null; // a day with no pick is omitted, never a loss
    return enrichDay(date, picks);
  }

  /**
   * Adapter for GET /api/model-stats/disagree-picks.
   * Contract: {ok, range:{from,to}, days:[{date, picks:[{horse, track, race_no, price, price_stage, p_win, stake_units,
   *   bet_type, result, pl_units, finish, placed, place_price, place_source, starters, positions_paid, place_pl_units,
   *   silk_url, runner_number, hp:{horse, price, result, pl_units, silk_url, runner_number}, favourite:{name, price}, neither_fav}]}]}.
   * Never throws on a wrong shape: unknown input gives an empty series.
   */
  function adaptDisagreePayload(payload) {
    const byDate = new Map();
    for (const raw of dayList(payload)) {
      const d = normaliseDay(raw);
      if (!d) continue;
      if (byDate.has(d.date)) {
        const prior = byDate.get(d.date);
        byDate.set(d.date, enrichDay(d.date, prior.picks.concat(d.picks)));
      } else byDate.set(d.date, d);
    }
    const days = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    let range = null;
    if (payload && typeof payload === "object" && payload.range && typeof payload.range === "object") {
      const from = text(payload.range.from).slice(0, 10);
      const to = text(payload.range.to).slice(0, 10);
      range = { from: ISO.test(from) ? from : "", to: ISO.test(to) ? to : "" };
    }
    return {
      ok: !payload || typeof payload !== "object" || payload.ok === undefined ? true : !!payload.ok,
      warming: isWarming(payload),
      stale: !!(payload && typeof payload === "object" && payload.stale === true),
      range,
      days,
    };
  }

  /** YYYY-MM-DD plus n days, in UTC so no timezone drift. */
  function addDays(iso, n) {
    const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 86400000;
    return new Date(t).toISOString().slice(0, 10);
  }

  function ratio(net, staked) {
    return staked > 0 ? round2((net / staked) * 100) : null;
  }

  /**
   * Win is the main series: a bet is a settled won or lost pick (stake_units, else 1u). Voids (scratched) and pending are
   * not counted. Place is the second leg on those same picks: a bet only when the server sent place_pl_units (no place
   * market sends none); placed counts placed:true. Compare is HorsePicks' own tip at its tip price on the races where
   * both horses settled. no_pick_days counts calendar days from opts.from up to the day before opts.today with no pick;
   * today is left out because a pick can still arrive.
   */
  function computeDisagreeTotals(days, opts) {
    const o = opts || {};
    let races = 0, wins = 0, losses = 0, pending = 0, voids = 0, neither = 0, winNet = 0, winStaked = 0;
    let placeBets = 0, placed = 0, placeNet = 0;
    let hpBets = 0, hpWon = 0, hpNet = 0;
    let pickDays = 0;
    const pickDates = new Set();
    for (const day of days || []) {
      const picks = day && Array.isArray(day.picks) ? day.picks : [];
      if (!picks.length) continue;
      pickDays++;
      pickDates.add(day.date);
      for (const p of picks) {
        races++;
        if (p.neither_fav) neither++;
        if (p.result === "pending") { pending++; continue; }
        if (isVoid(p.result)) { voids++; continue; }
        const settled = p.result === "won" || p.result === "lost";
        if (!settled) continue;
        if (p.result === "won") wins++;
        else losses++;
        if (Number.isFinite(p.pl_units)) winNet += p.pl_units;
        winStaked += Number.isFinite(p.stake_units) && p.stake_units > 0 ? p.stake_units : 1;
        if (Number.isFinite(p.place_pl_units) && typeof p.placed === "boolean") {
          placeBets++;
          if (p.placed === true) placed++;
          placeNet += p.place_pl_units;
        }
        const hp = p.hp;
        if (hp && (hp.result === "won" || hp.result === "lost") && Number.isFinite(hp.pl_units)) {
          hpBets++;
          if (hp.result === "won") hpWon++;
          hpNet += hp.pl_units;
        }
      }
    }
    let noPickDays = null;
    if (ISO.test(String(o.from || "")) && ISO.test(String(o.today || ""))) {
      noPickDays = 0;
      for (let d = o.from, i = 0; d < o.today && i < 5000; d = addDays(d, 1), i++) {
        if (!pickDates.has(d)) noPickDays++;
      }
    }
    const bets = wins + losses;
    return {
      races,
      graded: bets,
      pending,
      voids,
      neither_fav: neither,
      pick_days: pickDays,
      no_pick_days: noPickDays,
      win: {
        bets,
        won: wins,
        strike_pct: bets > 0 ? round2((wins / bets) * 100) : null,
        net_units: round2(winNet),
        staked_units: round2(winStaked),
        roi_pct: ratio(winNet, winStaked),
      },
      place: {
        bets: placeBets,
        placed,
        strike_pct: placeBets > 0 ? round2((placed / placeBets) * 100) : null,
        net_units: round2(placeNet),
        roi_pct: ratio(placeNet, placeBets),
      },
      hp: {
        bets: hpBets,
        won: hpWon,
        strike_pct: hpBets > 0 ? round2((hpWon / hpBets) * 100) : null,
        net_units: round2(hpNet),
        roi_pct: ratio(hpNet, hpBets),
      },
    };
  }

  /** Day cell tone: settled P/L first, then pending, then voids. */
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

  /** Who holds the favourite on this race. Ties count: a pick at the favourite's price is a favourite. Null when the
   *  endpoint sent no favourite. "neither" follows neither_fav, else the name and price test. */
  function favouriteSide(pick) {
    const fav = pick && pick.favourite;
    if (!fav) return pick && pick.neither_fav ? "neither" : null;
    const sameName = (n) => !!n && !!fav.name && n.toLowerCase() === fav.name.toLowerCase();
    const atPrice = (p) => Number.isFinite(p) && Number.isFinite(fav.price) && p <= fav.price + 0.001;
    const ours = sameName(pick.horse) || atPrice(pick.price);
    const theirs = !!pick.hp && (sameName(pick.hp.horse) || atPrice(pick.hp.price));
    if (pick.neither_fav && !ours && !theirs) return "neither";
    if (ours && theirs) return "both";
    if (ours) return "ours";
    if (theirs) return "hp";
    return pick.neither_fav ? "neither" : null;
  }

  /** Place line for one pick: {state, price, source, pl}. state is placed, unplaced, none (no place market), pending or void. */
  function placeLine(pick) {
    if (!pick) return { state: "none", price: null, source: "", pl: null };
    if (pick.result === "pending") return { state: "pending", price: null, source: "", pl: null };
    if (isVoid(pick.result)) return { state: "void", price: null, source: "", pl: null };
    if (!Number.isFinite(pick.place_pl_units) || typeof pick.placed !== "boolean") return { state: "none", price: null, source: "", pl: null };
    return {
      state: pick.placed === true ? "placed" : "unplaced",
      price: pick.placed === true && Number.isFinite(pick.place_price) ? pick.place_price : null,
      source: pick.placed === true ? pick.place_source : "",
      pl: pick.place_pl_units,
    };
  }

  return {
    resultCode,
    isVoid,
    isWarming,
    adaptDisagreePayload,
    computeDisagreeTotals,
    dayTone,
    dataRange,
    favouriteSide,
    winnerSide,
    placeLine,
    round2,
  };
});

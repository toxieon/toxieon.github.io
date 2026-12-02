/* Best pick of the day: payload normalising and the ladder maths. Pure functions, no DOM, no storage. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NDModelsBestPick = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const RESULTS = {
    won: "won", win: "won", winner: "won", w: "won",
    lost: "lost", loss: "lost", lose: "lost", l: "lost", unplaced: "lost", placed: "lost",
    scratched: "scratched", scratch: "scratched",
    abandoned: "abandoned", void: "abandoned", "called off": "abandoned", "no race": "abandoned",
    pending: "pending", open: "pending",
  };
  const LOSS_RULES = ["reset", "stop"];

  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  /** 'won' | 'lost' | 'scratched' | 'abandoned' | 'pending'. A pick with no result yet is pending. */
  function resultCode(raw) {
    if (raw === null || raw === undefined || raw === "") return "pending";
    const key = String(raw).trim().toLowerCase();
    return RESULTS[key] || "pending";
  }

  /** The day array from {days}, {best_picks}, {data} or a bare array. */
  function dayList(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];
    for (const k of ["days", "best_picks", "data"]) if (Array.isArray(payload[k])) return payload[k];
    return [];
  }

  /** One day: {date, pick} where pick is null (no pick that day) or the normalised pick.
   *  Accepts the pick fields flat on the day or nested under day.pick. */
  function normaliseDay(raw) {
    if (!raw || typeof raw !== "object") return null;
    const date = String(raw.date || raw.day || "").slice(0, 10);
    if (!ISO.test(date)) return null;
    const src = raw.pick && typeof raw.pick === "object" ? Object.assign({}, raw, raw.pick) : raw;
    const horse = String(src.horse || src.runner_name || src.name || "").trim();
    if (raw.pick === null || !horse) return { date, pick: null };
    let pWin = num(src.p_win);
    if (pWin !== null && pWin > 1) pWin = pWin / 100;
    const hasPlace = "positions_paid" in src || "ru_runner_id" in src;
    const placeLeg = (pre) => ({
      finish: num(src[pre + "finish"]),
      placed: typeof src[pre + "placed"] === "boolean" ? src[pre + "placed"] : null,
      place_price: num(src[pre + "place_price"]),
      place_source: src[pre + "place_source"] ? String(src[pre + "place_source"]) : "",
      starters: num(src[pre + "starters"]),
      positions_paid: num(src[pre + "positions_paid"]),
    });
    const ruHorse = String(src.ru_runner_name || "").trim();
    const place = hasPlace ? {
      place: placeLeg(""),
      ru: ruHorse || src.ru_runner_id ? {
        horse: ruHorse,
        track: String(src.ru_track || "").trim(),
        race_no: num(src.ru_race_number),
        price: num(src.ru_price),
        place: placeLeg("ru_"),
      } : null,
    } : null;
    return {
      date,
      pick: Object.assign({
        horse,
        track: String(src.track || "").trim(),
        race_no: num(src.race_no != null ? src.race_no : src.race_number),
        price: num(src.price != null ? src.price : src.odds),
        p_win: pWin,
        stake_units: num(src.stake_units),
        result: resultCode(src.result),
        pl_units: num(src.pl_units),
        model: src.model ? String(src.model) : "",
        stage: src.stage ? String(src.stage) : "",
      }, place),
    };
  }

  /** Human label for TipBot's price stage: "t60" → "T-60", "07" → "7am", "09" → "9am", "tip" → "tip price"; anything else as sent. */
  function stageLabel(stage) {
    const raw = String(stage == null ? "" : stage).trim();
    if (!raw) return "";
    if (/^tip$/i.test(raw)) return "tip price";
    const t = /^t-?(\d+)$/i.exec(raw);
    if (t) return "T-" + Number(t[1]);
    const h = /^(\d{1,2})(?:am)?$/i.exec(raw);
    if (h && Number(h[1]) >= 1 && Number(h[1]) <= 12) return Number(h[1]) + "am";
    return raw;
  }

  /** Sorted, one entry per date (the last one wins if TipBot repeats a date). */
  function normaliseBestPicks(payload) {
    const byDate = new Map();
    for (const raw of dayList(payload)) {
      const d = normaliseDay(raw);
      if (d) byDate.set(d.date, d);
    }
    return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  function earliestPickDate(days) {
    const hit = (days || []).find((d) => d && d.pick);
    return hit ? hit.date : "";
  }

  /**
   * Ladder: the whole bank goes on each day's best pick from startDate on.
   *  won        bank = bank × price (a $20 bet at 1.5 returns $30)
   *  lost       bank = 0; "reset" starts a new ladder at the starting stake on the next pick,
   *             "stop" ends the ladder (busted) and later days are not bet
   *  scratched / abandoned / no pick   no bet, bank carries over
   *  pending    shown, not counted, bank unchanged
   * A won pick with no usable price (missing or ≤ 1) is treated as no bet.
   * Cash in = starting stake × ladders started (a ladder starts when its first bet is placed).
   * Banking (opts.bankAfterWins = N, off by default): after N straight wins in the current ladder,
   * all profit above the starting stake is banked and the starting stake stays in play; the ladder's
   * win count then restarts. Banked money never goes back in play. Net = bank + banked − cash in.
   * Same maths as TipBot's #ladder-challenge (ladder_challenge.py settle). When banking is on, the
   * first pending pick stops the ladder (later days are shown, not counted), as that tracker does.
   */
  function computeLadder(days, opts) {
    const o = opts || {};
    const stake = round2(Math.max(0, num(o.stake) || 0));
    const onLoss = LOSS_RULES.includes(o.onLoss) ? o.onLoss : "reset";
    const start = ISO.test(String(o.startDate || "")) ? o.startDate : earliestPickDate(days);
    const bankN = Number.isInteger(o.bankAfterWins) && o.bankAfterWins > 0 ? o.bankAfterWins : 0;
    const rows = [];
    let banked = 0;
    let run = 0; // straight wins in the current ladder since it started or last banked
    let waiting = false; // banking on and an earlier pick is still pending
    let bank = stake;
    let needNewLadder = true; // the first bet starts ladder 1
    let ladders = 0;
    let resets = 0;
    let busted = false;
    let streak = 0;
    let bestStreak = 0;
    let peak = 0;
    let wins = 0;
    let losses = 0;
    let pending = 0;
    for (const day of days || []) {
      if (!day || (start && day.date < start)) continue;
      const pick = day.pick;
      const row = { date: day.date, horse: pick ? pick.horse : "", price: pick ? pick.price : null,
        stake: null, result: pick ? pick.result : "none", bankAfter: null, note: "", ladder: ladders || 1,
        banked: 0, bankedTotal: banked };
      if (busted) {
        row.note = "stopped";
        row.bankAfter = 0;
        rows.push(row);
        continue;
      }
      const waitingBank = needNewLadder ? stake : bank;
      if (waiting) {
        row.note = "after a pending pick, not counted";
        row.bankAfter = needNewLadder && ladders > 0 ? 0 : waitingBank;
        rows.push(row);
        continue;
      }
      if (!pick) {
        row.note = "no pick, bank carries";
      } else if (pick.result === "pending") {
        row.note = "pending, not counted";
        pending++;
        if (bankN) waiting = true;
      } else if (pick.result === "scratched" || pick.result === "abandoned") {
        row.note = pick.result + ", bank carries";
      } else if (pick.result === "won" && !(pick.price > 1)) {
        row.note = "no price, not bet";
      } else if (stake <= 0) {
        row.note = "no starting stake";
      } else {
        if (needNewLadder) {
          ladders++;
          if (ladders > 1) resets++;
          bank = stake;
          needNewLadder = false;
          run = 0;
          if (stake > peak) peak = stake;
        }
        row.ladder = ladders;
        row.stake = bank;
        if (pick.result === "won") {
          bank = round2(bank * pick.price);
          wins++;
          streak++;
          run++;
          if (streak > bestStreak) bestStreak = streak;
          if (bankN && run >= bankN) {
            const profit = round2(bank - stake);
            if (profit > 0) {
              banked = round2(banked + profit);
              bank = stake;
              run = 0;
              row.banked = profit;
              row.note = "banked $" + profit.toFixed(2) + ", $" + stake.toFixed(2) + " stays in play";
            }
          }
        } else {
          bank = 0;
          losses++;
          streak = 0;
          run = 0;
          if (onLoss === "stop") {
            busted = true;
            row.note = "ladder busted";
          } else {
            needNewLadder = true;
            row.note = "reset to $" + stake.toFixed(2) + " next pick";
          }
        }
        if (bank > peak) peak = bank;
        row.bankAfter = bank;
        row.bankedTotal = banked;
        rows.push(row);
        continue;
      }
      row.bankAfter = needNewLadder && ladders > 0 ? 0 : waitingBank;
      rows.push(row);
    }
    const cashIn = round2(stake * ladders);
    const currentBank = ladders === 0 ? stake : bank;
    return {
      startDate: start,
      stake,
      onLoss,
      rows,
      currentBank: round2(currentBank),
      peakBank: round2(Math.max(peak, ladders ? 0 : stake)),
      longestWinStreak: bestStreak,
      resets,
      laddersStarted: ladders,
      cashIn,
      banked,
      bankAfterWins: bankN,
      netProfit: round2((ladders === 0 ? 0 : bank) + banked - cashIn),
      busted,
      awaitingNewLadder: onLoss === "reset" && needNewLadder && ladders > 0,
      wins,
      losses,
      pending,
    };
  }

  /**
   * Top-2 place multi: each day's official best pick to place x its 7am runner-up to place, 1u flat.
   * Official legs only, no substitutes. Both legs placed = win, return place_price x ru_place_price - 1;
   * otherwise -1u. A day is void (not counted) when there is no runner-up, both legs are in the same
   * race, or either leg has no place market (fewer than 2 places paid, no place price on a placed
   * leg, or a scratched/abandoned leg). A pending leg leaves the day pending (not counted).
   * Needs TipBot 0.111.1 place fields on best-picks; days without them are skipped.
   */
  function legState(leg) {
    if (!leg) return { s: "void", why: "no place data" };
    if (leg.positions_paid == null && leg.placed == null) return { s: "pending", why: "" };
    if (leg.positions_paid != null && leg.positions_paid < 2) return { s: "void", why: "no place market" };
    if (leg.placed == null) return { s: "pending", why: "" };
    if (leg.placed === false && leg.place_price == null && leg.finish == null) return { s: "void", why: "scratched or abandoned" };
    if (leg.positions_paid == null) return { s: "void", why: "no place market" };
    if (leg.placed === true && !(leg.place_price >= 1)) return { s: "void", why: "no place price" };
    return { s: leg.placed ? "placed" : "unplaced", why: "" };
  }

  function sameRace(a, b) {
    return !!a.track && a.track.toLowerCase() === b.track.toLowerCase() && a.race_no != null && a.race_no === b.race_no;
  }

  function computePlaceMulti(days) {
    const rows = [];
    let wins = 0, losses = 0, voids = 0, pending = 0, pl = 0;
    let available = false;
    for (const day of days || []) {
      const pick = day && day.pick;
      if (!pick || !pick.place) continue;
      available = true;
      const a = pick.place;
      const ru = pick.ru;
      const row = { date: day.date, status: "void", why: "", a: { horse: pick.horse, price: a.place_price, finish: a.finish },
        b: ru ? { horse: ru.horse, price: ru.place.place_price, finish: ru.place.finish } : null, ret: null };
      if (!ru) {
        row.why = "no runner-up";
      } else if (sameRace(pick, ru)) {
        row.why = "same race";
      } else {
        const la = legState(a);
        const lb = legState(ru.place);
        const bad = [la, lb].find((x) => x.s === "void");
        if (bad) row.why = bad.why;
        else if (la.s === "pending" || lb.s === "pending") row.status = "pending";
        else if (la.s === "placed" && lb.s === "placed") {
          row.status = "won";
          row.ret = a.place_price * ru.place.place_price - 1;
        } else {
          row.status = "lost";
          row.ret = -1;
        }
      }
      if (row.status === "won") { wins++; pl += row.ret; }
      else if (row.status === "lost") { losses++; pl += row.ret; }
      else if (row.status === "void") voids++;
      else pending++;
      rows.push(row);
    }
    const n = wins + losses;
    return {
      available, rows, wins, losses, n, voids, pending,
      pl: round2(pl),
      strike: n ? wins / n : null,
      roi: n ? round2(pl) / n : null,
    };
  }

  /** Synthetic days for localhost ?demo=1 only. Obviously fake names. */
  function demoBestPicks(from, to) {
    const horses = ["Demo Dasher", "Fake Flyer", "Sample Sprinter", "Test Trotter", "Mock Meteor"];
    const tracks = ["Demo Park", "Sample Oval", "Fake Track West"];
    const results = ["won", "won", "lost", "won", "scratched", "won", "lost", null];
    const days = [];
    let t = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
    const end = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
    for (let i = 0; t <= end && i < 400; i++, t += 86400000) {
      const date = new Date(t).toISOString().slice(0, 10);
      if (i % 9 === 4) { days.push({ date, horse: null }); continue; }
      const res = t === end ? "pending" : results[i % results.length];
      const price = [1.5, 2, 1.8, 2.4, 3.1, 1.65][i % 6];
      days.push({ date, horse: horses[i % horses.length], track: tracks[i % tracks.length], race_no: 1 + (i % 8),
        price, p_win: 0.3 + (i % 5) * 0.05, stake_units: 1, result: res === null ? "lost" : res,
        pl_units: res === "won" ? round2(price - 1) : res === "lost" || res === null ? -1 : 0, model: "with_price", stage: "7am" });
    }
    return { ok: true, days };
  }

  return { resultCode, stageLabel, normaliseDay, normaliseBestPicks, earliestPickDate, computeLadder, computePlaceMulti, demoBestPicks, round2, LOSS_RULES };
});

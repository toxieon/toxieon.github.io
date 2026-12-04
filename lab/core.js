/* TipDash Lab core maths (no DOM). */
(function (root, factory) {
  "use strict";
  const core = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.NDLabCore = core;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const num = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  function parseCSV(t) {
    const R = [];
    let r = [];
    let c = "";
    let q = false;
    t = t.replace(/^\uFEFF/, "");
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) {
        if (ch === '"') {
          if (t[i + 1] === '"') {
            c += '"';
            i++;
          } else q = false;
        } else c += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") {
        r.push(c);
        c = "";
      } else if (ch === "\n") {
        r.push(c);
        R.push(r);
        r = [];
        c = "";
      } else if (ch !== "\r") c += ch;
    }
    if (c !== "" || r.length) {
      r.push(c);
      R.push(r);
    }
    const h = R.shift() || [];
    return R.filter((x) => x.length > 1 || x[0]).map((x) =>
      Object.fromEntries(h.map((k, i) => [k.trim(), x[i] ?? ""]))
    );
  }

  const dayOf = (r) =>
    String(
      r.date ||
        r.race_day ||
        r.day ||
        (r.period ? r.period + "-01" : "") ||
        r.post_at ||
        r.created_at ||
        ""
    ).slice(0, 10);

  function norm(r) {
    const o = { ...r };
    o.date = dayOf(r);
    o.month = o.date.slice(0, 7);
    o.weekday = o.date
      ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][
          new Date(o.date + "T00:00:00Z").getUTCDay()
        ] || ""
      : "";
    o.profit = num(r.profit ?? r.profit_units ?? r.pl_units);
    o.stake = num(r.stake ?? r.units ?? r.stake_units ?? r.staked_units);
    o.odds = num(r.odds ?? r.tip_odds ?? r.price);
    const res = String(r.result ?? "").toLowerCase();
    if (r._daily) {
      o.n = num(r.bets) || 0;
      o.w = num(r.wins) || 0;
    } else {
      const live =
        o.profit !== null &&
        !/void|scratch|push|pending/.test(res) &&
        !(o.stake === 0);
      o.n = live ? 1 : 0;
      const won = num(r.won);
      o.w =
        live && (won !== null ? won === 1 : /^(won|win)/.test(res)) ? 1 : 0;
    }
    if (o.odds) {
      o.price_band =
        o.odds < 2
          ? "$1-2"
          : o.odds < 3
            ? "$2-3"
            : o.odds < 5
              ? "$3-5"
              : o.odds < 8
                ? "$5-8"
                : o.odds < 15
                  ? "$8-15"
                  : "$15+";
    }
    return o;
  }

  function stats(rows) {
    let p = 0;
    let s = 0;
    let sk = true;
    let n = 0;
    let w = 0;
    const days = {};
    const months = {};
    for (const r of rows) {
      if (r.profit === null) continue;
      p += r.profit;
      n += r.n;
      w += r.w;
      if (r.stake === null) sk = false;
      else if (r.n || r._daily) s += r.stake;
      if (r.date) {
        days[r.date] = (days[r.date] || 0) + r.profit;
        const m =
          months[r.month] ||
          (months[r.month] = {
            month: r.month,
            profit: 0,
            staked: 0,
            bets: 0,
            wins: 0,
          });
        m.profit += r.profit;
        m.staked += r.stake || 0;
        m.bets += r.n;
        m.wins += r.w;
      }
    }
    const dk = Object.keys(days).sort();
    let cum = 0;
    let peak = 0;
    let dd = 0;
    let run = 0;
    let worstRun = 0;
    const curve = dk.map((d) => {
      cum += days[d];
      peak = Math.max(peak, cum);
      dd = Math.max(dd, peak - cum);
      run = days[d] < 0 ? run + 1 : 0;
      worstRun = Math.max(worstRun, run);
      return { date: d, cum, day: days[d] };
    });
    const mk = Object.keys(months).sort();
    const list = [];
    if (mk.length) {
      let [y, m] = mk[0].split("-").map(Number);
      for (;;) {
        const k = y + "-" + String(m).padStart(2, "0");
        list.push(
          months[k] || { month: k, profit: 0, staked: 0, bets: 0, wins: 0 }
        );
        if (k >= mk[mk.length - 1]) break;
        if (++m > 12) {
          m = 1;
          y++;
        }
      }
    }
    const span = dk.length
      ? (Date.parse(dk[dk.length - 1]) - Date.parse(dk[0])) / 864e5 + 1
      : 0;
    let ci = null;
    if (dk.length >= 10) {
      const all = [];
      for (
        let t = Date.parse(dk[0]);
        t <= Date.parse(dk[dk.length - 1]);
        t += 864e5
      ) {
        all.push(days[new Date(t).toISOString().slice(0, 10)] || 0);
      }
      const mu = p / all.length;
      const sd = Math.sqrt(
        all.reduce((a, x) => a + (x - mu) ** 2, 0) / (all.length - 1)
      );
      const e = (1.96 * sd) / Math.sqrt(all.length);
      ci = [(mu - e) * 30.44, (mu + e) * 30.44];
    }
    return {
      profit: p,
      staked: sk ? s : null,
      bets: n,
      wins: w,
      roi: sk && s > 0 ? p / s : null,
      strike: n ? w / n : null,
      months: list,
      curve,
      maxDD: dd,
      losingDays: worstRun,
      span,
      perMonth: span ? p / (span / 30.44) : 0,
      ci,
    };
  }

  const shrink = (w, s) => {
    w = num(w);
    s = num(s);
    return s === null ? null : ((w || 0) + 1) / (s + 10);
  };

  const FEATURES = [
    ["market", "Market chance (ln p)", null],
    ["drift", "Price drift, open to jump", (r) => num(r.pre_jump_drift)],
    [
      "jockey",
      "Jockey win rate, last 50",
      (r) => shrink(r.jockey_l50_wins, r.jockey_l50_starts),
    ],
    [
      "jt",
      "Jockey + trainer win rate",
      (r) => shrink(r.jockey_trainer_wins, r.jockey_trainer_starts),
    ],
    [
      "hj",
      "Horse + jockey win rate",
      (r) => shrink(r.horse_jockey_wins, r.horse_jockey_starts),
    ],
    [
      "wins10",
      "Wins in last 10",
      (r) => shrink(r.wins_last10, r.starts_last10),
    ],
    [
      "places10",
      "Places in last 10",
      (r) => shrink(r.places_last10, r.starts_last10),
    ],
    ["laststart", "Last start position", (r) => num(r.last_start_pos)],
    ["pace", "Speed map settle position", (r) => num(r.settle_index)],
    ["barrier", "Barrier (higher = wider)", (r) => num(r.barrier_share)],
    ["weight", "Weight vs field", (r) => num(r.weight_vs_field)],
    ["prize", "Career prize money", (r) => num(r.career_prize_money)],
    ["tipsters", "Tipster picks", (r) => num(r.tipster_picks)],
    ["formpos", "Positive form flags", (r) => num(r.form_indicators_pos)],
    ["formneg", "Negative form flags", (r) => num(r.form_indicators_neg)],
  ];

  function prepare(rows) {
    const ev = {};
    for (const r of rows) {
      if (!r.event_id || String(r.scratched) === "1") continue;
      (ev[r.event_id] = ev[r.event_id] || []).push(r);
    }
    const races = [];
    let skipped = 0;
    for (const id in ev) {
      const R = ev[id];
      if (
        R.length < 2 ||
        !R.some((r) => num(r.position) === 1) ||
        !R.every((r) => num(r.market_p_pre_jump) > 0)
      ) {
        skipped++;
        continue;
      }
      const z = R.map(() => [Math.log(0)]);
      R.forEach((r, i) => (z[i] = [Math.log(num(r.market_p_pre_jump))]));
      for (let k = 1; k < FEATURES.length; k++) {
        const v = R.map(FEATURES[k][2]);
        const ok = v.filter((x) => x !== null);
        const mu = ok.reduce((a, b) => a + b, 0) / (ok.length || 1);
        const sd = Math.sqrt(
          ok.reduce((a, b) => a + (b - mu) ** 2, 0) / (ok.length || 1)
        );
        v.forEach((x, i) =>
          (z[i].push(
            x === null || !(sd > 1e-12)
              ? 0
              : Math.max(-2.5, Math.min(2.5, (x - mu) / sd))
          ))
        );
      }
      races.push({ id, date: dayOf(R[0]), R, z });
    }
    races.sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : 0
    );
    return { races, skipped };
  }

  function stakeFor(p, price, c) {
    const edge = p * price - 1;
    if (c.staking === "tipbot") return p >= 0.7 ? 2 : p >= 0.4 ? 1 : p >= 0.3 ? 0.5 : 0;
    if (c.staking === "kelly")
      return edge > 0 && price > 1
        ? Math.min(c.cap, c.kelly * 100 * (edge / (price - 1)))
        : 0;
    return c.flat;
  }

  function run(races, w, c, detail) {
    let profit = 0;
    let staked = 0;
    let bets = 0;
    let wins = 0;
    const out = [];
    for (const rc of races) {
      const { R, z } = rc;
      let max = -1e18;
      const s = z.map((v) => {
        let t = 0;
        for (let k = 0; k < v.length; k++) t += (w[k] || 0) * v[k];
        if (t > max) max = t;
        return t;
      });
      let tot = 0;
      const e = s.map((t) => {
        const x = Math.exp(t - max);
        tot += x;
        return x;
      });
      let cand = [];
      for (let i = 0; i < R.length; i++) {
        const p = e[i] / tot;
        const price = num(R[i][c.priceField]);
        if (!price || price <= 1) continue;
        cand.push({ i, p, price, edge: p * price - 1 });
      }
      if (c.select === "top") cand = cand.sort((a, b) => b.p - a.p).slice(0, 1);
      else if (c.select === "value")
        cand = cand.sort((a, b) => b.edge - a.edge).slice(0, 1);
      for (const x of cand) {
        if (
          x.p < c.minP ||
          x.price < c.minOdds ||
          x.price > c.maxOdds ||
          x.edge < c.minEdge
        )
          continue;
        const r = R[x.i];
        let price = x.price;
        let hit = num(r.position) === 1;
        if (c.market === "place") {
          price = num(r.close_place);
          hit = num(r.placed) === 1;
          if (!price) continue;
        }
        const st = stakeFor(x.p, x.price, c);
        if (!(st > 0)) continue;
        const pl = hit ? st * (price - 1) : -st;
        profit += pl;
        staked += st;
        bets++;
        if (hit) wins++;
        if (detail)
          out.push({
            ...r,
            date: rc.date,
            odds: price,
            stake: st,
            profit: pl,
            won: hit ? 1 : 0,
            result: hit ? "won" : "lost",
            model_p: Math.round(x.p * 1e4) / 1e4,
            edge: Math.round(x.edge * 1e4) / 1e4,
          });
      }
    }
    return {
      profit,
      staked,
      bets,
      wins,
      roi: staked ? profit / staked : 0,
      rows: out,
    };
  }

  function randomTrial(base, rnd) {
    const w = FEATURES.map((f, k) =>
      k === 0 ? +(rnd() * 2).toFixed(2) : rnd() < 0.6 ? 0 : +(rnd() * 1.2 - 0.6).toFixed(2)
    );
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    return {
      w,
      c: {
        ...base,
        select: pick(["top", "value"]),
        minP: pick([0, 0.1, 0.2, 0.3, 0.4]),
        minEdge: pick([-1, 0, 0.05, 0.1, 0.2]),
        minOdds: pick([1, 1.5, 2, 3]),
        maxOdds: pick([5, 8, 15, 30, 1000]),
      },
    };
  }

  const rng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) | 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    num,
    parseCSV,
    norm,
    stats,
    FEATURES,
    prepare,
    run,
    randomTrial,
    rng,
  };
});
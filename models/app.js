/* TipBot model stats — horse-server comparison dashboard (GET /api/model-stats). */
(function () {
  "use strict";

  const APP_VERSION = "0.12.1";
  const CFG = window.ND_MODELS_CONFIG;
  const N = window.NDModelsNormalise;
  const DEMO = window.NDModelsDemo;
  const CAL = window.NDModelsCalendar;
  const DATES = window.NDModelsDates;
  const API = window.NDModelsApi;
  const FMT = window.NDModelsFormat;
  const BP = window.NDModelsBestPick;
  const HY = window.NDModelsHybrid;
  const PS = window.NDModelsPubsheet;
  const DG = window.NDModelsDisagree;
  const PP = window.NDModelsPicksPredictor;
  const NFL = window.NDModelsNflTd;

  const UNAVAILABLE_MSG = "Model stats aren't live yet. Check back after the next TipBot update.";
  const NOT_CONFIGURED_MSG = "Model stats aren't set up on TipBot yet. Check back soon.";
  const DB_UNAVAILABLE_MSG = "The stats database is unavailable right now. Try again in a few minutes.";
  const FORBIDDEN_MSG =
    "You're signed in, but this Discord account isn't in the horse server. If you've just joined, sign in again so TipBot sees it.";
  const EXPIRED_MSG = "Your session has expired. Sign in with Discord again.";
  /* One automatic Discord bounce per 10 minutes on 401 (prompt=none makes it instant), so a bad token can't loop. */
  const REAUTH_KEY = "nd_models_reauth_at";
  const REAUTH_GAP_MS = 10 * 60 * 1000;
  const STAKED_SEG = { without_price: "Without", with_price: "With", agree: "Agree" };
  const RECON_KEY = "nd_models_include_reconstructed";
  const BP_UNAVAILABLE_MSG = "Best picks not available yet. Check back after the next TipBot update.";
  const HY_UNAVAILABLE_MSG = "HorsePicks AI Hybrid not available yet. Check back after the next TipBot update.";
  const PS_UNAVAILABLE_MSG = "Pub sheet data not available yet";
  const PS_WARMING_MSG = "Pub sheet data warming up, retrying";
  const PS_WARMING_RETRIES = 2;
  const PS_WARMING_WAIT_MS = 2000;
  const DG_UNAVAILABLE_MSG = "Disagree data not available yet";
  const DG_WARMING_MSG = "Disagree data warming up, retrying";
  const DG_WARMING_RETRIES = 2;
  const DG_WARMING_WAIT_MS = 2000;
  const PP_UNAVAILABLE_MSG = "Picks Predictor data not available yet";
  const PP_PRESET_KEY = "nd_models_pp_preset";
  const LADDER_KEY = "nd_models_ladder_v2";
  const LADDER_BANK_WINS = 3;
  const LADDER_LOSS_TEXT = {
    reset: "On a loss the ladder resets: the next best pick starts a new ladder at the starting stake, and that stake counts as more cash in.",
    stop: "On a loss the ladder stops (busted): the bank is gone and later picks aren't bet.",
  };

  const $ = (id) => document.getElementById(id);
  const fmt = (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 1) : "—");
  const fmtPct = (n) => (Number.isFinite(n) ? fmt(n, 1) + "%" : "—");
  const fmtPl = (n) => {
    if (!Number.isFinite(n)) return "—";
    const s = (n >= 0 ? "+" : "") + fmt(n, 1);
    return s;
  };
  const plClass = (n) => (n > 0 ? "pos" : n < 0 ? "neg" : "");

  let state = {
    token: null,
    data: null,
    rangeFrom: "all",
    rangeTo: "",
    allTime: true,
    bankrollMode: "real",
    breakdownTab: "price_band",
    breakdownModel: "with_price",
    weekdayModel: "with_price",
    gateMessage: "",
    signingIn: false,
    forbidden: false,
    authHandled: false,
    notConfigured: false,
    thresholdMode: "bands",
    loadError: "",
    apiNotLive: false,
    calendarMonth: "",
    joinedByDate: null,
    stakedData: null,
    stakedModel: "without_price",
    stakedLoading: false,
    stakedNotLive: false,
    stakedError: "",
    includeReconstructed: false,
    reconstructedAvailable: null,
    bp: { loading: false, error: "", days: null, month: "" },
    ladder: { start: "", stake: 100, onLoss: "reset", bankAfterWins: LADDER_BANK_WINS },
    pageTab: "models",
    hy: {
      loading: false, error: "", days: null, month: "", fetched: false,
      compare: "none", compareDays: null, compareTotals: null,
      compareLoading: false, compareError: "",
      hpDays: null, statsPayload: null,
    },
    ps: { loading: false, error: "", days: null, month: "", fetched: false, signinHint: false, warming: false, warmingRetrying: false },
    dg: { loading: false, error: "", days: null, month: "", fetched: false, signinHint: false, warming: false, warmingRetrying: false },
    pp: { loading: false, error: "", payload: null, fetched: false, signinHint: false, preset: "30" },
    nfl: { loading: false, error: "", games: null, days: null, meta: null, month: "", fetched: false },
  };

  function isDemoMode() {
    if (!DEMO || !DEMO.isDemoHost()) return false;
    try {
      return new URLSearchParams(location.search).get("demo") === "1";
    } catch (e) {
      return false;
    }
  }

  function melbourneTime(iso) {
    if (!iso) return "—";
    try {
      const d = new Date(iso);
      return new Intl.DateTimeFormat("en-AU", {
        timeZone: "Australia/Melbourne",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(d);
    } catch (e) {
      return iso;
    }
  }

  /** One line above the tabs: when TipBot last built the data being shown. */
  function showDataTime(iso) {
    const el = $("data-as-of");
    if (!el) return;
    el.textContent = "Data as of " + melbourneTime(iso) + " (Melbourne)";
    el.hidden = false;
  }

  /** nd_models_owner_token (read-only fallback to Black Book's nd_owner_token on this origin). */
  function getToken() {
    try {
      return API.readToken(localStorage);
    } catch (e) {
      return "";
    }
  }

  function setToken(t) {
    try {
      if (t) API.saveToken(localStorage, t);
      else API.clearToken(localStorage);
    } catch (e) { /* ignore */ }
  }

  function getIncludeReconstructed() {
    try {
      return localStorage.getItem(RECON_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  function setIncludeReconstructed(on) {
    try {
      if (on) localStorage.setItem(RECON_KEY, "1");
      else localStorage.removeItem(RECON_KEY);
    } catch (e) { /* ignore */ }
  }

  function signedIn() {
    return Boolean(state.token);
  }

  function setView() {
    const hasToken = signedIn();
    const authed = hasToken && !state.forbidden;
    $("auth-gate").hidden = authed;
    $("app-main").hidden = !authed;
    $("btn-signout").hidden = !hasToken;
    $("demo-badge").hidden = !isDemoMode() || !authed;
    if (!authed) {
      const msg = state.signingIn ? "Signing in…" : state.forbidden ? FORBIDDEN_MSG : state.gateMessage || "";
      $("gate-message").textContent = msg;
      const btn = $("btn-discord");
      btn.href = API.loginUrl(location.origin);
      btn.hidden = state.signingIn;
      btn.textContent = state.forbidden ? "Sign in again" : "Sign in with Discord";
    }
  }

  /** 401: token missing, bad or expired. Clear it and go back through Discord (the refresh route has no CORS for neilldata). */
  function handleUnauthorised() {
    if (state.authHandled) return;
    state.authHandled = true;
    signOutAndShowGate();
    state.gateMessage = EXPIRED_MSG;
    let last = 0;
    try { last = Number(localStorage.getItem(REAUTH_KEY)) || 0; } catch (e) { last = 0; }
    if (Date.now() - last > REAUTH_GAP_MS) {
      try { localStorage.setItem(REAUTH_KEY, String(Date.now())); } catch (e) { /* ignore */ }
      state.signingIn = true;
      setView();
      location.assign(API.loginUrl(location.origin));
      return;
    }
    setView();
  }

  /** 403: the token is valid but this account isn't in the horse server. Keep the token (it may be Black Book's
   *  shared one); show why, and offer "Sign in again" for someone who has just joined. No automatic loop. */
  function handleForbidden() {
    state.forbidden = true;
    state.data = null;
    state.stakedData = null;
    setView();
  }

  async function fetchModelStats(from, to, options) {
    const opts = options && typeof options === "object" ? options : {};
    if (isDemoMode()) {
      const wantRecon = shouldRequestReconstructed(opts);
      const raw = opts.stakedOnly
        ? DEMO.generateStakedDemoStats(to)
        : DEMO.generateDemoStats(from, to, { includeReconstructed: wantRecon });
      const data = N.normalizeStatsPayload(raw);
      return { ok: true, data: finishMainPayload(data, opts), demo: true };
    }
    const url = API.buildModelStatsUrl(CFG.API_BASE, from, to, {
      stakedOnly: !!opts.stakedOnly,
      includeReconstructed: shouldRequestReconstructed(opts),
    });
    const res = await API.requestModelStats(url, state.token);
    switch (res.kind) {
      case "ok": {
        const data = N.normalizeStatsPayload(res.data);
        return { ok: true, data: finishMainPayload(data, opts) };
      }
      case "signin":
        handleUnauthorised();
        return { ok: false, auth: true };
      case "forbidden":
        handleForbidden();
        return { ok: false, auth: true };
      case "not_configured":
        return { ok: false, notConfigured: true };
      case "not_live":
        return { ok: false, notLive: true };
      case "unavailable":
        return { ok: false, error: DB_UNAVAILABLE_MSG };
      case "snapshot_pending":
        return { ok: false, error: API.SNAPSHOT_PENDING_MSG };
      case "rate_limited":
        return { ok: false, error: "Too many requests. Wait a couple of minutes and try again." };
      case "bad_request":
        return { ok: false, error: API.describeApiError(400, res.data) };
      default:
        return { ok: false, error: API.describeApiError(res.status, {}) };
    }
  }

  function shouldRequestReconstructed(opts) {
    if (opts && opts.stakedOnly) return false;
    if (state.includeReconstructed) return true;
    return state.reconstructedAvailable == null;
  }

  function finishMainPayload(data, opts) {
    if (opts && opts.stakedOnly) return data;
    rememberReconstructedAvailability(data);
    return N.filterReconstructed(data, state.includeReconstructed);
  }

  function rememberReconstructedAvailability(data) {
    const visible = FMT.reconstructedToggleVisible(data && data.meta, data && data.models);
    const flag = data && data.meta && Object.prototype.hasOwnProperty.call(data.meta, "reconstructed_available");
    if (visible) {
      state.reconstructedAvailable = true;
    } else if (flag && !data.meta.reconstructed_available) {
      state.reconstructedAvailable = false;
      if (state.includeReconstructed) {
        state.includeReconstructed = false;
        setIncludeReconstructed(false);
      }
    } else if (flag) {
      state.reconstructedAvailable = visible;
    }
    syncReconToggle();
  }

  function syncReconToggle() {
    const wrap = $("recon-toggle-wrap");
    const box = $("toggle-reconstructed");
    const visible = state.reconstructedAvailable === true;
    if (wrap) wrap.hidden = !visible;
    if (box) {
      box.checked = visible && state.includeReconstructed;
      box.disabled = !visible;
    }
  }

  function validateRange(from, to) {
    if (!to) return "Choose a valid end date.";
    if (state.allTime || from === "all") return "";
    if (!from || from > to) return "Choose a valid date range.";
    const days = (new Date(to) - new Date(from)) / 86400000;
    if (days > 365) return "Maximum range is 365 days.";
    return "";
  }

  function effectiveFrom() {
    return state.allTime ? "all" : $("date-from").value || state.rangeFrom;
  }

  function syncRangeInputs() {
    const fromInput = $("date-from");
    const allLabel = $("from-all-label");
    if (state.allTime) {
      fromInput.disabled = true;
      fromInput.value = "";
      allLabel.hidden = false;
    } else {
      fromInput.disabled = false;
      allLabel.hidden = true;
      if (state.rangeFrom && state.rangeFrom !== "all") fromInput.value = state.rangeFrom;
    }
  }

  function formatMetaBlock(meta) {
    return FMT.formatDataSince(meta, { includeReconstructed: state.includeReconstructed });
  }

  function smallSampleTag() {
    const tag = document.createElement("span");
    tag.className = "small-sample";
    tag.textContent = "small sample";
    return tag;
  }

  function modelShowsHyp(m) {
    if (!m) return false;
    if (m.summary && m.summary.hyp) return true;
    if ((m.by_weekday || []).some((r) => r.hyp_pl_units || r.hyp_roi_pct)) return true;
    if ((m.recent || []).some((r) => r.hyp_pl_units)) return true;
    const keys = ["by_price_band", "by_track", "by_stake_bracket"];
    return keys.some((k) => (m[k] || []).some((r) => r.hyp));
  }

  function breakdownRowsHaveHyp(rows) {
    return (rows || []).some((r) => r.hyp);
  }

  /** Main stats first, then the staked-only card. Not in parallel: each cold request makes TipBot grade every
   *  day through its single DB slot, and two at once made both 503 under load. Once the main request succeeds,
   *  TipBot's 30-minute per-day cache makes the staked request cheap. */
  async function reload() {
    if (!signedIn()) return;
    markStakedPending();
    try {
      await loadMainStats();
    } finally {
      if (signedIn()) loadStakedOnly();
    }
  }

  function markStakedPending() {
    state.stakedLoading = true;
    state.stakedNotLive = false;
    state.stakedError = "";
    renderStakedSection();
  }

  function setDashboardHidden(hidden) {
    $("dashboard").hidden = hidden;
    const rest = $("dashboard-rest");
    if (rest) rest.hidden = hidden;
  }

  async function loadMainStats() {
    const from = effectiveFrom();
    const to = $("date-to").value || state.rangeTo;
    const err = validateRange(from, to);
    if (err) {
      state.loadError = err;
      renderStatus();
      return;
    }
    state.rangeFrom = from;
    state.rangeTo = to;
    syncRangeInputs();
    updatePresetChips();
    state.loadError = "";
    state.apiNotLive = false;
    state.notConfigured = false;
    setDashboardHidden(true);
    $("load-state").hidden = false;
    $("load-state").textContent = "Loading stats…";
    const result = await fetchModelStats(from, to, {});
    $("load-state").hidden = true;
    if (result.auth) return;
    if (result.notLive || result.notConfigured) {
      state.apiNotLive = !!result.notLive;
      state.notConfigured = !!result.notConfigured;
      state.data = null;
      renderStatus();
      setDashboardHidden(true);
      return;
    }
    if (!result.ok) {
      state.loadError = result.error || "Could not load stats.";
      state.data = null;
      renderStatus();
      return;
    }
    state.data = result.data;
    state.apiNotLive = false;
    // Top-level calendar[] (all three models per day); falls back to joining models.*.daily by date.
    state.joinedByDate = new Map(CAL.calendarDays(state.data).map((d) => [d.date, d]));
    state.calendarMonth = state.rangeTo.slice(0, 7);
    if (!state.allTime && state.data.range && state.data.range.from) {
      state.rangeFrom = state.data.range.from;
    }
    setDashboardHidden(false);
    renderAll();
  }

  function signOutAndShowGate() {
    setToken("");
    API.clearStatsCache();
    state.token = "";
    state.forbidden = false;
    state.notConfigured = false;
    state.data = null;
    state.stakedData = null;
    state.stakedNotLive = false;
    state.stakedError = "";
    state.bp = { loading: false, error: "", days: null, month: "" };
    state.gateMessage = "";
    state.apiNotLive = false;
    state.loadError = "";
    state.reconstructedAvailable = null;
    setView();
    renderStatus();
    setDashboardHidden(true);
  }

  function renderStatus() {
    const wrap = $("status-banner");
    const text = $("status-banner-text");
    const changeBtn = $("btn-banner-change-token");
    wrap.hidden = true;
    wrap.className = "banner status-banner";
    text.textContent = "";
    changeBtn.hidden = true;
    if (state.apiNotLive) {
      wrap.hidden = false;
      wrap.classList.add("info");
      text.textContent = UNAVAILABLE_MSG;
      changeBtn.hidden = false;
    } else if (state.notConfigured) {
      wrap.hidden = false;
      wrap.classList.add("info");
      text.textContent = NOT_CONFIGURED_MSG;
    } else if (state.loadError) {
      wrap.hidden = false;
      text.textContent = state.loadError;
    } else if (state.data && FMT.ungradedPicks(state.data.models) > 0) {
      wrap.hidden = false;
      wrap.classList.add("info");
      text.textContent = FMT.UNGRADED_MSG;
    }
  }

  function renderMeta() {
    // The server never answers past the day its data was built, so say so instead of quietly showing yesterday.
    const today = DATES.todayMelbourneIso();
    const behind = state.data && $("date-to").value === today && state.data.range.to && state.data.range.to < today;
    $("generated-at").textContent = behind ? "Today isn't in the data yet. Showing up to " + state.data.range.to + "." : "";
    const dm = $("data-meta");
    dm.textContent = state.data && state.data.meta ? formatMetaBlock(state.data.meta) : "";
    dm.hidden = !dm.textContent;
    if (!state.data) {
      $("range-label").textContent = "";
      return;
    }
    const fromLbl = state.allTime ? "All time" : state.data.range.from;
    $("range-label").textContent = fromLbl + " → " + state.data.range.to;
  }

  function renderSummary() {
    const root = $("summary-cards");
    root.replaceChildren();
    for (const id of CFG.MODELS) {
      const s = state.data.models[id].summary;
      const card = document.createElement("article");
      card.className = "card model-card " + id;
      const name = document.createElement("p");
      name.className = "tag";
      name.textContent = CFG.MODEL_LABELS[id];
      const pl = document.createElement("p");
      pl.className = "stats-row";
      const plStrong = document.createElement("strong");
      plStrong.className = plClass(s.pl_units);
      plStrong.textContent = fmtPl(s.pl_units) + " u";
      pl.append("P&L ", plStrong);
      card.append(name, pl);
      if (s.hyp) {
        const hyp = document.createElement("p");
        hyp.className = "summary-hyp";
        hyp.textContent =
          "Flat 1u: " +
          fmtPl(s.hyp.pl_units) +
          "u · ROI " +
          FMT.formatPctWithN(s.hyp.roi_pct, FMT.hypSampleN(s.hyp, s.bets), { signed: true });
        card.append(hyp);
      }
      const counts = document.createElement("p");
      counts.className = "card-meta";
      counts.textContent = FMT.formatPicksStaked(s.picks, s.bets);
      card.append(counts);
      const row = document.createElement("div");
      row.className = "stats-row";
      row.append(
        textStat("Strike", FMT.formatPctWithN(s.strike_pct, s.bets)),
        textStat("ROI", FMT.formatPctWithN(s.roi_pct, s.bets, { signed: true })),
        textStat("Bets", String(s.bets)),
        textStat("Staked", fmt(s.staked_units) + " u")
      );
      card.append(row);
      if (FMT.isSmallSample(s.bets)) card.append(smallSampleTag());
      root.appendChild(card);
    }
  }

  function textStat(label, value) {
    const span = document.createElement("span");
    span.textContent = label + ": " + value;
    return span;
  }

  function modelStrokeColor(id) {
    if (id === "with_price") return "var(--m-with)";
    if (id === "without_price") return "var(--m-without)";
    return "var(--m-agree)";
  }

  function renderCumUnitsChart(svg, modelsRoot, options) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const primary = options && options.primary;
    const faintOthers = !!(options && options.faintOthers);
    const valueField =
      options && options.valueField === "hyp_cum_units" ? "hyp_cum_units" : "cum_units";
    const pointMap = (rows) =>
      (rows || [])
        .filter((d) => d.date)
        .map((d) => ({
          date: d.date,
          cum_units: Number.isFinite(d[valueField]) ? d[valueField] : 0,
        }));
    const series = CFG.MODELS.map((id) => {
      const parts = CAL.partitionDailyByReconstructed((modelsRoot[id] && modelsRoot[id].daily) || []);
      return { id, color: modelStrokeColor(id), points: pointMap(parts.frozen) };
    });
    if (options && options.includeReconstructed) {
      CFG.MODELS.forEach((id) => {
        const parts = CAL.partitionDailyByReconstructed((modelsRoot[id] && modelsRoot[id].daily) || []);
        series.push({
          id: id + "-recon",
          color: modelStrokeColor(id),
          dashed: true,
          points: pointMap(parts.reconstructed),
        });
      });
    }
    const allDates = [];
    const dateSet = new Set();
    series.forEach((s) => s.points.forEach((p) => { if (!dateSet.has(p.date)) { dateSet.add(p.date); allDates.push(p.date); } }));
    allDates.sort();
    if (!allDates.length) {
      const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("x", "8");
      t.setAttribute("y", "24");
      t.setAttribute("class", "chart-label");
      t.textContent = "No daily data in range.";
      svg.appendChild(t);
      return;
    }
    const w = 640;
    const h = 200;
    const pad = { l: 40, r: 12, t: 12, b: 28 };
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    let ymin = 0;
    let ymax = 0;
    series.forEach((s) => s.points.forEach((p) => {
      ymin = Math.min(ymin, p.cum_units);
      ymax = Math.max(ymax, p.cum_units);
    }));
    if (ymin === ymax) { ymin -= 1; ymax += 1; }
    const xAt = (i) => pad.l + (i / Math.max(allDates.length - 1, 1)) * (w - pad.l - pad.r);
    const yAt = (v) => pad.t + (1 - (v - ymin) / (ymax - ymin)) * (h - pad.t - pad.b);
    const zeroY = yAt(0);
    const zero = document.createElementNS("http://www.w3.org/2000/svg", "line");
    zero.setAttribute("x1", String(pad.l));
    zero.setAttribute("x2", String(w - pad.r));
    zero.setAttribute("y1", String(zeroY));
    zero.setAttribute("y2", String(zeroY));
    zero.setAttribute("stroke", "var(--line)");
    svg.appendChild(zero);
    series.forEach((s) => {
      const byDate = new Map(s.points.map((p) => [p.date, p.cum_units]));
      let pathStr = "";
      allDates.forEach((date, i) => {
        if (!byDate.has(date)) return;
        const v = byDate.get(date);
        const seg = xAt(i).toFixed(1) + " " + yAt(v).toFixed(1);
        pathStr += (pathStr ? " L " : "M ") + seg;
      });
      if (!pathStr) return;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathStr.trim());
      path.setAttribute("fill", "none");
      const isPrimary = !primary || primary === s.id;
      path.setAttribute("stroke", s.color);
      path.setAttribute("stroke-width", isPrimary && !s.dashed ? "2.5" : "1.2");
      path.setAttribute("opacity", s.dashed ? "0.7" : faintOthers && primary && !isPrimary ? "0.35" : "1");
      if (s.dashed) path.setAttribute("stroke-dasharray", "5 4");
      svg.appendChild(path);
    });
    const y0 = document.createElementNS("http://www.w3.org/2000/svg", "text");
    y0.setAttribute("x", "4");
    y0.setAttribute("y", String(pad.t + 4));
    y0.setAttribute("class", "chart-label");
    y0.textContent = fmt(ymax, 0);
    svg.appendChild(y0);
    const y1 = document.createElementNS("http://www.w3.org/2000/svg", "text");
    y1.setAttribute("x", "4");
    y1.setAttribute("y", String(h - pad.b));
    y1.setAttribute("class", "chart-label");
    y1.textContent = fmt(ymin, 0);
    svg.appendChild(y1);
  }

  function renderBankrollChart() {
    const flat = state.bankrollMode === "flat";
    const showRecon = state.includeReconstructed && state.reconstructedAvailable === true;
    renderCumUnitsChart($("bankroll-chart"), state.data.models, {
      valueField: flat ? "hyp_cum_units" : "cum_units",
      includeReconstructed: showRecon,
    });
    const reconLegend = $("recon-chart-legend");
    if (reconLegend) {
      reconLegend.hidden = !showRecon;
      const text = $("recon-chart-legend-text");
      if (text) text.textContent = FMT.RECON_CHART_LABEL;
    }
  }

  async function loadStakedOnly() {
    if (!signedIn()) return;
    state.stakedLoading = true;
    state.stakedNotLive = false;
    state.stakedError = "";
    renderStakedSection();
    const to = DATES.todayMelbourneIso();
    const from = CFG.STAKED_ONLY_FROM;
    const result = await fetchModelStats(from, to, { stakedOnly: true });
    state.stakedLoading = false;
    if (result.auth) return;
    if (result.notLive || result.notConfigured) {
      if (result.notConfigured) state.notConfigured = true;
      state.stakedNotLive = true;
      state.stakedData = null;
      renderStakedSection();
      return;
    }
    if (!result.ok) {
      state.stakedError = result.error || "Could not load staked stats.";
      state.stakedData = null;
      renderStakedSection();
      return;
    }
    state.stakedData = result.data;
    state.stakedNotLive = false;
    state.stakedError = "";
    renderStakedSection();
  }

  function renderStakedSection() {
    const wrap = $("staked-section");
    if (!wrap) return;
    $("staked-load").hidden = !state.stakedLoading;
    const err = $("staked-error");
    const errText = $("staked-error-text");
    err.hidden = true;
    errText.textContent = "";
    if (state.stakedNotLive) {
      err.hidden = false;
      err.classList.add("info");
      errText.textContent = state.notConfigured ? NOT_CONFIGURED_MSG : UNAVAILABLE_MSG;
    } else if (state.stakedError) {
      err.hidden = false;
      err.classList.remove("info");
      errText.textContent = state.stakedError;
    }
    const body = $("staked-panel-body");
    const hasData = state.stakedData && !state.stakedNotLive && !state.stakedError;
    body.hidden = !hasData || state.stakedLoading;
    if (!hasData) {
      $("staked-empty").hidden = true;
      $("staked-chart").replaceChildren();
      return;
    }
    const model = state.stakedModel;
    const summary = state.stakedData.models[model].summary;
    document.querySelectorAll("[data-staked-model]").forEach((btn) => {
      btn.classList.toggle("on", btn.getAttribute("data-staked-model") === model);
    });
    const stats = $("staked-stats");
    stats.replaceChildren();
    const pl = document.createElement("strong");
    pl.className = plClass(summary.pl_units);
    pl.textContent = fmtPl(summary.pl_units) + " u";
    stats.append(
      "P&L ",
      pl,
      " · ROI " + FMT.formatPctWithN(summary.roi_pct, summary.bets, { signed: true }) + " · Bets " + summary.bets
    );
    if (summary.bets > 0) {
      stats.append(" · Strike " + FMT.formatPctWithN(summary.strike_pct, summary.bets));
    }
    if (FMT.isSmallSample(summary.bets)) {
      stats.append(" ");
      stats.append(smallSampleTag());
    }
    const empty = $("staked-empty");
    const chart = $("staked-chart");
    if (!summary.bets) {
      empty.textContent = summary.picks > 0 ? FMT.STAKED_UNGRADED_MSG : FMT.STAKED_EMPTY_MSG;
      empty.hidden = false;
      chart.hidden = true;
      chart.replaceChildren();
      return;
    }
    empty.hidden = true;
    chart.hidden = false;
    renderCumUnitsChart(chart, state.stakedData.models, { primary: model, faintOthers: true });
  }

  /** Breakdown field for a tab. Stake size = by_stake_bracket (2u/1u/0.5u/no bet). Threshold = by_threshold
   *  (9 fixed 7am win-chance bands) or by_min_threshold (cumulative "at or above" cuts). */
  function breakdownKey(tab, thresholdMode) {
    if (tab === "price_band") return "by_price_band";
    if (tab === "track") return "by_track";
    if (tab === "threshold") return thresholdMode === "min" ? "by_min_threshold" : "by_threshold";
    return "by_stake_bracket";
  }

  function renderBreakdown() {
    const model = state.breakdownModel;
    const tab = state.breakdownTab;
    const m = state.data.models[model];
    const isThreshold = tab === "threshold";
    const rows = m[breakdownKey(tab, state.thresholdMode)] || [];
    const tbody = $("breakdown-body");
    const head = $("breakdown-head");
    $("thresh-mode").hidden = !isThreshold;
    $("thresh-note").hidden = !isThreshold;
    document.querySelectorAll("[data-thresh-mode]").forEach((btn) => {
      btn.classList.toggle("on", btn.getAttribute("data-thresh-mode") === state.thresholdMode);
    });
    const showHyp = isThreshold || breakdownRowsHaveHyp(rows);
    head.replaceChildren();
    const headTr = document.createElement("tr");
    const cols = isThreshold
      ? ["Win chance", "Picks", "Bets", "Wins", "Strike %", "P&L u", "ROI %"]
      : ["Label", "Bets", "Wins", "Strike %", "P&L u", "ROI %"];
    cols.forEach((h) => {
      const th = document.createElement("th");
      th.textContent = h;
      headTr.append(th);
    });
    if (showHyp) {
      (isThreshold ? ["Flat n", "Flat strike %", "Flat P&L", "Flat ROI %"] : ["Flat P&L", "Flat ROI %"]).forEach((h) => {
        const th = document.createElement("th");
        th.textContent = h;
        headTr.append(th);
      });
    }
    head.append(headTr);
    tbody.replaceChildren();
    if (!rows.length) {
      $("breakdown-empty").hidden = false;
      $("breakdown-empty").textContent = isThreshold
        ? "No threshold rows yet. They arrive with the new TipBot stats."
        : "No rows in this breakdown.";
      return;
    }
    $("breakdown-empty").hidden = true;
    const fields = isThreshold
      ? ["label", "picks", "bets", "wins", "strike_pct", "pl_units", "roi_pct"]
      : ["label", "bets", "wins", "strike_pct", "pl_units", "roi_pct"];
    rows.forEach((r) => {
      const tr = document.createElement("tr");
      if (isThreshold && !r.bets) tr.classList.add("row-nobet");
      fields.forEach((col) => {
        const td = document.createElement("td");
        if (col === "strike_pct") td.textContent = r.bets ? FMT.formatPctWithN(r[col], r.bets) : "—";
        else if (col === "roi_pct") td.textContent = r.bets ? FMT.formatPctWithN(r[col], r.bets, { signed: true }) : "—";
        else if (col === "pl_units") {
          td.textContent = r.bets ? fmtPl(r[col]) : "—";
          td.className = plClass(r[col]);
        } else td.textContent = String(r[col] == null ? 0 : r[col]);
        tr.appendChild(td);
      });
      if (showHyp) {
        const hp = r.hyp || {};
        const n = FMT.hypSampleN(hp, r.bets);
        if (isThreshold) {
          const tdN = document.createElement("td");
          tdN.textContent = String(hp.bets || 0);
          tr.append(tdN);
          const tdS = document.createElement("td");
          tdS.textContent = hp.bets ? FMT.formatPctWithN(hp.strike_pct, n) : "—";
          tr.append(tdS);
        }
        const tdPl = document.createElement("td");
        tdPl.textContent = fmtPl(hp.pl_units);
        tdPl.className = plClass(hp.pl_units);
        tr.append(tdPl);
        const tdRoi = document.createElement("td");
        tdRoi.textContent = FMT.formatPctWithN(hp.roi_pct, n, { signed: true });
        tr.append(tdRoi);
      }
      tbody.appendChild(tr);
    });
    document.querySelectorAll("[data-break-tab]").forEach((btn) => {
      btn.classList.toggle("on", btn.getAttribute("data-break-tab") === tab);
    });
    document.querySelectorAll("[data-break-model]").forEach((btn) => {
      btn.classList.toggle("on", btn.getAttribute("data-break-model") === model);
    });
  }

  function renderWeekday() {
    const model = state.weekdayModel;
    const rows = state.data.models[model].by_weekday || [];
    const tbody = $("weekday-body");
    const head = $("weekday-head");
    const showFlat = rows.some((r) => r.hyp_pl_units || r.hyp_roi_pct);
    head.replaceChildren();
    const headTr = document.createElement("tr");
    (showFlat
      ? ["Day", "Picks", "Bets", "Wins", "P&L u", "ROI %", "Flat u", "Flat ROI %"]
      : ["Day", "Picks", "Bets", "Wins", "P&L u", "ROI %"]
    ).forEach((h) => {
      const th = document.createElement("th");
      th.textContent = h;
      headTr.append(th);
    });
    head.append(headTr);
    tbody.replaceChildren();
    document.querySelectorAll("[data-weekday-model]").forEach((btn) => {
      btn.classList.toggle("on", btn.getAttribute("data-weekday-model") === model);
    });
    if (!rows.length) {
      $("weekday-empty").hidden = false;
      return;
    }
    $("weekday-empty").hidden = true;
    rows.forEach((r) => {
      const tr = document.createElement("tr");
      if (CAL.isRacingWeekdayHighlight(r.label)) tr.classList.add("weekday-highlight");
      const labelTd = document.createElement("td");
      labelTd.textContent = r.label;
      if (CAL.isRacingWeekdayHighlight(r.label)) {
        const tag = document.createElement("span");
        tag.className = "meet-tag";
        tag.textContent = "meet";
        labelTd.append(tag);
      }
      tr.append(labelTd);
      [r.picks, r.bets, r.wins].forEach((v) => {
        const td = document.createElement("td");
        td.textContent = String(v);
        tr.append(td);
      });
      const plTd = document.createElement("td");
      plTd.textContent = fmtPl(r.pl_units);
      plTd.className = plClass(r.pl_units);
      tr.append(plTd);
      const roiTd = document.createElement("td");
      roiTd.textContent = FMT.formatPctWithN(r.roi_pct, r.bets, { signed: true });
      tr.append(roiTd);
      if (showFlat) {
        const hTd = document.createElement("td");
        hTd.textContent = fmtPl(r.hyp_pl_units);
        hTd.className = plClass(r.hyp_pl_units);
        tr.append(hTd);
        const hrTd = document.createElement("td");
        hrTd.textContent = FMT.formatPctWithN(
          r.hyp_roi_pct,
          FMT.hypSampleN(r.hyp, r.picks || r.bets),
          { signed: true }
        );
        tr.append(hrTd);
      }
      tbody.appendChild(tr);
    });
  }

  function renderRecent() {
    const model = $("recent-model").value;
    const mblock = state.data.models[model];
    const recent = mblock.recent;
    const showHyp = modelShowsHyp(mblock);
    const head = $("recent-head");
    head.replaceChildren();
    const headTr = document.createElement("tr");
    (showHyp
      ? ["Date", "Track", "R", "Horse", "Price", "Stake", "Result", "P&L", "Flat 1u"]
      : ["Date", "Track", "R", "Horse", "Price", "Stake", "Result", "P&L"]
    ).forEach((h) => {
      const th = document.createElement("th");
      th.textContent = h;
      headTr.append(th);
    });
    head.append(headTr);
    const strip = $("recent-strip");
    strip.replaceChildren();
    recent.forEach((r) => {
      const dot = document.createElement("span");
      dot.className = r.result;
      dot.title = r.result;
      strip.appendChild(dot);
    });
    const tbody = $("recent-body");
    tbody.replaceChildren();
    if (!recent.length) {
      $("recent-empty").hidden = false;
      return;
    }
    $("recent-empty").hidden = true;
    recent.forEach((r) => {
      const noBet = !r.stake_units;
      const tr = document.createElement("tr");
      if (noBet) tr.classList.add("no-bet");
      if (r.reconstructed) tr.classList.add("reconstructed");
      const dateTd = document.createElement("td");
      dateTd.append(r.date);
      if (r.reconstructed) {
        const tag = document.createElement("span");
        tag.className = "recon-tag";
        tag.textContent = "reconstructed";
        dateTd.append(tag);
      }
      tr.appendChild(dateTd);
      const cols = [
        r.track,
        String(r.race_no),
        r.horse,
        fmt(r.price, 2),
        noBet ? "0u" : fmt(r.stake_units, 1),
      ];
      cols.forEach((c, i) => {
        const td = document.createElement("td");
        td.textContent = c;
        if (i === 4 && noBet) td.classList.add("stake-zero");
        tr.appendChild(td);
      });
      const resTd = document.createElement("td");
      resTd.textContent = noBet ? "no bet" : r.result;
      resTd.className = noBet ? "stake-zero" : "result-" + r.result;
      tr.appendChild(resTd);
      const plTd = document.createElement("td");
      plTd.textContent = noBet ? "—" : fmtPl(r.pl_units);
      if (!noBet) plTd.className = plClass(r.pl_units);
      tr.appendChild(plTd);
      if (showHyp) {
        const hTd = document.createElement("td");
        hTd.textContent = fmtPl(r.hyp_pl_units);
        hTd.className = plClass(r.hyp_pl_units);
        tr.appendChild(hTd);
      }
      tbody.appendChild(tr);
    });
  }

  function monthTitle(ym) {
    const { y, m } = CAL.parseYm(ym);
    return new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric", timeZone: "UTC" }).format(
      new Date(Date.UTC(y, m - 1, 1))
    );
  }

  function modelMiniLabel(id) {
    if (id === "with_price") return "W";
    if (id === "without_price") return "WO";
    return "A";
  }

  function miniCellText(slice) {
    if (!slice || !slice.bets) return "";
    return fmtPl(slice.pl_units) + " " + slice.wins + "/" + slice.bets;
  }

  function renderCalendar() {
    if (!state.data || !state.joinedByDate) return;
    const ym = state.calendarMonth || state.rangeTo.slice(0, 7);
    $("cal-month-label").textContent = monthTitle(ym);
    const prev = CAL.ymAdd(ym, -1);
    const next = CAL.ymAdd(ym, 1);
    $("cal-prev").disabled = !CAL.monthOverlapsRange(prev, state.rangeFrom, state.rangeTo);
    $("cal-next").disabled = !CAL.monthOverlapsRange(next, state.rangeFrom, state.rangeTo);
    const grid = $("cal-grid");
    grid.replaceChildren();
    const cells = CAL.buildMonthGrid(ym);
    const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    dow.forEach((d) => {
      const h = document.createElement("div");
      h.className = "cal-dow";
      h.textContent = d;
      grid.appendChild(h);
    });
    cells.forEach((iso) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cal-day";
      if (!iso) {
        cell.classList.add("cal-pad");
        cell.disabled = true;
        cell.tabIndex = -1;
        grid.appendChild(cell);
        return;
      }
      const inRange = CAL.dateInRange(iso, state.rangeFrom, state.rangeTo);
      const dayNum = iso.slice(8, 10).replace(/^0/, "");
      cell.dataset.date = iso;
      if (!inRange) cell.classList.add("cal-out");
      const num = document.createElement("span");
      num.className = "cal-num";
      num.textContent = dayNum;
      cell.appendChild(num);
      const day = state.joinedByDate.get(iso);
      if (day && day.reconstructed && inRange) {
        cell.classList.add("cal-reconstructed");
        const rec = document.createElement("span");
        rec.className = "cal-recon-tag";
        rec.textContent = "reconstructed";
        cell.appendChild(rec);
      }
      if (day && inRange) {
        const hasAny = CFG.MODELS.some((id) => day[id] && (day[id].bets || day[id].picks));
        if (hasAny) {
          const models = document.createElement("div");
          models.className = "cal-models";
          CFG.MODELS.forEach((id) => {
            const slice = day[id];
            const row = document.createElement("div");
            row.className = "cal-mini";
            if (!slice || !slice.bets) {
              row.classList.add("neutral");
              const lab = document.createElement("span");
              lab.className = "cal-lab";
              lab.textContent = modelMiniLabel(id);
              const val = document.createElement("span");
              val.className = "cal-val";
              val.textContent = "—";
              row.append(lab, val);
              models.appendChild(row);
              return;
            }
            row.classList.add(CAL.plTone(slice.pl_units, slice.bets));
            const lab = document.createElement("span");
            lab.className = "cal-lab";
            lab.textContent = modelMiniLabel(id);
            const val = document.createElement("span");
            val.className = "cal-val";
            const pl = document.createElement("span");
            pl.className = "cal-pl";
            pl.textContent = fmtPl(slice.pl_units);
            const wl = document.createElement("span");
            wl.className = "cal-wl";
            wl.textContent = " " + slice.wins + "/" + slice.bets;
            val.append(pl, wl);
            row.title = CFG.MODEL_LABELS[id] + ": " + miniCellText(slice) + "u";
            row.append(lab, val);
            models.appendChild(row);
          });
          cell.appendChild(models);
          cell.classList.add("cal-has-data");
        }
      }
      if (inRange) {
        cell.addEventListener("click", () => openDaySheet(iso));
      } else {
        cell.disabled = true;
      }
      grid.appendChild(cell);
    });
    const legend = $("cal-recon-legend");
    if (legend) {
      const show = CFG.MODELS && state.joinedByDate
        ? [...state.joinedByDate.values()].some((d) => d.reconstructed && String(d.date).slice(0, 7) === ym)
        : false;
      legend.hidden = !show;
    }
  }

  function openDaySheet(date) {
  const day = state.joinedByDate.get(date) || {
      date,
      with_price: null,
      without_price: null,
      agree: null,
    };
    $("day-sheet-title").textContent = date;
    const body = $("day-sheet-body");
    body.replaceChildren();
    if (day.reconstructed) {
      const rec = document.createElement("p");
      rec.className = "hint recon-label";
      rec.textContent = "Reconstructed";
      body.appendChild(rec);
    }
    CFG.MODELS.forEach((id) => {
      const slice = day[id];
      const card = document.createElement("div");
      card.className = "day-model card";
      const h = document.createElement("h3");
      h.textContent = CFG.MODEL_LABELS[id];
      card.appendChild(h);
      if (!slice || (!slice.bets && !slice.picks)) {
        const p = document.createElement("p");
        p.className = "muted";
        p.textContent = "No picks this day.";
        card.appendChild(p);
      } else {
        const strike = CAL.dailyStrikePct(slice.bets, slice.wins);
        const stats = document.createElement("p");
        stats.className = "stats-row sheet-stats";
        const parts = [
          "Picks " + (slice.picks || 0),
          "Bets " + slice.bets,
          "Wins " + slice.wins,
        ];
        if (slice.bets) parts.push("Losses " + (slice.losses || 0));
        if (slice.bets) parts.push("Strike " + fmtPct(strike));
        stats.append(parts.join(" · "));
        card.appendChild(stats);
        const plLine = document.createElement("p");
        plLine.className = "stats-row";
        plLine.append("Real ");
        const strong = document.createElement("strong");
        strong.className = plClass(slice.pl_units);
        strong.textContent = fmtPl(slice.pl_units) + "u";
        plLine.append(strong);
        if (slice.hyp_pl_units || slice.bets || slice.hyp_bets) {
          plLine.append(" · Flat 1u ");
          const hyp = document.createElement("strong");
          hyp.className = plClass(slice.hyp_pl_units);
          hyp.textContent = fmtPl(slice.hyp_pl_units) + "u";
          plLine.append(hyp);
          if (slice.hyp_bets) plLine.append(" (" + (slice.hyp_wins || 0) + "/" + slice.hyp_bets + " won)");
        }
        card.appendChild(plLine);
      }
      const recents = (state.data.models[id].recent || []).filter((r) => r.date === date);
      if (recents.length) {
        const sub = document.createElement("p");
        sub.className = "muted";
        sub.textContent = "Bets (" + recents.length + ")";
        card.appendChild(sub);
        const list = document.createElement("ul");
        list.className = "day-bets";
        recents.forEach((r) => {
          const li = document.createElement("li");
          li.textContent =
            "R" +
            r.race_no +
            " " +
            r.horse +
            " @ " +
            fmt(r.price, 2) +
            " · " +
            r.result +
            " · " +
            fmtPl(r.pl_units) +
            "u" +
            (r.reconstructed ? " · reconstructed" : "");
          list.appendChild(li);
        });
        card.appendChild(list);
      }
      body.appendChild(card);
    });
    $("day-sheet").hidden = false;
    document.body.classList.add("sheet-open");
  }

  function closeDaySheet() {
    $("day-sheet").hidden = true;
    document.body.classList.remove("sheet-open");
  }

  function renderHeadToHead() {
    const hh = state.data.head_to_head;
    const tbody = $("h2h-body");
    tbody.replaceChildren();
    hh.days.forEach((d) => {
      const tr = document.createElement("tr");
      if (d.reconstructed) tr.classList.add("reconstructed");
      [d.date, fmtPl(d.with_price), fmtPl(d.without_price), fmtPl(d.agree)].forEach((c, i) => {
        const td = document.createElement("td");
        if (i === 0 && d.reconstructed) {
          td.append(c);
          const tag = document.createElement("span");
          tag.className = "recon-tag";
          tag.textContent = "reconstructed";
          td.append(tag);
        } else {
          td.textContent = c;
        }
        if (i > 0) td.className = plClass([d.with_price, d.without_price, d.agree][i - 1]);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    const dr = hh.disagree_races;
    $("disagree-summary").textContent =
      "Disagree races: " + dr.count + " · with_price won " + dr.with_wins + " · without_price won " + dr.without_wins;
  }

  function renderAll() {
    renderStatus();
    renderMeta();
    renderSummary();
    renderCalendar();
    renderBankrollChart();
    renderBreakdown();
    renderWeekday();
    renderRecent();
    renderHeadToHead();
    document.querySelectorAll("[data-bank-mode]").forEach((btn) => {
      btn.classList.toggle("on", btn.getAttribute("data-bank-mode") === state.bankrollMode);
    });
  }

  function updatePresetChips() {
    document.querySelectorAll("[data-preset]").forEach((btn) => {
      const p = btn.getAttribute("data-preset");
      if (p === "all") {
        btn.classList.toggle("on", state.allTime);
        return;
      }
      if (state.allTime) {
        btn.classList.toggle("on", false);
        return;
      }
      const to = state.rangeTo;
      const from = state.rangeFrom;
      if (!to || !from || from === "all") {
        btn.classList.toggle("on", false);
        return;
      }
      const days = Math.round((new Date(to) - new Date(from)) / 86400000) + 1;
      btn.classList.toggle("on", Number(p) === days);
    });
  }

  function applyAllTime() {
    state.allTime = true;
    state.rangeFrom = "all";
    const to = DATES.todayMelbourneIso();
    state.rangeTo = to;
    $("date-to").value = to;
    syncRangeInputs();
    updatePresetChips();
    reload();
  }

  function applyPreset(days) {
    state.allTime = false;
    const to = DATES.todayMelbourneIso();
    const from = DATES.addCalendarDays(to, -(days - 1));
    state.rangeFrom = from;
    state.rangeTo = to;
    $("date-from").value = from;
    $("date-to").value = to;
    syncRangeInputs();
    updatePresetChips();
    reload();
  }

  function bindEvents() {
    $("btn-signout").addEventListener("click", signOutAndShowGate);
    $("btn-discord").addEventListener("click", () => {
      // 403 "Sign in again": drop only this page's key so the fresh session is used; a shared Black Book token stays.
      if (state.forbidden) API.clearPrimaryToken(localStorage);
    });
    document.querySelectorAll("[data-thresh-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.thresholdMode = btn.getAttribute("data-thresh-mode");
        renderBreakdown();
      });
    });
    $("btn-banner-change-token").addEventListener("click", signOutAndShowGate);
    $("btn-apply-range").addEventListener("click", () => {
      if (!state.allTime) state.rangeFrom = $("date-from").value;
      state.rangeTo = $("date-to").value;
      reload();
    });
    const reconToggle = $("toggle-reconstructed");
    if (reconToggle) {
      reconToggle.checked = state.includeReconstructed;
      reconToggle.addEventListener("change", () => {
        state.includeReconstructed = reconToggle.checked;
        setIncludeReconstructed(state.includeReconstructed);
        reload();
      });
    }
    $("date-from").addEventListener("change", () => {
      state.allTime = false;
      syncRangeInputs();
      updatePresetChips();
    });
    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = btn.getAttribute("data-preset");
        if (p === "all") applyAllTime();
        else applyPreset(Number(p));
      });
    });
    document.querySelectorAll("[data-bank-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.bankrollMode = btn.getAttribute("data-bank-mode");
        renderBankrollChart();
        document.querySelectorAll("[data-bank-mode]").forEach((b) => {
          b.classList.toggle("on", b.getAttribute("data-bank-mode") === state.bankrollMode);
        });
      });
    });
    document.querySelectorAll("[data-weekday-model]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.weekdayModel = btn.getAttribute("data-weekday-model");
        renderWeekday();
      });
    });
    document.querySelectorAll("[data-break-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.breakdownTab = btn.getAttribute("data-break-tab");
        renderBreakdown();
      });
    });
    document.querySelectorAll("[data-break-model]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.breakdownModel = btn.getAttribute("data-break-model");
        renderBreakdown();
      });
    });
    document.querySelectorAll("[data-staked-model]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.stakedModel = btn.getAttribute("data-staked-model");
        renderStakedSection();
      });
    });
    $("recent-model").addEventListener("change", renderRecent);
    $("cal-prev").addEventListener("click", () => {
      const prev = CAL.ymAdd(state.calendarMonth, -1);
      if (CAL.monthOverlapsRange(prev, state.rangeFrom, state.rangeTo)) {
        state.calendarMonth = prev;
        renderCalendar();
      }
    });
    $("cal-next").addEventListener("click", () => {
      const next = CAL.ymAdd(state.calendarMonth, 1);
      if (CAL.monthOverlapsRange(next, state.rangeFrom, state.rangeTo)) {
        state.calendarMonth = next;
        renderCalendar();
      }
    });
    $("day-sheet-close").addEventListener("click", closeDaySheet);
    $("day-sheet-backdrop").addEventListener("click", closeDaySheet);
  }


  /* ---------- Best pick of the day + ladder (independent of the main stats requests) ---------- */

  function bestPicksRange() {
    const to = DATES.todayMelbourneIso();
    const floor = DATES.addCalendarDays(to, -364);
    const from = CFG.BEST_PICKS_FROM > floor ? CFG.BEST_PICKS_FROM : floor;
    return { from: from > to ? to : from, to };
  }

  /** GET /api/model-stats/best-picks. Any failure only shows a message in this section. */
  async function loadBestPicks() {
    if (!signedIn() || !BP) return;
    state.bp.loading = true;
    state.bp.error = "";
    renderBestPicks();
    const { from, to } = bestPicksRange();
    let days = null;
    let error = "";
    if (isDemoMode()) {
      days = BP.normaliseBestPicks(BP.demoBestPicks(from, to));
    } else {
      let res;
      try {
        res = await API.requestModelStats(API.buildBestPicksUrl(CFG.API_BASE, from, to), state.token);
      } catch (e) {
        res = { kind: "error", data: {} };
      }
      if (res.kind === "signin") { state.bp.loading = false; handleUnauthorised(); return; }
      if (res.kind === "forbidden") { state.bp.loading = false; handleForbidden(); return; }
      if (res.kind === "ok") days = BP.normaliseBestPicks(res.data);
      else error = BP_UNAVAILABLE_MSG;
    }
    state.bp.loading = false;
    state.bp.error = error;
    state.bp.days = error ? null : days;
    if (days && !state.bp.month) {
      const last = days.length ? days[days.length - 1].date : to;
      state.bp.month = last.slice(0, 7);
    }
    renderBestPicks();
  }

  function bpDayMap() {
    return new Map((state.bp.days || []).map((d) => [d.date, d]));
  }

  function bpTone(pick) {
    if (!pick) return "bp-none";
    if (pick.result === "won") return "bp-won";
    if (pick.result === "lost") return "bp-lost";
    if (pick.result === "pending") return "bp-pending";
    return "bp-void";
  }

  function fmtPrice(p) {
    return Number.isFinite(p) ? "@" + p.toFixed(2) : "";
  }

  function fmtMoney(n) {
    if (!Number.isFinite(n)) return "—";
    const sign = n < 0 ? "-" : "";
    return sign + "$" + Math.abs(n).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function shortDate(iso) {
    const p = String(iso).split("-").map(Number);
    return new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(p[0], p[1] - 1, p[2]))
    );
  }

  function resultLabel(code) {
    return { won: "Won", lost: "Lost", scratched: "Scratched", abandoned: "Abandoned", void: "Void", pending: "Pending", none: "No pick" }[code] || code;
  }

  function renderBestPicks() {
    const section = $("bestpick-section");
    if (!section) return;
    $("bp-load").hidden = !state.bp.loading;
    const err = $("bp-error");
    err.hidden = !state.bp.error;
    $("bp-error-text").textContent = state.bp.error || "";
    const has = !!state.bp.days && !state.bp.error;
    $("bp-body").hidden = !has || state.bp.loading;
    $("ladder-section").hidden = !has || state.bp.loading;
    $("placemulti-section").hidden = true;
    if (!has) return;
    if (!state.bp.days.some((d) => d.pick)) {
      err.hidden = false;
      $("bp-error-text").textContent = "No best picks yet in this range.";
    }
    renderBpCalendar();
    renderLadder();
    renderPlaceMulti();
  }

  function renderBpCalendar() {
    const days = state.bp.days || [];
    const { from, to } = bestPicksRange();
    const ym = state.bp.month || to.slice(0, 7);
    $("bp-month-label").textContent = monthTitle(ym);
    $("bp-prev").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, -1), from, to);
    $("bp-next").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, 1), from, to);
    const map = bpDayMap();
    const grid = $("bp-grid");
    grid.replaceChildren();
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => {
      const h = document.createElement("div");
      h.className = "cal-dow";
      h.textContent = d;
      grid.appendChild(h);
    });
    CAL.buildMonthGrid(ym).forEach((iso) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cal-day bp-day";
      if (!iso) {
        cell.classList.add("cal-pad");
        cell.disabled = true;
        cell.tabIndex = -1;
        grid.appendChild(cell);
        return;
      }
      const num = document.createElement("span");
      num.className = "cal-num";
      num.textContent = iso.slice(8, 10).replace(/^0/, "");
      cell.appendChild(num);
      cell.dataset.date = iso;
      const day = map.get(iso);
      const inRange = CAL.dateInRange(iso, from, to);
      if (day && day.pick) {
        const p = day.pick;
        cell.classList.add("cal-has-data", bpTone(p));
        const horse = document.createElement("span");
        horse.className = "bp-horse";
        horse.textContent = p.horse;
        const price = document.createElement("span");
        price.className = "bp-price";
        price.textContent = fmtPrice(p.price);
        cell.append(horse, price);
        cell.title = p.horse + " " + fmtPrice(p.price) + " · " + resultLabel(p.result);
        cell.addEventListener("click", () => openBestPickSheet(iso));
      } else if (day && inRange) {
        cell.classList.add("bp-none");
        const none = document.createElement("span");
        none.className = "bp-price";
        none.textContent = "no pick";
        cell.appendChild(none);
        cell.addEventListener("click", () => openBestPickSheet(iso));
      } else {
        if (!inRange) cell.classList.add("cal-out");
        cell.disabled = true;
      }
      grid.appendChild(cell);
    });
  }

  function sheetLine(label, value, cls) {
    const p = document.createElement("p");
    p.className = "stats-row bp-line";
    const l = document.createElement("span");
    l.className = "muted";
    l.textContent = label + " ";
    const v = document.createElement("strong");
    if (cls) v.className = cls;
    v.textContent = value;
    p.append(l, v);
    return p;
  }

  function openBestPickSheet(date) {
    const day = bpDayMap().get(date);
    $("day-sheet-title").textContent = "Best pick · " + shortDate(date);
    const body = $("day-sheet-body");
    body.replaceChildren();
    const card = document.createElement("div");
    card.className = "day-model card";
    if (!day || !day.pick) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "No best pick this day.";
      card.appendChild(p);
    } else {
      const p = day.pick;
      const h = document.createElement("h3");
      h.textContent = p.horse;
      card.appendChild(h);
      const race = [p.track, Number.isFinite(p.race_no) ? "R" + p.race_no : ""].filter(Boolean).join(" ");
      card.appendChild(sheetLine("Race", race || "—"));
      const stage = BP.stageLabel(p.stage);
      const priceLine = sheetLine("Price", Number.isFinite(p.price) ? p.price.toFixed(2) : "—");
      if (stage) {
        const note = document.createElement("span");
        note.className = "muted bp-stage";
        note.textContent = " " + stage;
        priceLine.appendChild(note);
      }
      card.appendChild(priceLine);
      card.appendChild(sheetLine("Win chance", Number.isFinite(p.p_win) ? fmtPct(p.p_win * 100) : "—"));
      const tone = p.result === "won" ? "pos" : p.result === "lost" ? "neg" : "";
      card.appendChild(sheetLine("Result", resultLabel(p.result), tone));
      if (Number.isFinite(p.stake_units)) card.appendChild(sheetLine("Stake", p.stake_units + "u"));
      card.appendChild(sheetLine("P/L", Number.isFinite(p.pl_units) ? fmtPl(p.pl_units) + "u" : "—", plClass(p.pl_units)));
      if (p.model) card.appendChild(sheetLine("Model", CFG.MODEL_LABELS[p.model] || p.model));
    }
    body.appendChild(card);
    $("day-sheet").hidden = false;
    document.body.classList.add("sheet-open");
  }

  function readLadderPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(LADDER_KEY) || "null");
      if (raw && typeof raw === "object") {
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw.start || "")) state.ladder.start = raw.start;
        const st = Number(raw.stake);
        if (Number.isFinite(st) && st > 0) state.ladder.stake = st;
        if (BP.LOSS_RULES.includes(raw.onLoss)) state.ladder.onLoss = raw.onLoss;
        if (raw.bankAfterWins === 0 || raw.bankAfterWins === LADDER_BANK_WINS) state.ladder.bankAfterWins = raw.bankAfterWins;
      }
    } catch (e) { /* ignore */ }
  }

  function saveLadderPrefs() {
    try { localStorage.setItem(LADDER_KEY, JSON.stringify(state.ladder)); } catch (e) { /* ignore */ }
  }

  function summaryTile(label, value, cls) {
    const d = document.createElement("div");
    d.className = "card summary-card ladder-tile";
    const l = document.createElement("p");
    l.className = "muted";
    l.textContent = label;
    const v = document.createElement("p");
    v.className = "ladder-val" + (cls ? " " + cls : "");
    v.textContent = value;
    d.append(l, v);
    return d;
  }

  function renderLadder() {
    const days = state.bp.days || [];
    const earliest = BP.earliestPickDate(days);
    const startInput = $("ladder-start");
    const start = state.ladder.start || earliest;
    startInput.value = start;
    if (earliest) startInput.min = days[0].date;
    if (days.length) startInput.max = days[days.length - 1].date;
    $("ladder-stake").value = String(state.ladder.stake);
    document.querySelectorAll("[data-ladder-loss]").forEach((b) => {
      b.classList.toggle("on", b.getAttribute("data-ladder-loss") === state.ladder.onLoss);
    });
    $("ladder-loss-rule").textContent = LADDER_LOSS_TEXT[state.ladder.onLoss];
    const banking = state.ladder.bankAfterWins > 0;
    document.querySelectorAll("[data-ladder-bank]").forEach((b) => {
      b.classList.toggle("on", Number(b.getAttribute("data-ladder-bank")) === state.ladder.bankAfterWins);
    });
    const stakeTxt = fmtMoney(state.ladder.stake);
    $("ladder-bank-rule").textContent = banking
      ? "After " + LADDER_BANK_WINS + " straight wins in a ladder, all profit above " + stakeTxt + " is banked and " + stakeTxt +
        " stays in play; the win count then restarts. Banked money never goes back in play. Net = bank in play + banked − cash in."
      : "No banking: the whole bank stays in play. Net = bank − cash in.";
    $("ladder-table").classList.toggle("no-bank", !banking);
    const r = BP.computeLadder(days, { startDate: start, stake: state.ladder.stake, onLoss: state.ladder.onLoss,
      bankAfterWins: state.ladder.bankAfterWins });
    const sum = $("ladder-summary");
    sum.replaceChildren(
      ...(banking ? [summaryTile("Banked", fmtMoney(r.banked))] : []),
      summaryTile(banking ? "Bank in play" : "Current bank", fmtMoney(r.currentBank)),
      summaryTile("Net profit", (r.netProfit > 0 ? "+" : "") + fmtMoney(r.netProfit), plClass(r.netProfit)),
      summaryTile("Cash in", fmtMoney(r.cashIn) + (r.laddersStarted > 1 ? " (" + r.laddersStarted + " ladders)" : "")),
      summaryTile("Peak bank", fmtMoney(r.peakBank)),
      summaryTile("Longest win streak", String(r.longestWinStreak)),
      summaryTile(r.onLoss === "stop" ? "Status" : "Resets", r.onLoss === "stop" ? (r.busted ? "Busted" : "Alive") : String(r.resets), r.busted ? "neg" : "")
    );
    if (r.awaitingNewLadder) {
      sum.appendChild(summaryTile("Next pick", "New ladder at " + fmtMoney(r.stake)));
    }
    const tbody = $("ladder-body");
    tbody.replaceChildren();
    $("ladder-empty").hidden = r.rows.length > 0;
    r.rows.slice().reverse().forEach((row) => {
      const tr = document.createElement("tr");
      tr.className = "ladder-row lr-" + row.result + (row.stake == null ? " row-nobet" : "");
      const cells = [
        shortDate(row.date),
        row.horse || "—",
        Number.isFinite(row.price) ? row.price.toFixed(2) : "—",
        row.stake != null ? fmtMoney(row.stake) : "—",
        ladderResultText(row),
        row.bankAfter != null ? fmtMoney(row.bankAfter) : "—",
        row.banked > 0 ? fmtMoney(row.banked) : "—",
      ];
      cells.forEach((txt, i) => {
        const td = document.createElement("td");
        td.textContent = txt;
        if (i === 4) td.className = row.result === "won" ? "pos" : row.result === "lost" ? "neg" : "";
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  const fmtUnits = (n) => (Number.isFinite(n) ? (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "u" : "—");

  function pmLeg(horse, price, finish) {
    const px = Number.isFinite(price) ? price.toFixed(2) : "—";
    const fin = Number.isFinite(finish) ? " · " + finish + (finish === 1 ? "st" : finish === 2 ? "nd" : finish === 3 ? "rd" : "th") : "";
    return (horse || "—") + " " + px + fin;
  }

  function renderPlaceMulti() {
    const sec = $("placemulti-section");
    const r = BP.computePlaceMulti(state.bp.days || []);
    sec.hidden = state.bp.loading || !r.available;
    if (sec.hidden) return;
    $("pm-summary").replaceChildren(
      summaryTile("Strike", r.n ? r.wins + " / " + r.n + " (" + fmtPct(r.strike * 100) + ")" : "—"),
      summaryTile("P&L (1u flat)", fmtUnits(r.pl), plClass(r.pl)),
      summaryTile("ROI", r.n ? (r.roi > 0 ? "+" : r.roi < 0 ? "−" : "") + fmtPct(Math.abs(r.roi) * 100) : "—", plClass(r.pl)),
      summaryTile("Days", r.n + " counted · " + r.voids + " void" + (r.pending ? " · " + r.pending + " pending" : ""))
    );
    const tbody = $("pm-body");
    tbody.replaceChildren();
    r.rows.slice().reverse().forEach((row) => {
      const tr = document.createElement("tr");
      tr.className = "ladder-row" + (row.status === "void" || row.status === "pending" ? " row-nobet" : "");
      const result = row.status === "won" ? "Won" : row.status === "lost" ? "Lost" : row.status === "pending" ? "Pending" : "Void · " + row.why;
      const cells = [shortDate(row.date), pmLeg(row.a.horse, row.a.price, row.a.finish), row.b ? pmLeg(row.b.horse, row.b.price, row.b.finish) : "—",
        result, row.ret != null ? fmtUnits(row.ret) : "—"];
      cells.forEach((txt, i) => {
        const td = document.createElement("td");
        td.textContent = txt;
        if (i === 3) td.className = row.status === "won" ? "pos" : row.status === "lost" ? "neg" : "";
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  /** Short result text for the 390px table; the full rule is stated above the table. */
  function ladderResultText(row) {
    if (row.note === "stopped") return "Not bet (stopped)";
    if (row.result === "none") return "No pick · carry";
    if (row.result === "pending") return "Pending";
    if (row.stake == null) return resultLabel(row.result) + " · carry";
    if (row.result === "lost") return row.note === "ladder busted" ? "Lost · busted" : "Lost · reset";
    return resultLabel(row.result);
  }

  function bindBestPickEvents() {
    if (!$("bestpick-section")) return;
    $("bp-prev").addEventListener("click", () => {
      state.bp.month = CAL.ymAdd(state.bp.month || bestPicksRange().to.slice(0, 7), -1);
      renderBpCalendar();
    });
    $("bp-next").addEventListener("click", () => {
      state.bp.month = CAL.ymAdd(state.bp.month || bestPicksRange().to.slice(0, 7), 1);
      renderBpCalendar();
    });
    $("ladder-start").addEventListener("change", (e) => {
      state.ladder.start = /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : "";
      saveLadderPrefs();
      renderLadder();
    });
    $("ladder-stake").addEventListener("change", (e) => {
      const v = Number(e.target.value);
      state.ladder.stake = Number.isFinite(v) && v > 0 ? BP.round2(v) : 100;
      saveLadderPrefs();
      renderLadder();
    });
    document.querySelectorAll("[data-ladder-bank]").forEach((b) => {
      b.addEventListener("click", () => {
        state.ladder.bankAfterWins = Number(b.getAttribute("data-ladder-bank")) > 0 ? LADDER_BANK_WINS : 0;
        saveLadderPrefs();
        renderLadder();
      });
    });
    document.querySelectorAll("[data-ladder-loss]").forEach((b) => {
      b.addEventListener("click", () => {
        state.ladder.onLoss = b.getAttribute("data-ladder-loss");
        saveLadderPrefs();
        renderLadder();
      });
    });
  }

  /* ---------- HorsePicks AI Hybrid tab (lazy; independent of the main stats and best-pick requests) ---------- */

  function hybridPicksRange() {
    const to = DATES.todayMelbourneIso();
    const from = CFG.HYBRID_PICKS_FROM || ""; // empty from = all history
    return { from, to };
  }

  /** Switch the signed-in page between Model stats, HorsePicks AI Hybrid, Pub sheet, Disagree, Picks Predictor and NFL TD picks. Every tab but Model stats is fetched only when it is opened. */
  function setPageTab(tab) {
    state.pageTab =
      tab === "hybrid" || tab === "pubsheet" || tab === "disagree" || tab === "pp" || tab === "nfl" ? tab : "models";
    document.querySelectorAll("[data-page-tab]").forEach((btn) => {
      const on = btn.getAttribute("data-page-tab") === state.pageTab;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    if ($("models-view")) $("models-view").hidden = state.pageTab !== "models";
    if ($("hybrid-view")) $("hybrid-view").hidden = state.pageTab !== "hybrid";
    if ($("pubsheet-view")) $("pubsheet-view").hidden = state.pageTab !== "pubsheet";
    if ($("disagree-view")) $("disagree-view").hidden = state.pageTab !== "disagree";
    if ($("pp-view")) $("pp-view").hidden = state.pageTab !== "pp";
    if ($("nfl-view")) $("nfl-view").hidden = state.pageTab !== "nfl";
    if (state.pageTab === "hybrid") {
      const shouldFetch = !state.hy.loading && !state.hy.fetched;
      if (shouldFetch) loadHybridPicks();
      else renderHybrid();
    } else if (state.pageTab === "pubsheet") {
      const shouldFetch = !state.ps.loading && !state.ps.fetched;
      if (shouldFetch) loadPubsheetPicks();
      else renderPubsheet();
    } else if (state.pageTab === "disagree") {
      const shouldFetch = !state.dg.loading && !state.dg.fetched;
      if (shouldFetch) loadDisagreePicks();
      else renderDisagree();
    } else if (state.pageTab === "pp") {
      const shouldFetch = !state.pp.loading && !state.pp.fetched;
      if (shouldFetch) loadPicksPredictor();
      else renderPicksPredictor();
    } else if (state.pageTab === "nfl") {
      if (!state.nfl.loading && !state.nfl.fetched) loadNflPicks();
      else renderNfl();
    }
  }

  /** GET /api/model-stats/hybrid-picks. Failures stay in this tab; the spinner is always cleared in finally. */
  async function loadHybridPicks() {
    if (!signedIn() || !HY) return;
    state.hy.loading = true;
    state.hy.error = "";
    state.hy.signinHint = false;
    renderHybrid();
    const { from, to } = hybridPicksRange();
    try {
      let days = null;
      if (isDemoMode()) {
        days = HY.adaptHybridPayload(HY.demoHybridPicks(from, to)).days;
      } else {
        const res = await API.requestHybridPicks(API.buildHybridPicksUrl(CFG.API_BASE, from, to), state.token);
        if (res.kind === "ok") {
          days = HY.adaptHybridPayload(res.data).days;
        } else {
          state.hy.error = API.describeHybridError(res);
          state.hy.signinHint = res.kind === "signin";
          state.hy.days = null;
          return;
        }
      }
      state.hy.days = days;
      state.hy.error = "";
      if (days && !state.hy.month) {
        const last = days.length ? days[days.length - 1].date : to;
        state.hy.month = last.slice(0, 7);
      }
      renderHybrid();
    } catch (err) {
      state.hy.error = API.describeHybridError(null, err);
      state.hy.days = null;
      state.hy.signinHint = false;
    } finally {
      state.hy.loading = false;
      state.hy.fetched = true;
      renderHybrid();
    }
    if (state.hy.compare && state.hy.compare !== "none") {
      await loadHybridCompare();
    }
  }

  function hyDayMap() {
    return new Map((state.hy.days || []).map((d) => [d.date, d]));
  }

  function hyCompareMap() {
    return new Map((state.hy.compareDays || []).map((d) => [d.date, d]));
  }

  function hyCompareMeta() {
    return HY && HY.compareModel ? HY.compareModel(state.hy.compare) : { id: "none", label: "None", short: "", source: null };
  }

  function applyHorsePicksCompare() {
    const days = state.hy.hpDays || [];
    state.hy.compareDays = days;
    state.hy.compareTotals = HY.computeHybridTotals(days);
    state.hy.compareError = "";
  }

  function applyModelStatsCompare(payload) {
    const out = HY.adaptModelStatsCompare(payload, state.hy.compare);
    state.hy.compareDays = out.days;
    state.hy.compareTotals = out.totals;
    state.hy.compareError = "";
  }

  function usableMainStats() {
    const data = state.data;
    if (!data) return null;
    const id = state.hy.compare;
    const meta = hyCompareMeta();
    if (meta.source !== "model-stats") return null;
    const hasCal = Array.isArray(data.calendar) && data.calendar.length;
    const hasDaily = data.models && data.models[id] && Array.isArray(data.models[id].daily);
    return (hasCal || hasDaily) ? data : null;
  }

  /** Lazy compare fetch. Never starts until hybrid-picks has finished (single DB slot). */
  async function loadHybridCompare() {
    if (!signedIn() || !HY) return;
    const id = state.hy.compare || "none";
    if (id === "none") {
      state.hy.compareDays = null;
      state.hy.compareTotals = null;
      state.hy.compareError = "";
      state.hy.compareLoading = false;
      renderHybrid();
      return;
    }
    const meta = hyCompareMeta();
    if (id === "horsepicks" && state.hy.hpDays) {
      applyHorsePicksCompare();
      renderHybrid();
      return;
    }
    if (meta.source === "model-stats") {
      const ready = state.hy.statsPayload || usableMainStats();
      if (ready) {
        applyModelStatsCompare(ready);
        renderHybrid();
        return;
      }
    }
    state.hy.compareLoading = true;
    state.hy.compareError = "";
    renderHybrid();
    const { from, to } = hybridPicksRange();
    try {
      if (isDemoMode()) {
        if (id === "horsepicks") {
          state.hy.hpDays = HY.adaptHybridPayload(HY.demoHybridPicks(from, to, { includeOmitted: true }), { includeOmitted: true }).days;
          applyHorsePicksCompare();
        } else {
          state.hy.statsPayload = HY.demoModelStatsCompare(from || "2026-11-03", to);
          applyModelStatsCompare(state.hy.statsPayload);
        }
      } else if (id === "horsepicks") {
        const url = API.buildHybridPicksUrl(CFG.API_BASE, from, to, { includeAll: true });
        const res = await API.requestHybridPicks(url, state.token);
        if (res.kind === "ok") {
          state.hy.hpDays = HY.adaptHybridPayload(res.data, { includeOmitted: true }).days;
          applyHorsePicksCompare();
        } else {
          state.hy.compareError = API.describeHybridError(res);
          state.hy.compareDays = null;
          state.hy.compareTotals = null;
        }
      } else {
        const url = API.buildModelStatsUrl(CFG.API_BASE, from || "all", to);
        const res = await API.requestHybridPicks(url, state.token);
        if (res.kind === "ok") {
          state.hy.statsPayload = res.data;
          applyModelStatsCompare(res.data);
        } else {
          state.hy.compareError = API.describeHybridError(res);
          state.hy.compareDays = null;
          state.hy.compareTotals = null;
        }
      }
    } catch (err) {
      state.hy.compareError = API.describeHybridError(null, err);
      state.hy.compareDays = null;
      state.hy.compareTotals = null;
    } finally {
      state.hy.compareLoading = false;
      renderHybrid();
    }
  }

  function renderHybrid() {
    const section = $("hybrid-section");
    if (!section) return;
    $("hy-load").hidden = !state.hy.loading;
    const err = $("hy-error");
    err.hidden = !state.hy.error || state.hy.loading;
    $("hy-error-text").textContent = state.hy.error || "";
    const retry = $("hy-retry");
    if (retry) retry.hidden = !state.hy.error || state.hy.loading;
    const signin = $("hy-signin");
    if (signin) {
      signin.hidden = !state.hy.signinHint || state.hy.loading;
      signin.href = API.loginUrl(location.origin);
    }
    const has = !!state.hy.days && !state.hy.error;
    $("hy-body").hidden = !has || state.hy.loading;
    if (!has) return;
    if (!state.hy.days.some((d) => d.picks && d.picks.length)) {
      err.hidden = false;
      $("hy-error-text").textContent = "No hybrid picks yet in this range.";
    }
    syncHybridCompareSelect();
    renderHybridCompareStatus();
    renderHybridTotals();
    renderHybridCalendar();
  }

  function syncHybridCompareSelect() {
    const sel = $("hy-compare");
    if (!sel) return;
    const id = state.hy.compare || "none";
    if (sel.value !== id) sel.value = id;
  }

  function renderHybridCompareStatus() {
    const el = $("hy-compare-status");
    if (!el) return;
    const meta = hyCompareMeta();
    if (state.hy.compareLoading) {
      el.hidden = false;
      el.textContent = "Loading " + (meta.label || "comparison") + "\u2026";
      return;
    }
    if (state.hy.compareError && meta.id !== "none") {
      el.hidden = false;
      el.textContent = meta.label + ": " + state.hy.compareError;
      return;
    }
    el.hidden = true;
    el.textContent = "";
  }

  function totalsTiles(t) {
    return [
      summaryTile("Record", t.wins + "\u2013" + t.losses),
      summaryTile("Net units", fmtPl(t.net_units) + "u", plClass(t.net_units)),
      summaryTile("ROI", t.roi_pct == null ? "\u2014" : fmtPct(t.roi_pct)),
      summaryTile("n", String(t.n)),
    ];
  }

  function renderHybridTotals() {
    const days = state.hy.days || [];
    const t = HY.computeHybridTotals(days);
    const host = $("hy-totals");
    const meta = hyCompareMeta();
    const showCmp = meta.id !== "none" && (state.hy.compareTotals || state.hy.compareLoading || state.hy.compareError);
    host.replaceChildren();
    if (!showCmp) {
      host.className = "summary-grid hy-totals";
      host.setAttribute("aria-label", "Hybrid totals");
      host.append(...totalsTiles(t));
    } else {
      host.className = "hy-totals-groups";
      host.setAttribute("aria-label", "Hybrid and comparison totals");
      const hyGroup = document.createElement("div");
      hyGroup.className = "hy-totals-group";
      const hyH = document.createElement("h3");
      hyH.textContent = "Hybrid";
      const hyGrid = document.createElement("div");
      hyGrid.className = "summary-grid hy-totals";
      hyGrid.append(...totalsTiles(t));
      hyGroup.append(hyH, hyGrid);
      host.appendChild(hyGroup);
      if (state.hy.compareTotals) {
        const cmpGroup = document.createElement("div");
        cmpGroup.className = "hy-totals-group";
        const cmpH = document.createElement("h3");
        cmpH.textContent = meta.label;
        const cmpGrid = document.createElement("div");
        cmpGrid.className = "summary-grid hy-totals";
        cmpGrid.append(...totalsTiles(state.hy.compareTotals));
        cmpGroup.append(cmpH, cmpGrid);
        host.appendChild(cmpGroup);
      }
    }
    const box = $("hy-highlights");
    box.replaceChildren();
    box.append(
      hybridCallout("best", "Best day", t.bestDay),
      hybridCallout("worst", "Worst day", t.worstDay)
    );
  }

  function hybridCallout(kind, label, entry) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hy-callout hy-" + kind;
    const l = document.createElement("span");
    l.className = "muted";
    l.textContent = label;
    const v = document.createElement("strong");
    if (entry) {
      v.className = plClass(entry.pl_units);
      v.textContent = shortDate(entry.date) + " \u00b7 " + fmtPl(entry.pl_units) + "u";
      btn.addEventListener("click", () => openHybridDay(entry.date));
    } else {
      v.textContent = "\u2014";
      btn.disabled = true;
    }
    btn.append(l, v);
    return btn;
  }

  function renderHybridCalendar() {
    const days = state.hy.days || [];
    const today = DATES.todayMelbourneIso();
    const span = HY.dataRange(days, today);
    const from = span.from || today;
    const to = span.to && span.to > today ? span.to : today;
    const ym = state.hy.month || to.slice(0, 7);
    $("hy-month-label").textContent = monthTitle(ym);
    $("hy-prev").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, -1), from, to);
    $("hy-next").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, 1), from, to);
    const map = hyDayMap();
    const cmpMap = hyCompareMap();
    const cmpMeta = hyCompareMeta();
    const grid = $("hy-grid");
    grid.replaceChildren();
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => {
      const h = document.createElement("div");
      h.className = "cal-dow";
      h.textContent = d;
      grid.appendChild(h);
    });
    CAL.buildMonthGrid(ym).forEach((iso) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cal-day bp-day";
      if (!iso) {
        cell.classList.add("cal-pad");
        cell.disabled = true;
        cell.tabIndex = -1;
        grid.appendChild(cell);
        return;
      }
      const num = document.createElement("span");
      num.className = "cal-num";
      num.textContent = iso.slice(8, 10).replace(/^0/, "");
      cell.appendChild(num);
      cell.dataset.date = iso;
      const day = map.get(iso);
      const cmpDay = cmpMap.get(iso);
      const inRange = CAL.dateInRange(iso, from, to);
      const hasHy = !!(day && day.picks && day.picks.length);
      const hasCmp = !!(cmpMeta.id !== "none" && cmpDay && ((cmpDay.wins || 0) + (cmpDay.losses || 0) > 0 || (cmpDay.bets || 0) > 0 || (cmpDay.pending || 0) > 0 || (cmpDay.picks && cmpDay.picks.length)));
      if (hasHy || hasCmp) {
        if (hasHy) cell.classList.add("cal-has-data", HY.dayTone(day));
        else cell.classList.add("cal-has-data");
        if (hasHy) {
          const pl = document.createElement("span");
          pl.className = "hy-pl bp-price";
          if ((day.wins || 0) + (day.losses || 0) > 0) pl.textContent = fmtPl(day.pl_units);
          else if (day.pending > 0) pl.textContent = "pend";
          else pl.textContent = "scr";
          cell.appendChild(pl);
        }
        if (hasCmp) {
          const cmp = document.createElement("span");
          const tone = HY.compareDayTone(cmpDay);
          cmp.className = "hy-cmp-pl" + (tone === "bp-won" ? " hy-cmp-won" : tone === "bp-lost" ? " hy-cmp-lost" : tone === "bp-pending" ? " hy-cmp-pending" : "");
          let cmpText = fmtPl(cmpDay.pl_units);
          if ((cmpDay.wins || 0) + (cmpDay.losses || 0) <= 0 && (cmpDay.pending || 0) > 0) cmpText = "pend";
          cmp.textContent = (cmpMeta.short || cmpMeta.label) + " " + cmpText;
          cell.appendChild(cmp);
        }
        const bits = [shortDate(iso)];
        if (hasHy) {
          const n = day.picks.length;
          bits.push(fmtPl(day.pl_units) + "u", n + (n === 1 ? " pick" : " picks"));
        }
        if (hasCmp) bits.push(cmpMeta.label + " " + fmtPl(cmpDay.pl_units) + "u");
        cell.title = bits.join(" \u00b7 ");
        cell.addEventListener("click", () => openHybridDay(iso));
      } else {
        if (!inRange) cell.classList.add("cal-out");
        cell.disabled = true;
      }
      grid.appendChild(cell);
    });
  }

  function openHybridDay(date) {
    const ym = String(date || "").slice(0, 7);
    if (ym && state.hy.month !== ym) {
      state.hy.month = ym;
      renderHybridCalendar();
    }
    openHybridSheet(date);
  }

  function openHybridSheet(date) {
    const day = hyDayMap().get(date);
    $("day-sheet-title").textContent = "Hybrid \u00b7 " + shortDate(date);
    const body = $("day-sheet-body");
    body.replaceChildren();
    const picks = day && Array.isArray(day.picks) ? day.picks : [];
    if (!picks.length) {
      const card = document.createElement("div");
      card.className = "day-model card";
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "No hybrid picks this day.";
      card.appendChild(p);
      body.appendChild(card);
    } else {
      picks.forEach((p) => {
        const card = document.createElement("div");
        card.className = "day-model card hy-pick";
        const h = document.createElement("h3");
        h.textContent = p.horse;
        card.appendChild(h);
        const race = [p.track, Number.isFinite(p.race_no) ? "R" + p.race_no : ""].filter(Boolean).join(" ");
        card.appendChild(sheetLine("Track / race", race || "\u2014"));
        const stage = p.price_stage && BP && BP.stageLabel ? BP.stageLabel(p.price_stage) : p.price_stage;
        const priceLine = sheetLine("Price", Number.isFinite(p.price) ? p.price.toFixed(2) : "\u2014");
        if (stage) {
          const note = document.createElement("span");
          note.className = "muted bp-stage";
          note.textContent = " " + stage;
          priceLine.appendChild(note);
        }
        card.appendChild(priceLine);
        const tone = p.result === "won" ? "pos" : p.result === "lost" ? "neg" : "";
        card.appendChild(sheetLine("Result", resultLabel(p.result), tone));
        card.appendChild(sheetLine("P/L", Number.isFinite(p.pl_units) ? fmtPl(p.pl_units) + "u" : "\u2014", plClass(p.pl_units)));
        body.appendChild(card);
      });
    }
    const cmpMeta = hyCompareMeta();
    const cmpDay = hyCompareMap().get(date);
    if (cmpMeta.id !== "none" && cmpDay && ((cmpDay.wins || 0) + (cmpDay.losses || 0) > 0 || (cmpDay.bets || 0) > 0 || Number.isFinite(cmpDay.pl_units))) {
      const card = document.createElement("div");
      card.className = "day-model card hy-cmp-day";
      const h = document.createElement("h3");
      h.textContent = cmpMeta.label;
      card.appendChild(h);
      const wl = (cmpDay.wins || 0) + "\u2013" + (cmpDay.losses || 0);
      card.appendChild(sheetLine("Record", wl));
      card.appendChild(sheetLine("Day units", fmtPl(cmpDay.pl_units) + "u", plClass(cmpDay.pl_units)));
      body.appendChild(card);
    }
    $("day-sheet").hidden = false;
    document.body.classList.add("sheet-open");
  }


  /* ---------- Pub sheet tab (lazy; independent of the main stats, best-pick and hybrid requests) ---------- */

  function pubsheetPicksRange() {
    const to = DATES.todayMelbourneIso();
    const from = CFG.PUBSHEET_PICKS_FROM || "";
    return { from, to };
  }

  /** GET /api/model-stats/pubsheet-picks. Failures stay in this tab; the spinner is always cleared in finally. */
  async function loadPubsheetPicks() {
    if (!signedIn() || !PS) return;
    state.ps.loading = true;
    state.ps.error = "";
    state.ps.signinHint = false;
    state.ps.warming = false;
    state.ps.warmingRetrying = false;
    renderPubsheet();
    const { from, to } = pubsheetPicksRange();
    const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
    try {
      let days = null;
      if (isDemoMode()) {
        days = PS.adaptPubsheetPayload(PS.demoPubsheetPicks(from, to)).days;
      } else {
        let res;
        for (let attempt = 0; attempt <= PS_WARMING_RETRIES; attempt++) {
          res = await API.requestHybridPicks(API.buildPubsheetPicksUrl(CFG.API_BASE, from, to), state.token);
          if (res.kind === "ok" && PS.isWarming(res.data)) {
            state.ps.warming = true;
            state.ps.warmingRetrying = attempt < PS_WARMING_RETRIES;
            state.ps.error = PS_WARMING_MSG;
            state.ps.days = null;
            state.ps.loading = false;
            renderPubsheet();
            if (state.ps.warmingRetrying) {
              await sleep(PS_WARMING_WAIT_MS);
              continue;
            }
            return;
          }
          break;
        }
        state.ps.warming = false;
        state.ps.warmingRetrying = false;
        if (res.kind === "ok") {
          days = PS.adaptPubsheetPayload(res.data).days;
        } else {
          state.ps.error = res.kind === "not_live" ? PS_UNAVAILABLE_MSG : API.describeHybridError(res);
          state.ps.signinHint = res.kind === "signin";
          state.ps.days = null;
          return;
        }
      }
      state.ps.days = days;
      state.ps.error = "";
      if (days && !state.ps.month) {
        const last = days.length ? days[days.length - 1].date : to;
        state.ps.month = last.slice(0, 7);
      }
      renderPubsheet();
    } catch (err) {
      state.ps.error = API.describeHybridError(null, err);
      state.ps.days = null;
      state.ps.signinHint = false;
    } finally {
      state.ps.loading = false;
      state.ps.fetched = true;
      renderPubsheet();
    }
  }

  function psDayMap() {
    return new Map((state.ps.days || []).map((d) => [d.date, d]));
  }

  function renderPubsheet() {
    const section = $("pubsheet-section");
    if (!section) return;
    const showWarming = !!state.ps.warming && !!state.ps.error;
    $("ps-load").hidden = !state.ps.loading || showWarming;
    const err = $("ps-error");
    err.hidden = !state.ps.error || (state.ps.loading && !showWarming);
    $("ps-error-text").textContent = state.ps.error || "";
    const retry = $("ps-retry");
    if (retry) retry.hidden = !state.ps.error || state.ps.loading || state.ps.warmingRetrying;
    const signin = $("ps-signin");
    if (signin) {
      signin.hidden = !state.ps.signinHint || state.ps.loading;
      signin.href = API.loginUrl(location.origin);
    }
    const has = !!state.ps.days && !state.ps.error;
    $("ps-body").hidden = !has || state.ps.loading;
    if (!has) return;
    if (!state.ps.days.some((d) => d.picks && d.picks.length)) {
      err.hidden = false;
      $("ps-error-text").textContent = "No pub sheet picks yet in this range.";
    }
    renderPubsheetTotals();
    renderPubsheetCalendar();
  }

  function renderPubsheetTotals() {
    const days = state.ps.days || [];
    const t = PS.computePubsheetTotals(days);
    const host = $("ps-totals");
    host.replaceChildren();
    host.className = "summary-grid hy-totals";
    host.setAttribute("aria-label", "Pub sheet totals");
    host.append(...totalsTiles(t));
  }

  function renderPubsheetCalendar() {
    const days = state.ps.days || [];
    const today = DATES.todayMelbourneIso();
    const span = PS.dataRange(days, today);
    const from = span.from || today;
    const to = span.to && span.to > today ? span.to : today;
    const ym = state.ps.month || to.slice(0, 7);
    $("ps-month-label").textContent = monthTitle(ym);
    $("ps-prev").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, -1), from, to);
    $("ps-next").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, 1), from, to);
    const map = psDayMap();
    const grid = $("ps-grid");
    grid.replaceChildren();
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => {
      const h = document.createElement("div");
      h.className = "cal-dow";
      h.textContent = d;
      grid.appendChild(h);
    });
    CAL.buildMonthGrid(ym).forEach((iso) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cal-day bp-day";
      if (!iso) {
        cell.classList.add("cal-pad");
        cell.disabled = true;
        cell.tabIndex = -1;
        grid.appendChild(cell);
        return;
      }
      const num = document.createElement("span");
      num.className = "cal-num";
      num.textContent = iso.slice(8, 10).replace(/^0/, "");
      cell.appendChild(num);
      cell.dataset.date = iso;
      const day = map.get(iso);
      const inRange = CAL.dateInRange(iso, from, to);
      const hasPs = !!(day && day.picks && day.picks.length);
      if (hasPs) {
        cell.classList.add("cal-has-data", PS.dayTone(day));
        const pl = document.createElement("span");
        pl.className = "hy-pl bp-price";
        if ((day.wins || 0) + (day.losses || 0) > 0) pl.textContent = fmtPl(day.pl_units);
        else if (day.pending > 0) pl.textContent = "pend";
        else pl.textContent = day.picks.every((p) => p.result === "void") ? "void" : "scr";
        cell.appendChild(pl);
        const n = day.picks.length;
        cell.title = [shortDate(iso), fmtPl(day.pl_units) + "u", n + (n === 1 ? " pick" : " picks")].join(" \u00b7 ");
        cell.addEventListener("click", () => openPubsheetDay(iso));
      } else {
        if (!inRange) cell.classList.add("cal-out");
        cell.disabled = true;
      }
      grid.appendChild(cell);
    });
  }

  function openPubsheetDay(date) {
    const ym = String(date || "").slice(0, 7);
    if (ym && state.ps.month !== ym) {
      state.ps.month = ym;
      renderPubsheetCalendar();
    }
    openPubsheetSheet(date);
  }

  function openPubsheetSheet(date) {
    const day = psDayMap().get(date);
    $("day-sheet-title").textContent = "Pub sheet \u00b7 " + shortDate(date);
    const body = $("day-sheet-body");
    body.replaceChildren();
    const picks = day && Array.isArray(day.picks) ? day.picks : [];
    if (!picks.length) {
      const card = document.createElement("div");
      card.className = "day-model card";
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "No pub sheet picks this day.";
      card.appendChild(p);
      body.appendChild(card);
    } else {
      picks.forEach((p) => {
        const card = document.createElement("div");
        card.className = "day-model card hy-pick";
        const h = document.createElement("h3");
        h.textContent = p.horse;
        card.appendChild(h);
        const race = [p.track, Number.isFinite(p.race_no) ? "R" + p.race_no : ""].filter(Boolean).join(" ");
        card.appendChild(sheetLine("Track / race", race || "\u2014"));
        const stage = PS && PS.stageLabel ? PS.stageLabel(p.price_stage, p.bet_type) : p.price_stage;
        const priceLine = sheetLine("Price", Number.isFinite(p.price) ? p.price.toFixed(2) : "\u2014");
        if (stage) {
          const note = document.createElement("span");
          note.className = "muted bp-stage";
          note.textContent = " " + stage;
          priceLine.appendChild(note);
        }
        card.appendChild(priceLine);
        const tone = p.result === "won" ? "pos" : p.result === "lost" ? "neg" : "";
        card.appendChild(sheetLine("Result", resultLabel(p.result), tone));
        card.appendChild(sheetLine("P/L", Number.isFinite(p.pl_units) ? fmtPl(p.pl_units) + "u" : "\u2014", plClass(p.pl_units)));
        body.appendChild(card);
      });
    }
    $("day-sheet").hidden = false;
    document.body.classList.add("sheet-open");
  }

  function bindPubsheetEvents() {
    if (!$("pubsheet-section")) return;
    $("ps-prev").addEventListener("click", () => {
      state.ps.month = CAL.ymAdd(state.ps.month || pubsheetPicksRange().to.slice(0, 7), -1);
      renderPubsheetCalendar();
    });
    $("ps-next").addEventListener("click", () => {
      state.ps.month = CAL.ymAdd(state.ps.month || pubsheetPicksRange().to.slice(0, 7), 1);
      renderPubsheetCalendar();
    });
    const retry = $("ps-retry");
    if (retry) retry.addEventListener("click", () => {
      state.ps.fetched = false;
      loadPubsheetPicks();
    });
  }

  /* ---------- Disagree (vs HorsePicks) tab (lazy; independent of every other request) ---------- */

  function disagreePicksRange() {
    const to = DATES.todayMelbourneIso();
    const from = CFG.DISAGREE_PICKS_FROM || "";
    return { from, to };
  }

  /** GET /api/model-stats/disagree-picks. Failures stay in this tab; the spinner is always cleared in finally. */
  async function loadDisagreePicks() {
    if (!signedIn() || !DG) return;
    state.dg.loading = true;
    state.dg.error = "";
    state.dg.signinHint = false;
    state.dg.warming = false;
    state.dg.warmingRetrying = false;
    renderDisagree();
    const { from, to } = disagreePicksRange();
    const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
    try {
      let days = null;
      if (isDemoMode()) {
        days = DG.adaptDisagreePayload(DEMO.generateDemoDisagree(from, to)).days;
      } else {
        let res;
        for (let attempt = 0; attempt <= DG_WARMING_RETRIES; attempt++) {
          res = await API.requestHybridPicks(API.buildDisagreePicksUrl(CFG.API_BASE, from, to), state.token);
          if (res.kind === "ok" && DG.isWarming(res.data)) {
            state.dg.warming = true;
            state.dg.warmingRetrying = attempt < DG_WARMING_RETRIES;
            state.dg.error = DG_WARMING_MSG;
            state.dg.days = null;
            state.dg.loading = false;
            renderDisagree();
            if (state.dg.warmingRetrying) {
              await sleep(DG_WARMING_WAIT_MS);
              continue;
            }
            return;
          }
          break;
        }
        state.dg.warming = false;
        state.dg.warmingRetrying = false;
        if (res.kind === "ok") {
          days = DG.adaptDisagreePayload(res.data).days;
        } else {
          state.dg.error = res.kind === "not_live" ? DG_UNAVAILABLE_MSG : API.describeHybridError(res);
          state.dg.signinHint = res.kind === "signin";
          state.dg.days = null;
          return;
        }
      }
      state.dg.days = days;
      state.dg.error = "";
      if (days && !state.dg.month) {
        const last = days.length ? days[days.length - 1].date : to;
        state.dg.month = last.slice(0, 7);
      }
      renderDisagree();
    } catch (err) {
      state.dg.error = API.describeHybridError(null, err);
      state.dg.days = null;
      state.dg.signinHint = false;
    } finally {
      state.dg.loading = false;
      state.dg.fetched = true;
      renderDisagree();
    }
  }

  function dgDayMap() {
    return new Map((state.dg.days || []).map((d) => [d.date, d]));
  }

  function renderDisagree() {
    const section = $("disagree-section");
    if (!section) return;
    const showWarming = !!state.dg.warming && !!state.dg.error;
    $("dg-load").hidden = !state.dg.loading || showWarming;
    const err = $("dg-error");
    err.hidden = !state.dg.error || (state.dg.loading && !showWarming);
    $("dg-error-text").textContent = state.dg.error || "";
    const retry = $("dg-retry");
    if (retry) retry.hidden = !state.dg.error || state.dg.loading || state.dg.warmingRetrying;
    const signin = $("dg-signin");
    if (signin) {
      signin.hidden = !state.dg.signinHint || state.dg.loading;
      signin.href = API.loginUrl(location.origin);
    }
    const has = !!state.dg.days && !state.dg.error;
    $("dg-body").hidden = !has || state.dg.loading;
    if (!has) return;
    if (!state.dg.days.some((d) => d.picks && d.picks.length)) {
      err.hidden = false;
      $("dg-error-text").textContent = "No Disagree picks yet in this range.";
    }
    renderDisagreeTotals();
    renderDisagreeCalendar();
  }

  const dgPrice = (n) => (Number.isFinite(n) ? "$" + n.toFixed(2) : "\u2014");
  const fmtUnits2 = (n) => (Number.isFinite(n) ? (n >= 0 ? "+" : "\u2212") + Math.abs(n).toFixed(2) + "u" : "\u2014");

  function dgTotals() {
    const r = disagreePicksRange();
    return DG.computeDisagreeTotals(state.dg.days || [], { from: r.from, today: r.to });
  }

  function dgGroup(title, tiles) {
    const g = document.createElement("div");
    g.className = "hy-totals-group";
    const h = document.createElement("h3");
    h.textContent = title;
    const grid = document.createElement("div");
    grid.className = "summary-grid hy-totals";
    grid.append(...tiles);
    g.append(h, grid);
    return g;
  }

  function renderDisagreeTotals() {
    const t = dgTotals();
    const host = $("dg-totals");
    host.replaceChildren();
    const w = t.win;
    const p = t.place;
    const pctText = (n) => (n == null ? "" : " \u00b7 " + fmtPct(n));
    host.append(
      dgGroup("Win bets (main series, 1u each)", [
        summaryTile("Bets", String(w.bets)),
        summaryTile("Won \u00b7 strike", w.won + pctText(w.strike_pct)),
        summaryTile("Units", fmtUnits2(w.net_units), plClass(w.net_units)),
        summaryTile("ROI", w.roi_pct == null ? "\u2014" : fmtPct(w.roi_pct), plClass(w.roi_pct)),
      ]),
      dgGroup("Place (second line, same races)", [
        summaryTile("Bets", String(p.bets)),
        summaryTile("Placed \u00b7 strike", p.placed + pctText(p.strike_pct)),
        summaryTile("Units", fmtUnits2(p.net_units), plClass(p.net_units)),
        summaryTile("ROI", p.roi_pct == null ? "\u2014" : fmtPct(p.roi_pct), plClass(p.roi_pct)),
      ]),
      dgGroup("Races and days", [
        summaryTile("Races", String(t.races)),
        summaryTile("Graded", String(t.graded)),
        summaryTile("Pending \u00b7 void", t.pending + " \u00b7 " + t.voids),
        summaryTile("Days with a pick", String(t.pick_days)),
        summaryTile("Days with no disagreement", t.no_pick_days == null ? "\u2014" : String(t.no_pick_days)),
        summaryTile("Neither pick is the favourite", t.neither_fav + (t.neither_fav === 1 ? " race" : " races")),
      ])
    );
    const cmp = $("dg-compare");
    const h = t.hp;
    cmp.hidden = h.bets === 0;
    cmp.replaceChildren();
    if (h.bets > 0) {
      const lead = document.createElement("strong");
      lead.textContent = "HorsePicks on the same races: ";
      const body = document.createElement("span");
      body.textContent =
        h.won + " won of " + h.bets + pctText(h.strike_pct) + " \u00b7 " + fmtUnits2(h.net_units) + " at tip price" +
        (h.roi_pct == null ? "" : " \u00b7 ROI " + fmtPct(h.roi_pct)) + ". Ours: " + w.won + " won of " + w.bets + " \u00b7 " + fmtUnits2(w.net_units) + ".";
      cmp.append(lead, body);
    }
  }

  function renderDisagreeCalendar() {
    const days = state.dg.days || [];
    const today = DATES.todayMelbourneIso();
    const span = DG.dataRange(days, today);
    const from = span.from || today;
    const to = span.to && span.to > today ? span.to : today;
    const ym = state.dg.month || to.slice(0, 7);
    $("dg-month-label").textContent = monthTitle(ym);
    $("dg-prev").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, -1), from, to);
    $("dg-next").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, 1), from, to);
    const map = dgDayMap();
    const grid = $("dg-grid");
    grid.replaceChildren();
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => {
      const h = document.createElement("div");
      h.className = "cal-dow";
      h.textContent = d;
      grid.appendChild(h);
    });
    CAL.buildMonthGrid(ym).forEach((iso) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cal-day bp-day";
      if (!iso) {
        cell.classList.add("cal-pad");
        cell.disabled = true;
        cell.tabIndex = -1;
        grid.appendChild(cell);
        return;
      }
      const num = document.createElement("span");
      num.className = "cal-num";
      num.textContent = iso.slice(8, 10).replace(/^0/, "");
      cell.appendChild(num);
      cell.dataset.date = iso;
      const day = map.get(iso);
      const inRange = CAL.dateInRange(iso, from, to);
      if (day && day.picks && day.picks.length) {
        cell.classList.add("cal-has-data", DG.dayTone(day));
        const pl = document.createElement("span");
        pl.className = "hy-pl bp-price";
        if ((day.wins || 0) + (day.losses || 0) > 0) pl.textContent = fmtPl(day.pl_units);
        else if (day.pending > 0) pl.textContent = "pend";
        else pl.textContent = "scr";
        cell.appendChild(pl);
        const n = day.picks.length;
        cell.title = [shortDate(iso), fmtPl(day.pl_units) + "u", n + (n === 1 ? " race" : " races")].join(" \u00b7 ");
        cell.addEventListener("click", () => openDisagreeDay(iso));
      } else {
        if (!inRange) cell.classList.add("cal-out");
        cell.disabled = true; // no pick that day: blank, never a loss
      }
      grid.appendChild(cell);
    });
  }

  function openDisagreeDay(date) {
    const ym = String(date || "").slice(0, 7);
    if (ym && state.dg.month !== ym) {
      state.dg.month = ym;
      renderDisagreeCalendar();
    }
    openDisagreeSheet(date);
  }

  /** Silk tile: the racing feed's image at a fixed size (third-party, never rehosted), or a plain initial if it is missing or fails. */
  function dgSilk(url, horse) {
    const box = document.createElement("span");
    box.className = "dg-silk";
    const initial = () => {
      box.replaceChildren();
      const i = document.createElement("span");
      i.className = "dg-silk-initial";
      i.textContent = (String(horse || "?").trim().charAt(0) || "?").toUpperCase();
      box.appendChild(i);
    };
    if (!url) {
      initial();
      return box;
    }
    const img = document.createElement("img");
    img.alt = "";
    img.width = 44;
    img.height = 44;
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", initial);
    img.src = url;
    box.appendChild(img);
    return box;
  }

  /** Jump time in Melbourne time, distance, and a countdown while the race is still to run. Only what the endpoint sends. */
  function dgJumpParts(p, now) {
    const parts = [];
    const t = p.jump_time ? Date.parse(p.jump_time) : NaN;
    if (Number.isFinite(t)) {
      parts.push(new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Australia/Melbourne" }).format(new Date(t)));
    }
    if (Number.isFinite(p.distance_m)) parts.push(p.distance_m + "m");
    if (p.result === "pending" && Number.isFinite(t) && t > now) {
      const mins = Math.round((t - now) / 60000);
      parts.push("in " + (mins >= 60 ? Math.floor(mins / 60) + "h " + (mins % 60) + "m" : mins + "m"));
    }
    return parts;
  }

  /** One side of the race row: tag, silks, name, runner number, price, FAV chip, stake and result. */
  function dgHorseCell(kind, o) {
    const cell = document.createElement("div");
    cell.className = "dg-cell " + (kind === "ours" ? "dg-ours" : "dg-hp");
    const tag = document.createElement("p");
    tag.className = "dg-tag";
    const glyph = document.createElement("span");
    glyph.setAttribute("aria-hidden", "true");
    glyph.textContent = kind === "ours" ? "\u2713 " : "\u2715 ";
    tag.append(glyph, document.createTextNode(kind === "ours" ? "Our pick \u00b7 bet instead" : "HorsePicks pick"));
    const main = document.createElement("div");
    main.className = "dg-main";
    const txt = document.createElement("div");
    txt.className = "dg-text";
    const name = document.createElement("strong");
    name.className = "dg-name";
    name.textContent = o.horse;
    const line = document.createElement("span");
    line.className = "dg-line";
    if (Number.isFinite(o.number)) {
      const n = document.createElement("span");
      n.className = "dg-num";
      n.textContent = "#" + o.number;
      line.appendChild(n);
    }
    const price = document.createElement("span");
    price.className = "dg-price";
    price.textContent = dgPrice(o.price);
    line.appendChild(price);
    if (o.fav) {
      const f = document.createElement("span");
      f.className = "dg-fav";
      f.textContent = "FAV";
      line.appendChild(f);
    }
    txt.append(name, line);
    main.append(dgSilk(o.silk, o.horse), txt);
    const res = document.createElement("p");
    res.className = "dg-res";
    const voided = o.result === "scratched" || o.result === "void";
    res.append(document.createTextNode(voided ? "" : "1u \u00b7 "));
    const rs = document.createElement("strong");
    const settled = o.result === "won" || o.result === "lost";
    rs.className = o.result === "won" ? "pos" : o.result === "lost" ? "neg" : "";
    rs.textContent = voided ? resultLabel(o.result) + " \u00b7 stake returned" : resultLabel(o.result) + (settled && Number.isFinite(o.pl) ? " " + fmtUnits2(o.pl) : "");
    res.appendChild(rs);
    cell.append(tag, main, res);
    return cell;
  }

  function dgPlaceText(pick) {
    const pl = DG.placeLine(pick);
    if (pl.state === "void") return null;
    if (pl.state === "pending") return "Place: pending";
    if (pl.state === "none") return "Place: no place market";
    const src = pl.source === "tote" ? "tote" : pl.source === "fixed_close" ? "closing fixed" : "";
    if (pl.state === "placed") {
      return "Place: Placed" + (Number.isFinite(pl.price) ? " at " + dgPrice(pl.price) : "") + (src ? " (" + src + ")" : "") + " \u00b7 " + fmtUnits2(pl.pl);
    }
    return "Place: Unplaced \u00b7 " + fmtUnits2(pl.pl);
  }

  function dgFavNote(pick, side) {
    if (!side) return null;
    const note = document.createElement("div");
    if (side === "neither") {
      note.className = "dg-favnote dg-neither";
      const strong = document.createElement("strong");
      strong.textContent = "Neither pick is the favourite";
      note.appendChild(strong);
      if (pick.favourite) {
        const f = document.createElement("span");
        f.textContent = "Favourite: " + pick.favourite.name + (Number.isFinite(pick.favourite.price) ? " \u00b7 " + dgPrice(pick.favourite.price) : "");
        note.appendChild(f);
      }
      return note;
    }
    note.className = "dg-favnote";
    note.textContent = side === "ours" ? "Our pick is the favourite" : side === "hp" ? "HorsePicks pick is the favourite" : "Both picks are at the favourite's price";
    return note;
  }

  /** Compact neutral "Winner" card: the horse that actually won and what it paid. Null when there is no winner. */
  function dgWinnerCard(p) {
    const w = p.winner;
    if (!w) return null;
    const side = DG.winnerSide(p);
    const box = document.createElement("div");
    box.className = "dg-winner";
    const tag = document.createElement("span");
    tag.className = "dg-wtag";
    tag.textContent = "Winner";
    const silk = dgSilk(w.silk_url, w.horse);
    silk.classList.add("dg-silk-sm");
    const txt = document.createElement("div");
    txt.className = "dg-wtext";
    const name = document.createElement("strong");
    name.className = "dg-wname";
    name.textContent = w.horse;
    if (Number.isFinite(w.runner_number)) {
      const n = document.createElement("span");
      n.className = "dg-num";
      n.textContent = "#" + w.runner_number;
      name.append(" ", n);
    }
    const nums = document.createElement("span");
    nums.className = "dg-wnums";
    const bits = [];
    if (Number.isFinite(w.win_price)) {
      bits.push("Win " + dgPrice(w.win_price) + (w.win_source ? " (" + (w.win_source === "tote" ? "tote" : "fixed") + ")" : ""));
    }
    if (Number.isFinite(w.place_price)) bits.push("Place " + dgPrice(w.place_price));
    nums.textContent = bits.join(" \u00b7 ");
    txt.append(name);
    if (bits.length) txt.append(nums);
    const notes = [];
    if (side === "ours") notes.push("Our pick won");
    else if (side === "hp") notes.push("HorsePicks won");
    if (w.dead_heat) notes.push("Dead heat");
    box.append(tag, silk, txt);
    if (notes.length) {
      const note = document.createElement("span");
      note.className = "dg-wnote muted";
      note.textContent = notes.join(" \u00b7 ");
      box.appendChild(note);
    }
    return box;
  }

  function dgRaceCard(p, now) {
    const card = document.createElement("article");
    card.className = "day-model card dg-race";
    const head = document.createElement("div");
    head.className = "dg-race-head";
    const title = document.createElement("h3");
    title.textContent = [p.track, Number.isFinite(p.race_no) ? "R" + p.race_no : ""].filter(Boolean).join(" \u00b7 ") || "Race";
    head.appendChild(title);
    const jump = dgJumpParts(p, now);
    if (jump.length) {
      const j = document.createElement("span");
      j.className = "muted dg-jump";
      j.textContent = jump.join(" \u00b7 ");
      head.appendChild(j);
    }
    const side = DG.favouriteSide(p);
    const pair = document.createElement("div");
    pair.className = "dg-pair";
    pair.appendChild(
      dgHorseCell("ours", {
        horse: p.horse, number: p.runner_number, price: p.price, fav: side === "ours" || side === "both",
        silk: p.silk_url, result: p.result, pl: p.pl_units,
      })
    );
    if (p.hp) {
      pair.appendChild(
        dgHorseCell("hp", {
          horse: p.hp.horse, number: p.hp.runner_number, price: p.hp.price, fav: side === "hp" || side === "both",
          silk: p.hp.silk_url, result: p.hp.result, pl: p.hp.pl_units,
        })
      );
    }
    card.append(head, pair);
    const winner = dgWinnerCard(p);
    if (winner) card.appendChild(winner);
    const fav = dgFavNote(p, side);
    if (fav) card.appendChild(fav);
    const placeText = dgPlaceText(p);
    if (placeText) {
      const pl = document.createElement("p");
      pl.className = "dg-place muted";
      pl.textContent = placeText;
      card.appendChild(pl);
    }
    return card;
  }

  function openDisagreeSheet(date) {
    const day = dgDayMap().get(date);
    $("day-sheet-title").textContent = "Disagree \u00b7 " + shortDate(date);
    const body = $("day-sheet-body");
    body.replaceChildren();
    const picks = day && Array.isArray(day.picks) ? day.picks : [];
    if (!picks.length) {
      const card = document.createElement("div");
      card.className = "day-model card";
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "No Disagree pick this day.";
      card.appendChild(p);
      body.appendChild(card);
    } else {
      const now = Date.now();
      const sum = document.createElement("p");
      sum.className = "stats-row bp-line";
      const l = document.createElement("span");
      l.className = "muted";
      l.textContent = "Win P/L for the day ";
      const v = document.createElement("strong");
      v.className = plClass(day.pl_units);
      v.textContent = day.wins + day.losses > 0 ? fmtUnits2(day.pl_units) : "\u2014";
      sum.append(l, v);
      body.appendChild(sum);
      picks.forEach((p) => body.appendChild(dgRaceCard(p, now)));
    }
    $("day-sheet").hidden = false;
    document.body.classList.add("sheet-open");
  }

  function bindDisagreeEvents() {
    if (!$("disagree-section")) return;
    $("dg-prev").addEventListener("click", () => {
      state.dg.month = CAL.ymAdd(state.dg.month || disagreePicksRange().to.slice(0, 7), -1);
      renderDisagreeCalendar();
    });
    $("dg-next").addEventListener("click", () => {
      state.dg.month = CAL.ymAdd(state.dg.month || disagreePicksRange().to.slice(0, 7), 1);
      renderDisagreeCalendar();
    });
    const retry = $("dg-retry");
    if (retry) retry.addEventListener("click", () => {
      state.dg.fetched = false;
      loadDisagreePicks();
    });
  }

  /* ---------- Picks Predictor tab (lazy; GET /api/model-stats/picks-predictor) ---------- */

  function readPpPreset(storage) {
    try {
      const v = storage.getItem(PP_PRESET_KEY);
      if (v === "7" || v === "30" || v === "90" || v === "all") return v;
    } catch (e) { /* ignore */ }
    return "30";
  }

  function writePpPreset(storage, preset) {
    try { storage.setItem(PP_PRESET_KEY, preset); } catch (e) { /* ignore */ }
  }

  function picksPredictorRange() {
    const to = DATES.todayMelbourneIso();
    const preset = state.pp.preset || "30";
    if (preset === "all") return { from: "all", to };
    const days = Number(preset);
    const from = DATES.addCalendarDays(to, -(days - 1));
    return { from, to };
  }

  function syncPpPresetChips() {
    document.querySelectorAll("[data-pp-preset]").forEach((btn) => {
      const on = btn.getAttribute("data-pp-preset") === state.pp.preset;
      btn.classList.toggle("on", on);
    });
  }

  function ppRangeLabel(range) {
    if (!range) return "";
    const from = range.from === "all" ? "all" : range.from;
    const to = range.to || "";
    if (!to) return "";
    return from === "all" ? "All history to " + FMT.formatIsoShort(to) : FMT.formatIsoShort(from) + " to " + FMT.formatIsoShort(to);
  }

  function renderDualSeriesCumChart(svg, seriesA, seriesB, labels) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const series = [
      { id: "a", color: "var(--m-with)", points: seriesA || [] },
      { id: "b", color: "#f9a8d4", points: seriesB || [] },
    ];
    const allDates = [];
    const dateSet = new Set();
    series.forEach((s) => {
      (s.points || []).forEach((p) => {
        if (!p.date || dateSet.has(p.date)) return;
        dateSet.add(p.date);
        allDates.push(p.date);
      });
    });
    allDates.sort();
    if (!allDates.length) {
      const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("x", "8");
      t.setAttribute("y", "24");
      t.setAttribute("class", "chart-label");
      t.textContent = "No daily data in range.";
      svg.appendChild(t);
      return;
    }
    const w = 640;
    const h = 200;
    const pad = { l: 40, r: 12, t: 12, b: 28 };
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    let ymin = 0;
    let ymax = 0;
    series.forEach((s) => {
      (s.points || []).forEach((p) => {
        const v = Number.isFinite(p.cumulative_units) ? p.cumulative_units : 0;
        ymin = Math.min(ymin, v);
        ymax = Math.max(ymax, v);
      });
    });
    if (ymin === ymax) { ymin -= 1; ymax += 1; }
    const xAt = (i) => pad.l + (i / Math.max(allDates.length - 1, 1)) * (w - pad.l - pad.r);
    const yAt = (v) => pad.t + (1 - (v - ymin) / (ymax - ymin)) * (h - pad.t - pad.b);
    const zero = document.createElementNS("http://www.w3.org/2000/svg", "line");
    zero.setAttribute("x1", String(pad.l));
    zero.setAttribute("x2", String(w - pad.r));
    zero.setAttribute("y1", String(yAt(0)));
    zero.setAttribute("y2", String(yAt(0)));
    zero.setAttribute("stroke", "var(--line)");
    svg.appendChild(zero);
    series.forEach((s) => {
      const byDate = new Map((s.points || []).map((p) => [p.date, p.cumulative_units]));
      let pathStr = "";
      allDates.forEach((date, i) => {
        if (!byDate.has(date)) return;
        const v = byDate.get(date);
        const seg = xAt(i).toFixed(1) + " " + yAt(v).toFixed(1);
        pathStr += (pathStr ? " L " : "M ") + seg;
      });
      if (!pathStr) return;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathStr.trim());
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", s.color);
      path.setAttribute("stroke-width", s.id === "a" ? "2.5" : "1.8");
      path.setAttribute("opacity", s.id === "a" ? "1" : "0.9");
      if (labels && labels[s.id]) path.setAttribute("aria-label", labels[s.id]);
      svg.appendChild(path);
    });
    const y0 = document.createElementNS("http://www.w3.org/2000/svg", "text");
    y0.setAttribute("x", "4");
    y0.setAttribute("y", String(pad.t + 4));
    y0.setAttribute("class", "chart-label");
    y0.textContent = fmt(ymax, 0);
    svg.appendChild(y0);
    const y1 = document.createElementNS("http://www.w3.org/2000/svg", "text");
    y1.setAttribute("x", "4");
    y1.setAttribute("y", String(h - pad.b));
    y1.setAttribute("class", "chart-label");
    y1.textContent = fmt(ymin, 0);
    svg.appendChild(y1);
  }

  function ppSummaryTiles(summary) {
    const s = summary || PP.normaliseSummary({});
    const strikeText = s.strike_pct == null ? "\u2014" : fmtPct(s.strike_pct);
    const roiText = s.roi_pct == null ? "\u2014" : fmtPct(s.roi_pct);
    return [
      summaryTile("Bets", String(s.bets)),
      summaryTile("Wins", String(s.wins)),
      summaryTile("Strike", strikeText),
      summaryTile("Net units", fmtUnits2(s.net_units), plClass(s.net_units)),
      summaryTile("ROI (1u Win)", roiText, plClass(s.roi_pct)),
    ];
  }

  async function loadPicksPredictor() {
    if (!signedIn() || !PP) return;
    state.pp.loading = true;
    state.pp.error = "";
    state.pp.signinHint = false;
    renderPicksPredictor();
    const { from, to } = picksPredictorRange();
    try {
      let payload = null;
      if (isDemoMode()) {
        payload = PP.adaptPicksPredictorPayload(PP.demoPicksPredictor(from, to));
      } else {
        const res = await API.requestHybridPicks(API.buildPicksPredictorUrl(CFG.API_BASE, from, to), state.token);
        if (res.kind === "ok") {
          payload = PP.adaptPicksPredictorPayload(res.data);
        } else {
          state.pp.error = res.kind === "not_live" ? PP_UNAVAILABLE_MSG : API.describeHybridError(res);
          state.pp.signinHint = res.kind === "signin" || res.kind === "forbidden";
          state.pp.payload = null;
          return;
        }
      }
      state.pp.payload = payload;
      state.pp.error = "";
      renderPicksPredictor();
    } catch (err) {
      state.pp.error = API.describeHybridError(null, err);
      state.pp.payload = null;
      state.pp.signinHint = false;
    } finally {
      state.pp.loading = false;
      state.pp.fetched = true;
      renderPicksPredictor();
    }
  }

  function renderPicksPredictor() {
    const section = $("pp-section");
    if (!section) return;
    syncPpPresetChips();
    const range = picksPredictorRange();
    const lbl = $("pp-range-label");
    if (lbl) lbl.textContent = ppRangeLabel(range);
    $("pp-load").hidden = !state.pp.loading;
    const err = $("pp-error");
    err.hidden = !state.pp.error;
    $("pp-error-text").textContent = state.pp.error || "";
    const retry = $("pp-retry");
    if (retry) retry.hidden = !state.pp.error || state.pp.loading;
    const signin = $("pp-signin");
    if (signin) {
      signin.hidden = !state.pp.signinHint || state.pp.loading;
      signin.href = API.loginUrl(location.origin);
    }
    const data = state.pp.payload;
    const has = !!data && !state.pp.error;
    $("pp-body").hidden = !has || state.pp.loading;
    if (!has || state.pp.loading) return;
    const empty =
      !data.picks_predictor.picks.length &&
      !data.horsepicks_ai.picks.length &&
      !data.picks_predictor.daily.length;
    if (empty) {
      err.hidden = false;
      $("pp-error-text").textContent = "No Picks Predictor data in this range.";
      $("pp-body").hidden = true;
      return;
    }
    renderPpSummaries(data);
    renderPpChart(data);
    renderPpDailyTable(data);
    renderPpH2h(data);
    renderPpPicksList(data);
  }

  function renderPpSummaries(data) {
    $("pp-summary-pp").replaceChildren(...ppSummaryTiles(data.picks_predictor.summary));
    $("pp-summary-hp").replaceChildren(...ppSummaryTiles(data.horsepicks_ai.summary));
    const stanceHost = $("pp-summary-stance");
    stanceHost.replaceChildren();
    const ag = data.picks_predictor.by_stance.agree;
    const dis = data.picks_predictor.by_stance.disagree;
    stanceHost.append(
      summaryTile("Agree bets", String(ag.bets)),
      summaryTile("Agree net", fmtUnits2(ag.net_units), plClass(ag.net_units)),
      summaryTile("Disagree bets", String(dis.bets)),
      summaryTile("Disagree net", fmtUnits2(dis.net_units), plClass(dis.net_units))
    );
  }

  function renderPpChart(data) {
    const chart = $("pp-cum-chart");
    if (!chart) return;
    renderDualSeriesCumChart(chart, data.picks_predictor.daily, data.horsepicks_ai.daily, {
      a: PP.PP_LABEL,
      b: PP.HPAI_LABEL,
    });
  }

  function renderPpDailyTable(data) {
    const tbody = $("pp-daily-body");
    tbody.replaceChildren();
    const rows = PP.mergeDailyRows(data.picks_predictor.daily, data.horsepicks_ai.daily);
    for (const row of rows) {
      const tr = document.createElement("tr");
      const pp = row.pp;
      const hp = row.hp;
      const cells = [
        FMT.formatIsoShort(row.date),
        pp ? String(pp.bets) : "\u2014",
        pp ? String(pp.wins) : "\u2014",
        pp ? fmtUnits2(pp.net_units) : "\u2014",
        hp ? String(hp.bets) : "\u2014",
        hp ? String(hp.wins) : "\u2014",
        hp ? fmtUnits2(hp.net_units) : "\u2014",
      ];
      cells.forEach((text, i) => {
        const td = document.createElement("td");
        td.textContent = text;
        if (i === 3 && pp) td.className = plClass(pp.net_units);
        if (i === 6 && hp) td.className = plClass(hp.net_units);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
  }

  function ppRaceLabel(track, raceNo) {
    return track + " R" + (Number.isFinite(raceNo) ? raceNo : "?");
  }

  function ppSideCell(side) {
    if (!side) return "\u2014";
    const price = Number.isFinite(side.price) ? "$" + side.price.toFixed(2) : "\u2014";
    const units = side.result === "Pending" || side.units == null ? "Pending" : fmtUnits2(side.units);
    return side.runner + " \u00b7 " + price + " \u00b7 " + side.result + " \u00b7 " + units;
  }

  function renderPpH2h(data) {
    const s = data.head_to_head.summary;
    const sumHost = $("pp-h2h-summary");
    sumHost.replaceChildren(
      summaryTile("Races both picked", String(s.races)),
      summaryTile("PP won more", String(s.picks_predictor_wins)),
      summaryTile("HPAI won more", String(s.external_connector_wins)),
      summaryTile("Both won", String(s.both_won)),
      summaryTile("Neither won", String(s.neither_won)),
      summaryTile("PP units", fmtUnits2(s.picks_predictor_units), plClass(s.picks_predictor_units)),
      summaryTile("HPAI units", fmtUnits2(s.external_connector_units), plClass(s.external_connector_units))
    );
    const tbody = $("pp-h2h-body");
    tbody.replaceChildren();
    for (const race of data.head_to_head.races) {
      const tr = document.createElement("tr");
      const tdDate = document.createElement("td");
      tdDate.textContent = FMT.formatIsoShort(race.date);
      const tdRace = document.createElement("td");
      tdRace.textContent = ppRaceLabel(race.track, race.race_no);
      const tdPp = document.createElement("td");
      tdPp.textContent = ppSideCell(race.picks_predictor);
      const tdHp = document.createElement("td");
      tdHp.textContent = ppSideCell(race.external_connector);
      const tdWin = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = "pp-winner";
      badge.textContent = race.winner_label || PP.WINNER_LABELS[race.winner] || "\u2014";
      tdWin.appendChild(badge);
      tr.append(tdDate, tdRace, tdPp, tdHp, tdWin);
      tbody.appendChild(tr);
    }
  }

  function renderPpPicksList(data) {
    const tbody = $("pp-picks-body");
    tbody.replaceChildren();
    for (const p of data.picks_predictor.picks) {
      const tr = document.createElement("tr");
      const stanceCls = p.stance === "agree" ? "pos" : p.stance === "disagree" ? "neg" : "";
      const cells = [
        [FMT.formatIsoShort(p.date), ""],
        [ppRaceLabel(p.track, p.race_no), ""],
        [p.runner, ""],
        [Number.isFinite(p.price) ? "$" + p.price.toFixed(2) : "\u2014", ""],
        [p.stance_label || "\u2014", stanceCls],
        [p.finish != null ? String(p.finish) : "\u2014", ""],
        [p.result, p.result === "Pending" ? "" : plClass(p.units)],
        [p.result === "Pending" || p.units == null ? "Pending" : fmtUnits2(p.units), p.result === "Pending" ? "" : plClass(p.units)],
      ];
      cells.forEach(([text, cls]) => {
        const td = document.createElement("td");
        td.textContent = text;
        if (cls) td.className = cls;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
  }

  function bindPpEvents() {
    if (!$("pp-section")) return;
    document.querySelectorAll("[data-pp-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.getAttribute("data-pp-preset") || "30";
        state.pp.preset = preset;
        writePpPreset(localStorage, preset);
        state.pp.fetched = false;
        if (state.pageTab === "pp") loadPicksPredictor();
        else syncPpPresetChips();
      });
    });
    const retry = $("pp-retry");
    if (retry) retry.addEventListener("click", () => {
      state.pp.fetched = false;
      loadPicksPredictor();
    });
  }

  /* ---------- NFL TD picks tab (lazy; a static graded snapshot, no TipBot request) ---------- */

  async function loadNflPicks() {
    if (!NFL) return;
    state.nfl.loading = true;
    state.nfl.error = "";
    renderNfl();
    try {
      const res = await API.requestStaticJson("data/nfl-td-picks.json?v=" + APP_VERSION);
      if (!res.ok) throw new Error(res.status === 404 ? "NFL picks not available yet." : "Couldn't load NFL picks (" + res.status + ").");
      const raw = res.data;
      state.nfl.games = NFL.adaptPayload(raw);
      state.nfl.meta = { source: raw.source || "", graded_at: raw.graded_at || "" };
      state.nfl.days = NFL.byDay(state.nfl.games);
      state.nfl.fetched = true;
    } catch (e) {
      state.nfl.error = e && e.message ? e.message : "Couldn't load NFL picks.";
    } finally {
      state.nfl.loading = false;
      renderNfl();
    }
  }

  function renderNfl() {
    if (!$("nfl-section")) return;
    $("nfl-load").hidden = !state.nfl.loading;
    $("nfl-error").hidden = !state.nfl.error || state.nfl.loading;
    $("nfl-error-text").textContent = state.nfl.error || "";
    const has = !!state.nfl.games && !state.nfl.error && !state.nfl.loading;
    $("nfl-body").hidden = !has;
    if (!has) return;
    renderNflTotals();
    renderNflInsights();
    renderNflCalendar();
    const m = state.nfl.meta || {};
    $("nfl-source").textContent =
      (m.source ? "From the " + m.source : "From the TD Predictor") +
      (m.graded_at ? ", graded " + shortDate(m.graded_at.slice(0, 10)) : "") +
      ". Days are US game days; kickoffs show in Melbourne time.";
  }

  const fmtNet = (n) => (n > 0 ? "+" + n : n < 0 ? "\u2212" + Math.abs(n) : "0");
  const fmtRec = (t) => t.hits + "\u2013" + t.misses;

  function renderNflTotals() {
    const t = NFL.computeTotals(state.nfl.games);
    const host = $("nfl-totals");
    host.replaceChildren();
    const edge = t.edge_hits;
    host.append(
      dgGroup("Picks", [
        summaryTile("Hits \u2013 misses", fmtRec(t)),
        summaryTile("Net", fmtNet(t.net), plClass(t.net)),
        summaryTile("Strike rate", fmtPct(t.strike_pct)),
        summaryTile("Scored 2+ TDs", String(t.multi_td)),
      ]),
      dgGroup("Against chance", [
        summaryTile("By chance", t.expected_pct == null ? "\u2014" : fmtPct(t.expected_pct)),
        summaryTile("Expected hits", t.expected_hits == null ? "\u2014" : fmt(t.expected_hits, 1)),
        summaryTile("Hits above chance", edge == null ? "\u2014" : (edge >= 0 ? "+" : "\u2212") + fmt(Math.abs(edge), 1), plClass(edge)),
      ]),
      dgGroup("Games", [
        summaryTile("Went through", String(t.games_seen)),
        summaryTile("Picked \u00b7 skipped", t.games_picked + " \u00b7 " + t.games_skipped),
        summaryTile("Games with a hit", t.games_with_hit + (t.game_hit_pct == null ? "" : " \u00b7 " + fmtPct(t.game_hit_pct))),
        summaryTile("Picks per game", t.picks_per_game == null ? "\u2014" : fmt(t.picks_per_game, 2)),
      ])
    );
  }

  function nflTable(head, rows) {
    const wrap = document.createElement("div");
    wrap.className = "ladder-table-wrap";
    const table = document.createElement("table");
    table.className = "breakdown-table nfl-table";
    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    head.forEach((h) => {
      const th = document.createElement("th");
      th.textContent = h;
      tr.appendChild(th);
    });
    thead.appendChild(tr);
    const tbody = document.createElement("tbody");
    rows.forEach((cells) => {
      const r = document.createElement("tr");
      cells.forEach((c) => {
        const td = document.createElement("td");
        if (c && typeof c === "object") {
          td.textContent = c.text;
          if (c.cls) td.className = c.cls;
        } else td.textContent = c;
        r.appendChild(td);
      });
      tbody.appendChild(r);
    });
    table.append(thead, tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function nflRow(label, t) {
    const vs = t.strike_pct != null && t.expected_pct != null ? Math.round((t.strike_pct - t.expected_pct) * 10) / 10 : null;
    return [
      label,
      String(t.picks),
      fmtRec(t),
      { text: fmtNet(t.net), cls: plClass(t.net) },
      fmtPct(t.strike_pct),
      fmtPct(t.expected_pct),
      { text: vs == null ? "\u2014" : (vs >= 0 ? "+" : "\u2212") + fmt(Math.abs(vs), 1) + " pts", cls: plClass(vs) },
    ];
  }

  function renderNflInsights() {
    const host = $("nfl-insights");
    host.replaceChildren();
    const games = state.nfl.games;
    const t = NFL.computeTotals(games);
    const head = ["", "Picks", "Hit\u2013miss", "Net", "Strike", "By chance", "Edge"];
    const days = state.nfl.days || [];
    const bw = NFL.bestWorst(days);
    if (bw.best && bw.worst) {
      const p = document.createElement("p");
      p.className = "stats-row nfl-callouts";
      const mk = (label, d) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn btn-ghost nfl-callout " + (d.net > 0 ? "pos" : d.net < 0 ? "neg" : "");
        b.textContent = label + ": " + shortDate(d.date) + " " + fmtRec(d) + " (" + fmtNet(d.net) + ")";
        b.addEventListener("click", () => openNflDay(d.date));
        return b;
      };
      p.append(mk("Best day", bw.best), mk("Worst day", bw.worst));
      host.appendChild(p);
    }
    const h1 = document.createElement("h3");
    h1.textContent = "By position";
    host.append(h1, nflTable(head, NFL.byPosition(games).map((r) => nflRow(r.pos, r))));
    const h2 = document.createElement("h3");
    h2.textContent = "One pick vs several in a game";
    host.append(
      h2,
      nflTable(head, [nflRow("One pick", t.single_pick), nflRow("Two or more", t.multi_pick)])
    );
    const h3 = document.createElement("h3");
    h3.textContent = "By week";
    host.append(h3, nflTable(head, NFL.byWeek(games).map((r) => nflRow("Week " + r.week, r))));
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent =
      "By chance is the share of players at that position, in the same game, who scored: what you'd hit picking at random from everyone who touched the ball.";
    host.appendChild(note);
  }

  function nflDayMap() {
    return new Map((state.nfl.days || []).map((d) => [d.date, d]));
  }

  function renderNflCalendar() {
    const days = state.nfl.days || [];
    const span = NFL.dataRange(days);
    const from = span.from || DATES.todayMelbourneIso();
    const to = span.to || from;
    const ym = state.nfl.month || to.slice(0, 7);
    state.nfl.month = ym;
    $("nfl-month-label").textContent = monthTitle(ym);
    $("nfl-prev").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, -1), from, to);
    $("nfl-next").disabled = !CAL.monthOverlapsRange(CAL.ymAdd(ym, 1), from, to);
    const map = nflDayMap();
    const grid = $("nfl-grid");
    grid.replaceChildren();
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => {
      const h = document.createElement("div");
      h.className = "cal-dow";
      h.textContent = d;
      grid.appendChild(h);
    });
    CAL.buildMonthGrid(ym).forEach((iso) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cal-day bp-day nfl-day";
      if (!iso) {
        cell.classList.add("cal-pad");
        cell.disabled = true;
        cell.tabIndex = -1;
        grid.appendChild(cell);
        return;
      }
      const num = document.createElement("span");
      num.className = "cal-num";
      num.textContent = iso.slice(8, 10).replace(/^0/, "");
      cell.appendChild(num);
      const day = map.get(iso);
      if (day) {
        cell.classList.add("cal-has-data", NFL.dayTone(day));
        const graded = day.hits + day.misses;
        const net = document.createElement("span");
        net.className = "hy-pl nfl-net";
        net.textContent = graded ? fmtNet(day.net) : day.picks ? "pend" : "\u2013";
        const rec = document.createElement("span");
        rec.className = "nfl-rec muted";
        rec.textContent = graded ? fmtRec(day) : "no pick";
        const gm = document.createElement("span");
        gm.className = "nfl-games muted";
        gm.textContent = day.games.length + (day.games.length === 1 ? " game" : " games");
        cell.append(net, rec, gm);
        cell.title = shortDate(iso) + " \u00b7 " + fmtRec(day) + " \u00b7 " + day.games.length + " games";
        cell.addEventListener("click", () => openNflDay(iso));
      } else {
        if (!CAL.dateInRange(iso, from, to)) cell.classList.add("cal-out");
        cell.disabled = true;
      }
      grid.appendChild(cell);
    });
  }

  function openNflDay(date) {
    const ym = String(date).slice(0, 7);
    if (state.nfl.month !== ym) {
      state.nfl.month = ym;
      renderNflCalendar();
    }
    const day = nflDayMap().get(date);
    $("day-sheet-title").textContent = "NFL TD picks \u00b7 " + shortDate(date);
    const body = $("day-sheet-body");
    body.replaceChildren();
    if (!day) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "No games this day.";
      body.appendChild(p);
    } else {
      const sum = document.createElement("p");
      sum.className = "stats-row bp-line";
      const l = document.createElement("span");
      l.className = "muted";
      l.textContent = day.games.length + (day.games.length === 1 ? " game" : " games") + " \u00b7 hits\u2013misses ";
      const v = document.createElement("strong");
      v.className = plClass(day.net);
      v.textContent = fmtRec(day) + " (" + fmtNet(day.net) + ")";
      sum.append(l, v);
      body.appendChild(sum);
      day.games.forEach((g) => body.appendChild(nflGameCard(g)));
    }
    $("day-sheet").hidden = false;
    document.body.classList.add("sheet-open");
  }

  function nflLogo(t) {
    const box = document.createElement("span");
    box.className = "nfl-logo";
    const fallback = () => {
      box.replaceChildren();
      box.textContent = t.ab || "?";
      box.classList.add("nfl-logo-fallback");
    };
    if (t.logo && /^https:\/\/a\.espncdn\.com\//.test(t.logo)) {
      const img = document.createElement("img");
      img.src = t.logo;
      img.alt = "";
      img.width = 36;
      img.height = 36;
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener("error", fallback);
      box.appendChild(img);
    } else fallback();
    return box;
  }

  function nflKick(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return new Intl.DateTimeFormat("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Melbourne" }).format(d);
  }

  function nflGameCard(g) {
    const card = document.createElement("div");
    card.className = "day-model card nfl-game";
    const head = document.createElement("div");
    head.className = "nfl-matchup";
    const mk = (t) => {
      const s = document.createElement("span");
      s.className = "nfl-team";
      const n = document.createElement("strong");
      n.textContent = t.ab || "";
      s.append(nflLogo(t), n);
      return s;
    };
    const at = document.createElement("span");
    at.className = "muted";
    at.textContent = "@";
    const kick = document.createElement("span");
    kick.className = "muted nfl-kick";
    kick.textContent = (g.week ? "Wk " + g.week + " \u00b7 " : "") + nflKick(g.kickoff);
    head.append(mk(g.away), at, mk(g.home), kick);
    card.appendChild(head);
    if (!g.picks.length) {
      const p = document.createElement("p");
      p.className = "muted nfl-skip";
      p.textContent = "No pick (went through this game and skipped it).";
      card.appendChild(p);
    } else {
      const ul = document.createElement("ul");
      ul.className = "nfl-picks";
      g.picks.forEach((p) => {
        const li = document.createElement("li");
        const o = NFL.pickOutcome(p);
        li.className = "nfl-pick nfl-" + o;
        const mark = document.createElement("span");
        mark.className = "nfl-mark";
        mark.textContent = o === "hit" ? "\u2713" : o === "miss" ? "\u2717" : "\u2026";
        const name = document.createElement("span");
        name.className = "nfl-pname";
        name.textContent = p.n + (p.j ? " #" + p.j : "");
        const meta = document.createElement("span");
        meta.className = "muted nfl-pmeta";
        meta.textContent = [p.t, p.p].filter(Boolean).join(" \u00b7 ");
        const res = document.createElement("span");
        res.className = "nfl-res";
        res.textContent = o === "hit" ? (p.td > 1 ? p.td + " TDs" : "TD") : o === "miss" ? "No TD" : "Pending";
        li.append(mark, name, meta, res);
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
    const others = (g.scorers || []).filter((s) => !g.picks.some((p) => p.id === String(s.id)));
    if (g.graded) {
      const sc = document.createElement("p");
      sc.className = "muted nfl-scorers";
      sc.textContent = others.length
        ? (g.picks.length ? "Also scored: " : "Scored: ") +
          others.map((s) => s.n + (s.td > 1 ? " \u00d7" + s.td : "") + (s.t ? " (" + s.t + ")" : "")).join(", ")
        : g.picks.length ? "Nobody else scored." : "No non-passing TDs.";
      card.appendChild(sc);
    }
    return card;
  }

  function bindNflEvents() {
    if (!$("nfl-section")) return;
    $("nfl-prev").addEventListener("click", () => {
      state.nfl.month = CAL.ymAdd(state.nfl.month, -1);
      renderNflCalendar();
    });
    $("nfl-next").addEventListener("click", () => {
      state.nfl.month = CAL.ymAdd(state.nfl.month, 1);
      renderNflCalendar();
    });
    $("nfl-retry").addEventListener("click", () => loadNflPicks());
  }

  function bindHybridEvents() {
    if (!$("hybrid-section")) return;
    document.querySelectorAll("[data-page-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setPageTab(btn.getAttribute("data-page-tab")));
    });
    $("hy-prev").addEventListener("click", () => {
      state.hy.month = CAL.ymAdd(state.hy.month || hybridPicksRange().to.slice(0, 7), -1);
      renderHybridCalendar();
    });
    $("hy-next").addEventListener("click", () => {
      state.hy.month = CAL.ymAdd(state.hy.month || hybridPicksRange().to.slice(0, 7), 1);
      renderHybridCalendar();
    });
    const retry = $("hy-retry");
    if (retry) retry.addEventListener("click", () => {
      state.hy.fetched = false;
      loadHybridPicks();
    });
    const sel = $("hy-compare");
    if (sel) {
      sel.value = state.hy.compare || "none";
      sel.addEventListener("change", () => {
        const id = HY.writeCompareChoice(localStorage, sel.value);
        state.hy.compare = id;
        loadHybridCompare();
      });
    }
  }

  function init() {
    API.setDataListener(showDataTime);
    $("ver").textContent = "v" + APP_VERSION;
    state.token = getToken();
    state.includeReconstructed = getIncludeReconstructed();
    const reconToggle = $("toggle-reconstructed");
    if (reconToggle) reconToggle.checked = state.includeReconstructed;
    syncReconToggle();
    if (isDemoMode() && !state.token) state.token = "demo-local"; // localhost ?demo=1 only; never stored
    bindEvents();
    if (BP) readLadderPrefs();
    bindBestPickEvents();
    if (HY) state.hy.compare = HY.readCompareChoice(localStorage);
    bindHybridEvents();
    bindPubsheetEvents();
    bindDisagreeEvents();
    if (PP) state.pp.preset = readPpPreset(localStorage);
    bindPpEvents();
    bindNflEvents();
    const H = window.NDModelsHandoff;
    const authError = H && H.getAuthError ? H.getAuthError() : "";
    if (authError) state.gateMessage = API.describeAuthError(authError);
    const code = H && H.takePendingCode ? H.takePendingCode() : "";
    if (code && !isDemoMode()) {
      state.token = "";
      state.signingIn = true;
      setView();
      API.exchangeAndStore(code, localStorage).then(
        (res) => finishSignIn(res && res.ok, res && res.status),
        () => finishSignIn(false, 0)
      );
      return;
    }
    startSignedIn();
  }

  /** After the one-time #code= exchange: 200 stores the token and loads; anything else shows the Discord button again. */
  function finishSignIn(ok, status) {
    state.signingIn = false;
    if (ok) {
      state.gateMessage = "";
      state.authHandled = false;
      state.forbidden = false;
      state.token = getToken();
    } else {
      // invalid_code (401) or anything else: drop this page's key and show the Discord button again.
      API.clearPrimaryToken(localStorage);
      state.token = "";
      state.gateMessage = API.describeAuthError(status === 429 ? "rate_limited" : "login_failed");
    }
    startSignedIn();
  }

  function startSignedIn() {
    setView();
    if (signedIn()) {
      const to = DATES.todayMelbourneIso();
      $("date-to").value = to;
      state.rangeTo = to;
      state.allTime = true;
      syncRangeInputs();
      loadBestPicks(); // own request; a model-stats failure never blanks it
      applyAllTime();
      if (state.pageTab === "hybrid" || state.pageTab === "pubsheet" || state.pageTab === "disagree" || state.pageTab === "pp" || state.pageTab === "nfl") setPageTab(state.pageTab);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
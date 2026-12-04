/* TipDash Lab API helpers: URL builders and owner GET with soft 404. Token via NDLabAuth. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NDLabApi = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const NOT_LIVE_MSG = "not live yet";

  function baseUrl(cfg) {
    return String((cfg && cfg.API_BASE) || "").replace(/\/+$/, "");
  }

  function buildAllBetsUrl(cfg, fromDate) {
    const from = fromDate || (cfg && cfg.ALL_BETS_FROM) || "2025-01-01";
    const params = new URLSearchParams();
    params.set("from", from);
    return baseUrl(cfg) + (cfg.ENDPOINTS.allBets || "/api/owner/bets") + "?" + params.toString();
  }

  function buildTrainingUrl(cfg, fromIso, toIso) {
    const path = (cfg.ENDPOINTS.training || "")
      .replace("{from}", fromIso)
      .replace("{to}", toIso);
    return baseUrl(cfg) + path;
  }

  function buildTrendsUrl(cfg) {
    return baseUrl(cfg) + (cfg.ENDPOINTS.trends || "");
  }

  function buildModelStatsUrl(cfg) {
    return baseUrl(cfg) + (cfg.ENDPOINTS.modelStats || "");
  }

  function buildModelPicksUrl(cfg) {
    return baseUrl(cfg) + (cfg.ENDPOINTS.modelPicks || "");
  }

  function classifyOwnerStatus(status) {
    if (status === 200) return "ok";
    if (status === 401) return "signin";
    if (status === 404) return "not_live";
    return "error";
  }

  function describeLoaderError(status, kind) {
    if (kind === "not_live" || status === 404) return NOT_LIVE_MSG;
    if (kind === "signin" || status === 401) return "sign in again";
    if (status === 0) return "network error";
    return "HTTP " + status;
  }

  /**
   * GET with Bearer token, credentials omitted. opts: { fetch, token }.
   * Returns { ok, status, kind, text, json, notLive }.
   */
  async function ownerGet(url, opts) {
    const o = opts || {};
    const doFetch = o.fetch || (typeof fetch !== "undefined" ? fetch : null);
    const token = o.token || "";
    const asText = !!o.text;
    if (!doFetch) return { ok: false, status: 0, kind: "error", notLive: false };
    if (!token) return { ok: false, status: 401, kind: "signin", notLive: false };
    let r;
    try {
      r = await doFetch(url, {
        method: "GET",
        headers: { Authorization: "Bearer " + token },
        credentials: "omit",
        cache: "no-store",
      });
    } catch (e) {
      return { ok: false, status: 0, kind: "error", notLive: false };
    }
    const kind = classifyOwnerStatus(r.status);
    if (kind === "not_live") {
      return { ok: false, status: r.status, kind: kind, notLive: true };
    }
    if (kind === "signin" && o.storage && typeof o.clearToken === "function") {
      o.clearToken(o.storage);
    }
    if (!r.ok) return { ok: false, status: r.status, kind: kind, notLive: false };
    if (asText) {
      const text = await r.text();
      return { ok: true, status: 200, kind: "ok", text: text, notLive: false };
    }
    let json = null;
    try {
      json = await r.json();
    } catch (e) {
      json = null;
    }
    return { ok: true, status: 200, kind: "ok", json: json || {}, notLive: false };
  }

  return {
    NOT_LIVE_MSG,
    buildAllBetsUrl,
    buildTrainingUrl,
    buildTrendsUrl,
    buildModelStatsUrl,
    buildModelPicksUrl,
    classifyOwnerStatus,
    describeLoaderError,
    ownerGet,
  };
});
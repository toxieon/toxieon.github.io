/* TipDash Lab sign-in only: URL hash handoff, Discord login URL, POST /api/auth/exchange, token storage.
 * Same contract as models/api.js + models/handoff.js. Isolated so /lab/ can move to a read-only token flow later. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NDLabAuth = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const API_BASE = "https://afl-tipster-bot.onrender.com";
  const TOKEN_KEY = "nd_models_owner_token";
  const FALLBACK_TOKEN_KEYS = ["nd_owner_token"];
  const CANONICAL_RETURN = "https://www.neilldata.com/lab/";
  const RETURN_ORIGINS = ["https://www.neilldata.com", "https://neilldata.com"];

  const MIN_LEN = 16;
  const MAX_LEN = 4096;
  let authError = "";
  let pendingCode = "";

  function returnToUrl(origin) {
    const o = String(origin || "").replace(/\/$/, "");
    for (let i = 0; i < RETURN_ORIGINS.length; i++) {
      if (o === RETURN_ORIGINS[i]) return o + "/lab/";
    }
    return CANONICAL_RETURN;
  }

  function loginUrl(origin) {
    return API_BASE + "/auth/login?return_to=" + encodeURIComponent(returnToUrl(origin));
  }

  function isStoreableToken(token) {
    if (typeof token !== "string") return false;
    if (token.length < MIN_LEN || token.length > MAX_LEN) return false;
    return !/[\s\u0000-\u001f\u007f]/.test(token);
  }

  function isPlausibleCode(code) {
    if (typeof code !== "string") return false;
    if (!code.length || code.length > MAX_LEN) return false;
    return !/[\s\u0000-\u001f\u007f]/.test(code);
  }

  function fragmentParams(hash) {
    let raw = String(hash || "");
    if (raw.charAt(0) === "#") raw = raw.slice(1);
    const out = {};
    if (!raw || raw.charAt(0) === "/") return out;
    const parts = raw.split("&");
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const eq = p.indexOf("=");
      if (eq <= 0) continue;
      const key = p.slice(0, eq);
      if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = p.slice(eq + 1);
    }
    return out;
  }

  function decodeOnce(value) {
    try {
      return decodeURIComponent(value);
    } catch (e) {
      return "";
    }
  }

  function readHashToken(hash) {
    const p = fragmentParams(hash);
    let encoded = null;
    if (Object.prototype.hasOwnProperty.call(p, "t")) encoded = p.t;
    else if (Object.prototype.hasOwnProperty.call(p, "token")) encoded = p.token;
    if (encoded === null) return { hadT: false, token: "" };
    return { hadT: true, token: decodeOnce(encoded) };
  }

  function consumeTokenFragment(loc, storage, hist) {
    authError = "";
    pendingCode = "";
    const hash = loc.hash || "";
    const r = readHashToken(hash);
    const p = fragmentParams(hash);
    const hadError = Object.prototype.hasOwnProperty.call(p, "error");
    const hadSignup = Object.prototype.hasOwnProperty.call(p, "signup");
    const hadCode = Object.prototype.hasOwnProperty.call(p, "code");
    if (hadError) authError = decodeOnce(p.error);
    let stored = false;
    if (r.hadT && isStoreableToken(r.token)) {
      try {
        storage.setItem(TOKEN_KEY, r.token);
        stored = true;
      } catch (e) { /* ignore */ }
    } else if (!r.hadT && !hadError && hadCode) {
      const code = decodeOnce(p.code);
      if (isPlausibleCode(code)) pendingCode = code;
      else authError = "login_failed";
    }
    if (!r.hadT && !hadError && !hadSignup && !hadCode) return { stored: stored, stripped: false };
    if (hist && typeof hist.replaceState === "function") {
      hist.replaceState(null, "", loc.pathname + (loc.search || ""));
    }
    return { stored: stored, stripped: true };
  }

  function takePendingCode() {
    const code = pendingCode;
    pendingCode = "";
    return code;
  }

  function getAuthError() {
    return authError;
  }

  function describeAuthError(code) {
    switch (String(code || "")) {
      case "not_authorised":
        return "That Discord account isn't allowed to sign in here.";
      case "region_declined":
        return "Sign-in isn't available from your region.";
      case "rate_limited":
        return "Too many sign-in attempts. Wait a minute and try again.";
      case "":
        return "";
      default:
        return "Sign-in did not complete. Try again.";
    }
  }

  async function exchangeCode(code, opts) {
    const o = opts || {};
    const doFetch = o.fetch || (typeof fetch !== "undefined" ? fetch : null);
    if (!doFetch || typeof code !== "string" || !code) return { status: 0, token: "", data: {} };
    try {
      const r = await doFetch(API_BASE + "/api/auth/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        credentials: "omit",
        body: JSON.stringify({ code: code }),
      });
      let data = null;
      try {
        data = await r.json();
      } catch (e) {
        data = null;
      }
      data = data || {};
      const token = r.status === 200 && typeof data.token === "string" ? data.token : "";
      return { status: r.status, token: token, data: data };
    } catch (err) {
      return { status: 0, token: "", data: {} };
    }
  }

  async function exchangeAndStore(code, storage, opts) {
    const res = await exchangeCode(code, opts);
    if (res.status === 200 && isStoreableToken(res.token)) {
      saveToken(storage, res.token);
      return { ok: true, status: 200 };
    }
    return { ok: false, status: res.status };
  }

  function readToken(storage) {
    try {
      const keys = [TOKEN_KEY].concat(FALLBACK_TOKEN_KEYS);
      for (let i = 0; i < keys.length; i++) {
        const v = storage.getItem(keys[i]);
        if (v) return v;
      }
    } catch (e) { /* ignore */ }
    return "";
  }

  function saveToken(storage, token) {
    try {
      storage.setItem(TOKEN_KEY, token);
    } catch (e) { /* ignore */ }
  }

  function clearToken(storage) {
    try {
      [TOKEN_KEY].concat(FALLBACK_TOKEN_KEYS).forEach((k) => storage.removeItem(k));
    } catch (e) { /* ignore */ }
  }

  if (typeof window !== "undefined" && window.location && window.localStorage && window.history) {
    consumeTokenFragment(window.location, window.localStorage, window.history);
  }

  return {
    TOKEN_KEY,
    API_BASE,
    returnToUrl,
    loginUrl,
    readToken,
    saveToken,
    clearToken,
    exchangeCode,
    exchangeAndStore,
    describeAuthError,
    consumeTokenFragment,
    fragmentParams,
    readHashToken,
    isStoreableToken,
    takePendingCode,
    getAuthError,
  };
});
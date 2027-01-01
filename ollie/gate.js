/* Ollie Maker gate. Two locks, then the app:
 *  1. Discord, through TipBot, the same sign-in as /models/. TipBot itself answers whether this is the
 *     platform owner: the page asks an owner-only route with a deliberately bad date, which TipBot checks
 *     AFTER the owner check and BEFORE touching the database (400 bad_date = owner, 404 = someone else).
 *  2. Google, the suite's shared sign-in. Must be the suite owner's account.
 * The app and the artwork are not in this public repo. They are files in the owner's Google Drive, so
 * somebody who skips step 1 in their own browser still gets nothing: Google will not give them the files. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  root.NDOllieGate = api; api.start();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var APP_VERSION = "0.1.1";
  // Folder ids are addresses, not keys. Only the owner's Google account can open them.
  var FOLDERS = { root: "1JarAhHWyo03qh8r4vuFJw1CLX7ZCi-2g", sets: "1zU6H6PVrVPE1emU4KR8ytF9ixfnw2PDi", music: "1FUbj2y8ED86dAvz7a6P0AOJ2a6RRsu4q", videos: "1euM7Fw1eWAu-DL31CFOkikk6HzxAr_Zf", app: "1rxlHuMiSgLkLWbkuUivS-IwUiVtupxuV" };
  var APP_FILE = "ollie-app.json", CACHE = "ollie-app", KNOWN = "nd_ollie_ok";
  var DRIVE = "https://www.googleapis.com/drive/v3/files";

  /** TipBot only returns to allowlisted pages. /models/ollie/ is one (it is under /models/) and passes the code straight back here. */
  function loginUrl(apiBase, origin) {
    var o = /^https:\/\/(www\.)?neilldata\.com$/.test(origin) ? origin : "https://www.neilldata.com";
    return apiBase + "/auth/login?return_to=" + encodeURIComponent(o + "/models/ollie/");
  }
  /** What TipBot's answer means: owner | signin | private | busy. Anything unexpected is never "owner". */
  function verdict(status, body) {
    if (status === 400 && body && body.error === "bad_date") return "owner";
    if (status === 401) return "signin";
    if (status === 403 || status === 404) return "private";
    return "busy";
  }
  function sameEmail(a, b) { return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
  /** The newest copy of the app in the App folder. */
  function newest(files) { return (files || []).filter(function (f) { return f.name === APP_FILE; }).sort(function (a, b) { return a.modifiedTime < b.modifiedTime ? 1 : -1; })[0] || null; }
  function isApp(v) { return !!v && typeof v.css === "string" && typeof v.body === "string" && typeof v.js === "string" && v.js.length > 1000; }

  async function askOwner(apiBase, token, doFetch) {
    try {
      var r = await doFetch(apiBase + "/api/owner/bets?from=check", { headers: { Authorization: "Bearer " + token }, credentials: "omit", cache: "no-store" });
      var body = null; try { body = await r.json(); } catch (e) { body = null; }
      return verdict(r.status, body);
    } catch (e) { return "busy"; }
  }

  function start() {
    var API = window.NDModelsApi, $ = function (id) { return document.getElementById(id); }, cfg = window.NDConfig.forApp("upload");
    var buttons = ["gate-discord", "gate-google", "gate-retry", "gate-out"], ready = null;
    function show(text, on) { $("gate-text").textContent = text; buttons.forEach(function (b) { $(b).hidden = (on || []).indexOf(b) < 0; $(b).disabled = false; }); }
    function needDiscord(text) { $("gate-discord").href = loginUrl(API.API_BASE, location.origin); show(text, ["gate-discord"]); }
    async function dropApp() { try { await caches.delete(CACHE); } catch (e) { /* none kept */ } }

    async function discord() {
      var code = window.NDModelsHandoff.takePendingCode(), failed = window.NDModelsHandoff.getAuthError();
      if (code) { show("Signing in"); var x = await API.exchangeAndStore(code, localStorage); if (!x.ok) { needDiscord(API.describeAuthError("login_failed")); return false; } }
      else if (failed) { needDiscord(API.describeAuthError(failed)); return false; }
      var token = API.readToken(localStorage); if (!token) { needDiscord("This page is private. Sign in to open it."); return false; }
      show("Checking your sign-in"); var v = "busy";
      for (var i = 0; i < 4 && v === "busy"; i++) { if (i) { show("Waiting for TipBot to answer"); await new Promise(function (ok) { setTimeout(ok, 2500 * i); }); } v = await askOwner(API.API_BASE, token, fetch.bind(window)); }
      if (v === "owner") return true;
      if (v === "signin") { API.clearToken(localStorage); needDiscord("Your sign-in has run out. Sign in again."); }
      else if (v === "private") { await dropApp(); show("This page is private. That Discord account can't open it.", ["gate-out"]); }
      else show("TipBot isn't answering right now, so your sign-in can't be checked.", ["gate-retry"]);
      return false;
    }

    function loadGoogle() {
      return ready || (ready = new Promise(function (ok, no) {
        if (window.google && google.accounts && google.accounts.oauth2) return ok();
        var s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = ok; s.onerror = function () { ready = null; no(new Error("Google's sign-in could not load. Check your internet.")); }; document.head.appendChild(s);
      }).then(function () { NDAuth.init({ clientId: cfg.googleClientId, scopes: cfg.scopes }); return NDAuth.whenReady(); }));
    }
    async function whoAmI(token) {
      var p = NDAuth.getProfile(); if (p && p.email) return p.email;
      var r = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: "Bearer " + token } }); return r.ok ? (await r.json()).email : "";
    }
    async function google_(tap) {
      var token;
      try { token = await NDAuth.ensureToken({ interactive: tap }); } catch (e) { show(tap ? "Google didn't finish signing in. Try again." : "One more step: connect the Google Drive that holds your videos.", ["gate-google"]); return; }
      show("Opening your Google Drive"); var mail = await whoAmI(token).catch(function () { return ""; });
      if (!sameEmail(mail, cfg.ownerEmail)) { show(mail ? "You're signed in to Google as " + mail + ". Sign in with the account that has the Ollie folder." : "Google didn't say which account this is. Try again.", ["gate-google"]); $("gate-google").dataset.swap = "1"; return; }
      await open_(token);
    }
    async function get(url, token) { var r = await fetch(url, { headers: { Authorization: "Bearer " + token } }); if (!r.ok) throw new Error(r.status === 404 ? "The app file is missing from your Drive." : "Google Drive had a problem (" + r.status + ")."); return r; }
    async function open_(token) {
      try {
        var q = "'" + FOLDERS.app + "' in parents and name = '" + APP_FILE + "' and trashed = false";
        var f = newest((await (await get(DRIVE + "?" + new URLSearchParams({ q: q, fields: "files(id,name,md5Checksum,modifiedTime)" }), token)).json()).files);
        if (!f) throw new Error('The app file is missing. It belongs in "Ollie Video Assets", in the folder called "App (do not delete)".');
        show("Loading the app"); var key = "/ollie/app/" + (f.md5Checksum || f.id), box = null, hit = null;
        try { box = await caches.open(CACHE); hit = await box.match(key); } catch (e) { box = null; }
        var text = hit ? await hit.text() : await (await get(DRIVE + "/" + f.id + "?alt=media", token)).text(), app = JSON.parse(text); if (!isApp(app)) throw new Error("The app file in your Drive is damaged.");
        if (box && !hit) { try { (await box.keys()).forEach(function (k) { box.delete(k); }); await box.put(key, new Response(text)); } catch (e) { /* no room: loads from Drive each time */ } }
        try { localStorage.setItem(KNOWN, "1"); } catch (e) { /* only for the hub tile */ }
        run(app);
      } catch (e) { show(e && e.message ? e.message : "The app could not be opened.", ["gate-retry"]); }
    }
    function run(app) {
      window.OLLIE_DRIVE = Object.freeze({
        root: FOLDERS.root, sets: FOLDERS.sets, music: FOLDERS.music, videos: FOLDERS.videos,
        token: function (o) { return NDAuth.ensureToken({ interactive: !!(o && o.tap), force: !!(o && o.force) }); },
        signOut: async function () { API.clearToken(localStorage); await dropApp(); location.replace("/ollie/"); },
      });
      $("gate-css").remove(); var css = document.createElement("style"); css.textContent = app.css; document.head.appendChild(css);
      document.body.innerHTML = app.body; var s = document.createElement("script"); s.type = "module"; s.src = URL.createObjectURL(new Blob([app.js], { type: "text/javascript" })); document.body.appendChild(s);
    }
    async function go() {
      if (!await discord()) return;
      try { await loadGoogle(); } catch (e) { show(e.message, ["gate-retry"]); return; }
      // an expired session needs a tap: renewing opens a Google window, and phones block that without one
      if (NDAuth.isSignedIn() || (NDAuth.mode() === "server" && NDAuth.hasPriorSession())) await google_(false); else show("One more step: connect the Google Drive that holds your videos.", ["gate-google"]);
    }
    // straight from the tap, or phones block Google's window
    $("gate-google").onclick = function () { $("gate-google").disabled = true; if ($("gate-google").dataset.swap) { delete $("gate-google").dataset.swap; NDAuth.signOut(); } google_(true); };
    $("gate-retry").onclick = function () { show("Checking your sign-in"); go(); };
    $("gate-out").onclick = function () { API.clearToken(localStorage); needDiscord("Sign in with the right Discord account."); };
    go();
  }
  return { APP_VERSION: APP_VERSION, FOLDERS: FOLDERS, loginUrl: loginUrl, verdict: verdict, sameEmail: sameEmail, newest: newest, isApp: isApp, askOwner: askOwner, start: start };
});

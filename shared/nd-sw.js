/* =========================================================================
 *  nd-sw.js: the one service worker every Neill Data app uses.
 *
 *  An app's sw.js only names its cache and its extra offline files:
 *    importScripts("../shared/nd-sw.js?h=...");
 *    NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS, latest: /optional path regex/ });
 *
 *  Rules
 *   - Scripts and styles carry ?h=<hash of their content>, written by scripts/stamp.cjs and
 *     checked in CI. A changed file is a new URL, so a saved copy can never be the wrong one.
 *   - Pages: network first. A new page replaces the saved one only after every script and style
 *     it names is saved and matches its hash. If one is missing or wrong (bad signal, half-finished
 *     deploy), or this takes over WAIT_MS, the saved page opens with its own saved files and the
 *     download finishes in the background for next time. Old and new code are never mixed.
 *   - A file that still doesn't match its stamp an hour later is a bad stamp, not a deploy in
 *     progress: the site's own page opens as it is, so nobody is stuck on an old version.
 *   - Unstamped code and `latest` paths: network first, saved copy after WAIT_MS or offline.
 *   - Everything else on this site (icons, fonts, images): saved copy now, refresh behind it.
 *   - Other sites (Google APIs) and writes are never touched. Only this app's caches are deleted.
 * ========================================================================= */
(function (root) {
  "use strict";
  const WAIT_MS = 4000;
  const BAD_STAMP_MS = 3600000;
  const CODE_TAG = /(<(?:script|link)\b[^>]*?\s(?:src|href)=")([^"]+\.(?:js|css)(?:\?[^"]*)?)(?=")/g;
  const stampOf = (url) => (/[?&]h=([0-9a-f]{8})$/.exec(url) || [])[1];

  /** First 8 hex digits of SHA-256, ignoring CR so a Windows checkout gives the same answer. */
  async function hash(buffer) {
    const bytes = new Uint8Array(buffer).filter((b) => b !== 13);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest.slice(0, 4), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** The stamped scripts and styles a page names, as full URLs. */
  function codeUrls(html, base) {
    const urls = Array.from(html.matchAll(CODE_TAG), (m) => new URL(m[2].replace(/&amp;/g, "&"), base).href);
    return [...new Set(urls)].filter((u) => stampOf(u) && u.startsWith(new URL(base).origin + "/"));
  }

  function start(opts) {
    const NAME = opts.cache;
    const PREFIX = NAME.slice(0, NAME.indexOf("-") + 1);
    const here = root.location.href;
    const open = () => caches.open(NAME);
    const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const pageKey = (url) => { const u = new URL(url, here); return u.origin + u.pathname.replace(/\/$/, "/index.html"); };

    /** Saves one stamped file, reusing a copy any app already has. Rejects if it is not the right file. */
    async function keep(url) {
      const cache = await open();
      if (await cache.match(url)) return;
      const right = async (res) => !!res && res.status === 200 && (await hash(await res.clone().arrayBuffer())) === stampOf(url);
      let res = await caches.match(url);
      if (!(await right(res))) res = await fetch(url, { cache: "no-cache" });
      if (!(await right(res))) throw Object.assign(new Error("not the expected file: " + url), { wrongFile: !!res && res.status === 200 });
      await cache.put(url, res);
    }

    /** Saves a page, but only once all of its code is saved. */
    async function adopt(url, res) {
      const copy = res.clone();
      await Promise.all(codeUrls(await res.text(), url).map(keep));
      await (await open()).put(pageKey(url), copy);
    }

    /** True once this exact page has named a wrong file for over an hour. */
    async function badStamp(url, res) {
      const cache = await open(), key = pageKey(url) + "?wrong-file", id = await hash(await res.arrayBuffer());
      const [was, since] = ((await (await cache.match(key))?.text()) || "").split(" ");
      if (was === id) return Date.now() - since > BAD_STAMP_MS;
      await cache.put(key, new Response(id + " " + Date.now()));
      return false;
    }

    async function page(event) {
      const req = event.request;
      const net = fetch(req, { cache: "no-cache" }); // the 10-minute HTTP cache must not hide a deploy
      const ready = net.then(async (res) => {
        if (res.status !== 200) return res;
        const copy = res.clone();
        await adopt(req.url, res.clone()).catch(async (e) => { if (!e.wrongFile || !(await badStamp(req.url, copy))) throw e; });
        return res;
      });
      event.waitUntil(ready.catch(() => {}));
      const cache = await open();
      const saved = await cache.match(pageKey(req.url));
      if (!saved) return net.catch(async (e) => { const home = await cache.match(pageKey("./")); if (home) return home; throw e; });
      const res = await Promise.race([ready.catch(() => null), later(WAIT_MS)]);
      return res && res.status < 500 ? res : saved;
    }

    async function stamped(event) {
      const url = event.request.url;
      const cache = await open();
      const hit = await cache.match(url);
      if (hit) return hit;
      const kept = keep(url);
      event.waitUntil(kept.catch(() => {}));
      return kept.then(() => cache.match(url)).catch(() => fetch(event.request));
    }

    async function other(event, networkFirst) {
      const req = event.request;
      const net = fetch(req, networkFirst ? { cache: "no-cache" } : undefined);
      const saving = net.then(async (res) => {
        const copy = res.status === 200 && res.clone();
        if (copy) await (await open()).put(req, copy);
      });
      event.waitUntil(saving.catch(() => {}));
      const saved = await (await open()).match(req);
      if (!saved) return net;
      if (!networkFirst) return saved;
      const res = await Promise.race([net.catch(() => null), later(WAIT_MS)]);
      return res && res.status < 500 ? res : saved;
    }

    root.addEventListener("install", (event) => {
      const isPage = (u) => /(\/|\.html)$/.test(u);
      const pages = [...new Set(opts.shell.filter(isPage).map(pageKey))];
      const extras = opts.shell.filter((u) => !isPage(u));
      event.waitUntil((async () => {
        // Pages must be complete, or this install fails and the browser tries again on the next visit.
        await Promise.all(pages.map(async (url) => {
          const res = await fetch(url, { cache: "reload" });
          if (res.status !== 200) throw new Error("page not available: " + url);
          await adopt(url, res);
        }));
        const cache = await open();
        await Promise.all(extras.map((u) => (stampOf(u) ? keep(new URL(u, here).href) : cache.add(new Request(u, { cache: "reload" }))).catch(() => null)));
        await root.skipWaiting();
      })());
    });

    root.addEventListener("activate", (event) => {
      event.waitUntil((async () => {
        const old = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== NAME);
        await Promise.all(old.map((k) => caches.delete(k)));
        await root.clients.claim();
      })());
    });

    root.addEventListener("fetch", (event) => {
      const req = event.request;
      const url = new URL(req.url);
      if (req.method !== "GET" || url.origin !== root.location.origin) return;
      if (req.mode === "navigate") event.respondWith(page(event));
      else if (stampOf(req.url)) event.respondWith(stamped(event));
      else event.respondWith(other(event, /\.(m?js|css)$/.test(url.pathname) || !!(opts.latest && opts.latest.test(url.pathname))));
    });
  }

  const API = { start, hash, codeUrls, CODE_TAG, WAIT_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.NDSW = API;
})(typeof self !== "undefined" ? self : globalThis);

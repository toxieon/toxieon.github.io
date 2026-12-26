"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const NDSW = require("./nd-sw.js");
const ORIGIN = "https://site.test";

/** A tiny browser: Cache Storage, a network map (URL -> body) and one worker. */
async function world(shell = ["./index.html"]) {
  const stores = new Map(), handlers = {}, net = new Map();
  const abs = (r) => (typeof r === "string" ? new URL(r, ORIGIN + "/app/").href : r.url);
  const store = (n) => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n); return {
    match: async (r) => m.get(abs(r))?.clone(), put: async (r, res) => { m.set(abs(r), res); }, add: async (r) => { m.set(abs(r), await fetch(r)); } }; };
  globalThis.caches = { open: async (n) => store(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n),
    match: async (r) => { for (const n of stores.keys()) { const hit = await store(n).match(r); if (hit) return hit; } } };
  globalThis.Request = class { constructor(u) { this.url = abs(u); } };
  globalThis.fetch = async (r) => { const b = net.get(abs(r).replace("?job=1", "")); if (b === undefined) throw new TypeError("offline"); return typeof b === "number" ? new Response("", { status: b }) : new Response(b); };
  Object.assign(globalThis, { addEventListener: (k, f) => { handlers[k] = f; }, location: { href: ORIGIN + "/app/sw.js", origin: ORIGIN }, skipWaiting: async () => {}, clients: { claim: async () => {} } });
  NDSW.start({ cache: "app-1.0.0", shell });
  const run = async (kind) => { let p; handlers[kind]({ waitUntil: (x) => { p = x; } }); await p; };
  const get = async (url, mode = "no-cors") => { const waits = []; let p; handlers.fetch({ request: { url: ORIGIN + url, method: "GET", mode }, respondWith: (x) => { p = x; }, waitUntil: (x) => waits.push(x) }); const t = await (await p).text(); await Promise.all(waits); return t; };
  const deploy = async (code, served = code) => { const u = "/app/a.js?h=" + (await NDSW.hash(Buffer.from(code))); net.set(ORIGIN + "/app/index.html", `<script src="a.js?h=${u.slice(-8)}"></script>`); net.set(ORIGIN + "/app/", net.get(ORIGIN + "/app/index.html")); if (served !== null) net.set(ORIGIN + u, served); return u; };
  return { stores, net, run, get, deploy };
}

test("a deploy is used on the first visit and works offline after it", async () => {
  const w = await world();
  const v1 = await w.deploy("one"); await w.run("install");
  const v2 = await w.deploy("two");
  assert.ok((await w.get("/app/?job=1", "navigate")).includes(v2.slice(-8)));
  w.net.clear();
  assert.ok((await w.get("/app/", "navigate")).includes(v2.slice(-8)));
  assert.equal(await w.get(v2), "two");
  assert.equal(await w.get(v1), "one");
});

test("a half-finished deploy (file missing, or still the old bytes) keeps the whole old page", async () => {
  for (const served of [null, "one"]) {
    const w = await world();
    const v1 = await w.deploy("one"); await w.run("install");
    await w.deploy("two", served);
    assert.ok((await w.get("/app/", "navigate")).includes(v1.slice(-8)));
    assert.equal(await w.get(v1), "one");
  }
});

test("a stamp that stays wrong for an hour stops holding people on the old page", async (t) => {
  const w = await world();
  const v1 = await w.deploy("one"); await w.run("install");
  const v2 = await w.deploy("two", "two, edited without stamping");
  let now = 1e12; t.mock.method(Date, "now", () => now);
  const seen = async () => (await w.get("/app/", "navigate")).includes(v2.slice(-8));
  assert.equal(await seen(), false);
  now += 1800000; assert.equal(await seen(), false);
  now += 1900000; assert.equal(await seen(), true);
  assert.equal(await w.get(v2), "two, edited without stamping");
  await w.deploy("three", "not three"); assert.equal(await seen(), false);   // a new deploy starts its own hour
  w.net.clear(); assert.ok((await w.get("/app/", "navigate")).includes(v1.slice(-8)), "offline still opens a complete page");
});

test("a server error opens the saved page", async () => {
  const w = await world();
  const v1 = await w.deploy("one"); await w.run("install");
  w.net.set(ORIGIN + "/app/", 503);
  assert.ok((await w.get("/app/", "navigate")).includes(v1.slice(-8)));
});

test("an install that cannot save the page's code fails, so the browser retries it", async () => {
  const w = await world(); await w.deploy("one", null);
  await assert.rejects(w.run("install"));
});

test("activate deletes only this app's old caches", async () => {
  const w = await world();
  for (const n of ["app-0.9.0", "app-1.0.0", "apple-1.0.0", "other-0.9.0"]) await caches.open(n);
  await w.run("activate");
  assert.deepEqual([...w.stores.keys()].sort(), ["app-1.0.0", "apple-1.0.0", "other-0.9.0"]);
});

"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const gate = require("./gate.js");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const ROOT = path.join(__dirname, "..");

test("only TipBot's owner answer opens the gate; everything unexpected stays shut", () => {
  assert.equal(gate.verdict(400, { error: "bad_date" }), "owner");
  for (const [s, b] of [[200, {}], [200, { ok: true }], [400, {}], [400, null], [400, { error: "other" }], [0, null], [429, {}], [500, {}], [503, { error: "db_busy" }]]) assert.equal(gate.verdict(s, b), "busy", s + JSON.stringify(b));
  assert.equal(gate.verdict(401, {}), "signin");
  assert.equal(gate.verdict(404, { error: "not_found" }), "private");
  assert.equal(gate.verdict(403, {}), "private");
});
test("the owner question carries the token, no cookies, and a network failure is not a yes", async () => {
  let seen; const v = await gate.askOwner("https://bot", "tok", async (u, o) => { seen = [u, o]; return { status: 400, json: async () => ({ error: "bad_date" }) }; });
  assert.equal(v, "owner"); assert.equal(seen[0], "https://bot/api/owner/bets?from=check"); assert.equal(seen[1].headers.Authorization, "Bearer tok"); assert.equal(seen[1].credentials, "omit");
  assert.equal(await gate.askOwner("https://bot", "tok", async () => { throw new Error("offline"); }), "busy");
});
test("sign-in returns to a page TipBot allows, on this site only", () => {
  assert.equal(gate.loginUrl("https://bot", "https://neilldata.com"), "https://bot/auth/login?return_to=" + encodeURIComponent("https://neilldata.com/models/ollie/"));
  assert.match(gate.loginUrl("https://bot", "https://evil.example"), /www\.neilldata\.com/);
  assert.match(read("../models/ollie/relay.js"), /location\.replace\("\/ollie\/" \+ location\.hash\)/);
});
test("Google account must match the owner exactly", () => {
  assert.ok(gate.sameEmail("A@b.com ", "a@B.com")); assert.ok(!gate.sameEmail("", "")); assert.ok(!gate.sameEmail("x@b.com", "a@b.com"));
});
test("picks the newest app file and refuses a broken one", () => {
  assert.equal(gate.newest([{ id: 1, name: "ollie-app.json", modifiedTime: "2027-01-01" }, { id: 2, name: "ollie-app.json", modifiedTime: "2027-01-02" }, { id: 3, name: "other.json", modifiedTime: "2028" }]).id, 2);
  assert.equal(gate.newest([]), null); assert.ok(!gate.isApp({ css: "", body: "", js: "short" })); assert.ok(!gate.isApp(null));
});
test("private: noindex, unlisted, and no app or artwork in the repo", () => {
  assert.match(read("index.html"), /noindex,nofollow/); assert.ok(fs.existsSync(path.join(__dirname, ".nd-private")));
  assert.match(fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8"), /^Disallow: \/ollie\/$/m);
  for (const f of ["hub/apps.json", "sitemap.xml"]) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), "utf8"), /ollie/i);
  assert.ok(!fs.readdirSync(__dirname).some((f) => /\.(zip|webp|mp4|mp3)$|^ollie-app/.test(f)));
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(read("index.html"))[1]; assert.doesNotMatch(csp, /script-src[^;]*('unsafe-inline'|'unsafe-eval')/);
});
test("versions agree", () => {
  const v = read("VERSION").trim(); assert.equal(gate.APP_VERSION, v); for (const m of read("index.html").matchAll(/\?v=([\d.]+)/g)) assert.equal(m[1], v); assert.match(read("CHANGELOG.md"), new RegExp("## " + v.replace(/\./g, "\\.") + " "));
});

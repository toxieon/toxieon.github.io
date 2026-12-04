"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Api = require("./api.js");
const Cfg = require("./config.js");

test("buildAllBetsUrl appends from query", () => {
  const url = Api.buildAllBetsUrl(Cfg, "2025-06-01");
  assert.equal(new URL(url).searchParams.get("from"), "2025-06-01");
  assert.match(url, /\/api\/owner\/bets\?/);
});

test("buildTrainingUrl substitutes date range", () => {
  const url = Api.buildTrainingUrl(Cfg, "2026-01-01", "2026-01-31");
  assert.match(url, /from=2026-01-01/);
  assert.match(url, /to=2026-01-31/);
});

test("ownerGet treats 404 as not live", async () => {
  const fetch = async () => ({ status: 404, ok: false, json: async () => ({}) });
  const res = await Api.ownerGet("https://example.com/x", {
    fetch,
    token: "x".repeat(20),
  });
  assert.equal(res.notLive, true);
  assert.equal(res.kind, "not_live");
});

test("describeLoaderError maps not live", () => {
  assert.equal(Api.describeLoaderError(404, "not_live"), Api.NOT_LIVE_MSG);
});
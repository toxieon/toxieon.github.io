"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("./core.js");
const Imp = require("./import.js");

test("parseCSV reads simple bet rows", () => {
  const rows = Core.parseCSV("date,profit_units\n2026-01-01,1.5\n");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, "2026-01-01");
  assert.equal(rows[0].profit_units, "1.5");
});

test("routeImport detects bookie statement CSV", () => {
  const route = Imp.routeImport([
    { bookie_id: "x", period: "2026-01", status: "complete", net: "10", spent: "5" },
  ]);
  assert.equal(route.kind, "bankroll");
});

test("mapBankrollRows keeps complete statements only", () => {
  const out = Imp.mapBankrollRows([
    { bookie_id: "a", period: "2026-01", status: "complete", net: "12", spent: "3" },
    { bookie_id: "b", period: "2026-01", status: "pending", net: "0", spent: "0" },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].profit, 12);
  assert.equal(out[0].date, "2026-01-01");
});
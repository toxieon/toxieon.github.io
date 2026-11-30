"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");

const bundleStart = html.indexOf("const JOB_PREFILL_MAX = 8192;");
const bundleEnd = html.indexOf("\nlet pendingJobPrefill = null;");
assert.ok(bundleStart >= 0 && bundleEnd > bundleStart, "job prefill bundle not found");
const src = html.slice(bundleStart, bundleEnd);
const ctx = vm.createContext({ atob: (s) => Buffer.from(s, "base64").toString("binary") });
vm.runInContext(src, ctx);
const JOB_PREFILL_MAX = 8192;

const { parseJobPrefillPayload } = ctx;

const DEMO_JOB = {
  v: 1,
  job_id: "job-demo-001",
  source: "demo-receiver",
  agency: "Demo Agency",
  client: {
    name: "Demo Client",
    phone: "0400 000 000",
    email: "demo@example.test",
    address: "1 Example St, Testville"
  },
  tenant: {
    name: "Must Not Appear",
    phone: "0999 999 999"
  },
  work_order_ref: "WO-DEMO-42",
  due: "2026-12-15",
  scope: "- Install demo equipment\n- Test handover",
  status: "new",
  quote_id: null
};

test("valid payload (encodeURIComponent JSON)", () => {
  const enc = encodeURIComponent(JSON.stringify(DEMO_JOB));
  const r = parseJobPrefillPayload(enc);
  assert.equal(r.ok, true);
  assert.equal(r.data.client.name, "Demo Client");
  assert.equal(r.data.client.phone, "0400 000 000");
  assert.equal(r.data.client.email, "demo@example.test");
  assert.equal(r.data.client.address, "1 Example St, Testville");
  assert.equal(r.data.scopeOfWorks, "- Install demo equipment\n- Test handover");
  assert.match(r.data.notes, /Due: 2026-12-15/);
  assert.match(r.data.notes, /Ref: WO-DEMO-42/);
  assert.match(r.data.notes, /Agency: Demo Agency/);
  assert.match(r.data.notes, /Source: demo-receiver/);
});

test("valid payload (base64url JSON)", () => {
  const enc = Buffer.from(JSON.stringify(DEMO_JOB), "utf8").toString("base64url");
  const r = parseJobPrefillPayload(enc);
  assert.equal(r.ok, true);
  assert.equal(r.data.client.name, "Demo Client");
});

test("tenant fields are ignored", () => {
  const enc = encodeURIComponent(JSON.stringify(DEMO_JOB));
  const r = parseJobPrefillPayload(enc);
  assert.equal(r.ok, true);
  assert.notEqual(r.data.client.name, "Must Not Appear");
  assert.equal(r.data.client.phone, "0400 000 000");
});

test("bad JSON", () => {
  const r = parseJobPrefillPayload("not-json{{{");
  assert.equal(r.ok, false);
  assert.equal(r.error, "parse");
});

test("oversize payload", () => {
  const r = parseJobPrefillPayload("x".repeat(JOB_PREFILL_MAX + 1));
  assert.equal(r.ok, false);
  assert.equal(r.error, "oversize");
});

test("bad due date is dropped", () => {
  const job = { ...DEMO_JOB, due: "2026-13-40" };
  const r = parseJobPrefillPayload(encodeURIComponent(JSON.stringify(job)));
  assert.equal(r.ok, true);
  assert.doesNotMatch(r.data.notes, /Due:/);
  assert.match(r.data.notes, /Ref: WO-DEMO-42/);
});

test("HTML in scope stays literal text", () => {
  const xss = '<img onerror="alert(1)">';
  const job = { ...DEMO_JOB, scope: xss };
  const r = parseJobPrefillPayload(encodeURIComponent(JSON.stringify(job)));
  assert.equal(r.ok, true);
  assert.equal(r.data.scopeOfWorks, xss);
});

test("hash clear uses window.history so it is not shadowed by the quotes history array", () => {
  const start = html.indexOf("function consumeJobPrefillFromHash");
  const end = html.indexOf("\nfunction quoteInProgressForPrefill");
  assert.ok(start >= 0 && end > start, "consumeJobPrefillFromHash not found");
  const src = html.slice(start, end);
  assert.match(src, /window\.history\.replaceState/);
  assert.doesNotMatch(src, /(?<!window\.)history\.replaceState/);
});

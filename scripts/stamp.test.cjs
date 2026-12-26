"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { stamp, check, hash } = require("./stamp.cjs");
const NDSW = require("../shared/nd-sw.js");

function site() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nd-stamp-"));
  const w = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };
  w("shared/nd-sw.js", "// worker\n");
  w("shared/lib.js", 'load("vendor/big.min.js");\n');
  w("shared/vendor/big.min.js", "big\n");
  for (const a of ["one", "two"]) {
    w(a + "/index.html", '<link rel="stylesheet" href="s.css?v=1.0.0" />\n<script src="../shared/lib.js" defer></script><script src="https://x.test/y.js"></script>');
    w(a + "/s.css", "a{}\n");
    w(a + "/sw.js", 'importScripts("../shared/nd-sw.js");\n');
  }
  const fix = () => { const r = stamp(root); for (const [f, t] of r.changes) fs.writeFileSync(f, t, "latin1"); return r.errors; };
  return { root, w, fix, read: (f) => fs.readFileSync(path.join(root, f), "utf8") };
}

test("every script and style on the site is stamped with its current content", () => {
  assert.deepEqual(check(path.join(__dirname, "..")), []);
});

test("an unstamped or stale file fails, and stamping fixes it", () => {
  const s = site();
  assert.ok(check(s.root).length > 0);
  assert.deepEqual(s.fix(), []);
  assert.deepEqual(check(s.root), []);
  assert.match(s.read("one/index.html"), /s\.css\?v=1\.0\.0&h=[0-9a-f]{8}"/);
  assert.match(s.read("one/index.html"), /"https:\/\/x\.test\/y\.js"/);
  s.w("one/s.css", "b{}\n");
  assert.match(check(s.root).join(), /one.index\.html: script\/style stamp missing or stale/);
});

test("a change deep in a shared library gives every app that uses it a new URL", () => {
  const s = site(); s.fix();
  const before = [s.read("one/index.html"), s.read("two/index.html")];
  s.w("shared/vendor/big.min.js", "bigger\n"); s.fix();
  assert.notEqual(s.read("one/index.html"), before[0]);
  assert.notEqual(s.read("two/index.html"), before[1]);
});

test("missing files, hand-written workers and unstampable references are errors", () => {
  const s = site(); s.fix();
  s.w("one/sw.js", "self.addEventListener('fetch', () => {});");
  s.w("two/index.html", '<script src="gone.js"></script><script src=\'../shared/lib.js\'></script><script src="more.js"></script>');
  s.w("two/more.js", 'import("./late.js");');
  const out = check(s.root).join("\n");
  assert.match(out, /one\/sw\.js: use the shared worker/);
  assert.match(out, /two\/gone\.js does not exist/);
  assert.match(out, /double quotes around \.\.\/shared\/lib\.js/);
  assert.match(out, /\.\/late\.js is loaded without a stamp/);
});

test("the worker computes the same hash as the stamper, with or without Windows line endings", async () => {
  for (const text of ["a\nb\n", "a\r\nb\r\n"]) assert.equal(await NDSW.hash(Buffer.from(text)), hash("a\nb\n"));
  const bytes = fs.readFileSync(path.join(__dirname, "../shared/nd-auth.js"));
  assert.equal(await NDSW.hash(bytes), hash(bytes.toString("latin1")));
});

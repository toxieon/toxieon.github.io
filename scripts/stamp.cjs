#!/usr/bin/env node
/* Content stamps (?h=<hash>) on every local script and style, for each app folder with a sw.js.
 *
 *   node scripts/stamp.cjs          write the stamps (run after editing any .js or .css)
 *   node scripts/stamp.cjs --check  exit 1 if one is missing or stale (run by lint-release and npm test)
 *
 * The stamp is the file's own content hash, so changing a shared file gives every page that uses it
 * a new URL, whether or not that app's VERSION moved. shared/nd-sw.js relies on this and checks it.
 * Stamped: <script src> and <link href> in the app's pages, and "../shared/..." or "vendor/..." code
 * named in quotes in the app's scripts and sw.js (files loaded on demand). */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { CODE_TAG } = require("../shared/nd-sw.js");

const LITERAL = /(["'`])((?:\.\.\/shared\/|vendor\/)[^"'`?\s]+\.(?:m?js|css))(?:\?h=[0-9a-f]{8})?\1/g;
const LOOSE = /(\w+\()?\s*["'`](\.\.?\/[^"'`?\s]+\.(?:m?js|css))["'`]/g; // a local code file named without a stamp
const hash = (text) => crypto.createHash("sha256").update(text.replace(/\r/g, ""), "latin1").digest("hex").slice(0, 8);
const isVendor = (file) => /[\\/]vendor[\\/]/.test(file);

function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" || e.name === "vendor" ? [] : htmlFiles(p);
    return e.name.endsWith(".html") ? [p] : [];
  });
}

/** Returns { errors, changes: Map(file -> new text) } for a site root. */
function stamp(root) {
  const errors = [], done = new Map(), changes = new Map();
  const rel = (f) => path.relative(root, f).split(path.sep).join("/");
  const read = (f) => fs.readFileSync(f, "latin1"); // latin1 keeps every byte as it is

  function hashOf(file, from) {
    if (!fs.existsSync(file)) { errors.push(`${rel(from)}: ${rel(file)} does not exist`); return "00000000"; }
    return hash(finish(file));
  }
  const withStamp = (ref, h) => { const [p, q = ""] = ref.split("?"); return p + "?" + [...q.split("&").filter((x) => x && !x.startsWith("h=")), "h=" + h].join("&"); };

  /** The file's text with every stamp inside it correct (files it loads are done first). */
  function finish(file) {
    if (done.has(file)) return done.get(file);
    const before = read(file);
    let text = before;
    done.set(file, text); // stops a loop
    if (!isVendor(file) && !file.endsWith(".css")) {
      const top = path.join(root, rel(file).split("/")[0]);
      if (file.endsWith(".html")) {
        text = text.replace(CODE_TAG, (all, tag, ref) => {
          if (/^(https?:)?\/\//.test(ref)) return all;
          const p = ref.split("?")[0];
          return tag + withStamp(ref, hashOf(p.startsWith("/") ? path.join(root, p) : path.join(path.dirname(file), p), file));
        });
        for (const m of text.matchAll(/<(?:script\b[^>]*?\ssrc|link\b[^>]*?\shref)=(?!")\s*'?([^\s'">]+\.(?:js|css))/g)) errors.push(`${rel(file)}: put double quotes around ${m[1]} so it can be stamped`);
      } else {
        for (const m of text.matchAll(LOOSE)) if (!m[2].startsWith("../shared/") && !/^(require|register)\($/.test(m[1] || "")) errors.push(`${rel(file)}: ${m[2]} is loaded without a stamp (load it from the page, or from ../shared/ or vendor/)`);
      }
      text = text.replace(LITERAL, (all, q, ref) => {
        const target = path.join(top, ref);
        return target === file ? all : q + ref + "?h=" + hashOf(target, file) + q; // a file may name itself in a comment
      });
    }
    done.set(file, text);
    if (text !== before) changes.set(file, text);
    return text;
  }

  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    const dir = path.join(root, ent.name), sw = path.join(dir, "sw.js");
    if (!ent.isDirectory() || ent.name.startsWith(".") || ent.name === "node_modules" || !fs.existsSync(sw)) continue;
    if (!/importScripts\("\.\.\/shared\/nd-sw\.js/.test(read(sw))) errors.push(`${ent.name}/sw.js: use the shared worker (importScripts("../shared/nd-sw.js") then NDSW.start)`);
    [sw, ...htmlFiles(dir)].forEach((f) => finish(f));
  }
  return { errors, changes };
}

/** Problems as text lines, for lint-release. */
function check(root) {
  const { errors, changes } = stamp(root);
  return [...errors, ...[...changes.keys()].map((f) => `${path.relative(root, f)}: script/style stamp missing or stale (run: node scripts/stamp.cjs)`)];
}

module.exports = { stamp, check, hash };

if (require.main === module) {
  const root = path.join(__dirname, "..");
  if (process.argv.includes("--check")) {
    const bad = check(root);
    if (bad.length) { console.error("stamp FAILED\n - " + bad.join("\n - ")); process.exit(1); }
    console.log("stamp OK");
  } else {
    const { errors, changes } = stamp(root);
    for (const [f, text] of changes) fs.writeFileSync(f, text, "latin1");
    console.log(`stamp: updated ${changes.size} file(s)`);
    if (errors.length) { console.error(" - " + errors.join("\n - ")); process.exit(1); }
  }
}

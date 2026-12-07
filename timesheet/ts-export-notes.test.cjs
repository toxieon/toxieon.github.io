"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const TsExportNotes = require("./ts-export-notes.js");

const AUTO = TsExportNotes.AUTO_MISSED_CLOCKOFF_NOTE;
const clean = (s) => TsExportNotes.sanitiseSessionNotesForExport(s);

test("sanitiseSessionNotesForExport removes only auto missed clock-off phrases", () => {
  assert.equal(clean(""), "");
  assert.equal(clean(AUTO), "");
  assert.equal(clean(`Site walkthrough / ${AUTO}`), "Site walkthrough");
  assert.equal(clean("Installed meter at depot 12"), "Installed meter at depot 12");
  assert.equal(clean("missed clock off manually noted"), "missed clock off manually noted");
});

test("sanitiseSessionNotesForExport handles dash variants, repeats, and separators", () => {
  assert.equal(clean("Auto clock-off (missed) - snapped to standard finish"), "");
  assert.equal(clean("Auto clock-off (missed) – snapped to standard finish"), "");
  assert.equal(clean("Auto clock-off (missed) − snapped to standard finish"), "");
  assert.equal(clean(`  ${AUTO}  `), "");
  assert.equal(clean(`${AUTO} / ${AUTO}`), "");
  assert.equal(clean(`${AUTO} / Panel swap`), "Panel swap");
  assert.equal(clean(`Start note / ${AUTO} / End note`), "Start note / End note");
  assert.equal(clean(`Panel swap\n${AUTO}`), "Panel swap");
  assert.equal(clean(`Panel swap ${AUTO}`), "Panel swap");
});

test("sanitiseSessionNotesForExport preserves user-written slashes", () => {
  assert.equal(clean("Replaced 1/2 inch conduit"), "Replaced 1/2 inch conduit");
  assert.equal(clean("Replaced 1 / 2 inch conduit"), "Replaced 1 / 2 inch conduit");
  assert.equal(clean(`Replaced 1/2 inch conduit / ${AUTO}`), "Replaced 1/2 inch conduit");
  assert.equal(clean(`Cut 1/2 conduit / ${AUTO} / labelled board`), "Cut 1/2 conduit / labelled board");
});

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const TsExportNotes = require("./ts-export-notes.js");

const AUTO = TsExportNotes.AUTO_MISSED_CLOCKOFF_NOTE;

test("sanitiseSessionNotesForExport removes only auto missed clock-off phrases", () => {
  assert.equal(TsExportNotes.sanitiseSessionNotesForExport(""), "");
  assert.equal(TsExportNotes.sanitiseSessionNotesForExport(AUTO), "");
  assert.equal(TsExportNotes.sanitiseSessionNotesForExport(`Site walkthrough / ${AUTO}`), "Site walkthrough");
  assert.equal(TsExportNotes.sanitiseSessionNotesForExport("Installed meter at depot 12"), "Installed meter at depot 12");
  assert.equal(TsExportNotes.sanitiseSessionNotesForExport("missed clock off manually noted"), "missed clock off manually noted");
});
/* Strip auto-generated shift notes from shared exports (text, CSV). Internal UI keeps full notes. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TsExportNotes = factory();
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this, function () {
  /** Exact phrase written by reconcileOpenSessions when a missed clock-off is snapped. */
  const AUTO_MISSED_CLOCKOFF_NOTE = "Auto clock-off (missed) — snapped to standard finish";

  // Hyphen, non-breaking hyphen, figure/en/em dashes, horizontal bar, minus, fullwidth hyphen.
  const DASH = "[\\-\\u2010\\u2011\\u2012\\u2013\\u2014\\u2015\\u2212\\uFE58\\uFE63\\uFF0D]";
  // Whole auto phrase, wherever it sits in the note (not only as its own " / " segment).
  const AUTO_PHRASE_RE = new RegExp(
    "Auto\\s+clock" + DASH + "?\\s*off\\s*\\(\\s*missed\\s*\\)\\s*" + DASH + "?\\s*snapped\\s+to\\s+standard\\s+finish\\.?",
    "gi"
  );
  const MARK = "\u0000";
  // Note-join separators the app uses (' / ') plus newline / pipe / middot left beside a removed phrase.
  const SEP = "(?:\\s*\\/\\s*|\\s*\\|\\s*|\\s*·\\s*|\\n+)";

  function isAutoExportNotePart(part) {
    const s = String(part || "").trim();
    if (!s) return false;
    AUTO_PHRASE_RE.lastIndex = 0;
    return AUTO_PHRASE_RE.test(s) && s.replace(AUTO_PHRASE_RE, "").trim() === "";
  }

  function sanitiseSessionNotesForExport(notes) {
    const raw = String(notes == null ? "" : notes);
    if (!raw.trim()) return "";
    AUTO_PHRASE_RE.lastIndex = 0;
    if (!AUTO_PHRASE_RE.test(raw)) return raw.trim();
    AUTO_PHRASE_RE.lastIndex = 0;
    let s = raw.replace(AUTO_PHRASE_RE, MARK);
    // Drop a separator that only existed to join the removed phrase.
    s = s.replace(new RegExp(SEP + MARK, "g"), "");
    s = s.replace(new RegExp(MARK + SEP, "g"), "");
    s = s.replace(new RegExp(MARK, "g"), "");
    // Collapse doubled join separators created by removing a middle phrase.
    s = s.replace(/(?:\s+\/\s+){2,}/g, " / ");
    s = s.replace(/^\s*\/\s*/, "").replace(/\s*\/\s*$/, "");
    return s.replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").trim();
  }

  return { AUTO_MISSED_CLOCKOFF_NOTE, sanitiseSessionNotesForExport, isAutoExportNotePart };
});

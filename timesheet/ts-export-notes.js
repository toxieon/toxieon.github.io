/* Strip auto-generated shift notes from shared exports (text, CSV). Internal UI keeps full notes. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TsExportNotes = factory();
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this, function () {
  /** Exact phrase written by reconcileOpenSessions when a missed clock-off is snapped. */
  const AUTO_MISSED_CLOCKOFF_NOTE = "Auto clock-off (missed) — snapped to standard finish";

  const AUTO_NOTE_REGEX = /^Auto clock-off\s*\(missed\)\s*[—\-]\s*snapped to standard finish$/i;

  function isAutoExportNotePart(part) {
    const s = String(part || "").trim();
    if (!s) return false;
    return s === AUTO_MISSED_CLOCKOFF_NOTE || AUTO_NOTE_REGEX.test(s);
  }

  function sanitiseSessionNotesForExport(notes) {
    const raw = String(notes || "").trim();
    if (!raw) return "";
    return raw
      .split(/\s*\/\s*/)
      .map((p) => p.trim())
      .filter((p) => p && !isAutoExportNotePart(p))
      .join(" / ");
  }

  return { AUTO_MISSED_CLOCKOFF_NOTE, sanitiseSessionNotesForExport, isAutoExportNotePart };
});
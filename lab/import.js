/* CSV/JSON file import routing (browser-only helpers, testable). */
(function (root, factory) {
  "use strict";
  const imp = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = imp;
  root.NDLabImport = imp;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function rowsFromFile(name, text, parseCSV) {
    let rows;
    if (/\.json$/i.test(name)) {
      const j = JSON.parse(text);
      rows = Array.isArray(j)
        ? j
        : j.bets || j.tips || j.picks || j.statements || j.rows;
    } else {
      rows = parseCSV(text);
    }
    if (!rows?.length) throw new Error("no rows found");
    return rows;
  }

  function routeImport(rows) {
    if ("market_p_pre_jump" in rows[0]) return { kind: "runners", rows };
    if ("bookie_id" in rows[0] && "period" in rows[0])
      return { kind: "bankroll", rows };
    return { kind: "generic", rows };
  }

  function mapBankrollRows(rows) {
    return rows
      .filter((r) => r.status === "complete")
      .map((r) => ({
        ...r,
        date: r.period + "-01",
        profit: r.net === "" || r.net == null ? null : Number(r.net),
        stake: Number(r.spent) || null,
        result: "",
        _daily: true,
        wins: 0,
      }));
  }

  return { rowsFromFile, routeImport, mapBankrollRows };
});
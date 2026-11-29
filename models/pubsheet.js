/* Pub sheet daily units: payload adapter and totals for GET /api/model-stats/pubsheet-picks.
 * Same shape as hybrid-picks. Reuses hybrid normalisation and totals rules. */
(function (root, factory) {
  "use strict";
  const Hybrid = (typeof module !== "undefined" && module.exports)
    ? require("./hybrid.js")
    : root.NDModelsHybrid;
  const api = factory(Hybrid);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NDModelsPubsheet = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (HY) {
  "use strict";

  function dayList(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];
    for (const k of ["days", "pubsheet_picks", "pub_sheet_picks", "pub_sheet", "data"]) {
      if (Array.isArray(payload[k])) return payload[k];
    }
    return [];
  }

  /**
   * Adapter for GET /api/model-stats/pubsheet-picks.
   * Contracted shape: {ok, range:{from,to}, days:[{date, picks:[{horse,track,race_no,price,price_stage,stake_units,result,pl_units}]}]}
   * Also accepts pubsheet_picks / pub_sheet_picks / pub_sheet / data, or a bare array.
   * Rows with omitted:true are dropped. Totals rules match Hybrid: pending and scratched
   * are excluded from W-L, n, units staked and ROI; ROI = net / staked.
   */
  function adaptPubsheetPayload(payload) {
    const days = dayList(payload);
    if (Array.isArray(payload)) return HY.adaptHybridPayload(payload);
    const shaped = Object.assign({}, payload && typeof payload === "object" ? payload : {}, { days: days });
    return HY.adaptHybridPayload(shaped);
  }

  function computePubsheetTotals(days) {
    return HY.computeHybridTotals(days);
  }

  /** Synthetic days for localhost ?demo=1 only. Obviously fake names. Not live betting data. */
  function demoPubsheetPicks(from, to) {
    const horses = ["Pub Demo Colt", "Sheet Sample", "Mock Maiden", "Fixture Filly", "Practice Pacer"];
    const tracks = ["Demo Meadows", "Sample Downs", "Fixture Park"];
    const results = ["won", "lost", "won", "lost", "scratched", "won", "pending", "lost"];
    const days = [];
    let t = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
    const end = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
    for (let i = 0; t <= end && i < 400; i++, t += 86400000) {
      if (i % 6 === 4) continue;
      const date = new Date(t).toISOString().slice(0, 10);
      const count = 2 + (i % 3);
      const picks = [];
      for (let j = 0; j < count; j++) {
        const res = t === end && j === 0 ? "pending" : results[(i + j) % results.length];
        const price = [1.7, 2.4, 3.2, 1.9, 2.8][(i + j) % 5];
        picks.push({
          horse: horses[(i + j) % horses.length],
          track: tracks[(i + j) % tracks.length],
          race_no: 1 + ((i + j) % 8),
          price,
          price_stage: "tip",
          stake_units: 1,
          result: res,
          pl_units: res === "won" ? HY.round2(price - 1) : res === "lost" ? -1 : res === "pending" ? null : 0,
        });
      }
      days.push({ date, picks });
    }
    return { ok: true, range: { from, to }, days };
  }

  return {
    adaptPubsheetPayload,
    computePubsheetTotals,
    demoPubsheetPicks,
    dayTone: HY.dayTone,
    dataRange: HY.dataRange,
    round2: HY.round2,
  };
});

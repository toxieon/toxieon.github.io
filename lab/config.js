/* TipDash Lab public config (no secrets). */
(function (root, factory) {
  "use strict";
  const cfg = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = cfg;
  root.NDLabConfig = cfg;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  return {
    API_BASE: "https://afl-tipster-bot.onrender.com",
    TRAINING_FROM: "2026-10-01",
    ALL_BETS_FROM: "2025-01-01",
    ENDPOINTS: {
      trends: "/api/owner/tipster-trends?days=400&tips=1",
      training: "/api/owner/horse/training.csv?from={from}&to={to}",
      modelStats: "/api/model-stats?from=all",
      allBets: "/api/owner/bets",
      modelPicks: "/api/model-stats/picks?from=all",
    },
  };
});
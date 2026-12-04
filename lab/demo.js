/* Demo runner grid for localhost ?demo=1 or signed-out "Try demo". */
(function (root, factory) {
  "use strict";
  const demo = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = demo;
  root.NDLabDemo = demo;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function isDemoHost() {
    try {
      const h = location.hostname;
      return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
    } catch (e) {
      return false;
    }
  }

  function isDemoQuery() {
    try {
      return new URLSearchParams(location.search).get("demo") === "1";
    } catch (e) {
      return false;
    }
  }

  function generateRunners(Core) {
    const r = Core.rng(42);
    const rows = [];
    const venues = [
      "Flemington",
      "Caulfield",
      "Sandown",
      "Pakenham",
      "Randwick",
      "Eagle Farm",
    ];
    const jk = ["Jockey A", "Jockey B", "Jockey C", "Jockey D"];
    for (let d = 0; d < 90; d++) {
      const day = new Date(Date.UTC(2026, 8, 5) + d * 864e5)
        .toISOString()
        .slice(0, 10);
      for (let n = 1; n <= 6; n++) {
        const size = 7 + Math.floor(r() * 7);
        const s = Array.from({ length: size }, () => Math.exp(r() * 2.4));
        const T = s.reduce((a, b) => a + b, 0);
        const p = s.map((x) => x / T);
        let x = r();
        let win = 0;
        while (x > p[win]) {
          x -= p[win];
          win++;
        }
        const venue = venues[d % 6];
        p.forEach((q, i) => {
          const price = +Math.max(1.05, 0.86 / q).toFixed(2);
          rows.push({
            race_day: day,
            event_id: "demo-" + day + "-" + n,
            venue,
            country: "AUS",
            race_number: n,
            horse: "Demo Horse " + (i + 1),
            jockey: jk[Math.floor(r() * 4)],
            barrier: i + 1,
            barrier_share: i / (size - 1),
            field_size: size,
            distance_m: [1000, 1200, 1400, 1600, 2000][n % 5],
            track_condition: ["Good4", "Soft5", "Heavy8"][d % 3],
            pre_jump_win: price,
            open_win: +(price * (0.85 + r() * 0.3)).toFixed(2),
            nine_am_win: price,
            high_win: +(price * 1.15).toFixed(2),
            close_win: price,
            close_place: +(1 + (price - 1) / 3.5).toFixed(2),
            market_p_pre_jump: q,
            pre_jump_drift: r() * 0.4 - 0.2,
            jockey_l50_starts: 50,
            jockey_l50_wins: Math.floor(r() * 14),
            wins_last10: Math.floor(r() * 4),
            places_last10: Math.floor(r() * 6),
            starts_last10: 10,
            settle_index: r() * 10,
            weight_vs_field: r() * 4 - 2,
            position: i === win ? 1 : 2 + ((i + 1) % 5),
            won: i === win ? 1 : 0,
            placed: i === win || r() < 0.22 ? 1 : 0,
            scratched: 0,
          });
        });
      }
    }
    return rows;
  }

  return { isDemoHost, isDemoQuery, generateRunners };
});
/* Live data loaders for TipDash Lab (no bookie statements API — CSV import only). */
(function (root, factory) {
  "use strict";
  const L = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = L;
  root.NDLabLoaders = L;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function create(ctx) {
    const {
      Core,
      Api,
      Auth,
      Config,
      storage,
      addDataset,
      use,
      setRunners,
      bankFromRows,
    } = ctx;

    async function ownerJson(url) {
      const token = Auth.readToken(storage);
      const res = await Api.ownerGet(url, {
        token,
        storage,
        clearToken: Auth.clearToken,
      });
      if (res.notLive) throw new Error(Api.NOT_LIVE_MSG);
      if (!res.ok) throw new Error(Api.describeLoaderError(res.status, res.kind));
      return res.json;
    }

    async function ownerText(url) {
      const token = Auth.readToken(storage);
      const res = await Api.ownerGet(url, {
        token,
        storage,
        clearToken: Auth.clearToken,
        text: true,
      });
      if (res.notLive) throw new Error(Api.NOT_LIVE_MSG);
      if (!res.ok) throw new Error(Api.describeLoaderError(res.status, res.kind));
      return res.text;
    }

    const LOADERS = {
      "Racing tips (actual)": async () => {
        const j = await ownerJson(Api.buildTrendsUrl(Config));
        const n = Object.fromEntries((j.tipsters || []).map((t) => [t.guild_id, t.name]));
        if (!j.tips?.length) throw new Error("no tips returned");
        addDataset(
          "tips",
          "Racing tips (actual)",
          j.tips.map((t) => ({
            ...t,
            server: n[t.guild_id] || t.guild_id,
          })),
          false,
          "Settled racing singles, newest 500. The same tip in two servers counts twice: filter by server."
        );
        use("tips");
      },
      "All bets, all sports": async () => {
        const j = await ownerJson(Api.buildAllBetsUrl(Config));
        addDataset("bets", "All bets (actual)", j.bets || [], false);
        use("bets");
      },
      "Horse runners": async () => {
        let all = [];
        let a = Date.parse(Config.TRAINING_FROM);
        const now = Date.now();
        const iso = (t) => new Date(t).toISOString().slice(0, 10);
        for (; a <= now; a += 60 * 864e5) {
          const chunk = await ownerText(
            Api.buildTrainingUrl(
              Config,
              iso(a),
              iso(Math.min(now, a + 59 * 864e5))
            )
          );
          all = all.concat(Core.parseCSV(chunk));
        }
        if (!all.length) throw new Error("no rows stored");
        setRunners(all, false);
        use("lab");
      },
      "Model picks": async () => {
        try {
          const j = await ownerJson(Api.buildModelPicksUrl(Config));
          addDataset(
            "models",
            "Model picks (7am)",
            j.picks || [],
            false,
            "Defaults to With price so agreed picks are not double counted."
          );
        } catch (e) {
          if (String(e.message).includes(Api.NOT_LIVE_MSG)) throw e;
          const j = await ownerJson(Api.buildModelStatsUrl(Config));
          const rows = [];
          for (const [m, b] of Object.entries(j.models || {})) {
            for (const d of b.daily || []) {
              if (d.picks) rows.push({ ...d, model: m, stake: null, _daily: true });
            }
          }
          if (!rows.length) throw e;
          addDataset(
            "models",
            "Model results by day",
            rows,
            false,
            "Daily totals only (no ROI) until the model picks endpoint exists."
          );
        }
        use("models");
      },
    };

    return { LOADERS, ownerJson, ownerText };
  }

  return { create };
});
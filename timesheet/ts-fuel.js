/* ts-fuel.js — fill-up log maths for the Timesheet petrol agent (0.8.1).
 * Pure functions, no DOM. window.TsFuel in the app, CommonJS in tests, and a
 * global TsFuel in Apps Script: apps-script/petrol-agent/Fuel.gs is a byte-for-byte
 * copy of this file (a test keeps them identical).
 *
 * The maths is deliberately boring:
 *   litres left = litres in the tank after the last fill
 *                 − km driven since that fill × L/100km ÷ 100
 *   L/100km     = measured from full-to-full fills when there are enough,
 *                 else the Settings default (8.5).
 * Odometer is the source of truth. Timesheet km only stand in for days with
 * no odometer reading, and the larger of the two guesses wins (running dry
 * costs more than an early fill).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TsFuel = api;
})(typeof self !== "undefined" ? self : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";

  var DEFAULTS = { lPer100km: 8.5, tankL: 48, lowPct: 25, roadFactor: 1.25 };
  // A measured figure outside this band is a typo (wrong odometer, missed fill), not the car.
  var SANE_MIN_L100 = 3, SANE_MAX_L100 = 25, MIN_MEASURE_KM = 150;

  function num(v) {
    if (v === null || v === undefined || v === "") return NaN;
    var n = typeof v === "number" ? v : parseFloat(String(v).replace(/,/g, ""));
    return isFinite(n) ? n : NaN;
  }
  function truthy(v) { return v === true || v === 1 || /^(true|yes|y|1)$/i.test(String(v == null ? "" : v).trim()); }
  function round(n, dp) { var f = Math.pow(10, dp || 0); return Math.round(n * f) / f; }
  function dayMs(iso) { var d = Date.parse(String(iso).slice(0, 10) + "T00:00:00Z"); return isFinite(d) ? d : NaN; }
  function daysBetween(aIso, bIso) { return (dayMs(bIso) - dayMs(aIso)) / 86400000; }

  /** Clean sheet / state rows: numbers coerced, invalid rows dropped, oldest first. */
  function normFillups(rows) {
    return (rows || []).map(function (r) {
      return {
        id: String(r.id || ""),
        date: String(r.date || "").slice(0, 10),
        time: String(r.time || ""),
        litres: num(r.litres),
        odometer_km: num(r.odometer_km),
        paid_cpl: num(r.paid_cpl),
        station: String(r.station || ""),
        full: r.full === undefined || r.full === "" ? true : truthy(r.full)
      };
    }).filter(function (f) {
      return /^\d{4}-\d{2}-\d{2}$/.test(f.date) && f.litres > 0 && f.odometer_km > 0;
    }).sort(function (a, b) {
      return a.odometer_km - b.odometer_km || (a.date + a.time).localeCompare(b.date + b.time);
    });
  }

  /**
   * L/100km from the log. Full-to-full: litres of every fill after the first full
   * fill, up to and including the last full fill, over the km between those two.
   * Needs at least two full fills and MIN_MEASURE_KM.
   */
  function learnLPer100km(rows, defaultL) {
    var def = num(defaultL) > 0 ? num(defaultL) : DEFAULTS.lPer100km;
    var f = normFillups(rows);
    var fulls = [];
    f.forEach(function (x, i) { if (x.full) fulls.push(i); });
    var out = { lPer100km: def, source: "default", km: 0, litres: 0, fills: f.length };
    if (fulls.length < 2) return out;
    var a = fulls[0], b = fulls[fulls.length - 1];
    var km = f[b].odometer_km - f[a].odometer_km;
    if (km < MIN_MEASURE_KM) return out;
    var litres = 0;
    for (var i = a + 1; i <= b; i++) litres += f[i].litres;
    var l100 = litres / km * 100;
    if (!(l100 >= SANE_MIN_L100 && l100 <= SANE_MAX_L100)) return Object.assign(out, { rejected: round(l100, 2) });
    return { lPer100km: round(l100, 2), source: "measured", km: round(km, 1), litres: round(litres, 2), fills: f.length };
  }

  function haversineKm(a, b) {
    var R = 6371, toRad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toRad, dLng = (b.lng - a.lng) * toRad;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  /** Same rule as History 0.6.2: both numbers, in range, not exactly 0,0. */
  function point(lat, lng) {
    var la = num(lat), ln = num(lng);
    if (!isFinite(la) || !isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180 || (la === 0 && ln === 0)) return null;
    return { lat: la, lng: ln };
  }

  /**
   * Straight-line work km per day from sessions (clock-on pins, in time order),
   * wrapped with depot and home the same way History routes a workday.
   * × roadFactor to approximate road distance. Days strictly after `afterIso`, up to `toIso`.
   */
  function workKmSince(sessions, settings, afterIso, toIso, roadFactor) {
    var s = settings || {};
    var home = point(s.homeLat, s.homeLng), depot = point(s.depotLat, s.depotLng);
    var useHome = !!home && (truthy(s.includeCommute) || !!depot);
    var byDay = {};
    (sessions || []).forEach(function (x) {
      var d = String(x.date || "").slice(0, 10);
      if (!d || d <= afterIso || (toIso && d > toIso)) return;
      var p = point(x.lat_on, x.lng_on);
      if (!p) return;
      (byDay[d] = byDay[d] || []).push({ t: String(x.time_on || ""), p: p });
    });
    var total = 0;
    Object.keys(byDay).forEach(function (d) {
      var stops = byDay[d].sort(function (a, b) { return a.t.localeCompare(b.t); }).map(function (x) { return x.p; });
      if (depot) { stops.unshift(depot); stops.push(depot); }
      if (useHome) { stops.unshift(home); stops.push(home); }
      for (var i = 1; i < stops.length; i++) total += haversineKm(stops[i - 1], stops[i]);
    });
    return round(total * (num(roadFactor) > 0 ? num(roadFactor) : DEFAULTS.roadFactor), 1);
  }

  /** Average km/day across the whole log (needs 2+ fills at least 3 days apart). */
  function kmPerDay(rows) {
    var f = normFillups(rows);
    if (f.length < 2) return null;
    var first = f[0], last = f[f.length - 1];
    var days = daysBetween(first.date, last.date);
    if (!(days >= 3)) return null;
    return round((last.odometer_km - first.odometer_km) / days, 1);
  }

  /**
   * Fuel left now.
   * opts: { tankL, lPer100km (default), lowPct, todayIso, odometerNow, sessions, settings }
   * Returns the numbers and the working so the UI and the ping can show it.
   */
  function fuelLeft(rows, opts) {
    var o = opts || {};
    var tank = num(o.tankL) > 0 ? num(o.tankL) : DEFAULTS.tankL;
    var lowPct = num(o.lowPct) > 0 ? num(o.lowPct) : DEFAULTS.lowPct;
    var f = normFillups(rows);
    var eff = learnLPer100km(f, o.lPer100km);
    if (!f.length) return { known: false, reason: "no fill-ups logged", tankL: tank, eff: eff };

    // Walk the log to find litres in the tank after each fill.
    var after = null, uncertain = false;
    for (var i = 0; i < f.length; i++) {
      var x = f[i];
      if (x.full) { after = tank; uncertain = false; continue; }
      if (after === null) { after = Math.min(tank, x.litres); uncertain = true; continue; }   // first fill was a top-up: assume it went in near empty
      var used = (x.odometer_km - f[i - 1].odometer_km) * eff.lPer100km / 100;
      after = Math.min(tank, Math.max(0, after - used) + x.litres);
    }
    var last = f[f.length - 1];
    var today = o.todayIso || last.date;
    var days = Math.max(0, daysBetween(last.date, today));

    var odoNow = num(o.odometerNow);
    var km, method;
    if (odoNow >= last.odometer_km) { km = odoNow - last.odometer_km; method = "odometer"; }
    else {
      var perDay = kmPerDay(f);
      var avgKm = perDay === null ? 0 : perDay * days;
      var workKm = workKmSince(o.sessions, o.settings, last.date, today, o.roadFactor);
      km = Math.max(avgKm, workKm);
      method = avgKm >= workKm && perDay !== null ? "average km/day × days" : "timesheet work km";
      if (perDay === null && workKm === 0) method = days ? "no km data since fill" : "same day as fill";
    }
    var usedL = km * eff.lPer100km / 100;
    var left = Math.max(0, after - usedL);
    var pct = left / tank * 100;
    return {
      known: true, uncertain: uncertain,
      tankL: tank, afterFillL: round(after, 1), kmSince: round(km, 1), kmMethod: method,
      daysSince: round(days, 1), usedL: round(usedL, 1), litresLeft: round(left, 1),
      pct: round(pct, 1), low: pct < lowPct, lowPct: lowPct, eff: eff, lastFill: last,
      rangeKm: round(left / eff.lPer100km * 100, 0)
    };
  }

  /** Accuracy check: what he paid vs the official price the ping used. + means he paid more. */
  function fillMiss(fill, apiPrice) {
    var paid = num(fill && fill.paid_cpl), api = num(apiPrice && apiPrice.price);
    if (!(paid > 0) || !(api > 0)) return null;
    return {
      fillup_id: String(fill.id || ""), date: String(fill.date || "").slice(0, 10),
      station: String(fill.station || ""), api_station: String(apiPrice.station || ""),
      api_cpl: api, api_updated_at: String(apiPrice.updatedAt || ""),
      paid_cpl: paid, diff_cpl: round(paid - api, 1)
    };
  }

  return {
    DEFAULTS: DEFAULTS, normFillups: normFillups, learnLPer100km: learnLPer100km,
    haversineKm: haversineKm, workKmSince: workKmSince, kmPerDay: kmPerDay,
    fuelLeft: fuelLeft, fillMiss: fillMiss
  };
});

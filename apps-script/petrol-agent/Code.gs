/* Petrol agent — daily silent fuel check for the Timesheet (0.8.1).
 *
 * Runs once a day at about 06:30 Australia/Melbourne (installPetrolTrigger).
 * Reads the Timesheet-Data sheet (fillups, settings, sessions, jobs), then pings
 * a private Discord channel ONLY when one of these holds:
 *   1. fuel is under ~25% AND a cheap U91 servo is on the route
 *      (needs the Servo Saver Consumer ID; until then this rule stays quiet),
 *   2. the Melbourne ULP terminal gate price (AIP) has jumped, so the pump
 *      usually follows in 1-2 weeks,
 *   3. the ACCC Melbourne buying tip says prices are near the cycle low.
 * Otherwise it stays silent and only writes one row to the petrol_runs tab.
 *
 * Script Properties (Project Settings -> Script properties). Never commit these:
 *   DISCORD_WEBHOOK_URL       required for pings (private channel webhook)
 *   TIMESHEET_SHEET_ID        required: the Timesheet-Data spreadsheet id
 *   SERVO_SAVER_CONSUMER_ID   optional until Service Victoria issues it
 *   LOW_PCT                   optional, default 25
 *   ROUTE_RADIUS_KM           optional, default 3
 *   TGP_SPIKE_CPL             optional, default 4 (c/L rise over ~2 weeks)
 * Tank size and default L/100km come from Timesheet Settings -> Travel & fuel.
 *
 * Sources: AIP terminal gate prices (aip.com.au, published for general use),
 * ACCC buying tips (CC BY 4.0, Source: ACCC © Commonwealth of Australia),
 * Servo Saver Open Data API (CC BY 4.0, © State of Victoria accessed via the
 * Victorian Government Service Victoria Platform). No scraping of apps or retailer sites.
 */

var PETROL = {
  UA: 'NeillData-PetrolAgent/1.0',
  AIP_URL: 'https://aip.com.au/pricing/terminal-gate-prices/',
  ACCC_URL: 'https://www.accc.gov.au/consumers/petrol-and-fuel/petrol-price-cycles-in-the-5-largest-cities',
  SERVO_SAVER_BASE: 'https://api.fuel.service.vic.gov.au/open-data/v1',
  TZ: 'Australia/Melbourne',
  CITY: 'Melbourne',
  FUEL: 'U91',
  MEMO_KEY: 'PETROL_MEMO_V1',
  TABS: {
    fillups: 'fillups', settings: 'settings', sessions: 'sessions', jobs: 'jobs',
    misses: 'fuel_misses', runs: 'petrol_runs'
  },
  MISS_HEADERS: ['fillup_id', 'date', 'station', 'api_station', 'api_cpl', 'api_updated_at', 'paid_cpl', 'diff_cpl', 'logged_at'],
  RUN_HEADERS: ['run_at', 'fuel_pct', 'litres_left', 'l_per_100km', 'tgp_latest', 'tgp_rise', 'accc_tip', 'servo_saver', 'pinged', 'notes'],
  ATTR_AIP: 'Source: Australian Institute of Petroleum (AIP) terminal gate prices.',
  ATTR_ACCC: 'Source: ACCC © Commonwealth of Australia.',
  ATTR_SS: '© State of Victoria accessed via the Victorian Government Service Victoria Platform.',
  CONFIRM: 'This official feed is about a day old. Check the live price (and tomorrow\'s cap) in the Service Victoria app (Servo Saver) before you fill.'
};

/* ======================= pure helpers (tested) ======================= */

function petrolNum_(v) {
  if (v === null || v === undefined || v === '') return NaN;
  var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
  return isFinite(n) ? n : NaN;
}

function petrolStripHtml_(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<li[^>]*>/gi, '\n- ').replace(/<\/(li|p|h\d|tr|div|ul)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&#8217;/g, '\'').replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n');
}

var PETROL_MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
/** "Tuesday, 1st December 2026" -> "2026-12-01" */
function petrolParseAipDate_(s) {
  var m = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/.exec(String(s || ''));
  if (!m) return '';
  var mo = PETROL_MONTHS[m[2].toLowerCase()];
  if (!mo) return '';
  return m[3] + '-' + (mo < 10 ? '0' : '') + mo + '-' + (m[1].length < 2 ? '0' : '') + m[1];
}

/** The ULP table on the AIP TGP page -> [{date, cpl}] for one city, oldest first. */
function parseAipTgp_(html, city) {
  var src = String(html || '');
  var at = src.search(/Petrol \(ULP/i);
  if (at < 0) return [];
  var tStart = src.indexOf('<table', at), tEnd = src.indexOf('</table>', tStart);
  if (tStart < 0 || tEnd < 0) return [];
  var table = src.slice(tStart, tEnd);
  var rows = table.split(/<tr[^>]*>/i).slice(1).map(function (r) {
    var cells = [];
    r.replace(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi, function (_, c) { cells.push(petrolStripHtml_(c).trim()); return ''; });
    return cells;
  });
  if (rows.length < 2) return [];
  var dates = rows[0].slice(1).map(petrolParseAipDate_);
  var want = String(city || PETROL.CITY).toLowerCase();
  var row = rows.filter(function (r) { return String(r[0] || '').toLowerCase() === want; })[0];
  if (!row) return [];
  var out = [];
  dates.forEach(function (d, i) {
    var v = petrolNum_(row[i + 1]);
    if (d && v > 0) out.push({ date: d, cpl: v });
  });
  return out.sort(function (a, b) { return a.date.localeCompare(b.date); });
}

/** Keep a rolling TGP history (the page only shows 5 weekdays). Fresh values win. */
function mergeTgpHistory_(stored, fresh, keep) {
  var map = {};
  (stored || []).concat(fresh || []).forEach(function (p) { if (p && p.date && p.cpl > 0) map[p.date] = petrolNum_(p.cpl); });
  return Object.keys(map).sort().slice(-(keep || 30)).map(function (d) { return { date: d, cpl: map[d] }; });
}

/**
 * Wholesale spike: the latest TGP is at least `riseCpl` above the lowest of the
 * previous `lookback` published days, and it is not already falling back.
 * The latest point must be fresh (published within `maxAgeDays` of today).
 */
function tgpSpike_(series, opts) {
  var o = opts || {};
  var rise = petrolNum_(o.riseCpl) > 0 ? petrolNum_(o.riseCpl) : 4;
  var lookback = o.lookback || 10, maxAge = o.maxAgeDays || 4;
  var s = (series || []).slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
  var out = { spike: false, latest: null, base: null, rise: 0, date: '' };
  if (s.length < 2) return out;
  var last = s[s.length - 1], prev = s[s.length - 2];
  var window_ = s.slice(Math.max(0, s.length - 1 - lookback), s.length - 1);
  var base = Math.min.apply(null, window_.map(function (p) { return p.cpl; }));
  out.latest = last.cpl; out.base = base; out.date = last.date;
  out.rise = Math.round((last.cpl - base) * 10) / 10;
  var ageDays = o.todayIso ? (Date.parse(o.todayIso + 'T00:00:00Z') - Date.parse(last.date + 'T00:00:00Z')) / 86400000 : 0;
  out.fresh = ageDays <= maxAge;
  out.spike = out.fresh && out.rise >= rise && last.cpl >= prev.cpl;
  return out;
}

/** The Melbourne "Buying tip (updated on X):" block from the ACCC page (HTML or plain text). */
function parseAcccTip_(htmlOrText, city) {
  var text = /<[a-z][\s\S]*>/i.test(String(htmlOrText || '')) ? petrolStripHtml_(htmlOrText) : String(htmlOrText || '');
  var head = 'Petrol prices in ' + (city || PETROL.CITY);
  var at = text.indexOf(head);
  if (at < 0) return null;
  var rest = text.slice(at + head.length);
  var m = /Buying tip\s*\(updated on ([A-Za-z]+)\)\s*:?([\s\S]*?)(This chart shows|Information on the past|##|Petrol prices in )/i.exec(rest);
  if (!m) return null;
  var lines = m[2].split('\n').map(function (l) { return l.replace(/^[\s\-*•]+/, '').trim(); }).filter(Boolean);
  return { updatedOn: m[1], lines: lines, text: lines.join('; ') };
}

/** True only when the ACCC tip itself says it is near the low / a good time to buy. */
function acccNearLow_(tip) {
  if (!tip || !tip.text) return false;
  var t = tip.text.toLowerCase();
  if (/not (yet )?(a )?good time|avoid|no longer|has passed/.test(t)) return false;
  return /lowest point|around the low|near the low|bottom of the cycle|good time (for motorists )?to buy/.test(t);
}

/** Route pins: home, depot, recent job sites and recent clock-on pins, de-duplicated to ~1 km. */
function routePoints_(settings, jobs, sessions, todayIso, days) {
  var s = settings || {}, out = [];
  var cutoff = new Date(Date.parse((todayIso || '1970-01-01') + 'T00:00:00Z') - (days || 30) * 86400000).toISOString().slice(0, 10);
  function add(lat, lng, label) {
    var la = petrolNum_(lat), ln = petrolNum_(lng);
    if (!isFinite(la) || !isFinite(ln) || (la === 0 && ln === 0) || Math.abs(la) > 90 || Math.abs(ln) > 180) return;
    var p = { lat: la, lng: ln, label: label };
    if (out.some(function (q) { return TsFuel.haversineKm(p, q) < 1; })) return;
    out.push(p);
  }
  add(s.homeLat, s.homeLng, 'home');
  add(s.depotLat, s.depotLng, 'depot');
  (jobs || []).forEach(function (j) { if (String(j.last_visit || '').slice(0, 10) >= cutoff) add(j.lat, j.lng, j.job_name || 'a job site'); });
  (sessions || []).forEach(function (x) { if (String(x.date || '').slice(0, 10) >= cutoff) add(x.lat_on, x.lng_on, x.job_name || 'a job site'); });
  return out;
}

/** Servo Saver /fuel/prices JSON -> flat U91 list. Prices are passed through untouched. */
function parseServoSaver_(json, fuelType) {
  var want = fuelType || PETROL.FUEL, out = [];
  ((json && json.fuelPriceDetails) || []).forEach(function (d) {
    var st = d.fuelStation || {}, loc = st.location || {};
    (d.fuelPrices || []).forEach(function (p) {
      if (p.fuelType !== want) return;
      out.push({
        id: st.id || '', name: st.name || '', address: st.address || '', brand: st.brandId || '',
        lat: petrolNum_(loc.latitude), lng: petrolNum_(loc.longitude),
        price: p.price, isAvailable: p.isAvailable !== false, updatedAt: p.updatedAt || d.updatedAt || ''
      });
    });
  });
  return out;
}

/** Cheapest available U91 within radiusKm of any route pin, plus the on-route median for context. */
function pickStation_(stations, points, radiusKm) {
  var r = petrolNum_(radiusKm) > 0 ? petrolNum_(radiusKm) : 3;
  var near = [];
  (stations || []).forEach(function (s) {
    if (!s.isAvailable || !(petrolNum_(s.price) > 0) || !isFinite(s.lat) || !isFinite(s.lng)) return;
    var best = null;
    (points || []).forEach(function (p) {
      var d = TsFuel.haversineKm(p, s);
      if (d <= r && (!best || d < best.d)) best = { d: d, label: p.label };
    });
    if (best) near.push({ s: s, d: best.d, label: best.label });
  });
  if (!near.length) return null;
  near.sort(function (a, b) { return petrolNum_(a.s.price) - petrolNum_(b.s.price) || a.d - b.d; });
  var prices = near.map(function (n) { return petrolNum_(n.s.price); }).sort(function (a, b) { return a - b; });
  var mid = prices.length % 2 ? prices[(prices.length - 1) / 2] : (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2;
  var top = near[0];
  return {
    name: top.s.name, address: top.s.address, price: top.s.price, updatedAt: top.s.updatedAt,
    distKm: Math.round(top.d * 10) / 10, near: top.label, count: near.length, medianCpl: Math.round(mid * 10) / 10
  };
}

/** ISO timestamp -> "30 Nov 2026, 3:12 pm AEDT" in Melbourne time. Raw value kept if unparseable. */
function petrolFmtMelb_(iso) {
  var t = Date.parse(iso);
  if (!isFinite(t)) return String(iso || 'unknown');
  var d = new Date(t);
  var s = d.toLocaleString('en-AU', { timeZone: PETROL.TZ, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
  var z = d.toLocaleString('en-AU', { timeZone: PETROL.TZ, timeZoneName: 'short' }).split(' ').pop();
  return s.replace(/\s?(am|pm)$/i, function (x) { return ' ' + x.trim().toLowerCase(); }) + ' ' + (/^(AEDT|AEST)$/.test(z) ? z : 'Melbourne time');
}

function petrolFuelLine_(fuel) {
  if (!fuel || !fuel.known) return '';
  return 'Fuel estimate: ' + fuel.pct + '% (' + fuel.litresLeft + ' L of ' + fuel.tankL + ' L, about ' + fuel.rangeKm + ' km left). ' +
    'Working: ' + fuel.afterFillL + ' L after the ' + fuel.lastFill.date + ' fill − ' + fuel.kmSince + ' km (' + fuel.kmMethod + ') × ' +
    fuel.eff.lPer100km + ' L/100km (' + fuel.eff.source + ').' + (fuel.uncertain ? ' First fill was a top-up, so this is a rough guess.' : '');
}

/**
 * The whole decision, pure. input:
 *   { todayIso, fuel, servoSaver:{configured, ok, stations, error}, points, tgp:{ok, series, error},
 *     accc:{ok, tip, error}, memo, opts:{tgpSpikeCpl, radiusKm} }
 * Returns { send: bool, text, reasons:[], memo, station }.
 */
function petrolDecide_(input) {
  var i = input || {}, o = i.opts || {};
  var memo = JSON.parse(JSON.stringify(i.memo || {}));
  var reasons = [], blocks = [], station = null;

  // 1. Low fuel + cheap servo on the route (Servo Saver only).
  var fuel = i.fuel;
  if (fuel && fuel.known && fuel.low) {
    var ss = i.servoSaver || {};
    if (ss.configured && ss.ok) {
      station = pickStation_(ss.stations, i.points, o.radiusKm);
      var fillId = fuel.lastFill.id || fuel.lastFill.date + '@' + fuel.lastFill.odometer_km;
      if (station && memo.lowPingedFill !== fillId) {
        reasons.push('low-fuel');
        memo.lowPingedFill = fillId;
        memo.lastStationPing = { date: i.todayIso, station: station.name, address: station.address, price: station.price, updatedAt: station.updatedAt };
        blocks.push(
          '⛽ Fuel is low: about ' + fuel.pct + '% left.\n' +
          'Cheapest U91 near ' + station.near + ': ' + station.name + ', ' + station.address + ' — ' + station.price + ' c/L (updatedAt ' + petrolFmtMelb_(station.updatedAt) + '). ' +
          station.distKm + ' km off your route; on-route median ' + station.medianCpl + ' c/L across ' + station.count + ' servos.\n' +
          PETROL.CONFIRM + '\n' + PETROL.ATTR_SS
        );
      }
    }
  }

  // 2. Wholesale (TGP) spike.
  var tg = i.tgp || {};
  var spike = tg.ok ? tgpSpike_(tg.series, { riseCpl: o.tgpSpikeCpl, todayIso: i.todayIso }) : { spike: false };
  if (spike.spike) {
    var recent = memo.spikeDate && (Date.parse(i.todayIso) - Date.parse(memo.spikeDate)) / 86400000 < 7;
    if (!recent || spike.latest >= (memo.spikeCpl || 0) + 3) {
      reasons.push('tgp-spike');
      memo.spikeDate = i.todayIso; memo.spikeCpl = spike.latest;
      blocks.push(
        '📈 Wholesale petrol is up: Melbourne ULP terminal gate price ' + spike.latest + ' c/L on ' + spike.date + ', ' + spike.rise + ' c/L above its recent low of ' + spike.base + '. ' +
        'Pump prices usually follow within 1–2 weeks, so filling up soon is likely cheaper. This is a wholesale signal, not today\'s pump price.\n' + PETROL.ATTR_AIP
      );
    }
  }

  // 3. ACCC says near the low. Ping once when the tip turns "low", not every update.
  var ac = i.accc || {};
  var low = ac.ok && acccNearLow_(ac.tip);
  if (low && !memo.acccLow) {
    reasons.push('accc-low');
    blocks.push('📉 ACCC Melbourne buying tip (updated ' + ac.tip.updatedOn + '): ' + ac.tip.text + '. A guide only — the Melbourne cycle has mostly not run since Feb 2026.\n' + PETROL.ATTR_ACCC);
  }
  if (ac.ok) memo.acccLow = !!low;   // a failed fetch keeps the previous state

  if (!blocks.length) return { send: false, text: '', reasons: reasons, memo: memo, station: station, spike: spike };
  var fl = petrolFuelLine_(fuel);
  var text = blocks.join('\n\n') + (fl ? '\n\n' + fl : '');
  if (text.length > 1950) text = text.slice(0, 1947) + '…';
  return { send: true, text: text, reasons: reasons, memo: memo, station: station, spike: spike };
}

/** Sheet values (header row first) -> objects. */
function petrolRows_(values) {
  if (!values || values.length < 2) return [];
  var h = values[0].map(function (x) { return String(x).trim(); });
  return values.slice(1).filter(function (r) { return r.some(function (c) { return c !== '' && c !== null; }); }).map(function (r) {
    var o = {};
    h.forEach(function (k, idx) {
      var v = r[idx];
      if (v instanceof Date) v = v.toISOString();
      o[k] = v === undefined || v === null ? '' : v;
    });
    return o;
  });
}

/** settings tab (key, value) -> object; JSON values parsed, numbers kept numeric. */
function petrolSettings_(values) {
  var s = {};
  (values || []).slice(1).forEach(function (r) {
    var k = String(r[0] || '').trim(); if (!k) return;
    var v = r[1];
    if (typeof v === 'string' && /^[\[{]/.test(v)) { try { v = JSON.parse(v); } catch (e) { /* keep string */ } }
    else if (typeof v === 'string' && v !== '' && isFinite(Number(v))) v = Number(v);
    else if (v === 'null') v = null;
    s[k] = v;
  });
  return s;
}

/**
 * Accuracy log: fill-ups from the last `days` days not yet in fuel_misses, compared to
 * the same station in today's feed if its name matches, else the station the last ping named.
 */
function petrolMisses_(fillups, loggedIds, stations, lastPing, todayIso, days) {
  var cutoff = new Date(Date.parse(todayIso + 'T00:00:00Z') - (days || 3) * 86400000).toISOString().slice(0, 10);
  var have = {}; (loggedIds || []).forEach(function (id) { have[String(id)] = true; });
  var out = [];
  TsFuel.normFillups(fillups).forEach(function (f) {
    if (!f.id || have[f.id] || f.date < cutoff || !(f.paid_cpl > 0)) return;
    var api = null, name = f.station.toLowerCase().trim();
    if (name && stations && stations.length) {
      var hit = stations.filter(function (s) { return s.name && s.name.toLowerCase().indexOf(name) >= 0; })[0];
      if (hit) api = { station: hit.name, price: hit.price, updatedAt: hit.updatedAt };
    }
    if (!api && lastPing && lastPing.date && lastPing.date <= f.date) api = { station: lastPing.station, price: lastPing.price, updatedAt: lastPing.updatedAt };
    var miss = api ? TsFuel.fillMiss(f, api) : null;
    if (miss) out.push(miss);
  });
  return out;
}

/* ======================= Servo Saver (stub until the key arrives) ======================= */

/** One interface for station prices. Without SERVO_SAVER_CONSUMER_ID it returns configured:false and does no network call. */
var ServoSaver = {
  consumerId: function () { return PropertiesService.getScriptProperties().getProperty('SERVO_SAVER_CONSUMER_ID') || ''; },
  configured: function () { return !!ServoSaver.consumerId(); },
  /** -> { configured, ok, stations:[{name,address,lat,lng,price,isAvailable,updatedAt}], error } */
  fetchU91: function () {
    var id = ServoSaver.consumerId();
    if (!id) return { configured: false, ok: false, stations: [], error: 'Consumer ID not set yet' };
    try {
      var res = UrlFetchApp.fetch(PETROL.SERVO_SAVER_BASE + '/fuel/prices', {
        method: 'get', muteHttpExceptions: true,
        headers: { 'User-Agent': PETROL.UA, 'x-consumer-id': id, 'x-transactionid': Utilities.getUuid() }
      });
      var code = res.getResponseCode();
      if (code !== 200) return { configured: true, ok: false, stations: [], error: 'HTTP ' + code };
      return { configured: true, ok: true, stations: parseServoSaver_(JSON.parse(res.getContentText()), PETROL.FUEL), error: '' };
    } catch (e) {
      return { configured: true, ok: false, stations: [], error: String(e && e.message || e) };
    }
  }
};

/* ======================= runtime (Apps Script only) ======================= */

function petrolProp_(k, d) { var v = PropertiesService.getScriptProperties().getProperty(k); return v === null || v === '' ? d : v; }

function petrolFetchText_(url) {
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': PETROL.UA } });
  if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
  return res.getContentText();
}

function petrolTab_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh && headers) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, headers.length).setValues([headers]); }
  return sh;
}
function petrolRead_(ss, name) { var sh = ss.getSheetByName(name); return sh ? sh.getDataRange().getValues() : []; }

/** Gather everything, decide, and (unless dryRun) send + record. Returns the decision for logging. */
function petrolRun_(dryRun) {
  var sheetId = petrolProp_('TIMESHEET_SHEET_ID', '');
  if (!sheetId) throw new Error('Set the TIMESHEET_SHEET_ID script property first.');
  var ss = SpreadsheetApp.openById(sheetId);
  var today = Utilities.formatDate(new Date(), PETROL.TZ, 'yyyy-MM-dd');
  var settings = petrolSettings_(petrolRead_(ss, PETROL.TABS.settings));
  var fillups = petrolRows_(petrolRead_(ss, PETROL.TABS.fillups));
  var sessions = petrolRows_(petrolRead_(ss, PETROL.TABS.sessions));
  var jobs = petrolRows_(petrolRead_(ss, PETROL.TABS.jobs));
  var notes = [];

  var fuel = TsFuel.fuelLeft(fillups, {
    tankL: settings.fuelTankL, lPer100km: settings.fuelLPer100km, lowPct: petrolNum_(petrolProp_('LOW_PCT', 25)),
    todayIso: today, sessions: sessions, settings: settings
  });

  var memo = {};
  try { memo = JSON.parse(petrolProp_(PETROL.MEMO_KEY, '{}')); } catch (e) { memo = {}; }

  var tgp = { ok: false, series: memo.tgpHistory || [] };
  try {
    var fresh = parseAipTgp_(petrolFetchText_(PETROL.AIP_URL), PETROL.CITY);
    if (!fresh.length) throw new Error('Melbourne ULP row not found');
    tgp = { ok: true, series: mergeTgpHistory_(memo.tgpHistory, fresh, 30) };
    memo.tgpHistory = tgp.series;
  } catch (e) { tgp.error = String(e.message || e); notes.push('AIP: ' + tgp.error); }

  var accc = { ok: false };
  try {
    var tip = parseAcccTip_(petrolFetchText_(PETROL.ACCC_URL), PETROL.CITY);
    if (!tip) throw new Error('Melbourne buying tip not found');
    accc = { ok: true, tip: tip };
  } catch (e) { accc.error = String(e.message || e); notes.push('ACCC: ' + accc.error); }

  var servo = ServoSaver.fetchU91();
  if (servo.error) notes.push('Servo Saver: ' + servo.error);

  var points = routePoints_(settings, jobs, sessions, today, 30);
  var d = petrolDecide_({
    todayIso: today, fuel: fuel, servoSaver: servo, points: points, tgp: tgp, accc: accc, memo: memo,
    opts: { tgpSpikeCpl: petrolProp_('TGP_SPIKE_CPL', 4), radiusKm: petrolProp_('ROUTE_RADIUS_KM', 3) }
  });

  var misses = petrolMisses_(fillups, petrolRows_(petrolRead_(ss, PETROL.TABS.misses)).map(function (r) { return r.fillup_id; }),
    servo.ok ? servo.stations : null, d.memo.lastStationPing, today, 3);

  var run = {
    run_at: Utilities.formatDate(new Date(), PETROL.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    fuel_pct: fuel.known ? fuel.pct : '', litres_left: fuel.known ? fuel.litresLeft : '',
    l_per_100km: fuel.eff ? fuel.eff.lPer100km + ' (' + fuel.eff.source + ')' : '',
    tgp_latest: d.spike && d.spike.latest !== null ? d.spike.latest : '', tgp_rise: d.spike ? d.spike.rise : '',
    accc_tip: accc.ok ? accc.tip.text : '', servo_saver: servo.configured ? (servo.ok ? servo.stations.length + ' U91 prices' : 'error') : 'key pending',
    pinged: d.send ? d.reasons.join(',') : 'silent', notes: notes.join(' | ')
  };
  if (dryRun) return { decision: d, fuel: fuel, run: run, misses: misses };

  if (d.send) {
    var url = petrolProp_('DISCORD_WEBHOOK_URL', '');
    if (!url) { run.notes += ' | DISCORD_WEBHOOK_URL not set'; run.pinged = 'not sent: ' + run.pinged; }
    else {
      var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ content: d.text, allowed_mentions: { parse: [] } }) });
      if (r.getResponseCode() >= 300) { run.notes += ' | Discord HTTP ' + r.getResponseCode(); run.pinged = 'failed: ' + run.pinged; d.memo = memo; }
    }
  }
  PropertiesService.getScriptProperties().setProperty(PETROL.MEMO_KEY, JSON.stringify(d.memo));
  if (misses.length) {
    var msh = petrolTab_(ss, PETROL.TABS.misses, PETROL.MISS_HEADERS);
    misses.forEach(function (m) { m.logged_at = run.run_at; msh.appendRow(PETROL.MISS_HEADERS.map(function (h) { return m[h]; })); });
  }
  var rsh = petrolTab_(ss, PETROL.TABS.runs, PETROL.RUN_HEADERS);
  rsh.appendRow(PETROL.RUN_HEADERS.map(function (h) { return run[h]; }));
  return { decision: d, fuel: fuel, run: run, misses: misses };
}

/** Trigger target: the daily 06:30 check. */
function petrolDailyCheck() { petrolRun_(false); }

/** Run everything without sending or writing. See View -> Logs (Executions). */
function petrolDryRun() {
  var out = petrolRun_(true);
  console.log(JSON.stringify(out.run, null, 2));
  console.log(out.decision.send ? 'WOULD PING:\n' + out.decision.text : 'Silent today.');
  return out;
}

/** Sends one test message so you can see the webhook works. */
function petrolTestPing() {
  var url = petrolProp_('DISCORD_WEBHOOK_URL', '');
  if (!url) throw new Error('Set the DISCORD_WEBHOOK_URL script property first.');
  UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ content: 'Petrol agent test ping. Daily check runs about 06:30 Melbourne time and stays quiet unless it is worth filling up.', allowed_mentions: { parse: [] } }) });
}

/** Installs (or replaces) the daily trigger at about 06:30 Australia/Melbourne. */
function installPetrolTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'petrolDailyCheck') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('petrolDailyCheck').timeBased().everyDays(1).atHour(6).nearMinute(30).inTimezone(PETROL.TZ).create();
}

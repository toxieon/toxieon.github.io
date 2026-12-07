// 0.8.4 — History text export toggles (travel, job site, day totals, notes, weekly summary).
process.env.TZ = "Australia/Sydney";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp } = require("./ts-harness.cjs");

const EXPORT_JOBS = [
  { job_id: "ja", job_name: "Site Alpha", lat: -37.81, lng: 144.96 },
  { job_id: "jb", job_name: "Site Beta", lat: -37.82, lng: 144.97 },
];
const S = (id, date, onR, offR, hrs, extra) => Object.assign({
  session_id: id, date, job_id: "", job_name: "Job " + id, address_confirmed: "",
  time_on: onR, time_off: offR, time_on_rounded: onR, time_off_rounded: offR,
  break_minutes: 0, total_hours: hrs, overtime_hours: 0, job_type: "employer", notes: "",
}, extra || {});
const seed = () => ({
  version: 1, jobs: EXPORT_JOBS, payPeriods: [], currentSession: null, lastClosedSession: null,
  settings: { use24hr: true, firstDayOfWeek: "Monday", employerName: "Acme Pty Ltd", payslip: { employee: "Sample, Worker" }, fuelLPer100km: 8.5, fuelPricePerLitre: 1.90, includeCommute: false },
  staticDays: [],
  sessions: [
    S("a", "2026-11-04", "07:30", "12:30", 5, { job_id: "ja", job_name: "Site Alpha", notes: "Replaced breaker" }),
    S("b", "2026-11-04", "13:00", "15:00", 2, { job_id: "jb", job_name: "Site Beta" }),
  ],
});

const WK = new Date(2026, 10, 4, 12);
const AUTO_NOTE = "Auto clock-off (missed) — snapped to standard finish";
const EXPORT_OPTS_DEFAULTS = {
  travelTime: false, travelCost: false, tripCount: false,
  jobSite: true, dayTotals: true, notes: false, weeklySummary: true,
};

function primeTravelCache(app) {
  const iso = "2026-11-04";
  const sessions = app.getState().sessions.filter((s) => s.date === iso);
  const mkLeg = (from, to, km) => ({ from: { name: from }, to: { name: to }, km, skipped: false, method: "haversine", commute: null });
  app.TsTravel.rememberDayTravel(iso, sessions, app.getState(), {
    legs: [mkLeg("Site Alpha", "Site Beta", 4.2)],
    totalKm: 4.2, cost: 0.68, eff: 8.5, price: 1.9, usableCount: 1, needsHome: false, includeCommute: false,
  });
}

test("export opts default: travel off, job site and day totals on, notes off", () => {
  const app = loadApp(seed());
  primeTravelCache(app);
  assert.deepEqual({ ...app.TsExport.getExportOpts() }, EXPORT_OPTS_DEFAULTS);
  const out = app.TsExport.formatWeekPreview(WK);
  assert.ok(!out.includes("Travel\n"), out);
  assert.ok(!out.includes("km") && !out.includes("$"));
  assert.ok(out.includes("Site Alpha") && out.includes("Site Beta"));
  assert.match(out, /Day total: 7 hrs/);
  assert.ok(!out.includes("Note:"));
});

test("export opts: all travel ticked shows legs, cost and extras", () => {
  const app = loadApp(seed());
  primeTravelCache(app);
  app.TsExport.setExportOpts({ travelTime: true, travelCost: true, tripCount: true });
  const out = app.TsExport.formatWeekPreview(WK);
  assert.match(out, /Site Alpha → Site Beta  ·  4\.2 km  ·  \$0\.68/);
  assert.match(out, /Day travel total: 4\.2 km  ·  \$0\.68/);
  assert.match(out, /WEEKLY TRAVEL COST/);
  assert.match(out, /Extras: travel time 0h 30m/);
  assert.match(out, /Trips: 1/);
});

test("export opts: trip count only shows leg labels without km or cost", () => {
  const app = loadApp(seed());
  primeTravelCache(app);
  app.TsExport.setExportOpts({ tripCount: true });
  const out = app.TsExport.formatWeekPreview(WK);
  assert.match(out, /Site Alpha → Site Beta\n/);
  assert.ok(!out.includes(" km"));
  assert.ok(!out.includes("$"));
  assert.match(out, /Day travel total: 1 trip/);
});

test("export opts: job site off hides names but keeps hours", () => {
  const app = loadApp(seed());
  app.TsExport.setExportOpts({ jobSite: false });
  const out = app.TsExport.formatWeekPreview(WK);
  const dayBlock = out.split("WEEKLY SUMMARY")[0];
  assert.ok(!dayBlock.includes("Site Alpha"));
  assert.match(out, /07:30–12:30  ·  5 hrs/);
  assert.ok(out.includes("Site Alpha — 5 hrs"), "weekly summary still lists site names");
});

test("export opts: day totals off drops the per-day total line", () => {
  const app = loadApp(seed());
  app.TsExport.setExportOpts({ dayTotals: false });
  const out = app.TsExport.formatWeekPreview(WK);
  assert.ok(!out.includes("Day total:"));
});

test("export opts: notes on includes session notes", () => {
  const app = loadApp(seed());
  app.TsExport.setExportOpts({ notes: true });
  const out = app.TsExport.formatWeekPreview(WK);
  assert.match(out, /Note: Replaced breaker/);
});

test("export opts persist job site and notes in localStorage", () => {
  const app = loadApp(seed());
  app.TsExport.setExportOpts({ jobSite: false, notes: true });
  assert.equal(app.TsExport.getExportOpts().jobSite, false);
  assert.equal(app.TsExport.getExportOpts().notes, true);
  const raw = app.localStorage.getItem("ts_export_opts_v1");
  assert.match(raw, /"jobSite":false/);
  assert.match(raw, /"notes":true/);
  app.localStorage.setItem("ts_export_opts_v1", "{bad");
  assert.equal(app.TsExport.getExportOpts().jobSite, true, "bad JSON restores job site default on");
});

test("export opts: weekly summary off omits site rollup and TOTAL line", () => {
  const app = loadApp(seed());
  app.TsExport.setExportOpts({ weeklySummary: false });
  const out = app.TsExport.formatWeekPreview(WK);
  assert.ok(!out.includes("WEEKLY SUMMARY"));
  assert.ok(!out.match(/^TOTAL:/m), out);
  assert.match(out, /Day total: 7 hrs/);
  const copy = app.TsExport.buildTimesheetText(WK).body;
  assert.equal(copy.includes("WEEKLY SUMMARY"), out.includes("WEEKLY SUMMARY"));
  assert.equal(copy.includes("TOTAL:"), out.includes("TOTAL:"));
});

test("export opts: missing weeklySummary key in storage defaults on", () => {
  const app = loadApp(seed());
  app.localStorage.setItem("ts_export_opts_v1", JSON.stringify({ travelTime: true }));
  assert.equal(app.TsExport.getExportOpts().weeklySummary, true);
  assert.match(app.TsExport.formatWeekPreview(WK), /WEEKLY SUMMARY — HOURS BY SITE/);
});

test("export opts: auto clock-off note never appears in preview (notes off or on)", () => {
  const base = seed();
  base.sessions[0].notes = [base.sessions[0].notes, AUTO_NOTE].filter(Boolean).join(" / ");
  const off = loadApp(base);
  assert.ok(!off.TsExport.formatWeekPreview(WK).includes("Auto clock-off"));
  assert.ok(!off.TsExport.formatWeekPreview(WK).includes("snapped to standard"));
  const on = loadApp(base);
  on.TsExport.setExportOpts({ notes: true });
  const out = on.TsExport.formatWeekPreview(WK);
  assert.match(out, /Note: Replaced breaker/);
  assert.ok(!out.includes("Auto clock-off"));
  assert.ok(!out.includes("snapped to standard"));
});

test("export opts: user notes with embedded auto phrase keeps user text only", () => {
  const base = seed();
  base.sessions[0].notes = `Panel swap / ${AUTO_NOTE}`;
  const app = loadApp(base);
  app.TsExport.setExportOpts({ notes: true });
  const out = app.TsExport.formatWeekPreview(WK);
  assert.match(out, /Note: Panel swap/);
  assert.ok(!out.includes("Auto clock-off"));
});

test("exportSessionNotes strips auto phrase for CSV and other exports", () => {
  const app = loadApp(seed());
  assert.equal(app.TsExport.exportSessionNotes(`User note / ${AUTO_NOTE}`), "User note");
  assert.equal(app.TsExport.exportSessionNotes(AUTO_NOTE), "");
});
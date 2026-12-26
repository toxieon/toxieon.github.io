/* A full phone or a dead signal must not cost a shift. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp } = require("./ts-harness.cjs");
const vm = require("node:vm");
const run = (ctx, code) => vm.runInContext(code, ctx);

test("storage full: clock-off still queues the shift, and later saves recover", () => {
  const ctx = loadApp({ sessions: [], jobs: [{ job_id: "j1", job_name: "Site", address: "1 Test St" }] });
  run(ctx, `clockOn({ job: state.jobs[0], lat: -38, lng: 145, addressConfirmed: "1 Test St" })`);
  const real = ctx.localStorage.setItem;
  ctx.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  const s = run(ctx, `clockOff({ lat: -38, lng: 145, breakMinutes: 0 })`);
  assert.ok(s.time_off);
  const q = run(ctx, "loadQueue()");
  assert.ok(q.some((x) => x.sheetName === "sessions" && x.row.session_id === s.session_id && x.row.time_off));
  ctx.localStorage.setItem = real;
  run(ctx, `queueSheetWrite("sessions", { session_id: "x" }, true)`);
  const disk = JSON.parse(ctx.localStorage.getItem("ts_offline_queue_v1"));
  assert.ok(disk.some((x) => x.row && x.row.session_id === s.session_id), "the kept shift is written to disk with the next save");
  assert.equal(run(ctx, "memQueue"), null);
});

test("clock-on does not wait for the address lookup", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "index.html"), "utf8");
  const body = src.slice(src.indexOf("function doClockOn("), src.indexOf("function applyPickedLocation("));
  assert.ok(body.indexOf("clockOn({") > 0 && body.indexOf("clockOn({") < body.indexOf("reverseGeocode"));
  const go = (job, address, keep = true) => {
    const st = { currentSession: null, sessions: [] }, log = []; let found;
    const fn = new Function("clockOn", "render", "TsGeo", "toast", "getState", "saveState", "upsertSession", body + ";return doClockOn;")(
      () => (st.currentSession = { address_confirmed: job.address || "" }), () => log.push("render"),
      { startWatching() {}, reverseGeocode: () => ({ then(f) { found = f; return { catch() {} }; } }) }, () => {}, () => st, () => log.push("save"), () => log.push("queue"));
    fn(job, 1, 2);
    const s = st.currentSession; assert.ok(s);
    if (!keep) st.currentSession = null;           // deleted while the lookup ran
    log.length = 0; if (found) found(address);
    return [s.address_confirmed, log.join()];
  };
  assert.deepEqual(go({ job_name: "A", address: "1 St" }, "x"), ["1 St", ""]);
  assert.deepEqual(go({ job_name: "A" }, "2 St"), ["2 St", "save,queue,render"]);
  assert.deepEqual(go({ job_name: "A" }, "2 St", false), ["", ""]);
});

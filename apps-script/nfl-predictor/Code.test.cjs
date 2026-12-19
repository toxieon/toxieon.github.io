'use strict';
/* Runs Code.gs against in-memory fakes of the Google services. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function makeEnv() {
  const store = { props: { SHEET_ID: 'S', FOLDER_ID: 'F' }, files: [] };
  const mkSheet = (name, headers) => {
    const rows = [headers.slice()];
    return {
      name, rows,
      getDataRange: () => ({ getValues: () => rows.map((r) => r.slice()) }),
      deleteRow: (n) => rows.splice(n - 1, 1),
      getLastRow: () => rows.length,
      appendRow: (r) => rows.push(r),
      getRange: (r, c, nr, nc) => ({
        setValues: (v) => { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); },
      }),
    };
  };
  const sheets = { Picks: mkSheet('Picks', ['saved_at', 'game_id', 'game_date', 'week', 'away_team', 'home_team', 'team', 'player_id', 'player_name', 'position', 'jersey', 'picked', 'scored_td', 'td_count']), Games: mkSheet('Games', ['game_id', 'game_date', 'away_team', 'home_team', 'first_seen', 'last_saved', 'pick_count']) };
  const ctx = {
    Logger: { log() {} },
    MimeType: { CSV: 'text/csv' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => store.props[k] || null, setProperty: (k, v) => { store.props[k] = v; }, setProperties: (o) => Object.assign(store.props, o) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: (n) => sheets[n] }) },
    DriveApp: { getFolderById: () => ({ createFile: (name, content) => { store.files.push({ name, content }); return { getUrl: () => 'url:' + name }; } }) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'), ctx);
  const call = (method, body) => JSON.parse((method === 'get' ? ctx.doGet({ parameter: body }) : ctx.doPost({ postData: { contents: JSON.stringify(body) } })).text);
  return { ctx, store, sheets, call };
}

const pick = (id, name) => ({ playerId: id, name, pos: 'WR', jersey: '1', team: 'KC' });

test('wrong password is rejected, right one gets state', () => {
  const { call } = makeEnv();
  assert.strictEqual(call('get', { action: 'status', pw: 'nope' }).error, 'auth');
  assert.strictEqual(call('get', { action: 'status', pw: '1234' }).ok, true);
});

test('save upserts picks per game and records zero-pick games as visited', () => {
  const { call, sheets } = makeEnv();
  const base = { action: 'save', pw: '1234', gameId: '401', date: '2026-11-22', week: 12, away: 'CIN', home: 'KC', start: '2026-11-20' };
  call('post', { ...base, picks: [pick('9', 'A'), pick('8', 'B')] });
  call('post', { ...base, picks: [pick('9', 'A')] });
  call('post', { ...base, gameId: '402', picks: [] });
  assert.strictEqual(sheets.Picks.rows.length, 2);
  assert.strictEqual(sheets.Games.rows.length, 3);
  const st = call('get', { action: 'status', pw: '1234' }).state;
  assert.deepStrictEqual(st.picks, { 401: ['9'] });
  assert.deepStrictEqual(Object.keys(st.visited).sort(), ['401', '402']);
  assert.strictEqual(st.start, '2026-11-20');
});

test('done writes a CSV then every request answers closed', () => {
  const { call, store } = makeEnv();
  call('post', { action: 'save', pw: '1234', gameId: '401', date: 'd', away: 'CIN', home: 'KC', picks: [pick('9', 'Last, First')] });
  const res = call('post', { action: 'done', pw: '1234' });
  assert.strictEqual(res.closed, true);
  assert.match(store.files[0].content, /"Last, First"/);
  assert.strictEqual(call('get', { action: 'status', pw: '1234' }).closed, true);
  assert.strictEqual(call('post', { action: 'save', pw: '1234', gameId: '9', picks: [] }).closed, true);
  assert.strictEqual(call('get', { action: 'status', pw: 'wrong' }).closed, true);
});

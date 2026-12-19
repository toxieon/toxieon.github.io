/**
 * NFL TD Predictor backend (one small Apps Script web app, separate from the Neill Data backend).
 * Saves each pick to a Google Sheet in Drive, writes a final CSV on Done, then locks itself shut.
 *
 * Script Properties (created by setup(); never in the repo):
 *   SHEET_ID, FOLDER_ID   where the data lives
 *   PASSWORD              optional, defaults to 1234 (a speed bump, not security)
 *   START                 the start date the player chose
 *   CLOSED                '1' after Done; every request then answers {closed:true}
 */
var PICK_HEADERS = ['saved_at', 'game_id', 'game_date', 'week', 'away_team', 'home_team', 'team', 'player_id', 'player_name', 'position', 'jersey', 'picked', 'scored_td', 'td_count'];
var GAME_HEADERS = ['game_id', 'game_date', 'away_team', 'home_team', 'first_seen', 'last_saved', 'pick_count'];

function props_() { return PropertiesService.getScriptProperties(); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function setup() {
  var p = props_();
  if (p.getProperty('SHEET_ID')) { Logger.log('Already set up: ' + SpreadsheetApp.openById(p.getProperty('SHEET_ID')).getUrl()); return; }
  var folder = DriveApp.createFolder('NFL TD Predictor');
  var ss = SpreadsheetApp.create('NFL TD Picks');
  var picks = ss.getSheets()[0].setName('Picks');
  picks.appendRow(PICK_HEADERS);
  picks.setFrozenRows(1);
  picks.getRange(1, 2, picks.getMaxRows(), 1).setNumberFormat('@');
  picks.getRange(1, 8, picks.getMaxRows(), 1).setNumberFormat('@');
  var games = ss.insertSheet('Games');
  games.appendRow(GAME_HEADERS);
  games.setFrozenRows(1);
  games.getRange(1, 1, games.getMaxRows(), 1).setNumberFormat('@');
  DriveApp.getFileById(ss.getId()).moveTo(folder);
  p.setProperties({ SHEET_ID: ss.getId(), FOLDER_ID: folder.getId() });
  Logger.log('Sheet: ' + ss.getUrl());
  Logger.log('Folder: ' + folder.getUrl());
}

function doGet(e) { return handle_((e && e.parameter) || {}); }
function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'bad_request' }); }
  return handle_(body);
}

function handle_(req) {
  var p = props_();
  if (p.getProperty('CLOSED') === '1') return json_({ closed: true });
  if (String(req.pw || '') !== (p.getProperty('PASSWORD') || '1234')) return json_({ error: 'auth' });
  if (!p.getProperty('SHEET_ID')) return json_({ error: 'not_setup' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.openById(p.getProperty('SHEET_ID'));
    switch (req.action) {
      case 'status': return json_({ ok: true, state: readState_(ss, p) });
      case 'start': p.setProperty('START', String(req.start || '')); return json_({ ok: true });
      case 'save': return json_(save_(ss, p, req));
      case 'done': return json_(done_(ss, p));
      default: return json_({ error: 'unknown_action' });
    }
  } finally { lock.releaseLock(); }
}

function readState_(ss, p) {
  var picks = {}, visited = {};
  var pv = ss.getSheetByName('Picks').getDataRange().getValues();
  for (var i = 1; i < pv.length; i++) {
    var g = String(pv[i][1]);
    (picks[g] = picks[g] || []).push(String(pv[i][7]));
  }
  var gv = ss.getSheetByName('Games').getDataRange().getValues();
  for (var j = 1; j < gv.length; j++) visited[String(gv[j][0])] = 1;
  return { start: p.getProperty('START') || '', picks: picks, visited: visited };
}

function save_(ss, p, req) {
  var gid = String(req.gameId || '');
  if (!gid) return { error: 'bad_request' };
  if (req.start && !p.getProperty('START')) p.setProperty('START', String(req.start));
  var now = new Date().toISOString();
  var picks = ss.getSheetByName('Picks');
  var data = picks.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) if (String(data[i][1]) === gid) picks.deleteRow(i + 1);
  var rows = (req.picks || []).map(function (x) {
    return [now, gid, req.date || '', req.week || '', req.away || '', req.home || '', x.team || '', String(x.playerId), x.name || '', x.pos || '', x.jersey || '', 1, '', ''];
  });
  if (rows.length) picks.getRange(picks.getLastRow() + 1, 1, rows.length, PICK_HEADERS.length).setValues(rows);
  var games = ss.getSheetByName('Games');
  var gv = games.getDataRange().getValues(), at = -1;
  for (var j = 1; j < gv.length; j++) if (String(gv[j][0]) === gid) { at = j + 1; break; }
  if (at > 0) {
    games.getRange(at, 6, 1, 2).setValues([[now, rows.length]]);
  } else {
    games.appendRow([gid, req.date || '', req.away || '', req.home || '', now, now, rows.length]);
  }
  return { ok: true, saved: rows.length };
}

function csvCell_(v) { var s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

function done_(ss, p) {
  var values = ss.getSheetByName('Picks').getDataRange().getValues();
  var csv = values.map(function (r) { return r.map(csvCell_).join(','); }).join('\n');
  var folder = DriveApp.getFolderById(p.getProperty('FOLDER_ID'));
  var file = folder.createFile('picks_final_' + new Date().toISOString().slice(0, 10) + '.csv', csv, MimeType.CSV);
  p.setProperty('CLOSED', '1');
  return { ok: true, closed: true, csv: file.getUrl() };
}

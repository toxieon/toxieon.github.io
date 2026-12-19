(function () {
  'use strict';
  var CFG = window.NFL_CONFIG || {};
  var PASSWORD_HINT = '1234'; // only used when no backend is configured (local testing); the backend checks its own copy
  var LS = 'nfl.state.v1';
  var $ = function (s) { return document.querySelector(s); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var games = [], list = [], idx = 0, busy = false, pw = sessionStorage.getItem('nfl.pw') || '';
  var state = load() || { start: '', picks: {}, visited: {}, dirty: {}, last: '' };
  var saveTimer = null;

  function load() { try { return JSON.parse(localStorage.getItem(LS)); } catch (e) { return null; } }
  function persist() { try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) {} }
  function show(id) {
    ['s-login', 's-start', 's-game', 's-closed'].forEach(function (s) { $('#' + s).hidden = s !== id; });
  }
  function dayOf(g) { return g.day || (g.day = new Date(g.date).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })); }

  /* ---------- backend ---------- */
  function api(action, body) {
    if (!CFG.endpoint) return Promise.resolve({ ok: true, local: true });
    var p;
    if (!body) {
      p = fetch(CFG.endpoint + '?action=' + action + '&pw=' + encodeURIComponent(pw));
    } else {
      p = fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action: action, pw: pw }, body)) });
    }
    return p.then(function (r) { return r.json(); });
  }
  function setSave(t) { $('#m-save').textContent = CFG.endpoint ? t : 'Local test mode: not saving to Drive'; }

  function rowsFor(g) {
    var ids = state.picks[g.id] || [];
    return ids.map(function (id) {
      var p = g.players.filter(function (x) { return x.id === id; })[0] || {};
      var side = p.s === 'a' ? g.away : g.home;
      return { playerId: id, name: p.n || '', pos: p.p || '', jersey: p.j || '', team: side ? side.ab : '' };
    });
  }
  function saveGame(g) {
    var payload = { gameId: g.id, date: dayOf(g), week: g.week, away: g.away.ab, home: g.home.ab, picks: rowsFor(g), start: state.start };
    state.dirty[g.id] = 1; persist();
    setSave('Saving…');
    return api('save', payload).then(function (res) {
      if (res && res.closed) { showClosed(); return; }
      if (res && res.error) throw new Error(res.error);
      delete state.dirty[g.id]; persist(); setSave('Saved');
    }).catch(function () { setSave('Offline. Will retry'); });
  }
  function flush() {
    var ids = Object.keys(state.dirty);
    return ids.reduce(function (chain, id) {
      var g = games.filter(function (x) { return x.id === id; })[0];
      return g ? chain.then(function () { return saveGame(g); }) : chain;
    }, Promise.resolve());
  }
  function queueSave() { clearTimeout(saveTimer); saveTimer = setTimeout(function () { saveGame(list[idx]); }, 700); }
  window.addEventListener('online', flush);

  /* ---------- login ---------- */
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    pw = $('#pw').value.trim();
    $('#login-err').hidden = true;
    enter(true);
  });
  function enter(fromLogin) {
    var ask = CFG.endpoint ? api('status') : Promise.resolve({ ok: true, local: true, wrong: pw !== PASSWORD_HINT });
    ask.then(function (res) {
      if (!res || res.error === 'auth' || res.wrong) { sessionStorage.removeItem('nfl.pw'); pw = ''; if (fromLogin) $('#login-err').hidden = false; show('s-login'); return; }
      sessionStorage.setItem('nfl.pw', pw);
      if (res.closed) return showClosed();
      if (res.state) mergeServer(res.state);
      afterLogin();
    }).catch(function () {
      if (fromLogin) { $('#login-err').textContent = "Can't reach the server. Check your connection."; $('#login-err').hidden = false; }
      show('s-login');
    });
  }
  function mergeServer(s) {
    if (s.start) state.start = s.start;
    Object.keys(s.picks || {}).forEach(function (k) { if (!state.dirty[k]) state.picks[k] = s.picks[k]; });
    Object.keys(s.visited || {}).forEach(function (k) { state.visited[k] = 1; });
    persist();
  }
  function showClosed() { try { localStorage.removeItem(LS); } catch (e) {} localStorage.setItem('nfl.closed', '1'); show('s-closed'); }

  /* ---------- start / calendar ---------- */
  function afterLogin() {
    if (!games.length) return;
    if (state.start) return begin();
    var first = dayOf(games[0]), last = dayOf(games[games.length - 1]);
    var el = $('#start-date'); el.min = first; el.max = last;
    var m = new Date(); m.setMonth(m.getMonth() - 1);
    var d = m.toLocaleDateString('en-CA');
    el.value = d < first ? first : (d > last ? last : d);
    countStart(); show('s-start');
  }
  function countStart() {
    var v = $('#start-date').value;
    var n = games.filter(function (g) { return dayOf(g) >= v; }).length;
    $('#start-count').textContent = n + (n === 1 ? ' game' : ' games') + ' from this date.';
    $('#start-go').disabled = !n;
  }
  $('#start-date').addEventListener('input', countStart);
  $('#p-month').addEventListener('click', function () { var m = new Date(); m.setMonth(m.getMonth() - 1); var el = $('#start-date'); var d = m.toLocaleDateString('en-CA'); el.value = d < el.min ? el.min : (d > el.max ? el.max : d); countStart(); });
  $('#p-season').addEventListener('click', function () { $('#start-date').value = $('#start-date').min; countStart(); });
  $('#start-go').addEventListener('click', function () {
    state.start = $('#start-date').value; persist();
    api('start', { start: state.start }); begin();
  });

  function begin() {
    list = games.filter(function (g) { return dayOf(g) >= state.start; });
    idx = 0;
    for (var i = 0; i < list.length; i++) if (state.visited[list[i].id]) idx = i;
    show('s-game'); render(); flush();
  }

  /* ---------- game screen ---------- */
  function lum(hex) { var n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255; return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }
  function vis(hex) { if (lum(hex) > 0.28) return hex; var n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255; var f = function (x) { return Math.round(x + (255 - x) * 0.45); }; return '#' + [f(r), f(g), f(b)].map(function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
  function initials(n) { return n.split(' ').filter(Boolean).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase(); }
  function badge(t) {
    var d = document.createElement('div'); d.className = 'badge'; d.style.setProperty('--tc', vis(t.c));
    var img = new Image(); img.alt = t.n + ' logo'; img.src = t.logo; img.decoding = 'async';
    img.onerror = function () { d.innerHTML = '<span class="ab">' + t.ab + '</span>'; };
    d.appendChild(img); return d;
  }
  function rowEl(p, g) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'row'; b.dataset.id = p.id;
    var picked = (state.picks[g.id] || []).indexOf(p.id) > -1;
    b.setAttribute('aria-pressed', picked ? 'true' : 'false');
    var hs = document.createElement('span'); hs.className = 'hs';
    var img = new Image(); img.alt = ''; img.loading = 'eager'; img.decoding = 'async';
    img.src = 'https://a.espncdn.com/i/headshots/nfl/players/full/' + p.id + '.png';
    img.onerror = function () { hs.textContent = initials(p.n); };
    hs.appendChild(img);
    var nm = document.createElement('span'); nm.className = 'nm';
    nm.innerHTML = '<b></b><i></i>'; nm.firstChild.textContent = p.n; nm.lastChild.textContent = p.p || '';
    var num = document.createElement('span'); num.className = 'num'; num.textContent = p.j ? '#' + p.j : '–';
    b.append(hs, nm, num);
    b.addEventListener('click', function () { if (busy) return; toggle(g, p.id, b); });
    return b;
  }
  function toggle(g, id, el) {
    var a = state.picks[g.id] || (state.picks[g.id] = []);
    var i = a.indexOf(id);
    if (i > -1) a.splice(i, 1); else a.push(id);
    el.setAttribute('aria-pressed', i > -1 ? 'false' : 'true');
    state.visited[g.id] = 1; persist(); count(); queueSave();
  }
  function count() { var n = (state.picks[list[idx].id] || []).length; $('#m-count').textContent = n + ' picked this game'; }
  function syncButtons() {
    var last = idx === list.length - 1;
    $('#b-back').disabled = idx === 0;
    $('#b-next').textContent = last ? 'Last game' : 'Next game →'; $('#b-next').disabled = last;
  }
  function render() {
    var g = list[idx]; if (!g) return;
    state.visited[g.id] = 1; state.last = g.id; persist();
    $('#logo-a').replaceChildren(badge(g.away)); $('#logo-h').replaceChildren(badge(g.home));
    $('#topbar').style.setProperty('--ca', vis(g.away.c)); $('#topbar').style.setProperty('--ch', vis(g.home.c));
    var d = new Date(g.date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/New_York' });
    $('#g-kicker').textContent = 'GAME ' + (idx + 1) + ' OF ' + list.length + ' · ' + d.replace(',', '').toUpperCase();
    $('#g-match').innerHTML = '';
    $('#g-match').append(g.away.n + ' ', Object.assign(document.createElement('span'), { textContent: '@' }), ' ' + g.home.n);
    var ca = $('#col-a'), ch = $('#col-h'); ca.replaceChildren(); ch.replaceChildren();
    g.players.forEach(function (p) { (p.s === 'a' ? ca : ch).appendChild(rowEl(p, g)); });
    ca.scrollTop = ch.scrollTop = 0;
    $('#bar').style.width = ((idx + 1) / list.length * 100) + '%';
    syncButtons();
    count(); setSave(Object.keys(state.dirty).length ? 'Unsaved changes' : 'Saved');
    saveGame(g);
  }

  /* ---------- curtain out / gate in ---------- */
  function visibleRows(col) {
    var box = col.getBoundingClientRect();
    return Array.prototype.filter.call(col.children, function (r) { var b = r.getBoundingClientRect(); return b.bottom > box.top && b.top < box.bottom; });
  }
  function anim(el, frames, opts) { return el.animate(frames, Object.assign({ fill: 'both' }, opts)).finished.catch(function () {}); }
  function preload(g) {
    if (!g) return;
    [g.away.logo, g.home.logo].forEach(function (u) { new Image().src = u; });
    g.players.slice(0, 14).concat(g.players.filter(function (p) { return p.s === 'h'; }).slice(0, 14)).forEach(function (p) { new Image().src = 'https://a.espncdn.com/i/headshots/nfl/players/full/' + p.id + '.png'; });
  }
  function curtainOut() {
    var w = window.innerWidth, jobs = [];
    jobs.push(anim($('#logo-a'), [{ transform: 'translateX(0) rotate(0)' }, { transform: 'translateX(' + (w + 120) + 'px) rotate(18deg)' }], { duration: 480, delay: 80, easing: 'cubic-bezier(.6,0,.9,.4)' }));
    jobs.push(anim($('#logo-h'), [{ transform: 'translateX(0) rotate(0)' }, { transform: 'translateX(' + (w + 120) + 'px) rotate(18deg)' }], { duration: 480, easing: 'cubic-bezier(.6,0,.9,.4)' }));
    ['#col-a', '#col-h'].forEach(function (c) {
      visibleRows($(c)).forEach(function (r, i) {
        jobs.push(anim(r, [{ transform: 'translateX(0)' }, { transform: 'translateX(120%)' }], { duration: 420, delay: 240 + i * 38, easing: 'cubic-bezier(.6,0,.9,.4)' }));
      });
    });
    return Promise.all(jobs);
  }
  var GATE = [{ transform: 'translateY(-140%)', offset: 0 }, { transform: 'translateY(7px)', offset: .62 }, { transform: 'translateY(-3px)', offset: .8 }, { transform: 'translateY(0)', offset: 1 }];
  function gateIn() {
    var jobs = [];
    jobs.push(anim($('#logo-a'), [{ transform: 'translateY(-300px)', offset: 0 }, { transform: 'translateY(10px)', offset: .6 }, { transform: 'translateY(-4px)', offset: .8 }, { transform: 'translateY(0)', offset: 1 }], { duration: 800, easing: 'cubic-bezier(.3,.8,.3,1)', fill: 'backwards' }));
    jobs.push(anim($('#logo-h'), [{ transform: 'translateY(-300px)', offset: 0 }, { transform: 'translateY(10px)', offset: .6 }, { transform: 'translateY(-4px)', offset: .8 }, { transform: 'translateY(0)', offset: 1 }], { duration: 800, delay: 90, easing: 'cubic-bezier(.3,.8,.3,1)', fill: 'backwards' }));
    ['#col-a', '#col-h'].forEach(function (c) {
      visibleRows($(c)).forEach(function (r, i) { jobs.push(anim(r, GATE, { duration: 700, delay: 320 + i * 45, easing: 'cubic-bezier(.3,.8,.3,1)', fill: 'backwards' })); });
    });
    return Promise.all(jobs);
  }
  function go(delta) {
    if (busy || !list[idx + delta]) return;
    busy = true; clearTimeout(saveTimer); saveGame(list[idx]);
    document.querySelectorAll('.foot .btn').forEach(function (b) { b.dataset.was = b.disabled ? '1' : ''; b.disabled = true; });
    preload(list[idx + delta]);
    var out = reduce ? Promise.resolve() : curtainOut();
    out.then(function () {
      idx += delta; render();
      return reduce ? null : gateIn();
    }).then(function () {
      busy = false;
      document.querySelectorAll('.foot .btn').forEach(function (b) { b.disabled = false; });
      syncButtons();
    }).catch(function () { busy = false; });
  }
  $('#b-next').addEventListener('click', function () { go(1); });
  $('#b-back').addEventListener('click', function () { go(-1); });

  /* ---------- done ---------- */
  $('#b-done').addEventListener('click', function () { if (!busy) { $('#modal').hidden = false; $('#m-no').focus(); } });
  $('#m-no').addEventListener('click', function () { $('#modal').hidden = true; });
  $('#m-yes').addEventListener('click', function () {
    $('#m-yes').disabled = true; clearTimeout(saveTimer);
    saveGame(list[idx]).then(flush).then(function () { return api('done', {}); }).then(function (res) {
      if (res && res.error && res.error !== 'closed') throw new Error(res.error);
      $('#modal').hidden = true; showClosed();
    }).catch(function () { $('#m-yes').disabled = false; $('#m-title').textContent = "Couldn't save. Try again"; });
  });

  /* ---------- boot ---------- */
  if (localStorage.getItem('nfl.closed')) { show('s-closed'); return; }
  fetch('data/games.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) {
    games = (j.games || []).slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    if (pw) enter(false); else show('s-login');
  }).catch(function () { show('s-login'); $('#login-err').textContent = "Couldn't load the games."; $('#login-err').hidden = false; });
})();

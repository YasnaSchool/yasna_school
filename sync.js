/* Вхід учня за переліком і синхронізація прогресу між пристроями. © Ясна школа, 2026. */
(function () {
  // Адреса веб-застосунку таблиці «Учні» (apps-script/uchni.gs). Доки порожня, тренажери працюють без входу.
  var URL = '';
  var SES = 'yasna-student-v1', CODES = 'yasna-codes-v1';
  var SLOW = 20000, FAST = 1500, REPULL = 60000, WAIT = 25000;
  var T = null;            // тренажер: {key, grade, max, get, set, fresh, render}
  var ses = null, guest = false, claim = null;
  var timer = null, due = 0, busy = false, touched = false, lastPull = 0, sig = '', note = '';

  function get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function api(d, keep) {
    var body = JSON.stringify(d), c = window.AbortController ? new AbortController() : null;
    var t = c && setTimeout(function () { c.abort(); }, WAIT);
    // text/plain: без попереднього запиту CORS. keepalive у браузерах обмежений 64 КБ.
    return fetch(URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body,
      keepalive: !!keep && new Blob([body]).size < 60000, signal: c ? c.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  // ---------- об'єднання прогресу: пройдене на будь-якому пристрої не зникає
  var RANK = { ok: 0, hint: 1, no: 2 };
  function union(a, b) {
    var left = {}, k = function (r) { return [r.at, r.c, r.n, r.g].join('|'); };
    a.forEach(function (r) { left[k(r)] = (left[k(r)] || 0) + 1; });
    b.forEach(function (r) { if (left[k(r)]) left[k(r)]--; else a.push(r); });
  }
  function mergeSec(l, r, hold) {
    ['L1', 'L2', 'L3'].forEach(function (k) { union(l.tests[k] = l.tests[k] || [], (r.tests && r.tests[k]) || []); });
    var ll = l.l, rl = r.l || { i: 0, res: {} }, lo = !!ll.only, ro = !!rl.only;
    Object.keys(rl.res || {}).forEach(function (q) {
      var a = ll.res[q], b = rl.res[q];
      if (a === undefined || (a in RANK && b in RANK && RANK[b] > RANK[a])) ll.res[q] = b;
    });
    if (!l.x && r.x) l.x = r.x;
    var done = l.done || r.done;
    if (!hold && !done && (ro !== lo ? ro : (rl.i || 0) > (ll.i || 0))) {
      ll.i = rl.i || 0; delete ll.p; if (ro) ll.only = rl.only;
    }
    if (done) { if (!l.done && !hold) ll.i = rl.i || 0; delete ll.only; l.done = true; }
  }
  function count(S, k) { return k === 'F' ? S.final.length : ((((S.sec[S.cur] || {}).tests) || {})[k] || []).length; }
  // Змінює L на місці, бо відкритий екран тримає посилання на його частини.
  // place: узяти також місце, де учень зупинився, якщо R новіший.
  function mergeInto(L, R, place) {
    R = clone(R);
    var newer = (R._t || 0) > (L._t || 0), active = !place && L.view === 'lesson' ? String(L.cur) : null;
    L.sec = L.sec || {}; L.final = L.final || [];
    Object.keys(R.sec || {}).forEach(function (i) {
      if (!L.sec[i]) L.sec[i] = R.sec[i]; else mergeSec(L.sec[i], R.sec[i], i === active);
    });
    union(L.final, R.final || []);
    L.stars = Math.max(L.stars || 0, R.stars || 0);
    if (place && newer) { L.view = R.view; L.cur = R.cur || 0; L.run = R.run || null; L.mute = R.mute; L._t = R._t; }
    if (place && L.run) {
      var s = L.sec[L.cur] || {};
      if (L.run.k === 'X' ? (s.x || s.done) : count(L, L.run.k) >= T.max) { if (L.view === 'quiz') L.view = L.run.k === 'F' ? 'menu' : 'sec'; L.run = null; }
    }
    return L;
  }
  function facts(S) {
    var o = [S.stars || 0, (S.final || []).length];
    Object.keys(S.sec || {}).sort().forEach(function (i) {
      var s = S.sec[i]; o.push([i, !!s.done, s.l.i, s.l.only || 0, s.l.res, s.x ? 1 : 0, ['L1', 'L2', 'L3'].map(function (k) { return (s.tests[k] || []).length; })]);
    });
    return JSON.stringify(o);
  }
  function big(S) { // важливі події надсилаємо одразу
    return JSON.stringify([(S.final || []).length, Object.keys(S.sec || {}).map(function (i) {
      var s = S.sec[i]; return [s.done ? 1 : 0, s.x ? 1 : 0, ['L1', 'L2', 'L3'].map(function (k) { return ((s.tests || {})[k] || []).length; })]; })]);
  }
  function hasWork(S) {
    return (S.stars || 0) > 0 || (S.final || []).length > 0 || !!S.run || Object.keys(S.sec || {}).some(function (i) {
      var s = S.sec[i]; return s.done || s.x || (s.l && s.l.i > 0) || ['L1', 'L2', 'L3'].some(function (k) { return ((s.tests || {})[k] || []).length; }); });
  }

  // ---------- чий прогрес у браузері
  function arch(id) { return T.key + '.u.' + id; }
  function store() { put(T.key, T.get()); }
  function own(S) { S.owner = ses.id; S.name = ses.name; S.cls = ses.cls; }
  /* Прибирає чужий прогрес у його власний архів і ставить прогрес учня, який увійшов. */
  function settle() {
    var S = T.get();
    if (S.owner && (!ses || S.owner !== ses.id)) {
      if (!put(arch(S.owner), S)) return; // немає місця в браузері: краще нічого не чіпати
      T.set((ses && get(arch(ses.id))) || T.fresh());
      S = T.get(); store();
    }
    if (!ses) return;
    if (!S.owner && hasWork(S)) { claim = S; return; }
    claim = null; own(S); store(); sig = big(S);
  }
  function answerClaim(mine) {
    var S = claim; claim = null;
    if (mine) {
      var a = get(arch(ses.id)); if (a) mergeInto(S, a, false);
    } else {
      put(T.key + '.guest.' + Date.now(), S);
      T.set(get(arch(ses.id)) || T.fresh()); S = T.get();
    }
    own(S); if (mine) { S._d = 1; S._r = 0; } store();
  }

  // ---------- обмін із таблицею
  function active(S) { return S.view === 'lesson' || S.view === 'quiz'; }
  function take(r, place) { // прийняти версію з таблиці
    var S = T.get(), before = facts(S), pos = [S.view, S.cur].join();
    mergeInto(S, JSON.parse(r.state), place);
    own(S); S._r = r.rev;
    if (facts(S) !== facts(Object.assign(T.fresh(), JSON.parse(r.state)))) S._d = 1;
    sig = big(S); store();
    if (place || !active(S)) { if (before !== facts(S) || pos !== [S.view, S.cur].join()) { T.render(); return true; } }
    return false;
  }
  function refused(err) { // код змінено або учня прибрали з переліку
    if (err !== 'pin' && err !== 'gone') return;
    ses = null; put(SES, null); clearTimeout(timer); timer = null;
    toast('Увійди, будь ласка, ще раз');
    if (!touched || !active(T.get())) T.render();
  }
  function pull() {
    if (!ses || claim || busy) return Promise.resolve();
    var me = ses.id, S = T.get(); busy = true; lastPull = Date.now();
    return api({ a: 'load', id: ses.id, pin: ses.pin, trainer: T.key, rev: S._r || 0 }).then(function (r) {
      busy = false;
      if (!ses || ses.id !== me) return;
      if (!r.ok) return refused(r.err);
      ses.name = r.name; ses.cls = r.cls; put(SES, ses); own(T.get());
      if (r.state) { if (take(r, !touched)) toast('Прогрес оновлено з іншого пристрою'); }
      else if (r.rev !== (T.get()._r || 0)) { T.get()._r = r.rev; T.get()._d = 1; }
      if (T.get()._d || (!r.rev && hasWork(T.get()))) plan(FAST);
    }, function () { busy = false; });
  }
  function push(keep) {
    clearTimeout(timer); timer = null; due = 0;
    if (!ses || claim) return Promise.resolve();
    if (busy) { plan(FAST); return Promise.resolve(); }
    var me = ses.id, S = T.get(), stamp = S._t, p = clone(S);
    ['owner', 'name', 'cls', '_d', '_r'].forEach(function (k) { delete p[k]; });
    var text = JSON.stringify(p); if (text.length > 200000) { p.run = null; text = JSON.stringify(p); }
    busy = true;
    return api({ a: 'save', id: ses.id, pin: ses.pin, trainer: T.key, rev: S._r || 0, state: text }, keep).then(function (r) {
      busy = false;
      if (!ses || ses.id !== me) return;
      var N = T.get();
      if (r.ok) { N._r = r.rev; if (N._t === stamp) N._d = 0; else plan(SLOW); store(); return; }
      if (r.err === 'conflict') {
        if (r.state) take(r, false); else N._r = r.rev;
        N._d = 1; store(); plan(FAST); return;
      }
      refused(r.err); if (r.err === 'lock' || r.err === 'server') plan(60000);
    }, function () { busy = false; plan(60000); }); // немає інтернету: прогрес лишається тут і піде пізніше
  }
  function plan(ms) {
    var at = Date.now() + ms;
    if (timer && due <= at) return;
    clearTimeout(timer); due = at; timer = setTimeout(push, ms);
  }

  // ---------- екрани
  function toast(t) {
    var d = document.createElement('div'); d.setAttribute('role', 'status'); d.textContent = t;
    d.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9998;background:#14213d;color:#fff;padding:10px 16px;border-radius:12px;font:500 15px/1.4 Rubik,system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);max-width:90vw';
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3500);
  }
  var FIELD = 'font:inherit;width:100%;min-height:48px;padding:8px 12px;border:2px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);margin-bottom:12px';
  function resume() { var S = T.get(); if (!S.view || S.view === 'start') S.view = 'menu'; store(); T.render(); scrollTo(0, 0); }
  function skip() { guest = true; T.render(); }

  function claimCard(app) {
    app.innerHTML = '<div class="card"><h2>Це твій прогрес?</h2><p>На цьому пристрої вже є пройдене: <b>' + esc(claim.name || 'без імені') + (claim.cls ? ', ' + esc(claim.cls) : '') +
      '</b>, ⭐ ' + (claim.stars || 0) + '.</p><p>Ти увійшов(-ла) як <b>' + esc(ses.name) + '</b>.</p>' +
      '<button id="ysY">Так, це моє: додати до мого прогресу</button><button class="sec" id="ysN">Ні, це хтось інший</button></div>';
    document.getElementById('ysY').onclick = function () { answerClaim(true); touched = false; resume(); pull(); };
    document.getElementById('ysN').onclick = function () { answerClaim(false); touched = false; resume(); pull(); };
  }
  function meCard(app) {
    app.innerHTML = '<div class="card"><h2>' + esc(ses.name) + '</h2><p>' + (ses.cls ? 'Клас: <b>' + esc(ses.cls) + '</b>. ' : '') +
      'Твій прогрес зберігається. На іншому пристрої обери себе зі списку, введи свій код і продовжуй.</p>' +
      '<button id="ysGo">Продовжити</button><button class="sec" id="ysOut">Це не я — вийти</button></div>';
    document.getElementById('ysGo').onclick = resume;
    document.getElementById('ysOut').onclick = function () {
      this.disabled = true; this.textContent = 'Зберігаю…';
      (T.get()._d ? push() : Promise.resolve()).then(function () {
        ses = null; put(SES, null); clearTimeout(timer); timer = null; settle(); touched = false; T.render();
      });
    };
  }
  function loginCard(app) {
    var S = T.get(), codes = get(CODES) || {}, list = [], late = S.name && !S.owner;
    app.innerHTML = '<div class="card"><h2>Хто ти?</h2><form id="ysF"></form>' +
      '<div id="ysE" class="fb no" role="alert" hidden></div>' + (late ? '<button class="sec" id="ysL">Увійти пізніше</button>' : '') + '</div>';
    var f = document.getElementById('ysF'), er = document.getElementById('ysE');
    var lt = document.getElementById('ysL'); if (lt) lt.onclick = skip;
    function err(t) { er.hidden = !t; er.textContent = t || ''; }
    function here() { return document.body.contains(f); }
    function failNet() {
      f.innerHTML = '<p>Не вдалося відкрити список учнів. Перевір інтернет.</p><button type="submit">Спробувати ще раз</button>' +
        (late ? '' : '<button type="button" class="sec" id="ysG">Почати без входу</button>') +
        '<p style="font-size:14px;color:var(--mute)">Без входу прогрес зберігається лише на цьому пристрої. Увійти можна буде пізніше.</p>';
      f.onsubmit = function (e) { e.preventDefault(); ask(); };
      var g = document.getElementById('ysG'); if (g) g.onclick = skip;
    }
    function askCode() {
      f.innerHTML = '<label for="ysC">Код класу</label><input id="ysC" required autocomplete="off" autocapitalize="characters" spellcheck="false" style="' + FIELD + '"><button type="submit">Далі</button>';
      f.onsubmit = function (e) { e.preventDefault(); codes[T.grade] = document.getElementById('ysC').value; ask(true); };
    }
    function ask(typed) {
      if (!codes[T.grade]) return askCode();
      err(''); f.innerHTML = '<p>Завантажую список…</p>';
      api({ a: 'list', grade: T.grade, code: codes[T.grade] }).then(function (r) {
        if (!here()) return;
        if (!r.ok && r.err === 'code') { delete codes[T.grade]; put(CODES, codes); askCode(); if (typed) err('Код не підходить. Перевір і спробуй ще раз.'); return; }
        if (!r.ok) return failNet();
        put(CODES, codes); list = r.list; pick();
      }, function () { if (here()) failNet(); });
    }
    function pick() {
      var cl = list.map(function (s) { return s.c; }).filter(function (c, i, a) { return a.indexOf(c) === i; }).sort(function (a, b) { return a.localeCompare(b, 'uk'); });
      if (!cl.length) { failNet(); f.querySelector('p').textContent = 'Учитель ще не додав список учнів цього класу.'; return; }
      f.innerHTML = '<label for="ysK">Клас</label><select id="ysK" style="' + FIELD + '">' + (cl.length > 1 ? '<option value="">обери клас</option>' : '') +
        cl.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select>' +
        '<label for="ysS">Прізвище та ім’я</label><select id="ysS" required style="' + FIELD + '"></select>' +
        '<label for="ysP">Особистий код (дав учитель)</label><input id="ysP" required inputmode="numeric" autocomplete="off" style="' + FIELD + '"><button type="submit" id="ysB">Увійти</button>';
      var k = document.getElementById('ysK'), s = document.getElementById('ysS'), p = document.getElementById('ysP'), b = document.getElementById('ysB');
      function fill() {
        s.innerHTML = '<option value="">обери себе</option>' + list.filter(function (x) { return x.c === k.value; })
          .sort(function (x, y) { return x.n.localeCompare(y.n, 'uk'); })
          .map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.n) + '</option>'; }).join('');
        s.disabled = !k.value;
      }
      k.onchange = fill; fill();
      f.onsubmit = function (e) {
        e.preventDefault(); if (!s.value) return err('Обери себе зі списку.');
        err(''); b.disabled = true; b.textContent = 'Входжу…';
        var c = { id: s.value, pin: p.value.trim() };
        api({ a: 'load', id: c.id, pin: c.pin, trainer: T.key }).then(function (r) {
          if (!here()) return;
          b.disabled = false; b.textContent = 'Увійти';
          if (!r.ok) return err({ pin: 'Особистий код не підходить. Перевір, чи обрано твоє ім’я.', lock: 'Забагато спроб. Зачекай 15 хвилин або запитай учителя.', gone: 'Тебе немає в списку. Скажи вчителю.' }[r.err] || 'Щось пішло не так. Спробуй ще раз.');
          ses = { id: c.id, pin: c.pin, name: r.name, cls: r.cls }; put(SES, ses); guest = false; touched = false;
          settle();
          if (claim) { T.render(); return; }
          if (r.state) take(r, true); else T.get()._r = r.rev;
          lastPull = Date.now(); if (T.get()._d || (!r.rev && hasWork(T.get()))) plan(FAST);
          resume();
        }, function () { if (here()) { b.disabled = false; b.textContent = 'Увійти'; err('Немає зв’язку. Перевір інтернет і спробуй ще раз.'); } });
      };
    }
    ask();
  }

  window.ysSync = {
    on: function () { return !!URL && !!T && !guest; },
    attach: function (t) {
      if (!URL) return;
      T = t; ses = get(SES); if (!ses || !ses.id) ses = null;
      settle();
      window.addEventListener('online', function () { if (T.get()._d) plan(FAST); });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') { if (ses && T.get()._d) push(true); }
        else if (Date.now() - lastPull > REPULL) pull();
      });
      setTimeout(pull, 0);
    },
    /* Викликається перед кожним збереженням тренажера. */
    touch: function (S) {
      if (!T || !ses || claim || S.owner !== ses.id) return;
      touched = true; S._t = Date.now(); S._d = 1;
      var b = big(S); plan(b !== sig ? FAST : SLOW); sig = b;
    },
    /* true: замість тренажера показати екран входу. */
    gate: function () { return !!URL && !!T && !guest && (!ses || !!claim); },
    start: function (app) {
      if (!URL || !T || guest) return false;
      if (claim) claimCard(app); else if (ses) meCard(app); else loginCard(app);
      return true;
    }
  };
})();

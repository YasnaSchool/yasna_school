/* Автоматичне надсилання результатів учителю (Google Таблиця). © Ясна школа, 2026. */
(function () {
  // Адреса веб-застосунку Google Apps Script, який записує рядки в таблицю вчителя.
  var URL = 'https://script.google.com/macros/s/AKfycbz_zp8qaUAz3wNt0T-x7rWmoYH_A2HSkiPCHDbb4_Op7W31geWbbhaPueZ9Hp76zL6-fg/exec';
  var Q = 'yasna-report-queue-v1';
  function load() { try { return JSON.parse(localStorage.getItem(Q)) || []; } catch (e) { return []; } }
  function store(a) { try { localStorage.setItem(Q, JSON.stringify(a.slice(-300))); } catch (e) {} }
  function clean(v) { return String(v == null ? '' : v).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 100); }
  function send(item) {
    // text/plain і no-cors: без попереднього запиту CORS, Apps Script приймає такий POST.
    return fetch(URL, { method: 'POST', mode: 'no-cors', keepalive: true,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(item) });
  }
  var busy = false;
  function flush() {
    if (!URL || busy || navigator.onLine === false) return;
    var a = load(); if (!a.length) return;
    busy = true; store([]);
    Promise.all(a.map(function (it) {
      return send(it).then(null, function () { store(load().concat([it])); });
    })).then(function () { busy = false; }, function () { busy = false; });
  }
  // d: {subject:'math'|'chess', nick, grade, trainer, section, score, max}
  window.ysReport = function (d) {
    try {
      if (!URL || !d) return;
      var it = { subject: d.subject === 'chess' ? 'chess' : 'math', nick: clean(d.nick), grade: clean(d.grade),
        trainer: clean(d.trainer), section: clean(d.section), score: Number(d.score) || 0, max: Number(d.max) || 0,
        ts: new Date().toISOString() };
      if (!it.nick) return;
      store(load().concat([it]));
      flush();
    } catch (e) {}
  };
  window.addEventListener('online', flush);
  flush();
})();

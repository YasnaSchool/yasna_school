/* Мінімальне середовище для сторінки «Прогрес учнів» поза Claude. © Ясна школа, 2026. */
(function () {
  var NAMES = ['weeks', 'lessons', 'snapshots', 'debuty', 'endgames', 'polgar', 'recs', 'tournaments', 'ticks'];
  var TKEY = 'ys-progres-ticks';
  var draws = {}, calcs = {}, DATA = {}, ready = false, failed = false;
  function drawOne(n) {
    var d = draws[n]; if (!d) return;
    document.querySelectorAll('[data-draw="' + n + '"]').forEach(function (el) {
      try {
        if (typeof d === 'function') d(el);
        else { if (!el.__ysm) el.__ysm = d.mount(el); d.update(el, el.__ysm); }
      } catch (e) { console.error('draw ' + n, e); }
    });
  }
  function drawAll() { Object.keys(draws).forEach(drawOne); }
  function localTicks() { try { return JSON.parse(localStorage.getItem(TKEY)) || {}; } catch (e) { return {}; } }
  function mergeTicks(base) {
    var m = {}; (base || []).forEach(function (r) { m[r.id] = r; });
    var loc = localTicks(); Object.keys(loc).forEach(function (k) { m[k] = loc[k]; });
    return Object.keys(m).map(function (k) { return m[k]; });
  }
  window.dash = {
    colors: ['#2f6fd0', '#e0711b'],
    data: function (n) {
      if (n in DATA) return { status: 'ok', data: DATA[n] };
      return { status: failed ? 'error' : 'loading', data: [] };
    },
    draw: function (n, f) {
      if (f !== undefined) draws[n] = f;
      if (ready) drawOne(n);
    },
    calc: function (n, spec) { calcs[n] = spec; },
    setLink: function (id) { try { history.replaceState(null, '', '#' + id); } catch (e) {} }
  };
  // Відмітки тренера зберігаються в цьому браузері.
  window.claude = {
    use: function () {
      return Promise.resolve({
        doc: function (path) {
          var id = path.split('/').pop();
          return {
            set: function (row) {
              var loc = localTicks(); loc[id] = Object.assign({ id: id }, row);
              localStorage.setItem(TKEY, JSON.stringify(loc));
              DATA.ticks = mergeTicks(window.__ysBaseTicks);
              drawAll();
              return Promise.resolve();
            }
          };
        }
      });
    }
  };
  function load() {
    Promise.all(NAMES.map(function (n) {
      return fetch('data/' + n + '.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(n); return r.json(); });
    })).then(function (all) {
      NAMES.forEach(function (n, i) { DATA[n] = all[i]; });
      window.__ysBaseTicks = DATA.ticks;
      DATA.ticks = mergeTicks(DATA.ticks);
      Object.keys(calcs).forEach(function (n) {
        var c = calcs[n];
        DATA[n] = c.fn.apply(null, c.inputs.map(function (i) { return DATA[i]; }));
      });
      ready = true; drawAll();
    }).catch(function (e) { console.error(e); failed = true; ready = true; drawAll(); });
  }
  document.addEventListener('DOMContentLoaded', function () {
    load();
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.ys-tab')) setTimeout(function () { if (ready) drawAll(); }, 0);
    });
    var t; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { if (ready) drawAll(); }, 200); });
  });
})();

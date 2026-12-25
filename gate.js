/* Вхід за кодом класу. © Ясна школа, 2026. Усі права захищено. */
(function () {
  var me = document.currentScript;
  var scope = (me && me.getAttribute('data-scope')) || 'any';
  var KEY = 'yasna-access-v1';
  // SHA-256 від "yasna:" + код. Самі коди в сторінці не зберігаються.
  var CODES = {
    '270702d4c98eb325667611933b7581d82648a616e4ce9a2afb109f04e8c4e614': ['5'],
    'ab724914f886e2fdf7a0cd3aac93f4fa2ed0f2833f6f2b6cd7dddd859ddf0a02': ['6'],
    'de68eaa48ba776e0fd6cdf126cb157d766084462ef93e79b71d19791d162c985': ['7'],
    '20f81fab303db13569da8a3c13216cb5ac80938546bc662f685fefb0a81afb86': ['shakhy'],
    '0261bdb3c3dd1de65d68e19f6a59d9c4984af373320746caa7bb5638ddc994c0': ['all']
  };
  function granted() {
    try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; }
  }
  function ok(list) {
    return list.indexOf('all') >= 0 || (scope === 'any' ? list.length > 0 : list.indexOf(scope) >= 0);
  }
  var css = document.createElement('style');
  css.textContent =
    'html.ys-locked body>*:not(#ys-gate){display:none!important}' +
    '#ys-gate{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#1f4e8c;z-index:9999;padding:16px;font:17px/1.5 Rubik,system-ui,sans-serif}' +
    '#ys-gate form{background:#fff;color:#14213d;border-radius:16px;padding:24px;max-width:360px;width:100%;box-shadow:0 8px 30px rgba(0,0,0,.25)}' +
    '#ys-gate h2{margin:0 0 6px;font-size:22px}#ys-gate p{margin:0 0 14px;color:#5b6782;font-size:15px}' +
    '#ys-gate input{font:inherit;width:100%;box-sizing:border-box;min-height:48px;padding:8px 12px;border:2px solid #dde3ee;border-radius:10px;text-transform:uppercase;letter-spacing:1px}' +
    '#ys-gate button{font:inherit;font-weight:500;width:100%;min-height:48px;margin-top:10px;border:0;border-radius:12px;background:#1f4e8c;color:#fff;cursor:pointer}' +
    '#ys-gate .err{color:#d64545;font-weight:500;margin-top:10px;min-height:1.5em}' +
    '#ys-foot{text-align:center;color:#5b6782;font:13px/1.5 Rubik,system-ui,sans-serif;padding:16px 12px 28px}';
  document.head.appendChild(css);
  if (!ok(granted())) document.documentElement.classList.add('ys-locked');

  function norm(s) { return String(s).toUpperCase().replace(/\s+/g, ''); }
  function sha(s) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function showGate() {
    var g = document.createElement('div');
    g.id = 'ys-gate';
    g.innerHTML = '<form><h2>Ясна школа</h2><p>Введи код свого класу, який дав учитель. Пиши латинськими літерами.</p>' +
      '<label for="ys-code" style="display:block;font-weight:500;margin-bottom:4px">Код класу</label>' +
      '<input id="ys-code" autocomplete="off" autocapitalize="characters" spellcheck="false" required>' +
      '<button type="submit">Увійти</button><div class="err" role="alert"></div></form>';
    document.body.appendChild(g);
    var f = g.querySelector('form'), inp = g.querySelector('input'), err = g.querySelector('.err');
    inp.focus();
    f.onsubmit = function (e) {
      e.preventDefault();
      sha('yasna:' + norm(inp.value)).then(function (h) {
        var add = CODES[h];
        if (!add) { err.textContent = 'Код не підходить. Перевір і спробуй ще раз.'; return; }
        var list = granted();
        add.forEach(function (s) { if (list.indexOf(s) < 0) list.push(s); });
        try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (x) {}
        // Код класу потрібен ще й для списку учнів (sync.js), щоб не вводити його двічі.
        try {
          var cs = JSON.parse(localStorage.getItem('yasna-codes-v1')) || {};
          add.forEach(function (s) { if (s !== 'all') cs[s] = norm(inp.value); });
          localStorage.setItem('yasna-codes-v1', JSON.stringify(cs));
        } catch (x) {}
        if (!ok(list)) { err.textContent = 'Цей код для іншого класу.'; return; }
        g.remove();
        document.documentElement.classList.remove('ys-locked');
      });
    };
  }
  document.addEventListener('DOMContentLoaded', function () {
    var foot = document.createElement('footer');
    foot.id = 'ys-foot';
    foot.textContent = '© Ясна школа, 2026. Усі права захищено. Лише для учнів школи.';
    document.body.appendChild(foot);
    if (document.documentElement.classList.contains('ys-locked')) showGate();
  });
})();

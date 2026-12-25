/* Таблиця «Учні»: перелік учнів, особисті коди і прогрес для синхронізації між пристроями. © Ясна школа, 2026.
   Це окрема таблиця. Скрипт таблиці «Прогрес учнів» вона не змінює. */
var ROSTER = 'Учні', SAVES = 'Збереження';
var PART = 45000, PARTS = 6; // у клітинці Google Таблиці максимум 50 000 символів
// SHA-256 від "yasna:" + код класу (ті самі, що в gate.js). Код вчителя тут навмисно не діє.
var CLASS_CODES = {
  '270702d4c98eb325667611933b7581d82648a616e4ce9a2afb109f04e8c4e614': '5',
  'ab724914f886e2fdf7a0cd3aac93f4fa2ed0f2833f6f2b6cd7dddd859ddf0a02': '6'
};

// ---------- для вчителя

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Ясна школа').addItem('Створити коди для нових учнів', 'setup').addToUi();
}
function onEdit(e) {
  var r = e && e.range;
  if (r && r.getSheet().getName() === ROSTER && r.getColumn() <= 2) fillCodes_();
}
/** Запустіть один раз після вставлення коду. Повторний запуск нічого не псує. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ROSTER);
  if (!sh) {
    sh = ss.insertSheet(ROSTER, 0);
    sh.getRange('A:E').setNumberFormat('@');
    sh.getRange(1, 1, 1, 5).setValues([['Клас', 'Прізвище ім’я по батькові', 'Особистий код', 'ID (не змінювати)', 'Службове']]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.setColumnWidth(2, 320);
    sh.hideColumns(4, 2);
  }
  saves_();
  fillCodes_();
}
function saves_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(SAVES);
  if (!sh) {
    sh = ss.insertSheet(SAVES);
    sh.appendRow(['Ключ', 'Учень', 'Клас', 'Оновлено', 'Версія', 'Дані (не змінювати)']);
    sh.setFrozenRows(1);
    sh.hideSheet();
  }
  return sh;
}
function key_(s) { return String(s).toLowerCase().replace(/[’`ʼ]/g, "'").replace(/\s+/g, ' ').trim(); }
function near_(a, b) { // виправлена одруківка або дописане по батькові
  if (a.indexOf(b) === 0 || b.indexOf(a) === 0) return true;
  var p = [], i, j;
  for (j = 0; j <= b.length; j++) p[j] = j;
  for (i = 1; i <= a.length; i++) {
    var d = p[0]; p[0] = i;
    for (j = 1; j <= b.length; j++) {
      var t = p[j];
      p[j] = Math.min(p[j] + 1, p[j - 1] + 1, d + (a[i - 1] === b[j - 1] ? 0 : 1));
      d = t;
    }
  }
  return p[b.length] <= 2;
}
/* Кожен учень має постійний ID і код. Вони йдуть за ПІБ, тож перелік можна
   пересортувати або вставити заново: чужий прогрес нікому не дістанеться. */
function fillCodes_() {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ROSTER);
    if (!sh || sh.getLastRow() < 2) return;
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
    var out = rows.map(function () { return null; }), used = {}, names = {};
    rows.forEach(function (r) { names[key_(r[1])] = 1; });
    function take(i, r) { out[i] = [r[2], r[3], rows[i][1]]; used[r[3]] = 1; }
    // 1) ПІБ не змінилося; 2) ПІБ переїхало в інший рядок; 3) ПІБ виправили; 4) новий учень
    rows.forEach(function (r, i) { if (key_(r[1]) && r[3] && !used[r[3]] && key_(r[1]) === key_(r[4])) take(i, r); });
    rows.forEach(function (r, i) {
      if (out[i] || !key_(r[1])) return;
      for (var k = 0; k < rows.length; k++) {
        if (rows[k][3] && !used[rows[k][3]] && key_(rows[k][4]) === key_(r[1])) { take(i, rows[k]); return; }
      }
    });
    rows.forEach(function (r, i) {
      if (out[i] || !key_(r[1])) return;
      if (r[3] && !used[r[3]] && r[4] && !names[key_(r[4])] && near_(key_(r[1]), key_(r[4]))) take(i, r);
    });
    rows.forEach(function (r, i) {
      if (out[i]) return;
      if (!key_(r[1])) { out[i] = r[3] && !used[r[3]] ? [r[2], r[3], r[4]] : ['', '', '']; if (r[3]) used[r[3]] = 1; return; }
      out[i] = [String(1000 + Math.floor(Math.random() * 9000)), 'u' + Utilities.getUuid().replace(/-/g, '').slice(0, 12), r[1]];
    });
    // Код можна вписати свій: порожній замінюємо новим.
    out.forEach(function (o) { if (o[1] && !String(o[0]).trim()) o[0] = String(1000 + Math.floor(Math.random() * 9000)); });
    sh.getRange(2, 3, out.length, 3).setValues(out);
  } finally { lock.releaseLock(); }
}

// ---------- для тренажерів

function roster_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ROSTER);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().filter(function (r) {
    // рядок, який саме редагують, пропускаємо, доки ID не збігається з ПІБ
    return key_(r[1]) && r[3] && key_(r[1]) === key_(r[4]);
  }).map(function (r) {
    var full = String(r[1]).replace(/\s+/g, ' ').trim();
    return { id: String(r[3]), pin: String(r[2]).trim(), cls: String(r[0]).trim(), full: full, name: full.split(' ').slice(0, 2).join(' ') };
  });
}
function gradeOf_(cls) { var m = /^\s*(\d+)/.exec(cls); return m ? m[1] : ''; }
function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function list_(d) {
  var grade = CLASS_CODES[sha_('yasna:' + String(d.code || '').toUpperCase().replace(/\s+/g, ''))];
  if (!grade || grade !== String(d.grade)) return { ok: false, err: 'code' };
  var all = roster_().filter(function (s) { return gradeOf_(s.cls) === grade; }), n = {};
  all.forEach(function (s) { var k = s.cls + '|' + key_(s.name); n[k] = (n[k] || 0) + 1; });
  // По батькові показуємо, лише коли в класі є повні тезки.
  return { ok: true, list: all.map(function (s) {
    return { id: s.id, c: s.cls, n: n[s.cls + '|' + key_(s.name)] > 1 ? s.full : s.name };
  }) };
}
function auth_(d) {
  var id = String(d.id || ''), cache = CacheService.getScriptCache(), k = 'fail_' + id.slice(0, 40);
  var s = roster_().filter(function (x) { return x.id === id; })[0];
  if (!s) return { err: 'gone' };
  var fails = Number(cache.get(k)) || 0;
  if (fails >= 8) return { err: 'lock' };
  if (!s.pin || s.pin !== String(d.pin || '').trim()) { cache.put(k, String(fails + 1), 900); return { err: 'pin' }; }
  return { s: s };
}
function find_(sh, key) {
  var n = sh.getLastRow(); if (n < 2) return 0;
  var a = sh.getRange(2, 1, n - 1, 1).getValues();
  for (var i = 0; i < a.length; i++) if (a[i][0] === key) return i + 2;
  return 0;
}
function read_(sh, row) {
  if (!row) return { rev: 0, state: null };
  var v = sh.getRange(row, 5, 1, 1 + PARTS).getValues()[0], t = '';
  for (var i = 1; i <= PARTS; i++) t += String(v[i] || '').slice(1); // перший символ «~» не дає клітинці стати формулою
  return { rev: Number(v[0]) || 0, state: t || null };
}
function doPost(e) {
  var r;
  try { r = handle_(JSON.parse(e.postData.contents)); } catch (x) { r = { ok: false, err: 'server' }; console.error(x); }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
function handle_(d) {
  if (d.a === 'list') return list_(d);
  if (d.a !== 'load' && d.a !== 'save') return { ok: false, err: 'action' };
  if (!/^[a-z0-9-]{3,40}$/.test(String(d.trainer))) return { ok: false, err: 'trainer' };
  var au = auth_(d);
  if (au.err) return { ok: false, err: au.err };
  var s = au.s, sh = saves_(), key = s.id + '|' + d.trainer;
  if (d.a === 'load') {
    var c = read_(sh, find_(sh, key));
    if (d.rev && Number(d.rev) === c.rev) c.state = null;
    return { ok: true, name: s.name, cls: s.cls, rev: c.rev, state: c.state };
  }
  var text = String(d.state || '');
  if (!text || text.length > PART * PARTS) return { ok: false, err: 'size' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var row = find_(sh, key), cur = read_(sh, row);
    // Інший пристрій зберіг раніше: віддаємо його версію, тренажер об'єднає і надішле знову.
    if (cur.rev !== (Number(d.rev) || 0)) return { ok: false, err: 'conflict', rev: cur.rev, state: cur.state };
    var parts = [];
    for (var i = 0; i < PARTS; i++) { var p = text.slice(i * PART, (i + 1) * PART); parts.push(p ? '~' + p : ''); }
    var vals = [key, s.name, s.cls, new Date(), cur.rev + 1].concat(parts);
    if (!row) row = Math.max(sh.getLastRow(), 1) + 1;
    if (sh.getMaxRows() < row) sh.insertRowsAfter(sh.getMaxRows(), row - sh.getMaxRows());
    sh.getRange(row, 1, 1, vals.length).setValues([vals]);
    SpreadsheetApp.flush();
    return { ok: true, rev: cur.rev + 1 };
  } finally { lock.releaseLock(); }
}

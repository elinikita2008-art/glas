/* ============================================================
   utils.js — вспомогательные функции: DOM, даты, строки, файлы,
   маски, CSV, тосты. Глобальный объект G (namespace приложения).
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';

  /* ---------- DOM ---------- */
  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /** Создание элемента: el('div', {class:'x', onclick:fn}, ['текст', childEl]) */
  U.el = function (tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
      else if (k.indexOf('on') === 0 && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, v);
    });
    if (children != null) (Array.isArray(children) ? children : [children]).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      n.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    });
    return n;
  };

  /** DOM-хелпер из строки HTML */
  U.fragment = function (html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content;
  };

  U.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  U.highlight = function (text, query) {
    var t = U.esc(text || '');
    var q = (query || '').trim();
    if (q.length < 2) return t;
    var re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    return t.replace(re, '<mark>$1</mark>');
  };

  /* ---------- строки / числа ---------- */
  U.plural = function (n, one, few, many) {
    n = Math.abs(Math.floor(n)) % 100;
    var d = n % 10;
    if (n > 10 && n < 20) return many;
    if (d === 1) return one;
    if (d > 1 && d < 5) return few;
    return many;
  };
  U.initials = function (fullname) {
    var p = String(fullname || '?').trim().split(/\s+/);
    return ((p[0] || '?')[0] || '?').toUpperCase() + (p[1] ? p[1][0].toUpperCase() : '');
  };
  /** "Иванов Пётр Сергеевич" -> "Иванов П. С." */
  U.shortFio = function (fullname) {
    var p = String(fullname || '').trim().split(/\s+/);
    if (p.length < 2) return fullname || '';
    return p[0] + ' ' + p[1][0] + '.' + (p[2] ? ' ' + p[2][0] + '.' : '');
  };
  /** нормализация регистра ФИО:each word capitalized */
  U.fixFio = function (s) {
    return String(s || '').trim().replace(/\s+/g, ' ').split(' ').map(function (w) {
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join(' ');
  };
  U.pad = function (n, len) { return String(n).padStart(len || 2, '0'); };
  U.numeric = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
  U.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  U.uuid = function () {
    return 'xxxxxxxxyxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); });
  };

  /* ---------- даты ---------- */
  U.today = function () { var d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  U.toISO = function (d) {
    if (!d) return '';
    var x = (typeof d === 'string') ? U.fromISO(d) : d;
    if (!x || isNaN(x.getTime())) return '';
    return x.getFullYear() + '-' + U.pad(x.getMonth() + 1) + '-' + U.pad(x.getDate());
  };
  U.fromISO = function (s) {
    if (!s) return null;
    if (s instanceof Date) return s;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  };
  U.dfmt = function (s) {
    var d = U.fromISO(s);
    if (!d) return '—';
    return U.pad(d.getDate()) + '.' + U.pad(d.getMonth() + 1) + '.' + d.getFullYear();
  };
  U.dfmtLong = function (s) {
    var MO = ['января','февраля','марта','апреля','мая','июня','июля',' августа'.trim(),'сентября','октября','ноября','декабря'];
    var d = U.fromISO(s);
    return d ? (d.getDate() + ' ' + MO[d.getMonth()] + ' ' + d.getFullYear()) + ' г.' : '—';
  };
  U.tfmt = function (ts) {
    var d = new Date(ts);
    return isNaN(d.getTime()) ? '—' : U.dfmt(d) + ' ' + U.pad(d.getHours()) + ':' + U.pad(d.getMinutes());
  };
  U.daysLeft = function (iso) {
    var d = U.fromISO(iso); if (!d) return null;
    return Math.round((d - U.today()) / 86400000);
  };
  U.diffDays = function (a, b) {
    var x = U.fromISO(a), y = U.fromISO(b);
    if (!x || !y) return null;
    return Math.round((y - x) / 86400000);
  };
  U.addDays = function (d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; };

  /* ---------- маски / валидация ---------- */
  /** то, что ввёл пользователь -> +7 (999) 123-45-67 */
  U.maskPhone = function (value, isoFirst) {
    var d = String(value || '').replace(/\D/g, '');
    if (!d) return '';
    if (d[0] === '8' || d[0] === '7') { d = '7' + d.slice(1); } else if (d.length === 10) { d = '7' + d; }
    else if (d[0] !== '7') { d = '7' + d; }
    d = d.slice(0, 11);
    var out = '+7';
    if (d.length > 1) out += ' (' + d.slice(1, 4);
    if (d.length >= 4) out += ')';
    if (d.length > 4) out += ' ' + d.slice(4, 7);
    if (d.length > 7) out += '-' + d.slice(7, 9);
    if (d.length > 9) out += '-' + d.slice(9, 11);
    return out;
  };
  U.isPhone = function (v) { return String(v || '').replace(/\D/g, '').length >= 10; };
  U.isEmail = function (v) { return /^[^\s@]+@[^\s@]+\.[a-zA-Zа-яА-Я]{2,}$/.test(String(v || '').trim()); };
  U.isFio = function (v) { return /^[\p{L}][\p{L}. -]{4,60}$/u.test((v || '').trim()); };
  /** навешивает маску телефона на input */
  U.applyPhoneMask = function (input) {
    if (!input || input.dataset.masked) return;
    input.dataset.masked = '1';
    input.setAttribute('inputmode', 'tel');
    var onInput = function () {
      var pos = input.selectionStart, before = input.value;
      input.value = U.maskPhone(before);
      if (pos !== null && pos < before.length) input.setSelectionRange(input.value.length, input.value.length);
    };
    input.addEventListener('input', onInput);
    input.addEventListener('blur', onInput);
  };

  /* ---------- хранилище-лайт ---------- */
  U.ls = {
    get: function (k, def) { try { var v = localStorage.getItem(k); return v === null ? def : JSON.parse(v); } catch (e) { return def; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  /* ---------- тосты ---------- */
  U.toast = function (msg, type, ms) {
    var box = U.$('#toasts');
    if (!box) { console.log('[toast]', msg); return; }
    var t = U.el('div', { class: 'toast t-' + (type || 'ok'), html: '<span>' + U.esc(msg) + '</span>' });
    var close = U.el('button', { 'aria-label': 'Закрыть', text: '✕', onclick: function () { t.remove(); } });
    t.appendChild(close);
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 4200);
  };

  /* ---------- файлы ---------- */
  U.download = function (filename, content, mime) {
    var blob = (content instanceof Blob) ? content : new Blob(['\ufeff' + content], { type: mime || 'text/plain;charset=utf-8' });
    var a = U.el('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  };
  U.readFile = function (file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = rej;
      r.readAsText(file, 'utf-8');
    });
  };
  U.copy = function (text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    var ta = U.el('textarea', { style: { position: 'fixed', left: '-9999px' } });
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove(); return Promise.resolve();
  };

  /* ---------- CSV ---------- */
  U.parseCSV = function (text) {
    var rows = [], row = [], val = '', q = false, i = 0, c, n = 0, prev = '';
    while (i < text.length && n < 3000000) {
      c = text[i];
      if (c === '"' && q && text[i + 1] === '"') { val += '"'; i += 2; continue; }
      if (c === '"') { q = !q; i++; continue; }
      if (!q && (c === ';' || c === ',') && prev !== '\r') { row.push(val); val = ''; i++; continue; }
      if (!q && (c === '\n' || c === '\r')) {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(val); val = '';
        if (row.some(function (x) { return x !== ''; })) rows.push(row);
        row = []; i++; continue;
      }
      val += c; prev = c; i++; n++;
    }
    if (val !== '' || row.length) { row.push(val); if (row.some(function (x) { return x !== ''; })) rows.push(row); }
    return rows;
  };
  U.toCSV = function (rows, sep) {
    sep = sep || ';';
    return rows.map(function (r) {
      return r.map(function (v) {
        var s = String(v == null ? '' : v);
        return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(sep);
    }).join('\r\n');
  };
  /** HTML-таблица, которую Excel открывает как .xls (без библиотек) */
  U.tableToXls = function (title, header, rows) {
    var h = '<meta charset="utf-8"><table border="1"><tr><th colspan="' + header.length + '">' + U.esc(title) + '</th></tr><tr>';
    h += header.map(function (x) { return '<th>' + U.esc(x) + '</th>'; }).join('') + '</tr>';
    rows.forEach(function (r) {
      h += '<tr>' + r.map(function (v) {
        var s = String(v == null ? '' : v);
        return '<td style="mso-number-format:\'\\@\'">' + U.esc(s) + '</td>';
      }).join('') + '</tr>';
    });
    return h + '</table>';
  };

  /* ---------- прочее ---------- */
  U.debounce = function (fn, ms) {
    var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms || 250); };
  };
  U.throttle = function (fn, ms) {
    var last = 0; return function () { var now = Date.now(); if (now - last > ms) { last = now; fn.apply(this, arguments); } };
  };
  U.rank = function (a) { return a <= 3 ? 'critical' : a <= 7 ? 'high' : a <= 14 ? 'normal' : 'low'; };
  U.hashStr = function (s) {
    var h = 0; s = String(s);
    for (var i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
    return h;
  };
  U.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
})(window.G);

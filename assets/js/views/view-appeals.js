/* ============================================================
   views/view-appeals.js — реестр обращений: автофильтры, поиск,
   сортировка, массовые операции, выгрузка (CSV/Excel/XML), печать.
   URL-параметры сохраняются: #/appeals?status=overdue&dept=zkh
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  U.Views = U.Views || {};
  var F = { q: '', status: 'all', cat: '', dept: '', pr: '', ch: '', from: '', to: '', mine: false, sort: 'deadline', dir: 1, page: 1, per: 25 };
  var sel = {};

  U.Views.appeals = function (param, query) {
    if (query) {
      if (query.status) F.status = query.status;
      if (query.q !== undefined) F.q = query.q;
      if (query.dept) F.dept = query.dept;
      if (query.cat) F.cat = query.cat;
    }
    var wrap = U.el('div');
    wrap.innerHTML = head() + filters() + toolbar() + '<div id="tbl-host"></div>' + pager();
    bind(wrap);
    paint(wrap);
    return wrap;
  };

  function head() {
    return '<div class="page-head"><div><h1>Реестр обращений</h1>' +
      '<div class="page-sub">' + U.Model.appeals().length + ' записей · ' + U.esc(U.Store.engine) + ' · фильтрация и сортировка без перезагрузки</div></div>' +
      '<div class="row no-print"><a class="btn btn-sm btn-primary" href="#/new">+ Принять обращение</a></div></div>';
  }

  function filters() {
    var D = U.DICT;
    return '<div class="card pad-0" style="padding:12px;margin-bottom:12px"><div class="filters">' +
      '<input id="fq" placeholder="Поиск по тексту, №, ФИО, адресу" value="' + U.esc(F.q) + '" style="flex:1 1 240px">' +
      '<select id="fstatus">' + ['all', 'new', 'in_work', 'extended', 'answered', 'closed', 'rejected', 'overdue', 'soon', 'collective']
        .map(function (k) {
          var n = { all: 'Все статусы', overdue: 'Просроченные', soon: 'На грани (≤3 дн.)', collective: 'Коллективные' }[k] || U.Model.statusName(k);
          return '<option value="' + k + '"' + (F.status === k ? ' selected' : '') + '>' + n + '</option>';
        }).join('') + '</select>' +
      '<select id="fcat"><option value="">Все темы</option>' + D.CATEGORIES.map(function (c) {
        return '<option value="' + c.id + '"' + (F.cat === c.id ? ' selected' : '') + '>' + U.esc(c.name) + '</option>'; }).join('') + '</select>' +
      '<select id="fdept"><option value="">Все исполнители</option>' + D.DEPARTMENTS.map(function (d) {
        return '<option value="' + d.id + '"' + (F.dept === d.id ? ' selected' : '') + '>' + U.esc(d.name) + '</option>'; }).join('') + '</select>' +
      '<select id="fpr"><option value="">Любой приоритет</option>' + ['Критический', 'Высокий', 'Обычный', 'Низкий'].map(function (p) {
        return '<option' + (F.pr === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select>' +
      '<input type="date" id="ffrom" value="' + F.from + '" title="Дата приёма с"> ' +
      '<input type="date" id="fto" value="' + F.to + '" title="Дата приёма по">' +
      '<label class="switch no-print"><input type="checkbox" id="fmine"' + (F.mine ? ' checked' : '') + '>только мой отдел</label>' +
      '<button class="btn btn-sm btn-ghost" id="freset">Сброс</button>' +
      '</div><div id="fstat" class="tiny muted"></div></div>';
  }

  function toolbar() {
    return '<div class="row between no-print" style="margin-bottom:10px">' +
      '<div class="row"><b id="sel-count" class="tiny muted">ничего не выбрано</b>' +
      '<button class="btn btn-sm" data-mass="in_work" disabled>→ В работу</button>' +
      '<button class="btn btn-sm" data-mass="answered" disabled>→ Ответ направлен</button>' +
      '<button class="btn btn-sm" data-mass="extend" disabled>Продлить срок</button>' +
      '<button class="btn btn-sm" data-mass="reroute" disabled>Перенаправить…</button>' +
      '<button class="btn btn-sm" data-mass="merge" disabled>Объединить в коллективное</button></div>' +
      '<div class="row"><button class="btn btn-sm" id="btn-print">Печать реестра</button>' +
      '<button class="btn btn-sm" id="btn-csv">CSV</button>' +
      '<button class="btn btn-sm" id="btn-xls">Excel</button>' +
      '<button class="btn btn-sm" id="btn-xml">XML</button></div></div>';
  }

  function pager() { return '<div class="row between" id="pager-row" style="margin-top:12px"></div>'; }

  /* ---------- выборка ---------- */
  function filtered() {
    var q = F.q.trim().toLowerCase();
    var words = q.split(/\s+/).filter(Boolean);
    var list = U.Model.appeals().filter(function (a) {
      if (F.status === 'overdue') { if (!a.overdueDays) return false; }
      else if (F.status === 'soon') { var s = U.SLA.state(a); if (s.key !== 'soon' && s.key !== 'today') return false; }
      else if (F.status === 'collective') { if (!(a.groupSize > 2)) return false; }
      else if (F.status !== 'all' && a.status !== F.status) return false;
      if (F.cat && a.category !== F.cat) return false;
      if (F.dept && a.dept !== F.dept) return false;
      if (F.pr && a.priority !== F.pr) return false;
      if (F.ch && a.channel !== F.ch) return false;
      if (F.from && String(a.incomingDate) < F.from) return false;
      if (F.to && String(a.incomingDate) > F.to) return false;
      if (F.mine && U.Auth.session && a.dept !== U.Auth.session.dept) return false;
      if (words.length) {
        var hay = [a.regNo, a.text, a.fullName, a.address, a.phone, a.email, U.Model.category(a.category).name, U.Model.department(a.dept).name, a.digest].join(' ').toLowerCase();
        for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) < 0) return false;
      }
      return true;
    });
    var key = F.sort, dir = F.dir;
    list.sort(function (a, b) {
      var va, vb;
      if (key === 'priority') { var m = { 'Критический': 4, 'Высокий': 3, 'Обычный': 2, 'Низкий': 1 }; va = m[a.priority] || 0; vb = m[b.priority] || 0; }
      else if (key === 'risk') { va = (a.overdueDays * 10) + (a.priorityScore || 0); vb = (b.overdueDays * 10) + (b.priorityScore || 0); }
      else if (key === 'category') { va = U.Model.category(a.category).name; vb = U.Model.category(b.category).name; }
      else if (key === 'dept') { va = U.Model.department(a.dept).name; vb = U.Model.department(b.dept).name; }
      else if (key === 'status') { va = a.statusOrder; vb = b.statusOrder; }
      else { va = a[key] || ''; vb = b[key] || ''; }
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return 0;
    });
    return list;
  }

  /* ---------- отрисовка таблицы ---------- */
  function paint(wrap) {
    var all = filtered();
    var pages = Math.max(1, Math.ceil(all.length / F.per));
    if (F.page > pages) F.page = pages;
    var page = all.slice((F.page - 1) * F.per, F.page * F.per);
    var host = wrap.querySelector('#tbl-host');
    if (!all.length) {
      host.innerHTML = '<div class="card">' + U.UI.empty('🔍', 'Ничего не найдено', 'Измените фильтры или очистите поиск',
        '<button class="btn btn-sm btn-primary" id="empty-reset">Сбросить фильтры</button>') + '</div>';
      host.querySelector('#empty-reset').addEventListener('click', function () { reset(); paint(wrap); });
    } else {
      host.innerHTML = table(page);
      bindTable(host, wrap);
    }
    wrap.querySelector('#fstat').innerHTML = statLine(all);
    bindPager(wrap, all.length, pages);
    updateSelBar(wrap);
  }

  function statLine(list) {
    var over = list.filter(function (a) { return a.overdueDays > 0; }).length;
    var crit = list.filter(function (a) { return a.priority === 'Критический' && !a.terminal; }).length;
    var coll = list.filter(function (a) { return a.groupSize > 2; }).length;
    var conf = list.length ? Math.round(list.reduce(function (s, a) { return s + (a.confidence || 0); }, 0) / list.length * 100) : 0;
    return 'Найдено: <b>' + list.length + '</b> · просрочено <b style="color:var(--danger)">' + over + '</b> · критичных <b>' + crit + '</b> · коллективных <b>' + coll +
      '</b> · средняя уверенность классификатора <b>' + conf + '%</b>';
  }

  function table(rows) {
    var cols = [
      { k: 'regNo', t: 'Номер / заявитель' }, { k: 'incomingDate', t: 'Приём' }, { k: 'category', t: 'Тема (авто)' },
      { k: 'dept', t: 'Исполнитель' }, { k: 'priority', t: 'Приоритет' }, { k: 'deadline', t: 'Срок' },
      { k: 'status', t: 'Статус' }, { k: '', t: '' }
    ];
    return '<div class="table-wrap"><table class="tbl"><thead><tr><th class="no-sort" style="width:30px"><input type="checkbox" id="chk-all"></th>' +
      cols.map(function (c) {
        return '<th data-sort="' + c.k + '"' + (F.sort === c.k ? ' class="sorted"' : '') + '>' + c.t + (F.sort === c.k ? (F.dir > 0 ? ' ↑' : ' ↓') : '') + '</th>';
      }).join('') + '</tr></thead><tbody>' +
      rows.map(function (a) {
        var s = U.SLA.state(a);
        var cls = a.overdueDays ? 'is-overdue' : (s.key === 'soon' || s.key === 'today') ? 'is-soon' : '';
        return '<tr class="' + cls + '" data-id="' + a.id + '">' +
          '<td><input type="checkbox" class="rowchk" data-id="' + a.id + '"' + (sel[a.id] ? ' checked' : '') + '></td>' +
          '<td><a href="#" data-open="' + a.id + '"><b class="mono">' + U.highlight(a.regNo, F.q) + '</b></a><br>' +
          '<span class="tiny muted">' + U.esc(U.shortFio(a.fullName) || 'анонимно') + ' · ' + U.Reply.channelName(a.channel).toUpperCase().slice(0, 6) + '</span>' +
          (a.groupSize > 2 ? ' <span class="badge badge-auto" title="похожих обращений: ' + a.groupSize + '">коллекц. ×' + a.groupSize + '</span>' : '') + '</td>' +
          '<td class="num">' + U.dfmt(a.incomingDate) + '</td>' +
          '<td>' + U.esc(U.Model.category(a.category).name) +
            '<br><span class="tiny muted">' + Math.round((a.confidence || 0) * 100) + '% · ' + U.esc((a.keywords || []).slice(0, 3).join(', ')) + '</span></td>' +
          '<td class="tiny">' + U.esc(short(U.Model.department(a.dept).name)) + '</td>' +
          '<td>' + U.UI.prBadge(a.priority) + '</td>' +
          '<td><div class="row" style="gap:8px">' + U.UI.countdown(a) + '<span class="tiny nowrap">' + U.dfmt(a.deadline) +
            (a.overdueDays ? '<br><span style="color:var(--danger)">просрочен +' + a.overdueDays + '</span>' : (s.key === 'soon' ? '<br><span style="color:var(--warn)">близко</span>' : '')) + '</span></div></td>' +
          '<td>' + U.UI.statusBadge(a.status) + '</td>' +
          '<td class="right nowrap no-print"><button class="btn btn-xs" data-open="' + a.id + '">Открыть</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    function short(n) { return n.replace(/^Отдел /, '').replace(/^ГБУЗ /, '').replace(/^ОМВД России /, 'ОМВД '); }
  }

  function bindTable(host, wrap) {
    U.$$('th[data-sort]', host).forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (!k) return;
        if (F.sort === k) F.dir = -F.dir; else { F.sort = k; F.dir = 1; }
        paint(wrap);
      });
    });
    U.$('[data-open]', host) && null;
    U.$$('[data-open]', host).forEach(function (el) {
      el.addEventListener('click', function (e) { e.preventDefault(); U.App.openAppealDrawer(el.getAttribute('data-open')); });
    });
    host.querySelector('#chk-all').addEventListener('change', function (e) {
      U.$$('.rowchk', host).forEach(function (c) { c.checked = e.target.checked; sel[c.getAttribute('data-id')] = e.target.checked; });
      updateSelBar(wrap);
    });
    U.$$('.rowchk', host).forEach(function (c) {
      c.addEventListener('change', function () { sel[c.getAttribute('data-id')] = c.checked; updateSelBar(wrap); });
    });
  }

  function updateSelBar(wrap) {
    var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
    wrap.querySelector('#sel-count').textContent = ids.length ? 'выбрано: ' + ids.length : 'ничего не выбрано';
    U.$$('[data-mass]', wrap).forEach(function (b) { b.disabled = ids.length === 0; });
  }
  function selectedList() {
    return Object.keys(sel).filter(function (k) { return sel[k]; }).map(U.Model.byId).filter(Boolean);
  }

  /* ---------- привязка фильтров ---------- */
  function bind(wrap) {
    var live = U.debounce(function () { F.page = 1; paint(wrap); }, 260);
    wrap.querySelector('#fq').addEventListener('input', function (e) { F.q = e.target.value; live(); });
    [['#fstatus', 'status'], ['#fcat', 'cat'], ['#fdept', 'dept'], ['#fpr', 'pr'], ['#ffrom', 'from'], ['#fto', 'to']].forEach(function (p) {
      var el = wrap.querySelector(p[0]);
      if (el) el.addEventListener('change', function () { F[p[1]] = el.value; F.page = 1; paint(wrap); });
    });
    wrap.querySelector('#fmine').addEventListener('change', function (e) {
      F.mine = e.target.checked; if (F.mine && !U.Auth.session) { U.Auth.loginForm(); F.mine = false; e.target.checked = false; }
      paint(wrap);
    });
    wrap.querySelector('#freset').addEventListener('click', function () { reset(); location.hash = '#/appeals'; U.App.render(); });
    U.$$('[data-mass]', wrap).forEach(function (b) { b.addEventListener('click', function () { mass(b.getAttribute('data-mass'), wrap); }); });
    wrap.querySelector('#btn-print').addEventListener('click', function () { printReg(filtered()); });
    wrap.querySelector('#btn-csv').addEventListener('click', function () { dump('csv', wrap); });
    wrap.querySelector('#btn-xls').addEventListener('click', function () { dump('xls', wrap); });
    wrap.querySelector('#btn-xml').addEventListener('click', function () { dump('xml', wrap); });
  }
  function reset() {
    F = { q: '', status: 'all', cat: '', dept: '', pr: '', ch: '', from: '', to: '', mine: false, sort: 'deadline', dir: 1, page: 1, per: F.per };
    sel = {};
  }
  function bindPager(wrap, n, pages) {
    var row = wrap.querySelector('#pager-row');
    if (!row) return;
    row.innerHTML = '<span class="tiny muted">стр. ' + F.page + ' из ' + pages + ' · по ' + F.per + '</span>' +
      '<div class="row"><button class="btn btn-sm" id="pg-prev"' + (F.page <= 1 ? ' disabled' : '') + '>← раньше</button>' +
      '<button class="btn btn-sm" id="pg-next"' + (F.page >= pages ? ' disabled' : '') + '>позже →</button></div>';
    row.querySelector('#pg-prev').addEventListener('click', function () { F.page--; paint(wrap); });
    row.querySelector('#pg-next').addEventListener('click', function () { F.page++; paint(wrap); });
  }

  /* ---------- массовые операции ---------- */
  function mass(kind, wrap) {
    var list = selectedList();
    if (!list.length) return;
    var actor = U.Auth.session;
    if (kind === 'in_work') {
      list.forEach(function (a) {
        U.Model.update(a.id, { status: 'in_work', startedDate: a.startedDate || U.toISO(U.today()) }, actor, true);
        U.Model.pushEvent(a, 'Статус', 'Массовая операция: взято в работу', actor);
        U.Model.log('mass_in_work', a.id, 'Взято в работу: ' + a.regNo, actor);
      });
      U.UI.toast('Обновлено записей: ' + list.length, 'ok');
    } else if (kind === 'answered') {
      list.forEach(function (a) {
        U.Model.update(a.id, { status: 'answered', answerDate: U.toISO(U.today()) }, actor, true);
        U.Model.pushEvent(a, 'Ответ', 'Массовое отметка: ответ направлен', actor);
        U.Enrich.appeal(a, { log: false });
      });
      U.UI.toast('Ответ направлен по ' + list.length + ' обращениям', 'ok');
    } else if (kind === 'extend') {
      U.UI.confirm('Продлить срок', 'Продлить на 30 дней (ч. 12 ст. 12 № 59-ФЗ) для ' + list.length + ' обращений? Заявители будут уведомлены шаблонным письмом.', function () {
        list.forEach(function (a) {
          var e = U.SLA.extend(a, 30);
          U.Model.update(a.id, { status: 'extended', deadline: e.deadline, deadlineManual: true, extendedCount: (a.extendedCount || 0) + 1 }, actor, true);
          U.Model.pushEvent(a, 'Продление', 'Срок продлён до ' + U.dfmt(e.deadline) + ' — сформировано уведомление заявителю', actor);
        });
        U.UI.toast('Сроки продлены: ' + list.length, 'ok');
        paint(wrap);
      }, 'Продлить');
      return;
    } else if (kind === 'reroute') {
      U.UI.modal({
        title: 'Перенаправить ' + list.length + ' обращений',
        content: U.UI.field('Новый исполнитель', U.UI.select('dept', U.DICT.DEPARTMENTS, 'zkh')) +
          '<label class="field"><span>Комментарий в журнал</span><input name="cm" placeholder="в каких случаях перенаправляем"></label>',
        buttons: [{ label: 'Отмена', class: 'btn-ghost' }, { label: 'Перенаправить', class: 'btn-primary', onClick: function (body) {
          var d = body.querySelector('[name=dept]').value, cm = body.querySelector('[name=cm]').value;
          list.forEach(function (a) {
            U.Model.update(a.id, { dept: d, deptManual: true }, actor, true);
            U.Model.pushEvent(a, 'Маршрутизация', 'Передано в ' + U.Model.department(d).name + (cm ? ' — ' + cm : ''), actor);
            U.Model.log('reroute', a.id, a.regNo + ' → ' + U.Model.department(d).name, actor);
          });
          U.UI.toast('Перенаправлено: ' + list.length, 'ok');
          paint(wrap);
        } }]
      });
      return;
    } else if (kind === 'merge') {
      list.forEach(function (a) {
        U.Model.update(a.id, { status: 'duplicate', countedIn: list[0].regNo }, actor, true);
        U.Model.pushEvent(a, 'Группировка', 'Объединено с обращением ' + list[0].regNo, actor);
      });
      U.Model.update(list[0].id, { collective: true, groupSize: list.length, priority: 'Высокий' }, actor, true);
      U.UI.toast('Создана группа из ' + list.length + ' обращений, головное: ' + list[0].regNo, 'ok');
    }
    sel = {};
    U.Model.save();
    paint(wrap);
  }

  /* ---------- выгрузки ---------- */
  function dump(fmt, wrap) {
    var list = filtered();
    if (!list.length) { U.UI.toast('Нет данных для выгрузки', 'warn'); return; }
    var name = 'obrasheniya_' + U.toISO(U.today()).replace(/-/g, '');
    if (fmt === 'csv') {
      U.download(name + '.csv', U.toCSV(csvRows(list)), 'text/csv;charset=utf-8');
    } else if (fmt === 'xls') {
      U.download(name + '.xls', U.tableToXls('Реестр обращений (' + list.length + ')', csvRows(list)[0], csvRows(list).slice(1)), 'application/vnd.ms-excel');
    } else {
      U.download(name + '.xml', xml(list), 'application/xml');
    }
    U.Model.log('export', null, 'Экспорт реестра в ' + fmt.toUpperCase() + ' — ' + list.length + ' записей', U.Auth.session);
    U.UI.toast('Выгружено ' + list.length + ' записей (' + fmt + ')', 'ok');
    U.App.render();
  }
  function csvRows(list) {
    return [['Рег_номер', 'Дата_приёма', 'Заявитель', 'Тип', 'Тема', 'Ключевые_слова', 'Исполнитель', 'Приоритет', 'Статус', 'Срок_ответа', 'Просрочка_дней', 'Группа', 'Тон', 'Текст']]
      .concat(list.map(function (a) {
        return [a.regNo, a.incomingDate, a.fullName || 'анонимно', a.personType === 'legal' ? 'юрлицо' : (a.collective ? 'коллективное' : 'физлицо'),
          U.Model.category(a.category).name, (a.keywords || []).join(' '), U.Model.department(a.dept).name, a.priority, U.Model.statusName(a.status),
          a.deadline, a.overdueDays || 0, a.groupSize > 1 ? a.groupSize : 1, a.tone ? a.tone.name : '', (a.text || '').replace(/\s+/g, ' ').slice(0, 400)];
      }));
  }
  function xml(list) {
    var esc = U.esc;
    return '<?xml version="1.0" encoding="UTF-8"?>\n<obrasheniya org="' + esc(U.Model.state.settings.org) + '" export="' + new Date().toISOString() + '" total="' + U.numeric(list.length) + '">\n' +
      list.map(function (a) {
        return '  <obrashenie reg="' + esc(a.regNo) + '" data="' + esc(a.incomingDate) + '" deadline="' + esc(a.deadline) + '" status="' + esc(a.status) +
          '" category="' + esc(a.category) + '" dept="' + esc(a.dept) + '" priority="' + esc(a.priority) + '">\n' +
          '    <avtor>' + esc(a.fullName || '') + '</avtor><adres>' + esc(a.address || '') + '</adres>' +
          '<kontakty>' + esc([a.phone, a.email].filter(Boolean).join('; ')) + '</kontakty>' +
          '<tema>' + esc(U.Model.category(a.category).name) + '</tema><kratkoe_soderzhanie>' + esc(a.digest || '') + '</kratkoe_soderzhanie>' +
          '<tekst>' + esc(a.text || '') + '</tekst>\n  </obrashenie>';
      }).join('\n') + '\n</obrasheniya>';
  }
  function printReg(list) {
    var w = window.open('', '_blank', 'width=900,height=1000');
    if (!w) { U.UI.toast('Разрешите всплывающие окна для печати', 'warn'); return; }
    w.document.write('<html><head><meta charset="utf-8"><title>Реестр обращений</title>' +
      '<style>body{font:11pt/1.45 "Times New Roman",serif;padding:16px}h4{text-align:center}table{border-collapse:collapse;width:100%;font-size:9.5pt}td,th{border:1px solid #333;padding:3px}</style></head><body>' +
      U.Reply.registryHtml(list) + '</body></html>');
    w.document.close();
    setTimeout(function () { w.print(); }, 300);
  }
})(window.G);

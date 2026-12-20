/* ============================================================
   views/view-reports.js — аналитика и отчёты.
   Отдельная «гордость» модуля — автоматическая текстовая
   аналитическая записка: система сама формулирует выводы
   и предложения на основе подсчётов (NLG по шаблонам).
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  U.Views = U.Views || {};
  var P = { from: '', to: '' };

  U.Views.reports = function () {
    var wrap = U.el('div');
    var list = inPeriod();
    wrap.innerHTML =
      '<div class="page-head"><div><h1>Аналитика и отчёты</h1>' +
      '<div class="page-sub">' + list.length + ' обращений в выбранном периоде · всё считается автоматически</div></div>' +
        '<div class="row no-print"><input type="date" id="r-from" value="' + P.from + '"><span class="tiny muted">по</span>' +
      '<input type="date" id="r-to" value="' + P.to + '">' +
      '<button class="btn btn-sm" id="r-full">Весь период</button></div></div>' +
      kpis(list) +
      '<div class="cols2">' + dyn(list) + cats(list) + '</div>' +
      '<div class="cols2">' + statusesBlock(list) + deptsBlock(list) + '</div>' +
      '<div class="cols2">' + prioBlock(list) + geoBlock(list) + '</div>' +
      activityBlock(list) + speedBlock(list) + noteBlock(list);

    var onf = function (sel2, ev2, fn2) { var n = wrap.querySelector(sel2); if (n) n.addEventListener(ev2, fn2); };
    onf('#r-from', 'change', function (e) { P.from = e.target.value; U.App.render(); });
    if (0) wrap.querySelector('#r-from').addEventListener('change', function (e) { P.from = e.target.value; U.App.render(); });
    wrap.querySelector('#r-to').addEventListener('change', function (e) { P.to = e.target.value; U.App.render(); });
    wrap.querySelector('#r-full').addEventListener('click', function () { P.from = ''; P.to = ''; U.App.render(); });
    wrap.querySelector('#btn-note-doc').addEventListener('click', function () {
      var txt = analyticNote(list);
      var per = (P.from ? U.dfmt(P.from) : 'начала года') + ' — ' + (P.to ? U.dfmt(P.to) : U.dfmt(U.today()));
      U.Reply.downloadDoc('Analiticheskaya_zapiska',
        '<h4>АНАЛИТИЧЕСКАЯ ЗАПИСКА<br>по обращениям граждан за период ' + U.esc(per) + '</h4>' +
        txt.split('\n').map(function (x) { return x ? '<p>' + U.esc(x) + '</p>' : '<p><br></p>'; }).join(''));
      U.UI.toast('Записка выгружена в .doc', 'ok');
    });
    wrap.querySelector('#btn-note-copy').addEventListener('click', function () { U.copy(analyticNote(list)).then(function () { U.UI.toast('Записка скопирована', 'ok'); }); });
    wrap.querySelector('#btn-soc-xls').addEventListener('click', function () { socXls(list); });
    return wrap;
  };

  function inPeriod() {
    return U.Model.appeals().filter(function (a) {
      if (P.from && String(a.incomingDate) < P.from) return false;
      if (P.to && String(a.incomingDate) > P.to) return false;
      return true;
    });
  }

  function kpis(list) {
    var st = stats(list);
    return '<div class="cols4">' +
      kpi('Обращений', list.length, st.perMonth ? Math.round(st.perMonth * 10) / 10 + '/мес.' : '') +
      kpi('Исполнено', st.closed, Math.round(st.closed / Math.max(1, list.length) * 100) + '% реестра', 'ok') +
      kpi('Просрочка', st.over, 'дисциплина ' + Math.round((1 - st.over / Math.max(1, list.length)) * 100) + '%', 'danger') +
      kpi('Средний ответ', (st.avgDays || '—'), st.avgDays ? Math.round(30 - st.avgDays) + ' дн. запаса до предельного' : 'нужны закрытые', 'warn') +
      '</div>';
    function kpi(l, v, n, tone) { return '<div class="card kpi k-' + (tone || '') + '"><div class="k-label">' + l + '</div><div class="k-value">' + v + '</div><div class="k-note">' + n + '</div></div>'; }
  }

  function stats(list) {
    var months = {}, closed = 0, over = 0, sum = 0, n = 0;
    list.forEach(function (a) {
      var k = String(a.incomingDate || '').slice(0, 7);
      if (k) { months[k] = (months[k] || 0) + 1; }
      if (a.closedDate) { closed++; if (!a.overdueDays) { var d = Math.abs(U.diffDays(a.incomingDate, a.closedDate) || 0); if (d > 0 && d < 400) { sum += d; n++; } } }
      if (a.overdueDays) over++;
    });
    var mk = Object.keys(months).length || 1;
    return { months: months, closed: closed, over: over, avgDays: n ? Math.round(sum / n * 10) / 10 : null, perMonth: list.length / mk };
  }

  function dyn(list) {
    var s = stats(list);
    var arr = Object.keys(s.months).sort().map(function (k) {
      var p = k.split('-');
      return { label: ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'][+p[1] - 1] + ' ' + p[0].slice(2), value: s.months[k] };
    });
    return '<div class="card"><div class="card-head"><h3>Динамика и прогноз</h3>' + U.UI.autoTag('линейный тренд') + '</div>' +
      (arr.length ? U.Chart.line(arr, { height: 220 }) : empty()) +
      (arr.length > 1 ? '<p class="tiny muted">Прогноз на следующий месяц (простое сглаживание): <b>' + forecast(arr) + ' обращений</b>. ' +
        forecastTrend(arr) + '</p>' : '') + '</div>';
  }
  function forecast(arr) {
    var n = Math.min(6, arr.length), sum = 0;
    for (var i = arr.length - n; i < arr.length; i++) sum += arr[i].value;
    return Math.round(sum / n);
  }
  function forecastTrend(arr) {
    var last = arr[arr.length - 1].value, prev = arr.length > 1 ? arr[arr.length - 2].value : last;
    if (!prev) return '';
    var d = Math.round((last - prev) / prev * 100);
    if (d > 8) return 'Отмечается рост обращения: +' + d + '% к прошлому месяцу.';
    if (d < -8) return 'Поступление снизилось на ' + Math.abs(d) + '%.';
    return 'Поток стабилен (' + d + '% к прошлому месяцу).';
  }

  function cats(list) {
    var m = {};
    list.forEach(function (a) { m[a.category] = (m[a.category] || 0) + 1; });
    var arr = Object.keys(m).map(function (k) { return { label: U.Model.category(k).name, value: m[k] }; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 10);
    return '<div class="card"><div class="card-head"><h3>Темы (классификатор)</h3></div>' +
      (arr.length ? U.Chart.bar(arr, { height: 210, width: 620 }) : empty()) + '</div>';
  }
  function statusesBlock(list) {
    var arr = U.DICT.STATUSES.map(function (s) { return { label: s.name, value: list.filter(function (a) { return a.status === s.id; }).length }; }).filter(function (x) { return x.value > 0; });
    return '<div class="card"><div class="card-head"><h3>Стадия обработки</h3></div>' + (arr.length ? U.Chart.donut(arr, { height: 230 }) : empty()) + '</div>';
  }
  function deptsBlock(list) {
    var m = {};
    list.forEach(function (a) { m[a.dept] = (m[a.dept] || 0) + 1; });
    var arr = Object.keys(m).map(function (k) {
      var sc = U.SLA.deptScore(k) || { score: 0, bad: 0, total: m[k] };
      return { label: U.Model.department(k).name, value: m[k], text: sc.score + '%', color: sc.score > 80 ? '#0f9d76' : sc.score > 60 ? '#c47f17' : '#c0392b' };
    }).sort(function (a, b) { return b.value - a.value; });
    return '<div class="card"><div class="card-head"><h3>Нагрузка подразделений</h3><span class="tiny muted">индекс справа</span></div>' +
      (arr.length ? U.Chart.hbar(arr, { labelWidth: 180 }) : empty()) + '</div>';
  }
  function prioBlock(list) {
    var m = {};
    list.forEach(function (a) { m[a.priority] = (m[a.priority] || 0) + 1; });
    var arr = ['Критический', 'Высокий', 'Обычный', 'Низкий'].map(function (p, i) {
      return { label: p, value: m[p] || 0, color: ['#c0392b', '#c47f17', '#0f5a80', '#8298a8'][i] };
    });
    return '<div class="card"><div class="card-head"><h3>Распределение приоритетов</h3>' + U.UI.autoTag('по сигналам риска') + '</div>' +
      U.Chart.bar(arr, { height: 200 }) + '<p class="tiny muted">Критический' + (m['Критический'] ? ' — ' + m['Критический'] : ' — 0') +
      ' обращений требуют доклада руководству в течение ' + U.DICT.SLA_FAST['Критический'] + ' дней.</p></div>';
  }
  function geoBlock(list) {
    var m = {};
    list.forEach(function (a) { var k = a.settlement || 'без адреса'; m[k] = (m[k] || 0) + 1; });
    var arr = Object.keys(m).map(function (k) { return { label: k, value: m[k] }; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 8);
    return '<div class="card"><div class="card-head"><h3>География обращений</h3><span class="tiny muted">населённый пункт определён из текста</span></div>' +
      (arr.length ? U.Chart.hbar(arr, { labelWidth: 160 }) : empty()) + '</div>';
  }
  function activityBlock(list) {
    var cells = [];
    var start = U.addDays(U.today(), -90);
    for (var i = 0; i < 91; i++) {
      var d = U.addDays(start, i), iso = U.toISO(d);
      var v = list.filter(function (a) { return a.incomingDate === iso; }).length;
      cells.push({ value: v, label: U.dfmt(iso) });
    }
    return '<div class="card"><div class="card-head"><h3>Активность за 90 дней</h3><span class="tiny muted">каждая клетка — день</span></div>' +
      '<div style="overflow:auto">' + U.Chart.heat(cells, { cols: 14, cell: 18 }) + '</div>' +
      '<div class="legend"><span><i style="background:rgba(15,157,118,.15)"></i>мало</span><span><i style="background:rgba(15,157,118,.95)"></i>много</span>' +
      '<span class="muted">Всплеск = возможны аварийная ситуация или коллективная жалоба</span></div></div>';
  }
  function speedBlock(list) {
    var byCat = {};
    list.forEach(function (a) {
      if (!a.closedDate) return;
      var d = Math.abs(U.diffDays(a.incomingDate, a.closedDate) || 0);
      if (d <= 0 || d > 400) return;
      (byCat[a.category] = byCat[a.category] || []).push(d);
    });
    var arr = Object.keys(byCat).map(function (k) {
      var v = byCat[k];
      return { label: U.Model.category(k).name, value: Math.round(v.reduce(function (s, x) { return s + x; }, 0) / v.length) };
    }).sort(function (a, b) { return b.value - a.value; }).slice(0, 8);
    return '<div class="card"><div class="card-head"><h3>Скорость ответа по темам, средний срок (дней)</h3>' + U.UI.autoTag('считается по закрытым') + '</div>' +
      (arr.length ? U.Chart.bar(arr.map(function (x) { return { label: x.label, value: x.value, color: x.value > 25 ? '#c0392b' : x.value > 15 ? '#c47f17' : '#0f9d76' }; }), { height: 200 }) : empty()) + '</div>';
  }

  /* ---------- автоматическая аналитическая записка ---------- */
  function analyticNote(list) {
    var s = stats(list), st = U.Model.state.settings;
    var byCat = count(list, 'category'), byDept = count(list, 'dept'), over = list.filter(function (a) { return a.overdueDays; });
    var top = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).slice(0, 3);
    var hot = U.Sim.hotspots(3);
    var coll = list.filter(function (a) { return a.groupSize > 2; });
    var crit = list.filter(function (a) { return a.priority === 'Критический'; });
    var L = [];
    var share = top.length ? Math.round(top.reduce(function (x, k) { return x + byCat[k]; }, 0) / Math.max(1, list.length) * 100) : 0;
    L.push('1. Всего за период зарегистрировано ' + list.length + ' обращений граждан, в среднем ' + Math.round(s.perMonth * 10) / 10 + ' в месяц.');
    if (s.avgDays !== null) L.push('2. Средний фактический срок ответа — ' + s.avgDays + ' календарных дней при предельных ' + st.slaDays + ' (ч. 1 ст. 12 № 59-ФЗ). Запас времени составляет ' + Math.round((1 - s.avgDays / st.slaDays) * 100) + '%.');
    L.push('3. Наиболее проблемные вопросы: ' + (top.map(function (k) { return U.Model.category(k).name + ' (' + byCat[k] + ')'; }).join(', ') || 'не выявлены') + '. На три темы приходится ' + share + '% всех обращений.');
    L.push('4. Просроченных ответов — ' + over.length + (over.length ? ' (' + Math.round(over.length / Math.max(1, list.length) * 100) + '% реестра). Наибольшая просрочка по подразделениям: ' + overDepts(over) : '. Исполнительская дисциплина в пределах нормы.') + '.');
    L.push('5. Выявлено ' + coll.length + ' коллективных обращений, из них объединено в группы по признаку сходства текста — ' + groupsCount() + '. Наибольшая повторяемость: ' +
      (hot.length ? hot.map(function (h) { return h.place + ' (' + U.Model.category(h.category).name + ', ' + h.n + ' сигнала)'; }).join('; ') : 'кластеров не обнаружено') + '.');
    L.push('6. Критический приоритет автоматически присвоен ' + crit.length + ' обращениям (сигналы угрозы жизни, аварийности, длительного неисполнения). Рекомендуется доложить на оперативном совещании ' + (crit.length ? 'по каждому' : '— оснований для доклада нет') + '.');
    L.push('ПРЕДЛОЖЕНИЯ (сформированы системой):');
    if (top[0]) { L.push('• по теме «' + U.Model.category(top[0]).name + '» рассмотреть выделение отдельной статьи расходов и закрепить ответственного заместителя главы — тема лидирует ' + byCat[top[0]] + ' обращений.'); }
    if (over.length) { L.push('• по просроченным ответам ' + over.slice(0, 3).map(function (a) { return a.regNo + ' (' + U.Model.department(a.dept).name + ')'; }).join(', ') + ' — провести служебную проверку и установить сроки до ' + U.dfmt(U.toISO(U.SLA.addWorkingDays(U.today(), 5))) + '.'); }
    if (hot.length && hot[0].n > 1) { L.push('• по «горячей точке» ' + hot[0].place + ' (тема: ' + U.Model.category(hot[0].category).name + ') подготовить системное решение вместо ответов на единичные сигналы.'); }
    L.push('• продолжить практику автоматической классификации и расчёта сроков: ручной труд при регистрации сокращён, контроль сроков не требует ручного ведения журнала.');
    return L.join('\n');
  }
  function count(list, key) {
    var m = {};
    list.forEach(function (a) { m[a[key]] = (m[a[key]] || 0) + 1; });
    return m;
  }
  function overDepts(over) {
    var m = count(over, 'dept');
    return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 2).map(function (k) { return U.Model.department(k).name + ' — ' + m[k]; }).join(', ');
  }
  function groupsCount() { return U.Sim.clusters(U.Model.state.settings.dupThreshold).length; }

  function noteBlock(list) {
    var text = analyticNote(list);
    return '<div class="card" id="note-card"><div class="card-head"><h3>Аналитическая записка — текст составлен автоматически</h3>' +
      '<div class="row no-print"><button class="btn btn-xs" id="btn-note-copy">Скопировать</button>' +
      '<button class="btn btn-xs" id="btn-soc-xls">Сводка по исполнителям .xls</button>' +
      '<button class="btn btn-xs btn-primary" id="btn-note-doc">Скачать .doc</button></div></div>' +
      '<div class="appeal-text" style="white-space:pre-wrap;font-size:14px">' + U.esc(text) + '</div>' +
      '<p class="tiny muted">Модуль NLG подставляет рассчитанные показатели в типовые формулировки: отчёт готовится за секунды и не требует ручной сборки цифр.</p></div>';
  }
  function socXls(list) {
    var m = count(list, 'dept');
    var rows = Object.keys(m).map(function (k) {
      var sc = U.SLA.deptScore(k) || { score: 0, bad: 0 };
      var l = list.filter(function (a) { return a.dept === k; });
      return [U.Model.department(k).name, m[k], l.filter(function (a) { return a.terminal; }).length, sc.bad, sc.score + '%'];
    });
    U.download('otchet_po_podrazdeleniyam.xls', U.tableToXls('Сводка по подразделениям — ' + U.Model.state.settings.org,
      ['Подразделение', 'Всего', 'Закрыто', 'Просрочено', 'Индекс'], rows), 'application/vnd.ms-excel');
    U.UI.toast('Сводка по подразделениям выгружена', 'ok');
  }
  function empty() { return '<p class="tiny muted">нет данных в выбранном периоде</p>'; }
})(window.G);

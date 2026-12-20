/* ============================================================
   views/view-dash.js — панель контроля (рабочий стол руководителя).
   Только автоматика: KPI, «что сделать сейчас», просрочка,
   динамика, нагрузка подразделений, горячие точки, тон напряжённости.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  U.Views = U.Views || {};

  U.Views.dash = function () {
    if (!U.Auth.session) return loginHint();
    var st = U.Model.stats();
    var wrap = U.el('div');
    wrap.innerHTML =
      '<div class="page-head"><div><h1>Панель контроля исполнения</h1>' +
      '<div class="page-sub">' + U.esc(U.Model.state.settings.org) + ' · данные на ' + U.tfmt(new Date().toISOString()) + '</div></div>' +
      '<div class="row no-print">' +
        '<button class="btn btn-sm" id="btn-repilot">⚙ Пересчитать автоматику</button>' +
        '<button class="btn btn-sm" id="btn-export-xls">Выгрузить в Excel</button>' +
        '<a class="btn btn-sm btn-primary" href="#/new">+ Принять обращение</a>' +
      '</div></div>' + cardRow(st) + tasksBlock() + overdueBlock(st) +
      '<div class="cols2">' + dynamicsBlock(st) + deptBlock(st) + '</div>' +
      '<div class="cols2">' + catBlock() + hotspotsBlock() + '</div>' + toneBlock();

    wrap.querySelector('#btn-repilot').addEventListener('click', function () {
      var r = U.Enrich.all();
      U.UI.toast('Автопилот: обработано ' + r.total + ' записей, групп дублей — ' + r.clusters, 'ok');
      U.App.render();
    });
    wrap.querySelector('#btn-export-xls').addEventListener('click', exportXls);
    U.$$('a[data-appeal]', wrap).forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); U.App.openAppealDrawer(a.getAttribute('data-appeal')); });
    });
    return wrap;
  };

  function loginHint() {
    return '<div class="card">' + U.UI.empty('🔐', 'Рабочее место защищено', 'Войдите, чтобы видеть просрочки и поручения. Демо: gontcharov / zkh2026 или admin / glas2026',
      '<button class="btn btn-primary btn-sm" onclick="G.Auth.loginForm()">Войти в систему</button>') + '</div>';
  }

  /* ---------- KPI ---------- */
  function cardRow(st) {
    var total = Math.max(1, st.total);
    var inTerm = Math.round((1 - st.overdue / total) * 100);
    return '<div class="cols4">' +
      kpi('Всего обращений', st.total, st.newWeek + ' новых за 7 дней', 'ok', st.newWeek / 20) +
      kpi('Требуют ответа сейчас', st.inWork + st.answered + st.newWeek, 'в работе / ожидает отправки', '', (st.inWork + st.answered) / total) +
      kpi('Просрочено', st.overdue, st.soon + ' на грани (≤3 дней)', 'danger', st.overdue / total) +
      kpi('Дисциплина', inTerm + '%', 'средний срок ' + (st.avgDays || '—') + ' дн. из 30', inTerm > 80 ? 'ok' : 'warn', inTerm / 100) +
      '</div>';
    function kpi(label, value, note, tone, ratio) {
      return '<div class="card kpi k-' + (tone || '') + '"><div class="k-label">' + label + '</div><div class="k-value">' + value +
        '</div><div class="k-note">' + U.esc(note) + '</div><div class="k-bar"><i style="width:' + Math.round(U.clamp(ratio, 0.02, 1) * 100) + '%"></i></div></div>';
    }
  }

  /* ---------- автоплан на сегодня ---------- */
  function tasksBlock() {
    var tasks = buildTasks();
    return '<div class="card"><div class="card-head"><h2>Что сделать сейчас — план сформирован системой</h2>' +
      '<span class="tiny muted">' + tasks.length + ' приоритетных задач</span></div>' +
      (tasks.length ? '<div class="stack">' + tasks.map(function (t) {
        return '<div class="row" style="align-items:flex-start;padding:9px;border:1px solid var(--line);border-radius:10px;background:#fff">' +
          '<span class="dot ' + (t.level === 2 ? 'd-danger' : t.level === 1 ? 'd-warn' : 'd-ok') + '" style="margin-top:6px"></span>' +
          '<div class="grow"><b>' + U.esc(t.title) + '</b>' + (t.reg ? ' <a href="#" class="mono tiny" data-appeal="' + t.id + '">' + U.esc(t.reg) + '</a>' : '') +
          '<div class="tiny muted">' + U.esc(t.why) + '</div></div>' +
          '<div class="row tiny task-meta">' + ((t.deptShort) ? U.UI.chip('исполнитель', t.deptShort) : '') + '</div></div>';
      }).join('') + '</div>' : U.UI.empty('🎉', 'План пуст', 'Просрочек и критичных обращений нет'));
  }

  function buildTasks() {
    var list = [], A = U.Model.appeals();
    A.forEach(function (a) {
      var s = U.SLA.state(a);
      if (s.key === 'over') list.push({ level: 2, ord: 1000 + a.overdueDays, id: a.id, reg: a.regNo, deptName: U.Model.department(a.dept).name,
        deptId: a.dept, title: 'Просрочен ответ: ' + U.Model.category(a.category).name, why: 'Просрочка ' + a.overdueDays + ' дн. · эскалация: ' + U.SLA.escalation(a).to });
      else if (s.key === 'today' || s.key === 'soon') list.push({ level: 1, ord: 500 - s.left, id: a.id, reg: a.regNo, deptId: a.dept,
        title: 'Срок ' + U.dfmt(a.deadline) + ': ' + U.Model.category(a.category).name, why: 'Осталось ' + Math.max(0, s.left) + ' дн. — проверить готовность ответа' });
      if (a.priority === 'Критический' && !a.terminal) list.push({ level: 2, ord: 900, id: a.id, reg: a.regNo, deptId: a.dept,
        title: 'Критический приоритет: ' + (a.digest || U.Model.category(a.category).name), why: 'Сигналы риска: ' + (a.priorityReasons || []).slice(0, 3).join(', ') });
      if (a.status === 'new') list.push({ level: 0, ord: 200, id: a.id, reg: a.regNo, deptId: a.dept,
        title: 'Не взято в работу: ' + U.Model.category(a.category).name, why: 'Автоматически поручено исполнителю — подтвердите и поставьте срок обследования' });
      if (a.status === 'answered' && a.answerDate && U.diffDays(a.answerDate, U.today()) > 2) list.push({ level: 0, ord: 150, id: a.id, reg: a.regNo,
        deptId: a.dept, title: 'Закрыть карточку после ответа', why: 'Ответ направлен ' + U.dfmt(a.answerDate) + ' — нужно перевести в «Исполнено»' });
    });
    U.Sim.hotspots(4).forEach(function (h) {
      if (h.n >= 2) list.push({ level: 1, ord: 600 + h.n, title: 'Повторяющийся сигнал: ' + h.place + ' — ' + U.Model.category(h.category).name,
        why: h.n + ' обращений по одной теме и адресу — предложить системное решение', deptId: U.Model.category(h.category).dept });
    });
    list.forEach(function (t) { if (t.deptId) t.deptShort = U.Model.deptShort(t.deptId); });
    return list.sort(function (a, b) { return b.ord - a.ord; }).slice(0, 6);
  }

  /* ---------- просрочка ---------- */
  function overdueBlock(st) {
    var list = U.Model.appeals().filter(function (a) { return a.overdueDays > 0; }).sort(function (a, b) { return b.overdueDays - a.overdueDays; }).slice(0, 7);
    return '<div class="card"><div class="card-head"><h2>Зона риска: ' + st.overdue + ' просрочено, ' + st.soon + ' на грани</h2>' +
      '<a class="btn btn-sm" href="#/appeals?status=overdue">Открыть реестр просроченных →</a></div>' +
      (list.length ? tableMini(list) : U.UI.empty('✅', 'Просроченных нет', 'Ответы держатся в срок по № 59-ФЗ')) + '</div>';
  }
  function tableMini(list) {
    return '<div class="table-wrap"><table class="tbl tbl-compact"><thead><tr><th>№ / заявитель</th><th>Тема</th><th>Исполнитель</th><th>Срок</th><th>Эскалация</th></tr></thead><tbody>' +
      list.map(function (a) {
        var e = U.SLA.escalation(a);
        return '<tr class="is-overdue"><td><a href="#" data-appeal="' + a.id + '"><span class="mono">' + U.esc(a.regNo) + '</span></a><br><span class="tiny muted">' + U.esc(U.shortFio(a.fullName) || 'анонимно') + '</span></td>' +
          '<td>' + U.esc(U.Model.category(a.category).name) + '</td><td class="tiny">' + U.esc(U.Model.department(a.dept).name) + '</td>' +
          '<td class="num">' + U.dfmt(a.deadline) + '<br><span style="color:var(--danger)">+' + a.overdueDays + ' дн.</span></td>' +
          '<td class="tiny">' + U.esc(e.to) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ---------- динамика ---------- */
  function dynamicsBlock(st) {
    var months = Object.keys(st.byMonth).sort().slice(-8).map(function (k) {
      var p = k.split('-');
      return { label: ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'][+p[1] - 1], value: st.byMonth[k].in };
    });
    var done = Object.keys(st.byMonth).sort().slice(-8).map(function (k) { return { label: k, value: st.byMonth[k].done }; });
    return '<div class="card"><div class="card-head"><h2>Динамика обращений (мес.)</h2>' + U.UI.autoTag('агрегация') + '</div>' +
      (months.length ? U.Chart.line(months, { height: 210 }) : '<p class="tiny muted">нет данных</p>') +
      '<div class="stat-strip" style="margin-top:8px"><span><b>' + months.reduce(function (s, m) { return s + m.value; }, 0) + '</b>поступило за период</span>' +
      '<span><b>' + done.reduce(function (s, m) { return s + m.value; }, 0) + '</b>ответов направлено</span>' +
      '<span><b>' + (st.avgDays || '—') + '</b>средний срок, дн.</span></div></div>';
  }

  /* ---------- нагрузка подразделений ---------- */
  function deptBlock(st) {
    var arr = Object.keys(st.byDept).map(function (k) {
      var sc = U.SLA.deptScore(k) || { score: 0, bad: 0, total: st.byDept[k] };
      return { label: U.Model.department(k).name, value: st.byDept[k], text: sc.score + '%',
        color: sc.score > 80 ? '#0f9d76' : sc.score > 60 ? '#c47f17' : '#c0392b' };
    }).sort(function (a, b) { return b.value - a.value; }).slice(0, 8);
    return '<div class="card"><div class="card-head"><h2>Исполнительская дисциплина</h2><span class="tiny muted">число справа — индекс (0–100)</span></div>' +
      (arr.length ? U.Chart.hbar(arr, { labelWidth: 178 }) : '<p class="tiny muted">нет распределённых обращений</p>') + '</div>';
  }

  function catBlock() {
    var st = U.Model.stats();
    var arr = Object.keys(st.byCat).map(function (k) { return { label: U.Model.category(k).name, value: st.byCat[k] }; })
      .sort(function (a, b) { return b.value - a.value; });
    return '<div class="card"><div class="card-head"><h2>Структура тем</h2></div>' + (arr.length ? U.Chart.donut(arr, { height: 240 }) : '<p class="tiny muted">нет данных</p>') + '</div>';
  }

  function hotspotsBlock() {
    var h = U.Sim.hotspots(8);
    return '<div class="card"><div class="card-head"><h2>Горячие точки (адрес × тема)</h2>' + U.UI.autoTag('кластеризация') + '</div>' +
      (h.length ? U.Chart.hbar(h.map(function (x) { return { label: x.place + ' — ' + U.Model.category(x.category).name, value: x.n }; }), { labelWidth: 220 })
        : '<p class="tiny muted">кластеров нет</p>') + '</div>';
  }

  function toneBlock() {
    var t = { alarm: 0, angry: 0, neutral: 0, calm: 0 }, social = 0;
    U.Model.appeals().forEach(function (a) { if (a.tone) t[a.tone.id]++; if (a.tone && a.tone.idx === 2) social++; });
    var arr = [{ label: 'Тревожные', value: t.alarm, color: '#c0392b' }, { label: 'Возмущённые', value: t.angry, color: '#c47f17' },
      { label: 'Нейтральные', value: t.neutral, color: '#8298a8' }, { label: 'Деловые', value: t.calm, color: '#0f9d76' }];
    return '<div class="card"><div class="card-head"><h2>Социальная напряжённость по тону текста</h2>' + U.UI.autoTag('анализ тональности') + '</div>' +
      '<div class="row" style="gap:20px;align-items:center"><div style="flex:1 1 320px">' + U.Chart.bar(arr, { height: 180 }) + '</div>' +
      '<div class="grow tiny muted">Обращений с признаками конфликта: <b style="font-size:20px;color:var(--danger)">' + social + '</b> из ' + U.Model.appeals().length + '. ' +
      'Тон считается по лексике (претензия, эмоции, caps, повторность) и влияет на приоритет и порядок доклада руководству.</div></div></div>';
  }

  function exportXls() {
    var rows = U.Model.appeals().map(function (a) {
      return [a.regNo, a.incomingDate, a.fullName || 'анонимно', U.Model.category(a.category).name, U.Model.department(a.dept).name,
        U.Model.statusName(a.status), a.priority, a.deadline, a.overdueDays ? 'просрочено ' + a.overdueDays : 'в сроке'];
    });
    U.download('reestr_obrashenij.xls', U.tableToXls('Реестр обращений — ' + U.Model.state.settings.org,
      ['Рег. номер', 'Дата приёма', 'Заявитель', 'Тема', 'Исполнитель', 'Статус', 'Приоритет', 'Срок ответа', 'Контроль'], rows), 'application/vnd.ms-excel');
    U.UI.toast('Файл для Excel выгружен', 'ok');
  }
})(window.G);

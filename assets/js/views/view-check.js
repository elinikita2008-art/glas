/* ============================================================
   views/view-check.js — публичная страница: проверка статуса
   обращения по номеру + открытая статистика района.
   Персональные данные не раскрываются.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  U.Views = U.Views || {};

  U.Views.check = function () {
    var wrap = U.el('div');
    wrap.innerHTML =
      '<div class="page-head"><div><h1>Проверка статуса обращения</h1>' +
      '<div class="page-sub">Введите регистрационный номер из уведомления, например ОГ-2026-000014-7</div></div></div>' +
      '<div class="cols2" style="align-items:start">' +
        '<div class="stack" id="check-col">' +
          '<div class="card"><form id="f-check" autocomplete="off">' +
            U.UI.field('Регистрационный номер', '<input name="regno" id="in-regno" class="mono" placeholder="ОГ-2026-000000-0" style="font-size:17px;letter-spacing:.06em" maxlength="20">') +
            '<div class="row"><button class="btn btn-primary" type="submit">Проверить</button>' +
            '<button class="btn btn-ghost" type="button" id="btn-where">Где взять номер?</button>' +
            '<a class="btn btn-ghost" href="#/new">Подать обращение</a></div>' +
          '</form><div id="check-out" style="margin-top:14px"></div></div>' +
        '</div>' +
        '<div class="stack">' + publicStats() + topTopics() + '</div>' +
      '</div>';

    wrap.querySelector('#f-check').addEventListener('submit', function (e) {
      e.preventDefault();
      showResult(wrap, wrap.querySelector('#in-regno').value.trim());
    });
    wrap.querySelector('#btn-where').addEventListener('click', function () {
      U.UI.modal({ title: 'Где взять номер обращения', content:
        '<p class="tiny">Номер выдаётся автоматически при регистрации: на сайте в интернет-приёмной, в ответном письме, в уведомлении на e-mail или в бумажной квитанции канцелярии.</p>' +
        '<p class="tiny mono">Формат: ОГ-ГГГГ-NNNNNN-C, где C — контрольная цифра (проверяет корректность набора).</p>' +
        '<p class="tiny muted">Если обращения ещё нет — подачи его через <a href="#/new">интернет-приёмную</a>: система сама рассчитает срок ответа и сообщит номер.</p>',
        buttons: [{ label: 'Понятно', class: 'btn-primary' }] });
    });
    var q = (U.App.query && U.App.query.no) || '';
    if (q) { wrap.querySelector('#in-regno').value = q; showResult(wrap, q); }
    return wrap;
  };

  function showResult(wrap, raw) {
    var out = wrap.querySelector('#check-out');
    if (!raw) { out.innerHTML = '<p class="tiny muted">Введите номер.</p>'; return; }
    var chk = U.Model.validateRegNo(raw);
    var a = U.Model.byRegNo(raw);
    if (!chk.ok && !a) {
      out.innerHTML = '<div class="ai-box" style="border-color:var(--warn);background:#fff8ec"><h4 style="color:var(--warn)">Номер не найден</h4>' +
        '<p class="tiny">' + U.esc(chk.why || '') + '</p><p class="tiny muted">Проверьте цифры: контрольная сумма не сходится. Если вы уверены в номере — обратитесь в общий отдел: ' +
        U.esc(U.Model.department('office').phone) + '.</p></div>';
      return;
    }
    if (!a) {
      out.innerHTML = '<div class="ai-box" style="border-color:var(--warn);background:#fff8ec"><h4 style="color:var(--warn)">Обращение с таким номером не зарегистрировано</h4></div>';
      return;
    }
    var s = U.SLA.state(a);
    var steps = ['new', 'in_work', 'answered', 'closed'];
    var idx = steps.indexOf(a.status);
    if (a.status === 'extended') idx = 1.5;
    if (a.status === 'rejected') idx = 3;
    if (a.status === 'duplicate') idx = 1;
    out.innerHTML =
      '<div class="card" style="border-color:#cfe1f5;background:#f7fbff">' +
      '<div class="row between"><div><div class="tiny muted">Обращение № <b class="mono">' + U.esc(a.regNo) + '</b></div>' +
      '<h3 style="margin:4px 0 0">' + U.esc(U.Model.category(a.category).name) + '</h3></div>' + U.UI.statusBadge(a.status) + '</div>' +
      '<div class="row" style="margin-top:12px">' + U.UI.countdown(a) + '<div class="grow"><div class="tiny muted">Срок ответа по № 59-ФЗ</div>' +
      '<b>' + U.dfmt(a.deadline) + '</b> · ' + U.esc(s.text) + '</div></div>' +
      '<div class="stepper" style="margin-top:14px">' + steps.map(function (k, i) {
        var on = i <= Math.floor(idx);
        var lbl = { new: 'Принято', in_work: 'В работе', answered: 'Ответ направлен', closed: 'Исполнено' }[k];
        return '<div class="step ' + (on ? 'on' : '') + '"><i></i><span>' + lbl + '</span></div>';
      }).join('<div class="step-line"></div>') + '</div>' +
      '<dl class="kv-list" style="margin-top:14px">' +
        '<dt>Поступило</dt><dd>' + U.dfmt(a.incomingDate) + ' (' + U.Reply.channelName(a.channel) + ')</dd>' +
        '<dt>Рассматривает</dt><dd>' + U.esc(U.Model.department(a.dept).name) + '</dd>' +
        (a.answerDate ? '<dt>Ответ</dt><dd>направлен ' + U.dfmt(a.answerDate) + '</dd>' : '') +
        (a.closedDate ? '<dt>Исполнено</dt><dd>' + U.dfmt(a.closedDate) + '</dd>' : '') +
        '<dt>Заявитель</dt><dd>' + (a.anonymous ? 'обращение анонимное' : maskFio(a.fullName)) + '</dd>' +
      '</dl>' +
      (a.groupSize > 2 ? '<p class="tiny"><span class="badge badge-auto">⚙ коллективное</span> По этому вопросу поступило обращений: <b>' + a.groupSize + '</b> — вопрос взят на особый контроль.</p>' : '') +
      '<p class="tiny muted">Статус обновляется автоматически при каждом действии специалиста. Ответ по существу направляется способом, указанным вами при подаче.</p>' +
      '</div>';
  }

  function maskFio(name) {
    var p = String(name || '').split(/\s+/);
    if (p.length < 2) return U.esc(name || '—');
    return U.esc(p[0] + ' ' + p[1][0] + '. ' + (p[2] ? p[2][0] + '. ' : ''));
  }

  function publicStats() {
    var st = U.Model.stats();
    var done = U.Model.appeals().filter(function (a) { return a.closedDate; }).length;
    var ontime = U.Model.appeals().filter(function (a) { return a.closedDate && !a.overdueDays; }).length;
    var pct = done ? Math.round(ontime / done * 100) : null;
    return '<div class="card"><div class="card-head"><h3>Ситуация в районе — открытые данные</h3>' + U.UI.autoTag('считается автоматически') + '</div>' +
      '<div class="cols4">' +
        kpi('Обращений', st.total, 'за весь период в системе') +
        kpi('Новые за неделю', st.newWeek, 'темпы поступления') +
        kpi('В срок', (pct === null ? '—' : pct + '%'), 'исполненных вовремя') +
        kpi('В работе', st.inWork + st.answered, 'заявки в работе и с ответом') +
      '</div>' +
      '<p class="tiny muted" style="margin-top:10px">Средний фактический срок ответа: <b>' + (st.avgDays || '—') + ' дн.</b> (закон позволяет 30). ' +
      'Показатели пересчитываются при каждом изменении реестра и доступны для печати/экспорта.</p></div>';
    function kpi(l, v, n) { return '<div class="kpi"><div class="k-label">' + l + '</div><div class="k-value">' + v + '</div><div class="k-note">' + n + '</div></div>'; }
  }

  function topTopics() {
    var st = U.Model.stats();
    var arr = Object.keys(st.byCat).map(function (k) { return { label: U.Model.category(k).name, value: st.byCat[k] }; })
      .sort(function (a, b) { return b.value - a.value; }).slice(0, 6);
    return '<div class="card"><div class="card-head"><h3>Что чаще всего волнует людей</h3></div>' +
      (arr.length ? U.Chart.hbar(arr, { labelWidth: 165 }) : '<p class="tiny muted">нет данных</p>') +
      '<p class="tiny muted" style="margin-top:8px">Анонимная статистика тем: формируется классификатором ИАС «ГЛАС» без участия человека.</p></div>';
  }

  var css = document.createElement('style');
  css.textContent = '.stepper{display:flex;align-items:center;gap:4px}.step{display:flex;flex-direction:column;align-items:center;gap:4px;flex:none;font-size:10.5px;color:var(--ink-3)}' +
    '.step i{width:12px;height:12px;border-radius:50%;background:#dbe4ea}.step.on i{background:var(--accent)}.step.on span{color:var(--ink);font-weight:600}' +
    '.step-line{flex:1 1 auto;height:2px;background:#dbe4ea;margin:0 2px 14px}';
  document.head.appendChild(css);
})(window.G);

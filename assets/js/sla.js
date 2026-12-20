/* ============================================================
   sla.js — автоматический расчёт сроков ответа (59-ФЗ) и
   контроль исполнительской дисциплины:
   • срок = дата приёма + 30 календарных дней;
   • если срок выпадает на выходной/праздник — перенос на рабочий день;
   • ускоренные сроки для высокого/критического приоритета;
   • продление срока (+30 дней) с уведомлением заявителя;
   • уровни эскалации и «светодиод» состояния срока.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var S = {};

  S.isHoliday = function (d) { return !!U.DICT.HOLIDAYS[U.toISO(d)]; };
  S.isWorkingDay = function (d) { var w = d.getDay(); return w !== 0 && w !== 6 && !S.isHoliday(d); };
  S.nextWorkingDay = function (d) {
    var x = new Date(d.getTime()), guard = 0;
    while (!S.isWorkingDay(x) && guard++ < 30) x.setDate(x.getDate() + 1);
    return x;
  };
  S.addWorkingDays = function (d, n) {
    var x = new Date(d.getTime()), added = 0, guard = 0;
    while (added < n && guard++ < 800) { x.setDate(x.getDate() + 1); if (S.isWorkingDay(x)) added++; }
    return x;
  };
  S.countWorkingDays = function (a, b) {
    var x = U.fromISO(a), y = U.fromISO(b), n = 0, guard = 0;
    if (!x || !y) return null;
    while (x < y && guard++ < 2000) { x = U.addDays(x, 1); if (S.isWorkingDay(x)) n++; }
    return n;
  };

  /** главный расчёт: дата приёма + приоритет -> {deadline, fast, note} */
  S.compute = function (incomingISO, priority, customDays) {
    var st = U.Model.state.settings;
    var start = U.fromISO(incomingISO) || U.today();
    var days = customDays || (U.DICT.SLA_FAST[priority] || st.slaDays || U.DICT.SLA_DAYS);
    var raw = U.addDays(start, days);
    var adj = S.nextWorkingDay(raw);
    var fast = days !== (st.slaDays || 30);
    return {
      days: days,
      rawDeadline: U.toISO(raw),
      deadline: U.toISO(adj),
      moved: U.toISO(raw) !== U.toISO(adj),
      fast: fast,
      note: fast ? 'Ускоренный срок ' + days + ' дн. (приоритет «' + priority + '»)' : 'Стандартный срок ' + days + ' календарных дней (ч. 1 ст. 12 № 59-ФЗ)'
    };
  };

  S.extend = function (a, days) {
    days = days || U.DICT.SLA_EXTEND_DAYS;
    var base = U.fromISO(a.deadline) || U.today();
    var nd = U.toISO(S.nextWorkingDay(U.addDays(base, days)));
    return { deadline: nd, days: days };
  };

  /** состояние срока: done | over | soon | watch | ok */
  S.state = function (a) {
    if (a.terminal) return { key: 'done', text: 'Срок закрыт', left: 0, ratio: 1 };
    var left = U.daysLeft(a.deadline);
    if (left === null) return { key: 'unknown', text: 'Срок не задан', left: null, ratio: 0 };
    var total = Math.max(1, (a.slaDays || 30));
    var ratio = U.clamp(1 - left / total, 0, 1);
    if (left < 0) return { key: 'over', text: 'просрочено на ' + Math.abs(left) + ' ' + U.plural(Math.abs(left), 'день', 'дня', 'дней'), left: left, ratio: 1 };
    if (left === 0) return { key: 'today', text: 'срок сегодня', left: 0, ratio: 1 };
    if (left <= 3) return { key: 'soon', text: 'осталось ' + left + ' ' + U.plural(left, 'день', 'дня', 'дней'), left: left, ratio: ratio };
    if (left <= 10) return { key: 'watch', text: 'осталось ' + left + ' дней', left: left, ratio: ratio };
    return { key: 'ok', text: 'осталось ' + left + ' дней', left: left, ratio: ratio };
  };

  /** уровень эскалации 0..4 — чем ближе/дальше просрочки, тем выше адресат */
  S.escalation = function (a) {
    var s = S.state(a);
    if (a.terminal) return { level: 0, to: '—', color: 'accent' };
    if (s.key === 'over') {
      var over = Math.abs(s.left);
      if (over > 15) return { level: 4, to: 'глава района + прокуратура (контроль исполнения)', color: 'danger' };
      if (over > 5) return { level: 3, to: 'первый заместитель главы', color: 'danger' };
      return { level: 2, to: 'начальник отдела (исполнитель)', color: 'danger' };
    }
    if (s.key === 'today' || s.key === 'soon') return { level: 1, to: 'напоминание исполнителю', color: 'warn' };
    if (a.priority === 'Критический') return { level: 1, to: 'контроль общего отдела', color: 'warn' };
    return { level: 0, to: 'штатный контроль', color: 'accent' };
  };

  /** рейтинг дисципины подразделения (0..100) */
  S.deptScore = function (deptId) {
    var all = U.Model.appeals().filter(function (a) { return a.dept === deptId; });
    if (!all.length) return null;
    var bad = all.filter(function (a) { return a.overdueDays || (S.state(a).key === 'over'); }).length;
    var done = all.filter(function (a) { return a.terminal; }).length;
    var score = Math.round(100 - (bad / all.length) * 70 - ((all.length - done) / all.length) * 18);
    return { total: all.length, bad: bad, done: done, score: U.clamp(score, 0, 100) };
  };

  U.SLA = S;
})(window.G);

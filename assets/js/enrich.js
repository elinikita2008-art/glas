/* ============================================================
   enrich.js — оркестратор автоматической обработки обращения.
   Вызывается при регистрации и при «пере-прогоне» всей базы.
   Последовательность:
   1) извлечение реквизитов из текста (ФИО/тел/email/адрес/тип)
   2) авто-классификация темы  -> тема + отдел-исполнитель
   3) авто-приоритет по сигналам риска
   4) авто-расчёт срока ответа (59-ФЗ + производственный календарь)
   5) поиск похожих (дубли/коллективные) -> группировка и эскалация
   6) краткое содержание (digest) и тональность (соц. напряжённость)
   Ручные изменения пользователя сохраняются (*Manual).
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var E = {};

  E.appeal = function (a, opts) {
    opts = opts || {};
    var st = U.Model.state.settings, log = [];
    a.text = String(a.text || '').replace(/\r/g, '');

    /* 1. извлечение реквизитов */
    var ex = U.NLP.extract(a.text);
    if (!a.fullName && ex.fullName && !a.anonymous) a.fullName = ex.fullName;
    if (!a.phone && ex.phone) { a.phone = ex.phone; log.push('телефон'); }
    if (!a.email && ex.email) { a.email = ex.email; log.push('e-mail'); }
    if (!a.address && ex.address) { a.address = ex.address; log.push('адрес'); }
    a.settlement = ex.settlement || guessSettlement(a.address);
    a.personType = a.personType || ex.personType || 'fiz';
    a.org = a.org || ex.org || '';
    a.collective = !!(a.collective || ex.collective || (ex.peopleCount && ex.peopleCount > 3));
    a.isRepeatSignal = !!(a.isRepeatSignal || ex.repeat);

    /* 2. классификация темы */
    if (!a.categoryManual) {
      var c = U.NLP.classify(a.text, { minScore: 1.1, minConf: st.classifyThreshold });
      a.category = c.main.id || 'other';
      a.confidence = c.main.confidence;
      a.keywords = c.words;
      a.alts = c.alt.slice(0, 3);
      if (st.autoRoute && !a.deptManual) a.dept = U.Model.category(a.category).dept;
      log.push('тема=' + U.Model.category(a.category).name + ' (' + Math.round(a.confidence * 100) + '%)');
    }

    /* 3. приоритет */
    if (!a.priorityManual) {
      var pr = U.NLP.priority(a.text, {
        repeatCount: a.repeatCount || (a.isRepeatSignal ? 2 : 1),
        collective: a.collective,
        urgent: a.priority === 'Критический'
      });
      a.priorityScore = pr.score;
      a.priority = pr.label;
      a.priorityReasons = pr.reasons;
      log.push('приоритет=' + pr.label + ' (' + pr.score + ')');
    }

    /* 4. срок ответа */
    if (st.autoDeadline && !a.deadlineManual) {
      var sla = U.SLA.compute(a.incomingDate, a.priority);
      a.slaDays = sla.days;
      a.deadline = sla.deadline;
      a.rawDeadline = sla.rawDeadline;
      a.movedDeadline = sla.moved;
      a.slaNote = sla.note;
      log.push('срок=' + U.dfmt(a.deadline));
    }

    /* 5. digest + тон */
    if (!a.digestManual) a.digest = U.NLP.digest(a.text, 2);
    a.tone = U.NLP.tone(a.text);

    /* 6. производные поля статуса */
    var s = U.DICT.STATUSES.filter(function (x) { return x.id === a.status; })[0];
    a.terminal = !!(s && s.terminal);
    a.statusOrder = s ? s.order : 1;
    var left = U.daysLeft(a.deadline);
    a.daysLeft = a.terminal ? null : left;
    a.overdueDays = (!a.terminal && left !== null && left < 0) ? Math.abs(left) : 0;
    if (a.status === 'answered') { a.terminal = false; }
    if (opts.log !== false && log.length) E.trace(a, log);
    return a;
  };

  function guessSettlement(addr) {
    var s = String(addr || '');
    var hit = U.DICT.SETTLEMENTS.filter(function (t) { return s.toLowerCase().indexOf(t.toLowerCase()) >= 0; })[0];
    return hit || '';
  }

  E.trace = function (a, lines) {
    if (!a.autoLog) a.autoLog = [];
    var stamp = new Date().toISOString();
    lines.forEach(function (l) { if (a.autoLog.indexOf(l) < 0) a.autoLog.push(l); });
    a.autoLog.at = stamp;
    if (a.autoLog.length > 14) a.autoLog = a.autoLog.slice(0, 14);
  };

  /** пересчёт групп похожих обращений (коллективные / дубли) */
  E.groups = function () {
    var cl = U.Sim.clusters(U.Model.state.settings.dupThreshold);
    U.Model.appeals().forEach(function (a) { a.groupSize = 1; a.groupIds = null; a.duplicates = []; });
    cl.forEach(function (g) {
      var ids = g.ids;
      ids.forEach(function (id) {
        var a = U.Model.byId(id);
        if (!a) return;
        a.groupSize = ids.length;
        a.groupIds = ids;
        a.groupRoot = g.root;
      });
      /* самый старый — «головной», остальные считаются дублями/присоединёнными */
      var sorted = ids.map(U.Model.byId).sort(function (x, y) { return String(x.incomingDate) < String(y.incomingDate) ? -1 : 1; });
      sorted.slice(1).forEach(function (a) {
        a.duplicates = [sorted[0].regNo];
        a.parentReg = sorted[0].regNo;
        a.countedIn = sorted[0].regNo;
      });
      var head = sorted[0];
      head.collective = head.collective || ids.length > 2;
      if (!head.priorityManual && ids.length > 2 && head.priority !== 'Критический') {
        head.priority = ids.length > 5 ? 'Критический' : 'Высокий';
        head.priorityReasons = (head.priorityReasons || []).concat(['коллективное: ' + ids.length + ' обращений']);
        E.trace(head, ['группа из ' + ids.length + ' одинаковых обращений → приоритет ' + head.priority]);
      }
    });
    return cl;
  };

  /** полный пересчёт всей базы (кнопка «Автопилот») */
  E.all = function () {
    U.Model.appeals().forEach(function (a) { E.appeal(a, { log: false }); });
    var cl = E.groups();
    U.Model.save();
    return { total: U.Model.appeals().length, clusters: cl.length };
  };

  U.Enrich = E;
})(window.G);

/* ============================================================
   views/view-detail.js — карточка обращения (выезжающая панель).
   Показывает ВСЮ автоматику: тема/исполнитель/приоритет/срок,
   дубли, таймлайн, журнал решений, генерацию ответа и поручения,
   печать и ручные корректировки (с пометкой «вручную»).
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  U.Views = U.Views || {};

  U.Views.detail = function (a) {
    if (!a) return U.UI.empty('🤷', 'Обращение не найдено');
    var cat = U.Model.category(a.category), dept = U.Model.department(a.dept), s = U.SLA.state(a), esc = U.SLA.escalation(a);
    var host = U.el('div', { class: 'stack' });
    host.innerHTML =
      summary(a, cat, dept, s, esc) +
      actionsRow(a) +
      autoPanel(a, cat, dept) +
      textBlock(a) +
      '<div class="cols2">' + timelineBlock(a) + sideBlock(a, dept) + '</div>' +
      docsBlock(a) +
      (a.history && a.history.length ? historyBlock(a) : '');
    bindAll(host, a);
    return host;
  };

  function summary(a, cat, dept, s, esc) {
    return '<div class="card" style="border-left:4px solid ' + (a.overdueDays ? 'var(--danger)' : s.key === 'soon' ? 'var(--warn)' : 'var(--accent)') + '">' +
      '<div class="row between" style="align-items:flex-start">' +
      '<div><div class="row" style="gap:6px">' + U.UI.statusBadge(a.status) + U.UI.prBadge(a.priority) +
      (a.groupSize > 2 ? '<span class="badge badge-auto">коллективное ×' + a.groupSize + '</span>' : '') +
      (a.anonymous ? '<span class="badge">анонимное</span>' : '') + '</div>' +
      '<h2 style="margin:8px 0 2px">' + U.esc(cat.name) + '</h2>' +
      '<div class="tiny muted">входящее от ' + U.dfmt(a.incomingDate) + ' · ' + U.Reply.channelName(a.channel) +
      ' · заявитель: ' + U.esc(a.fullName || 'анонимно') + (a.address ? ' · ' + U.esc(a.address) : '') + '</div></div>' +
      '<div style="text-align:center">' + U.UI.countdown(a) + '<div class="tiny nowrap">' + U.esc(s.text) + '</div></div>' +
      '</div>' +
      '<dl class="kv-list" style="margin-top:12px">' +
      '<dt>Срок ответа</dt><dd><b>' + U.dfmt(a.deadline) + '</b> — ' + U.esc(a.slaNote || 'по ч. 1 ст. 12 № 59-ФЗ') + (a.movedDeadline ? ' (перенесён с нерабочего дня)' : '') + '</dd>' +
      '<dt>Исполнитель</dt><dd>' + U.esc(dept.name) + ' · ' + U.esc(dept.head) + ' · ' + U.esc(dept.phone) + '</dd>' +
      '<dt>Контроль</dt><dd>уровень ' + esc.level + ' — ' + U.esc(esc.to) + '</dd>' +
      '<dt>Контакт для ответа</dt><dd>' + U.esc(a.email || a.phone || a.address || 'не указан') + '</dd>' +
      '</dl></div>';
  }

  function actionsRow(a) {
    if (!U.Auth.session) return '<div class="card row between"><span class="tiny muted">Вы просматриваете обращение как заявитель. Изменения — после входа специалиста.</span><button class="btn btn-sm" onclick="G.Auth.loginForm()">Войти</button></div>';
    var btns = '';
    if (a.status === 'new') btns += '<button class="btn btn-sm btn-primary" data-act="take">Взять в работу</button>';
    if (['new', 'in_work', 'extended'].indexOf(a.status) >= 0) btns += '<button class="btn btn-sm" data-act="answer">Ответ направлен</button>' +
      '<button class="btn btn-sm" data-act="close">Исполнено</button>';
    if (!a.terminal) btns += '<button class="btn btn-sm" data-act="extend">Продлить срок</button>' +
      '<button class="btn btn-sm btn-danger" data-act="reject">Отказать…</button>';
    if (a.terminal) btns += '<button class="btn btn-sm" data-act="reopen">Возобновить</button>';
    btns += '<button class="btn btn-sm" data-act="edit">Изменить данные</button>' +
      '<button class="btn btn-sm" data-act="print">Печать карточки</button>' +
      (U.Auth.atLeast('admin') ? '<button class="btn btn-sm btn-danger" data-act="del">Удалить</button>' : '');
    return '<div class="card row no-print" style="gap:8px">' + btns + '</div>';
  }

  function autoPanel(a, cat, dept) {
    var dups = (a.groupIds || []).filter(function (i) { return i !== a.id; }).map(U.Model.byId).filter(Boolean);
    return '<div class="card"><div class="card-head"><h3>Что сделала автоматика</h3>' + U.UI.autoTag('модули: NLP · SLA · Sim · Reply') + '</div>' +
      '<div class="ai-box"><h4>⚙ Классификация темы</h4>' +
      '<b>' + U.esc(cat.name) + '</b> · достоверность ' + Math.round((a.confidence || 0) * 100) + '%' +
      (a.categoryManual ? ' <span class="badge">скорректировано вручную</span>' : '') +
      '<div class="conf"><span class="conf-bar"><i style="width:' + Math.round((a.confidence || 0) * 100) + '%"></i></span></div>' +
      ((a.alts || []).length > 1 ? '<div class="tiny muted" style="margin-top:6px">Варианты: ' + a.alts.map(function (x) { return U.esc(U.Model.category(x.id).name) + ' (' + Math.round(x.score * 10) / 10 + ')'; }).join(' · ') + '</div>' : '') +
      ((a.keywords || []).length ? '<div class="pill-list" style="margin-top:8px">' + a.keywords.slice(0, 8).map(function (k) { return '<span class="chip">#' + U.esc(k) + '</span>'; }).join('') + '</div>' : '') +
      (a.digest ? '<p style="margin-top:8px"><b>Кратко:</b> ' + U.esc(a.digest) + '</p><button class="btn btn-xs" data-act="copy-digest">Скопировать</button>' : '') +
      '</div>' +
      '<div class="cols2" style="margin-top:12px">' +
        '<div class="card" style="background:#f7fbf8"><b class="tiny">ПРИОРИТЕТ · ' + U.esc(a.priority) + '</b>' +
        '<div class="tiny muted">индекс риска ' + (a.priorityScore || 0) + '; сигналы: ' + U.esc((a.priorityReasons || []).join(', ') || 'нет явных') + '</div>' +
        (a.tone ? '<div class="tiny">Тон обращения: ' + U.esc(a.tone.name) + '</div>' : '') + '</div>' +
        '<div class="card" style="background:#f6f9fc"><b class="tiny">СРОК · ' + U.dfmt(a.deadline) + '</b>' +
        '<div class="tiny muted">' + U.esc(a.slaNote || '') + '</div>' +
        (a.extendedCount ? '<div class="tiny">Продлений: ' + a.extendedCount + '</div>' : '') +
        (!a.terminal && s_over(a) ? '<div class="tiny" style="color:var(--danger)">Эскалация: ' + U.esc(U.SLA.escalation(a).to) + '</div>' : '') + '</div>' +
      '</div>' +
      (dups.length ? '<div class="card" style="margin-top:12px;background:#fff8ec;border-color:#f2dfb6"><b class="tiny">Похожие обращения (объединены в группу)</b>' +
        '<div class="pill-list" style="margin-top:6px">' + dups.map(function (d) {
          return '<a class="chip" href="#" data-open="' + d.id + '">' + U.esc(d.regNo) + ' · ' + U.dfmt(d.incomingDate) + ' · ' + U.esc(U.shortFio(d.fullName)) + '</a>';
        }).join('') + '</div></div>' : '') +
      '</div>';
    function s_over(x) { return x.overdueDays > 0; }
  }

  function textBlock(a) {
    return '<div class="card"><div class="card-head"><h3>Текст обращения</h3><span class="tiny muted">' + a.text.length + ' знаков · ' +
      a.text.trim().split(/\s+/).length + ' слов</span></div>' +
      '<div class="appeal-text">' + U.esc(a.text) + '</div></div>';
  }

  function timelineBlock(a) {
    var tl = (a.timeline || []).slice().reverse();
    return '<div class="card"><div class="card-head"><h3>Хроника</h3><button class="btn btn-xs no-print" data-act="note">+ Заметка</button></div>' +
      (tl.length ? '<div class="timeline">' + tl.map(function (e) {
        var cls = /Просроч|Отказ/.test(e.kind) ? 'tl-danger' : /Исполн|Ответ/.test(e.kind) ? 'tl-ok' : '';
        return '<div class="tl-item ' + cls + '"><div class="tl-time">' + U.tfmt(e.ts) + ' · ' + U.esc(e.who) + (e.auto ? ' · автоматикой' : '') + '</div>' +
          '<div class="tl-text"><b>' + U.esc(e.kind) + '.</b> ' + U.esc(e.text) + '</div></div>';
      }).join('') + '</div>' : '<p class="tiny muted">событий пока нет</p>') + '</div>';
  }

  function sideBlock(a, dept) {
    var memo = U.Reply.memo(a);
    return '<div class="card"><div class="card-head"><h3>Исполнение</h3></div>' +
      '<div class="stat-strip"><span><b>' + (a.groupSize || 1) + '</b>похожих</span><span><b>' + U.dfmt(a.startedDate || '—') + '</b>взято</span>' +
      '<span><b>' + U.dfmt(a.answerDate || '—') + '</b>ответ</span><span><b>' + U.dfmt(a.closedDate || '—') + '</b>закрыто</span></div>' +
      '<hr class="hr"><b class="tiny">Поручение, сформированное системой</b>' +
      '<pre class="appeal-text mono" style="font-size:12px;max-height:190px;overflow:auto;white-space:pre-wrap">' + U.esc(memo) + '</pre>' +
      '<div class="row" style="margin-top:8px"><button class="btn btn-xs" data-act="copy-memo">Скопировать поручение</button>' +
      '<button class="btn btn-xs" data-act="notify">Уведомить заявителя</button></div>' +
      '<hr class="hr"><b class="tiny">Карточка исполнителя</b>' +
      '<p class="tiny muted">' + U.esc(dept.note || '') + ' <br>Приёмные часы: ' + U.esc(dept.hours) +
      (dept.kind === 'outer' ? ' · внешний орган (переадресация по ст. 8 № 59-ФЗ)' : '') + '</p></div>';
  }

  function docsBlock(a) {
    return '<div class="card"><div class="card-head"><h3>Документы (формируются автоматически)</h3></div>' +
      '<div class="tabs" id="docs-tabs">' +
      '<button class="on" data-d="reply">Проект ответа</button><button data-d="card">Карточка регистрации</button>' +
      '<button data-d="memo">Поручение</button><button data-d="notify">Уведомление заявителю</button></div>' +
      '<div id="doc-body"></div>' +
      '<div class="row end no-print" style="margin-top:10px"><button class="btn btn-sm" data-act="download">Скачать .doc</button>' +
      '<button class="btn btn-sm" data-act="print-doc">Печать</button>' +
      '<button class="btn btn-sm btn-accent" data-act="apply">Принять как факт ответа</button></div></div>';
  }

  function historyBlock(a) {
    var h = (a.history || []).slice(-6).reverse();
    return '<div class="card"><div class="card-head"><h3>История изменений (' + (a.history || []).length + ')</h3><span class="tiny muted">журнал правок полей</span></div>' +
      '<table class="tbl tbl-compact"><tbody>' + h.map(function (x) {
        return '<tr><td class="num nowrap">' + U.tfmt(x.ts) + '</td><td class="tiny">' + U.esc(x.who) + '</td><td class="tiny mono">' +
          U.esc(Object.keys(x.diff || {}).join(', ')) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ---------- поведение ---------- */
  var docTab = 'reply';
  function bindAll(host, a) {
    var actor = U.Auth.user();
    var docsHost = host.querySelector('#doc-body');
    function showDoc() {
      if (!docsHost) return;
      docsHost.innerHTML = docContent(a, docTab);
    }
    U.$$('#docs-tabs button', host).forEach(function (b) {
      b.addEventListener('click', function () {
        U.$$('#docs-tabs button', host).forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); docTab = b.getAttribute('data-d'); showDoc();
      });
    });
    showDoc();

    U.$$('[data-open]', host).forEach(function (el) {
      el.addEventListener('click', function (e) { e.preventDefault(); U.App.openAppealDrawer(el.getAttribute('data-open')); });
    });

    U.$$('[data-act]', host).forEach(function (b) {
      b.addEventListener('click', function () { act(b.getAttribute('data-act'), a, actor, host); });
    });
  }

  function docContent(a, tab) {
    if (tab === 'memo') return '<pre class="appeal-text mono" style="white-space:pre-wrap;font-size:12.5px">' + U.esc(U.Reply.memo(a)) + '</pre>';
    if (tab === 'card') return U.Reply.cardHtml(a).replace(/<div class="print-doc">/, '<div class="doc-sheet">');
    if (tab === 'notify') {
      return '<div class="doc-sheet"><b>Уведомление (СМС / e-mail)</b><p>' + U.esc(U.Reply.notify(a, stageKey(a))) + '</p>' +
        '<p class="tiny muted">Отправляется автоматически при смене статуса. Текст можно править перед отправкой.</p></div>';
    }
    var d = U.Reply.draft(a, { result: a.resultKind || 'yes', fix: a.fix || 'замечания устранены' });
    return '<label class="field"><span>Тема письма</span><input id="draft-subj" value="' + U.esc(d.subject) + '"></label>' +
      '<label class="field"><span>Текст проекта ответа (правка допустима)</span><textarea id="draft-text" rows="14">' + U.esc(d.text) + '</textarea></label>' +
      '<div class="row between tiny muted"><span>Шаблон собран из: тема · полномочия · нормативная ссылка · подпись ' + U.esc(U.Model.department(a.dept).head) + '</span>' +
      '<span><button class="btn btn-xs" id="regen">Пересобрать шаблон</button></span></div>';
  }
  function stageKey(a) {
    return a.status === 'new' ? 'reg' : a.status === 'in_work' ? 'work' : a.status === 'extended' ? 'ext' : a.status === 'answered' ? 'ans' : a.overdueDays ? 'over' : 'reg';
  }

  function act(kind, a, actor, host) {
    if (kind === 'copy-digest') return U.copy(a.digest || '').then(function () { U.UI.toast('Краткое содержание скопировано', 'ok'); });
    if (kind === 'copy-memo') return U.copy(U.Reply.memo(a)).then(function () { U.UI.toast('Поручение скопировано', 'ok'); });
    if (kind === 'print') return printCard(a);
    if (kind === 'print-doc') return printDoc(a, host);
    if (kind === 'download') return downloadDoc(a, host);
    if (kind === 'notify') {
      var msg = U.Reply.notify(a, stageKey(a));
      U.UI.modal({ title: 'Уведомление заявителю', content: '<div class="doc-sheet">' + U.esc(msg) + '</div>' +
        (a.email ? '<p class="tiny">Адресат: ' + U.esc(a.email) + '</p>' : '') + (a.phone ? '<p class="tiny">Телефон: ' + U.esc(a.phone) + '</p>' : ''),
        buttons: [{ label: 'Скопировать', onClick: function () { U.copy(msg); } },
          { label: 'Письмо в почте', class: 'btn-primary', onClick: function () { if (a.email) location.href = 'mailto:' + a.email + '?subject=' + encodeURIComponent('Ответ на обращение ' + a.regNo) + '&body=' + encodeURIComponent(msg); } }] });
      U.Model.pushEvent(a, 'Уведомление', 'Сформировано и отправлено уведомление (' + stageKey(a) + ')', actor);
      return U.App.refreshDrawer();
    }
    if (kind === 'regen') { host && null; }
    if (kind === 'note') {
      U.UI.modal({ title: 'Заметка по обращению', content: U.UI.field('Текст', '<textarea id="note-txt" rows="4" placeholder="что выяснили, кому звонили, какие документы запросили">') + '</textarea>',
        buttons: [{ label: 'Отмена', class: 'btn-ghost' }, { label: 'Добавить в хронику', class: 'btn-primary', onClick: function (b) {
          var v = b.querySelector('#note-txt').value.trim();
          if (!v) { U.UI.toast('Пустая заметка', 'warn'); return false; }
          if (!a.notes) a.notes = [];
          a.notes.push({ ts: new Date().toISOString(), who: actor ? actor.name : '', text: v });
          U.Model.pushEvent(a, 'Заметка', v, actor);
          U.Model.save(); U.App.refreshDrawer();
        } }] });
      return;
    }
    if (kind === 'edit') { editForm(a, actor); return; }
    if (kind === 'del') {
      U.UI.confirm('Удалить обращение?', 'Запись ' + a.regNo + ' будет удалена без возможности восстановления (действие попадёт в журнал аудита). Если обращение дублирует другое — используйте объединение.', function () {
        U.Model.remove(a.id, actor); U.UI.closeDrawer(); U.UI.toast('Удалено', 'ok'); U.App.render();
      }, 'Удалить');
      return;
    }
    if (kind === 'extend') {
      var e = U.SLA.extend(a, 30);
      U.Model.update(a.id, { status: 'extended', deadline: e.deadline, deadlineManual: true, extendedCount: (a.extendedCount || 0) + 1 }, actor);
      U.Model.pushEvent(a, 'Продление', 'Срок продлён до ' + U.dfmt(e.deadline) + ' (ч. 12 ст. 12 № 59-ФЗ), заявитель уведомлён', actor);
      U.Model.log('extend', a.id, 'Продлён срок: ' + a.regNo, actor);
      U.Enrich.appeal(a, { log: false });
      U.App.refreshDrawer(); U.UI.toast('Срок продлён до ' + U.dfmt(e.deadline), 'ok');
      return;
    }
    if (kind === 'reject') { rejectForm(a, actor); return; }
    if (kind === 'apply') {
      var dtxt = host.querySelector('#draft-text');
      var dsub = host.querySelector('#draft-subj');
      if (dtxt) {
        a.answerText = dtxt.value; a.answerSubject = dsub ? dsub.value : '';
        U.Model.update(a.id, { resultKind: 'yes' }, actor, true);
        U.Model.pushEvent(a, 'Ответ', 'Проект ответа принят за итоговый (' + dtxt.value.length + ' знаков)', actor);
        U.Model.log('answer_apply', a.id, 'Принят проект ответа: ' + a.regNo, actor);
        U.UI.toast('Ответ сохранён в карточке', 'ok');
      } else U.UI.toast('Сначала откройте вкладку «Проект ответа»', 'warn');
      return;
    }
    var map = { take: ['in_work', 'Взято в работу'], answered: [null, ''], close: ['closed', 'Исполнено'], reopen: ['in_work', 'Возобновлено'] };
    if (kind === 'take') {
      U.Model.update(a.id, { status: 'in_work', startedDate: U.toISO(U.today()) }, actor);
      U.Model.pushEvent(a, 'Статус', 'Обращение взято в работу, поручение направлено в ' + U.Model.department(a.dept).name, actor);
      U.Model.log('in_work', a.id, 'В работу: ' + a.regNo, actor);
    } else if (kind === 'answer') {
      U.Model.update(a.id, { status: 'answered', answerDate: U.toISO(U.today()) }, actor);
      U.Model.pushEvent(a, 'Ответ', 'Ответ направлен заявителю ' + U.dfmt(a.answerDate) + ' способом: ' + (a.email ? 'e-mail' : a.phone ? 'телефон' : 'почта России'), actor);
      U.Model.log('answered', a.id, 'Ответ направлен: ' + a.regNo, actor);
    } else if (kind === 'close') {
      U.Model.update(a.id, { status: 'closed', closedDate: U.toISO(U.today()), terminal: true }, actor);
      U.Model.pushEvent(a, 'Исполнение', 'Обращение закрыто как исполненное', actor);
      U.Model.log('closed', a.id, 'Закрыто: ' + a.regNo, actor);
    } else if (kind === 'reopen') {
      U.Model.update(a.id, { status: 'in_work', terminal: false, closedDate: null }, actor);
      U.Model.pushEvent(a, 'Статус', 'Карточка возобновлена контролирующим', actor);
      U.Model.log('reopen', a.id, 'Возобновлено: ' + a.regNo, actor);
    }
    U.Enrich.appeal(a, { log: false });
    U.App.refreshDrawer();
    U.UI.toast('Статус обновлён', 'ok');
  }

  function editForm(a, actor) {
    var body = U.el('div');
    body.innerHTML =
      '<div class="cols2">' + U.UI.field('ФИО заявителя', '<input name="fullName" value="' + U.esc(a.fullName || '') + '">') +
      U.UI.field('Адрес', '<input name="address" value="' + U.esc(a.address || '') + '">') +
      U.UI.field('Телефон', '<input name="phone" id="ed-phone" value="' + U.esc(a.phone || '') + '">') +
      U.UI.field('E-mail', '<input name="email" value="' + U.esc(a.email || '') + '">') +
      U.UI.field('Тема (ручная корректировка)', U.UI.select('category', U.DICT.CATEGORIES, a.category)) +
      U.UI.field('Исполнитель', U.UI.select('dept', U.DICT.DEPARTMENTS, a.dept)) +
      U.UI.field('Приоритет', U.UI.select('priority', ['Критический', 'Высокий', 'Обычный', 'Низкий'].map(function (x) { return { id: x, name: x }; }), a.priority)) +
      U.UI.field('Дата приёма', '<input type="date" name="incomingDate" value="' + U.esc(a.incomingDate || '') + '">') +
      U.UI.field('Канал', U.UI.select('channel', U.DICT.CHANNELS, a.channel)) +
      U.UI.field('Результат проверки (для шаблона ответа)', '<input name="fix" value="' + U.esc(a.fix || '') + '" placeholder="например: замена участка теплотрассы выполнена 12.12.2026">') +
      '</div>' + U.UI.field('Текст обращения', '<textarea name="text" rows="7">' + U.esc(a.text || '') + '</textarea>');
    U.UI.modal({ title: 'Корректировка карточки ' + a.regNo, content: body,
      buttons: [{ label: 'Отмена', class: 'btn-ghost' }, { label: 'Сохранить и пересчитать', class: 'btn-primary', onClick: function (b) {
        var get = function (k) { var n = b.querySelector('[name=' + k + ']'); return n ? n.value.trim() : ''; };
        U.Model.update(a.id, {
          fullName: get('fullName'), address: get('address'), phone: U.maskPhone(get('phone')), email: get('email'),
          fix: get('fix'), text: get('text'), incomingDate: get('incomingDate') || a.incomingDate, channel: get('channel')
        }, actor, true);
        U.Model.update(a.id, { category: get('category'), categoryManual: get('category') !== a.category }, actor, true);
        U.Model.update(a.id, { dept: get('dept'), deptManual: true }, actor, true);
        U.Model.update(a.id, { priority: get('priority'), priorityManual: get('priority') !== a.priority }, actor, true);
        a.category = get('category'); a.categoryManual = true;
        a.dept = get('dept'); a.deptManual = true;
        a.priority = get('priority'); a.priorityManual = true;
        U.Enrich.appeal(a, { log: false });
        U.Enrich.groups();
        a.deadlineManual = !U.DICT.SLA_FAST[a.priority] && get('priority') ? false : a.deadlineManual;
        U.Model.pushEvent(a, 'Правка', 'Данные карточки изменены вручную; автоматика пересчитала срок и группу', actor);
        U.Model.log('edit', a.id, 'Правка карточки ' + a.regNo, actor);
        U.Model.save(); U.App.refreshDrawer(); U.UI.toast('Сохранено, автопересчёт выполнен', 'ok');
      } }] });
  }

  function rejectForm(a, actor) {
    var body = U.el('div');
    body.innerHTML = U.UI.field('Основание отказа / переадресации', U.UI.select('reason', U.DICT.REASONS.map(function (x) { return { id: x, name: x }; }), U.DICT.REASONS[0])) +
      U.UI.field('Пояснение для заявителя', '<textarea name="cm" rows="4" placeholder="что именно ответить: куда обратиться, какие нормы применимы"></textarea>') +
      '<p class="tiny muted">Отказ оформляется по ст. 11 № 59-ФЗ; проект письма генерируется автоматически и сохраняется в карточке.</p>';
    U.UI.modal({ title: 'Отказ по обращению ' + a.regNo, content: body,
      buttons: [{ label: 'Отмена', class: 'btn-ghost' }, { label: 'Оформить отказ', class: 'btn-danger', onClick: function (b) {
        var reason = b.querySelector('[name=reason]').value, cm = b.querySelector('[name=cm]').value.trim();
        var draft = U.Reply.draft(a, { result: a.anonymous ? 'anon' : 'repeat', extra: cm, app: reason });
        U.Model.update(a.id, { status: 'rejected', terminal: true, closedDate: U.toISO(U.today()), answerDate: U.toISO(U.today()),
          answerText: draft.text, answerSubject: draft.subject, rejectReason: reason, adminComment: cm }, actor);
        U.Model.pushEvent(a, 'Отказ', 'Основание: ' + reason + (cm ? ' · ' + cm : ''), actor);
        U.Model.log('reject', a.id, 'Отказ по ' + a.regNo + ': ' + reason, actor);
        U.Enrich.appeal(a, { log: false });
        U.App.refreshDrawer(); U.UI.toast('Отказ оформлен, проект письма сохранён', 'warn');
      } }] });
  }

  function printCard(a) {
    var w = window.open('', '_blank', 'width=840,height=900');
    if (!w) { U.UI.toast('Разрешите всплывающие окна', 'warn'); return; }
    w.document.write('<html><head><meta charset="utf-8"><title>' + U.esc(a.regNo) + '</title><style>body{font:13px/1.6 "Times New Roman",serif;max-width:760px;margin:auto;padding:24px}.who{text-align:right}table{border-collapse:collapse;width:100%}td,th{border:1px solid #333;padding:3px}</style></head><body>' +
      U.Reply.cardHtml(a) + '</body></html>');
    w.document.close(); setTimeout(function () { w.print(); }, 250);
  }

  function currentDoc(a, host) {
    if (docTab === 'reply') return '<h4>' + U.esc(host.querySelector('#draft-subj') ? host.querySelector('#draft-subj').value : U.Reply.draft(a).subject) + '</h4><p>' +
      U.esc(host.querySelector('#draft-text') ? host.querySelector('#draft-text').value : U.Reply.draft(a).text).replace(/\n/g, '<br>') + '</p>';
    if (docTab === 'memo') return '<pre>' + U.esc(U.Reply.memo(a)) + '</pre>';
    if (docTab === 'notify') return '<p>' + U.esc(U.Reply.notify(a, stageKey(a))) + '</p>';
    return U.Reply.cardHtml(a);
  }
  function printDoc(a, host) {
    var w = window.open('', '_blank', 'width=840,height=900');
    if (!w) { U.UI.toast('Разрешите всплывающие окна', 'warn'); return; }
    w.document.write('<html><head><meta charset="utf-8"><title>Документ ' + U.esc(a.regNo) + '</title>' +
      '<style>body{font:13.5px/1.7 "Times New Roman",serif;max-width:760px;margin:auto;padding:28px}h4{text-align:center}pre{font:12px/1.5 monospace;white-space:pre-wrap}</style></head><body>' +
      currentDoc(a, host) + '</body></html>');
    w.document.close(); setTimeout(function () { w.print(); }, 250);
  }
  function downloadDoc(a, host) {
    U.Reply.downloadDoc((docTab === 'reply' ? 'Ответ_' : docTab === 'memo' ? 'Поручение_' : 'Карточка_') + a.regNo.replace(/[^0-9A-Za-zА-Яа-я-]/g, ''), currentDoc(a, host));
    U.Model.log('download_doc', a.id, 'Выгружен .doc (' + docTab + '): ' + a.regNo, U.Auth.session);
    U.UI.toast('Файл .doc сохранён', 'ok');
  }
})(window.G);

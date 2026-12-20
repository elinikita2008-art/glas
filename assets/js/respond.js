/* ============================================================
   respond.js — автоматическая подготовка документов:
   • проект официального ответа заявителю (шаблон + нормативные ссылки)
   • служебная записка-поручение исполнителю
   • короткое уведомление заявителю (СМС/e-mail)
   • печатная карточка регистрации, печатный реестр, отчёт
   • экспорт в .doc (Word открывается из HTML)
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var R = {}, T = function () { return U.DICT.TEMPLATES; };

  R.fill = function (tpl, map) {
    return String(tpl || '').replace(/\{(\w+)\}/g, function (_, k) { return map[k] !== undefined ? map[k] : ''; });
  };

  /** Общая база подстановок из обращения */
  function ctx(a, extra) {
    var cat = U.Model.category(a.category), dept = U.Model.department(a.dept), st = U.Model.state.settings;
    var m = {
      name: a.fullName && !a.anonymous ? U.shortFio(a.fullName) : 'Уважаемый заявитель',
      regno: a.regNo,
      date: U.dfmt(a.incomingDate),
      topic: (a.topicShort || cat.name).toLowerCase(),
      dept: dept.name,
      address: a.address || 'указанный адрес',
      contact: a.email ? 'на электронную почту ' + a.email : (a.address ? 'почтой по адресу ' + a.address : 'нарочно'),
      phone: dept.phone,
      year: st.year,
      plan: a.planDate || U.dfmt(U.SLA.nextWorkingDay(U.addDays(U.fromISO(a.deadline) || U.today(), 20))),
      fix: a.fix || 'устранение замечаний выполнено',
      result: '',
      comment: ''
    };
    return Object.assign(m, extra || {});
  }

  /** Проект ответа заявителю */
  R.draft = function (a, opts) {
    opts = opts || {};
    var cat = U.Model.category(a.category), t = T(), m = ctx(a);
    if (opts.result === 'no') m.result = t.resultNo;
    else if (opts.result === 'part') m.result = t.resultPart;
    else m.result = R.fill(t.resultYes, m);

    if (a.anonymous) {
      return {
        subject: 'Обращение № ' + a.regNo + ' — без ответа (ст. 11 № 59-ФЗ)',
        text: [R.fill(t.anonReject, m), '', R.fill(t.legal[cat.id] || t.legal.other, m)].join('\n')
      };
    }
    if (opts.result === 'repeat') {
      return {
        subject: 'Обращение № ' + a.regNo + ' — повторное, ответ дан ранее',
        text: [R.fill(t.greeting, m), '', R.fill(t.repeatReject, m), '', R.fill(t.legal[cat.id] || t.legal.other, m), '',
               R.fill(t.closing, m), '', R.fill(t.sign.text, { post: t.sign.post, signer: t.sign.name })].join('\n')
      };
    }
    var body = R.fill(t.body[cat.id] || t.body.other, m);
    var para = [];
    para.push(R.fill(t.greeting, m));
    para.push('');
    para.push(R.fill(t.intro, m));
    para.push(body);
    if (opts.extra) para.push(opts.extra);
    para.push(R.fill(t.legal[cat.id] || t.legal.other, m));
    para.push('');
    para.push(R.fill(t.closing, m));
    para.push('');
    para.push('Приложение: ' + (opts.app || 'материалы проверки, ' + (a.photos ? a.photos + ' фото' : 'акт обследования')) + '.');
    para.push('');
    var sign = a.priority === 'Критический' ? { post: 'Глава администрации Семикаракорского района', signer: 'В. Ф. Рогучий' }
                                            : { post: T().sign.post, signer: T().sign.name };
    para.push(R.fill(t.sign.text, sign));
    return { subject: 'Ответ на обращение № ' + a.regNo + ' (' + cat.name + ')', text: para.join('\n') };
  };

  /** Служебное поручение исполнителю (формируется автоматически при регистрации) */
  R.memo = function (a) {
    var cat = U.Model.category(a.category), dept = U.Model.department(a.dept), m = ctx(a);
    var t = T();
    return [
      'СЛУЖЕБНОЕ ПОРУЧЕНИЕ (сформировано автоматически в ИАС «ГЛАС»)',
      'Обращение № ' + a.regNo + ' от ' + U.dfmt(a.incomingDate) + ' — ' + cat.name.toUpperCase(),
      'Исполнитель: ' + dept.name + ' (' + dept.head + ')',
      'Приоритет: ' + a.priority + '. Срок ответа: ' + U.dfmt(a.deadline) + ' (' + (a.slaDays || 30) + ' кал. дней' + (a.movedDeadline ? ', перенесён на рабочий день' : '') + ').',
      '',
      'Краткое содержание: ' + (a.digest || U.NLP.digest(a.text, 2)),
      '',
      'Поручаю:',
      '1) провести проверку изложенных фактов по адресу ' + (a.address || 'указанному') + ' в срок до ' + U.dfmt(U.toISO(U.addDays(U.fromISO(a.incomingDate) || U.today(), 10))) + ';',
      '2) при подтверждении фактов подготовить проект ответа с указанием принятых мер;',
      '3) при отнесении вопроса к иной компетенции — направить обращение по подведомственности (ст. 8 № 59-ФЗ) в трёхдневный срок и уведомить заявителя;',
      '4) результат внести в карточку обращения № ' + a.regNo + ' системы «ГЛАС».',
      '',
      R.fill(t.sign.text, { post: 'Начальник общего отдела', signer: dept.headOfOffice || U.Model.department('office').head })
    ].join('\n');
  };

  /** Короткое уведомление заявителю (СМС/e-mail/сайт) */
  R.notify = function (a, stage) {
    var map = {
      reg: 'Ваше обращение зарегистрировано. № ' + a.regNo + '. Срок ответа — до ' + U.dfmt(a.deadline) + '. Статус: интернет-приёмная, проверьте по номеру.',
      work: 'Обращение № ' + a.regNo + ' передано в работу: ' + U.Model.department(a.dept).name + '.',
      soon: 'Напоминание: срок ответа по обращению № ' + a.regNo + ' истекает ' + U.dfmt(a.deadline) + '.',
      over: 'Контроль: срок ответа по обращению № ' + a.regNo + ' просрочен. Принято решение об эскалации.',
      ext: 'Срок ответа по обращению № ' + a.regNo + ' продлён до ' + U.dfmt(a.deadline) + ' о чём вы уведомляетесь.',
      ans: 'Ответ на обращение № ' + a.regNo + ' направлен ' + (a.answerDate ? U.dfmt(a.answerDate) : 'сегодня') + '.'
    };
    return map[stage] || map.reg;
  };

  /* ---------- печатные формы ---------- */
  R.cardHtml = function (a) {
    var cat = U.Model.category(a.category), dept = U.Model.department(a.dept), st = U.Model.state.settings;
    return '<div class="print-doc"><div class="who">' + U.esc(st.org) + '<br>общий отдел<br>тел. ' + U.esc(dept.phone) + '</div>' +
      '<h4>КАРТОЧКА РЕГИСТРАЦИИ ОБРАЩЕНИЯ № ' + U.esc(a.regNo) + '</h4>' +
      '<p><b>Дата приёма:</b> ' + U.dfmt(a.incomingDate) + ' &nbsp; <b>Канал:</b> ' + U.esc(channelName(a.channel)) + '<br>' +
      '<b>Заявитель:</b> ' + U.esc(a.fullName || 'анонимно') + ', ' + U.esc(a.phone || '') + ' ' + U.esc(a.email || '') + '<br>' +
      '<b>Адрес:</b> ' + U.esc(a.address || '—') + '<br>' +
      '<b>Тема (определена автоматически):</b> ' + U.esc(cat.name) + ', достоверность ' + Math.round((a.confidence || 0) * 100) + '%<br>' +
      '<b>Исполнитель:</b> ' + U.esc(dept.name) + ' (' + U.esc(dept.head) + ')<br>' +
      '<b>Приоритет:</b> ' + U.esc(a.priority) + ' &nbsp; <b>Срок ответа:</b> ' + U.dfmt(a.deadline) + '<br>' +
      '<b>Статус:</b> ' + U.esc(U.Model.statusName(a.status)) + '</p>' +
      '<p><b>Содержание:</b><br>' + U.esc(a.text) + '</p>' +
      '<p class="qr-note">' + U.esc(a.regNo) + '</p>' +
      '<p>Карточка сформирована автоматически в ' + U.esc(st.short) + ' ' + U.tfmt(new Date().toISOString()) + '</p></div>';
  };

  R.registryHtml = function (list, title) {
    var st = U.Model.state.settings;
    var rows = list.map(function (a, i) {
      return '<tr><td>' + (i + 1) + '</td><td>' + U.esc(a.regNo) + '</td><td>' + U.dfmt(a.incomingDate) + '</td><td>' + U.esc(a.fullName || 'анонимно') +
        '</td><td>' + U.esc(U.Model.category(a.category).name) + '</td><td>' + U.esc(U.Model.department(a.dept).name) +
        '</td><td>' + U.esc(U.Model.statusName(a.status)) + '</td><td>' + U.dfmt(a.deadline) + '</td><td>' + (a.overdueDays ? 'просрочено ' + a.overdueDays : 'в сроке') + '</td></tr>';
    }).join('');
    return '<div class="print-doc"><h4>' + U.esc(title || 'РЕЕСТР ОБРАЩЕНИЙ ГРАЖДАН') + '</h4><p>' + U.esc(st.org) + ', период: ' +
      U.dfmt(list.length ? list[list.length - 1].incomingDate : '') + ' — ' + U.dfmt(list.length ? list[0].incomingDate : '') +
      '. Всего записей: ' + list.length + '.</p><table border="1" cellspacing="0" cellpadding="4" style="border-collapse:collapse;width:100%;font-size:11pt">' +
      '<tr><th>№</th><th>Рег. номер</th><th>Дата</th><th>Заявитель</th><th>Тема</th><th>Исполнитель</th><th>Статус</th><th>Срок</th><th>Контроль</th></tr>' +
      rows + '</table><p>Сформировано автоматически в ' + U.esc(st.short) + ' — ' + U.tfmt(new Date().toISOString()) + '. Подпись: ______________</p></div>';
  };

  function channelName(id) {
    var c = U.DICT.CHANNELS.filter(function (x) { return x.id === id; })[0];
    return c ? c.name : id;
  }
  R.channelName = channelName;

  /** Скачать как .doc (Word читает HTML) */
  R.downloadDoc = function (filename, bodyHtml) {
    var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8"><title>' + U.esc(filename) + '</title>' +
      '<style>@page{size:A4;margin:2cm}body{font:14pt/1.5 "Times New Roman",serif}h1,h4{font-family:"Times New Roman",serif}table{border-collapse:collapse}td,th{border:1px solid #333;padding:4px;font-size:11pt}</style>' +
      '</head><body>' + bodyHtml + '</body></html>';
    U.download(filename + '.doc', html, 'application/msword;charset=utf-8');
  };

  U.Reply = R;
})(window.G);

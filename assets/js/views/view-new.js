/* ============================================================
   views/view-new.js — приём и регистрация обращения.
   Автоматика «на лету»: классификация темы, подбор исполнителя,
   приоритет, срок по 59-ФЗ, извлечение реквизитов, поиск дублей,
   краткое содержание и подсказка ответа.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  U.Views = U.Views || {};
  var V = {};

  V.render = function () {
    var st = U.Model.state.settings;
    var wrap = U.el('div');
    wrap.innerHTML =
      head() +
      '<div class="cols2" style="align-items:start">' +
        '<div class="stack">' + formBlock() + '</div>' +
        '<div class="stack" id="auto-side">' + autoPlaceholder() + '</div>' +
      '</div>';
    bind(wrap);
    return wrap;
  };

  function head() {
    var citizen = !U.Auth.session;
    return '<div class="page-head"><div><h1>Приём обращения</h1>' +
      '<div class="page-sub">' + (citizen
        ? 'Заполните форму — обращение зарегистрируется автоматически, вы получите номер для отслеживания статуса.'
        : 'Ручная регистрация письменного/устного обращения. Все реквизиты система рассчитает сама.') +
      '</div></div>' +
      '<div class="row no-print">' +
        '<button class="btn btn-ghost btn-sm' + (citizen ? '' : ' hidden') + '" id="btn-as-spec">Войти как специалист</button>' +
        '<button class="btn btn-sm" id="btn-demo">Заполнить примером</button>' +
        '<button class="btn btn-sm" id="btn-wizard">Ассистент описания</button>' +
      '</div></div>';
  }

  function formBlock() {
    var D = U.DICT;
    var today = U.toISO(U.today());
    var logged = U.Auth.session;
    return '<div class="card">' +
      '<div class="card-head"><h3>Данные заявителя</h3><span class="tiny muted">обязательно *</span></div>' +
      '<div class="cols2">' +
        fld('ФИО *', '<input name="fullName" id="f-name" placeholder="Иванова Пётр Сергеевич" autocomplete="name">', 'авто-формат регистра: каждое слово с большой буквы') +
        fld('Тип заявителя', '<select name="personType"><option value="fiz">Физическое лицо</option><option value="legal">Юридическое лицо / ИП</option><option value="collective">Коллективное (группа лиц)</option><option value="anon">Анонимное</option></select>') +
      '</div>' +
      '<div class="cols2">' +
        fld('Телефон', '<input name="phone" id="f-phone" inputmode="tel" placeholder="+7 (___) ___-__-__">', 'маска +7 (999) 123-45-67 — введите цифры') +
        fld('E-mail', '<input name="email" id="f-email" type="email" placeholder="name@mail.ru">') +
      '</div>' +
      fld('Адрес (где проблема)', '<input name="address" id="f-addr" placeholder="г. Семикаракорск, ул. Шолохова, д. 45">', 'населённый пункт определяется по справочнику района') +
      '<div class="cols3">' +
        fld('Дата приёма', '<input name="incomingDate" id="f-date" type="date" value="' + today + '">') +
        fld('Канал поступления', '<select name="channel" id="f-ch">' + D.CHANNELS.map(function (c) { return '<option value="' + c.id + '">' + c.name + '</option>'; }).join('') + '</select>') +
        (logged ? fld('Принял', '<input name="acceptedBy" value="' + U.esc(logged.name) + '" readonly>') : '') +
      '</div>' +
      fld('Текст обращения *', '<textarea name="text" id="f-text" rows="9" placeholder="Опишите проблему: что происходит, где, с какого времени, что уже предпринимали, чего вы просите."></textarea>' +
        '<div class="row between tiny muted" style="margin-top:4px"><span id="text-meta">0 символов · 0 слов</span><span id="text-score"></span></div>',
        'чем конкретнее адрес и даты — тем лучше сработает автоматика') +
      '<div class="row end no-print">' +
        '<button class="btn btn-ghost" id="btn-clear">Очистить</button>' +
        '<button class="btn btn-primary" id="btn-register">Зарегистрировать обращение</button>' +
      '</div>' +
    '</div>';
  }

  function fld(label, input, hint) { return U.UI.field(label, input, hint); }

  function autoPlaceholder() {
    return '<div class="card"><div class="card-head"><h3>Автопилот</h3><span class="tiny muted">обновляется при вводе</span></div>' +
      '<p class="muted tiny">Начните печатать текст обращения: система сама определит тему, подразделение-исполнитель, приоритет и срок ответа по № 59-ФЗ, найдёт похожие обращения и подготовит проект ответа.</p>' +
      U.UI.empty('⚙', 'Пока нет данных', 'Заполните текст — автоматика включится') + '</div>';
  }

  /* ---------- живой пересчёт ---------- */
  function collect(root) {
    var v = {};
    ['fullName','personType','phone','email','address','incomingDate','channel','text'].forEach(function (k) {
      var n = root.querySelector('[name=' + k + ']'); if (n) v[k] = n.value.trim();
    });
    return v;
  }

  function bind(root) {
    var side = root.querySelector('#auto-side');
    var ta = root.querySelector('#f-text');
    var deb = U.debounce(function () { live(root, side); }, 380);

    var phone = root.querySelector('#f-phone'); U.applyPhoneMask(phone);
    var name = root.querySelector('#f-name');
    name.addEventListener('blur', function () { name.value = U.fixFio(name.value); live(root, side); });
    ta.addEventListener('input', function () {
      var n = ta.value.length, w = ta.value.trim().split(/\s+/).filter(Boolean).length;
      root.querySelector('#text-meta').textContent = n + ' символов · ' + w + ' слов';
      var q = U.clamp((n - w * 2) / 40, 0, 1);
      root.querySelector('#text-score').textContent = q > 0.75 ? 'отличная детализация' : q > 0.4 ? 'достаточная детализация' : 'добавьте адрес и факты';
      root.querySelector('#text-score').style.color = q > 0.4 ? 'var(--accent)' : 'var(--warn)';
      deb();
    });
    ['email','address','incomingDate','channel','personType'].forEach(function (k) {
      var n = root.querySelector('[name=' + k + ']');
      if (n) n.addEventListener('change', function () { live(root, side); });
    });

    root.querySelector('#btn-demo').addEventListener('click', function () {
      ta.value = 'Уже третью неделю в доме по улице Шолохова, 45 нет горячей воды, в квартирах холодно, дети болеют. Управляющая компания «Донсервис» ответов не даёт, заявки игнорирует. Прошу разобраться и заставить управляющую компанию восстановить горячее водоснабжение, а также сделать перерасчёт платы за отопление.';
      name.value = 'Кравцова Наталья Ивановна';
      phone.value = '+7 (928) 145-67-89';
      root.querySelector('[name=address]').value = 'г. Семикаракорск, ул. Шолохова, д. 45';
      root.querySelector('#f-email').value = 'kravtsova@example.local';
      root.querySelector('#text-meta').textContent = ta.value.length + ' символов · ' + ta.value.trim().split(/\s+/).length + ' слов';
      live(root, side);
    });
    root.querySelector('#btn-as-spec').addEventListener('click', function () { U.Auth.loginForm(function () { U.Views.new_(); }); });
    root.querySelector('#btn-wizard').addEventListener('click', function () { wizard(ta, function () { live(root, side); }); });
    root.querySelector('#btn-clear').addEventListener('click', function () {
      ['f-name','f-phone','f-email','f-addr','f-text'].forEach(function (id) { root.querySelector('#' + id).value = ''; });
      side.innerHTML = autoPlaceholder();
    });
    root.querySelector('#btn-register').addEventListener('click', function () {
      var v = collect(root);
      var errs = [];
      if (v.personType !== 'anon' && !U.isFio(v.fullName)) errs.push('укажите ФИО заявителя (не менее 5 букв)');
      if (v.personType !== 'anon' && !U.isPhone(v.phone) && !U.isEmail(v.email)) errs.push('нужен телефон или e-mail для ответа');
      if (v.text.replace(/\s/g, '').length < 40) errs.push('текст обращения слишком короткий (минимум 40 знаков)');
      if (errs.length) { U.UI.toast('Не заполнено: ' + errs.join('; '), 'err'); return; }
      register(v, root);
    });
  }

  var latestDraft = { text: '' }, probe_incoming = {};
  function live(root, side) {
    try { return liveInner(root, side); }
    catch (e) {
      console.error('[ГЛАС] сбой автопилота', e);
      side.innerHTML = '<div class="card"><h3>Автопилот</h3><p class="tiny mono">Ошибка модуля: ' + U.esc(e.message) + '</p></div>';
      return;
    }
  }
  function liveInner(root, side) {
    var v = collect(root);
    if (v.text.replace(/\s/g, '').length < 15) {
      side.innerHTML = autoPlaceholder();
      return;
    }
    var probe = Object.assign({}, v, { id: '__probe__' });
    var c = U.NLP.classify(probe.text, { minScore: 1.0, minConf: U.Model.state.settings.classifyThreshold });
    var cat = U.Model.category(c.main.id);
    var dept = U.Model.department(cat.dept);
    var pr = U.NLP.priority(probe.text, { collective: probe.personType === 'collective' });
    var ex = U.NLP.extract(probe.text);
    var sla = U.SLA.compute(probe.incomingDate, pr.label);
    var dups = U.Sim.find(probe.text, null, 3);
    var tone = U.NLP.tone(probe.text);
    var digest = U.NLP.digest(probe.text, 2);
    var score = U.clamp(Math.round(45 + v.text.length / 8 + (v.address ? 12 : 0) + (ex.phone ? 6 : 0) + (ex.email ? 5 : 0) + c.score * 4), 20, 98);

    side.innerHTML =
      '<div class="card"><div class="card-head"><h3>Автопилот распознал</h3>' + U.UI.chip('качество', score + '%', score > 70 ? 'chip-ok' : '') + '</div>' +
      '<div class="ai-box"><h4>⚙ Тема обращения · ' + Math.round(c.main.confidence * 100) + '% достоверности</h4>' +
      '<div style="font-size:16px;font-weight:700">' + U.esc(cat.name) + '</div>' +
      '<div class="conf"><span class="conf-bar"><i style="width:' + Math.round(c.main.confidence * 100) + '%"></i></span> версия классификатора v2 (14 тем, ' + idfInfo() + ' слов)</div>' +
      (c.alt.length > 1 ? '<div class="tiny muted" style="margin-top:6px">Альтернативы: ' + c.alt.slice(1, 4).map(function (a) { return U.esc(a.name) + ' <b>' + Math.round(a.score * 10) / 10 + '</b>'; }).join(' · ') + '</div>' : '') +
      (c.words.length ? '<div class="pill-list" style="margin-top:8px">' + c.words.slice(0, 7).map(function (w) { return '<span class="chip">#' + U.esc(w) + '</span>'; }).join('') + '</div>' : '') +
      '</div>' +

      '<dl class="kv-list" style="margin-top:14px">' +
        '<dt>Исполнитель</dt><dd><b>' + U.esc(dept.name) + '</b><br><span class="tiny muted">' + U.esc(dept.head) + ' · ' + U.esc(dept.phone) + ' · ' + U.esc(dept.hours) + '</span></dd>' +
        '<dt>Приоритет</dt><dd>' + U.UI.prBadge(pr.label) + ' <span class="tiny muted">' + pr.reasons.map(U.esc).join(' · ') + '</span></dd>' +
        '<dt>Срок ответа</dt><dd><b>' + U.dfmt(sla.deadline) + '</b> <span class="tiny muted">' + U.esc(sla.note) + (sla.moved ? ' · перенос выходного → рабочий день' : '') + '</span></dd>' +
        '<dt>Тон</dt><dd>' + U.esc(tone.name) + '</dd>' +
        '<dt>Реквизиты из текста</dt><dd>' + extractedChips(ex, v) + '</dd>' +
      '</dl>' +
      '<hr class="hr">' +
      '<div><b class="tiny" style="text-transform:uppercase;letter-spacing:.04em;color:var(--ink-3)">Краткое содержание (автоматически)</b>' +
      '<p style="margin-top:6px;font-size:14px">' + U.esc(digest) + '</p></div>' +
      (dups.length ? dupBlock(dups) : '<p class="tiny muted">Похожих обращений не найдено — обращение уникально (порог ' + Math.round(U.Model.state.settings.dupThreshold * 100) + '%).</p>') +
      '<div class="row end">' + U.UI.autoTag('тема') + U.UI.autoTag('исполнитель') + U.UI.autoTag('срок') + U.UI.autoTag('приоритет') + '</div>' +
      '</div>' +
      previewCard(probe, c, cat, dept, pr, sla, score);
    var cd = side.querySelector('#btn-copy-draft');
    if (cd) cd.addEventListener('click', function () { U.copy(latestDraft.text).then(function () { U.UI.toast('Черновик скопирован', 'ok'); }); });
    var dd = side.querySelector('#btn-doc-draft');
    if (dd) dd.addEventListener('click', function () {
      U.Reply.downloadDoc('Проект_ответа_новый',
        '<h4>БЛАНК</h4><p>' + U.esc(latestDraft.text).replace(/\n/g, '<br>') + '</p>');
    });
  }

  function extractedChips(ex, v) {
    var arr = [
      'ФИО: ' + (ex.fullName || (v.fullName ? 'указано вручную' : '—')),
      'телефон: ' + (ex.phone || (v.phone ? 'указан вручную' : '—')),
      'e-mail: ' + (ex.email || (v.email ? 'указан вручную' : '—')),
      'адрес: ' + (ex.address || ex.settlement || (v.address ? 'указан вручную' : '—'))
    ];
    if (ex.personType === 'legal') arr.push('юрлицо: ' + (ex.org || ''));
    if (ex.collective) arr.push('признак коллективного');
    if (ex.repeat) arr.push('признак повторного обращения');
    if (ex.dateMention) arr.push('дата в тексте: ' + ex.dateMention);
    return arr.map(function (x) { return '<span class="chip">' + U.esc(x) + '</span>'; }).join(' ');
  }

  function idfInfo() { var n = 0; U.DICT.CATEGORIES.forEach(function (c) { n += c.kw.length + (c.ph || []).length; }); return n; }

  function dupBlock(dups) {
    return '<div class="card" style="margin-top:12px;background:#fff8ec;border-color:#f2dfb6"><div class="card-head"><h4>⚠ Возможные дубли и коллективные</h4></div>' +
      dups.map(function (d) {
        return '<div class="row between" style="padding:6px 0;border-bottom:1px dashed #eedfc0">' +
          '<span><a href="#/appeal/' + d.id + '" class="mono">' + U.esc(d.regNo) + '</a> <span class="tiny">' + U.esc(d.name) + ', ' + U.dfmt(d.date) + '</span></span>' +
          '<b class="' + (d.score > 0.6 ? 'chip chip-danger' : '') + '" style="color:var(--danger)">' + Math.round(d.score * 100) + '% совпадения</b></div>';
      }).join('') +
      '<p class="tiny muted">При регистрации система объединит их в группу, присвоит головному обращению статус коллективного и повысит приоритет.</p></div>';
  }

  function previewCard(v, c, cat, dept, pr, sla, score) {
    var draft = null;
    draft = U.Reply.draft({
      regNo: 'ОГ-' + new Date().getFullYear() + '-XXXXXX', fullName: v.fullName || 'гражданин', incomingDate: v.incomingDate,
      category: cat.id, dept: dept.id, address: v.address, email: v.email, priority: pr.label, deadline: sla.deadline, text: v.text
    }, { fix: 'будет указано исполнителем' });
    latestDraft = draft;
    return '<div class="card"><div class="card-head"><h3>Проект ответа (черновик автоматически)</h3><span class="tiny muted">можно править перед отправкой</span></div>' +
      '<div class="appeal-text" style="font-size:13.5px;max-height:280px;overflow:auto">' + U.esc(draft.text).replace(/\n/g, '<br>') + '</div>' +
      '<div class="row end" style="margin-top:10px"><button class="btn btn-sm" id="btn-copy-draft">Скопировать черновик</button>' +
      '<button class="btn btn-sm" id="btn-doc-draft">Скачать .doc</button></div></div>';
  }

  /* ---------- регистрация ---------- */
  function register(v, root) {
    var a = U.Model.addAppeal({
      incomingDate: v.incomingDate || U.toISO(U.today()),
      channel: v.channel,
      fullName: v.personType === 'anon' ? '' : v.fullName,
      anonymous: v.personType === 'anon',
      personType: v.personType,
      phone: v.phone, email: v.email, address: v.address, text: v.text,
      status: 'new', source: U.Auth.session ? 'manual' : 'web',
      acceptedBy: U.Auth.session ? U.Auth.session.name : 'интернет-приёмная'
    }, U.Auth.session || { name: 'интернет-приёмная (авто)', role: 'guest' });
    U.Enrich.appeal(a);
    U.Enrich.groups();
    U.Model.update(a.id, {}, U.Auth.session);
    U.Model.pushEvent(a, 'Автоматика', 'Классификатор: ' + U.Model.category(a.category).name + ' (' + Math.round(a.confidence * 100) + '%). Исполнитель: ' +
      U.Model.department(a.dept).name + '. Срок: ' + U.dfmt(a.deadline) + '.', null, true);
    U.Model.save();
    showResult(a, v);
  }

  function showResult(a) {
    U.UI.modal({
      title: 'Обращение зарегистрировано',
      content: '<div class="center" style="padding:6px 0 2px"><div class="tiny muted">Сохраните номер для проверки статуса</div>' +
        '<div class="mono" style="font-size:26px;font-weight:800;letter-spacing:.04em;margin:8px 0">' + U.esc(a.regNo) + '</div>' +
        '<div class="pill-list" style="justify-content:center"><span class="chip">тема: ' + U.esc(U.Model.category(a.category).name) + '</span>' +
        '<span class="chip">исполнитель: ' + U.esc(U.Model.department(a.dept).name) + '</span>' +
        '<span class="chip">срок: ' + U.dfmt(a.deadline) + '</span></div></div>' +
        '<hr class="hr"><p class="tiny muted">Контрольная цифра в номере проверяется при поиске — ошибочный номер система не примет. ' +
        (a.groupSize > 1 ? 'Найдено похожих обращений: ' + a.groupSize + ' — объединено в группу, приоритет повышен.' : 'Похожих обращений нет.') + '</p>' +
        '<div class="ai-box"><h4>Что дальше (автоплан)</h4><ol class="tiny">' +
        '<li>Общий отдел проверил комплектность — выполнено автоматически.</li>' +
        '<li>Поручение уйдёт в «' + U.esc(U.Model.department(a.dept).name) + '» с дедлайном обследования до ' + U.dfmt(U.toISO(U.addDays(U.fromISO(a.incomingDate), 10))) + '.</li>' +
        '<li>Ответ готовится шаблоном системы, редактируется исполнителем и направляется ' + (a.email ? 'на ' + U.esc(a.email) : 'почтой') + '.</li>' +
        '</ol></div>',
      buttons: [
        { label: 'Скопировать номер', onClick: function () { U.copy(a.regNo).then(function () { U.UI.toast('Номер скопирован', 'ok'); }); } },
        { label: 'Печатная карточка', onClick: function () { printCard(a); } },
        { label: 'Открыть карточку', class: 'btn-primary', onClick: function () { location.hash = '#/appeal/' + a.id; U.App.openAppealDrawer(a.id); } }
      ]
    });
    var host = U.$('#view');
    if (host) { /* обновить сайдбар автоматических данных */ }
  }

  function printCard(a) {
    var w = window.open('', '_blank', 'width=840,height=900');
    if (!w) { U.UI.toast('Браузер заблокировал окно печати — разрешите всплывающие окна', 'warn'); return; }
    w.document.write('<html lang="ru"><head><meta charset="utf-8"><title>Карточка ' + U.esc(a.regNo) + '</title>' +
      '<style>body{font:14px/1.6 "Times New Roman",serif;padding:28px;max-width:760px;margin:auto}h4{margin:12px 0}.who{text-align:right}</style></head><body>' +
      U.Reply.cardHtml(a) + '</body></html>');
    w.document.close();
    setTimeout(function () { w.print(); }, 250);
  }

  /* ---------- ассистент описания ---------- */
  function wizard(ta, done) {
    var qs = [
      ['Что произошло?', 'например: нет горячей воды / разбита дорога / свалка у реки'],
      ['Где именно?', 'населённый пункт, улица, дом, ориентир'],
      ['Как давно и кому мешает?', 'с какой даты, сколько людей страдает, были ли обращения ранее'],
      ['Что вы просите сделать?', 'восстановить, включить в программу, наказать, выдать справку…']
    ];
    var body = U.el('div');
    body.innerHTML = '<p class="tiny muted">Ответьте коротко — система соберёт связный текст и передаст его в форму. Эти же подсказки видит пользователь-заявитель.</p>' +
      qs.map(function (q, i) { return '<label class="field"><span>' + U.esc(q[0]) + '</span><textarea rows="2" data-q="' + i + '" placeholder="' + U.esc(q[1]) + '"></textarea></label>'; }).join('');
    U.UI.modal({
      title: 'Ассистент описания проблемы',
      content: body,
      buttons: [
        { label: 'Отмена', class: 'btn-ghost' },
        { label: 'Собрать текст', class: 'btn-primary', onClick: function () {
          var ans = U.$$('[data-q]', body).map(function (n) { return n.value.trim(); });
          if (!ans[0]) { U.UI.toast('Заполните первый вопрос', 'warn'); return false; }
          var text = 'В ' + (ans[1] || 'указанном месте') + ' ' + lower(ans[0]) + '. ' +
            (ans[2] ? ans[2] + '. ' : '') + (ans[3] ? 'Прошу: ' + lower(ans[3]) + '.' : '') +
            ' Прошу рассмотреть обращение и сообщить о принятом решении по указанному в форме адресу.';
          ta.value = text;
          ta.dispatchEvent(new Event('input'));
          U.UI.toast('Текст собран — проверяйте автоматику справа', 'ok');
          done();
        } }
      ]
    });
  }
  function lower(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; }

  U.Views.new_ = V;
  U.Views.new = function () { return V.render(); };
})(window.G);

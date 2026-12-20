/* ============================================================
   views/view-admin.js — администрирование: настройки автоматики,
   пользователи, справочники, журнал аудита, импорт CSV,
   резервные копии (JSON + контрольная сумма), сброс демо-данных.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  U.Views = U.Views || {};

  U.Views.admin = function () {
    var wrap = U.el('div');
    wrap.innerHTML = '<div class="page-head"><div><h1>Администрирование</h1><div class="page-sub">Полный доступ · ' +
      U.esc(U.Auth.session ? U.Auth.session.name : '') + '</div></div></div><div id="admin-tabs"></div>';
    U.UI.tabs(wrap.querySelector('#admin-tabs'), [
      { id: 'set', label: 'Настройки автоматики', render: settingsPane },
      { id: 'users', label: 'Пользователи', render: usersPane },
      { id: 'ref', label: 'Справочники', render: refsPane },
      { id: 'imp', label: 'Импорт CSV', render: importPane },
      { id: 'log', label: 'Журнал действий', render: logsPane },
      { id: 'bk', label: 'Резервные копии', render: backupPane }
    ]);
    return wrap;
  };

  /* ---------- настройки ---------- */
  function settingsPane() {
    var s = U.Model.state.settings, host = U.el('div');
    function row(label, input, hint) { return '<div class="row between" style="border-bottom:1px dashed var(--line);padding:9px 0"><div><b>' + label + '</b>' + (hint ? '<div class="tiny muted">' + hint + '</div>' : '') + '</div><div>' + input + '</div></div>'; }
    function sw(k, label, hint) { return row(label, '<label class="switch"><input type="checkbox" data-set="' + k + '"' + (s[k] ? ' checked' : '') + '></label>', hint); }
    host.innerHTML = '<div class="card"><div class="card-head"><h2>Реквизиты организации</h2></div><div class="cols2">' +
      U.UI.field('Наименование', '<input data-set="org" value="' + U.esc(s.org) + '">') +
      U.UI.field('Префикс регистрационного номера', '<input data-set="regPrefix" value="' + U.esc(s.regPrefix) + '" maxlength="4" style="width:100px">') +
      U.UI.field('Подписант (должность)', '<input data-set="headPost" value="' + U.esc(s.headPost) + '">') +
      U.UI.field('Подписант (ФИО)', '<input data-set="headName" value="' + U.esc(s.headName) + '">') +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Модули автоматизации</h2><span class="tiny muted">отключение любого модуля не ломает систему</span></div>' +
      sw('autoClassify', 'Автоклассификация темы обращения', 'модуль NLP: 14 тем, словарь + биграммы + IDF') +
      sw('autoRoute', 'Автоназначение исполнителя', 'тема → подразделение по справочнику') +
      sw('autoDeadline', 'Авторасчёт срока ответа', '30 кал. дней + перенос с нерабочих дней') +
      sw('autoDuplicate', 'Поиск дублей и коллективных', 'символьные 4-шинглы + жаккард') +
      sw('notifyOverdue', 'Уведомлять о просрочках', 'Notification API, если браузер разрешает') +
      '<div class="cols3" style="margin-top:12px">' +
      U.UI.field('Предельный срок ответа, дней', '<input type="number" min="7" max="90" data-set="slaDays" value="' + s.slaDays + '">') +
      U.UI.field('Порог уверенности темы', '<input type="number" step="0.01" min="0.05" max="0.9" data-set="classifyThreshold" value="' + s.classifyThreshold + '">') +
      U.UI.field('Порог сходства дублей', '<input type="number" step="0.01" min="0.2" max="0.95" data-set="dupThreshold" value="' + s.dupThreshold + '">') +
      '</div>' +
      '<div class="row end"><button class="btn btn-primary" id="save-set">Сохранить настройки</button>' +
      '<button class="btn" id="test-set">Проверить на 5 обращениях</button></div></div>';

    setTimeout(function () {
      host.querySelector('#save-set').addEventListener('click', function () {
        U.$$('[data-set]', host).forEach(function (n) {
          var k = n.getAttribute('data-set');
          s[k] = n.type === 'checkbox' ? n.checked : (n.type === 'number' ? parseFloat(n.value) || s[k] : n.value);
        });
        U.Model.log('settings', null, 'Изменены параметры автоматики', U.Auth.session);
        U.Model.save(); U.UI.toast('Настройки сохранены', 'ok');
      });
      host.querySelector('#test-set').addEventListener('click', function () {
        var sample = U.Model.appeals().slice(0, 5).map(function (a) {
          var fresh = U.NLP.classify(a.text, { minScore: 1, minConf: s.classifyThreshold });
          return { reg: a.regNo, was: U.Model.category(a.category).name, now: U.Model.category(fresh.main.id).name, eq: fresh.main.id === a.category };
        });
        U.UI.modal({ title: 'Контрольный прогон классификатора', content:
          '<table class="tbl tbl-compact"><thead><tr><th>№</th><th>Тема в базе</th><th>Опредено сейчас</th><th>Совпадение</th></tr></thead><tbody>' +
          sample.map(function (x) { return '<tr><td class="mono">' + x.reg + '</td><td>' + U.esc(x.was) + '</td><td>' + U.esc(x.now) + '</td><td>' + (x.eq ? '✔' : '✘') + '</td></tr>'; }).join('') +
          '</tbody></table><p class="tiny muted">Совпало ' + sample.filter(function (x) { return x.eq; }).length + ' из ' + sample.length +
          '. Расхождение — повод уточнить словарь тем в справочнике.</p>', buttons: [{ label: 'Закрыть', class: 'btn-primary' }] });
      });
    }, 20);
    return host;
  }

  /* ---------- пользователи ---------- */
  function usersPane() {
    var host = U.el('div');
    function paint() {
      var us = U.Model.users();
      host.innerHTML = '<div class="card"><div class="card-head"><h2>Учётные записи (' + us.length + ')</h2>' +
        '<button class="btn btn-sm btn-primary" id="u-add">+ Добавить</button></div>' +
        '<div class="table-wrap"><table class="tbl"><thead><tr><th>ФИО</th><th>Логин</th><th>Роль</th><th>Подразделение</th><th>Последний вход</th><th>Статус</th><th></th></tr></thead><tbody>' +
        us.map(function (u) {
          return '<tr><td>' + U.esc(u.name) + '<div class="tiny muted">' + U.esc(u.note || '') + '</div></td><td class="mono">' + U.esc(u.login) + '</td>' +
            '<td><span class="badge">' + U.esc(U.Auth.roles[u.role] ? U.Auth.roles[u.role].name : u.role) + '</span></td>' +
            '<td class="tiny">' + U.esc(U.Model.department(u.dept).name) + '</td><td class="num tiny">' + (u.lastLogin ? U.tfmt(u.lastLogin) : '—') + '</td>' +
            '<td>' + (u.blocked ? '<span class="badge st-rejected">заблокирована (' + u.failed + ' попыток)</span>' : '<span class="badge st-answered">активна</span>') + '</td>' +
            '<td class="right nowrap"><button class="btn btn-xs" data-u="unblock" data-id="' + u.id + '">Разблокировать</button>' +
            '<button class="btn btn-xs" data-u="del" data-id="' + u.id + '">Удалить</button></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="tiny muted">Пароли хранятся как SHA-256(c пароль + соль, ' + U.Model.state.settings.hashRounds + ' итераций). Пять неудачных попыток — блокировка записи, событие попадает в журнал аудита.</p></div>';
      host.querySelector('#u-add').addEventListener('click', addUser);
      U.$$('[data-u]', host).forEach(function (b) {
        b.addEventListener('click', function () {
          var u = U.Model.users().filter(function (x) { return x.id === b.getAttribute('data-id'); })[0];
          if (!u) return;
          if (b.getAttribute('data-u') === 'unblock') { u.blocked = false; u.failed = 0; U.Model.log('unblock', u.id, 'Разблокирована учётка ' + u.login, U.Auth.session); U.Model.save(); paint(); U.UI.toast('Разблокировано', 'ok'); }
          else {
            if (U.Model.users().length === 1) { U.UI.toast('Нельзя удалить единственного администратора', 'err'); return; }
            U.UI.confirm('Удалить учётную запись?', u.login + ' — ' + u.name, function () {
              U.Model.state.users = U.Model.users().filter(function (x) { return x.id !== u.id; });
              U.Model.log('deluser', u.id, 'Удалена учётная запись ' + u.login, U.Auth.session); U.Model.save(); paint();
            }, 'Удалить');
          }
        });
      });
    }
    function addUser() {
      var body = U.el('div');
      body.innerHTML = U.UI.field('ФИО', '<input name="name">') +
        '<div class="cols2">' + U.UI.field('Логин', '<input name="login">') + U.UI.field('Пароль', '<input name="pass" type="text" value="demo2026">') + '</div>' +
        '<div class="cols2">' + U.UI.field('Роль', U.UI.select('role', Object.keys(U.Auth.roles).filter(function (r) { return r !== 'guest'; }).map(function (r) { return { id: r, name: U.Auth.roles[r].name }; }), 'clerk')) +
        U.UI.field('Подразделение', U.UI.select('dept', U.DICT.DEPARTMENTS, 'office')) + '</div>';
      U.UI.modal({ title: 'Новая учётная запись', content: body, buttons: [
        { label: 'Отмена', class: 'btn-ghost' },
        { label: 'Создать', class: 'btn-primary', onClick: function (b2) {
          var g = function (k) { return b2.querySelector('[name=' + k + ']').value.trim(); };
          if (!g('login') || !g('pass') || U.Model.userByLogin(g('login'))) { U.UI.toast('Логин занят или пуст', 'err'); return false; }
          var u = U.Model.makeUser(g('pass'), { login: g('login'), name: U.fixFio(g('name')), role: g('role'), dept: g('dept') });
          U.Model.state.users.push(u);
          U.Model.log('adduser', u.id, 'Создана учётная запись ' + u.login + ' (' + u.role + ')', U.Auth.session);
          U.Model.save(); paint(); U.UI.toast('Учётная запись создана', 'ok');
        } }] });
    }
    paint();
    return host;
  }

  /* ---------- справочники ---------- */
  function refsPane() {
    var host = U.el('div');
    host.innerHTML = '<div class="cols2">' +
      '<div class="card"><div class="card-head"><h2>Подразделения и переадресация</h2></div>' +
      U.DICT.DEPARTMENTS.map(function (d) {
        var n = U.Model.appeals().filter(function (a) { return a.dept === d.id; }).length;
        return '<div class="row between" style="border-bottom:1px dashed var(--line);padding:8px 0"><div><b>' + U.esc(d.name) + '</b>' +
          (d.kind === 'outer' ? ' <span class="chip">внешний орган</span>' : '') +
          '<div class="tiny muted">' + U.esc(d.head) + ' · ' + U.esc(d.phone) + ' · ' + U.esc(d.email) + '<br>' + U.esc(d.note) + '</div></div>' +
          '<span class="chip">' + n + ' обр.</span></div>';
      }).join('') + '</div>' +
      '<div class="card"><div class="card-head"><h2>Темы обращений (словарь классификатора)</h2></div>' +
      U.DICT.CATEGORIES.map(function (c) {
        var n = U.Model.appeals().filter(function (a) { return a.category === c.id; }).length;
        return '<div style="border-bottom:1px dashed var(--line);padding:7px 0"><div class="row between"><b>' + U.esc(c.name) + '</b>' +
          '<span class="tiny muted">→ ' + U.esc(U.Model.department(c.dept).name) + ' · ' + n + ' обр.</span></div>' +
          '<div class="pill-list" style="margin-top:4px">' + c.kw.slice(0, 12).map(function (k) { return '<span class="chip">' + U.esc(k) + '</span>'; }).join('') +
          ((c.ph || []).length ? '<span class="chip" title="' + U.esc(c.ph.join(', ')) + '">+ ' + c.ph.length + ' фраз</span>' : '') + '</div></div>';
      }).join('') + '<p class="tiny muted">Словарь редактируется в data/dictionaries.js — правка не требует переустановки приложения.</p></div></div>';
    return host;
  }

  /* ---------- импорт CSV ---------- */
  function importPane() {
    var host = U.el('div');
    host.innerHTML = '<div class="card"><div class="card-head"><h2>Загрузка обращений из CSV / Excel</h2></div>' +
      '<p class="tiny muted">Файл с разделителем «;» или «,» в UTF-8 или Windows-1251. Колонки распознаются автоматически: ' +
      'допустимые заголовки — «дата», «заявитель/фио», «текст/обращение», «адрес», «телефон», «email», «тема», «исполнитель», «статус».</p>' +
      '<div class="row"><input type="file" id="csv-file" accept=".csv,.txt" style="padding:6px">' +
      '<button class="btn btn-sm" id="csv-demo">Скачать шаблон</button></div>' +
      '<div id="csv-out" style="margin-top:12px"></div></div>';
    setTimeout(function () {
      host.querySelector('#csv-demo').addEventListener('click', function () {
        U.download('shablon_obrasheniya.csv', U.toCSV([['Дата', 'Заявитель', 'Текст обращения', 'Адрес', 'Телефон', 'Email', 'Статус'],
          [U.toISO(U.today()), 'Иванов Иван Иванович', 'Нет воды на улице Гагарина уже трое суток, прошу принять меры.', 'г. Семикаракорск, ул. Гагарина, 12', '+79281234567', 'ivanov@example.local', 'new']]), 'text/csv;charset=utf-8');
      });
      host.querySelector('#csv-file').addEventListener('change', function (e) {
        var f = e.target.files[0];
        if (!f) return;
        U.readFile(f).then(function (text) { doImport(String(text), host.querySelector('#csv-out')); });
      });
    }, 20);
    return host;
  }

  var MAP = { date: ['дата', 'date', 'входящ'], who: ['заявитель', 'фио', 'name', 'автор'], text: ['текст', 'обращение', 'содержан', 'text'],
    addr: ['адрес', 'address'], phone: ['тел', 'phone'], email: ['email', 'почт', 'e-mail'], cat: ['тема', 'категор'], dept: ['исполнител', 'подраздел', 'отдел'], st: ['статус', 'status'] };
  function pick(headers) {
    var found = {};
    Object.keys(MAP).forEach(function (k) {
      MAP[k].forEach(function (needle) {
        for (var i = 0; i < headers.length; i++) {
          if (String(headers[i]).toLowerCase().indexOf(needle) >= 0) { if (found[k] === undefined) found[k] = i; break; }
        }
      });
    });
    return found;
  }
  function doImport(text, out) {
    var rows = U.parseCSV(text.trim());
    if (rows.length < 2) { out.innerHTML = '<p class="chip" style="color:var(--danger)">Файл пуст или не читается</p>'; return; }
    var idx = pick(rows[0]);
    var preview = rows.slice(1).map(function (r) {
      return {
        incomingDate: idx.date !== undefined ? normDate(r[idx.date]) : U.toISO(U.today()),
        fullName: idx.who !== undefined ? U.fixFio(r[idx.who]) : 'Из CSV',
        text: idx.text !== undefined ? String(r[idx.text] || '') : String(r[0] || ''),
        address: idx.addr !== undefined ? (r[idx.addr] || '') : '',
        phone: idx.phone !== undefined ? U.maskPhone(r[idx.phone]) : '',
        email: idx.email !== undefined ? (r[idx.email] || '') : '',
        status: idx.st !== undefined ? (String(r[idx.st]).toLowerCase() in statusMap() ? statusMap()[String(r[idx.st]).toLowerCase()] : 'new') : 'new'
      };
    }).filter(function (x) { return x.text.replace(/\s/g, '').length > 8; });
    out.innerHTML = '<div class="ai-box"><h4>Распознано колонок: ' + Object.keys(idx).length + ' · готово к импорту: ' + preview.length + '</h4>' +
      '<table class="tbl tbl-compact"><thead><tr><th>Дата</th><th>Заявитель</th><th>Тема (авто)</th><th>Фрагмент текста</th></tr></thead><tbody>' +
      preview.slice(0, 8).map(function (p) {
        var c = U.NLP.classify(p.text, { minConf: 0 });
        return '<tr><td class="num">' + U.dfmt(p.incomingDate) + '</td><td>' + U.esc(p.fullName) + '</td><td>' + U.esc(c.main.name) + ' <span class="tiny muted">' + Math.round(c.main.confidence * 100) + '%</span></td><td class="tiny">' + U.esc(p.text.slice(0, 70)) + '…</td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="row end" style="margin-top:8px"><button class="btn btn-sm btn-primary" id="imp-run">Импортировать ' + preview.length + ' записей</button></div></div>';
    out.querySelector('#imp-run').addEventListener('click', function () {
      preview.forEach(function (p) {
        var a = U.Model.addAppeal(Object.assign({}, p, { source: 'csv', channel: 'office' }), U.Auth.session);
        U.Enrich.appeal(a, { log: false });
        if (!a.timeline) a.timeline = [];
      });
      U.Enrich.groups();
      U.Model.log('import', null, 'Импортировано из CSV: ' + preview.length + ' обращений', U.Auth.session);
      U.Model.save();
      out.innerHTML = '<p class="chip" style="color:var(--accent);background:#e6f7f1">✔ Импортировано ' + preview.length + ' записей, автоматика выполнила классификацию и расчёт сроков</p>';
      U.UI.toast('Импорт завершён', 'ok');
    });
  }
  function statusMap() { return { new: 'new', 'новое': 'new', работа: 'in_work', в_работе: 'in_work', 'в работе': 'in_work', ответ: 'answered', исполнено: 'closed', закрыто: 'closed', отказ: 'rejected' }; }
  function normDate(v) {
    v = String(v || '').trim();
    var m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})$/.exec(v);
    if (m) { var y = +m[3] < 100 ? 2000 + (+m[3]) : +m[3]; return y + '-' + U.pad(m[2]) + '-' + U.pad(m[1]); }
    var iso = U.fromISO(v);
    return iso ? U.toISO(iso) : U.toISO(U.today());
  }

  /* ---------- журнал ---------- */
  function logsPane() {
    var host = U.el('div');
    host.innerHTML = '<div class="card"><div class="card-head"><h2>Журнал действий (' + U.Model.logs().length + ')</h2>' +
      '<input id="log-q" placeholder="фильтр по действию/ФИО" style="width:230px"><button class="btn btn-sm" id="log-csv">Выгрузить CSV</button></div>' +
      '<div id="log-tbl"></div></div>';
    function paint() {
      var q = (host.querySelector('#log-q').value || '').toLowerCase();
      var rows = U.Model.logs().filter(function (l) { return !q || (l.details + ' ' + l.who + ' ' + l.action).toLowerCase().indexOf(q) >= 0; }).slice(0, 300);
      host.querySelector('#log-tbl').innerHTML = '<div class="table-wrap"><table class="tbl tbl-compact"><thead><tr><th>Время</th><th>Кто</th><th>Действие</th><th>Подробности</th></tr></thead><tbody>' +
        (rows.length ? rows.map(function (l) {
          return '<tr><td class="num nowrap">' + U.tfmt(l.ts) + '</td><td class="tiny">' + U.esc(l.who) + ' <span class="muted">(' + U.esc(l.role || '') + ')</span></td>' +
            '<td><span class="chip">' + U.esc(l.action) + '</span></td><td class="tiny">' + U.esc(l.details) + '</td></tr>';
        }).join('') : '<tr><td colspan="4" class="tiny muted">пусто</td></tr>') + '</tbody></table></div>';
      paint._rows = rows;
    }
    host.querySelector('#log-q').addEventListener('input', U.debounce(paint, 200));
    host.querySelector('#log-csv').addEventListener('click', function () {
      U.download('audit_log.csv', U.toCSV([['Время', 'Кто', 'Роль', 'Действие', 'Запись', 'Подробности']]
        .concat((paint._rows || U.Model.logs()).map(function (l) { return [U.tfmt(l.ts), l.who, l.role || '', l.action, l.ref || '', l.details]; }))), 'text/csv;charset=utf-8');
    });
    paint();
    return host;
  }

  /* ---------- бэкап ---------- */
  function backupPane() {
    var host = U.el('div');
    host.innerHTML = '<div class="cols2">' +
      '<div class="card"><div class="card-head"><h2>Резервная копия</h2></div>' +
      '<p class="tiny muted">Файл JSON содержит весь реестр, учётные записи и журнал. Контрольная сумма — SHA-256 (первые 12 разрядов) — позволяет проверить целостность после восстановления.</p>' +
      U.UI.field('Пароль шифрования (необязательно)', '<input type="password" id="bk-pass" placeholder="тогда файл сохраняется в виде XOR-обфускации hex">') +
      '<div class="row"><button class="btn btn-primary" id="bk-save">Скачать копию</button>' +
      '<button class="btn" id="bk-copy">Скопировать checksum</button></div>' +
      '<div id="bk-info" class="tiny muted" style="margin-top:8px"></div></div>' +
      '<div class="card"><div class="card-head"><h2>Восстановление</h2></div>' +
      U.UI.field('Файл копии (.json)', '<input type="file" id="bk-file" accept=".json">') +
      U.UI.field('…или текст', '<textarea id="bk-text" rows="5" placeholder="вставьте содержимое файла"></textarea>') +
      '<div class="row"><button class="btn" id="bk-restore">Восстановить из файла</button>' +
      '<button class="btn" id="bk-restore-text">Из текста</button></div>' +
      '<hr class="hr"><h3>Опасная зона</h3><div class="row">' +
      '<button class="btn btn-danger" id="dk-reset">Сбросить к демо-данным</button>' +
      '<button class="btn btn-danger" id="dk-clear">Очистить всё</button></div></div></div>';
    setTimeout(function () {
      var b = U.Model.backup();
      host.querySelector('#bk-info').textContent = 'Текущий размер данных: ' + Math.round(b.size / 1024) + ' КБ, контрольная сумма ' + b.checksum;
      host.querySelector('#bk-save').addEventListener('click', function () {
        var bk = U.Model.backup(), text = bk.text, pass = host.querySelector('#bk-pass').value;
        if (pass) text = obfuscate(text, pass);
        U.download('glas_backup_' + U.toISO(U.today()) + (pass ? '.enc' : '') + '.json', text, 'application/json');
        U.Model.log('backup', null, 'Выгружена резервная копия (' + Math.round(bk.size / 1024) + ' КБ, sha256 ' + bk.checksum + ')', U.Auth.session);
        U.UI.toast('Копия сохранена', 'ok');
      });
      host.querySelector('#bk-copy').addEventListener('click', function () { U.copy(U.Model.backup().checksum); U.UI.toast('Контрольная сумма скопирована', 'ok'); });
      host.querySelector('#bk-restore').addEventListener('click', function () {
        var f = host.querySelector('#bk-file').files[0];
        if (!f) { U.UI.toast('Выберите файл', 'warn'); return; }
        U.readFile(f).then(function (t) { restore(String(t), host); });
      });
      host.querySelector('#bk-restore-text').addEventListener('click', function () { restore(host.querySelector('#bk-text').value, host); });
      host.querySelector('#dk-reset').addEventListener('click', function () {
        U.UI.confirm('Сбросить к демо-данным', 'Все ваши записи будут удалены, база вернётся к демонстрационному набору.', function () {
          U.Model.reset(); U.Auth.ensureUsers();
          U.Model.appeals().forEach(function (a) {delete a.regNo;});
          U.Model.state.appeals = [];
          U.SEED.appeals.forEach(function (sd) {
            U.Model.state.appeals.push({ id: U.uuid(), regNo: null, incomingDate: sd.d, channel: sd.ch, fullName: sd.who,
              address: sd.addr, text: sd.txt, anonymous: !!sd.anon, status: 'new', notes: [], timeline: [], history: [], source: 'seed' });
          });
          U.Model.state.seq.appeal = 0;
          U.Model.appeals().sort(function (a, b) { return a.incomingDate < b.incomingDate ? -1 : 1; }).forEach(function (a) { if (!a.regNo) a.regNo = U.Model.nextRegNo(a.incomingDate); });
          U.Enrich.all(); U.Model.flush(); U.UI.toast('Демо-данные восстановлены', 'ok'); setTimeout(function () { location.reload(); }, 700);
        }, 'Сбросить');
      });
      host.querySelector('#dk-clear').addEventListener('click', function () {
        U.UI.confirm('Очистить реестр полностью?', 'Обращений и записей журнала не останется. Сделайте резервную копию перед этой операцией!', function () {
          U.Model.state.appeals = []; U.Model.state.logs = []; U.Model.state.seq.appeal = 0;
          U.Model.log('wipe', null, 'Реестр очищен администратором', U.Auth.session);
          U.Model.flush(); U.UI.toast('Реестр очищен', 'warn'); setTimeout(function () { location.reload(); }, 700);
        }, 'Очистить');
      });
    }, 20);
    return host;
  }
  function restore(text, host) {
    try {
      var t = text.trim();
      if (/^[0-9a-fA-F]+$/.test(t.replace(/\s/g, ''))) t = deobfuscate(t);
      var n = U.Model.restore(t);
      U.Model.log('restore', null, 'Восстановлено из резервной копии: ' + n + ' обращений', U.Auth.session);
      U.UI.toast('Восстановлено записей: ' + n, 'ok');
      setTimeout(function () { location.reload(); }, 900);
    } catch (e) { U.UI.toast('Ошибка восстановления: ' + e.message, 'err'); }
  }
  function obfuscate(text, pass) {
    var k = U.sha256(pass), out = '';
    for (var i = 0; i < text.length; i++) out += ((text.charCodeAt(i) ^ k.charCodeAt(i % k.length)) & 0xffff).toString(16).padStart(4, '0');
    return out;
  }
  function deobfuscate(hex, pass) {
    var k = U.sha256(pass || ''), out = '';
    for (var i = 0; i < hex.length; i += 4) out += String.fromCharCode(parseInt(hex.substr(i, 4), 16) ^ k.charCodeAt((i / 4) % k.length));
    return out;
  }
})(window.G);

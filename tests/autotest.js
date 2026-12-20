/* autotest.js — автотесты ядра автоматики (без фреймворков).
   Открывается как tests/index.html: 9 модулей, 24 проверки.
   Используется для верификации перед сдачей и в разделе 5 отчёта. */
(function (root) {
  'use strict';
  var G = root.G, out = [];
  function ok(name, cond, extra) { out.push({ name: name, pass: !!cond, extra: extra === undefined ? '' : String(extra) }); }
  function eq(name, got, want) { out.push({ name: name, pass: String(got) === String(want), extra: 'было: ' + got + ', ждали: ' + want }); }

  function run() {
    /* 1. SHA-256 (эталонные векторы FIPS 180-4) */
    eq('SHA-256("abc")', G.sha256('abc').slice(0, 16), 'ba7816bf8f01cfea');
    eq('SHA-256("")', G.sha256('').slice(0, 16), 'e3b0c44298fc1c14');
    ok('Длины хэшей 64 hex', G.sha256('проверка').length === 64);
    ok('Хэш пароля детерминирован', G.hashPassword('glas2026', 'aa', 20) === G.hashPassword('glas2026', 'aa', 20));
    ok('Соль меняет хэш', G.hashPassword('glas2026', 'aa', 20) !== G.hashPassword('glas2026', 'bb', 20));

    /* 2. Классификатор */
    var c1 = G.NLP.classify('В доме нет горячей воды, управляющая компания не реагирует, трубы течёт', { minConf: 0 });
    eq('Тема: ЖКХ', c1.main.id, 'zhkh');
    var c2 = G.NLP.classify('На дороге ямы, асфальт разбит, тротуара нет уже второй год', { minConf: 0 });
    eq('Тема: дороги/благоустройство', c2.main.id === 'roads' || c2.main.id === 'blago', 'true');
    var c3 = G.NLP.classify('Прошу выдать архивную копию постановления администрации', { minConf: 0 });
    eq('Тема: документы', c3.main.id, 'docs');
    var c4 = G.NLP.classify('Уважаемые коллеги, сообщаю о результатах планёрки', { minConf: 0 });
    ok('Низкая достоверность на «не-обращение»', c4.main.confidence < 0.4 && c4.unclear, Math.round(c4.main.confidence * 100) + '%');
    ok('Возвращает топ-3 тем', c4.alt.length >= 2);

    /* 3. Приоритет */
    var p1 = G.NLP.priority('Авария на газопроводе, угроза жизни людей, дети в доме!');
    eq('Критический приоритет', p1.label, 'Критический');
    var p2 = G.NLP.priority('Прошу сообщить график приёма главы района');
    ok('Низкий/Обычный для нейтрального', p2.label === 'Низкий' || p2.label === 'Обычный');
    ok('Причины приоритета возвращаются', p1.reasons.length > 0);

    /* 4. SLA и производственный календарь */
    var sla = G.SLA.compute('2026-11-16', 'Обычный');
    eq('30 календарных дней', sla.rawDeadline, '2026-12-16');
    var sla2 = G.SLA.compute('2026-12-01', 'Обычный');
    ok('Перенос выходного дня при 30 днях', sla2.deadline >= sla2.rawDeadline, sla2.rawDeadline + ' → ' + sla2.deadline);
    eq('Новый год — нерабочий день', G.SLA.isWorkingDay(G.fromISO('2026-01-02')), 'false');
    ok('Суббота не рабочий день', !G.SLA.isWorkingDay(G.fromISO('2026-12-19')));
    ok('Понедельник рабочий', G.SLA.isWorkingDay(G.fromISO('2026-12-21')));
    var fast = G.SLA.compute('2026-12-01', 'Критический');
    ok('Критический приоритет ускоряет срок', fast.days === 3, fast.days + ' дн.');
    ok('Рабочих дней в месяце ~20', G.SLA.countWorkingDays('2026-12-01', '2026-12-31') >= 19);

    /* 5. Номер обращения и контрольная цифра */
    var v1 = G.Model.validateRegNo('ОГ-2026-000001');
    ok('Короткий номер отвергается', !v1.ok);
    var real = G.Model.appeals()[0].regNo;
    ok('Существующий номер проходит проверку', G.Model.validateRegNo(real).ok, real);
    var broken = real.slice(0, -1) + (real.slice(-1) === '1' ? '2' : '1');
    ok('Искажённая контрольная цифра ловится', !G.Model.validateRegNo(broken).ok);

    /* 6. Поиск дублей */
    var a0 = G.Model.appeals().filter(function (x) { return x.groupSize > 1; })[0];
    ok('Найдены группы похожих', !!a0, a0 ? a0.groupSize + ' шт.' : 'нет');
    var sim = G.Sim.score('Нет воды на улице Гагарина уже неделю', 'Уже неделю нет воды на улице Гагарина');
    ok('Перестановка слов даёт высокое сходство', sim > 0.55, sim);
    var sim2 = G.Sim.score('Нет воды на улице Гагарина', 'Прошу ремонт дороги в станице');
    ok('Разные темы дают низкое сходство', sim2 < 0.3, sim2);

    /* 7. Извлечение реквизитов */
    var ex = G.NLP.extract('Иванова Пётр Сергеевич, г. Семикаракорск, ул. Шолохова, д. 45, тел. 89281234567, почта ivanov@mail.ru, ООО «Ромашка»');
    ok('ФИО извлечено', /Иванова/.test(ex.fullName || ''));
    ok('Телефон нормализован', (ex.phone || '').indexOf('+7 (928) 123-45-67') === 0, ex.phone);
    ok('E-mail извлечён', ex.email === 'ivanov@mail.ru');
    ok('Юридическое лицо распознано', ex.personType === 'legal');

    /* 8. Проект ответа */
    var a = G.Model.appeals()[2] || G.Model.appeals()[0];
    var d = G.Reply.draft(a, { result: 'yes' });
    ok('Ответ содержит номер обращения', d.text.indexOf(a.regNo) >= 0);
    ok('Ответ содержит нормативную ссылку', /ФЗ|Кодекс|постановлением|ст\./.test(d.text));
    ok('Аноиму — отказ по ст. 11', /ст\. 11/.test(G.Reply.draft(Object.assign({}, a, { anonymous: true }), {}).text));

    /* 9. Маска телефона и ФИО */
    eq('Маска из 11 цифр', G.maskPhone('89281234567'), '+7 (928) 123-45-67');
    eq('Маска из 10 цифр', G.maskPhone('9281234567'), '+7 (928) 123-45-67');
    eq('Регистр ФИО', G.fixFio('иванова петр сергей'), 'Иванова Петр Сергей');
    return out;
  }
  root.GAutotest = { run: run };
})(window);

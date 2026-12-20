/* ============================================================
   model.js — модель данных ИАС «ГЛАС».
   Состояние живёт в памяти (синхронный доступ), сохраняется
   в IndexedDB (или localStorage) с дебаунсом. Всё изменение
   проходит через Model.* и фиксируется в журнале аудита.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var SCHEMA = 3;

  var M = {
    state: null,
    dirty: false
  };

  function defaults() {
    return {
      schema: SCHEMA,
      createdAt: new Date().toISOString(),
      seq: { appeal: 0 },
      users: [],
      appeals: [],
      logs: [],
      notes: [],          // быстрые заметки/комментарии к обращениям
      settings: {
        org: 'Администрация Семикаракорского района',
        short: 'ИАС «ГЛАС»',
        year: new Date().getFullYear(),
        regPrefix: 'ОГ',
        slaDays: U.DICT.SLA_DAYS,
        autoClassify: true,
        autoRoute: true,
        autoDeadline: true,
        autoDuplicate: true,
        classifyThreshold: 0.18,   // порог уверенности классификатора
        dupThreshold: 0.52,        // порог сходства текстов (дубль)
        notifyOverdue: true,
        hashRounds: 800,
        headPost: U.DICT.TEMPLATES.sign.post,
        headName: U.DICT.TEMPLATES.sign.name
      }
    };
  }

  /* ---------- загрузка / сохранение ---------- */
  M.boot = function () {
    return U.Store.load().then(function (data) {
      if (data && data.appeals && data.schema === SCHEMA) {
        M.state = data;
        M.lastSource = 'snapshot';
      } else if (data && data.appeals) {
        M.state = migrate(data);
        M.lastSource = 'migration';
      } else {
        M.state = defaults();
        M.lastSource = 'seed';
      }
      return M;
    });
  };

  function migrate(old) {
    var base = defaults();
    Object.keys(base).forEach(function (k) { if (old[k] === undefined) base[k] = undefined; });
    var s = base;
    s.users = old.users || [];
    s.appeals = old.appeals || [];
    s.logs = old.logs || [];
    s.notes = old.notes || [];
    s.seq = old.seq || { appeal: s.appeals.length };
    s.settings = Object.assign(s.settings, old.settings || {});
    s.schema = SCHEMA;
    s.migratedFrom = old.schema;
    return s;
  }

  M.save = function () {
    M.dirty = true;
    scheduleSave();
  };
  var scheduleSave = U.debounce(function () {
    if (!M.dirty) return;
    M.dirty = false;
    U.Store.save(M.state).then(function (ok) {
      M.state.savedAt = new Date().toISOString();
      document.dispatchEvent(new CustomEvent('glas:saved', { detail: { idb: ok } }));
    });
  }, 350);

  M.flush = function () { return U.Store.save(M.state); };

  /* ---------- справочники ---------- */
  M.departments = function () { return U.DICT.DEPARTMENTS; };
  M.department = function (id) {
    var d = U.DICT.DEPARTMENTS.filter(function (x) { return x.id === id; })[0];
    return d || { id: 'office', name: 'Общий отдел', head: '—', phone: '—', kind: 'own' };
  };
  M.categories = function () { return U.DICT.CATEGORIES; };
  M.category = function (id) {
    return U.DICT.CATEGORIES.filter(function (c) { return c.id === id; })[0] ||
           U.DICT.CATEGORIES[U.DICT.CATEGORIES.length - 1];
  };
  M.statusName = function (id) {
    var s = U.DICT.STATUSES.filter(function (x) { return x.id === id; })[0];
    return s ? s.name : id;
  };
  M.statuses = function () { return U.DICT.STATUSES; };
  /** короткое название подразделения — для узких экранов и чипов */
  M.deptShort = function (id) {
    var n = M.department(id).name || '';
    return n.replace(/^Отдел\s+(по\s+)?/, '').replace(/^ГБУЗ\s+/, '').replace(/\s* Russia$/, '')
            .replace('имущественно-земельных отношений', 'имущество и земля')
            .replace('ЖКХ, благоустройства и строительства', 'ЖКХ и благоустройство')
            .replace('транспорта и дорожной деятельности', 'транспорт и дороги')
            .replace('строительства и жилищного надзора', 'строительство и жилнадзор')
            .replace('культуры, спорта и молодёжи', 'культура и спорт')
            .replace('塞', '').replace('экономики и торговли', 'экономика и торговля')
            .replace(/\s*\(.*\)$/, '');
  };

  /* ---------- пользователи ---------- */
  M.makeUser = function (pass, opts) {
    var salt = U.randomSalt(6);
    return Object.assign({
      id: U.uuid(), login: '', name: '', role: 'clerk', dept: 'office',
      salt: salt, hash: U.hashPassword(pass, salt, M.state.settings.hashRounds),
      mustChange: false, createdAt: new Date().toISOString(), lastLogin: null, failed: 0, blocked: false
    }, opts || {});
  };
  M.checkPassword = function (user, pass) {
    if (!user) return false;
    return user.hash === U.hashPassword(pass, user.salt, user.rounds || M.state.settings.hashRounds);
  };
  M.users = function () { return M.state.users; };
  M.userByLogin = function (login) {
    login = String(login || '').trim().toLowerCase();
    return M.state.users.filter(function (u) { return u.login.toLowerCase() === login; })[0];
  };

  /* ---------- обращения ---------- */
  M.appeals = function () { return M.state.appeals; };
  M.byId = function (id) { return M.state.appeals.filter(function (a) { return a.id === id; })[0]; };
  M.byRegNo = function (no) {
    no = String(no || '').trim().toUpperCase().replace(/\s/g, '');
    return M.state.appeals.filter(function (a) { return a.regNo.toUpperCase() === no; })[0];
  };

  /** Автономер вида ОГ-2026-000123 с контрольной цифрой (мод 11) */
  M.nextRegNo = function (dateISO) {
    var st = M.state;
    st.seq.appeal = (st.seq.appeal || 0) + 1;
    var d = U.fromISO(dateISO) || U.today();
    var base = st.settings.regPrefix + '-' + d.getFullYear() + '-' + String(st.seq.appeal).padStart(6, '0');
    return base + '-' + controlDigit(base);
  };
  function controlDigit(s) {
    var sum = 0, w = 2;
    for (var i = s.length - 1; i >= 0; i--) {
      var code = s.charCodeAt(i);
      var v = (code >= 48 && code <= 57) ? (code - 48) : (code % 9) + 1;
      sum += v * w; w = w === 7 ? 2 : w + 1;
    }
    var r = sum % 11;
    return r === 10 ? 'X' : String(r);
  }
  M.validateRegNo = function (no) {
    var m = /^([А-ЯA-Z]+)-(\d{4})-(\d{6})-(\d|X)$/i.exec(String(no || '').trim().toUpperCase());
    if (!m) return { ok: false, why: 'формат: ОГ-ГГГГ-NNNNNN-N' };
    var full = m[1] + '-' + m[2] + '-' + m[3];
    return { ok: full + '-' + controlDigit(full) === m[1] + '-' + m[2] + '-' + m[3] + '-' + m[4], why: 'контрольная цифра не совпадает' };
  };

  M.addAppeal = function (data, actor) {
    var a = Object.assign({
      id: U.uuid(),
      regNo: M.nextRegNo(data.incomingDate),
      status: 'new',
      source: 'manual',
      timeline: [],
      notes: [],
      history: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }, data);
    M.state.appeals.unshift(a);
    M.enrich(a);
    M.pushEvent(a, 'Регистрация', 'Обращение зарегистрировано автоматически, № ' + a.regNo, actor);
    M.log('reg', a.id, 'Зарегистрировано обращение ' + a.regNo, actor);
    M.save();
    return a;
  };

  M.update = function (id, patch, actor, silent) {
    var a = M.byId(id);
    if (!a) return null;
    var before = {};
    Object.keys(patch).forEach(function (k) { before[k] = a[k]; });
    Object.assign(a, patch);
    a.updatedAt = new Date().toISOString();
    a.history.push({ ts: a.updatedAt, who: actor ? actor.name : 'система', diff: shrink(before, patch) });
    if (a.history.length > 60) a.history = a.history.slice(-60);
    if (!silent) M.save();
    return a;
  };
  function shrink(before, after) {
    var out = {};
    Object.keys(after).forEach(function (k) {
      if (k === 'history') return;
      if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out[k] = before[k] === undefined ? null : before[k];
    });
    return out;
  }

  M.remove = function (id, actor) {
    var i = -1;
    M.state.appeals.forEach(function (a, idx) { if (a.id === id) i = idx; });
    if (i < 0) return false;
    var a = M.state.appeals[i];
    M.log('delete', a.id, 'Удалено обращение ' + a.regNo + ' (' + a.fullName + ')', actor);
    M.state.appeals.splice(i, 1);
    M.save();
    return true;
  };

  /** Добавить запись в хронологию обращения (таймлайн) */
  M.pushEvent = function (a, kind, text, actor, auto) {
    a.timeline = a.timeline || [];
    a.timeline.push({ ts: new Date().toISOString(), kind: kind, text: text, who: actor ? actor.name : 'ИАС «ГЛАС»', auto: !!auto });
    if (a.timeline.length > 80) a.timeline = a.timeline.slice(-80);
  };

  /* ---------- журнал аудита ---------- */
  M.log = function (action, refId, details, actor) {
    M.state.logs.unshift({
      id: U.uuid(), ts: new Date().toISOString(), action: action, ref: refId || null,
      who: actor ? (actor.name || actor.login) : 'система', role: actor ? actor.role : 'auto', details: details
    });
    if (M.state.logs.length > 800) M.state.logs.length = 800;
    M.save();
  };
  M.logs = function () { return M.state.logs; };

  /* ---------- статистика для панели ---------- */
  M.stats = function () {
    var now = U.today(), st = { total: 0, newWeek: 0, overdue: 0, soon: 0, inWork: 0, answered: 0, closed: 0, critical: 0, byCat: {}, byDept: {}, byMonth: {}, byStatus: {}, avgDays: null, collectives: 0, longest: null };
    var sumDays = 0, nDays = 0;
    M.state.appeals.forEach(function (a) {
      st.total++;
      var left = U.daysLeft(a.deadline);
      if (!a.terminal && left !== null && left < 0) st.overdue++;
      else if (!a.terminal && left !== null && left <= 3) st.soon++;
      st.byStatus[a.status] = (st.byStatus[a.status] || 0) + 1;
      if (a.status === 'in_work' || a.status === 'extended') st.inWork++;
      if (a.status === 'answered') st.answered++;
      if (a.status === 'closed') st.closed++;
      st.byCat[a.category] = (st.byCat[a.category] || 0) + 1;
      st.byDept[a.dept] = (st.byDept[a.dept] || 0) + 1;
      if (a.priority === 'Критический') st.critical++;
      if (a.countedIn) st.collectives++;
      var mk = String(a.incomingDate || '').slice(0, 7);
      if (mk) { st.byMonth[mk] = st.byMonth[mk] || { in: 0, done: 0 }; st.byMonth[mk].in++; }
      if (a.closedDate && a.incomingDate) {
        var dk = Math.abs(U.diffDays(a.incomingDate, a.closedDate) || 0);
        if (dk > 0 && dk < 400) { sumDays += dk; nDays++; }
        var ck = String(a.closedDate).slice(0, 7);
        st.byMonth[ck] = st.byMonth[ck] || { in: 0, done: 0 }; st.byMonth[ck].done++;
      }
      if (left !== null && !a.terminal && (!st.longest || left < st.longest.left)) st.longest = { id: a.id, regNo: a.regNo, left: left };
      var in7 = U.diffDays(a.incomingDate, now);
      if (in7 !== null && in7 <= 7 && in7 >= 0) st.newWeek++;
    });
    st.avgDays = nDays ? Math.round(sumDays / nDays * 10) / 10 : null;
    return st;
  };

  /* ---------- резервные копии ---------- */
  M.backup = function () {
    var payload = { app: 'ГЛАС', schema: SCHEMA, exportedAt: new Date().toISOString(), state: M.state };
    var text = JSON.stringify(payload, null, 1);
    return { text: text, checksum: U.checksum(text), size: text.length };
  };
  M.restore = function (text) {
    var p = JSON.parse(text);
    if (!p || !p.state || !Array.isArray(p.state.appeals)) throw new Error('Неверная структура файла резервной копии');
    if (p.schema !== SCHEMA) p.state = migrate(p.state);
    M.state = p.state;
    M.save();
    return p.state.appeals.length;
  };
  M.reset = function () {
    M.state = defaults();
    U.Store.wipe();
    M.lastSource = 'seed';
    return M;
  };

  U.Model = M;
})(window.G);

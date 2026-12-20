/* ============================================================
   auth.js — локальная аутентификация и ролевая модель.
   Пароли хранятся как SHA-256(salt + password, N итераций).
   Роли: guest (гражданин) / clerk (специалист) / director
   (контролирующий) / admin (администратор системы).
   Сессия — sessionStorage: закрыл вкладку — вышел.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var A = { session: null };
  var KEY = 'glas:session';

  A.roles = {
    guest:    { name: 'Гость (заявитель)', level: 0 },
    clerk:    { name: 'Специалист отдела', level: 1 },
    director: { name: 'Контролирующий', level: 2 },
    admin:    { name: 'Администратор ИС', level: 3 }
  };

  /** создать учётки из seed-файла (пароли хэшируются один раз) */
  A.ensureUsers = function () {
    if (U.Model.state.users.length) return false;
    (U.SEED.users || []).forEach(function (u) {
      var salt = U.randomSalt(6);
      U.Model.state.users.push({
        id: U.uuid(), login: u.login, name: u.name, role: u.role, dept: u.dept, note: u.note,
        salt: salt, rounds: U.Model.state.settings.hashRounds,
        hash: U.hashPassword(u.pass, salt, U.Model.state.settings.hashRounds),
        createdAt: new Date().toISOString(), lastLogin: null, failed: 0, blocked: false
      });
    });
    U.Model.save();
    return true;
  };

  A.login = function (login, pass) {
    var u = U.Model.userByLogin(login);
    if (!u) return { ok: false, why: 'Учётная запись не найдена' };
    if (u.blocked) return { ok: false, why: 'Учётная запись заблокирована (5 неверных попыток)' };
    if (!U.Model.checkPassword(u, pass)) {
      u.failed++;
      if (u.failed >= 5) { u.blocked = true; U.Model.log('block', u.id, 'Блокировка учётной записи ' + u.login + ' после 5 неудачных попыток'); }
      U.Model.save();
      return { ok: false, why: 'Неверный пароль (попытка ' + u.failed + ' из 5)' };
    }
    u.failed = 0;
    u.lastLogin = new Date().toISOString();
    A.session = { id: u.id, name: u.name, login: u.login, role: u.role, dept: u.dept };
    U.ls.set(KEY, { id: u.id, ts: Date.now() });
    U.Model.log('login', u.id, 'Вход в систему: ' + u.login + ' (' + A.roles[u.role].name + ')', u);
    U.Model.save();
    return { ok: true, user: u };
  };

  A.restore = function () {
    var s = U.ls.get(KEY);
    if (!s) return null;
    if (Date.now() - s.ts > 8 * 3600 * 1000) { U.ls.del(KEY); return null; }   // 8 ч — срок жизни сессии
    var u = U.Model.state.users.filter(function (x) { return x.id === s.id; })[0];
    if (!u) return null;
    A.session = { id: u.id, name: u.name, login: u.login, role: u.role, dept: u.dept };
    return A.session;
  };

  A.logout = function () {
    if (A.session) U.Model.log('logout', A.session.id, 'Выход из системы: ' + A.session.login, A.session);
    A.session = null;
    U.ls.del(KEY);
    U.Model.save();
  };

  A.user = function () {
    if (!A.session) return null;
    return U.Model.state.users.filter(function (u) { return u.id === A.session.id; })[0] || null;
  };
  A.level = function () { return A.session ? A.roles[A.session.role].level : 0; };
  A.is = function (role) { return !!A.session && A.session.role === role; };
  A.atLeast = function (role) { return A.level() >= A.roles[role].level; };
  /** доступ к обращению: специалист видеть может всё, но править — своё/по роли */
  A.canEdit = function (a) {
    if (!A.session) return false;
    if (A.level() >= 2) return true;
    return A.level() === 1 && (A.session.role === 'clerk');
  };

  A.loginForm = function (after) {
    var form = U.el('form', { class: 'stack' });
    form.innerHTML =
      '<p class="tiny muted">Вход локальный: данные не покидают устройство. Пароли хранятся как SHA-256 с солью и итерациями.</p>' +
      UI2field('Логин', '<input name="login" autocomplete="username" placeholder="например, gontcharov" required>') +
      UI2field('Пароль', '<input name="pass" type="password" autocomplete="current-password" placeholder="••••••••" required>') +
      '<div class="row tiny muted"><b>Демо-доступы:</b> admin / glas2026 · gontcharov / zkh2026 · semikina / director26 · litvin / road2026</div>';
    function UI2field(l, i) { return '<label class="field"><span>' + l + '</span>' + i + '</label>'; }
    U.UI.modal({
      title: 'Вход в рабочее место',
      content: form,
      buttons: [
        { label: 'Отмена', class: 'btn-ghost' },
        { label: 'Войти', class: 'btn-primary', keepOpen: true, onClick: function (body) {
            var l = body.querySelector('[name=login]').value.trim();
            var p = body.querySelector('[name=pass]').value;
            var r = A.login(l, p);
            if (!r.ok) { U.esc; U.UI.toast(r.why, 'err'); return false; }
            U.UI.closeModal();
            U.UI.toast('Добро пожаловать, ' + r.user.name.split(' ')[0], 'ok');
            (after || function () { location.hash = '#/'; })();
            if (U.App.paintWho) U.App.paintWho();
            U.App.render();
          } }
      ],
      onOpen: function (body) { body.querySelector('[name=login]').focus(); }
    });
  };

  U.Auth = A;
})(window.G);

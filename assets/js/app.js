/* ============================================================
   app.js — загрузка приложения, hash-роутер, шапка, поиск,
   офлайн-режим, service worker, автоуведомления о просрочках.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var App = { route: '#/', query: {}, booted: false };

  var ROUTES = [
    { re: /^#\/?$/, name: 'dash', view: 'dash' },
    { re: /^#\/appeals/, name: 'appeals', view: 'appeals' },
    { re: /^#\/appeal\/(.+)$/, name: 'appeal', view: 'appeals', param: 1 },
    { re: /^#\/new/, name: 'new', view: 'new' },
    { re: /^#\/check/, name: 'check', view: 'check' },
    { re: /^#\/reports/, name: 'reports', view: 'reports' },
    { re: /^#\/admin/, name: 'admin', view: 'admin', need: 'admin' },
    { re: /^#\/help/, name: 'help', view: 'help', need: 'clerk' }
  ];

  /* ---------- запуск ---------- */
  App.boot = function () {
    U.Store.init().then(function () {
      return U.Model.boot();
    }).then(function () {
      var fresh = U.Auth.ensureUsers();
      if (U.Model.appeals().length === 0 && U.SEED && U.SEED.appeals) {
        U.SEED.appeals.forEach(function (s) {
          var y = new Date(); var d = new Date(s.d);
          U.Model.state.appeals.push({
            id: U.uuid(), regNo: null, incomingDate: s.d, channel: s.ch,
            fullName: s.who, address: s.addr, text: s.txt, anonymous: !!s.anon,
            status: s.status || 'new', closedDate: s.closed || null,
            answerDate: s.answer || null, fix: s.fix || '', notes: [], timeline: [], history: [],
            source: s.anon ? 'anon' : 'seed', createdAt: new Date(d.getTime() + 9 * 3600 * 1000).toISOString()
          });
        });
        U.Model.state.seq.appeal = U.Model.appeals().length;
      }
      if (!U.Model.appeals().some(function (a) { return a.status; })) U.Model.appeals().forEach(function (a) { a.status = 'new'; });
      /* нумерация + автоматика для записей без неё */
      var sorted = U.Model.appeals().slice().sort(function (a, b) { return String(a.incomingDate) < String(b.incomingDate) ? -1 : 1; });
      sorted.forEach(function (a) { if (!a.regNo) a.regNo = U.Model.nextRegNo(a.incomingDate); });
      U.Enrich.all();
      var stat = U.Model.stats();
      U.Model.log('boot', null, 'Запуск ИАС: записей ' + stat.total + ', хранилище ' + U.Store.engine + (fresh ? ' (созданы демо-учётки)' : ''));
      U.Model.flush().then(function () {
        App.restoreSession();
        App.wire();
        App.booted = true;
        App.render();
        App.registerSW();
        setTimeout(App.probeNotifications, 1200);
      });
    });
  };

  App.restoreSession = function () {
    var s = U.Auth.restore();
    if (s) App.session = s;
  };

  /* ---------- маршрутизация ---------- */
  function parseHash() {
    var h = location.hash || '#/';
    var qi = h.indexOf('?');
    var path = qi >= 0 ? h.slice(0, qi) : h;
    var q = {};
    if (qi >= 0) h.slice(qi + 1).split('&').forEach(function (kv) {
      var p = kv.split('='); q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
    });
    return { path: path, q: q };
  }

  App.render = function (opts) {
    var p = parseHash();
    App.route = p.path; App.query = p.q;
    var match = null, params = null;
    ROUTES.forEach(function (r) {
      var m = r.re.exec(p.path);
      if (m && !match) { match = r; params = m[1]; }
    });
    if (!match) { location.hash = '#/'; return; }

    if (match.need && !U.Auth.atLeast(match.need)) {
      U.UI.toast('Раздел доступен после входа (' + U.Auth.roles[match.need].name + ')', 'warn');
      U.Auth.loginForm(function () { });
      renderShell('#/');
      return;
    }
    renderShell(match.view, params, p.q);
  };

  function renderShell(view, param, q) {
    var host = U.$('#view');
    var fn = U.Views && U.Views[view];
    host.innerHTML = '';
    if (!fn) { host.innerHTML = U.UI.empty('🧭', 'Страница не найдена', 'Проверьте адрес маршрута'); return; }
    var node;
    try {
      node = fn(param || null, q || {});
    } catch (e) {
      console.error('[ГЛАС] ошибка отрисовки раздела ' + view, e);
      host.innerHTML = '<div class="card"><h2>Раздел «' + U.esc(view) + '» не отрисовался</h2>' +
        '<p class="tiny mono">' + U.esc(e.message) + '</p>' +
        '<p class="tiny muted">Повреждённые данные не мешают остальной работе: обновите страницу, при необходимости восстановите резервную копию.</p></div>';
      return;
    }
    if (typeof node === 'string') host.innerHTML = node; else host.appendChild(node);
    window.scrollTo(0, 0);
    U.UI.tabbar(App.route);
    syncNav(view);
  }

  function syncNav(view) {
    U.$$('#main-nav a').forEach(function (a) {
      var href = a.getAttribute('href').replace(/^#/, '').replace(/\?.*/, '');
      var key = href.split('/')[1] || '';
      var on = (view === 'dash' ? key === '' : key === view);
      a.classList.toggle('active', on);
    });
  }

  /* ---------- обвязка интерфейса ---------- */
  App.wire = function () {
    var bm = U.$('#btn-menu');
    if (bm) bm.addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
    U.$('#btn-login').addEventListener('click', function () { U.Auth.loginForm(); });
    U.$('#btn-logout').addEventListener('click', function () {
      U.Auth.logout(); App.session = null; paintWho(); U.UI.toast('Сеанс закрыт', 'ok'); location.hash = '#/check'; App.render();
    });
    U.$('#btn-bell').addEventListener('click', function () { U.UI.bellMenu(); });
    var gs = U.$('#global-search');
    gs.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        var v = gs.value.trim();
        if (!v) return;
        var byNo = U.Model.byRegNo(v);
        if (byNo) { App.openAppealDrawer(byNo.id); return; }
        location.hash = '#/appeals?q=' + encodeURIComponent(v);
      }
    });
    document.addEventListener('glas:saved', function (e) {
      var chip = U.$('#db-engine'); if (chip) chip.textContent = U.Store.engine;
    });
    paintWho();
    App.paintWho = paintWho;
    setInterval(paintNet, 4000); paintNet();
    document.addEventListener('visibilitychange', function () { if (!document.hidden && App.booted) App.render(); });
  };

  function paintWho() {
    var who = U.$('#whoami'), li = U.$('#btn-login'), lo = U.$('#btn-logout');
    var logged = !!U.Auth.session;
    li.classList.toggle('hidden', logged);
    lo.classList.toggle('hidden', !logged);
    U.$$('.auth-only').forEach(function (n) { n.classList.toggle('hidden', !logged); });
    U.$$('.admin-only').forEach(function (n) { n.classList.toggle('hidden', !U.Auth.is('admin')); });
    if (logged) {
      var s = U.Auth.session;
      who.innerHTML = '<span class="ava">' + U.initials(s.name) + '</span><span class="grow"><span class="name">' +
        U.esc(U.shortFio(s.name)) + '</span><br><span class="role">' + U.esc(U.Auth.roles[s.role].name) + '</span></span>';
    } else {
      who.innerHTML = '<span class="role tiny">без входа · публичный режим</span>';
    }
    var n = U.UI.notifications().filter(function (x) { return x.level === 2; }).length;
    var bc = U.$('#bell-count');
    bc.textContent = n; bc.classList.toggle('hidden', n === 0);
  }

  function paintNet() {
    var el = U.$('#net-state');
    var on = navigator.onLine;
    el.textContent = on ? 'офлайн-готово' : 'нет сети — работает';
    el.title = on ? 'Ресурс в кэше Service Worker; данные хранятся локально' : 'Соединения нет — приложение продолжает работать на данных устройства';
    el.style.opacity = on ? '.9' : '1';
  }

  App.probeNotifications = function () {
    if (!('Notification' in window) || !U.Model.state.settings.notifyOverdue) return;
    var over = U.Model.appeals().filter(function (a) { return a.overdueDays > 0; }).length;
    if (!over || Notification.permission === 'denied') return;
    if (Notification.permission === 'default') {
      Notification.requestPermission().then(function (p) { if (p === 'granted') showOver(over); });
    } else if (p_ok()) showOver(over);
    function p_ok() { return Notification.permission === 'granted'; }
    function showOver(n) {
      if (!p_ok()) return;
      try { new Notification('ИАС «ГЛАС»: контроль сроков', { body: 'Просрочено ответов: ' + n + '. Откройте панель контроля.', icon: 'assets/icons/icon-192.png', tag: 'glas-over' }); } catch (e) {}
    }
  };

  App.registerSW = function () {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || /localhost|127\.0\.0\.1/.test(location.hostname))) {
      navigator.serviceWorker.register('sw.js').then(function () {
        var el = U.$('#net-state'); if (el) el.textContent = 'офлайн-режим активен';
      }).catch(function () {});
    }
  };

  /* ---------- открытие карточки ---------- */
  App.openAppealDrawer = function (id) {
    var a = U.Model.byId(id);
    if (!a) { U.UI.toast('Обращение не найдено', 'err'); return; }
    App.currentAppeal = id;
    var node = U.Views.detail(a);
    if (node) U.UI.openDrawer('<span class="mono">' + U.esc(a.regNo) + '</span>', node);
  };
  App.refreshDrawer = function () { if (App.currentAppeal) App.openAppealDrawer(App.currentAppeal); };

  window.addEventListener('hashchange', function () { App.render(); U.UI.closeDrawer(); });
  U.App = App;
  document.addEventListener('DOMContentLoaded', function () { App.boot(); });
})(window.G);

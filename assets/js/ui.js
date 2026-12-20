/* ============================================================
   ui.js — переиспользуемые элементы интерфейса: бейджи статусов,
   приоритеты, модалки, ящик (drawer), табы, пустые состояния,
   нижняя таб-панель для телефона, центр уведомлений.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var UI = {};

  UI.statusBadge = function (sid) {
    var s = U.DICT.STATUSES.filter(function (x) { return x.id === sid; })[0] || { name: sid, cls: '' };
    return '<span class="badge ' + (s.cls || '') + '">' + U.esc(s.name) + '</span>';
  };
  UI.prBadge = function (p) {
    var map = { 'Критический': 'pr-critical', 'Высокий': 'pr-high', 'Обычный': 'pr-normal', 'Низкий': 'pr-low' };
    return '<span class="badge ' + (map[p] || 'pr-normal') + '">' + U.esc(p || 'Обычный') + '</span>';
  };
  UI.autoTag = function (text) {
    return '<span class="badge badge-auto" title="Вычислено автоматически модулем ИАС «ГЛАС»">⚙ ' + U.esc(text || 'авто') + '</span>';
  };
  UI.chip = function (label, value, tone) {
    return '<span class="chip ' + (tone || '') + '">' + U.esc(label) + ': <b>&nbsp;' + U.esc(value) + '</b></span>';
  };
  UI.empty = function (icon, title, sub, actionHtml) {
    return '<div class="empty"><div class="em-ico">' + (icon || '🗂') + '</div><b>' + U.esc(title) + '</b>' +
      '<div class="tiny muted">' + U.esc(sub || '') + '</div>' + (actionHtml || '') + '</div>';
  };

  /* ---------- модалка ---------- */
  UI.modal = function (opts) {
    var box = U.$('#modal');
    U.$('#modal-title').textContent = opts.title || '';
    var body = U.$('#modal-body');
    body.innerHTML = '';
    if (typeof opts.content === 'string') body.innerHTML = opts.content;
    else if (opts.content) body.appendChild(opts.content);
    var foot = U.$('#modal-foot');
    foot.innerHTML = '';
    (opts.buttons || []).forEach(function (b) {
      foot.appendChild(U.el('button', { class: 'btn ' + (b.class || ''), text: b.label, onclick: function () {
        if (b.onClick && b.onClick(body) === false) return;
        if (!b.keepOpen) UI.closeModal();
      } }));
    });
    if (!opts.buttons || !opts.buttons.length) foot.style.display = 'none'; else foot.style.display = '';
    box.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    if (opts.onOpen) setTimeout(function () { opts.onOpen(body); }, 30);
    return box;
  };
  UI.closeModal = function () {
    U.$('#modal').setAttribute('aria-hidden', 'true');
    if (!U.$('#drawer').matches('[aria-hidden="false"]')) document.body.style.overflow = '';
  };
  UI.confirm = function (title, text, onYes, yesLabel) {
    UI.modal({
      title: title,
      content: '<p>' + U.esc(text) + '</p>',
      buttons: [
        { label: 'Отмена', class: 'btn-ghost' },
        { label: yesLabel || 'Подтвердить', class: 'btn-primary', onClick: function () { onYes(); } }
      ]
    });
  };

  /* ---------- ящик с карточкой ---------- */
  UI.openDrawer = function (title, node) {
    var d = U.$('#drawer');
    U.$('#drawer-title').innerHTML = title;
    var b = U.$('#drawer-body');
    b.innerHTML = '';
    if (typeof node === 'string') b.innerHTML = node; else b.appendChild(node);
    d.setAttribute('aria-hidden', 'false');
    d.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    setTimeout(function () { var f = b.querySelector('input,select,textarea,button'); if (f && window.innerWidth > 900) f.focus(); }, 60);
  };
  UI.closeDrawer = function () {
    U.$('#drawer').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  };

  /* ---------- вкладки ---------- */
  UI.tabs = function (host, tabs, active) {
    var nav = U.el('div', { class: 'tabs' });
    var pane = U.el('div', { class: 'tab-pane' });
    tabs.forEach(function (t, i) {
      var on = (active || tabs[0].id) === t.id;
      var b = U.el('button', { class: on ? 'on' : '', text: t.label, onclick: function () {
        U.$$('button', nav).forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        pane.innerHTML = '';
        var n = t.render();
        if (typeof n === 'string') pane.innerHTML = n; else pane.appendChild(n);
      } });
      nav.appendChild(b);
      if (on) { pane.innerHTML = ''; var nn = t.render(); if (typeof nn === 'string') pane.innerHTML = nn; else pane.appendChild(nn); }
    });
    host.innerHTML = '';
    host.appendChild(nav); host.appendChild(pane);
    return host;
  };

  /* ---------- нижняя таб-панель (моб.) ---------- */
  UI.tabbar = function (route) {
    var bar = U.$('#tabbar');
    if (!bar) {
      bar = U.el('nav', { id: 'tabbar', class: 'tabbar no-print' });
      document.body.appendChild(bar);
    }
    var items = [
      { r: '#/new', ico: '✍', t: 'Приём' },
      { r: '#/', ico: '▦', t: 'Контроль' },
      { r: '#/appeals', ico: '📄', t: 'Реестр' },
      { r: '#/check', ico: '🔎', t: 'Статус' },
      { r: '#/reports', ico: '📈', t: 'Аналитика' }
    ];
    bar.innerHTML = items.map(function (i) {
      return '<a href="' + i.r + '" class="' + (i.r === route ? 'active' : '') + '"><span>' + i.ico + '</span>' + i.t + '</a>';
    }).join('');
  };

  /* ---------- центр уведомлений ---------- */
  UI.notifications = function () {
    var out = [];
    U.Model.appeals().forEach(function (a) {
      if (a.terminal) return;
      var s = U.SLA.state(a);
      if (s.key === 'over') out.push({ level: 2, id: a.id, reg: a.regNo, text: 'Просрочен ответ: ' + s.text, cat: a.category });
      else if (s.key === 'today') out.push({ level: 2, id: a.id, reg: a.regNo, text: 'Срок ответа сегодня', cat: a.category });
      else if (s.key === 'soon') out.push({ level: 1, id: a.id, reg: a.regNo, text: 'Через ' + s.left + ' дн. срок ответа', cat: a.category });
      if (a.priority === 'Критический' && s.key !== 'over') out.push({ level: 1, id: a.id, reg: a.regNo, text: 'Критический приоритет — контроль руководства', cat: a.category });
      if (a.groupSize > 2 && !a.terminal) out.push({ level: 1, id: a.id, reg: a.regNo, text: 'Коллективное обращение (' + a.groupSize + ' заявителей)', cat: a.category });
    });
    return out.sort(function (a, b) { return b.level - a.level; }).slice(0, 40);
  };
  UI.bellMenu = function () {
    var list = UI.notifications();
    var html = list.length ? list.map(function (n) {
      return '<button class="notif-row lvl' + n.level + '" data-open-appeal="' + n.id + '">' +
        '<span class="dot ' + (n.level === 2 ? 'd-danger' : 'd-warn') + '"></span>' +
        '<span class="grow"><b class="mono">' + U.esc(n.reg) + '</b><br><span class="tiny">' + U.esc(n.text) + '</span></span></button>';
    }).join('') : UI.empty('✅', 'Просрочек нет', 'Все сроки отвечаются по графику');
    UI.modal({
      title: 'Центр контроля (' + list.length + ')',
      content: '<div class="notif-list">' + html + '</div><div class="tiny muted" style="margin-top:10px">Список формируется автоматически: просрочки, сроки ≤3 дней, критический приоритет, коллективные обращения.</div>',
      buttons: [{ label: 'Открыть реестр просроченных', class: 'btn-primary', onClick: function () { location.hash = '#/appeals?status=overdue'; } }]
    });
  };

  /* ---------- helpers для форм ---------- */
  UI.field = function (label, input, hint) {
    return '<label class="field"><span>' + U.esc(label) + '</span>' + input + (hint ? '<span class="hint">' + hint + '</span>' : '') + '</label>';
  };
  UI.select = function (name, options, value, attrs) {
    return '<select name="' + name + '" ' + (attrs || '') + '>' + options.map(function (o) {
      return '<option value="' + U.esc(o.id !== undefined ? o.id : o.value) + '"' + ((String(o.id !== undefined ? o.id : o.value) === String(value)) ? ' selected' : '') + '>' + U.esc(o.name !== undefined ? o.name : o.label) + '</option>';
    }).join('') + '</select>';
  };
  UI.countdown = function (a) {
    var s = U.SLA.state(a);
    return U.Chart.ring(s.ratio, s.key, s.key === 'done' ? '✔' : (s.left === null ? '—' : (s.left < 0 ? '−' + Math.abs(s.left) : s.left)));
  };
  UI.autoBadgeRow = function (fields) {
    return '<div class="pill-list">' + fields.map(function (f) { return UI.autoTag(f); }).join('') + '</div>';
  };

  /* алиас на utils.toast: во всех модулях вызывается как U.UI.toast */
  UI.toast = function () { return U.toast.apply(U, arguments); };
  UI.plural = function () { return U.plural.apply(U, arguments); };

  document.addEventListener('click', function (e) {
    var openBtn = e.target.closest('[data-open-appeal]');
    if (openBtn) { UI.closeModal(); U.App.openAppealDrawer(openBtn.getAttribute('data-open-appeal')); return; }
    if (e.target.closest('[data-close-drawer]')) UI.closeDrawer();
    if (e.target.closest('[data-close-modal]')) UI.closeModal();
    if (window.innerWidth <= 900 && !e.target.closest('#main-nav') && !e.target.closest('#btn-menu')) document.body.classList.remove('nav-open');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { UI.closeModal(); UI.closeDrawer(); }
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); var s = U.$('#global-search'); if (s) s.focus(); }
  });

  U.UI = UI;
})(window.G);
